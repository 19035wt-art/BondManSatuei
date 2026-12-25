

import { FilesetResolver, FaceLandmarker } from "@mediapipe/tasks-vision";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import "./style.css";

const video = document.querySelector("#camera-video");
const stage = document.querySelector("#preview-stage");
const threeLayer = document.querySelector("#three-layer");
const emptyState = document.querySelector("#empty-state");
const cameraButton = document.querySelector("#camera-button");
const cameraFacing = document.querySelector("#camera-facing");
const cameraMessage = document.querySelector("#camera-message");
const cameraViewNote = document.querySelector("#camera-view-note");
const modelFile = document.querySelector("#model-file");
const modelMessage = document.querySelector("#model-message");
const modelIndicator = document.querySelector("#model-indicator");
const modelTransform = document.querySelector("#model-transform");
const transformInputs = [...modelTransform.querySelectorAll("[data-transform]")];
const trackingStatus = document.querySelector("#tracking-status");
const statusLabel = document.querySelector("#status-label");
const faceHint = document.querySelector("#face-hint");
const appError = document.querySelector("#app-error");
const modelDrop = document.querySelector("#model-drop");

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
camera.position.z = 5;

const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true,
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);

threeLayer.appendChild(renderer.domElement);
renderer.domElement.setAttribute("aria-hidden", "true");

scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8f81, 2.2));

const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
keyLight.position.set(-2, 4, 6);
scene.add(keyLight);

const modelAnchor = new THREE.Group();
scene.add(modelAnchor);
modelAnchor.visible = false;

const loader = new GLTFLoader();

let faceLandmarker;
let cameraStream;
let loadedModel;
let loadedModelHeight;
let animationFrameId;
let isRunning = false;
let lastVideoTime = -1;
let currentObjectUrl;
let smoothPose;
let activeModelId;
let modelLoadRequest = 0;
let modelTransformValues = defaultTransform();

const TRANSFORM_STORAGE_KEY = "face-studio-model-transforms";

const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

function defaultTransform() {
  return {
    x: 0,
    y: 0,
    z: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    size: 1,
  };
}

function setStatus(state, label) {
  trackingStatus.dataset.state = state;
  statusLabel.textContent = label;
}

function setAppError(message) {
  appError.textContent = message;
  appError.hidden = !message;
}

function setCameraMessage(message, isError = false) {
  cameraMessage.textContent = message;
  cameraMessage.classList.toggle("is-error", isError);
}

async function createFaceLandmarker() {
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);

  try {
    return await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numFaces: 1,
      minFaceDetectionConfidence: 0.35,
      minFacePresenceConfidence: 0.35,
      minTrackingConfidence: 0.35,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    });
  } catch (gpuError) {
    console.warn(
      "GPU face tracking is unavailable; retrying with CPU.",
      gpuError,
    );

    setCameraMessage(
      "GPUが利用できないため、CPUで顔認識を準備しています。",
    );

    return FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate: "CPU",
      },
      runningMode: "VIDEO",
      numFaces: 1,
      minFaceDetectionConfidence: 0.35,
      minFacePresenceConfidence: 0.35,
      minTrackingConfidence: 0.35,
    });
  }
}

async function startCamera() {
  setAppError("");
  cameraButton.disabled = true;
  cameraFacing.disabled = true;

  setCameraMessage("カメラと顔認識を準備しています…");
  setStatus("loading", "準備中");

  stage.dataset.facing = cameraFacing.value;

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "このブラウザではカメラを利用できません。HTTPSまたはlocalhostで開いてください。",
      );
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: {
          exact: cameraFacing.value,
        },
        width: {
          ideal: 1280,
        },
        height: {
          ideal: 720,
        },
      },
    });

    video.srcObject = cameraStream;
    await video.play();

    faceLandmarker ??= await createFaceLandmarker();

    isRunning = true;
    lastVideoTime = -1;

    emptyState.hidden = true;

    cameraButton.querySelector("span").textContent = "カメラを停止";
    cameraButton.dataset.active = "true";
    cameraButton.disabled = false;

    setCameraMessage("顔をフレーム内に合わせてください。");

    updateCameraViewNote();
    setStatus("searching", "顔を認識中");

    resizeRenderer();

    animationFrameId = requestAnimationFrame(renderFrame);
  } catch (error) {
    stopCamera();

    const message =
      error?.name === "OverconstrainedError" &&
      error?.constraint === "facingMode"
        ? `${cameraFacing.value === "user" ? "前面" : "背面"}カメラはこの端末で利用できません。`
        : error instanceof Error
          ? error.message
          : "カメラを起動できませんでした。";

    setCameraMessage(message, true);
    setAppError(
      `カメラまたは顔認識を開始できませんでした: ${message}`,
    );
  } finally {
    cameraButton.disabled = false;
    cameraFacing.disabled = false;
  }
}

function updateCameraViewNote() {
  cameraViewNote.textContent =
    cameraFacing.value === "user"
      ? "前面カメラは左右反転表示です"
      : "背面カメラは通常表示です";
}

function stopCamera() {
  isRunning = false;

  cancelAnimationFrame(animationFrameId);

  cameraStream?.getTracks().forEach((track) => track.stop());

  cameraStream = undefined;
  video.srcObject = null;

  modelAnchor.visible = false;
  emptyState.hidden = false;

  cameraButton.querySelector("span").textContent = "カメラを起動";
  cameraButton.dataset.active = "false";

  setStatus("idle", "待機中");

  faceHint.textContent = "顔をフレーム内に合わせてください";

  setCameraMessage("カメラへのアクセスを許可してください。");
}

function resizeRenderer() {
  const { width, height } = stage.getBoundingClientRect();

  if (!width || !height) return;

  renderer.setSize(width, height, false);

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function disposeObject(object) {
  object.traverse((child) => {
    if (!child.isMesh) return;

    child.geometry?.dispose();

    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];

    materials.forEach((material) => {
      for (const value of Object.values(material)) {
        if (value?.isTexture) value.dispose();
      }

      material?.dispose();
    });
  });
}

function readSavedTransforms() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(TRANSFORM_STORAGE_KEY) ?? "{}",
    );

    return saved && typeof saved === "object" && !Array.isArray(saved)
      ? saved
      : {};
  } catch (error) {
    console.warn("Saved model adjustments could not be read.", error);
    return {};
  }
}

function saveModelTransform() {
  if (!activeModelId) return;

  const saved = readSavedTransforms();
  saved[activeModelId] = modelTransformValues;

  try {
    localStorage.setItem(
      TRANSFORM_STORAGE_KEY,
      JSON.stringify(saved),
    );
  } catch (error) {
    console.warn(
      "Model adjustments could not be saved in this browser.",
      error,
    );
  }
}

function setModelTransform(transform = defaultTransform()) {
  const saved = readSavedTransforms()[activeModelId] ?? {};

  const merged = {
    ...defaultTransform(),
    ...transform,
    ...saved,
  };

  modelTransformValues = Object.fromEntries(
    Object.keys(defaultTransform()).map((key) => {
      const min = key.startsWith("rotation")
        ? -180
        : key === "size"
          ? 0.1
          : -1.5;

      const max = key.startsWith("rotation")
        ? 180
        : key === "size"
          ? 3000000
          : 1.5;

      const value = Number(merged[key]);

      return [
        key,
        Number.isFinite(value)
          ? clamp(value, min, max)
          : key === "size"
            ? 1
            : 0,
      ];
    }),
  );

  for (const input of transformInputs) {
    input.value = String(
      modelTransformValues[input.dataset.transform],
    );
  }

  applyModelTransform();
}

function applyModelTransform() {
  if (!loadedModel) return;

  loadedModel.position.set(
    modelTransformValues.x,
    modelTransformValues.y,
    modelTransformValues.z,
  );

  loadedModel.scale.setScalar(modelTransformValues.size);

  loadedModel.rotation.set(
    THREE.MathUtils.degToRad(modelTransformValues.rotationX),
    THREE.MathUtils.degToRad(modelTransformValues.rotationY),
    THREE.MathUtils.degToRad(modelTransformValues.rotationZ),
  );
}

function loadModel(url, { id, name, objectUrl } = {}) {
  if (!url) return;

  const requestId = ++modelLoadRequest;

  setAppError("");

  modelMessage.textContent = `${name} を読み込んでいます…`;
  modelMessage.classList.remove("is-error");

  modelAnchor.visible = false;
  modelTransform.disabled = true;

  const previousObjectUrl = currentObjectUrl;
  currentObjectUrl = objectUrl;

  loader.load(
    url,

    (gltf) => {
      const newModel = gltf.scene;

      // メッシュの表示状態とカリングを設定
      newModel.traverse((child) => {
        if (!child.isMesh) return;

        child.visible = true;
        child.frustumCulled = false;

        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material];

        for (const material of materials) {
          if (!material) continue;

          material.visible = true;
          material.side = THREE.DoubleSide;
          material.needsUpdate = true;
        }
      });

      // GLBの元のTransformを維持したままワールド行列を更新
      newModel.updateMatrixWorld(true);

      // モデル全体の境界ボックスを取得
      const bounds = new THREE.Box3().setFromObject(newModel);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());

      const maxDimension = Math.max(
        size.x,
        size.y,
        size.z,
      );

      // 有効な3D形状があるか確認
      if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
        disposeObject(newModel);

        if (objectUrl) URL.revokeObjectURL(objectUrl);

        if (requestId !== modelLoadRequest) return;

        if (previousObjectUrl) {
          URL.revokeObjectURL(previousObjectUrl);
        }

        currentObjectUrl = undefined;

        modelMessage.textContent =
          "有効な3D形状が見つかりません。別のGLBファイルを選択してください。";

        modelMessage.classList.add("is-error");

        return;
      }

      // 外側のグループでモデル全体を中央配置・正規化する
      // GLB内部の位置・回転・スケールは変更しない
      const modelRoot = new THREE.Group();
      modelRoot.add(newModel);

      modelRoot.position.copy(center).negate();
      modelRoot.scale.setScalar(1 / maxDimension);
      modelRoot.updateMatrixWorld(true);

      // 古い読み込み要求なら破棄
      if (requestId !== modelLoadRequest) {
        disposeObject(newModel);

        if (objectUrl) URL.revokeObjectURL(objectUrl);

        return;
      }

      // 以前のモデルを削除
      if (loadedModel) {
        modelAnchor.remove(loadedModel);
        disposeObject(loadedModel);
      }

      loadedModel = modelRoot;
      loadedModelHeight = size.y / maxDimension;

      modelAnchor.add(loadedModel);

      if (previousObjectUrl) {
        URL.revokeObjectURL(previousObjectUrl);
      }

      activeModelId = id;

      // Dopaminの保存済み調整値をリセット
      if (id === "bundled:Dopamin.glb") {
        modelTransformValues = defaultTransform();

        const saved = readSavedTransforms();
        delete saved[id];

        try {
          localStorage.setItem(
            TRANSFORM_STORAGE_KEY,
            JSON.stringify(saved),
          );
        } catch (error) {
          console.warn(
            "Could not reset saved Dopamin adjustments.",
            error,
          );
        }
      }

      setModelTransform();

      modelTransform.disabled = false;
      modelIndicator.textContent = name;

      modelMessage.textContent =
        "読み込みました。位置と向きを調整できます。";

      // 顔追跡が始まるまでは非表示
      modelAnchor.visible = false;

      console.log("GLB loaded:", {
        name,
        size: {
          x: size.x,
          y: size.y,
          z: size.z,
        },
        center: {
          x: center.x,
          y: center.y,
          z: center.z,
        },
        meshCount: (() => {
          let count = 0;

          newModel.traverse((child) => {
            if (child.isMesh) count++;
          });

          return count;
        })(),
      });
    },

    undefined,

    (error) => {
      if (requestId !== modelLoadRequest) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        return;
      }

      console.error(
        "Could not load the selected GLB model.",
        error,
      );

      if (objectUrl) URL.revokeObjectURL(objectUrl);

      if (previousObjectUrl) {
        URL.revokeObjectURL(previousObjectUrl);
      }

      currentObjectUrl = undefined;

      modelMessage.textContent =
        `${name}を読み込めませんでした。GLBファイルとパスを確認してください。`;

      modelMessage.classList.add("is-error");
    },
  );
}

function loadUploadedModel(file) {
  if (!file) return;

  const objectUrl = URL.createObjectURL(file);

  loadModel(objectUrl, {
    id: `upload:${file.name}:${file.size}:${file.lastModified}`,
    name: file.name,
    objectUrl,
  });
}

function landmarkPose(landmarks) {
  if (!landmarks?.length) return null;

  const videoAspect = video.videoWidth / video.videoHeight;
  const viewAspect = camera.aspect;

  const cropX =
    videoAspect > viewAspect
      ? videoAspect / viewAspect
      : 1;

  const cropY =
    viewAspect > videoAspect
      ? viewAspect / videoAspect
      : 1;

  const toView = (point) => ({
    x: (point.x - 0.5) * cropX + 0.5,
    y: (point.y - 0.5) * cropY + 0.5,
  });

  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;

  for (const point of landmarks) {
    const viewPoint = toView(point);

    minX = Math.min(minX, viewPoint.x);
    maxX = Math.max(maxX, viewPoint.x);
    minY = Math.min(minY, viewPoint.y);
    maxY = Math.max(maxY, viewPoint.y);
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const leftEye = landmarks[33] && toView(landmarks[33]);
  const rightEye = landmarks[263] && toView(landmarks[263]);
  const nose = landmarks[1] && toView(landmarks[1]);

  if (!leftEye || !rightEye || !nose) return null;

  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeMidY = (leftEye.y + rightEye.y) / 2;

  const eyeAngle = Math.atan2(
    rightEye.y - leftEye.y,
    rightEye.x - leftEye.x,
  );

  const viewHeight =
    2 *
    camera.position.z *
    Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

  const viewWidth = viewHeight * camera.aspect;

  return {
    x: (centerX - 0.5) * viewWidth,
    y: (0.5 - centerY) * viewHeight,
    height: (maxY - minY) * viewHeight,

    rotationX: clamp(
      (nose.y - eyeMidY) * 3.2,
      -0.65,
      0.65,
    ),

    rotationY: clamp(
      (nose.x - eyeMidX) * 4.2,
      -0.8,
      0.8,
    ),

    rotationZ: -eyeAngle,
  };
}

function renderFrame() {
  if (!isRunning) return;

  if (
    video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
    video.currentTime !== lastVideoTime
  ) {
    lastVideoTime = video.currentTime;

    const result = faceLandmarker.detectForVideo(
      video,
      performance.now(),
    );

    const targetPose = landmarkPose(
      result.faceLandmarks?.[0],
    );

    if (targetPose) {
      if (!smoothPose) {
        smoothPose = { ...targetPose };
      }

      const smoothing = 0.32;

      for (const key of Object.keys(targetPose)) {
        smoothPose[key] +=
          (targetPose[key] - smoothPose[key]) * smoothing;
      }

      modelAnchor.position.set(
        smoothPose.x,
        smoothPose.y,
        0,
      );

      modelAnchor.rotation.set(
        smoothPose.rotationX,
        smoothPose.rotationY,
        smoothPose.rotationZ,
      );

      if (loadedModel) {
        const normalizedHeight = Math.max(
          loadedModelHeight,
          0.01,
        );

        modelAnchor.scale.setScalar(
          smoothPose.height / normalizedHeight,
        );

        applyModelTransform();
      }

      modelAnchor.visible = Boolean(loadedModel);

      setStatus("tracking", "顔を追跡中");

      faceHint.textContent = loadedModel
        ? "モデルを顔に合わせて表示中"
        : "顔を認識しました — GLBモデルを読み込んでください";
    } else {
      modelAnchor.visible = false;
      smoothPose = undefined;

      setStatus("searching", "顔を認識中");

      faceHint.textContent =
        "明るい場所で、顔全体をカメラに向けてください";
    }
  }

  renderer.render(scene, camera);

  animationFrameId = requestAnimationFrame(renderFrame);
}

cameraButton.addEventListener("click", () => {
  if (isRunning) {
    stopCamera();
  } else {
    void startCamera();
  }
});

cameraFacing.addEventListener("change", () => {
  stage.dataset.facing = cameraFacing.value;

  updateCameraViewNote();

  if (isRunning) {
    stopCamera();
    void startCamera();
  } else {
    setCameraMessage(
      cameraFacing.value === "user"
        ? "前面カメラを選択しました。カメラを起動してください。"
        : "背面カメラを選択しました。カメラを起動してください。",
    );
  }
});

modelFile.addEventListener("change", (event) => {
  loadUploadedModel(event.currentTarget.files?.[0]);
});

for (const input of transformInputs) {
  input.addEventListener("input", () => {
    const { min, max, value } = input;
    const key = input.dataset.transform;
    const parsed = Number(value);

    if (!Number.isFinite(parsed) || value === "") return;

    modelTransformValues[key] = clamp(
      parsed,
      Number(min),
      Number(max),
    );

    input.value = String(modelTransformValues[key]);

    applyModelTransform();
    saveModelTransform();
  });
}

modelDrop.addEventListener("dragover", (event) => {
  event.preventDefault();
  modelDrop.classList.add("is-dragging");
});

modelDrop.addEventListener("dragleave", () => {
  modelDrop.classList.remove("is-dragging");
});

modelDrop.addEventListener("drop", (event) => {
  event.preventDefault();

  modelDrop.classList.remove("is-dragging");

  const file = [...(event.dataTransfer?.files ?? [])].find(
    (item) => item.name.toLowerCase().endsWith(".glb"),
  );

  if (!file) {
    modelMessage.textContent =
      "GLB形式のファイルを選択してください。";

    modelMessage.classList.add("is-error");
    return;
  }

  loadUploadedModel(file);
});

const resizeObserver = new ResizeObserver(resizeRenderer);

resizeObserver.observe(stage);

resizeRenderer();
renderer.render(scene, camera);

loadModel(`${import.meta.env.BASE_URL}models/Dopamin.glb`, {
  id: "bundled:Dopamin.glb",
  name: "Dopamin.glb",
});

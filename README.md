# Face Studio — 3D Try-on

Vite starter for a browser-based face-tracking preview built with MediaPipe Face Landmarker and Three.js. Choose a `.glb` file to place it over the tracked face; the model follows the face position and an estimated head angle.

## Run locally

```sh
npm install
npm run dev
```

Allow camera access when prompted. Camera access requires `localhost` or HTTPS. The Face Landmarker model and WASM runtime are downloaded from their public CDNs when tracking starts. Camera video and face landmarks are processed in the browser and are not uploaded.

Select the front or rear camera from the camera direction menu. The rear camera option is available only on devices that have one.

## Load and adjust GLB models

`public/models/Dopamin.glb` loads automatically as the default model. To use another model, select or drag a `.glb` file into the upload area. Uploaded models are loaded from the chosen local file. The model's height follows the detected face height. Use the preview settings to adjust position and rotation; position is relative to the model's normalized size and rotation is in degrees. The height control adjusts the model relative to the detected face height. Each model's adjustments are saved in that browser.

## Build

```sh
npm run build
npm run preview
```

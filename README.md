# Face Studio — 3D Try-on

Vite starter for a browser-based face-tracking preview built with MediaPipe Face Landmarker and Three.js. Choose a `.glb` file to place it over the tracked face; the model follows the face position and an estimated head angle.

## Run locally

```sh
npm install
npm run dev
```

Allow camera access when prompted. Camera access requires `localhost` or HTTPS. The Face Landmarker model and WASM runtime are downloaded from their public CDNs when tracking starts. Camera video and face landmarks are processed in the browser and are not uploaded.

Select the front or rear camera from the camera direction menu. The rear camera option is available only on devices that have one.

## Build

```sh
npm run build
npm run preview
```

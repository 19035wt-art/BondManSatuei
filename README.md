# Face Studio — 3D Try-on

Vite starter for a browser-based face-tracking preview built with MediaPipe Face Landmarker and Three.js. Choose a `.glb` file to place it over the tracked face; the model follows the face position and an estimated head angle.

## Run locally

```sh
npm install
npm run dev
```

Allow camera access when prompted. Camera access requires `localhost` or HTTPS. The Face Landmarker model and WASM runtime are downloaded from their public CDNs when tracking starts. Camera video and face landmarks are processed in the browser and are not uploaded.

Select the front or rear camera from the camera direction menu. The rear camera option is available only on devices that have one.

## Add GLB models

For a single model, save it as `public/models/model.glb`; the app will load it automatically. To use multiple models, put each `.glb` file in `public/models/` and register it in `public/models/models.json`:

```json
{
  "models": [
    {
      "name": "Sample glasses",
      "src": "/models/glasses.glb",
      "position": [0, 0, 0],
      "rotation": [0, 0, 0]
    }
  ]
}
```

`position` is `[x, y, z]` in units relative to the normalized model width. `rotation` is `[x, y, z]` in degrees. Both are optional and default to zero. The page loads the first registered model automatically; use the model menu to switch models. You can also adjust the selected model's position and rotation in the preview settings. Those adjustments are saved in that browser and take precedence over the manifest defaults. Uploaded GLB files remain available as an alternative.

## Build

```sh
npm run build
npm run preview
```

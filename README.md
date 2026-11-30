# roomfolio

An interactive 3D room portfolio by Ethan Scherwitz, Eisa Kazim, and Shariq Hasan.

Visitors can orbit, zoom, and pan a camera around a Three.js room scene.

## Run locally

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

Other scripts:

```bash
npm run build    # production build → dist/
npm run preview  # preview the production build
```

## Room model

The scene loads Ethan's room from:

```text
public/models/room.glb
```

`GLTFLoader` brings through Blender lamp/sun via `KHR_lights_punctual`. Fallback lights turn off when the GLB already has punctual lights.

## Deploy (Vercel)

This repo includes a Vite `vercel.json` preset (`framework: vite`, `outputDirectory: dist`).

1. Import the GitHub repo in the [Vercel dashboard](https://vercel.com/new), **or**
2. From a machine logged into Vercel:

```bash
npx vercel link
npx vercel --prod
```

Git-connected projects will auto-deploy on pushes to `main` and open preview URLs for PRs.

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

## Drop in the room model

When the finished room is ready, place the GLB/GLTF here:

```text
public/models/room.glb
```

That is the single load path used by the app (`ROOM_MODEL_URL` in `src/main.js`).  
Until the file exists, the scene shows a labeled placeholder room so orbit/zoom still work.

Supported formats: `.glb` (preferred) or `.gltf` (if you change the filename in `src/main.js` to match).

## Deploy (Vercel)

This repo includes a Vite `vercel.json` preset (`framework: vite`, `outputDirectory: dist`).

1. Import the GitHub repo in the [Vercel dashboard](https://vercel.com/new), **or**
2. From a machine logged into Vercel:

```bash
npx vercel link
npx vercel --prod
```

Git-connected projects will auto-deploy on pushes to `main` and open preview URLs for PRs.

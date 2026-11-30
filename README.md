# roomfolio

Interactive 3D room portfolio (Three.js + Vite). Ethan Scherwitz, Eisa Kazim, Shariq Hasan.

## Clone

```bash
git clone https://github.com/ehallscherwitz/roomfolio.git
cd roomfolio
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Live site

Production (current `main`): https://roomfolio-xi.vercel.app

## Room model

The base room lives at `public/models/room.glb`. Do not bake personal props into this file.

## Adding interactable objects

Teammates add personal / interactable objects as **separate** model files (e.g. under `public/models/`), not merged into the room GLB.

**Interaction pattern:** clicking an object should open a UI popup (details, links, project info, etc.). Wire raycasting / pick handlers to that popup — don’t rely on the room mesh itself for clickable content.

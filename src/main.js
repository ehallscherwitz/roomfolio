import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const ROOM_MODEL_URL = '/models/room.glb';
/** Desk interactable — kept separate from room.glb; Blender world transforms preserved. */
const ETHAN_OBJECT_URL = '/models/ethan-objects/osha.glb';

/**
 * Shariq's objects, placed in room.glb world space (units = room.glb units).
 * x/z = footprint center, topY = surface the object sits on, size = longest side.
 *   Tall Table top  y≈4.251 (x 0.54→9.45, z -8.55→-5.35, back edge at wall)
 *   Upper shelf top y≈9.924 (x 0.97→4.66, z -9.23→-7.87)
 */
const SHARIQ_OBJECTS = [
  {
    url: '/models/shariq-objects/computer_server.glb',
    popupId: 'server-popup',
    x: 8.0,
    z: -7.9,
    topY: 4.251,
    size: 2.2,
  },
  {
    url: '/models/shariq-objects/DNA.glb',
    popupId: 'dna-popup',
    x: 2.2,
    z: -8.4,
    topY: 9.924,
    size: 1.8,
  },
  {
    url: '/models/shariq-objects/wip_test_hearing_aid_from_cad_data.glb',
    popupId: 'implant-popup',
    x: 3.75,
    z: -8.4,
    topY: 9.924,
    size: 0.5,
    rotation: [Math.PI / 2, 0, 0],
  },
];

/**
 * Blender → Three lighting recipe (reapply when Ethan drops a new room.glb).
 * Keep these scales/colors unless the Blender export intensities change a lot.
 *
 * GLB lights (KHR_lights_punctual) as of current export:
 *   Sun  — directional, intensity 683 (lux), white
 *   cornerLamp / Light — point, intensity ~271757 (candela), white
 * Raw Blender values are far too hot under ACES; scale + warm colors below.
 *
 * Durable copy also lives in the Project store: docs/lighting-recipe.md
 */
const LIGHT_TUNE = {
  // Warm orange sun rays through the window (keep GLTF aim; do not retarget)
  sunColor: 0xff9a52,
  sunIntensityScale: 0.0058, // 683 * 0.0058 ≈ 4.0 — bright enough for rug patch
  sunShadowMapSize: 4096,
  sunShadowRadius: 0.85, // sharper window-shaped caustic on floor
  sunShadowBias: -0.00012,
  sunShadowNormalBias: 0.02,
  // Soft lamp: scale candela down; wide warm fill for drum spill
  lampColor: 0xffe0b5,
  lampIntensityScale: 0.0001, // ~271757 * 0.0001 ≈ 27 — slightly softer core
  lampDecay: 1.6,
  lampDistance: 0,
  lampFillIntensity: 16,
  lampFillDecay: 1.05,
  // World fill: warmer orange, stronger
  worldSky: 0xffd9b0,
  worldGround: 0x3a2818,
  worldIntensity: 0.42,
  envIntensity: 0.18,
  exposure: 0.95,
};

/** Leaf cutout threshold when converting Plant.* BLEND → alphaTest. */
const PLANT_ALPHA_TEST = 0.45;

const canvas = document.querySelector('#scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = LIGHT_TUNE.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffd4a8);

const camera = new THREE.PerspectiveCamera(
  55,
  window.innerWidth / window.innerHeight,
  0.1,
  100,
);
camera.position.set(3.2, 2.1, 3.6);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = true;
controls.minDistance = 0.02;
controls.maxDistance = 12;
controls.maxPolarAngle = Math.PI * 0.92;
controls.target.set(0, 1.1, 0);
controls.update();

/** Soft fallback only used when the GLB has no KHR_lights_punctual nodes. */
const fallbackLights = new THREE.Group();
fallbackLights.name = 'fallbackLights';

const hemi = new THREE.HemisphereLight(0xf0f4ff, 0x3d3428, 0.85);
fallbackLights.add(hemi);

const key = new THREE.DirectionalLight(0xfff4e6, 1.35);
key.position.set(4, 6, 2);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 30;
key.shadow.camera.left = -8;
key.shadow.camera.right = 8;
key.shadow.camera.top = 8;
key.shadow.camera.bottom = -8;
fallbackLights.add(key);

const fill = new THREE.DirectionalLight(0xb8d4ff, 0.35);
fill.position.set(-3, 2, -2);
fallbackLights.add(fill);

scene.add(fallbackLights);

/** Always-on soft world fill (low white + hint of orange). */
const worldFill = new THREE.HemisphereLight(
  LIGHT_TUNE.worldSky,
  LIGHT_TUNE.worldGround,
  LIGHT_TUNE.worldIntensity,
);
worldFill.name = 'worldFill';
scene.add(worldFill);

const pmrem = new THREE.PMREMGenerator(renderer);
const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTexture;
scene.environmentIntensity = LIGHT_TUNE.envIntensity;

const contentRoot = new THREE.Group();
contentRoot.name = 'roomContent';
scene.add(contentRoot);

/** Separate root so desk object is never baked into room.glb content. */
const ethanObjectRoot = new THREE.Group();
ethanObjectRoot.name = 'ethanObjectRoot';
scene.add(ethanObjectRoot);

/** Temporary root for Shariq GLB load checks (row above floor). */
const shariqObjectRoot = new THREE.Group();
shariqObjectRoot.name = 'shariqObjectRoot';
scene.add(shariqObjectRoot);

/** Eisa miniatures (kept separate from room.glb). */
const eisaObjects = new THREE.Group();
eisaObjects.name = 'eisaObjects';
scene.add(eisaObjects);

const lampFills = new THREE.Group();
lampFills.name = 'lampFills';
scene.add(lampFills);

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const clickStart = { x: 0, y: 0, active: false };
const CLICK_DRAG_THRESHOLD_PX = 6;

/** Clickable objects → popup. root is raycast; popup is shown on click. */
function makePopupEntry(popupId) {
  const popup = document.querySelector(`#${popupId}`);
  const closeBtn = popup?.querySelector('.person-popup-close');
  return { popup, closeBtn };
}

const ethanEntry = { root: ethanObjectRoot, ...makePopupEntry('ethan-popup') };
/** Filled by loadShariqObjects. */
const shariqEntries = [];
const eisaEntries = [];

function getInteractables() {
  return [ethanEntry, ...shariqEntries, ...eisaEntries];
}

function disposeObjectTree(root) {
  root.traverse?.((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const materials = Array.isArray(obj.material)
        ? obj.material
        : [obj.material];
      for (const mat of materials) {
        mat.map?.dispose?.();
        mat.dispose?.();
      }
    }
  });
}

function clearContent() {
  while (contentRoot.children.length > 0) {
    const child = contentRoot.children[0];
    contentRoot.remove(child);
    disposeObjectTree(child);
  }

  while (lampFills.children.length > 0) {
    lampFills.remove(lampFills.children[0]);
  }
}

function clearEthanObject() {
  while (ethanObjectRoot.children.length > 0) {
    const child = ethanObjectRoot.children[0];
    ethanObjectRoot.remove(child);
    disposeObjectTree(child);
  }
}

function clearShariqObjects() {
  while (shariqObjectRoot.children.length > 0) {
    const child = shariqObjectRoot.children[0];
    shariqObjectRoot.remove(child);
    disposeObjectTree(child);
  }
}

function clearEisaObjects() {
  while (eisaObjects.children.length > 0) {
    const child = eisaObjects.children[0];
    eisaObjects.remove(child);
    disposeObjectTree(child);
  }
}

/**
 * Normalize an object to `size`, then set its bottom-center on a surface
 * at (x, topY, z).
 */
function placeShariqObject(holder, { x, z, topY, size, rotation = [0, 0, 0] }) {
  holder.position.set(0, 0, 0);
  holder.rotation.set(rotation[0], rotation[1], rotation[2]);
  holder.scale.setScalar(1);
  holder.updateWorldMatrix(true, true);

  let box = new THREE.Box3().setFromObject(holder);
  if (box.isEmpty()) return;

  const dims = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(dims.x, dims.y, dims.z) || 1;
  holder.scale.setScalar(size / maxDim);
  holder.updateWorldMatrix(true, true);

  box = new THREE.Box3().setFromObject(holder);
  const center = box.getCenter(new THREE.Vector3());
  holder.position.set(x - center.x, topY - box.min.y, z - center.z);
}

function openPopup(entry) {
  if (!entry?.popup) return;
  entry.popup.hidden = false;
  entry.popup.setAttribute('aria-hidden', 'false');
  entry.closeBtn?.focus?.();
}

function closePopup(entry) {
  if (!entry?.popup) return;
  entry.popup.hidden = true;
  entry.popup.setAttribute('aria-hidden', 'true');
}

function closeAllPopups() {
  for (const entry of getInteractables()) closePopup(entry);
}

function isAnyPopupOpen() {
  return getInteractables().some((entry) => entry.popup && !entry.popup.hidden);
}

/** Returns the nearest clicked interactable entry, or null. */
function getHitEntry(clientX, clientY) {
  pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);

  let best = null;
  let bestDist = Infinity;
  for (const entry of getInteractables()) {
    if (!entry.root || entry.root.children.length === 0) continue;
    const hits = raycaster.intersectObject(entry.root, true);
    if (hits.length > 0 && hits[0].distance < bestDist) {
      bestDist = hits[0].distance;
      best = entry;
    }
  }
  return best;
}

/** Smooth short OrbitControls tween toward an object, then run onDone. */
const focusTween = {
  active: false,
  durationMs: 650,
  startMs: 0,
  fromPos: new THREE.Vector3(),
  toPos: new THREE.Vector3(),
  fromTarget: new THREE.Vector3(),
  toTarget: new THREE.Vector3(),
  onDone: null,
};

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function focusCameraOnObject(object3d, onDone) {
  const box = new THREE.Box3().setFromObject(object3d);
  if (box.isEmpty()) {
    onDone?.();
    return;
  }

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5 || 0.25;

  const viewDir = new THREE.Vector3()
    .subVectors(camera.position, controls.target)
    .normalize();
  if (viewDir.lengthSq() < 1e-6) {
    viewDir.set(0.55, 0.35, 0.75).normalize();
  }

  const distance = Math.max(radius * 2.4, 0.35);
  focusTween.fromPos.copy(camera.position);
  focusTween.fromTarget.copy(controls.target);
  focusTween.toTarget.copy(center);
  focusTween.toPos.copy(center).addScaledVector(viewDir, distance);
  focusTween.startMs = performance.now();
  focusTween.onDone = onDone ?? null;
  focusTween.active = true;
  controls.enabled = false;
}

function updateFocusTween(nowMs) {
  if (!focusTween.active) return;

  const t = Math.min(1, (nowMs - focusTween.startMs) / focusTween.durationMs);
  const k = easeInOutCubic(t);
  camera.position.lerpVectors(focusTween.fromPos, focusTween.toPos, k);
  controls.target.lerpVectors(focusTween.fromTarget, focusTween.toTarget, k);
  controls.update();

  if (t >= 1) {
    focusTween.active = false;
    controls.enabled = true;
    const done = focusTween.onDone;
    focusTween.onDone = null;
    done?.();
  }
}

/** Shared path: zoom to interactable, then open its popup/result. */
function activateInteractable(entry) {
  if (!entry?.root) return;
  focusCameraOnObject(entry.root, () => {
    openPopup(entry);
  });
}

function frameObject(object3d) {
  const box = new THREE.Box3().setFromObject(object3d);
  if (box.isEmpty()) return;

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5 || 1;

  controls.target.copy(center);
  // Tiny floor so desk/shelf interactables can be inspected up close.
  controls.minDistance = Math.max(radius * 0.01, 0.02);
  controls.maxDistance = Math.max(radius * 8, 8);
  camera.near = Math.max(radius * 0.01, 0.01);
  camera.far = Math.max(radius * 40, 100);
  camera.updateProjectionMatrix();
  camera.position.set(
    center.x + radius * 1.6,
    center.y + radius * 0.9,
    center.z + radius * 1.8,
  );
  controls.update();
}

function countPunctualLights(root) {
  let count = 0;
  root.traverse((obj) => {
    if (obj.isLight) count += 1;
  });
  return count;
}

/**
 * Fit sun shadow frustum in light space. Preserve Blender/GLTF aim:
 * GLTFLoader parents target at local (0,0,-1) so node rotation = sun direction.
 * Never retarget to room center (that aimed rays at the exterior wall).
 */
function fitDirectionalShadow(light, roomRoot) {
  const box = new THREE.Box3().setFromObject(roomRoot);
  if (box.isEmpty()) return;

  roomRoot.updateWorldMatrix(true, true);
  light.updateWorldMatrix(true, true);

  light.shadow.mapSize.set(
    LIGHT_TUNE.sunShadowMapSize,
    LIGHT_TUNE.sunShadowMapSize,
  );
  light.shadow.bias = LIGHT_TUNE.sunShadowBias;
  light.shadow.normalBias = LIGHT_TUNE.sunShadowNormalBias;
  light.shadow.radius = LIGHT_TUNE.sunShadowRadius;

  // Light-space AABB of the room → tight ortho frustum (sharper window cutouts)
  const lightMatrix = new THREE.Matrix4().copy(light.matrixWorld).invert();
  const corners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ];

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const corner of corners) {
    corner.applyMatrix4(lightMatrix);
    minX = Math.min(minX, corner.x);
    minY = Math.min(minY, corner.y);
    minZ = Math.min(minZ, corner.z);
    maxX = Math.max(maxX, corner.x);
    maxY = Math.max(maxY, corner.y);
    maxZ = Math.max(maxZ, corner.z);
  }

  const pad = 0.35;
  const cam = light.shadow.camera;
  // In light space, camera looks down -Z; near/far from -maxZ/-minZ with padding
  cam.near = Math.max(0.05, -maxZ - pad);
  cam.far = Math.max(cam.near + 1, -minZ + pad);
  cam.left = minX - pad;
  cam.right = maxX + pad;
  cam.top = maxY + pad;
  cam.bottom = minY - pad;
  cam.updateProjectionMatrix();
  light.shadow.camera.updateMatrixWorld();
}

function tuneGlbLights(roomRoot) {
  roomRoot.traverse((obj) => {
    if (!obj.isLight) return;

    const name = (obj.name || '').toLowerCase();

    if (obj.isDirectionalLight) {
      // Sun: warm orange, scaled intensity, shadow rays onto floor
      obj.color.setHex(LIGHT_TUNE.sunColor);
      obj.intensity = obj.intensity * LIGHT_TUNE.sunIntensityScale;
      obj.castShadow = true;
      fitDirectionalShadow(obj, roomRoot);
      console.info(
        `[roomfolio] Tuned directional "${obj.name}" → intensity ${obj.intensity.toFixed(2)}, warm sun color`,
      );
      return;
    }

    if (obj.isPointLight) {
      // Lamp: soft warm point; secondary fill for shade-softened spread
      obj.color.setHex(LIGHT_TUNE.lampColor);
      obj.intensity = obj.intensity * LIGHT_TUNE.lampIntensityScale;
      obj.decay = LIGHT_TUNE.lampDecay;
      obj.distance = LIGHT_TUNE.lampDistance;
      obj.castShadow = true;
      obj.shadow.mapSize.set(1024, 1024);
      obj.shadow.bias = -0.0002;
      obj.shadow.normalBias = 0.04;
      obj.shadow.camera.near = 0.1;
      obj.shadow.camera.far = 40;

      const fillLight = new THREE.PointLight(
        LIGHT_TUNE.lampColor,
        LIGHT_TUNE.lampFillIntensity,
        0,
        LIGHT_TUNE.lampFillDecay,
      );
      fillLight.name = `${obj.name || 'lamp'}_softFill`;
      fillLight.castShadow = false;
      // Match world position after matrices update
      obj.updateWorldMatrix(true, false);
      fillLight.position.setFromMatrixPosition(obj.matrixWorld);
      lampFills.add(fillLight);

      console.info(
        `[roomfolio] Tuned point "${obj.name}" (${name}) → intensity ${obj.intensity.toFixed(2)} + soft fill ${LIGHT_TUNE.lampFillIntensity}`,
      );
    }
  });
}

/**
 * Plant.001 exports as glTF BLEND → Three sets transparent + depthWrite=false.
 * Combined pot+leaves in one mesh then sort badly (pot paints over foliage).
 * Convert plant materials to alpha-test cutouts so depthWrite stays on.
 */
function fixPlantMaterial(mat, obj) {
  const plantish =
    /plant/i.test(mat.name || '') ||
    /plant|potted/i.test(obj.name || '');
  if (!plantish) return false;
  if (!mat.transparent && !(mat.alphaTest > 0)) return false;

  mat.transparent = false;
  mat.depthWrite = true;
  mat.depthTest = true;
  mat.alphaTest = mat.alphaTest > 0 ? mat.alphaTest : PLANT_ALPHA_TEST;
  mat.needsUpdate = true;
  return true;
}

function prepareMeshes(roomRoot) {
  roomRoot.traverse((obj) => {
    if (!obj.isMesh) return;

    obj.castShadow = true;
    obj.receiveShadow = true;

    const materials = Array.isArray(obj.material)
      ? obj.material
      : [obj.material];
    for (const mat of materials) {
      if (!mat) continue;

      const wasPlantFix = fixPlantMaterial(mat, obj);
      if (wasPlantFix) {
        console.info(
          `[roomfolio] Plant alpha fix on "${obj.name}" / mat "${mat.name}": alphaTest=${mat.alphaTest}, depthWrite=true`,
        );
      }

      // Let sun rays through soft blend mats (curtains, bulb). Plant cutouts cast.
      if (
        !wasPlantFix &&
        (mat.transparent || mat.opacity < 0.98)
      ) {
        obj.castShadow = false;
      }
      // Dim env reflections so world fill stays subtle
      if ('envMapIntensity' in mat) {
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.35);
      }
    }
  });
}

/** Hide shelf book meshes exported as separate named nodes in room.glb. */
function hideShelfBooks(roomRoot) {
  const hidden = [];
  roomRoot.traverse((obj) => {
    const name = obj.name || '';
    // book, books, book2, book.001, books.001, etc.
    if (!/^book/i.test(name)) return;
    obj.visible = false;
    hidden.push(name);
  });
  console.info(
    `[roomfolio] Hid ${hidden.length} shelf book node(s): ${hidden.join(', ') || '(none)'}`,
  );
  return hidden;
}

async function loadRoomModel() {
  const loader = new GLTFLoader();
  // GLTFLoader includes KHR_lights_punctual by default (Blender lamp/sun → scene lights).
  const gltf = await loader.loadAsync(ROOM_MODEL_URL);
  clearContent();
  contentRoot.add(gltf.scene);

  prepareMeshes(gltf.scene);
  hideShelfBooks(gltf.scene);

  const punctualCount = countPunctualLights(gltf.scene);
  fallbackLights.visible = punctualCount === 0;
  if (punctualCount > 0) {
    tuneGlbLights(gltf.scene);
    console.info(
      `[roomfolio] Using ${punctualCount} KHR_lights_punctual light(s) from GLB; fallback lights off.`,
    );
  } else {
    console.info(
      '[roomfolio] No punctual lights in GLB; keeping fallback hemisphere/key/fill.',
    );
  }

  frameObject(gltf.scene);
  console.info(`[roomfolio] Loaded room model: ${ROOM_MODEL_URL}`);
}

/**
 * Load Ethan's desk object beside the room. Do not reset transforms — Blender
 * selected-objects export already carries matching world position/rotation/scale.
 */
async function loadEthanObject(url = ETHAN_OBJECT_URL) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);
  clearEthanObject();
  // Keep exported scene graph as-is (world-space transforms from Blender).
  ethanObjectRoot.add(gltf.scene);
  prepareMeshes(gltf.scene);
  console.info(`[roomfolio] Loaded Ethan object: ${url}`);
}

/** Load Shariq's objects and place them on the table / shelf. */
async function loadShariqObjects(items = SHARIQ_OBJECTS) {
  clearShariqObjects();
  shariqEntries.length = 0;
  const loader = new GLTFLoader();
  let placed = 0;

  for (const item of items) {
    try {
      const gltf = await loader.loadAsync(item.url);
      prepareMeshes(gltf.scene);
      const holder = new THREE.Group();
      holder.name = `shariqObject_${item.url.split('/').pop()}`;
      holder.add(gltf.scene);
      shariqObjectRoot.add(holder);
      placeShariqObject(holder, item);
      const entry = { root: holder, ...makePopupEntry(item.popupId) };
      wirePopupClose(entry);
      shariqEntries.push(entry);
      placed += 1;
      console.info(`[roomfolio] Loaded Shariq object: ${item.url}`);
    } catch (error) {
      console.warn(`[roomfolio] Failed to load Shariq object: ${item.url}`, error);
    }
  }

  console.info(`[roomfolio] Shariq objects placed ${placed}/${items.length}`);
}

async function loadEisaObjects() {
  clearEisaObjects();
  eisaEntries.length = 0;
  const loader = new GLTFLoader();

  const clown = (await loader.loadAsync('/models/eisa-objects/clown1.glb')).scene;
  clown.name = 'clown1';
  clown.position.set(6.1, 7.3, -8.3);
  clown.rotation.order = 'YXZ';
  clown.rotation.x = -Math.PI / 2;
  clown.rotation.y = THREE.MathUtils.degToRad(180);
  clown.scale.setScalar(0.1);
  prepareMeshes(clown);
  eisaObjects.add(clown);
  eisaEntries.push({ root: clown });
  console.info('[roomfolio] Loaded clown1.glb');

  const aut = (await loader.loadAsync('/models/eisa-objects/AutColored.glb')).scene;
  aut.name = 'aut';
  aut.position.set(5, 3.9, -6.5);
  aut.rotation.order = 'YXZ';
  aut.rotation.x = -Math.PI / 2;
  aut.rotation.y = THREE.MathUtils.degToRad(180);
  aut.scale.setScalar(0.1);
  prepareMeshes(aut);
  eisaObjects.add(aut);
  eisaEntries.push({ root: aut });
  console.info('[roomfolio] Loaded AutColored.glb');

  const clown2 = (await loader.loadAsync('/models/eisa-objects/clown2.glb')).scene;
  clown2.name = 'clown2';
  clown2.position.set(-7, 2.2, 1);
  clown2.rotation.order = 'YXZ';
  clown2.rotation.x = -Math.PI / 2;
  clown2.rotation.y = THREE.MathUtils.degToRad(270);
  clown2.scale.setScalar(0.7);
  prepareMeshes(clown2);
  eisaObjects.add(clown2);
  eisaEntries.push({ root: clown2 });
  console.info('[roomfolio] Loaded clown2.glb');

  //warrior
  const warrior = (await loader.loadAsync('/models/eisa-objects/warrior.glb')).scene;
  warrior.name = 'warrior';
  warrior.position.set(2.5, 4.1, -6.5);
  warrior.rotation.order = 'YXZ';
  warrior.rotation.x = -Math.PI / 2;
  warrior.rotation.y = THREE.MathUtils.degToRad(90);
  warrior.scale.setScalar(0.8);
  prepareMeshes(warrior);
  eisaObjects.add(warrior);
  eisaEntries.push({ root: warrior });
  console.info('[roomfolio] Loaded warrior.glb');

}

function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

window.addEventListener('resize', onResize);

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  clickStart.x = event.clientX;
  clickStart.y = event.clientY;
  clickStart.active = true;
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!clickStart.active || event.button !== 0) return;
  clickStart.active = false;
  if (isAnyPopupOpen()) return;

  const dx = event.clientX - clickStart.x;
  const dy = event.clientY - clickStart.y;
  if (dx * dx + dy * dy > CLICK_DRAG_THRESHOLD_PX * CLICK_DRAG_THRESHOLD_PX) {
    return;
  }

  if (focusTween.active) return;

  const hit = getHitEntry(event.clientX, event.clientY);
  if (hit) activateInteractable(hit);
});

/** Close button + backdrop click for the Ethan popup and every Shariq popup. */
function wirePopupClose(entry) {
  entry.closeBtn?.addEventListener('click', () => closePopup(entry));
  entry.popup?.addEventListener('click', (event) => {
    if (event.target === entry.popup) closePopup(entry);
  });
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeAllPopups();
});

wirePopupClose(ethanEntry);

function animate() {
  updateFocusTween(performance.now());
  if (!focusTween.active) controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

try {
  await loadRoomModel();
} catch (error) {
  console.error(
    `[roomfolio] Failed to load ${ROOM_MODEL_URL}. Place Ethan's room at public/models/room.glb.`,
    error,
  );
}

try {
  await loadEthanObject();
} catch (error) {
  console.warn(
    `[roomfolio] Ethan object not loaded yet (${ETHAN_OBJECT_URL}). Drop the desk GLB into public/models/ethan-objects/.`,
    error,
  );
}

try {
  await loadShariqObjects();
} catch (error) {
  console.warn(
    '[roomfolio] Shariq objects preview failed. Drop GLBs into public/models/shariq-objects/.',
    error,
  );
}

try {
  await loadEisaObjects();
} catch (error) {
  console.warn('[roomfolio] Failed to load Eisa objects', error);
}

animate();

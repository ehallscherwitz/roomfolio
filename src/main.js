import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const ROOM_MODEL_URL = '/models/room.glb';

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
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1c1f);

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
controls.minDistance = 1.2;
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

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const contentRoot = new THREE.Group();
contentRoot.name = 'roomContent';
scene.add(contentRoot);

function clearContent() {
  while (contentRoot.children.length > 0) {
    const child = contentRoot.children[0];
    contentRoot.remove(child);
    child.traverse?.((obj) => {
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
}

function frameObject(object3d) {
  const box = new THREE.Box3().setFromObject(object3d);
  if (box.isEmpty()) return;

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5 || 1;

  controls.target.copy(center);
  controls.minDistance = Math.max(radius * 0.35, 0.5);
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

async function loadRoomModel() {
  const loader = new GLTFLoader();
  // GLTFLoader includes KHR_lights_punctual by default (Blender lamp/sun → scene lights).
  const gltf = await loader.loadAsync(ROOM_MODEL_URL);
  clearContent();
  contentRoot.add(gltf.scene);

  gltf.scene.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
    if (obj.isLight) {
      obj.castShadow = true;
    }
  });

  const punctualCount = countPunctualLights(gltf.scene);
  fallbackLights.visible = punctualCount === 0;
  if (punctualCount > 0) {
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

function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

window.addEventListener('resize', onResize);

function animate() {
  controls.update();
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

animate();

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** Drop Ethan's finished room here when ready. */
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

const hemi = new THREE.HemisphereLight(0xf0f4ff, 0x3d3428, 0.85);
scene.add(hemi);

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
scene.add(key);

const fill = new THREE.DirectionalLight(0xb8d4ff, 0.35);
fill.position.set(-3, 2, -2);
scene.add(fill);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const contentRoot = new THREE.Group();
contentRoot.name = 'roomContent';
scene.add(contentRoot);

function createPlaceholderRoom() {
  const group = new THREE.Group();
  group.name = 'placeholderRoom';

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xc4b39a,
    roughness: 0.85,
    metalness: 0.05,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe8e2d6,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x2f5d50,
    roughness: 0.55,
    metalness: 0.1,
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const back = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), wallMat);
  back.position.set(0, 1.5, -3);
  back.receiveShadow = true;
  group.add(back);

  const left = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), wallMat);
  left.rotation.y = Math.PI / 2;
  left.position.set(-3, 1.5, 0);
  left.receiveShadow = true;
  group.add(left);

  const right = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), wallMat);
  right.rotation.y = -Math.PI / 2;
  right.position.set(3, 1.5, 0);
  right.receiveShadow = true;
  group.add(right);

  const pedestal = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.9, 1.2),
    accentMat,
  );
  pedestal.position.set(0, 0.45, -0.4);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 512;
  labelCanvas.height = 256;
  const ctx = labelCanvas.getContext('2d');
  ctx.fillStyle = '#101218';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#f2f0ea';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PLACEHOLDER ROOM', 256, 110);
  ctx.font = '28px sans-serif';
  ctx.fillStyle = '#9aa3ad';
  ctx.fillText('Replace with /models/room.glb', 256, 160);

  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(labelCanvas) }),
  );
  label.position.set(0, 1.7, -0.4);
  group.add(label);

  return group;
}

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
  camera.position.set(
    center.x + radius * 1.6,
    center.y + radius * 0.9,
    center.z + radius * 1.8,
  );
  controls.update();
}

async function loadRoomModel() {
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(ROOM_MODEL_URL);
    clearContent();
    contentRoot.add(gltf.scene);
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    frameObject(gltf.scene);
    console.info(`[roomfolio] Loaded room model: ${ROOM_MODEL_URL}`);
  } catch (error) {
    clearContent();
    const placeholder = createPlaceholderRoom();
    contentRoot.add(placeholder);
    frameObject(placeholder);
    console.info(
      `[roomfolio] No model at ${ROOM_MODEL_URL}; using placeholder room.`,
      error?.message ?? error,
    );
  }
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

await loadRoomModel();
animate();

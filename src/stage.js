import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/* ============================================================================
   SHARED STAGE PLUMBING — Ferric foundry edition
   Sculta models are Z-up. GLB export converts to Y-up (x, y, z) -> (x, z, -y).
   Every loaded mesh geometry is rotated +90deg about X once, which maps it back
   to the original Sculta coordinate frame: +X right, +Y up-screen, +Z toward
   the viewer. All scene code (cameras, lights, pivots) talks Sculta coords.
   ========================================================================== */

export const Z_AXIS = new THREE.Vector3(0, 0, 1);

export function cssTokens() {
  const cs = getComputedStyle(document.documentElement);
  const g = (n) => cs.getPropertyValue(n).trim();
  return {
    stock: document.documentElement.getAttribute('data-stock') || 'paper',
    ground: g('--ground'),
    stockAlt: g('--stock-alt'),
    ink: g('--ink'),
    lead: g('--lead'),
    oxide: g('--oxide'),
    patina: g('--patina'),
    slab: g('--slab'),
    slabInk: g('--slab-ink'),
    slabLead: g('--slab-lead'),
    slabOxide: g('--slab-oxide'),
    slabPatina: g('--slab-patina'),
    hairline: g('--hairline'),
    hairlineStrong: g('--hairline-strong'),
  };
}

function b64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Parse one embedded Sculta GLB into a flat Three.js group in Sculta coordinates.
 *
 * The GLB exporter keeps shared/instanced nodes as separate nodes with local
 * transforms. Each mesh's node world-matrix is baked into a private clone of
 * its geometry and the result is rotated +90deg about X:
 *   glTF (x, y_g, z_g)  ->  Sculta (x, -z_g, y_g)   [X right, Y up-screen, Z toward viewer]
 * The returned group therefore has identity transforms and children named after
 * the Sculta part names.
 */
export async function loadModel(name) {
  // Normal path: fetch the .glb on demand (hero on boot, below-fold scenes
  // when their canvas nears the viewport) so no base64 bundle is shipped.
  // The embedded bundle is loaded only under file://, where fetch of local
  // files is blocked; if it is present, prefer it.
  const b64 = (window.FERRIC_MODELS || window.SQLITE_RS_MODELS || {})[name];
  let buf;
  if (b64) {
    buf = b64ToArrayBuffer(b64);
  } else {
    const res = await fetch('assets/models/' + name + '.glb');
    if (!res.ok) throw new Error('Missing 3D model: ' + name + ' (HTTP ' + res.status + ')');
    buf = await res.arrayBuffer();
  }
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buf, '');
  const src = gltf.scene;
  src.updateMatrixWorld(true);
  const meshes = [];
  src.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  const out = new THREE.Group();
  out.name = name;
  for (const m of meshes) {
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    geo.rotateX(Math.PI / 2);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, m.material);
    mesh.name = m.name;
    out.add(mesh);
  }
  return out;
}

/** Map of mesh name -> mesh for every named part in a loaded scene. */
export function partsOf(root) {
  const map = {};
  root.traverse((o) => {
    if (o.isMesh) map[o.name] = o;
  });
  return map;
}

/** Re-colour GLB materials by their Sculta material name. */
export function themeByMaterial(root, defs) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const d = defs[o.material.name];
    if (!d) return;
    if (d.color) o.material.color.set(d.color);
    if (d.metalness !== undefined) o.material.metalness = d.metalness;
    if (d.roughness !== undefined) o.material.roughness = d.roughness;
    if (d.emissive) o.material.emissive.set(d.emissive);
    if (d.emissiveIntensity !== undefined) o.material.emissiveIntensity = d.emissiveIntensity;
    o.material.needsUpdate = true;
  });
}

/** Palette for the FORGE CORE hero sculpture, keyed to the active stock. */
export function forgeDefs(t) {
  const iron = t.stock === 'iron';
  return {
    core_iron: { color: iron ? '#38342f' : '#1d1b19', metalness: 0.58, roughness: 0.44 },
    core_brass: { color: iron ? '#8f7c59' : '#7c6b4f', metalness: 0.78, roughness: 0.32 },
    core_oxide: { color: iron ? t.slabOxide : t.oxide, metalness: 0.36, roughness: 0.38 },
    core_bone: { color: iron ? '#d6cfc1' : '#e7e2d8', metalness: 0.10, roughness: 0.56 },
    core_cell: { color: iron ? '#a49d90' : '#c8c1b3', metalness: 0.10, roughness: 0.58 },
    core_stamp: { color: iron ? '#f0ece2' : '#f3efe6', metalness: 0.16, roughness: 0.44 },
    core_hot: {
      color: iron ? '#e25a32' : '#d4482a',
      metalness: 0.32,
      roughness: 0.38,
      emissive: iron ? '#b3300f' : '#a82a10',
      emissiveIntensity: 0.42,
    },
  };
}

/** Palette for the PARITY SEAL (always sits on the cast-iron proof slab). */
export function parityDefs() {
  return {
    parity_iron: { color: '#35312c', metalness: 0.58, roughness: 0.42 },
    parity_oxide: { color: '#E0562D', metalness: 0.34, roughness: 0.34, emissive: '#7c1f0b', emissiveIntensity: 0.28 },
    parity_brass: { color: '#a48d65', metalness: 0.80, roughness: 0.30 },
    parity_bone: { color: '#f1ece2', metalness: 0.10, roughness: 0.48 },
  };
}

/** Palette for the BTREE RIG (architecture plate). */
export function btreeDefs(t) {
  const iron = t.stock === 'iron';
  return {
    btree_iron: { color: iron ? '#38342f' : '#1d1b19', metalness: 0.58, roughness: 0.44 },
    btree_brass: { color: iron ? '#8f7c59' : '#7c6b4f', metalness: 0.78, roughness: 0.32 },
    btree_oxide: { color: iron ? t.slabOxide : t.oxide, metalness: 0.36, roughness: 0.38 },
    btree_bone: { color: iron ? '#d6cfc1' : '#e7e2d8', metalness: 0.10, roughness: 0.56 },
    btree_hot: {
      color: iron ? '#e25a32' : '#d4482a',
      metalness: 0.32,
      roughness: 0.38,
      emissive: iron ? '#b3300f' : '#a82a10',
      emissiveIntensity: 0.42,
    },
  };
}

/** Palette for the WAL DRUM (durability interlude). */
export function drumDefs(t) {
  const iron = t.stock === 'iron';
  return {
    drum_iron: { color: iron ? '#38342f' : '#1d1b19', metalness: 0.58, roughness: 0.44 },
    drum_brass: { color: iron ? '#8f7c59' : '#7c6b4f', metalness: 0.78, roughness: 0.32 },
    drum_oxide: { color: iron ? t.slabOxide : t.oxide, metalness: 0.36, roughness: 0.38 },
    drum_bone: { color: iron ? '#d6cfc1' : '#e7e2d8', metalness: 0.10, roughness: 0.56 },
    drum_hot: {
      color: iron ? '#e25a32' : '#d4482a',
      metalness: 0.32,
      roughness: 0.38,
      emissive: iron ? '#b3300f' : '#a82a10',
      emissiveIntensity: 0.42,
    },
  };
}

let roomEnv = null;
function getRoomEnv() {
  if (!roomEnv) roomEnv = new RoomEnvironment();
  return roomEnv;
}

/** Create a transparent WebGL stage backed by a canvas. */
export function createStage(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = opts.toneMapping ?? THREE.NeutralToneMapping;
  renderer.toneMappingExposure = opts.exposure ?? 1.02;
  if (opts.shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(getRoomEnv(), 0.04).texture;
  scene.environmentIntensity = opts.envIntensity ?? 0.55;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(opts.fov ?? 26, 1, 0.1, 300);
  camera.up.set(0, 0, 1);

  return {
    canvas,
    renderer,
    scene,
    camera,
    width: 0,
    height: 0,
    visible: true,
  };
}

/** Sync renderer + camera to the canvas' CSS box. Returns true if size changed. */
export function resizeStage(stage) {
  const c = stage.canvas;
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (!w || !h) return false;
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.round(w * pr);
  const bh = Math.round(h * pr);
  if (c.width !== bw || c.height !== bh || stage.width !== w || stage.height !== h) {
    stage.renderer.setPixelRatio(pr);
    stage.renderer.setSize(w, h, false);
    stage.width = w;
    stage.height = h;
    stage.camera.aspect = w / h;
    stage.camera.updateProjectionMatrix();
    return true;
  }
  return false;
}

/** Place camera on a sphere around target looking at it (Sculta Z-up). */
export function aimCamera(camera, target, elevationDeg, distance, azimuthDeg = 0) {
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  // elevation: 90deg = straight from +Z above; 0deg = level with the horizon.
  const horizontal = Math.cos(el);
  const x = Math.sin(az) * horizontal * distance;
  const y = -Math.cos(az) * horizontal * distance;
  const z = Math.sin(el) * distance;
  camera.position.set(target.x + x, target.y + y, target.z + z);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

/** Distance needed for a perspective camera to fit halfWidth x halfHeight at target. */
export function fitDistance(camera, halfW, halfH, margin = 1.06) {
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const aspect = camera.aspect || 1;
  const dW = halfW / (t * aspect);
  const dH = halfH / t;
  return Math.max(dW, dH) * margin;
}

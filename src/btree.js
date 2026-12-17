import * as THREE from 'three';
import {
  createStage, resizeStage, aimCamera, fitDistance, loadModel, partsOf,
  themeByMaterial, btreeDefs,
} from './stage.js';

/* ============================================================================
   FIG 02.A — BTREE RIG
   A Sculta-built three-level B-tree on a cast-iron bed. A brass seek bead
   walks root -> branch 1 -> leaf 3 -> root; the active page glows oxide and
   lifts a hair off the bed. The camera drifts slowly around the rig.
   ========================================================================== */

const CYCLE = 7.5; // seconds for one full seek round-trip

const ROOT = new THREE.Vector3(0, 1.62, 0.92);
const BRANCH = new THREE.Vector3(0, 0.22, 0.92);
const LEAF = new THREE.Vector3(0.55, -1.25, 0.92);

// phase stops: [time, point, target page]
const STOPS = [
  [0.00, ROOT, 'btree_root'],
  [0.13, ROOT, 'btree_root'],
  [0.40, BRANCH, 'btree_branch_1'],
  [0.50, BRANCH, 'btree_branch_1'],
  [0.77, LEAF, 'btree_leaf_3'],
  [0.88, LEAF, 'btree_leaf_3'],
  [1.00, ROOT, 'btree_root'],
];

const NODE_NAMES = [
  'btree_root',
  'btree_branch_0', 'btree_branch_1', 'btree_branch_2',
  'btree_leaf_0', 'btree_leaf_1', 'btree_leaf_2',
  'btree_leaf_3', 'btree_leaf_4', 'btree_leaf_5',
];

function easeInOut(u) {
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export async function createBtree(canvas, ctx) {
  const stage = createStage(canvas, {
    fov: 26, exposure: 1.05, envIntensity: 0.56, shadows: true,
    toneMapping: THREE.ACESFilmicToneMapping,
  });
  const { scene, camera, renderer } = stage;
  const motion = ctx.motion !== false;

  // ---- lights ----
  const key = new THREE.DirectionalLight(0xfff4e6, 2.45);
  key.position.set(-6, -7, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 40;
  key.shadow.bias = -0.0008;
  key.shadow.radius = 3;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.62);
  fill.position.set(7, -3, 6);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffd9bd, 0.5);
  rim.position.set(1, 8, 5);
  scene.add(rim);

  scene.add(new THREE.AmbientLight(0xffffff, 0.32));

  // ---- ground shadow catcher ----
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.15 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), shadowMat);
  ground.position.z = -0.012;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- model ----
  const root = await loadModel('btree_rig');
  scene.add(root);
  root.updateMatrixWorld(true);
  const parts = partsOf(root);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      // private material per mesh so one page can glow without lighting the rest
      if (o.material) o.material = o.material.clone();
    }
  });

  const nodes = {};
  const heat = {};
  for (const n of NODE_NAMES) {
    if (parts[n]) {
      nodes[n] = parts[n];
      heat[n] = 0;
    }
  }

  const bead = parts.btree_bead;
  const halo = parts.btree_halo;
  // geometry is baked at the root page position (0, 1.62, 0.88)
  const beadBase = new THREE.Vector3(0, 1.62, 0.88);
  const haloBase = new THREE.Vector3(0, 1.62, 0.88);

  // ---- camera / scroll state ----
  const target = new THREE.Vector3(0, -0.05, 0.78);
  let distance = 13;
  let scrollP = 0;
  let targetScroll = 0;
  let activeEmissive = '#a82a10';

  function setScroll(p) {
    targetScroll = THREE.MathUtils.clamp(p, 0, 1);
  }

  function applyTheme(t) {
    themeByMaterial(root, btreeDefs(t));
    activeEmissive = t.oxide || '#C93B1E';
    const iron = t.stock === 'iron';
    shadowMat.opacity = iron ? 0.0 : 0.15;
    key.intensity = iron ? 2.25 : 2.45;
    fill.intensity = iron ? 0.85 : 0.62;
    renderer.toneMappingExposure = iron ? 1.11 : 1.05;
  }

  function sample(phase) {
    let i = 0;
    while (i < STOPS.length - 2 && phase > STOPS[i + 1][0]) i++;
    const [t0, p0] = STOPS[i];
    const [t1, p1, node] = STOPS[i + 1];
    const u = t1 > t0 ? THREE.MathUtils.clamp((phase - t0) / (t1 - t0), 0, 1) : 1;
    const k = easeInOut(u);
    return {
      x: p0.x + (p1.x - p0.x) * k,
      y: p0.y + (p1.y - p0.y) * k,
      z: p0.z + (p1.z - p0.z) * k,
      node,
    };
  }

  function update(dt, nowMs) {
    const step = dt || 0.016;
    const t = motion ? nowMs / 1000 : 0;
    if (!motion) scrollP = 0;
    else if (dt === 0) scrollP = targetScroll;
    else scrollP += (targetScroll - scrollP) * (1 - Math.exp(-10 * step));
    const phase = motion ? ((t / CYCLE) % 1 + 1) % 1 : 0.82;
    const pt = sample(phase);

    // bead + halo
    const bob = motion ? Math.sin(t * 3.1) * 0.035 : 0;
    if (bead) {
      bead.position.set(pt.x - beadBase.x, pt.y - beadBase.y, pt.z - beadBase.z + bob);
    }
    if (halo) {
      // Geometry is baked around haloBase, so scale must pivot about that point.
      const s = motion ? 1 + 0.12 * Math.sin(t * 4.2) : 1;
      halo.scale.set(s, s, s);
      halo.position.set(
        pt.x - haloBase.x * s,
        pt.y - haloBase.y * s,
        pt.z + bob - haloBase.z * s,
      );
      halo.rotation.z = motion ? t * 1.35 : 0.35;
    }

    // active page glow + slight lift
    const k = 1 - Math.exp(-step * 7);
    for (const n of Object.keys(nodes)) {
      const targetHeat = n === pt.node ? 1 : 0;
      heat[n] += (targetHeat - heat[n]) * k;
      const h = heat[n];
      const mesh = nodes[n];
      mesh.position.z = h * 0.045;
      if (mesh.material) {
        mesh.material.emissive.set(activeEmissive);
        mesh.material.emissiveIntensity = h * 0.42;
      }
    }

    // slow camera drift, nudged by the section's scroll position
    const az = -18 + Math.sin(t * 0.16) * 7 + (scrollP - 0.5) * 8;
    const el = 36 + Math.sin(t * 0.11) * 2.5;
    aimCamera(camera, target, el, distance, az);
  }

  function resize() {
    if (!resizeStage(stage)) return;
    distance = fitDistance(camera, 3.72, 2.72, 1.08);
    aimCamera(camera, target, 36, distance, -18);
  }

  function render() {
    renderer.render(scene, camera);
  }

  applyTheme(ctx.tokens());
  resize();
  update(0, 0);
  render();

  return { stage, update, render, resize, applyTheme, setScroll };
}

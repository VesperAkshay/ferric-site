import * as THREE from 'three';
import {
  createStage, resizeStage, aimCamera, fitDistance, loadModel, partsOf,
  themeByMaterial, parityDefs,
} from './stage.js';

/* ============================================================================
   PLATE 04.A — PARITY SEAL
   A Sculta-built armillary gyroscope: three gimballed rings (iron, oxide,
   brass) around a bone-white "0". It sits on the cast-iron proof slab and
   rotates at a calm, constant pace — a zero that never wobbles out of phase.
   ========================================================================== */

export async function createSeal(canvas, ctx) {
  const stage = createStage(canvas, {
    fov: 24, exposure: 1.12, envIntensity: 0.66, shadows: false,
    toneMapping: THREE.ACESFilmicToneMapping,
  });
  const { scene, camera, renderer } = stage;
  const motion = ctx.motion !== false;

  // ---- lights ----
  const key = new THREE.DirectionalLight(0xfff2e2, 2.6);
  key.position.set(-5, -7, 10);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
  fill.position.set(6, 4, 5);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffc9a8, 0.85);
  rim.position.set(2, 6, -4);
  scene.add(rim);

  scene.add(new THREE.AmbientLight(0xffffff, 0.34));

  // ---- model ----
  const root = await loadModel('parity_seal');
  scene.add(root);
  root.updateMatrixWorld(true);
  const parts = partsOf(root);

  function makePivot(names) {
    const pivot = new THREE.Group();
    root.add(pivot);
    for (const n of names) if (parts[n]) pivot.attach(parts[n]);
    return pivot;
  }
  // iron ring carries the 12 brass tick marks
  const ironPivot = makePivot(['parity_ring_iron', 'parity_ticks']);
  const oxidePivot = makePivot(['parity_ring_oxide']);
  const flatPivot = makePivot(['parity_ring_flat']);
  const zeroPivot = makePivot(['parity_zero']);

  const target = new THREE.Vector3(0, 0, 0);
  let distance = 12;
  let scrollP = 0;
  let targetScroll = 0;

  const CAM_EL = 38;
  const CAM_AZ = -16;

  function setScroll(p) {
    targetScroll = THREE.MathUtils.clamp(p, 0, 1);
  }

  function applyTheme(t) {
    themeByMaterial(root, parityDefs());
    renderer.toneMappingExposure = t && t.stock === 'iron' ? 1.16 : 1.12;
  }

  function update(dt, nowMs) {
    const step = dt || 0.016;
    const t = motion ? nowMs / 1000 : 0;
    if (!motion) scrollP = 0;
    else if (dt === 0) scrollP = targetScroll;
    else scrollP += (targetScroll - scrollP) * (1 - Math.exp(-10 * step));
    const s = motion ? scrollP : 0;

    // Three armillary hoops, each kept well open to the camera so no ring
    // collapses into an edge-on bar. Scroll opens the gimbal and rolls the
    // zero; the rings never wobble out of phase.
    ironPivot.rotation.x = -0.32 + Math.sin(t * 0.52) * 0.22 + s * 0.38;
    ironPivot.rotation.y = Math.sin(t * 0.37) * 0.18 + s * 0.16;

    oxidePivot.rotation.set(
      0.18 + Math.sin(t * 0.31 + 0.4) * 0.10,
      -0.95 + Math.sin(t * 0.43 + 1.1) * 0.20 + s * 0.55,
      0,
    );

    flatPivot.rotation.x = 0.22 + Math.sin(t * 0.40 + 2.2) * 0.16 + s * 0.25;
    flatPivot.rotation.y = Math.cos(t * 0.34 + 1.2) * 0.16 + s * 0.22;

    zeroPivot.rotation.set(0.14, 0.04, t * 0.24 + s * 0.65);
    zeroPivot.position.z = Math.sin(t * 1.05) * 0.07 + s * 0.08;

    const az = CAM_AZ + Math.sin(t * 0.22) * 10 + s * 14;
    aimCamera(camera, target, CAM_EL + s * 3, distance, az);
  }

  function resize() {
    if (!resizeStage(stage)) return;
    distance = fitDistance(camera, 2.15, 2.15, 1.02);
    aimCamera(camera, target, CAM_EL, distance, CAM_AZ);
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

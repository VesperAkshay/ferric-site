import * as THREE from 'three';
import {
  createStage, resizeStage, aimCamera, fitDistance, loadModel, partsOf,
  themeByMaterial, forgeDefs,
} from './stage.js';

/* ============================================================================
   PLATE 00 — FORGE CORE
   A Sculta-built cast-iron hex plinth carrying three 4KB page plates, a WAL
   ring that rotates around the base, a floating commit reticle, and an
   Fe-26 / FORMAT 3 nameplate. Drag to orbit; auto-rotate can be paused.
   ========================================================================== */

const RING_PIVOT_Z = 0.60;
const RETICLE_Z = 3.42;
const BASE_AZ = -24;
const BASE_EL = 27;

export async function createHero(canvas, ctx) {
  const stage = createStage(canvas, {
    fov: 24, exposure: 1.06, envIntensity: 0.58, shadows: true,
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
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.16 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), shadowMat);
  ground.position.z = -0.012;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- model ----
  const root = await loadModel('forge_core');
  scene.add(root);
  root.updateMatrixWorld(true);

  const parts = partsOf(root);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  // Page-stack pivot: the plinth stays grounded while the three page plates
  // and their cells descend as the overture scrolls.
  const stackPivot = new THREE.Group();
  root.add(stackPivot);
  for (const n of [
    'core_page_0', 'core_page_0_edge',
    'core_page_1', 'core_page_1_edge',
    'core_page_2', 'core_cells', 'core_cells_hot',
  ]) {
    if (parts[n]) stackPivot.attach(parts[n]);
  }

  // WAL ring pivot (ring + frames + hot frame orbit the plinth)
  const ringPivot = new THREE.Group();
  ringPivot.position.set(0, 0, RING_PIVOT_Z);
  root.add(ringPivot);
  for (const n of ['core_ring', 'core_ring_frames', 'core_ring_hot']) {
    if (parts[n]) ringPivot.attach(parts[n]);
  }

  // Reticle pivot (floats above the page stack)
  const reticlePivot = new THREE.Group();
  reticlePivot.position.set(0, 0, RETICLE_Z);
  root.add(reticlePivot);
  if (parts.core_reticle) reticlePivot.attach(parts.core_reticle);

  const hotMeshes = [];
  root.traverse((o) => {
    if (o.isMesh && o.material && o.material.name === 'core_hot') hotMeshes.push(o);
  });

  // ---- orbit state ----
  const target = new THREE.Vector3(0, 0, 1.72);
  const orb = { az: 0, el: 0, tAz: 0, tEl: 0, spin: 0 };
  let autoRotate = motion;
  let dragging = false;
  let dragId = null;
  let lastX = 0;
  let lastY = 0;
  let idleUntil = 0;
  let distance = 26;
  let scrollP = 0;
  let targetScroll = 0;

  function setScroll(p) {
    targetScroll = THREE.MathUtils.clamp(p, 0, 1);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    dragId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.classList.add('is-dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== dragId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    orb.tAz -= (dx / w) * Math.PI * 1.9;
    orb.tEl += (dy / h) * Math.PI * 0.9;
    orb.tEl = THREE.MathUtils.clamp(orb.tEl, -0.22, 0.52);
    idleUntil = performance.now() + 3500;
  });
  const endDrag = (e) => {
    if (!dragging || (e && e.pointerId !== dragId)) return;
    dragging = false;
    dragId = null;
    canvas.classList.remove('is-dragging');
    idleUntil = performance.now() + 2200;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);
  canvas.addEventListener('dblclick', () => resetView());

  function resetView() {
    orb.tAz = 0;
    orb.tEl = 0;
    idleUntil = performance.now() + 1200;
  }

  function setAutoRotate(on) {
    autoRotate = !!on;
  }

  function updateCamera(s = 0) {
    const az = BASE_AZ + orb.az + orb.spin + s * 26;
    const el = THREE.MathUtils.clamp(BASE_EL + orb.el * 57.2958 - s * 4.5, 10, 62);
    aimCamera(camera, target, el, distance * (1 + s * 0.035), az);
  }

  function applyTheme(t) {
    themeByMaterial(root, forgeDefs(t));
    const iron = t.stock === 'iron';
    shadowMat.opacity = iron ? 0.0 : 0.16;
    key.intensity = iron ? 2.25 : 2.45;
    fill.intensity = iron ? 0.85 : 0.62;
    renderer.toneMappingExposure = iron ? 1.12 : 1.06;
  }

  function update(dt, nowMs) {
    const step = dt || 0.016;
    const t = motion ? nowMs / 1000 : 0;
    if (!motion) scrollP = 0;
    else if (dt === 0) scrollP = targetScroll;
    else scrollP += (targetScroll - scrollP) * (1 - Math.exp(-10 * step));
    // Scroll-linked descent: 0 = page stack suspended above the plinth,
    // 1 = pages settled, fanned open, camera swung round.
    const raw = motion ? scrollP : 0;
    const s = raw * raw * (3 - 2 * raw);

    // Idle auto-rotate may be switched on explicitly even under reduced motion;
    // ambient ring/reticle animation only runs when motion is allowed.
    if (autoRotate && !dragging && nowMs > idleUntil) {
      orb.spin += step * 0.22;
    }
    const k = 1 - Math.pow(0.0001, step);
    orb.az += (orb.tAz - orb.az) * k;
    orb.el += (orb.tEl - orb.el) * k;
    updateCamera(s);

    if (motion) {
      // The page stack comes down onto the plinth as the overture scrolls.
      stackPivot.position.z = (1 - s) * 1.25;
      if (parts.core_page_1) parts.core_page_1.position.z = s * 0.22;
      if (parts.core_page_1_edge) parts.core_page_1_edge.position.z = s * 0.22;
      const bob = Math.sin(t * 0.9 + 0.4) * 0.016;
      const lift2 = bob + s * 0.52;
      for (const n of ['core_page_2', 'core_cells', 'core_cells_hot']) {
        if (parts[n]) parts[n].position.z = lift2;
      }

      // WAL ring slowly orbits the plinth, commit bead pulses
      if (parts.core_ring) ringPivot.rotation.z = t * 0.32 + s * 2.4;
      if (parts.core_reticle) {
        reticlePivot.rotation.z = t * 0.4 + s * 0.9;
        reticlePivot.position.z = RETICLE_Z + s * 0.8 + Math.sin(t * 1.15) * 0.075;
      }
      const pulse = 0.42 + 0.22 * Math.sin(t * 2.3) + s * 0.28;
      for (const m of hotMeshes) {
        m.material.emissiveIntensity = pulse;
      }
    }
  }

  function resize() {
    if (!resizeStage(stage)) return;
    const aspect = camera.aspect || 1;
    // narrow portrait canvases need a little more headroom around the ring
    const halfW = aspect < 1 ? 4.9 : 4.55;
    const halfH = aspect < 1 ? 4.55 : 4.1;
    distance = fitDistance(camera, halfW, halfH, 1.0);
    updateCamera();
  }

  function render() {
    renderer.render(scene, camera);
  }

  applyTheme(ctx.tokens());
  resize();
  update(0, 0);
  render();

  return { stage, update, render, resize, applyTheme, resetView, setAutoRotate, setScroll, isAutoRotate: () => autoRotate };
}

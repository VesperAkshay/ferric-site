import * as THREE from 'three';
import {
  createStage, resizeStage, aimCamera, fitDistance, loadModel, partsOf,
  themeByMaterial, drumDefs,
} from './stage.js';

/* ============================================================================
   FIG 02.B — WAL DRUM
   A Sculta-built cast-iron journal drum ringed with alternating oxide and bone
   WAL frames, a brass read head, a checkpoint hoop, and a hot commit bead.
   The drum turns under the head; the bead circles the head like a commit
   waiting to be fsynced. Scroll position nudges the camera and spin.
   ========================================================================== */

export async function createDrum(canvas, ctx) {
  const stage = createStage(canvas, {
    fov: 26, exposure: 1.06, envIntensity: 0.6, shadows: false,
    toneMapping: THREE.ACESFilmicToneMapping,
  });
  const { scene, camera, renderer } = stage;
  const motion = ctx.motion !== false;

  // ---- lights ----
  const key = new THREE.DirectionalLight(0xfff2e2, 2.55);
  key.position.set(-5, -7, 11);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
  fill.position.set(7, 3, 6);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffc9a8, 0.8);
  rim.position.set(2, 6, -4);
  scene.add(rim);

  scene.add(new THREE.AmbientLight(0xffffff, 0.32));

  // ---- model ----
  const root = await loadModel('wal_drum');
  scene.add(root);
  root.updateMatrixWorld(true);
  const parts = partsOf(root);

  function makePivot(names, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    root.add(pivot);
    for (const n of names) if (parts[n]) pivot.attach(parts[n]);
    return pivot;
  }

  // Drum axis is Sculta X; pivot at the drum centre.
  const drumPivot = makePivot(
    ['drum_body', 'drum_caps', 'drum_boss', 'drum_frames', 'drum_frames_bone'],
    0, 0, 1.75,
  );
  const head = parts.drum_head;
  const hoop = parts.drum_hoop;
  const commit = parts.drum_commit;
  const commitBase = new THREE.Vector3(0.80, 0, 3.72);
  if (commit) {
    commit.geometry.computeBoundingBox();
    commit.geometry.boundingBox.getCenter(commitBase);
  }

  const hotMeshes = [];
  root.traverse((o) => {
    if (o.isMesh && o.material && o.material.name === 'drum_hot') hotMeshes.push(o);
  });

  // ---- state ----
  const target = new THREE.Vector3(0, 0, 1.58);
  let distance = 12;
  let scrollP = 0;
  let targetScroll = 0;

  function setScroll(p) {
    targetScroll = THREE.MathUtils.clamp(p, 0, 1);
  }

  function applyTheme(t) {
    themeByMaterial(root, drumDefs(t));
    const iron = t.stock === 'iron';
    key.intensity = iron ? 2.3 : 2.55;
    fill.intensity = iron ? 0.9 : 0.7;
    renderer.toneMappingExposure = iron ? 1.12 : 1.06;
  }

  function update(dt, nowMs) {
    const step = dt || 0.016;
    const t = motion ? nowMs / 1000 : 0;
    if (!motion) scrollP = 0;
    else if (dt === 0) scrollP = targetScroll;
    else scrollP += (targetScroll - scrollP) * (1 - Math.exp(-10 * step));
    const s = motion ? scrollP : 0;

    // Drum turns around its X axis; scroll gives it a little extra rotation.
    drumPivot.rotation.x = (motion ? t * 0.34 : 0.35) + s * 0.9;

    // Hoop rides up and down the drum like a checkpoint gate.
    if (hoop) {
      hoop.position.z = motion ? Math.sin(t * 0.85) * 0.12 : 0;
    }

    // Read head ticks as frames pass under it.
    if (head) {
      head.position.z = motion
        ? Math.sin(t * 3.0) * 0.03 + Math.sin(t * 7.1) * 0.015
        : 0;
    }

    // Commit bead circles the head, dipping toward the drum on each pass.
    if (commit) {
      const a = (motion ? t * 0.75 : 0.55) + s * 1.2;
      const nx = Math.cos(a) * 0.78;
      const ny = Math.sin(a) * 0.52;
      const nz = 3.72 + Math.sin(a * 2) * 0.14;
      commit.position.set(nx - commitBase.x, ny - commitBase.y, nz - commitBase.z);
    }

    // Hot bead pulse.
    const pulse = motion ? 0.42 + 0.22 * Math.sin(t * 2.4) : 0.5;
    for (const m of hotMeshes) {
      if (m.material) m.material.emissiveIntensity = pulse;
    }

    // Camera drifts; scroll leans the view around the drum.
    const az = -26 + Math.sin(t * 0.14) * 8 + (s - 0.5) * 12;
    const el = 31 + Math.sin(t * 0.1) * 2.5;
    aimCamera(camera, target, el, distance, az);
  }

  function resize() {
    if (!resizeStage(stage)) return;
    distance = fitDistance(camera, 3.15, 2.68, 1.08);
    aimCamera(camera, target, 31, distance, -26);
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

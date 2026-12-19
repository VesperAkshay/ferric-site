/* Three.js scene factories, bundled separately from the UI entry so the
   ~600 KB of WebGL code stays off the critical path. src/main.js injects
   this bundle (and the embedded-models bundle) once the page is idle,
   then reads the factories from window.__ferricScenes. */
import { createHero } from './hero.js';
import { createSeal } from './seal.js';
import { createBtree } from './btree.js';
import { createDrum } from './drum.js';

window.__ferricScenes = { createHero, createSeal, createBtree, createDrum };

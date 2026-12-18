import Lenis from 'lenis';
import { cssTokens } from './stage.js';
import { createHero } from './hero.js';
import { createSeal } from './seal.js';
import { createBtree } from './btree.js';
import { createDrum } from './drum.js';

/* ============================================================================
   Ferric product site — foundry edition
   Core UI runs immediately; interactive Three.js stages layer on top.
   ========================================================================== */

function el(tag, props, children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  if (children) {
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      node.append(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

/* ----------------------------------------------------------------------------
   DATA — architecture flow, capability ledger, benchmark scorecards
   ---------------------------------------------------------------------------- */

const FLOWS = {
  read: {
    title: 'Prepared SELECT, streamed out',
    steps: [
      ['01', 'Parse & plan', 'Zero-copy byte tokenizer and Pratt expression parser build the statement. Catalog and sqlite_stat1 statistics feed a cost-based, dynamic-programming join-order planner.'],
      ['02', 'Pin pages', 'The pager fetches pages through an O(1) LRU PageCache and pins them with RAII Page / PageMut guards. In WAL mode every reader holds a consistent WalIndex snapshot.'],
      ['03', 'Stream rows', 'The executor streams batches instead of materialising whole result sets: covering-index scans, HashJoin, Top-N LIMIT, all under the max_operator_memory budget.'],
      ['04', 'Lend results', 'Rows and MappedRows lend decoded values to your closure. FromSql conversions stay strict about integer, real, text, blob, and NULL.'],
    ],
    note: 'Covering-index scans and ORDER BY … LIMIT paths avoid sorting the full table.',
  },
  write: {
    title: 'One statement, atomically undone if it fails',
    steps: [
      ['01', 'Begin', 'A transaction — implicit or explicit — opens against the pager. Nested SAVEPOINTs are RAII-scoped and unwind in reverse order.'],
      ['02', 'Mutate pinned pages', 'The executor writes through PageMut guards. Before-images are tracked as byte-exact PatchRanges so a failed statement can be rolled back without copying the whole file.'],
      ['03', 'Buffer dirty pages', 'Dirty pages are held in the pager cache (max_dirty_pages floor: 4,096). execute_mutations applies the statement’s writes atomically to the cache.'],
      ['04', 'Commit through the journal', 'DELETE mode writes a rollback journal before touching the database. WAL mode appends checksummed frames. Recovery on open replays or rolls back to the last committed state.'],
    ],
    note: 'OR IGNORE / OR REPLACE, UPSERT, and RETURNING all run through the same mutation path.',
  },
  checkpoint: {
    title: 'Move the WAL back into the database',
    steps: [
      ['01', 'Append frames', 'Every committed change is a WAL frame: page image, salts, and cumulative checksums stored in both little- and big-endian order.'],
      ['02', 'Snapshot readers', 'WalIndex tracks which frames belong to each snapshot, so readers keep a stable view while a writer appends past them.'],
      ['03', 'Checkpoint', 'PRAGMA wal_checkpoint(TRUNCATE) copies the latest page image for each frame back into the main database file.'],
      ['04', 'Truncate the WAL', 'Once copied, the -wal file is truncated to zero. A persistent WAL handle avoids re-opening it on every commit (WOpen = 0 in steady state).'],
    ],
    note: 'Baseline: wal_checkpoint_truncate runs in 1.904 ms (WAL + NORMAL) and 1.085 ms (WAL + FULL).',
  },
  recovery: {
    title: 'Crash in, committed state out',
    steps: [
      ['01', 'Detect on open', 'A hot rollback journal or a non-empty -wal file is noticed when the database is opened — no manual repair step.'],
      ['02', 'Rollback journal', 'Original page images from the journal are restored before the database file is trusted again.'],
      ['03', 'Replay the WAL', 'Frames are validated frame-by-frame from the last valid cumulative checksum chain; a torn or corrupt tail is discarded.'],
      ['04', 'Return to committed state', 'Uncommitted work is rolled back; committed transactions are recovered. The same paths are exercised by crash and TransientIo fault injection.'],
    ],
    note: 'Verified by 3,204 CLI fault cases, 16/16 sim_ci tests, and 6/6 fault_exhaustive tests (live_unusable = 0).',
  },
};

const CAPABILITIES = [
  {
    id: '01', cat: 'storage', title: 'Format 3 storage engine', status: 'SHIPPED', kind: 'ok',
    summary: 'B-tree table and index pages, overflow chains, freelist reuse, and catalog tables that follow the SQLite Format 3 specification.',
    details: [
      '100-byte database header, 4096-byte pages by default',
      'Table and index interior / leaf B-tree cells with multi-way overflow leaf splits',
      'Overflow page chains and multi-trunk freelist reuse',
      'sqlite_schema and sqlite_stat1 catalog tables',
    ],
  },
  {
    id: '02', cat: 'storage', title: 'Pager & buffer discipline', status: 'SHIPPED', kind: 'ok',
    summary: 'A pager that pins pages safely and can undo a single statement byte-for-byte.',
    details: [
      'O(1) LRU PageCache with RAII Page / PageMut pin guards',
      'max_dirty_pages floor (4,096) keeps the dirty-page cache bounded',
      'PatchRanges statement undo — rollback touches only changed byte ranges',
      'Atomic execute_mutations and a max_operator_memory budget',
    ],
  },
  {
    id: '03', cat: 'durability', title: 'Transactions & savepoints', status: 'SHIPPED', kind: 'ok',
    summary: 'Rollback journals, nested savepoints, and hot-journal recovery in DELETE mode.',
    details: [
      'SQLite Format 3 rollback journals (DELETE journal mode)',
      'Nested SAVEPOINT with RAII Savepoint guards',
      'OR IGNORE / OR REPLACE and RETURNING',
      'Hot-journal recovery when opening a database after a crash',
    ],
  },
  {
    id: '04', cat: 'durability', title: 'Write-ahead log & MVCC readers', status: 'SHIPPED', kind: 'ok',
    summary: 'A Format 3 -wal implementation with checksummed frames, snapshot readers, and truncating checkpoints.',
    details: [
      '-wal frames with little-endian and big-endian cumulative checksums',
      'WalIndex MVCC snapshots; a persistent WAL handle removes per-commit reopens',
      'PRAGMA wal_checkpoint(TRUNCATE)',
      'Live multi-process access for Ferric ↔ Ferric in WAL mode (DELETE-mode concurrent writers are a known gap — serialise writers)',
    ],
  },
  {
    id: '05', cat: 'sql', title: 'Broad SQL dialect', status: 'SHIPPED', kind: 'ok',
    summary: 'From CTEs and window functions to triggers, STRICT tables, and generated columns.',
    details: [
      'Window functions: OVER, named WINDOW, ROWS / RANGE / GROUPS frames, EXCLUDE',
      'UPDATE … FROM, aggregate FILTER (WHERE …), ORDER BY … NULLS FIRST / LAST',
      'CTEs, subqueries, compound SELECT, UPSERT, FOREIGN KEY enforcement, views',
      'STRICT tables, VIRTUAL / STORED generated columns, expression and partial indexes',
      'CREATE / DROP TRIGGER with OLD.* / NEW.*, WHEN, RAISE(…), PRAGMA recursive_triggers',
      'INTEGER PRIMARY KEY and VACUUM (AUTOINCREMENT semantics are a known gap)',
    ],
  },
  {
    id: '06', cat: 'sql', title: 'Planner, executor & Rust API', status: 'SHIPPED', kind: 'ok',
    summary: 'Cost-based join ordering, streaming operators, and an API built for embedding.',
    details: [
      'Dynamic-programming join ordering using sqlite_stat1 statistics',
      'Streaming RowStream, HashJoin, covering-index scans, Top-N LIMIT, O(1) DistinctSet',
      'OpenOptions, PreparedStatement, params![], strict FromSql',
      'Lending Rows / MappedRows, closure transactions, structured errors',
    ],
  },
  {
    id: '07', cat: 'safety', title: 'Verification harness', status: 'VERIFIED', kind: 'ok',
    summary: 'A deterministic differential oracle and fault injector — not a smoke test.',
    details: [
      'sqlite-sim generates deterministic SQL workloads and runs them in lockstep against SQLite 3.54.1',
      'Trace shrinker for minimising any divergence',
      'Crash and TransientIo fault injection',
      '120,000 / 120,000 steps across 480 / 480 seeds; 3,204 CLI fault cases; 16 / 16 sim_ci; 6 / 6 fault_exhaustive',
    ],
  },
  {
    id: '08', cat: 'safety', title: 'Safe Rust, zero dependencies', status: 'SHIPPED', kind: 'ok',
    summary: 'The workspace forbids unsafe code and depends on nothing outside std.',
    details: [
      '#![forbid(unsafe_code)] enforced workspace-wide',
      'Zero third-party crates in Cargo.lock — std only',
      'MSRV 1.89, Rust 2024 edition',
      'No C toolchain, no libsqlite3, no C build scripts',
    ],
  },
  {
    id: '09', cat: 'safety', title: 'Not implemented yet', status: 'KNOWN GAP', kind: 'no',
    summary: 'Known gaps to plan around before adopting Ferric.',
    details: [
      'WITHOUT ROWID tables — slated for v0.8.0',
      'INSTEAD OF view triggers',
      'VACUUM INTO',
      'AUTOINCREMENT semantics (keyword accepted; IDs can be reused)',
      'Concurrent writers in DELETE journal mode (use WAL, or serialise writers)',
      'SQLite C API and loadable extensions',
      'Mixing live Ferric processes with upstream sqlite3 processes (quiesce first — see Scope)',
    ],
  },
];

const CAT_LABELS = { all: 'ALL', storage: 'STORAGE', sql: 'SQL', durability: 'DURABILITY', safety: 'SAFETY' };

// [workload, Ferric median ms, SQLite 3.54.1 C median ms, published ratio (rs / C)]
const SUITES = [
  {
    id: 'delete-full',
    tab: 'DELETE + FULL',
    meta: '15 workloads',
    blurb: 'Rollback journal, synchronous = FULL. The most durable — and most demanding — DELETE-mode configuration.',
    workloads: [
      ['batch_insert_2000', 19.468, 8.034, 2.42],
      ['prepared_batch_insert_2000', 9.459, 4.336, 2.18],
      ['prepared_insert_2000_0idx', 2.560, 2.566, 1.00],
      ['prepared_insert_2000_1idx', 6.373, 3.342, 1.91],
      ['prepared_insert_2000_2idx', 11.563, 4.934, 2.34],
      ['prepared_update_500_indexed', 5.985, 2.138, 2.80],
      ['prepared_delete_500_indexed', 4.742, 2.114, 2.24],
      ['prepared_indexed_point_x200', 4.617, 9.425, 0.49, 'autocommit'],
      ['prepared_point_x1000_in_tx', 3.034, 0.606, 5.01],
      ['table_scan_count', 0.105, 0.092, 1.14],
      ['indexed_range_between', 0.196, 0.074, 2.65],
      ['inner_join_indexed', 0.025, 0.034, 0.74],
      ['aggregate_group_by', 0.200, 0.525, 0.38],
      ['create_index_2000', 7.576, 1.952, 3.88],
      ['vacuum_after_50pct_delete', 6.893, 2.239, 3.08],
    ],
  },
  {
    id: 'wal-normal',
    tab: 'WAL + NORMAL',
    meta: '16 workloads',
    blurb: 'Write-ahead log, synchronous = NORMAL, wal_autocheckpoint = 1000.',
    workloads: [
      ['batch_insert_2000', 14.378, 6.642, 2.16],
      ['prepared_batch_insert_2000', 8.301, 3.366, 2.47],
      ['prepared_insert_2000_0idx', 1.625, 1.313, 1.24],
      ['prepared_insert_2000_1idx', 5.045, 2.502, 2.02],
      ['prepared_insert_2000_2idx', 11.695, 3.432, 3.41],
      ['prepared_update_500_indexed', 4.435, 0.605, 7.33],
      ['prepared_delete_500_indexed', 3.337, 0.617, 5.41],
      ['prepared_indexed_point_x200', 7.457, 0.889, 8.39],
      ['prepared_point_x1000_in_tx', 1.678, 0.334, 5.02],
      ['table_scan_count', 0.109, 0.054, 2.02],
      ['indexed_range_between', 0.107, 0.043, 2.49],
      ['inner_join_indexed', 0.105, 0.003, 35.00],
      ['aggregate_group_by', 0.211, 0.304, 0.69],
      ['create_index_2000', 4.355, 0.756, 5.76],
      ['vacuum_after_50pct_delete', 3.784, 0.645, 5.87],
      ['wal_checkpoint_truncate', 1.904, 1.434, 1.33],
    ],
  },
  {
    id: 'wal-full',
    tab: 'WAL + FULL',
    meta: '16 workloads',
    blurb: 'Write-ahead log, synchronous = FULL, wal_autocheckpoint = 1000.',
    workloads: [
      ['batch_insert_2000', 14.695, 7.008, 2.10],
      ['prepared_batch_insert_2000', 8.705, 3.076, 2.83],
      ['prepared_insert_2000_0idx', 1.804, 1.462, 1.23],
      ['prepared_insert_2000_1idx', 4.864, 2.579, 1.89],
      ['prepared_insert_2000_2idx', 11.715, 3.476, 3.37],
      ['prepared_update_500_indexed', 4.838, 0.931, 5.20],
      ['prepared_delete_500_indexed', 3.844, 0.747, 5.15],
      ['prepared_indexed_point_x200', 6.638, 0.390, 17.02],
      ['prepared_point_x1000_in_tx', 2.317, 0.337, 6.88],
      ['table_scan_count', 0.099, 0.055, 1.80],
      ['indexed_range_between', 0.103, 0.041, 2.51],
      ['inner_join_indexed', 0.035, 0.003, 11.67],
      ['aggregate_group_by', 0.209, 0.293, 0.71],
      ['create_index_2000', 4.157, 0.874, 4.76],
      ['vacuum_after_50pct_delete', 4.229, 0.975, 4.34],
      ['wal_checkpoint_truncate', 1.085, 0.844, 1.29],
    ],
  },
];

/* ----------------------------------------------------------------------------
   UTILITIES
   ---------------------------------------------------------------------------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const liveRegion = () => $('#sr-status');
function announce(msg) {
  const el = liveRegion();
  if (!el) return;
  el.textContent = '';
  window.setTimeout(() => { el.textContent = msg; }, 30);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) { /* fall through to the legacy path */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (err) {
    return false;
  }
}

/* ----------------------------------------------------------------------------
   TABS
   ---------------------------------------------------------------------------- */

function bindStaticTabs(tablist) {
  const tabs = $$('[role="tab"]', tablist);
  function select(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); select(next, true); }
    });
  });
  select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
}

/* ----------------------------------------------------------------------------
   COPY BUTTONS
   ---------------------------------------------------------------------------- */

function wireCopyButtons() {
  $$('[data-copy], [data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = btn.dataset.copyTarget;
      const raw = target ? ($(target) ? $(target).textContent : '') : (btn.dataset.copy || '');
      const text = raw.trim();
      if (!text) return;
      const ok = await copyText(text);
      if (!ok) { announce('Copy failed — select the text and copy it manually.'); return; }
      const label = $('[data-copy-label]', btn);
      if (label) {
        const orig = label.dataset.orig || label.textContent;
        label.dataset.orig = orig;
        label.textContent = 'COPIED ✓';
        window.clearTimeout(btn._copyTimer);
        btn._copyTimer = window.setTimeout(() => { label.textContent = orig; }, 1600);
      }
      btn.classList.add('is-copied');
      window.clearTimeout(btn._copyClassTimer);
      btn._copyClassTimer = window.setTimeout(() => btn.classList.remove('is-copied'), 1600);
      announce('Copied to clipboard.');
    });
  });
}

/* ----------------------------------------------------------------------------
   CAPABILITY LEDGER
   ---------------------------------------------------------------------------- */

function wireLedger() {
  const list = $('#ledger-list');
  const tabs = $('#ledger-tabs');
  const count = $('#ledger-count');
  if (!list || !tabs) return;

  function render(filter) {
    const items = filter === 'all' ? CAPABILITIES : CAPABILITIES.filter((c) => c.cat === filter);
    const rows = items.map((c) => {
      const panelId = `cap-panel-${c.id}`;
      const btn = el('button', {
        type: 'button',
        className: 'ledger-toggle',
        'aria-expanded': 'false',
        'aria-controls': panelId,
      }, [
        el('span', { className: 'ledger-num meta', text: c.id }),
        el('span', { className: 'ledger-main' }, [
          el('strong', { className: 'ledger-title', text: c.title }),
          el('span', { className: 'ledger-summary', text: c.summary }),
        ]),
        el('span', { className: `stamp-tag stamp-tag--${c.kind} ledger-status`, text: c.status }),
        el('span', { className: 'ledger-plus', 'aria-hidden': 'true' }),
      ]);
      const panel = el('div', { className: 'ledger-detail', id: panelId, hidden: true }, [
        el('ul', { className: 'ledger-points' }, c.details.map((d) => el('li', { text: d }))),
      ]);
      const row = el('article', { className: 'ledger-row', dataset: { id: c.id } }, [btn, panel]);
      btn.addEventListener('click', () => {
        const open = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', open ? 'false' : 'true');
        row.classList.toggle('is-open', !open);
        panel.hidden = open;
      });
      return row;
    });
    list.replaceChildren(...rows);
    if (count) count.textContent = `${String(items.length).padStart(2, '0')} / ${String(CAPABILITIES.length).padStart(2, '0')} ENTRIES`;
  }

  $$('[data-filter]', tabs).forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('[data-filter]', tabs).forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      render(btn.dataset.filter);
    });
  });
  render('all');
}

/* ----------------------------------------------------------------------------
   ARCHITECTURE FLOW EXPLORER
   ---------------------------------------------------------------------------- */

function wireFlow() {
  const stepHost = $('#flow-steps');
  const title = $('#flow-title');
  const note = $('#flow-note');
  const tabs = $$('#flow-tabs [role="tab"]');
  if (!stepHost || !title || !note || !tabs.length) return;

  function render(key) {
    const flow = FLOWS[key];
    if (!flow) return;
    title.textContent = flow.title;
    stepHost.replaceChildren(...flow.steps.map(([n, head, body]) => el('li', { className: 'flow-step' }, [
      el('span', { className: 'flow-step-num f-mono', text: n }),
      el('div', null, [
        el('strong', { text: head }),
        el('p', { text: body }),
      ]),
    ])));
    note.textContent = flow.note;
  }

  function select(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    if (focus) tab.focus();
    render(tab.dataset.flow);
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); select(next, true); }
    });
  });
  const initial = tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0];
  tabs.forEach((t) => { t.tabIndex = t === initial ? 0 : -1; });
  select(initial);
}

/* ----------------------------------------------------------------------------
   BENCHMARK LAB
   ---------------------------------------------------------------------------- */

function wireBenchmarks() {
  const tabsHost = $('#bench-tabs');
  const panel = $('#bench-panel');
  const summary = $('#bench-summary');
  const meta = $('#bench-blurb');
  if (!tabsHost || !panel) return;
  const tabs = $$('[role="tab"]', tabsHost);
  let activeSuite = SUITES[0];
  let activeFilter = 'all';
  let searchQuery = '';
  let sortOrder = 'default';

  const searchInput = el('input', {
    type: 'search',
    id: 'bench-search',
    className: 'bench-search',
    placeholder: 'Filter workloads…',
    'aria-label': 'Filter benchmark workloads by name',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const sortSelect = el('select', {
    id: 'bench-sort',
    className: 'bench-sort',
    'aria-label': 'Sort benchmark workloads',
  }, [
    el('option', { value: 'default', text: 'Order: Default' }),
    el('option', { value: 'fastest', text: 'Ratio: Fastest first' }),
    el('option', { value: 'slowest', text: 'Ratio: Slowest first' }),
  ]);
  const filtersHost = el('div', { className: 'bench-filters', role: 'group', 'aria-label': 'Filter workloads by outcome' });
  const extremesHost = el('span', { className: 'bench-extremes' });
  const controlsHost = el('div', { className: 'bench-tools' }, [searchInput, sortSelect]);

  summary.replaceChildren(filtersHost, controlsHost, extremesHost);

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    renderRows();
  });
  sortSelect.addEventListener('change', () => {
    sortOrder = sortSelect.value;
    renderRows();
  });

  let currentAllRows = [];

  function renderRows() {
    let rows = activeFilter === 'all' ? currentAllRows.slice() : currentAllRows.filter((r) => r.kind === activeFilter);
    if (searchQuery) {
      rows = rows.filter((r) => r.name.toLowerCase().includes(searchQuery) || (r.note && r.note.toLowerCase().includes(searchQuery)));
    }
    if (sortOrder === 'fastest') rows.sort((a, b) => a.ratio - b.ratio);
    else if (sortOrder === 'slowest') rows.sort((a, b) => b.ratio - a.ratio);

    if (rows.length) {
      panel.replaceChildren(...rows.map((r, i) => el('article', {
        className: 'bench-row',
        style: { '--stagger': `${Math.min(i, 12) * 24}ms` },
      }, [
        el('div', { className: 'bench-id' }, [
          el('code', { text: r.name }),
          r.note ? el('span', { className: 'bench-note', text: r.note }) : null,
        ]),
        el('div', { className: 'bench-bars', 'aria-hidden': 'true' }, [
          el('div', { className: 'bench-line' }, [
            el('span', { className: 'bench-who', text: 'Ferric' }),
            el('span', { className: 'bench-track' }, [
              el('span', { className: 'bench-fill bench-fill--rs', style: { width: `${r.wRs.toFixed(1)}%` } }),
            ]),
            el('span', { className: 'bench-val', text: `${r.rs.toFixed(3)} ms` }),
          ]),
          el('div', { className: 'bench-line' }, [
            el('span', { className: 'bench-who', text: 'SQLite C' }),
            el('span', { className: 'bench-track' }, [
              el('span', { className: 'bench-fill bench-fill--c', style: { width: `${r.wC.toFixed(1)}%` } }),
            ]),
            el('span', { className: 'bench-val', text: `${r.c.toFixed(3)} ms` }),
          ]),
        ]),
        el('div', { className: `bench-ratio bench-ratio--${r.kind}` }, [
          el('strong', { text: `${r.ratio.toFixed(2)}×` }),
          el('span', { text: r.word }),
        ]),
      ])));
    } else {
      panel.replaceChildren(el('p', { className: 'bench-empty', text: 'No workloads in this suite match the selected filter.' }));
    }
  }

  function render(suite) {
    activeSuite = suite;
    currentAllRows = suite.workloads.map(([name, rs, c, ratio, note]) => {
      const max = Math.max(rs, c);
      const wRs = Math.max(2, (rs / max) * 100);
      const wC = Math.max(2, (c / max) * 100);
      const kind = ratio < 0.97 ? 'fast' : ratio > 1.03 ? 'slow' : 'parity';
      const word = kind === 'fast' ? 'faster' : kind === 'slow' ? 'slower' : 'parity';
      return { name, rs, c, ratio, note, wRs, wC, kind, word };
    });

    const faster = currentAllRows.filter((r) => r.kind === 'fast').length;
    const parity = currentAllRows.filter((r) => r.kind === 'parity').length;
    const slower = currentAllRows.filter((r) => r.kind === 'slow').length;
    const best = currentAllRows.reduce((a, b) => (b.ratio < a.ratio ? b : a), currentAllRows[0]);
    const worst = currentAllRows.reduce((a, b) => (b.ratio > a.ratio ? b : a), currentAllRows[0]);

    meta.textContent = `${suite.blurb} Median of 11 measured runs after 3 warm-ups; lower is better. Bars are scaled per workload: read the millisecond values for absolute cost.`;

    const filterBtns = [
      ['all', `All (${currentAllRows.length})`],
      ['fast', `Faster (${faster})`],
      ['parity', `Parity (${parity})`],
      ['slow', `Slower (${slower})`],
    ].map(([key, label]) => {
      const active = activeFilter === key;
      const btn = el('button', {
        type: 'button',
        className: `bench-filter${active ? ' is-active' : ''}`,
        dataset: { benchFilter: key },
        'aria-pressed': active ? 'true' : 'false',
        text: label,
      });
      btn.addEventListener('click', () => {
        activeFilter = key;
        render(activeSuite);
      });
      return btn;
    });

    filtersHost.replaceChildren(...filterBtns);
    extremesHost.replaceChildren(
      'Best: ',
      el('code', { text: best.name }),
      ` (${best.ratio.toFixed(2)}×) · Widest gap: `,
      el('code', { text: worst.name }),
      ` (${worst.ratio.toFixed(2)}×)`,
    );

    renderRows();
    panel.dataset.suite = suite.id;
  }

  function selectTab(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    if (focus) tab.focus();
    render(SUITES.find((s) => s.id === tab.dataset.suite) || SUITES[0]);
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); selectTab(next, true); }
    });
  });

  const initial = tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0];
  tabs.forEach((t) => { t.tabIndex = t === initial ? 0 : -1; });
  render(SUITES.find((s) => s.id === initial.dataset.suite) || SUITES[0]);
}

/* ----------------------------------------------------------------------------
   COMMAND PALETTE (native <dialog>, zero deps)
   ---------------------------------------------------------------------------- */

function wireCommandPalette(stockToggle) {
  const dialog = $('#cmdk-dialog');
  const trigger = $('#cmdk-trigger');
  const input = $('#cmdk-input');
  const closeBtn = $('#cmdk-close');
  const list = $('#cmdk-list');
  if (!dialog || !input || !list || typeof dialog.showModal !== 'function') return;

  const items = [
    { kind: 'SECTION', title: 'Watch the 80-Second Film', sub: 'Problem, architecture, wins, honest limits & v0.8.0', action: () => { location.hash = '#film'; } },
    { kind: 'SECTION', title: 'Overview & Specification', sub: 'What Ferric is, and isn’t', action: () => { location.hash = '#specification'; } },
    { kind: 'SECTION', title: 'Architecture & Seven-Crate Stack', sub: 'B-tree seek, lifecycle explorer, crate rack', action: () => { location.hash = '#architecture'; } },
    { kind: 'SECTION', title: 'Durability & WAL Promise', sub: 'Rollback journal, WAL frames, recovery', action: () => { location.hash = '#durability'; } },
    { kind: 'SECTION', title: 'Capability Ledger', sub: 'Filterable matrix of shipped features and gaps', action: () => { location.hash = '#capabilities'; } },
    { kind: 'SECTION', title: 'Differential Proof (Δ = 0)', sub: '120,000 lockstep steps vs SQLite 3.54.1', action: () => { location.hash = '#proof'; } },
    { kind: 'SECTION', title: 'Benchmark Scorecard', sub: 'DELETE+FULL, WAL+NORMAL, WAL+FULL vs SQLite C', action: () => { location.hash = '#benchmarks'; } },
    { kind: 'SECTION', title: 'Quick Start (CLI & Rust API)', sub: 'git clone, cargo install, Cargo.toml', action: () => { location.hash = '#quickstart'; } },
    { kind: 'SECTION', title: 'Scope & Compatibility', sub: 'Multi-process locking & unsupported items', action: () => { location.hash = '#scope'; } },
    { kind: 'SECTION', title: 'Roadmap (v0.8.0)', sub: 'Spill, cursors, and WITHOUT ROWID', action: () => { location.hash = '#roadmap'; } },
    { kind: 'SECTION', title: 'Documentation', sub: 'Source-of-truth repository docs', action: () => { location.hash = '#docs'; } },
    ...CAPABILITIES.map((c) => ({
      kind: `LEDGER ${c.id}`,
      title: c.title,
      sub: `${c.status} — ${c.summary}`,
      action: () => {
        const allBtn = $('#ledger-tabs [data-filter="all"]');
        if (allBtn) allBtn.click();
        const row = $(`.ledger-row[data-id="${c.id}"]`);
        if (row) {
          const btn = $('.ledger-toggle', row);
          if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          location.hash = '#capabilities';
        }
      },
    })),
    {
      kind: 'ACTION',
      title: 'Copy git clone command',
      sub: 'git clone https://github.com/VesperAkshay/sqlite-rs.git',
      action: async () => {
        const ok = await copyText('git clone https://github.com/VesperAkshay/sqlite-rs.git');
        announce(ok ? 'Copied git clone command to clipboard.' : 'Copy failed.');
      },
    },
    {
      kind: 'ACTION',
      title: 'Toggle Foundry Stock (Paper ↔ Iron)',
      sub: 'Switch between Mill Paper light theme and Cast Iron dark theme',
      action: () => { if (stockToggle) stockToggle.click(); },
    },
  ];

  let activeIdx = 0;
  let visibleItems = items;

  function renderList(q) {
    const query = q.trim().toLowerCase();
    visibleItems = query
      ? items.filter((it) => it.title.toLowerCase().includes(query) || it.sub.toLowerCase().includes(query) || it.kind.toLowerCase().includes(query))
      : items;
    activeIdx = 0;

    if (!visibleItems.length) {
      list.replaceChildren(el('p', { className: 'cmdk-empty', text: 'No matching sections, capabilities, or actions.' }));
      return;
    }

    list.replaceChildren(...visibleItems.map((it, idx) => {
      const btn = el('button', {
        type: 'button',
        role: 'option',
        className: `cmdk-item${idx === 0 ? ' is-selected' : ''}`,
        'aria-selected': idx === 0 ? 'true' : 'false',
      }, [
        el('span', { className: 'cmdk-kind meta', text: it.kind }),
        el('span', { className: 'cmdk-main' }, [
          el('strong', { text: it.title }),
          el('span', { text: it.sub }),
        ]),
      ]);
      btn.addEventListener('click', () => runItem(idx));
      return btn;
    }));
  }

  function setSelected(next) {
    const nodes = $$('.cmdk-item', list);
    if (!nodes.length) return;
    activeIdx = (next + nodes.length) % nodes.length;
    nodes.forEach((n, i) => {
      const on = i === activeIdx;
      n.classList.toggle('is-selected', on);
      n.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) n.scrollIntoView({ block: 'nearest' });
    });
  }

  function runItem(idx) {
    const it = visibleItems[idx];
    dialog.close();
    if (it) it.action();
  }

  function openPalette() {
    input.value = '';
    renderList('');
    dialog.showModal();
    input.focus();
  }

  if (trigger) trigger.addEventListener('click', openPalette);
  if (closeBtn) closeBtn.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  input.addEventListener('input', () => renderList(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected(activeIdx + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected(activeIdx - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); runItem(activeIdx); }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (dialog.open) dialog.close();
      else openPalette();
    } else if (e.key === '/' && !dialog.open) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        openPalette();
      }
    }
  });
}

/* ----------------------------------------------------------------------------
   CUSTOM FOUNDRY VIDEO PLAYER (PLATE 00.B)
   ---------------------------------------------------------------------------- */

function wireFilmPlayer() {
  const shell = $('#film-shell');
  const video = $('#film-video');
  const overlayBtn = $('#film-overlay-play');
  const overlayLabel = $('#film-overlay-label');
  const playBtn = $('#film-play');
  const muteBtn = $('#film-mute');
  const fullBtn = $('#film-full');
  const scrub = $('#film-scrub');
  const timeEl = $('#film-time');
  const statusEl = $('#film-status');
  const statusText = $('#film-status-text');
  const retryBtn = $('#film-retry');
  const chapterBtns = $$('#film-chapters [data-seek]');
  if (!shell || !video || !playBtn || !scrub || !timeEl) return;

  // Custom controls are live: drop the native ones and reveal the overlay.
  // (Until this runs, the markup's native controls keep the film playable.)
  video.removeAttribute('controls');
  shell.classList.add('js-ready');

  const FALLBACK_DURATION = 80;
  const fmt = (sec) => {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const duration = () => (
    Number.isFinite(video.duration) && video.duration > 0 ? video.duration : FALLBACK_DURATION
  );
  const hasMetadata = () => video.readyState >= 1; // HAVE_METADATA

  // Player intent vs. reality. `wantPlay` is what the user asked for;
  // `isPlaying` is only set by the media element's own `playing` event, so
  // the button never reads [PAUSE] and the poster/overlay never lifts until
  // frames are actually moving.
  let wantPlay = false;
  let isPlaying = false;
  let pendingSeek = null; // seconds, applied once metadata is available
  let scrubbing = false;
  let loadWatchdog = 0;

  function showStatus(message, { retry = false } = {}) {
    if (!statusEl || !statusText) return;
    statusText.textContent = message;
    if (retryBtn) retryBtn.hidden = !retry;
    statusEl.hidden = !message;
  }
  function clearStatus() { showStatus(''); }

  function syncUi() {
    shell.classList.toggle('is-playing', isPlaying);
    playBtn.textContent = isPlaying ? '[PAUSE]' : '[PLAY]';
    playBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause video' : 'Play video');
    if (overlayLabel && !shell.classList.contains('has-error')) {
      overlayLabel.textContent = wantPlay && !isPlaying ? 'LOADING FILM…' : 'PLAY FILM · 01:20';
    }
  }

  function setLoading(loading) {
    shell.classList.toggle('is-loading', loading);
    if (loading) showStatus('Loading film…');
    else if (!shell.classList.contains('has-error')) clearStatus();
    syncUi();
  }

  function fail(message) {
    wantPlay = false;
    isPlaying = false;
    shell.classList.add('has-error');
    shell.classList.remove('is-loading');
    window.clearTimeout(loadWatchdog);
    if (overlayLabel) overlayLabel.textContent = 'RETRY FILM · 01:20';
    showStatus(message, { retry: true });
    syncUi();
  }

  function armWatchdog() {
    window.clearTimeout(loadWatchdog);
    // If nothing has started after a generous window, say so instead of
    // sitting on a black frame with a [PAUSE] label. Slow networks still
    // get the retry/open-MP4 paths; a late `playing` event clears this.
    loadWatchdog = window.setTimeout(() => {
      if (wantPlay && !isPlaying) {
        showStatus('The film is taking a long time to start. Check your connection, retry, or open the MP4 directly.', { retry: true });
      }
    }, 15000);
  }

  function requestPlay() {
    wantPlay = true;
    shell.classList.remove('has-error');
    if (video.ended) {
      if (hasMetadata()) video.currentTime = 0;
      else pendingSeek = 0;
    }
    if (video.readyState < 3) setLoading(true); // below HAVE_FUTURE_DATA
    armWatchdog();
    syncUi();
    let attempt;
    try {
      attempt = video.play();
    } catch (err) {
      fail('Playback could not start in this browser. Retry, or open the MP4 directly.');
      return;
    }
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch((err) => {
        // A pause()/load() racing this play() rejects with AbortError;
        // that is our own state change, not a failure to report.
        if (err && err.name === 'AbortError' && !wantPlay) return;
        if (err && err.name === 'NotAllowedError') {
          fail('Playback was blocked by the browser. Tap play again, or open the MP4 directly.');
        } else if (err && err.name === 'NotSupportedError') {
          fail('This browser could not load the film file. Open the MP4 directly instead.');
        } else {
          fail('Playback could not start. Retry, or open the MP4 directly.');
        }
      });
    }
  }

  function pausePlayback() {
    wantPlay = false;
    pendingSeek = null;
    window.clearTimeout(loadWatchdog);
    video.pause();
    setLoading(false);
    syncUi();
  }

  function togglePlay() {
    if (isPlaying || (wantPlay && !video.paused)) pausePlayback();
    else requestPlay();
  }

  // Seeking before metadata loads is unreliable on mobile browsers (the
  // seek is dropped or lands on a black frame), so queue the target and
  // apply it on loadedmetadata, then start playback from there.
  function seekTo(seconds, { play = true } = {}) {
    const target = Math.max(0, Math.min(seconds, duration()));
    if (!hasMetadata()) {
      pendingSeek = target;
      if (play) {
        wantPlay = true;
        setLoading(true);
        armWatchdog();
        syncUi();
      }
      // preload="metadata" should already be fetching; nudge stalled loads.
      if (video.networkState === 0) video.load(); // NETWORK_EMPTY
      return;
    }
    try { video.currentTime = target; } catch (err) { /* seek races are non-fatal */ }
    if (play) requestPlay();
    updateProgress();
  }

  if (overlayBtn) overlayBtn.addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);
  playBtn.addEventListener('click', togglePlay);
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      const resumeAt = pendingSeek !== null ? pendingSeek : (video.currentTime || 0);
      shell.classList.remove('has-error');
      clearStatus();
      // A fresh load() clears a wedged network/decoder state; the seek is
      // re-applied on loadedmetadata before playback resumes.
      pendingSeek = resumeAt > 0.25 ? resumeAt : null;
      video.load();
      requestPlay();
    });
  }

  video.addEventListener('loadedmetadata', () => {
    updateProgress();
    if (pendingSeek !== null) {
      const target = pendingSeek;
      pendingSeek = null;
      try { video.currentTime = target; } catch (err) { /* non-fatal */ }
      if (wantPlay) requestPlay();
    } else if (wantPlay && video.paused) {
      requestPlay();
    }
  });
  video.addEventListener('canplay', () => {
    if (!isPlaying) setLoading(false);
  });
  video.addEventListener('playing', () => {
    isPlaying = true;
    wantPlay = true;
    shell.classList.remove('has-error');
    window.clearTimeout(loadWatchdog);
    setLoading(false);
    syncUi();
  });
  video.addEventListener('waiting', () => {
    // Buffering mid-playback: frames are not moving, so drop [PAUSE] and
    // bring the overlay/status back rather than freezing on a black frame.
    isPlaying = false;
    if (wantPlay) { setLoading(true); armWatchdog(); }
    syncUi();
  });
  video.addEventListener('stalled', () => {
    if (wantPlay && !isPlaying) {
      showStatus('The film stream stalled. Waiting for data — or open the MP4 directly.', { retry: true });
    }
  });
  video.addEventListener('pause', () => {
    isPlaying = false;
    if (!pendingSeek) wantPlay = false;
    window.clearTimeout(loadWatchdog);
    setLoading(false);
    syncUi();
  });
  video.addEventListener('ended', () => {
    isPlaying = false;
    wantPlay = false;
    window.clearTimeout(loadWatchdog);
    setLoading(false);
    syncUi();
    updateProgress();
  });
  const onMediaError = () => {
    const code = video.error ? video.error.code : 0;
    if (code === 4) fail('This browser cannot decode the film. Open the MP4 directly instead.');
    else if (code === 2) fail('The film could not be downloaded. Check your connection and retry, or open the MP4 directly.');
    else fail('The film failed to load. Retry, or open the MP4 directly.');
  };
  video.addEventListener('error', onMediaError);
  const sourceEl = video.querySelector('source');
  if (sourceEl) sourceEl.addEventListener('error', onMediaError);

  function updateProgress() {
    const dur = duration();
    const cur = pendingSeek !== null ? pendingSeek : (video.currentTime || 0);
    if (!scrubbing) scrub.value = String(Math.round((cur / dur) * 1000));
    timeEl.textContent = `${fmt(cur)} / ${fmt(dur)}`;
    scrub.setAttribute('aria-valuetext', `${fmt(cur)} of ${fmt(dur)}`);
    if (chapterBtns.length) {
      let activeIdx = 0;
      chapterBtns.forEach((b, idx) => {
        if (cur >= Number(b.dataset.seek || 0) - 0.15) activeIdx = idx;
      });
      chapterBtns.forEach((b, idx) => {
        const on = idx === activeIdx;
        b.classList.toggle('is-active', on);
        if (on) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      });
    }
  }

  video.addEventListener('timeupdate', updateProgress);
  video.addEventListener('seeked', updateProgress);
  video.addEventListener('durationchange', updateProgress);

  scrub.addEventListener('input', () => {
    scrubbing = true;
    const target = (Number(scrub.value) / 1000) * duration();
    timeEl.textContent = `${fmt(target)} / ${fmt(duration())}`;
    scrub.setAttribute('aria-valuetext', `${fmt(target)} of ${fmt(duration())}`);
  });
  scrub.addEventListener('change', () => {
    scrubbing = false;
    const target = (Number(scrub.value) / 1000) * duration();
    seekTo(target, { play: wantPlay || isPlaying });
  });

  chapterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      seekTo(Number(btn.dataset.seek || 0), { play: true });
      updateProgress();
    });
  });

  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      video.muted = !video.muted;
      muteBtn.textContent = video.muted ? '[MUTED]' : '[SOUND ON]';
      muteBtn.setAttribute('aria-pressed', video.muted ? 'true' : 'false');
      muteBtn.setAttribute('aria-label', video.muted ? 'Unmute audio' : 'Mute audio');
    });
  }

  if (fullBtn) {
    fullBtn.addEventListener('click', () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (shell.requestFullscreen) {
        shell.requestFullscreen().catch(() => {
          // iPhone Safari has no element fullscreen; use the video's own.
          if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
        });
      } else if (video.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      }
    });
  }

  syncUi();
  updateProgress();
}

/* ----------------------------------------------------------------------------
   BOOT
   ---------------------------------------------------------------------------- */

async function boot() {
  const root = document.documentElement;
  const reducedQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = !!(reducedQuery && reducedQuery.matches);

  // ---- non-3D UI first (works even if WebGL is unavailable) ----
  $$('.tablist').forEach(bindStaticTabs);
  wireCopyButtons();
  wireLedger();
  wireFlow();
  wireBenchmarks();
  wireFilmPlayer();

  // ---- stock toggle ----
  const stockToggle = $('#stock-toggle');
  wireCommandPalette(stockToggle);
  const metaTheme = $('meta[name="theme-color"]');
  const metaScheme = $('meta[name="color-scheme"]');

  function syncStockUi(stock) {
    if (stockToggle) {
      const iron = stock === 'iron';
      stockToggle.setAttribute('aria-pressed', iron ? 'true' : 'false');
      stockToggle.setAttribute('aria-label', iron
        ? 'Foundry stock: cast iron. Switch to mill paper.'
        : 'Foundry stock: mill paper. Switch to cast iron.');
    }
    if (metaTheme) metaTheme.setAttribute('content', stock === 'iron' ? '#161514' : '#E8E4DC');
    if (metaScheme) metaScheme.setAttribute('content', stock === 'iron' ? 'dark' : 'light');
  }
  syncStockUi(root.getAttribute('data-stock') || 'paper');

  // ---- scroll vernier + scrollspy + scroll-driven 3D choreography ----
  const vernierNeedle = $('#vernier-needle');
  const spyLinks = $$('a[data-spy]');
  const spySections = $$('main section[id]');
  const heroRunway = $('#hero-runway');
  const heroPin = $('#hero-pin');
  const heroBeats = $$('#hero-beats .hero-beat');
  const heroCount = $('#hero-story-count');
  const heroFill = $('#hero-progress-fill');
  const proofSection = $('#proof');
  const archSection = $('#architecture');
  const durabilitySection = $('#durability');
  const heroPinMQ = window.matchMedia
    ? window.matchMedia('(min-width: 1041px) and (prefers-reduced-motion: no-preference)')
    : null;
  const HERO_BEAT_AT = [0, 0.28, 0.52, 0.74];
  let heroProgress = 0;
  let activeBeat = -1;
  let hero, seal, btree, drum;
  let scrollQueued = false;

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  function setActiveBeat(idx) {
    if (idx === activeBeat) return;
    activeBeat = idx;
    heroBeats.forEach((b, i) => {
      const on = i === idx;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    if (heroCount) {
      const pad = (n) => String(n).padStart(2, '0');
      heroCount.textContent = `${pad(idx + 1)} / ${pad(heroBeats.length)}`;
    }
  }

  const vernierTrack = $('.vernier-track');
  const layout = {
    vh: window.innerHeight || 1,
    maxScroll: 1,
    vernierTravel: 0,
    heroTop: 0,
    heroTravel: 1,
    proofTop: 0,
    proofHeight: 1,
    archTop: 0,
    archHeight: 1,
    durTop: 0,
    durHeight: 1,
    spyOffsets: [],
  };

  function measureLayout() {
    const sy = window.scrollY || 0;
    const vh = window.innerHeight || 1;
    layout.vh = vh;
    layout.maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    layout.vernierTravel = vernierTrack ? Math.max(0, vernierTrack.clientHeight - 2) : 0;
    if (heroRunway && heroPin) {
      layout.heroTop = heroRunway.getBoundingClientRect().top + sy;
      layout.heroTravel = Math.max(1, heroRunway.offsetHeight - heroPin.offsetHeight);
    }
    if (proofSection) {
      const r = proofSection.getBoundingClientRect();
      layout.proofTop = r.top + sy;
      layout.proofHeight = Math.max(1, r.height);
    }
    if (archSection) {
      const r = archSection.getBoundingClientRect();
      layout.archTop = r.top + sy;
      layout.archHeight = Math.max(1, r.height);
    }
    if (durabilitySection) {
      const r = durabilitySection.getBoundingClientRect();
      layout.durTop = r.top + sy;
      layout.durHeight = Math.max(1, r.height);
    }
    layout.spyOffsets = spySections.map((sec) => ({ id: sec.id, top: sec.offsetTop }));
  }

  function onScrollFrame(scrollYOverride) {
    scrollQueued = false;
    const sy = typeof scrollYOverride === 'number' ? scrollYOverride : (window.scrollY || 0);
    const vh = layout.vh;
    const progress = clamp01(sy / layout.maxScroll);
    if (vernierNeedle) {
      vernierNeedle.style.transform = `translate3d(0, ${(progress * layout.vernierTravel).toFixed(1)}px, 0)`;
    }

    // -- hero runway: sticky pin progress drives Forge Core descent + beats --
    if (heroRunway && heroPin) {
      const pinned = !!(heroPinMQ && heroPinMQ.matches);
      const p = pinned ? clamp01((sy - layout.heroTop) / layout.heroTravel) : 0;
      heroProgress = p;
      if (hero) hero.setScroll(p);
      let beat = 0;
      for (let i = 0; i < heroBeats.length; i++) {
        if (p >= (HERO_BEAT_AT[i] ?? 0.74)) beat = i;
      }
      setActiveBeat(heroBeats.length ? beat : -1);
      if (heroFill) heroFill.style.transform = `scaleX(${p.toFixed(4)})`;
    }

    // -- parity seal: gimbal opens as the proof slab crosses the viewport --
    if (proofSection && seal) {
      const top = layout.proofTop - sy;
      const sp = clamp01((vh - top) / Math.max(1, layout.proofHeight + vh * 0.6));
      seal.setScroll(sp);
    }

    // -- b-tree rig + WAL drum: subtle camera lean with section progress --
    if (btree) {
      const top = archSection ? layout.archTop - sy : 0;
      btree.setScroll(archSection ? clamp01((vh - top) / Math.max(1, vh + layout.archHeight)) : 0.5);
    }
    if (drum) {
      const top = durabilitySection ? layout.durTop - sy : 0;
      drum.setScroll(durabilitySection ? clamp01((vh - top) / Math.max(1, vh + layout.durHeight)) : 0.5);
    }

    if (layout.spyOffsets.length && spyLinks.length) {
      const probe = sy + vh * 0.34;
      let current = layout.spyOffsets[0].id;
      for (const sec of layout.spyOffsets) {
        if (sec.top <= probe) current = sec.id;
      }
      spyLinks.forEach((a) => {
        const on = a.getAttribute('href') === `#${current}`;
        if (on) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }
  }
  measureLayout();
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => { measureLayout(); queueScroll(); }).observe(document.body);
  }
  document.addEventListener('toggle', () => { measureLayout(); queueScroll(); }, true);
  let lenis = null;
  function initLenis() {
    if (lenis || !ctx.motion) return;
    lenis = new Lenis({
      autoRaf: true,
      lerp: 0.1,
      smoothWheel: true,
      anchors: true,
    });
    lenis.on('scroll', ({ scroll }) => {
      onScrollFrame(scroll);
    });
  }
  function destroyLenis() {
    if (!lenis) return;
    lenis.destroy();
    lenis = null;
  }

  function queueScroll() {
    if (scrollQueued) return;
    scrollQueued = true;
    window.requestAnimationFrame(() => onScrollFrame());
  }
  window.addEventListener('scroll', () => { if (!lenis) queueScroll(); }, { passive: true });
  window.addEventListener('resize', () => {
    measureLayout();
    if (lenis) lenis.resize();
    queueScroll();
  });
  if (heroPinMQ) {
    if (heroPinMQ.addEventListener) heroPinMQ.addEventListener('change', queueScroll);
    else if (heroPinMQ.addListener) heroPinMQ.addListener(queueScroll);
  }

  // ---- 3D stages ----
  const overlays = [];
  const allScenes = [];
  const ctx = { tokens: cssTokens, motion: !reduced };
  let rafId = 0;
  let last = 0;

  function webglAvailable() {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return false;
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return true;
    } catch (err) {
      return false;
    }
  }

  function hasVisibleScene() {
    if (document.hidden) return false;
    return overlays.some((o) => o.scene.stage.visible);
  }

  function tick(now) {
    rafId = 0;
    if (!hasVisibleScene()) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000 || 0.016));
    last = now;
    for (const o of overlays) {
      if (!o.scene.stage.visible) continue;
      o.scene.update(dt, now);
      o.scene.render(now);
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (rafId || !hasVisibleScene()) return;
    last = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  let visObserver = null;
  let sizeObserver = null;

  function registerStage(scene, canvas) {
    allScenes.push(scene);
    overlays.push({ scene, el: canvas });
    scene.resize();
    if (visObserver) visObserver.observe(canvas);
    if (sizeObserver) sizeObserver.observe(canvas);
    onScrollFrame();
    ensureLoop();
  }

  try {
    const heroCanvas = $('#core-canvas');
    const sealCanvas = $('#seal-canvas');
    const btreeCanvas = $('#btree-canvas');
    const drumCanvas = $('#drum-canvas');
    if (!heroCanvas || !sealCanvas || !webglAvailable()) {
      root.classList.add('no-webgl');
    } else {
      if ('IntersectionObserver' in window) {
        visObserver = new IntersectionObserver((entries) => {
          for (const e of entries) {
            const match = overlays.find((o) => o.el === e.target);
            if (match) match.scene.stage.visible = e.isIntersecting;
          }
          ensureLoop();
        }, { rootMargin: '160px 0px 160px 0px', threshold: 0.01 });
      }
      if ('ResizeObserver' in window) {
        sizeObserver = new ResizeObserver(onResize);
      }

      // Boot hero stage immediately; lazy-boot below-the-fold stages near viewport.
      hero = await createHero(heroCanvas, ctx);
      registerStage(hero, heroCanvas);

      const lazySpecs = [
        [btreeCanvas, () => createBtree(btreeCanvas, ctx), (s) => { btree = s; }],
        [drumCanvas, () => createDrum(drumCanvas, ctx), (s) => { drum = s; }],
        [sealCanvas, () => createSeal(sealCanvas, ctx), (s) => { seal = s; }],
      ].filter(([el]) => !!el);

      if ('IntersectionObserver' in window && lazySpecs.length) {
        const bootMap = new Map(lazySpecs.map(([el, factory, assign]) => [el, { factory, assign, started: false }]));
        const lazyIo = new IntersectionObserver((entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const job = bootMap.get(e.target);
            if (!job || job.started) continue;
            job.started = true;
            lazyIo.unobserve(e.target);
            job.factory().then((scene) => {
              job.assign(scene);
              registerStage(scene, e.target);
            }).catch((err) => {
              console.warn('[ferric] Lazy WebGL stage failed.', err);
            });
          }
        }, { rootMargin: '450px 0px 450px 0px', threshold: 0.01 });
        lazySpecs.forEach(([el]) => lazyIo.observe(el));
      } else {
        for (const [el, factory, assign] of lazySpecs) {
          const scene = await factory();
          assign(scene);
          registerStage(scene, el);
        }
      }
    }
  } catch (err) {
    root.classList.add('no-webgl');
    allScenes.length = 0;
    overlays.length = 0;
    hero = null;
    seal = null;
    btree = null;
    drum = null;
    console.warn('[ferric] WebGL stage unavailable — showing static fallback.', err);
  }
  // Apply the initial scroll state now that the hero scene exists.
  onScrollFrame();

  function applyAllThemes() {
    const t = cssTokens();
    for (const s of allScenes) s.applyTheme(t);
    ensureLoop();
  }

  if (stockToggle) {
    stockToggle.addEventListener('click', () => {
      const next = root.getAttribute('data-stock') === 'paper' ? 'iron' : 'paper';
      root.setAttribute('data-stock', next);
      try { localStorage.setItem('ferric-stock', next); } catch (err) { /* private mode */ }
      syncStockUi(next);
      applyAllThemes();
    });
  }

  // ---- hero orbit controls ----
  const spinBtn = $('#core-spin');
  const resetBtn = $('#core-reset');
  if (spinBtn && hero) {
    const syncSpin = () => {
      const on = hero.isAutoRotate();
      spinBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      spinBtn.classList.toggle('is-active', on);
    };
    spinBtn.addEventListener('click', () => {
      hero.setAutoRotate(!hero.isAutoRotate());
      syncSpin();
      ensureLoop();
    });
    syncSpin();
  }
  if (resetBtn && hero) {
    resetBtn.addEventListener('click', () => {
      hero.resetView();
      ensureLoop();
    });
  }

  function onResize() {
    measureLayout();
    for (const s of allScenes) s.resize();
    queueScroll();
  }
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) ensureLoop();
  });

  // optional live response to the OS "reduce motion" preference
  if (reducedQuery && reducedQuery.addEventListener) {
    reducedQuery.addEventListener('change', (e) => {
      ctx.motion = !e.matches;
      if (e.matches) {
        destroyLenis();
        if (hero) { hero.setAutoRotate(false); if (spinBtn) { spinBtn.setAttribute('aria-pressed', 'false'); spinBtn.classList.remove('is-active'); } }
      } else {
        initLenis();
      }
      queueScroll();
    });
  }

  initLenis();
  ensureLoop();

  // small debug handle for automated checks
  window.__ferric = {
    get hero() { return hero; },
    get seal() { return seal; },
    get btree() { return btree; },
    get drum() { return drum; },
    scenes: allScenes,
    get heroProgress() { return heroProgress; },
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    boot().catch((err) => console.error('[ferric] boot failed:', err));
  });
} else {
  boot().catch((err) => console.error('[ferric] boot failed:', err));
}

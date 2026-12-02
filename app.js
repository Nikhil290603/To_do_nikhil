'use strict';

/* =========================================================
   Targets — monthly & weekly targets, saved in this browser
   ========================================================= */

const CATS = [
  { id: 'career',  name: 'Career & Business',   short: 'Career',  color: 'var(--c-career)' },
  { id: 'fitness', name: 'Fitness & Lifestyle', short: 'Fitness', color: 'var(--c-fitness)' },
  { id: 'family',  name: 'Family',              short: 'Family',  color: 'var(--c-family)' },
];
const PRIS = [
  { id: 'high',   label: 'High',   rank: 0, color: 'var(--p-high)' },
  { id: 'medium', label: 'Medium', rank: 1, color: 'var(--p-medium)' },
  { id: 'low',    label: 'Low',    rank: 2, color: 'var(--p-low)' },
];
const STORE_KEY = 'targets-app-v1';
const SCOPE_NAME = { month: 'Monthly', week: 'Weekly' };

const $ = (sel) => document.querySelector(sel);
const catById = (id) => CATS.find((c) => c.id === id) || CATS[0];
const priById = (id) => PRIS.find((p) => p.id === id) || PRIS[1];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6l.01 0M4 12l.01 0M4 18l.01 0"/></svg>',
  note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
};

/* ---------- Storage ---------- */

function load() {
  const empty = { targets: [], theme: 'auto', dismissed: {}, ui: {} };
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY));
    if (data && Array.isArray(data.targets)) return { ...empty, ...data };
  } catch (e) { /* ignore broken data */ }
  return empty;
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) {
    toast('Could not save — storage is full or blocked');
  }
}

/* ---------- Dates (weeks start on Monday) ---------- */

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

function weekKey(d) {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return ymd(monday);
}

function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
}

function shiftKey(scope, key, n) {
  const d = parseKey(key);
  if (scope === 'month') { d.setMonth(d.getMonth() + n); return monthKey(d); }
  d.setDate(d.getDate() + 7 * n);
  return ymd(d);
}

const currentKey = (scope) => (scope === 'month' ? monthKey(new Date()) : weekKey(new Date()));

function periodName(scope, key) {
  const d = parseKey(key);
  if (scope === 'month') return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const end = new Date(d); end.setDate(end.getDate() + 6);
  const mon = (x) => x.toLocaleDateString('en-GB', { month: 'short' });
  return d.getMonth() === end.getMonth()
    ? `${d.getDate()} – ${end.getDate()} ${mon(end)}`
    : `${d.getDate()} ${mon(d)} – ${end.getDate()} ${mon(end)}`;
}

function periodShort(scope, key) {
  const d = parseKey(key);
  if (scope === 'month') return d.toLocaleDateString('en-GB', { month: 'long' });
  return `week of ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`;
}

function relativeName(scope, key) {
  const cur = currentKey(scope);
  const unit = scope === 'month' ? 'month' : 'week';
  if (key === cur) return `This ${unit}`;
  if (key === shiftKey(scope, cur, -1)) return `Last ${unit}`;
  if (key === shiftKey(scope, cur, 1)) return `Next ${unit}`;
  return '';
}

/* ---------- State ---------- */

const state = load();
const view = {
  scope: state.ui.scope === 'week' ? 'week' : 'month',
  cat: CATS.some((c) => c.id === state.ui.cat) ? state.ui.cat : 'all',
  keys: { month: currentKey('month'), week: currentKey('week') },
  query: '',
  searching: false,
};
let draft = null;        // target being edited in the sheet
let sheetMode = null;    // 'editor' | 'settings'
let lastDeleted = null;  // for undo

const viewKey = () => view.keys[view.scope];

function rememberUi() {
  state.ui = { scope: view.scope, cat: view.cat };
  save();
}

const sortTargets = (a, b) =>
  (a.done - b.done) ||
  (priById(a.priority).rank - priById(b.priority).rank) ||
  (a.created - b.created);

/* ---------- Theme ---------- */

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const dark = state.theme === 'dark' || (state.theme === 'auto' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', dark ? '#0f0f10' : '#f6f6f4');
  });
}
darkQuery.addEventListener?.('change', applyTheme);

/* ---------- Rendering ---------- */

function render() {
  document.querySelectorAll('.tab').forEach((t) => {
    t.setAttribute('aria-selected', String(t.dataset.scope === view.scope));
  });

  $('#chips').innerHTML = [{ id: 'all', short: 'All' }, ...CATS].map((c) => `
    <button class="chip" role="tab" data-cat="${c.id}" aria-selected="${view.cat === c.id}">
      ${c.color ? `<span class="dot" style="background:${c.color}"></span>` : ''}${esc(c.short)}
    </button>`).join('');

  $('#periodNav').hidden = view.searching;
  $('#searchRow').hidden = !view.searching;

  const key = viewKey();
  const rel = relativeName(view.scope, key);
  const year = parseKey(key).getFullYear();
  $('#periodLabel').innerHTML = `<strong>${esc(periodName(view.scope, key))}</strong>
    <small class="${key === currentKey(view.scope) ? 'now' : ''}">${esc(rel || (view.scope === 'week' ? year : SCOPE_NAME.month))}</small>`;

  $('#main').innerHTML = view.searching && view.query.trim() ? renderSearch() : renderPeriod();
}

function cardHtml(t, showWhere) {
  const pri = priById(t.priority);
  const subsDone = t.subtasks.filter((s) => s.done).length;
  const meta = [`<span class="pri" style="color:${pri.color}">${pri.label}</span>`];
  if (t.subtasks.length) meta.push(`<span>${ICON.list}${subsDone}/${t.subtasks.length}</span>`);
  if (t.notes.trim()) meta.push(`<span>${ICON.note}Note</span>`);
  if (showWhere) {
    meta.push(`<span class="tag">${esc(catById(t.cat).short)}</span>`);
  }
  return `
    <div class="card${t.done ? ' done' : ''}" style="--pc:${pri.color}">
      <button class="check${t.done ? ' on' : ''}" data-toggle="${t.id}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${ICON.check}</button>
      <button class="card-body" data-open="${t.id}">
        <div class="card-title">${esc(t.title)}</div>
        <div class="meta">${meta.join('')}</div>
      </button>
    </div>`;
}

function renderPeriod() {
  const key = viewKey();
  const cats = view.cat === 'all' ? CATS : CATS.filter((c) => c.id === view.cat);
  const items = state.targets.filter((t) =>
    t.scope === view.scope && t.period === key && cats.some((c) => c.id === t.cat));
  const done = items.filter((t) => t.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  let html = '';

  // Carry-over banner: unfinished targets from earlier periods
  const curKey = currentKey(view.scope);
  const dismissKey = `${view.scope}:${curKey}`;
  if (key === curKey && !state.dismissed[dismissKey]) {
    const leftover = state.targets.filter((t) => t.scope === view.scope && t.period < curKey && !t.done);
    if (leftover.length) {
      const unit = view.scope === 'month' ? 'month' : 'week';
      html += `
        <div class="banner">
          <span><b>${leftover.length} unfinished</b> from earlier ${unit}s</span>
          <span style="display:flex;gap:6px;align-items:center">
            <button data-action="carry">Bring over</button>
            <button class="icon-btn" data-action="dismiss-carry" aria-label="Dismiss" style="background:none;color:var(--muted);padding:0;width:32px;height:32px">${ICON.x}</button>
          </span>
        </div>`;
    }
  }

  if (items.length) {
    html += `
      <div class="summary">
        <div class="summary-top"><b>${pct}%</b><span>${done} of ${items.length} done</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>`;
  }

  for (const c of cats) {
    const list = items.filter((t) => t.cat === c.id).sort(sortTargets);
    const cDone = list.filter((t) => t.done).length;
    const cPct = list.length ? (cDone / list.length) * 100 : 0;
    html += `
      <section class="cat-section">
        <div class="cat-head">
          <span class="cat-dot" style="background:${c.color}"></span>
          <h2>${esc(c.name)}</h2>
          <span class="count">${list.length ? `${cDone}/${list.length}` : ''}</span>
        </div>
        ${list.length ? `<div class="bar thin"><i style="width:${cPct}%;background:${c.color}"></i></div>` : '<div style="height:8px"></div>'}
        <div class="list">
          ${list.map((t) => cardHtml(t, false)).join('')}
          <button class="add-row" data-add="${c.id}">${ICON.plus}Add ${view.scope === 'month' ? 'monthly' : 'weekly'} target</button>
        </div>
      </section>`;
  }
  return html;
}

function renderSearch() {
  const q = view.query.trim().toLowerCase();
  const hits = state.targets.filter((t) =>
    (view.cat === 'all' || t.cat === view.cat) &&
    (t.title.toLowerCase().includes(q) ||
     t.notes.toLowerCase().includes(q) ||
     t.subtasks.some((s) => s.title.toLowerCase().includes(q))));

  if (!hits.length) {
    return `<div class="empty"><b>No matches</b>Nothing found for “${esc(view.query.trim())}”.</div>`;
  }

  const groups = new Map();
  for (const t of hits) {
    const g = `${t.period}|${t.scope}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(t);
  }
  const ordered = [...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  return ordered.map(([g, list]) => {
    const [period, scope] = g.split('|');
    return `
      <div class="result-group">${esc(SCOPE_NAME[scope])} · ${esc(periodName(scope, period))}</div>
      <div class="list">${list.sort(sortTargets).map((t) => cardHtml(t, true)).join('')}</div>`;
  }).join('');
}

/* ---------- Actions ---------- */

function findTarget(id) { return state.targets.find((t) => t.id === id); }

function toggleTarget(id) {
  const t = findTarget(id);
  if (!t) return;
  t.done = !t.done;
  if (t.done && navigator.vibrate) navigator.vibrate(8);
  save();
  render();
}

function carryOver() {
  const curKey = currentKey(view.scope);
  let n = 0;
  for (const t of state.targets) {
    if (t.scope === view.scope && t.period < curKey && !t.done) { t.period = curKey; n++; }
  }
  save();
  render();
  toast(`Moved ${n} target${n === 1 ? '' : 's'} to this ${view.scope === 'month' ? 'month' : 'week'}`);
}

function deleteTarget(id) {
  const i = state.targets.findIndex((t) => t.id === id);
  if (i < 0) return;
  lastDeleted = { target: state.targets[i], index: i };
  state.targets.splice(i, 1);
  save();
  closeSheet();
  render();
  toast('Target deleted', 'Undo', () => {
    if (!lastDeleted) return;
    state.targets.splice(lastDeleted.index, 0, lastDeleted.target);
    lastDeleted = null;
    save();
    render();
  });
}

/* ---------- Sheet: editor ---------- */

function openEditor(id, presetCat) {
  const existing = id ? findTarget(id) : null;
  draft = existing
    ? JSON.parse(JSON.stringify(existing))
    : {
        id: uid(),
        title: '',
        cat: presetCat || (view.cat !== 'all' ? view.cat : 'career'),
        priority: 'medium',
        notes: '',
        subtasks: [],
        done: false,
        scope: view.scope,
        period: viewKey(),
        created: Date.now(),
      };
  draft._isNew = !existing;
  sheetMode = 'editor';
  renderEditor();
  showSheet();
  // Focus in the same tap so iOS opens the keyboard
  if (draft._isNew) $('#fTitle')?.focus({ preventScroll: true });
}

function renderEditor() {
  const d = draft;
  const nextName = periodShort(d.scope, shiftKey(d.scope, d.period, 1));
  $('#sheet').innerHTML = `
    <div class="grabber"></div>
    <div class="sheet-head">
      <button class="text-btn" data-action="cancel">Cancel</button>
      <h3>${d._isNew ? 'New target' : 'Edit target'}</h3>
      <button class="primary" data-action="save" id="saveBtn" ${d.title.trim() ? '' : 'disabled'}>${d._isNew ? 'Add' : 'Save'}</button>
    </div>

    <div class="field">
      <textarea class="input title-input" id="fTitle" rows="1" placeholder="What's the target?" enterkeyhint="done">${esc(d.title)}</textarea>
    </div>

    <div class="field">
      <span class="label">Category</span>
      <div class="seg">
        ${CATS.map((c) => `<button data-set-cat="${c.id}" aria-pressed="${d.cat === c.id}"><span class="dot" style="background:${c.color}"></span>${esc(c.short)}</button>`).join('')}
      </div>
    </div>

    <div class="field">
      <span class="label">Priority</span>
      <div class="seg">
        ${PRIS.map((p) => `<button data-set-pri="${p.id}" aria-pressed="${d.priority === p.id}"><span class="dot" style="background:${p.color}"></span>${p.label}</button>`).join('')}
      </div>
    </div>

    <div class="field">
      <span class="label">Subtasks</span>
      <div class="subtasks" id="subList">
        ${d.subtasks.map(subRowHtml).join('')}
        <div class="sub-new">
          ${ICON.plus}
          <input type="text" id="fSubNew" placeholder="Add a subtask" enterkeyhint="enter">
        </div>
      </div>
    </div>

    <div class="field">
      <span class="label">Notes</span>
      <textarea class="textarea" id="fNotes" placeholder="Anything to remember…">${esc(d.notes)}</textarea>
    </div>

    <p class="info">${esc(SCOPE_NAME[d.scope])} target · ${esc(periodName(d.scope, d.period))}</p>

    ${d._isNew ? '' : `
      <div class="row-btns">
        <button class="wide-btn accent" data-action="toggle-done">${d.done ? 'Mark as not done' : 'Mark as done'}</button>
        <button class="wide-btn" data-action="move-next">Move to ${esc(nextName)}</button>
        <button class="wide-btn danger" data-action="delete">Delete target</button>
      </div>`}
  `;
  autosize($('#fTitle'));
  autosize($('#fNotes'));
}

function subRowHtml(s) {
  return `
    <div class="sub${s.done ? ' done' : ''}" data-sub="${esc(s.id)}">
      <button class="check small${s.done ? ' on' : ''}" data-sub-toggle="${esc(s.id)}" aria-label="Toggle subtask">${ICON.check}</button>
      <input type="text" value="${esc(s.title)}" data-sub-edit="${esc(s.id)}" aria-label="Subtask">
      <button class="x" data-sub-del="${esc(s.id)}" aria-label="Remove subtask">${ICON.x}</button>
    </div>`;
}

// Resize a textarea to its content without collapsing it first
// (collapsing makes the sheet jump on iPhone).
function autosize(el) {
  if (!el) return;
  const sheet = $('#sheet');
  const keep = sheet.scrollTop;
  const min = el.classList.contains('title-input') ? 0 : 96;
  if (el.scrollHeight > el.clientHeight) {
    el.style.height = `${el.scrollHeight + 2}px`;
  } else if (el.value.length < (el._lastLen || 0)) {
    el.style.height = `${min}px`;
    el.style.height = `${Math.max(min, el.scrollHeight + 2)}px`;
  }
  el._lastLen = el.value.length;
  sheet.scrollTop = keep;
}

// Small in-place updates, so a focused field (and the iPhone keyboard) stays put
function setPressed(attr, value) {
  document.querySelectorAll(`#sheet [${attr}]`).forEach((b) => {
    b.setAttribute('aria-pressed', String(b.getAttribute(attr) === value));
  });
}

function addSubtaskFromInput() {
  const input = $('#fSubNew');
  const title = input.value.trim();
  if (!title) return;
  const s = { id: uid(), title, done: false };
  draft.subtasks.push(s);
  input.closest('.sub-new').insertAdjacentHTML('beforebegin', subRowHtml(s));
  input.value = '';
}

const subById = (id) => draft.subtasks.find((s) => s.id === id);

function commitDraft() {
  if (!draft || !draft.title.trim()) return false;
  const pending = $('#fSubNew')?.value.trim();
  if (pending) draft.subtasks.push({ id: uid(), title: pending, done: false });

  const { _isNew, ...clean } = draft;
  clean.title = clean.title.trim();
  clean.subtasks = clean.subtasks.filter((s) => s.title.trim());
  const i = state.targets.findIndex((t) => t.id === clean.id);
  if (i >= 0) state.targets[i] = clean; else state.targets.push(clean);
  save();
  return true;
}

/* ---------- Sheet: settings ---------- */

function openSettings() {
  sheetMode = 'settings';
  renderSettings();
  showSheet();
}

function renderSettings() {
  const total = state.targets.length;
  const standalone = window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
  $('#sheet').innerHTML = `
    <div class="grabber"></div>
    <div class="sheet-head">
      <span style="width:60px"></span>
      <h3>Settings</h3>
      <button class="text-btn" data-action="cancel" style="width:60px;text-align:right">Done</button>
    </div>

    <div class="field">
      <span class="label">Appearance</span>
      <div class="seg">
        ${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) =>
          `<button data-theme="${v}" aria-pressed="${state.theme === v}">${l}</button>`).join('')}
      </div>
    </div>

    <span class="label">Your data</span>
    <div class="settings-group">
      <button data-action="export"><span>Export backup</span><span>${total} target${total === 1 ? '' : 's'}</span></button>
      <button data-action="import"><span>Import backup</span><span>Replaces current</span></button>
    </div>
    <p class="info">Your targets are saved only on this device, in this browser. Use Export now and then if you want a copy.</p>

    ${standalone ? '' : `
      <span class="label" style="margin-top:18px">Use it like an app</span>
      <p class="info">On iPhone: open this page in <b>Safari</b>, tap the <b>Share</b> button, then <b>Add to Home Screen</b>.
      It opens full-screen, works offline, and keeps your data safe — iOS can clear data of websites you only visit in the browser.</p>`}
  `;
}

function exportData() {
  const payload = { app: 'targets', version: 1, exported: new Date().toISOString(), targets: state.targets };
  const name = `targets-backup-${ymd(new Date())}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'Targets backup' }).catch(() => {});
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const list = Array.isArray(data) ? data : data.targets;
      if (!Array.isArray(list)) throw new Error('bad');
      const cleaned = list.filter((t) => t && t.id && t.title && t.scope && t.period).map((t) => ({
        id: String(t.id),
        title: String(t.title),
        cat: CATS.some((c) => c.id === t.cat) ? t.cat : 'career',
        priority: PRIS.some((p) => p.id === t.priority) ? t.priority : 'medium',
        notes: String(t.notes || ''),
        subtasks: Array.isArray(t.subtasks) ? t.subtasks.map((s) => ({ id: String(s.id || uid()), title: String(s.title || ''), done: !!s.done })) : [],
        done: !!t.done,
        scope: t.scope === 'week' ? 'week' : 'month',
        period: String(t.period),
        created: Number(t.created) || Date.now(),
      }));
      if (!confirm(`Replace your ${state.targets.length} current targets with ${cleaned.length} from the backup?`)) return;
      state.targets = cleaned;
      save();
      closeSheet();
      render();
      toast(`Imported ${cleaned.length} targets`);
    } catch (e) {
      toast('That file is not a Targets backup');
    }
  };
  reader.readAsText(file);
}

/* ---------- Sheet plumbing ---------- */

// iPhone Safari ignores overflow:hidden on <body>, so pin the page in place
// while a sheet is open; otherwise it scrolls behind the keyboard and jumps.
let lockedScrollY = 0;
function lockPage() {
  if (document.body.classList.contains('locked')) return;
  lockedScrollY = window.scrollY;
  document.body.style.top = `-${lockedScrollY}px`;
  document.body.classList.add('locked');
}
function unlockPage() {
  if (!document.body.classList.contains('locked')) return;
  document.body.classList.remove('locked');
  document.body.style.top = '';
  window.scrollTo(0, lockedScrollY);
}

// Keep the sheet sitting right above the iPhone keyboard.
function fitSheetToKeyboard() {
  const vv = window.visualViewport;
  const sheet = $('#sheet');
  if (!vv || sheet.hidden) return;
  const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  sheet.style.setProperty('--kb', `${Math.round(covered)}px`);
  sheet.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fitSheetToKeyboard);
  window.visualViewport.addEventListener('scroll', fitSheetToKeyboard);
}

function showSheet() {
  lockPage();
  $('#backdrop').hidden = false;
  $('#sheet').hidden = false;
  $('#sheet').scrollTop = 0;
  fitSheetToKeyboard();
}

function closeSheet() {
  document.activeElement?.blur?.();
  $('#backdrop').hidden = true;
  $('#sheet').hidden = true;
  $('#sheet').style.removeProperty('--kb');
  $('#sheet').style.removeProperty('--vvh');
  unlockPage();
  draft = null;
  sheetMode = null;
}

/* ---------- Toast ---------- */

let toastTimer;
function toast(msg, actionLabel, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  el.hidden = false;
  if (actionLabel) el.querySelector('button').onclick = () => { el.hidden = true; action(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, actionLabel ? 5000 : 2500);
}

/* ---------- Events ---------- */

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    view.scope = tab.dataset.scope;
    rememberUi();
    render();
    window.scrollTo({ top: 0 });
  });
});

$('#chips').addEventListener('click', (e) => {
  const chip = e.target.closest('[data-cat]');
  if (!chip) return;
  view.cat = chip.dataset.cat;
  rememberUi();
  render();
});

$('#prevBtn').addEventListener('click', () => { view.keys[view.scope] = shiftKey(view.scope, viewKey(), -1); render(); });
$('#nextBtn').addEventListener('click', () => { view.keys[view.scope] = shiftKey(view.scope, viewKey(), 1); render(); });
$('#periodLabel').addEventListener('click', () => { view.keys[view.scope] = currentKey(view.scope); render(); });

$('#searchBtn').addEventListener('click', () => {
  view.searching = true;
  render();
  $('#searchInput').focus();
});
$('#searchCancel').addEventListener('click', () => {
  view.searching = false;
  view.query = '';
  $('#searchInput').value = '';
  render();
});
$('#searchInput').addEventListener('input', (e) => { view.query = e.target.value; render(); });

$('#settingsBtn').addEventListener('click', openSettings);
$('#addBtn').addEventListener('click', () => openEditor(null));

$('#main').addEventListener('click', (e) => {
  const el = e.target.closest('[data-toggle],[data-open],[data-add],[data-action]');
  if (!el) return;
  if (el.dataset.toggle) toggleTarget(el.dataset.toggle);
  else if (el.dataset.open) openEditor(el.dataset.open);
  else if (el.dataset.add) openEditor(null, el.dataset.add);
  else if (el.dataset.action === 'carry') carryOver();
  else if (el.dataset.action === 'dismiss-carry') {
    state.dismissed[`${view.scope}:${currentKey(view.scope)}`] = true;
    save();
    render();
  }
});

$('#backdrop').addEventListener('click', () => {
  if (sheetMode === 'editor' && draft && draft.title.trim()) { commitDraft(); render(); }
  closeSheet();
});

$('#sheet').addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  const a = el.dataset.action;

  if (a === 'cancel') { closeSheet(); return; }
  if (a === 'save') { if (commitDraft()) { closeSheet(); render(); } return; }
  if (a === 'export') { exportData(); return; }
  if (a === 'import') { $('#importFile').value = ''; $('#importFile').click(); return; }

  if (el.dataset.theme) {
    state.theme = el.dataset.theme;
    save();
    applyTheme();
    renderSettings();
    return;
  }

  if (!draft) return;
  if (el.dataset.setCat) { draft.cat = el.dataset.setCat; setPressed('data-set-cat', draft.cat); }
  else if (el.dataset.setPri) { draft.priority = el.dataset.setPri; setPressed('data-set-pri', draft.priority); }
  else if (el.dataset.subToggle) {
    const s = subById(el.dataset.subToggle);
    if (!s) return;
    s.done = !s.done;
    el.classList.toggle('on', s.done);
    el.closest('.sub').classList.toggle('done', s.done);
  } else if (el.dataset.subDel) {
    draft.subtasks = draft.subtasks.filter((s) => s.id !== el.dataset.subDel);
    el.closest('.sub').remove();
  } else if (a === 'toggle-done') {
    draft.done = !draft.done;
    commitDraft(); closeSheet(); render();
  } else if (a === 'move-next') {
    draft.period = shiftKey(draft.scope, draft.period, 1);
    const where = periodShort(draft.scope, draft.period);
    commitDraft(); closeSheet(); render();
    toast(`Moved to ${where}`);
  } else if (a === 'delete') {
    if (confirm('Delete this target?')) deleteTarget(draft.id);
  }
});

$('#sheet').addEventListener('input', (e) => {
  if (!draft) return;
  const el = e.target;
  if (el.id === 'fTitle') {
    draft.title = el.value.replace(/\n/g, ' ');
    if (el.value !== draft.title) el.value = draft.title;
    autosize(el);
    $('#saveBtn').disabled = !draft.title.trim();
  } else if (el.id === 'fNotes') {
    draft.notes = el.value;
    autosize(el);
  } else if (el.dataset.subEdit) {
    const s = subById(el.dataset.subEdit);
    if (s) s.title = el.value;
  }
});

$('#sheet').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  if (e.target.id === 'fSubNew') { e.preventDefault(); addSubtaskFromInput(); }
  else if (e.target.id === 'fTitle') { e.preventDefault(); e.target.blur(); }
});

$('#importFile').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (file) importData(file);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
});

// Roll over to the new week/month if the app stays open past midnight
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  for (const s of ['month', 'week']) {
    if (view.keys[s] < currentKey(s) && view.keys[s] === shiftKey(s, currentKey(s), -1)) view.keys[s] = currentKey(s);
  }
  render();
});

/* ---------- Start ---------- */

applyTheme();
render();

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // When a new version of the app is published, reload once to show it
  // (only if no form is open, so nothing being typed is lost).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded || !$('#sheet').hidden) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

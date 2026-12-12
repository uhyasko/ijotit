// ijotit: notes list on the left, editor on the right.
// Everything is kept in chrome.storage.local and saves a moment after you stop typing.
const $ = (id) => document.getElementById(id);
const editor = $('editor');
const list = $('list');
const filter = $('filter');

const isFull = new URLSearchParams(location.search).has('full');
if (isFull) document.body.classList.add('full');

const WELCOME = `welcome to ijotit!

- just type. notes save by themselves.
- "new" starts another note. the first line becomes its name.
- select text on any web page, right-click, and choose "add to ijotit".
- the window button (top right) opens ijotit in its own resizable window.
- alt+shift+j opens ijotit from anywhere. ctrl+s saves the note as a .txt file.

notes stay in this browser only. delete this one whenever you like.

enjoy-alealfjui`;

let notes = [];
let currentId = null;
let settings = { wrap: true, size: 13 };
let saveTimer = null;

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const blank = (text = '') => { const now = Date.now(); return { id: newId(), text, created: now, updated: now }; };
const current = () => notes.find((n) => n.id === currentId);
const byRecent = () => [...notes].sort((a, b) => b.updated - a.updated);

function titleOf(note) {
  const line = note.text.split('\n').find((l) => l.trim());
  return line ? line.trim().slice(0, 80) : 'untitled';
}

function when(t) {
  const d = new Date(t);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const opts = { month: 'short', day: 'numeric' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString([], opts);
}

/* ---------- saving ---------- */
function setSaved(text) { $('saved').textContent = text; }

function scheduleSave() {
  setSaved('saving...');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}

async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  await chrome.storage.local.set({ notes, currentId });
  setSaved('saved');
}

function saveSettings() { chrome.storage.local.set({ settings }); }

// don't lose the last few keystrokes when the popup closes
addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) saveNow(); });

/* ---------- drawing ---------- */
function renderList() {
  const q = filter.value.trim().toLowerCase();
  const shown = byRecent().filter((n) => !q || n.text.toLowerCase().includes(q));
  const items = shown.map((n) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.dataset.id = n.id;
    li.setAttribute('aria-selected', String(n.id === currentId));
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = titleOf(n);
    const d = document.createElement('span');
    d.className = 'd';
    d.textContent = when(n.updated);
    li.append(t, d);
    return li;
  });
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'no notes match';
    items.push(li);
  }
  list.replaceChildren(...items);
  $('total').textContent = `${notes.length} note${notes.length === 1 ? '' : 's'}`;
}

function updateCount() {
  const text = editor.value;
  const words = (text.match(/\S+/g) || []).length;
  $('count').textContent = `${words} word${words === 1 ? '' : 's'}, ${text.length} char${text.length === 1 ? '' : 's'}`;
}

function applySettings() {
  editor.wrap = settings.wrap ? 'soft' : 'off';
  editor.style.fontSize = `${settings.size}px`;
  $('wrap').setAttribute('aria-pressed', String(settings.wrap));
}

/* ---------- actions ---------- */
function openNote(id, focus = true) {
  const prev = current();
  // a note you left empty isn't worth keeping
  if (prev && prev.id !== id && !prev.text.trim() && notes.length > 1) notes = notes.filter((n) => n !== prev);
  currentId = id;
  const note = current();
  editor.value = note ? note.text : '';
  renderList();
  updateCount();
  scheduleSave();
  if (focus) {
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  }
  editor.scrollTop = focus ? editor.scrollHeight : 0;
}

function newNote() {
  const note = current();
  if (note && !note.text.trim()) { editor.focus(); return; }
  if (filter.value) filter.value = '';
  const fresh = blank();
  notes.push(fresh);
  openNote(fresh.id);
}

function confirmBox(message) {
  const dlg = $('confirm');
  $('confirm-msg').textContent = message;
  dlg.returnValue = '';
  dlg.showModal();
  $('confirm-no').focus();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'yes'), { once: true }));
}

async function deleteNote() {
  const note = current();
  if (!note) return;
  if (note.text.trim() && !(await confirmBox(`delete "${titleOf(note).slice(0, 40)}"? this can't be undone.`))) { editor.focus(); return; }
  notes = notes.filter((n) => n !== note);
  if (!notes.length) notes.push(blank());
  currentId = null;
  openNote(byRecent()[0].id);
  setSaved('deleted');
}

function flash(text) {
  setSaved(text);
  setTimeout(() => { if ($('saved').textContent === text) setSaved('saved'); }, 1600);
}

async function copyNote() {
  try {
    await navigator.clipboard.writeText(editor.value);
    flash('copied!');
  } catch {
    const { selectionStart, selectionEnd } = editor;
    editor.select();
    const ok = document.execCommand('copy');
    editor.setSelectionRange(selectionStart, selectionEnd);
    flash(ok ? 'copied!' : 'copy failed');
  }
}

function downloadNote() {
  const note = current();
  if (!note) return;
  const name = titleOf(note).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').slice(0, 40).trim() || 'note';
  const url = URL.createObjectURL(new Blob([note.text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  flash('saved .txt');
}

async function popOut() {
  await saveNow();
  await chrome.windows.create({ url: chrome.runtime.getURL('popup.html?full=1'), type: 'popup', width: 760, height: 540 });
  window.close();
}

/* ---------- wiring ---------- */
editor.addEventListener('input', () => {
  const note = current();
  if (!note) return;
  note.text = editor.value;
  note.updated = Date.now();
  renderList();
  updateCount();
  scheduleSave();
});

list.addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]');
  if (li) openNote(li.dataset.id);
});

list.addEventListener('keydown', (e) => {
  const ids = [...list.querySelectorAll('li[data-id]')].map((li) => li.dataset.id);
  if (!ids.length) return;
  const i = ids.indexOf(currentId);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const next = ids[Math.min(ids.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    openNote(next, false);
    list.querySelector(`li[data-id="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    editor.focus();
  } else if (e.key === 'Delete') {
    e.preventDefault();
    deleteNote();
  }
});

filter.addEventListener('input', renderList);
filter.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && filter.value) { e.preventDefault(); filter.value = ''; renderList(); }
  if (e.key === 'Enter') {
    const first = list.querySelector('li[data-id]');
    if (first) openNote(first.dataset.id);
  }
});

$('new').addEventListener('click', newNote);
$('delete').addEventListener('click', deleteNote);
$('copy').addEventListener('click', copyNote);
$('download').addEventListener('click', downloadNote);
$('wrap').addEventListener('click', () => { settings.wrap = !settings.wrap; applySettings(); saveSettings(); });
$('smaller').addEventListener('click', () => { settings.size = Math.max(10, settings.size - 1); applySettings(); saveSettings(); });
$('bigger').addEventListener('click', () => { settings.size = Math.min(24, settings.size + 1); applySettings(); saveSettings(); });
$('popout').addEventListener('click', popOut);
$('close').addEventListener('click', async () => { if (saveTimer) await saveNow(); window.close(); });
if (isFull) $('popout').hidden = true;

document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (e.altKey && !e.ctrlKey && key === 'n') { e.preventDefault(); newNote(); }
  else if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); downloadNote(); }
  else if ((e.ctrlKey || e.metaKey) && key === 'f') { e.preventDefault(); filter.focus(); filter.select(); }
});

// Another ijotit window, or the right-click "add to ijotit", changed the notes.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.notes) return;
  const incoming = Array.isArray(changes.notes.newValue) ? changes.notes.newValue : [];
  if (JSON.stringify(incoming) === JSON.stringify(notes)) return; // our own save
  const mine = current();
  notes = incoming.map((n) => (mine && n.id === mine.id && mine.updated >= n.updated ? mine : n));
  if (mine && mine.text.trim() && !notes.some((n) => n.id === mine.id)) notes.push(mine);
  if (!notes.length) notes.push(blank());

  const wanted = changes.currentId?.newValue;
  const typing = document.activeElement === editor;
  if (wanted && wanted !== currentId && !typing && notes.some((n) => n.id === wanted)) { openNote(wanted, false); return; }
  if (!current()) { openNote(byRecent()[0].id, false); return; }
  if (!typing && current().text !== editor.value) { editor.value = current().text; updateCount(); }
  renderList();
});

/* ---------- start ---------- */
async function start() {
  const data = await chrome.storage.local.get(['notes', 'currentId', 'settings']);
  settings = { ...settings, ...(data.settings || {}) };
  if (!Array.isArray(data.notes)) {
    notes = [blank(WELCOME)]; // first time ever
  } else {
    notes = data.notes.filter((n) => n && typeof n.text === 'string' && (n.text.trim() || n.id === data.currentId));
  }
  if (!notes.length) notes.push(blank());
  applySettings();
  const id = notes.some((n) => n.id === data.currentId) ? data.currentId : byRecent()[0].id;
  openNote(id);
  setSaved('saved');
}

start();

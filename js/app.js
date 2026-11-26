/* ============================================================
   App logic: renders pages, wires forms, handles delete
   confirmations, and shows the data-file status bar.
   All data goes through MudaeStore (store.js).
   ============================================================ */

const EDIT_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 ' +
  '2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 ' +
  '15l-4 1 1-4 9.5-9.5z"></path></svg>';

const TRASH_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6">' +
  '</polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 ' +
  '2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line>' +
  '<line x1="14" y1="11" x2="14" y2="17"></line></svg>';

// App version — bump on each deploy; shown in the data bar and used for
// cache-busting the script/style links so devices pick up new code.
const APP_VERSION = "3";

const IMAGES_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="14" ' +
  'height="14" rx="2" ry="2"></rect><path d="M7 21h12a2 2 0 0 0 2-2V9"></path>' +
  '<circle cx="8" cy="8" r="1.4"></circle><path d="M3 13l3-3 4 4"></path></svg>';

const COPY_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2">' +
  '</rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';

// ---- helpers ------------------------------------------------

function escapeHtml(text) {
  if (text == null) return "";
  return String(text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function linkifySource(text) {
  return escapeHtml(text).replace(
    /(?:&lt;)?(https?:\/\/[^\s<>&]+)(?:&gt;)?/g,
    '<a href="$1" target="_blank" rel="noopener">$1</a>'
  );
}

function countCharacters(user) {
  return user.submissions.reduce((sum, sub) => sum + (sub.characters ? sub.characters.length : 0), 0);
}

// ---- confirmation modal -------------------------------------

function openConfirm(message, onConfirm, okLabel) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML =
    '<div class="modal">' +
    '  <p class="modal-msg"></p>' +
    '  <div class="modal-actions">' +
    '    <button class="btn btn-secondary btn-small" data-act="cancel">Cancel</button>' +
    '    <button class="btn btn-danger btn-small" data-act="ok"></button>' +
    '  </div>' +
    '</div>';
  overlay.querySelector(".modal-msg").textContent = message;
  overlay.querySelector('[data-act="ok"]').textContent = okLabel || "Delete";

  function close() {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  }
  function onKey(e) { if (e.key === "Escape") close(); }

  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  overlay.querySelector('[data-act="cancel"]').addEventListener("click", close);
  overlay.querySelector('[data-act="ok"]').addEventListener("click", () => { close(); onConfirm(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
}

// A modal with a single text input. onSubmit(value) may throw to keep the
// modal open and show the error; returning normally closes it.
function openPrompt(message, initialValue, onSubmit) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML =
    '<div class="modal">' +
    '  <p class="modal-msg"></p>' +
    '  <input type="text" class="modal-input" autocomplete="off">' +
    '  <p class="modal-error form-error"></p>' +
    '  <div class="modal-actions">' +
    '    <button class="btn btn-secondary btn-small" data-act="cancel">Cancel</button>' +
    '    <button class="btn btn-small" data-act="ok">Save</button>' +
    '  </div>' +
    '</div>';
  overlay.querySelector(".modal-msg").textContent = message;
  const input = overlay.querySelector(".modal-input");
  const errBox = overlay.querySelector(".modal-error");
  input.value = initialValue || "";

  function close() {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  }
  function submit() {
    errBox.textContent = "";
    try { onSubmit(input.value); close(); }
    catch (ex) { errBox.textContent = ex.message; }
  }
  function onKey(e) {
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && document.activeElement === input) submit();
  }

  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  overlay.querySelector('[data-act="cancel"]').addEventListener("click", close);
  overlay.querySelector('[data-act="ok"]').addEventListener("click", submit);
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  input.focus();
  input.select();
}

// A modal presenting a vertical list of choices. choices: [{label, value}].
// onPick(value) is called with the chosen value; Cancel/Escape just closes.
function openChoice(message, choices, onPick) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML =
    '<div class="modal">' +
    '  <p class="modal-msg"></p>' +
    '  <div class="modal-choices"></div>' +
    '  <div class="modal-actions">' +
    '    <button class="btn btn-secondary btn-small" data-act="cancel">Cancel</button>' +
    '  </div>' +
    '</div>';
  overlay.querySelector(".modal-msg").textContent = message;
  const listBox = overlay.querySelector(".modal-choices");
  choices.forEach(c => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-small modal-choice";
    b.textContent = c.label;
    b.addEventListener("click", () => { close(); onPick(c.value); });
    listBox.appendChild(b);
  });

  function close() { overlay.remove(); document.removeEventListener("keydown", onKey); }
  function onKey(e) { if (e.key === "Escape") close(); }

  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  overlay.querySelector('[data-act="cancel"]').addEventListener("click", close);
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
}

// A modal with one or more labelled text inputs. fields: [{label, value, placeholder}].
// onSubmit(valuesArray) may throw to keep the modal open and show the error.
function openForm(message, fields, onSubmit) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML =
    '<div class="modal">' +
    '  <p class="modal-msg"></p>' +
    '  <div class="modal-fields"></div>' +
    '  <p class="modal-error form-error"></p>' +
    '  <div class="modal-actions">' +
    '    <button class="btn btn-secondary btn-small" data-act="cancel">Cancel</button>' +
    '    <button class="btn btn-small" data-act="ok">Save</button>' +
    '  </div>' +
    '</div>';
  overlay.querySelector(".modal-msg").textContent = message;
  const box = overlay.querySelector(".modal-fields");
  const errBox = overlay.querySelector(".modal-error");
  const inputs = fields.map(f => {
    const wrap = document.createElement("label");
    wrap.className = "modal-field";
    const span = document.createElement("span");
    span.className = "modal-field-label";
    span.textContent = f.label;
    const inp = document.createElement("input");
    inp.type = "text"; inp.className = "modal-input"; inp.autocomplete = "off";
    inp.value = f.value || "";
    if (f.placeholder) inp.placeholder = f.placeholder;
    wrap.appendChild(span); wrap.appendChild(inp); box.appendChild(wrap);
    return inp;
  });

  function close() { overlay.remove(); document.removeEventListener("keydown", onKey); }
  function submit() {
    errBox.textContent = "";
    try { onSubmit(inputs.map(i => i.value)); close(); }
    catch (ex) { errBox.textContent = ex.message; }
  }
  function onKey(e) {
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && inputs.indexOf(document.activeElement) !== -1) submit();
  }

  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  overlay.querySelector('[data-act="cancel"]').addEventListener("click", close);
  overlay.querySelector('[data-act="ok"]').addEventListener("click", submit);
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  if (inputs[0]) { inputs[0].focus(); inputs[0].select(); }
}

// ---- clipboard ----------------------------------------------

function flashCopied(btn) {
  if (!btn) return;
  btn.classList.add("copied");
  clearTimeout(btn._copyTimer);
  if (btn.querySelector("svg")) {   // icon button: flash a class, keep the icon
    btn._copyTimer = setTimeout(() => btn.classList.remove("copied"), 900);
    return;
  }
  const prev = btn.getAttribute("data-label") || btn.textContent;
  btn.setAttribute("data-label", prev);
  btn.textContent = "Copied!";
  btn._copyTimer = setTimeout(() => { btn.textContent = prev; btn.classList.remove("copied"); }, 1200);
}
function copyText(text, btn) {
  const ok = () => flashCopied(btn);
  const fallback = () => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.top = "-1000px"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.focus(); ta.select();
      document.execCommand("copy"); document.body.removeChild(ta); ok();
    } catch (e) { /* give up silently */ }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(ok).catch(fallback);
  } else fallback();
}

// ---- cloud sync (private Gist) ------------------------------
// One secret Gist holds the whole database as data.js text. Token + Gist id live
// only in this browser's localStorage. Pull on open, debounced push on change,
// and an explicit prompt whenever two copies disagree — never a silent wipe.
const MudaeSync = (function () {
  const TOKEN_KEY = "mudaeGistToken";
  const GIST_KEY = "mudaeGistId";
  const FILE_KEY = "mudaeGistFile";     // remembered filename inside the gist
  const SYNCED_KEY = "mudaeSyncedHash"; // hash of the last text we and the gist agreed on
  const DEFAULT_FILE = "mudae-data.js";
  let applying = false;                  // true while writing a pulled copy locally
  let pushTimer = null;
  let statusCb = null;

  function get(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function cfg() { return { token: get(TOKEN_KEY), gist: get(GIST_KEY) }; }
  function configured() { const c = cfg(); return !!(c.token && c.gist); }
  function parseGistId(v) { const m = (v || "").trim().match(/[0-9a-fA-F]{20,}/); return m ? m[0] : (v || "").trim(); }
  function setConfig(token, gist) { set(TOKEN_KEY, (token || "").trim()); set(GIST_KEY, parseGistId(gist)); }
  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(16); }
  function onStatus(cb) { statusCb = cb; status(configured() ? "synced" : "off"); }
  function status(s) { if (statusCb) statusCb(s); }
  function localText() { return MudaeStore.exportText(); }

  async function apiGet() {
    const c = cfg();
    const r = await fetch("https://api.github.com/gists/" + encodeURIComponent(c.gist), {
      headers: { Authorization: "Bearer " + c.token, Accept: "application/vnd.github+json" }
    });
    if (r.status === 401) throw new Error("Token rejected (401). Check the token has the 'gist' scope.");
    if (r.status === 404) throw new Error("Gist not found (404). Check the Gist ID / token.");
    if (!r.ok) throw new Error("Gist fetch failed (" + r.status + ").");
    const j = await r.json();
    const names = j.files ? Object.keys(j.files) : [];
    if (!names.length) { set(FILE_KEY, DEFAULT_FILE); return ""; }
    const name = names.indexOf(get(FILE_KEY)) !== -1 ? get(FILE_KEY)
      : (names.indexOf(DEFAULT_FILE) !== -1 ? DEFAULT_FILE
        : (names.filter(n => /\.js$/i.test(n))[0] || names[0]));
    set(FILE_KEY, name);
    const f = j.files[name];
    if (f.truncated && f.raw_url) { const rr = await fetch(f.raw_url); return await rr.text(); }
    return f.content || "";
  }
  async function apiPut(text) {
    const c = cfg();
    const name = get(FILE_KEY) || DEFAULT_FILE;
    const body = { files: {} };
    body.files[name] = { content: text };
    const r = await fetch("https://api.github.com/gists/" + encodeURIComponent(c.gist), {
      method: "PATCH",
      headers: { Authorization: "Bearer " + c.token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error("Gist save failed (" + r.status + ").");
  }

  function applyRemote(text) {
    applying = true;
    try { MudaeStore.importDataFile(text); set(SYNCED_KEY, hash(text)); }
    finally { applying = false; }
  }

  async function push() {
    if (!configured()) return;
    status("saving");
    const text = localText();
    await apiPut(text);
    set(SYNCED_KEY, hash(text));
    status("synced");
  }
  function schedulePush() {
    if (!configured() || applying) return;
    status("pending");
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { push().catch(() => status("error")); }, 1500);
  }
  function onLocalSave() { schedulePush(); }

  // First-time wiring from the settings dialog: reconcile this device with the gist.
  async function connect(token, gist) {
    if (!(token || "").trim() || !(gist || "").trim()) throw new Error("Enter both a token and a Gist ID.");
    setConfig(token, gist);
    status("syncing");
    const remote = await apiGet();                 // throws on bad token/id
    const local = localText();
    if (!remote.trim()) { await push(); return "uploaded"; }       // empty gist -> seed it
    if (hash(remote) === hash(local)) { set(SYNCED_KEY, hash(local)); status("synced"); return "match"; }
    if (MudaeStore.isEmptyDB()) {                                   // fresh device -> just pull
      try { applyRemote(remote); location.reload(); return "pulled"; } catch (e) { status("error"); throw e; }
    }
    return await new Promise(resolve => {
      openChoice("The Gist and this device have different data. Which should win?", [
        { label: "Use the Gist (replace this device)", value: "remote" },
        { label: "Upload this device (overwrite the Gist)", value: "local" }
      ], val => {
        if (val === "remote") { try { applyRemote(remote); resolve("pulled"); location.reload(); } catch (e) { status("error"); resolve("error"); } }
        else { push().then(() => resolve("uploaded")).catch(() => { status("error"); resolve("error"); }); }
      });
    });
  }

  // Automatic on page open: adopt the gist if it moved on since our last sync.
  async function pullOnOpen() {
    if (!configured()) return;
    status("syncing");
    let remote;
    try { remote = await apiGet(); } catch (e) { status("error"); return; }
    if (!remote.trim()) { status("synced"); return; }
    const synced = get(SYNCED_KEY);
    const rHash = hash(remote), lHash = hash(localText());
    if (rHash === synced) { status("synced"); return; }            // nothing new on the gist
    const localChanged = synced !== "" && lHash !== synced;
    if (synced === "" || localChanged) {                           // both sides differ
      if (MudaeStore.isEmptyDB()) {                                // fresh device -> just pull
        try { applyRemote(remote); location.reload(); } catch (e) { status("error"); }
        return;
      }
      status("conflict");
      openChoice("This device and the cloud both changed since the last sync. Keep which copy?", [
        { label: "Use cloud copy (replace this device)", value: "remote" },
        { label: "Keep this device (upload it)", value: "local" }
      ], val => {
        if (val === "remote") { try { applyRemote(remote); location.reload(); } catch (e) { status("error"); } }
        else { push().catch(() => status("error")); }
      });
      return;
    }
    try { applyRemote(remote); location.reload(); } catch (e) { status("error"); }   // remote moved, local clean
  }

  async function syncNow() {
    if (!configured()) { return; }
    try { await push(); } catch (e) { status("error"); return; }
    await pullOnOpen();
  }

  return { configured, cfg, connect, pullOnOpen, push, schedulePush, onLocalSave, onStatus, syncNow, parseGistId };
})();
if (typeof window !== "undefined") window.MudaeSync = MudaeSync;

// ---- users list page ----------------------------------------

const HIDDEN_STATUSES_KEY = "mudaeHiddenStatuses";

// User-type sort order: helpers first, then alts, then mains.
const TYPE_ORDER = { helper: 0, alt: 1, main: 2 };
function typeRank(t) {
  const r = TYPE_ORDER[t];
  return r === undefined ? 99 : r;
}

const HIDDEN_TYPES_KEY = "mudaeHiddenTypes";
const TYPE_LIST = ["helper", "alt", "main"];

function getHidden(key) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) || [];
  } catch (e) { /* ignore */ }
  return [];
}
function setHidden(key, arr) {
  localStorage.setItem(key, JSON.stringify(arr));
}

function statusChip(statusId) {
  return `<span class="status-chip">
            <span class="status-dot dot-${escapeHtml(statusId)}"></span>
            ${escapeHtml(MudaeStore.statusLabel(statusId))}
          </span>`;
}

function renderUserList() {
  const container = document.getElementById("userList");

  // Order: type (helper → alt → main), then status order, then name.
  let users = MudaeStore.getAllUsers().slice().sort((a, b) => {
    const t = typeRank(a.type) - typeRank(b.type);
    if (t !== 0) return t;
    const s = MudaeStore.statusRank(a.status) - MudaeStore.statusRank(b.status);
    if (s !== 0) return s;
    return a.username.localeCompare(b.username);
  });

  const searchBox = document.getElementById("userSearch");
  const term = searchBox ? searchBox.value.trim().toLowerCase() : "";

  if (term) {
    // Searching by username overrides the type/status filters.
    users = users.filter(u => u.username.toLowerCase().includes(term));
  } else {
    const hiddenTypes = getHidden(HIDDEN_TYPES_KEY);
    const hiddenStatuses = getHidden(HIDDEN_STATUSES_KEY);
    users = users.filter(u => !hiddenTypes.includes(u.type) && !hiddenStatuses.includes(u.status));
  }

  const countEl = document.getElementById("userCount");
  if (countEl) countEl.textContent = users.length + (users.length === 1 ? " user shown" : " users shown");

  if (!users.length) {
    container.innerHTML = term
      ? `<p class="empty">No users match "${escapeHtml(term)}".</p>`
      : '<p class="empty">No users to show.</p>';
    return;
  }

  container.innerHTML = users.map(user => {
    const events = user.submissions.length;
    const chars = countCharacters(user);
    const href = "user.html?u=" + encodeURIComponent(user.username);
    return `
      <a class="user-row" href="${href}">
        <span class="user-name">${escapeHtml(user.username)}</span>
        <span class="badge badge-${escapeHtml(user.type)}">${escapeHtml(user.type)}</span>
        ${statusChip(user.status)}
        <span class="user-stats">${chars} character${chars === 1 ? "" : "s"}
          &middot; ${events} submission${events === 1 ? "" : "s"}</span>
        <span class="chev">&rsaquo;</span>
      </a>`;
  }).join("");
}

// Builds a filter bar of checkboxes (checked = shown; stores the HIDDEN ids).
// `items` = [{id, label, dotClass}]. `onChange` re-renders the relevant list.
function buildFilterBar(barId, label, key, items, onChange) {
  const bar = document.getElementById(barId);
  if (!bar) return;
  onChange = onChange || renderUserList;
  const hidden = getHidden(key);
  bar.innerHTML =
    `<span class="filter-label">${label}</span>` +
    items.map(it => {
      const dot = it.dotClass ? `<span class="status-dot ${it.dotClass}"></span>` : "";
      return `
      <label class="checkbox">
        <input type="checkbox" data-val="${escapeHtml(it.id)}" ${hidden.includes(it.id) ? "" : "checked"}>
        ${dot}${escapeHtml(it.label)}
      </label>`;
    }).join("");

  bar.querySelectorAll("input[data-val]").forEach(cb => {
    cb.addEventListener("change", () => {
      const id = cb.getAttribute("data-val");
      let h = getHidden(key);
      if (cb.checked) h = h.filter(x => x !== id);
      else if (!h.includes(id)) h.push(id);
      setHidden(key, h);
      onChange();
    });
  });
}

function initUsersPage() {
  const search = document.getElementById("userSearch");
  if (search) search.addEventListener("input", renderUserList);

  buildFilterBar("typeFilters", "Type:", HIDDEN_TYPES_KEY,
    TYPE_LIST.map(t => ({ id: t, label: t, dotClass: "dot-type-" + t })));
  buildFilterBar("statusFilters", "Status:", HIDDEN_STATUSES_KEY,
    MudaeStore.STATUSES.map(s => ({ id: s.id, label: s.label, dotClass: "dot-" + s.id })));
  renderUserList();
}

// ---- characters page ----------------------------------------

const CHAR_SERIES_KEY = "mudaeCharSeries"; // SELECTED (shown) series; empty = none
const CHAR_EVENTS_KEY = "mudaeCharHiddenEvents"; // HIDDEN events; empty = all shown
const WIP_SERIES = "__WIP__"; // pseudo-series for WIP placeholders

function getSelectedSeries() { return getHidden(CHAR_SERIES_KEY); }
function setSelectedSeries(arr) { setHidden(CHAR_SERIES_KEY, arr); }

function buildSeriesFilter() {
  const bar = document.getElementById("seriesFilters");
  if (!bar) return;
  const hasWip = MudaeStore.getAllCharacters().some(c => c.wip);
  const items = (hasWip ? [{ id: WIP_SERIES, label: "Wip" }] : [])
    .concat(MudaeStore.getAllSeries().map(s => ({ id: s, label: s })));
  if (!items.length) {
    bar.innerHTML = '<span class="filter-label">No series yet — add some submissions first.</span>';
    return;
  }
  const selected = getSelectedSeries();
  bar.innerHTML =
    '<span class="filter-label">Series:</span>' +
    items.map(it => `
      <label class="checkbox">
        <input type="checkbox" data-series="${escapeHtml(it.id)}" ${selected.includes(it.id) ? "checked" : ""}>
        ${escapeHtml(it.label)}
      </label>`).join("");

  bar.querySelectorAll("input[data-series]").forEach(cb => {
    cb.addEventListener("change", () => {
      const s = cb.getAttribute("data-series");
      let sel = getSelectedSeries();
      if (cb.checked) { if (!sel.includes(s)) sel.push(s); }
      else sel = sel.filter(x => x !== s);
      setSelectedSeries(sel);
      renderCharacterList();
    });
  });
}

function renderCharacterList() {
  const container = document.getElementById("charList");
  const searchBox = document.getElementById("charSearch");
  const countEl = document.getElementById("charCount");
  const term = searchBox ? searchBox.value.trim().toLowerCase() : "";

  let chars = MudaeStore.getAllCharacters();

  if (term) {
    // Search by name overrides the series filters entirely.
    chars = chars.filter(c => c.name.toLowerCase().includes(term));
  } else {
    const selected = getSelectedSeries();
    if (!selected.length) {
      if (countEl) countEl.textContent = "0 characters shown";
      container.innerHTML = '<p class="empty">Select one or more series above to show characters.</p>';
      return;
    }
    const hiddenEvents = getHidden(CHAR_EVENTS_KEY);
    chars = chars.filter(c => {
      const seriesMatch = c.wip
        ? selected.includes(WIP_SERIES)
        : selected.includes((c.series || "").trim());
      return seriesMatch && !hiddenEvents.includes(c._date);
    });
  }

  // Group by user (stable sort keeps each user's submissions newest-first and
  // keeps the two characters of a submission next to each other).
  chars.sort((a, b) => (a._user || "").localeCompare(b._user || ""));

  if (countEl)
    countEl.textContent = chars.length + (chars.length === 1 ? " character shown" : " characters shown");

  if (!chars.length) {
    container.innerHTML = term
      ? `<p class="empty">No characters match "${escapeHtml(term)}".</p>`
      : '<p class="empty">No characters in the selected series.</p>';
    return;
  }

  container.innerHTML =
    '<div class="char-grid">' + chars.map(c => renderCharacterCard(c, c._user)).join("") + '</div>';
}

function initCharactersPage() {
  const search = document.getElementById("charSearch");
  if (search) search.addEventListener("input", renderCharacterList);
  buildSeriesFilter();
  buildFilterBar("eventFilters", "Event:", CHAR_EVENTS_KEY,
    MudaeStore.getEvents().map(ev => ({ id: ev, label: ev, dotClass: "" })),
    renderCharacterList);
  renderCharacterList();
}

// ---- up for grabs (UFG): list of series ---------------------

function renderUfgSeriesList() {
  const container = document.getElementById("ufgSeriesList");
  const countEl = document.getElementById("ufgSeriesCount");
  const searchBox = document.getElementById("ufgSearch");
  const term = searchBox ? searchBox.value.trim().toLowerCase() : "";

  let list = MudaeStore.getUfgSeriesList();
  if (term) list = list.filter(s => s.series.toLowerCase().includes(term));

  if (countEl) countEl.textContent = list.length + " series";

  if (!list.length) {
    container.innerHTML = term
      ? `<p class="empty">No series match "${escapeHtml(term)}".</p>`
      : '<p class="empty">No up-for-grabs characters yet. Use "+ Add characters".</p>';
    return;
  }

  const rows = list.map(s => {
    const href = "ufg.html?series=" + encodeURIComponent(s.series);
    const extra = s.species ? ` &middot; ${s.species} species` : "";
    const tag = s.isBundle ? ' <span class="bundle-tag">bundle</span>' : "";
    const done = MudaeStore.isSeriesDone(s.series);
    return `
      <div class="series-row">
        <input type="checkbox" class="series-done" data-bundle="${escapeHtml(s.series)}" ${done ? "checked" : ""}
          title="Mark when all characters here are added to the website" aria-label="All characters added to the website">
        <a class="user-row" href="${href}">
          <span class="user-name">${escapeHtml(s.series)}${tag}</span>
          <span class="user-stats">${s.count} character${s.count === 1 ? "" : "s"}
            &middot; ${s.website} on website${extra}</span>
          <span class="chev">&rsaquo;</span>
        </a>
      </div>`;
  });

  // "All characters" pinned first (hidden while searching for a series).
  if (!term) {
    const all = MudaeStore.getAllUfgs();
    const normal = all.filter(c => !c.isSpecies).length;
    const web = all.filter(c => c.websiteAdded).length;
    rows.unshift(`
      <div class="series-row">
        <span class="series-check-spacer"></span>
        <a class="user-row" href="ufg.html?series=${encodeURIComponent(UFG_ALL)}">
          <span class="user-name">All characters</span>
          <span class="user-stats">${normal} character${normal === 1 ? "" : "s"}
            &middot; ${web} on website</span>
          <span class="chev">&rsaquo;</span>
        </a>
      </div>`);
  }

  container.innerHTML = rows.join("");
}

function initUfgsPage() {
  const search = document.getElementById("ufgSearch");
  if (search) search.addEventListener("input", renderUfgSeriesList);
  const container = document.getElementById("ufgSeriesList");
  // Delegated so it survives the innerHTML re-render on search.
  if (container) container.addEventListener("change", e => {
    const cb = e.target.closest(".series-done");
    if (cb) MudaeStore.setSeriesDone(cb.getAttribute("data-bundle"), cb.checked);
  });
  renderUfgSeriesList();
}

// ---- up for grabs: one series' characters -------------------

// The virtual placeholder card shown last on every series page. It isn't a real
// character — it only hosts a bucket of alt images for characters already in the
// bot. Clicking it opens that series' alt-images page (keyed by series name).
function renderSeriesPlaceholderCard(series) {
  const count = MudaeStore.getSeriesExtras(series).length + MudaeStore.getSeriesChars(series).length;
  const back = encodeURIComponent(location.pathname.split("/").pop() + location.search);
  const href = "alt-images.html?series=" + encodeURIComponent(series) + "&back=" + back;
  return `
    <article class="char-card placeholder-card">
      <div class="placeholder-banner">${IMAGES_SVG}</div>
      <div class="char-body">
        <h3 class="char-name">Existing characters</h3>
        <p class="field placeholder-note">Already in the bot — not catalogued here. Holds alt images only.</p>
        <div class="ufg-footer">
          <a class="icon-btn ufg-alt" href="${href}" title="Alt images">${IMAGES_SVG}${count ? `<span class="alt-count">${count}</span>` : ""}</a>
        </div>
      </div>
    </article>`;
}

function renderUfgCard(ch, index) {
  const sourceHtml = ch.source && ch.source.trim()
    ? `<p class="field"><span class="field-label">Source</span> ${linkifySource(ch.source)}</p>` : "";
  const noteHtml = ch.note && ch.note.trim()
    ? `<p class="field"><span class="field-label">Note</span> ${escapeHtml(ch.note)}</p>` : "";
  const editHref = "edit-ufg.html?series=" + encodeURIComponent(ch.series) + "&i=" + index;
  const altCount = Array.isArray(ch.altImages) ? ch.altImages.length : 0;
  const image = ch.wip
    ? '<div class="wip-banner">🚧 WIP</div>'
    : `<a class="char-image" href="${escapeHtml(ch.image)}" target="_blank" rel="noopener">
         <img src="${escapeHtml(ch.image)}" alt="${escapeHtml(ch.name)}" loading="lazy"
              onerror="this.parentNode.classList.add('img-broken')"></a>`;
  const fields = ch.wip ? "" : `
        <p class="field"><span class="field-label">Gender</span> ${escapeHtml(ch.gender)}</p>
        <p class="field"><span class="field-label">Type</span> ${escapeHtml(ch.type)}</p>`;

  return `
    <article class="char-card">
      ${image}
      <div class="char-body">
        <div class="ufg-badges">
          ${ch.websiteAdded ? '<span class="ufg-badge on-site">On website</span>' : ''}
          ${ch.isSpecies ? '<span class="ufg-badge species">Species / class</span>' : ''}
          ${ch.isWeird ? '<span class="ufg-badge weird">Weird</span>' : ''}
          ${ch.awaitingConfirmation ? '<span class="ufg-badge awaiting">Awaiting confirmation</span>' : ''}
          ${ch.imageless ? '<span class="ufg-badge imageless">Imageless</span>' : ''}
        </div>
        <h3 class="char-name">${escapeHtml(ch.name)}</h3>
        ${fields}
        <p class="field"><span class="field-label">Series</span> ${escapeHtml(ch.series)}</p>
        ${sourceHtml}
        ${noteHtml}
        <div class="ufg-flags">
          <label class="checkbox"><input type="checkbox" class="flag-website" data-i="${index}"
            ${ch.websiteAdded ? "checked" : ""}> On website</label>
          <label class="checkbox"><input type="checkbox" class="flag-species" data-i="${index}"
            ${ch.isSpecies ? "checked" : ""}> Species / class</label>
          <label class="checkbox"><input type="checkbox" class="flag-weird" data-i="${index}"
            ${ch.isWeird ? "checked" : ""}> Weird</label>
          <label class="checkbox"><input type="checkbox" class="flag-awaiting" data-i="${index}"
            ${ch.awaitingConfirmation ? "checked" : ""}> Awaiting confirmation</label>
          <label class="checkbox"><input type="checkbox" class="flag-imageless" data-i="${index}"
            ${ch.imageless ? "checked" : ""}> Imageless</label>
        </div>
        ${ch.wip ? "" : `<button type="button" class="btn btn-secondary btn-small copy-form" data-form="${escapeHtml(charToForm(ch))}">Copy form</button>`}
        <button type="button" class="btn btn-secondary btn-small ufg-move" data-i="${index}">Switch to subseries</button>
        <div class="ufg-footer">
          <a class="icon-btn ufg-alt" href="alt-images.html?i=${index}" title="Alt images">${IMAGES_SVG}${altCount ? `<span class="alt-count">${altCount}</span>` : ""}</a>
          <div class="ufg-actions">
            <a class="icon-btn" href="${editHref}" title="Edit">${EDIT_SVG}</a>
            <button class="icon-btn ufg-del" data-i="${index}" title="Delete">${TRASH_SVG}</button>
          </div>
        </div>
      </div>
    </article>`;
}

const UFG_WEB_KEY = "mudaeUfgWebHidden";
const UFG_SPECIES_KEY = "mudaeUfgSpeciesHidden";
const UFG_CONF_KEY = "mudaeUfgConfHidden";
const UFG_IMG_KEY = "mudaeUfgImgHidden";
const UFG_ALL = "__ALL__";   // sentinel: "all characters" view

function setUfgFiltersVisible(show) {
  ["ufgWebFilter", "ufgSpeciesFilter", "ufgConfFilter", "ufgImgFilter"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? "" : "none";
  });
}

function renderUfgSeriesPage() {
  const container = document.getElementById("ufgView");
  const headerEl = document.getElementById("ufgHeader");
  const backEl = document.getElementById("ufgBack");
  const params = new URLSearchParams(location.search);
  const bundle = params.get("series");   // the bundle name (or UFG_ALL)
  const sub = params.get("sub");          // optional: a real series within the bundle

  const setBack = (href, label) => {
    if (backEl) { backEl.href = href; backEl.innerHTML = "&lsaquo; " + escapeHtml(label); }
  };

  if (!bundle) {
    if (headerEl) headerEl.innerHTML = "";
    setUfgFiltersVisible(false);
    container.innerHTML = '<p class="empty">No series given. <a href="ufgs.html">Back to series</a>.</p>';
    return;
  }

  const isAll = bundle === UFG_ALL;
  const allUfgs = MudaeStore.getAllUfgs().map((c, i) => ({ c, i }));

  // When the view is a single real series, its name keys the trailing
  // "Existing characters" placeholder card (null = no placeholder here).
  let pool, heading, addHref = "add-ufg.html", placeholderSeries = null;

  if (isAll) {
    pool = allUfgs;
    heading = "All characters";
    setBack("ufgs.html", "Series");
  } else {
    const inBundle = allUfgs.filter(x => x.c.bundle === bundle);
    const distinct = Array.from(new Set(inBundle.map(x => (x.c.series || "").trim())));
    const multi = distinct.length > 1;
    addHref = "add-ufg.html?bundle=" + encodeURIComponent(bundle);

    if (!inBundle.length) {
      if (headerEl) headerEl.innerHTML =
        `<header class="user-header"><h1>${escapeHtml(bundle)}</h1></header>`;
      setUfgFiltersVisible(false);
      setBack("ufgs.html", "Series");
      container.innerHTML = '<p class="empty">No characters in this bundle yet.</p>';
      return;
    }

    // A bundle spanning several series becomes a drill-in list of its series.
    if (multi && !sub) {
      renderUfgBundleList(bundle, inBundle, distinct, addHref);
      setBack("ufgs.html", "Series");
      return;
    }

    if (!sub || sub === UFG_ALL) {
      pool = inBundle;
      heading = multi ? (bundle + " — all characters") : bundle;
      if (!multi) placeholderSeries = distinct[0] || null;   // flat single-series view
    } else {
      pool = inBundle.filter(x => (x.c.series || "").trim() === sub);
      heading = sub;
      placeholderSeries = sub;                                // drilled single-series view
    }
    setBack(multi ? "ufg.html?series=" + encodeURIComponent(bundle) : "ufgs.html",
            multi ? bundle : "Series");
  }

  // ---- character-list mode ----
  document.title = heading + " — Up for grabs";
  setUfgFiltersVisible(true);
  const onSite = pool.filter(x => x.c.websiteAdded).length;

  if (headerEl) headerEl.innerHTML = `
    <header class="user-header">
      <h1>${escapeHtml(heading)}</h1>
      <div class="header-actions">
        <a class="btn btn-small" href="${addHref}">+ Add characters</a>
        <button type="button" class="btn btn-small btn-secondary" id="copyAllForms">Copy all forms</button>
      </div>
      <p class="user-summary">${pool.length} character${pool.length === 1 ? "" : "s"}
        &middot; ${onSite} on website</p>
    </header>`;

  // Apply the website / kind / confirmation / image filters.
  const webHidden = getHidden(UFG_WEB_KEY);
  const spHidden = getHidden(UFG_SPECIES_KEY);
  const confHidden = getHidden(UFG_CONF_KEY);
  const imgHidden = getHidden(UFG_IMG_KEY);
  const items = pool.filter(x => {
    const c = x.c;
    if (webHidden.includes(c.websiteAdded ? "on" : "off")) return false;
    if (confHidden.includes(c.awaitingConfirmation ? "awaiting" : "not")) return false;
    if (imgHidden.includes(c.imageless ? "imageless" : "has")) return false;
    // A character can belong to several kinds; show it if any applicable kind
    // is not hidden.
    const kinds = [];
    if (c.isSpecies) kinds.push("species");
    if (c.isWeird) kinds.push("weird");
    if (!c.isSpecies && !c.isWeird) kinds.push("normal");
    return kinds.some(k => !spHidden.includes(k));
  });

  // "Copy all forms": every real (non-WIP) character currently shown/filtered,
  // joined by a blank line between each form.
  const copyAllBtn = document.getElementById("copyAllForms");
  if (copyAllBtn) {
    const formsText = items.map(x => x.c).filter(c => !c.wip).map(charToForm).join("\n\n");
    if (!formsText) copyAllBtn.disabled = true;
    else copyAllBtn.addEventListener("click", () => copyText(formsText, copyAllBtn));
  }

  const cards = items.map(x => renderUfgCard(x.c, x.i));
  // The virtual "Existing characters" card always sits last on a series page.
  if (placeholderSeries) cards.push(renderSeriesPlaceholderCard(placeholderSeries));

  if (!cards.length) {
    container.innerHTML = '<p class="empty">No characters match the current filters.</p>';
    return;
  }

  container.innerHTML = '<div class="char-grid">' + cards.join("") + '</div>';

  container.querySelectorAll(".flag-website").forEach(cb =>
    cb.addEventListener("change", () => {
      MudaeStore.setUfgFlag(parseInt(cb.getAttribute("data-i"), 10), "websiteAdded", cb.checked);
      renderUfgSeriesPage();
    }));
  container.querySelectorAll(".flag-species").forEach(cb =>
    cb.addEventListener("change", () => {
      MudaeStore.setUfgFlag(parseInt(cb.getAttribute("data-i"), 10), "isSpecies", cb.checked);
      renderUfgSeriesPage();
    }));
  container.querySelectorAll(".flag-weird").forEach(cb =>
    cb.addEventListener("change", () => {
      MudaeStore.setUfgFlag(parseInt(cb.getAttribute("data-i"), 10), "isWeird", cb.checked);
      renderUfgSeriesPage();
    }));
  container.querySelectorAll(".flag-awaiting").forEach(cb =>
    cb.addEventListener("change", () => {
      MudaeStore.setUfgFlag(parseInt(cb.getAttribute("data-i"), 10), "awaitingConfirmation", cb.checked);
      renderUfgSeriesPage();
    }));
  container.querySelectorAll(".flag-imageless").forEach(cb =>
    cb.addEventListener("change", () => {
      MudaeStore.setUfgFlag(parseInt(cb.getAttribute("data-i"), 10), "imageless", cb.checked);
      renderUfgSeriesPage();
    }));
  container.querySelectorAll(".ufg-del").forEach(btn =>
    btn.addEventListener("click", () => {
      const i = parseInt(btn.getAttribute("data-i"), 10);
      openConfirm("Delete this character from up-for-grabs? This can't be undone.",
        () => { MudaeStore.deleteUfg(i); renderUfgSeriesPage(); });
    }));
  container.querySelectorAll(".ufg-move").forEach(btn =>
    btn.addEventListener("click", () => {
      const i = parseInt(btn.getAttribute("data-i"), 10);
      const ch = MudaeStore.getUfg(i);
      if (!ch) return;
      // Every series already present in this character's bundle, minus its own.
      const distinct = Array.from(new Set(
        MudaeStore.getAllUfgs()
          .filter(c => c.bundle === ch.bundle)
          .map(c => (c.series || "").trim())))
        .filter(s => s && s !== ch.series)
        .sort((a, b) => a.localeCompare(b));
      const choices = distinct.map(s => ({ label: s, value: s }));
      choices.push({ label: "+ New series…", value: "__NEWSERIES__" });
      openChoice(`Move "${ch.name}" to which series?  (now in "${ch.series}")`, choices, val => {
        if (val === "__NEWSERIES__") {
          openPrompt("New series name", "", v => {
            MudaeStore.setUfgSeries(i, v);   // throws on empty, keeps modal open
            renderUfgSeriesPage();
          });
        } else {
          MudaeStore.setUfgSeries(i, val);
          renderUfgSeriesPage();
        }
      });
    }));
}

// A bundle holding more than one real series: show it as a drill-in list,
// "All characters" first, then one row per series.
function renderUfgBundleList(bundle, inBundle, distinct, addHref) {
  const container = document.getElementById("ufgView");
  const headerEl = document.getElementById("ufgHeader");
  setUfgFiltersVisible(false);
  document.title = bundle + " — Up for grabs";

  if (headerEl) headerEl.innerHTML = `
    <header class="user-header">
      <h1>${escapeHtml(bundle)}</h1>
      <div class="header-actions">
        <a class="btn btn-small" href="${addHref}">+ Add characters</a>
      </div>
      <p class="user-summary">${inBundle.length} character${inBundle.length === 1 ? "" : "s"}
        &middot; ${distinct.length} series</p>
    </header>`;

  // doneKey: when given, the row shows a "done" checkbox keyed by that series
  // name; otherwise a spacer keeps alignment (used for the "All characters" row).
  const row = (href, name, chars, doneKey) => {
    const normal = chars.filter(x => !x.c.isSpecies).length;
    const web = chars.filter(x => x.c.websiteAdded).length;
    const species = chars.filter(x => x.c.isSpecies).length;
    const extra = species ? ` &middot; ${species} species` : "";
    const check = doneKey
      ? `<input type="checkbox" class="series-done" data-bundle="${escapeHtml(doneKey)}" ${MudaeStore.isSeriesDone(doneKey) ? "checked" : ""}
           title="Mark when all characters here are added to the website" aria-label="All characters added to the website">`
      : `<span class="series-check-spacer"></span>`;
    return `
      <div class="series-row">
        ${check}
        <a class="user-row" href="${href}">
          <span class="user-name">${escapeHtml(name)}</span>
          <span class="user-stats">${normal} character${normal === 1 ? "" : "s"}
            &middot; ${web} on website${extra}</span>
          <span class="chev">&rsaquo;</span>
        </a>
      </div>`;
  };

  const base = "ufg.html?series=" + encodeURIComponent(bundle) + "&sub=";
  const rows = [row(base + encodeURIComponent(UFG_ALL), "All characters", inBundle, null)];
  distinct.slice().sort((a, b) => a.localeCompare(b)).forEach(s => {
    const chars = inBundle.filter(x => (x.c.series || "").trim() === s);
    rows.push(row(base + encodeURIComponent(s), s || "(no series)", chars, s));
  });

  container.innerHTML = rows.join("");

  container.querySelectorAll(".series-done").forEach(cb =>
    cb.addEventListener("change", () =>
      MudaeStore.setSeriesDone(cb.getAttribute("data-bundle"), cb.checked)));
}

// ---- up for grabs: add / edit -------------------------------

// Splits a paste into character blocks (each starting with Name: or Wip:).
function parseManyCharacters(text) {
  const blocks = (text || "").split(/(?=^[ \t]*(?:Name|Wip)[ \t]*:)/im)
    .map(b => b.trim()).filter(Boolean);
  return blocks.map(parseCharBlock);
}

function initAddUfgForm() {
  const form = document.getElementById("addUfgForm");
  const err = document.getElementById("formError");

  // Arriving from a bundle page prefills the bundle box.
  const preBundle = new URLSearchParams(location.search).get("bundle");
  if (preBundle) document.getElementById("ufgSeriesOverride").value = preBundle;

  form.addEventListener("submit", e => {
    e.preventDefault();
    err.textContent = "";
    try {
      const chars = parseManyCharacters(document.getElementById("ufgPaste").value);
      if (!chars.length) throw new Error("Paste at least one character form.");
      // Optional bundle: files every form under this group while each keeps its
      // own "Series:" line (the real series is never overwritten).
      const bundle = document.getElementById("ufgSeriesOverride").value.trim();
      if (bundle) chars.forEach(c => { c.bundle = bundle; });
      MudaeStore.addUfgCharacters(chars);
      const bundles = Array.from(new Set(chars.map(c => (c.bundle || c.series || "").trim())));
      location.href = bundles.length === 1
        ? "ufg.html?series=" + encodeURIComponent(bundles[0])
        : "ufgs.html";
    } catch (ex) { err.textContent = ex.message; }
  });
}

function initUfgSeriesPage() {
  buildFilterBar("ufgWebFilter", "Website:", UFG_WEB_KEY, [
    { id: "on", label: "On website", dotClass: "" },
    { id: "off", label: "Not on website", dotClass: "" }
  ], renderUfgSeriesPage);
  buildFilterBar("ufgSpeciesFilter", "Kind:", UFG_SPECIES_KEY, [
    { id: "species", label: "Species / class", dotClass: "" },
    { id: "weird", label: "Weird", dotClass: "" },
    { id: "normal", label: "Normal", dotClass: "" }
  ], renderUfgSeriesPage);
  buildFilterBar("ufgConfFilter", "Confirmation:", UFG_CONF_KEY, [
    { id: "awaiting", label: "Awaiting confirmation", dotClass: "" },
    { id: "not", label: "Not awaiting", dotClass: "" }
  ], renderUfgSeriesPage);
  buildFilterBar("ufgImgFilter", "Image:", UFG_IMG_KEY, [
    { id: "imageless", label: "Imageless", dotClass: "" },
    { id: "has", label: "Has image", dotClass: "" }
  ], renderUfgSeriesPage);
  renderUfgSeriesPage();
}

function initEditUfgForm() {
  const form = document.getElementById("editUfgForm");
  const err = document.getElementById("formError");
  const params = new URLSearchParams(location.search);
  const index = parseInt(params.get("i"), 10);
  const ch = MudaeStore.getUfg(index);

  if (!ch) {
    form.innerHTML = '<p class="empty">Character not found. <a href="ufgs.html">Back to series</a>.</p>';
    return;
  }

  const back = "ufg.html?series=" + encodeURIComponent(ch.bundle);
  ["backToSeries", "backToSeries2"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = back;
  });
  document.getElementById("ufgPaste").value = charToForm(ch);
  document.getElementById("flagWebsite").checked = ch.websiteAdded;
  document.getElementById("flagSpecies").checked = ch.isSpecies;
  document.getElementById("flagWeird").checked = ch.isWeird;
  document.getElementById("flagAwaiting").checked = ch.awaitingConfirmation;
  document.getElementById("flagImageless").checked = ch.imageless;

  form.addEventListener("submit", e => {
    e.preventDefault();
    err.textContent = "";
    try {
      const parsed = parseOneCharacter(document.getElementById("ufgPaste").value, "Character");
      // Series comes from the edited form (falling back to the old one). The
      // bundle (placement) is kept when it was an explicit bundle; for a
      // standalone character it follows the series.
      const series = (parsed.series || "").trim() || ch.series;
      const bundle = (ch.bundle && ch.bundle !== ch.series) ? ch.bundle : series;
      const updated = Object.assign({}, parsed, {
        series: series,
        bundle: bundle,
        websiteAdded: document.getElementById("flagWebsite").checked,
        isSpecies: document.getElementById("flagSpecies").checked,
        isWeird: document.getElementById("flagWeird").checked,
        awaitingConfirmation: document.getElementById("flagAwaiting").checked,
        imageless: document.getElementById("flagImageless").checked,
        altImages: ch.altImages   // preserve existing alt images across a form edit
      });
      MudaeStore.updateUfg(index, updated);
      location.href = "ufg.html?series=" + encodeURIComponent(bundle);
    } catch (ex) { err.textContent = ex.message; }
  });
}

// ---- up for grabs: alternate images -------------------------

// Alt-images pages serve two targets: a real character (?i=<index>) and a
// series' "Existing characters" bucket (?series=<name>). This adapter hides the
// difference so the manage/add pages share one code path.
function altTargetFromParams() {
  const params = new URLSearchParams(location.search);
  const series = (params.get("series") || "").trim();
  if (series) {
    const backVal = params.get("back");
    const backQS = backVal ? "&back=" + encodeURIComponent(backVal) : "";
    const charParam = params.get("char");
    if (charParam != null && charParam !== "") {
      // A name-only character inside this series' "Existing characters" bucket.
      const ci = parseInt(charParam, 10);
      const c = MudaeStore.getSeriesChars(series)[ci];
      if (!c) return { ok: false };
      return {
        ok: true,
        title: "Alt images", subtitle: c.name,
        addTitle: "Adding images to: " + c.name,
        back: backVal || ("alt-images.html?series=" + encodeURIComponent(series)),
        addHref: "add-alt-images.html?series=" + encodeURIComponent(series) + "&char=" + ci + backQS,
        manageHref: "alt-images.html?series=" + encodeURIComponent(series) + "&char=" + ci + backQS,
        list: () => MudaeStore.getSeriesCharAlts(series, ci),
        add: items => MudaeStore.addSeriesCharAlts(series, ci, items),
        update: (i, img, src) => MudaeStore.updateSeriesCharAlt(series, ci, i, img, src),
        del: i => MudaeStore.deleteSeriesCharAlt(series, ci, i)
      };
    }
    // Loose images of a series (used by the Add page; the manage page routes to
    // the "Existing characters" mixed view instead of this adapter).
    return {
      ok: true,
      title: "Alt images", subtitle: "Existing characters · " + series,
      addTitle: "Adding loose images to: Existing characters (" + series + ")",
      back: backVal || "ufgs.html",
      addHref: "add-alt-images.html?series=" + encodeURIComponent(series) + backQS,
      manageHref: "alt-images.html?series=" + encodeURIComponent(series) + backQS,
      list: () => MudaeStore.getSeriesExtras(series),
      add: items => MudaeStore.addSeriesExtras(series, items),
      update: (i, img, src) => MudaeStore.updateSeriesExtra(series, i, img, src),
      del: i => MudaeStore.deleteSeriesExtra(series, i)
    };
  }
  const index = parseInt(params.get("i"), 10);
  const ch = MudaeStore.getUfg(index);
  if (!ch) return { ok: false };
  return {
    ok: true,
    title: "Alt images", subtitle: ch.name,
    addTitle: "Adding images to: " + ch.name,
    back: "ufg.html?series=" + encodeURIComponent(ch.bundle),
    addHref: "add-alt-images.html?i=" + index,
    manageHref: "alt-images.html?i=" + index,
    list: () => { const c = MudaeStore.getUfg(index); return (c && Array.isArray(c.altImages)) ? c.altImages : []; },
    add: items => MudaeStore.addUfgAltImages(index, items),
    update: (i, img, src) => MudaeStore.updateUfgAltImage(index, i, img, src),
    del: i => MudaeStore.deleteUfgAltImage(index, i)
  };
}

// The manage page: lists each image with edit/delete, plus a button to add more.
// One image card (used by the flat alt list and the loose section below).
function altImageCardHtml(a, i, editCls, delCls) {
  return `
    <article class="char-card alt-card">
      <a class="char-image" href="${escapeHtml(a.image)}" target="_blank" rel="noopener">
        <img src="${escapeHtml(a.image)}" alt="image ${i + 1}" loading="lazy"
             onerror="this.parentNode.classList.add('img-broken')"></a>
      <div class="char-body">
        <p class="field alt-url"><a href="${escapeHtml(a.image)}" target="_blank" rel="noopener">${escapeHtml(a.image)}</a><button type="button" class="icon-btn icon-btn-xs copy-text" data-copy="${escapeHtml(a.image)}" title="Copy image link">${COPY_SVG}</button></p>
        ${a.source && a.source.trim()
          ? `<p class="field"><span class="field-label">Source</span> ${linkifySource(a.source)}<button type="button" class="icon-btn icon-btn-xs copy-text" data-copy="${escapeHtml(a.source.trim())}" title="Copy image source">${COPY_SVG}</button></p>` : ""}
        <div class="ufg-actions">
          <button type="button" class="icon-btn ${editCls}" data-i="${i}" title="Edit image & source">${EDIT_SVG}</button>
          <button type="button" class="icon-btn ${delCls}" data-i="${i}" title="Delete">${TRASH_SVG}</button>
        </div>
      </div>
    </article>`;
}

// The "Existing characters" page for a series: name-only character cards on top
// (each owning their own alt images), then loose images (no character) below.
function renderExistingCharactersPage(series) {
  const container = document.getElementById("altList");
  const headerEl = document.getElementById("altHeader");
  const params = new URLSearchParams(location.search);
  const backVal = params.get("back");
  const backQS = backVal ? "&back=" + encodeURIComponent(backVal) : "";
  const selfBack = encodeURIComponent(location.pathname.split("/").pop() + location.search);

  const backEl = document.getElementById("altBack");
  if (backEl) backEl.href = backVal || "ufgs.html";
  const addBtn = document.getElementById("altAddBtn");
  if (addBtn) { addBtn.textContent = "+ Add loose images"; addBtn.href = "add-alt-images.html?series=" + encodeURIComponent(series) + backQS; }

  document.title = "Existing characters — " + series;
  const chars = MudaeStore.getSeriesChars(series);
  const loose = MudaeStore.getSeriesExtras(series);

  if (headerEl) headerEl.innerHTML = `
    <header class="user-header">
      <h1>Existing characters</h1>
      <div class="header-actions">
        <button type="button" class="btn btn-small" id="ecAddChar">+ Add character</button>
      </div>
      <p class="user-summary">${escapeHtml(series)} &middot; ${chars.length} character${chars.length === 1 ? "" : "s"}
        &middot; ${loose.length} loose image${loose.length === 1 ? "" : "s"}</p>
    </header>`;

  let html = "";
  if (chars.length) {
    html += '<div class="char-grid">' + chars.map((c, ci) => {
      const first = (c.altImages && c.altImages[0]) ? c.altImages[0].image : "";
      const n = c.altImages ? c.altImages.length : 0;
      const img = first
        ? `<a class="char-image" href="${escapeHtml(first)}" target="_blank" rel="noopener"><img src="${escapeHtml(first)}" alt="${escapeHtml(c.name)}" loading="lazy" onerror="this.parentNode.classList.add('img-broken')"></a>`
        : `<div class="placeholder-banner">${IMAGES_SVG}</div>`;
      const href = "alt-images.html?series=" + encodeURIComponent(series) + "&char=" + ci + "&back=" + selfBack;
      return `
        <article class="char-card">
          ${img}
          <div class="char-body">
            <h3 class="char-name">${escapeHtml(c.name)}</h3>
            <div class="ufg-footer">
              <a class="icon-btn ufg-alt" href="${href}" title="Alt images">${IMAGES_SVG}${n ? `<span class="alt-count">${n}</span>` : ""}</a>
              <div class="ufg-actions">
                <button type="button" class="icon-btn ec-rename" data-i="${ci}" title="Edit name">${EDIT_SVG}</button>
                <button type="button" class="icon-btn ec-del" data-i="${ci}" title="Delete">${TRASH_SVG}</button>
              </div>
            </div>
          </div>
        </article>`;
    }).join("") + '</div>';
  }
  if (loose.length) {
    if (chars.length) html += '<h2 class="ec-subhead">Images (no character)</h2>';
    html += '<div class="char-grid">' + loose.map((a, i) => altImageCardHtml(a, i, "ec-img-edit", "ec-img-del")).join("") + '</div>';
  }
  if (!chars.length && !loose.length) {
    html = '<p class="empty">No characters or images yet. Use "+ Add character" above or "+ Add loose images" below.</p>';
  }
  container.innerHTML = html;

  const addChar = document.getElementById("ecAddChar");
  if (addChar) addChar.addEventListener("click", () =>
    openPrompt("New character name", "", name => {
      MudaeStore.addSeriesChar(series, name);   // throws on empty
      renderExistingCharactersPage(series);
    }));
  container.querySelectorAll(".ec-rename").forEach(btn =>
    btn.addEventListener("click", () => {
      const ci = parseInt(btn.getAttribute("data-i"), 10);
      openPrompt("Edit name", chars[ci].name, name => {
        MudaeStore.renameSeriesChar(series, ci, name);
        renderExistingCharactersPage(series);
      });
    }));
  container.querySelectorAll(".ec-del").forEach(btn =>
    btn.addEventListener("click", () => {
      const ci = parseInt(btn.getAttribute("data-i"), 10);
      openConfirm(`Delete "${chars[ci].name}" and its alt images? This can't be undone.`,
        () => { MudaeStore.deleteSeriesChar(series, ci); renderExistingCharactersPage(series); });
    }));
  container.querySelectorAll(".ec-img-edit").forEach(btn =>
    btn.addEventListener("click", () => {
      const i = parseInt(btn.getAttribute("data-i"), 10);
      const a = loose[i];
      openForm("Edit image", [
        { label: "Image link", value: a.image, placeholder: "https://..." },
        { label: "Source", value: a.source, placeholder: "(optional)" }
      ], vals => { MudaeStore.updateSeriesExtra(series, i, vals[0], vals[1]); renderExistingCharactersPage(series); });
    }));
  container.querySelectorAll(".ec-img-del").forEach(btn =>
    btn.addEventListener("click", () => {
      const i = parseInt(btn.getAttribute("data-i"), 10);
      openConfirm("Remove this image? This can't be undone.",
        () => { MudaeStore.deleteSeriesExtra(series, i); renderExistingCharactersPage(series); }, "Remove");
    }));
}

function renderAltImagesPage() {
  const container = document.getElementById("altList");
  const headerEl = document.getElementById("altHeader");
  const p = new URLSearchParams(location.search);
  const sp = (p.get("series") || "").trim();
  const cp = p.get("char");
  if (sp && (cp == null || cp === "")) { renderExistingCharactersPage(sp); return; }
  const t = altTargetFromParams();

  if (!t.ok) {
    if (headerEl) headerEl.innerHTML = "";
    container.innerHTML = '<p class="empty">Not found. <a href="ufgs.html">Back to series</a>.</p>';
    return;
  }

  const backEl = document.getElementById("altBack");
  if (backEl) backEl.href = t.back;
  const addBtn = document.getElementById("altAddBtn");
  if (addBtn) addBtn.href = t.addHref;

  document.title = t.title + " — " + t.subtitle;
  const alts = t.list();

  if (headerEl) headerEl.innerHTML = `
    <header class="user-header">
      <h1>${escapeHtml(t.title)}</h1>
      <p class="user-summary">${escapeHtml(t.subtitle)} &middot; ${alts.length} image${alts.length === 1 ? "" : "s"}</p>
    </header>`;

  if (!alts.length) {
    container.innerHTML = '<p class="empty">No images yet. Use "+ Add new alt images" below.</p>';
    return;
  }

  container.innerHTML = '<div class="char-grid">' +
    alts.map((a, i) => altImageCardHtml(a, i, "alt-edit", "alt-del")).join("") + '</div>';

  container.querySelectorAll(".alt-edit").forEach(btn =>
    btn.addEventListener("click", () => {
      const i = parseInt(btn.getAttribute("data-i"), 10);
      const a = alts[i];
      openForm("Edit image", [
        { label: "Image link", value: a.image, placeholder: "https://..." },
        { label: "Source", value: a.source, placeholder: "(optional)" }
      ], vals => { t.update(i, vals[0], vals[1]); renderAltImagesPage(); });
    }));
  container.querySelectorAll(".alt-del").forEach(btn =>
    btn.addEventListener("click", () => {
      const i = parseInt(btn.getAttribute("data-i"), 10);
      openConfirm("Remove this image? This can't be undone.",
        () => { t.del(i); renderAltImagesPage(); }, "Remove");
    }));
}

// The add page: title "Adding images to: <target>" + one textarea (one link per line).
function initAddAltImagesForm() {
  const form = document.getElementById("addAltImagesForm");
  const err = document.getElementById("formError");
  const t = altTargetFromParams();

  if (!t.ok) {
    form.innerHTML = '<p class="empty">Not found. <a href="ufgs.html">Back to series</a>.</p>';
    return;
  }

  const titleEl = document.getElementById("addAltTitle");
  if (titleEl) titleEl.textContent = t.addTitle;
  document.title = "Add images — " + t.subtitle;

  ["altBack", "altBack2"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = t.manageHref;
  });

  form.addEventListener("submit", e => {
    e.preventDefault();
    err.textContent = "";
    try {
      // A bare URL line is an image; a following line (optionally "Source:")
      // sets that image's source — same pattern as a character form.
      const items = [];
      document.getElementById("altPaste").value.split(/\r?\n/).forEach(raw => {
        const s = raw.trim();
        if (!s) return;
        if (/^https?:\/\//i.test(s)) { items.push({ image: s, source: "" }); return; }
        if (!items.length) return;   // stray text before any image — ignore
        const m = s.match(/^(?:image\s+source|source|image)\s*:\s*(.*)$/i);
        items[items.length - 1].source = (m ? m[1] : s).trim();
      });
      t.add(items);   // throws if nothing valid
      location.href = t.manageHref;
    } catch (ex) { err.textContent = ex.message; }
  });
}

// ---- single user page ---------------------------------------

function renderCharacterCard(ch, submitter) {
  if (ch.wip) {
    return `
      <article class="char-card wip-card">
        <div class="wip-banner">🚧 WIP</div>
        <div class="char-body">
          <h3 class="char-name">${escapeHtml(ch.name)}</h3>
          <p class="field wip-note">Form not made yet.</p>
          ${submitter ? `<p class="field"><span class="field-label">By</span> <a href="user.html?u=${encodeURIComponent(submitter)}">${escapeHtml(submitter)}</a>${ch._date ? ` &middot; ${escapeHtml(ch._date)}` : ""}</p>` : ""}
        </div>
      </article>`;
  }

  const noteHtml = ch.note && ch.note.trim()
    ? `<p class="field"><span class="field-label">Note</span> ${escapeHtml(ch.note)}</p>` : "";
  const sourceHtml = ch.source && ch.source.trim()
    ? `<p class="field"><span class="field-label">Source</span> ${linkifySource(ch.source)}</p>` : "";
  return `
    <article class="char-card">
      <a class="char-image" href="${escapeHtml(ch.image)}" target="_blank" rel="noopener">
        <img src="${escapeHtml(ch.image)}" alt="${escapeHtml(ch.name)}" loading="lazy"
             onerror="this.parentNode.classList.add('img-broken')">
      </a>
      <div class="char-body">
        <h3 class="char-name">${escapeHtml(ch.name)}</h3>
        <p class="field"><span class="field-label">Gender</span> ${escapeHtml(ch.gender)}</p>
        <p class="field"><span class="field-label">Type</span> ${escapeHtml(ch.type)}</p>
        <p class="field"><span class="field-label">Series</span> ${escapeHtml(ch.series)}</p>
        ${sourceHtml}
        ${noteHtml}
        ${submitter ? `<p class="field"><span class="field-label">By</span> <a href="user.html?u=${encodeURIComponent(submitter)}">${escapeHtml(submitter)}</a>${ch._date ? ` &middot; ${escapeHtml(ch._date)}` : ""}</p>` : ""}
        <button type="button" class="btn btn-secondary btn-small copy-form" data-form="${escapeHtml(charToForm(ch))}">Copy form</button>
      </div>
    </article>`;
}

function renderUserPage() {
  const container = document.getElementById("userView");
  const username = new URLSearchParams(location.search).get("u");
  const user = MudaeStore.findUser(username);

  if (!user) {
    container.innerHTML = `<p class="empty">User "${escapeHtml(username || "")}" not found.
      <a href="users.html">Back to users</a>.</p>`;
    document.title = "User not found";
    return;
  }

  document.title = user.username + " — Mudae Submissions";
  const total = user.submissions.length;
  const chars = countCharacters(user);
  const addHref = "add-submission.html?u=" + encodeURIComponent(user.username);

  const statusOptions = MudaeStore.STATUSES.map(s =>
    `<option value="${s.id}"${s.id === user.status ? " selected" : ""}>${escapeHtml(s.label)}</option>`
  ).join("");

  const header = `
    <header class="user-header">
      <h1>${escapeHtml(user.username)}</h1>
      <button class="icon-btn" id="renameUser" title="Edit username" aria-label="Edit username">${EDIT_SVG}</button>
      <span class="badge badge-${escapeHtml(user.type)}">${escapeHtml(user.type)}</span>
      <div class="status-edit" title="Submission status">
        <span class="status-dot dot-${escapeHtml(user.status)}"></span>
        <select id="statusSelect">${statusOptions}</select>
      </div>
      <div class="header-actions">
        <a class="btn btn-small" href="${addHref}">+ Add submission</a>
        <button class="btn btn-small btn-secondary" id="addEmpty">+ Add empty</button>
        <button class="btn btn-small btn-danger" id="deleteUser">Delete user</button>
      </div>
      <p class="user-summary">${chars} character${chars === 1 ? "" : "s"}
        across ${total} submission${total === 1 ? "" : "s"}</p>
    </header>`;

  let body;
  if (!total) {
    body = '<p class="empty">No submissions yet. Use "+ Add submission" above.</p>';
  } else {
    // Newest group first (index 0). Chronological numbering (oldest = 1) stays
    // stable as newer submissions are added on top.
    body = user.submissions.map((sub, i) => {
      const number = total - i;
      const latest = i === 0 ? '<span class="latest">latest</span>' : "";
      const editHref = "edit-submission.html?u=" + encodeURIComponent(user.username) + "&i=" + i;
      const chars = sub.characters || [];
      const content = chars.length
        ? `<div class="char-grid">${chars.map(ch => renderCharacterCard(ch)).join("")}</div>`
        : '<p class="empty-sub">Empty submission — no characters yet.</p>';
      return `
        <section class="submission">
          <div class="submission-head">
            <span>Submission ${number} <span class="sub-date">${escapeHtml(sub.date || "")}</span> ${latest}</span>
            <span class="sub-actions">
              <a class="icon-btn" href="${editHref}"
                 title="Edit submission" aria-label="Edit submission">${EDIT_SVG}</a>
              <button class="icon-btn del-sub" data-index="${i}"
                      title="Delete submission" aria-label="Delete submission">${TRASH_SVG}</button>
            </span>
          </div>
          ${content}
        </section>`;
    }).join("");
  }

  container.innerHTML = header + body;

  // rename user
  document.getElementById("renameUser").addEventListener("click", () => {
    openPrompt("New username:", user.username, value => {
      const name = MudaeStore.renameUser(user.username, value);
      location.href = "user.html?u=" + encodeURIComponent(name);
    });
  });

  // change status
  document.getElementById("statusSelect").addEventListener("change", e => {
    MudaeStore.setStatus(user.username, e.target.value);
    renderUserPage();
  });

  // add an empty submission (no characters yet)
  document.getElementById("addEmpty").addEventListener("click", () => {
    MudaeStore.addSubmission(user.username, []);
    renderUserPage();
  });

  // delete user
  const delUserBtn = document.getElementById("deleteUser");
  delUserBtn.addEventListener("click", () => {
    openConfirm(`Delete user "${user.username}" and all their submissions? This can't be undone.`,
      () => { MudaeStore.deleteUser(user.username); location.href = "users.html"; });
  });

  // delete each submission
  container.querySelectorAll(".del-sub").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.getAttribute("data-index"), 10);
      openConfirm("Delete this submission (both characters)? This can't be undone.",
        () => { MudaeStore.deleteSubmission(user.username, idx); renderUserPage(); });
    });
  });
}

// ---- add user form ------------------------------------------

function initAddUserForm() {
  const form = document.getElementById("addUserForm");
  const err = document.getElementById("formError");
  form.addEventListener("submit", e => {
    e.preventDefault();
    err.textContent = "";
    try {
      const name = MudaeStore.addUser(
        document.getElementById("username").value,
        document.getElementById("type").value,
        document.getElementById("status").value);
      location.href = "user.html?u=" + encodeURIComponent(name);
    } catch (ex) { err.textContent = ex.message; }
  });
}

// ---- add submission (paste one block, parse 2 characters) ---

function parseCharBlock(block) {
  // "Wip: <name>" bypasses the normal form — a temporary placeholder character.
  const wip = block.match(/^\s*wip\s*:\s*([\s\S]*)$/i);
  if (wip) {
    const name = wip[1].trim();
    if (!name) throw new Error('Add a name after "Wip:".');
    return { wip: true, name: name };
  }

  const ch = { name: "", gender: "", type: "", series: "", image: "", source: "", note: "" };
  block.split(/\r?\n/).forEach(raw => {
    const line = raw.trim();
    if (!line) return;
    if (/^https?:\/\//i.test(line)) { if (!ch.image) ch.image = MudaeStore.normalizeImageUrl(line); return; }
    const m = line.match(/^([A-Za-z][A-Za-z ]*?)\s*:\s*(.*)$/);
    if (!m) return;
    const label = m[1].trim().toLowerCase();
    const val = m[2].trim();
    if (label === "name") ch.name = val;
    else if (label === "gender") ch.gender = val;
    else if (label === "type") ch.type = val;
    else if (label === "series") ch.series = val;
    else if (label === "image source" || label === "source" || label === "image") ch.source = val;
    else if (label === "note") ch.note = val;
  });
  if (!ch.name) throw new Error("A character block is missing its Name.");
  if (!ch.image) throw new Error(`Character "${ch.name}" is missing an image link (a line starting with http).`);
  return ch;
}

function parseOneCharacter(text, which) {
  const t = (text || "").trim();
  if (!t) throw new Error(`${which}: please paste the character form.`);
  const names = t.match(/^[ \t]*Name[ \t]*:/gim);
  if (names && names.length > 1)
    throw new Error(`${which}: paste only ONE character form here.`);
  try {
    return parseCharBlock(t);
  } catch (ex) {
    throw new Error(`${which}: ${ex.message}`);
  }
}

// Reads both boxes. Blank boxes are skipped, so a submission may end up with
// 0, 1 or 2 characters (0 = an empty/placeholder submission).
function parseCharacters(text1, text2) {
  const chars = [];
  if ((text1 || "").trim()) chars.push(parseOneCharacter(text1, "Character 1"));
  if ((text2 || "").trim()) chars.push(parseOneCharacter(text2, "Character 2"));
  return chars;
}

// Reads the "both forms at once" box: splits on each "Name:" line.
// Returns null when the box is empty, otherwise 1-2 characters.
function parseCombined(text) {
  const t = (text || "").trim();
  if (!t) return null;
  const blocks = t.split(/(?=^[ \t]*Name[ \t]*:)/im).map(b => b.trim()).filter(Boolean);
  if (!blocks.length)
    throw new Error('Combined box: no character form found (each must start with "Name:").');
  if (blocks.length > 2)
    throw new Error(`Combined box: found ${blocks.length} character forms, expected at most 2.`);
  return blocks.map((b, i) => {
    try { return parseCharBlock(b); }
    catch (ex) { throw new Error(`Combined box, character ${i + 1}: ${ex.message}`); }
  });
}

// Turns a stored character back into the pasteable form text (for editing).
function charToForm(ch) {
  if (ch.wip) return "Wip: " + (ch.name || "");
  const lines = [
    "Name: " + (ch.name || ""),
    "Gender: " + (ch.gender || ""),
    "Type: " + (ch.type || ""),
    "Series: " + (ch.series || "")
  ];
  if (ch.image) lines.push(ch.image);
  if (ch.source) lines.push("Source: " + ch.source);
  if (ch.note) lines.push("Note: " + ch.note);
  return lines.join("\n");
}

function initAddSubmissionForm() {
  const form = document.getElementById("addSubmissionForm");
  const err = document.getElementById("formError");
  const label = document.getElementById("forUser");
  const username = new URLSearchParams(location.search).get("u");
  const user = MudaeStore.findUser(username);

  if (!user) {
    form.innerHTML = `<p class="empty">User "${escapeHtml(username || "")}" not found.
      <a href="users.html">Back to users</a>.</p>`;
    return;
  }

  label.textContent = user.username;
  const back = "user.html?u=" + encodeURIComponent(user.username);
  ["backToUser", "backToUser2"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = back;
  });

  form.addEventListener("submit", e => {
    e.preventDefault();
    err.textContent = "";
    try {
      // The combined box wins when it has anything in it.
      const both = document.getElementById("bothPaste");
      const chars = parseCombined(both ? both.value : "") || parseCharacters(
        document.getElementById("c1paste").value,
        document.getElementById("c2paste").value);
      const name = MudaeStore.addSubmission(user.username, chars);
      location.href = "user.html?u=" + encodeURIComponent(name);
    } catch (ex) { err.textContent = ex.message; }
  });
}

// ---- edit submission ----------------------------------------

function initEditSubmissionForm() {
  const form = document.getElementById("editSubmissionForm");
  const err = document.getElementById("formError");
  const label = document.getElementById("forUser");
  const params = new URLSearchParams(location.search);
  const username = params.get("u");
  const index = parseInt(params.get("i"), 10);

  const user = MudaeStore.findUser(username);
  const sub = user ? MudaeStore.getSubmission(user.username, index) : null;

  if (!user || !sub) {
    form.innerHTML = `<p class="empty">Submission not found.
      <a href="users.html">Back to users</a>.</p>`;
    return;
  }

  label.textContent = user.username;
  const back = "user.html?u=" + encodeURIComponent(user.username);
  ["backToUser", "backToUser2"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = back;
  });

  // Event-date dropdown, defaulting to this submission's current event.
  const chars0 = sub.characters || [];
  const dateSel = document.getElementById("subDate");
  function fillEvents(selected) {
    dateSel.innerHTML = MudaeStore.getEvents()
      .map(ev => `<option value="${escapeHtml(ev)}"${ev === selected ? " selected" : ""}>${escapeHtml(ev)}</option>`)
      .join("");
  }
  fillEvents(sub.date);
  document.getElementById("newEvent").addEventListener("click", () => {
    openPrompt("New event name (becomes the most recent):", "", value => {
      const added = MudaeStore.addEvent(value);
      fillEvents(added);
    });
  });

  // Prefill each box with the existing character's form text (blank if none).
  document.getElementById("c1paste").value = chars0[0] ? charToForm(chars0[0]) : "";
  document.getElementById("c2paste").value = chars0[1] ? charToForm(chars0[1]) : "";

  form.addEventListener("submit", e => {
    e.preventDefault();
    err.textContent = "";
    try {
      const chars = parseCharacters(
        document.getElementById("c1paste").value,
        document.getElementById("c2paste").value);
      MudaeStore.updateSubmission(user.username, index, chars, dateSel.value);
      location.href = back;
    } catch (ex) { err.textContent = ex.message; }
  });
}

// ---- data-file status bar (shown on every data page) --------

function renderDataBar() {
  if (typeof MudaeStore === "undefined" || document.getElementById("dataBar")) return;

  const bar = document.createElement("div");
  bar.id = "dataBar";
  bar.className = "data-bar";
  bar.innerHTML =
    '<span class="data-status" id="syncStatus">Cloud: off</span>' +
    '<span class="data-buttons">' +
    '<button class="mini-btn" id="cloudSync">Cloud sync</button>' +
    '<button class="mini-btn" id="syncNow">Sync now</button>' +
    (MudaeStore.fsSupported ? '<button class="mini-btn" id="connectFile">Connect data file</button>' : '') +
    '<button class="mini-btn" id="downloadData">Download data.js</button>' +
    '<button class="mini-btn" id="copyAllData">Copy data</button>' +
    '<button class="mini-btn" id="importData">Load data file</button>' +
    '<input type="file" id="importFile" accept=".js,.json,.txt,application/json,text/javascript" style="display:none">' +
    '<span class="data-ver" id="appVer">v' + APP_VERSION + '</span>' +
    '</span>';
  document.body.appendChild(bar);

  function setOn() {}  // (file auto-save status folded into the cloud indicator)

  // ---- cloud sync status + controls ----
  const syncEl = document.getElementById("syncStatus");
  const SYNC_LABEL = { off: "Cloud: off", synced: "Cloud: synced", saving: "Cloud: saving…",
    pending: "Cloud: saving…", syncing: "Cloud: checking…", conflict: "Cloud: conflict", error: "Cloud: offline" };
  MudaeSync.onStatus(s => {
    if (syncEl) { syncEl.textContent = SYNC_LABEL[s] || "Cloud: —"; syncEl.classList.toggle("on", s === "synced"); }
  });
  document.getElementById("cloudSync").addEventListener("click", () => {
    const c = MudaeSync.cfg();
    openForm("Connect cloud sync (private Gist)", [
      { label: "GitHub token (gist scope)", value: c.token, placeholder: "ghp_…" },
      { label: "Gist ID or URL", value: c.gist, placeholder: "https://gist.github.com/…" }
    ], vals => {
      MudaeSync.connect(vals[0], vals[1])
        .then(r => { if (r === "uploaded") alert("Connected — this device's data was uploaded to the Gist."); })
        .catch(ex => alert("Couldn't connect: " + ex.message));
    });
  });
  document.getElementById("syncNow").addEventListener("click", () => MudaeSync.syncNow());

  // Pull the latest on open (if configured).
  MudaeSync.pullOnOpen();

  const connect = document.getElementById("connectFile");
  if (connect) connect.addEventListener("click", async () => {
    try { await MudaeStore.connectFile(); setOn(true); }
    catch (ex) { if (ex && ex.name !== "AbortError") alert(ex.message); }
  });
  document.getElementById("downloadData").addEventListener("click", () => MudaeStore.download());
  const copyAll = document.getElementById("copyAllData");
  if (copyAll) copyAll.addEventListener("click", () => copyText(MudaeStore.exportText(), copyAll));

  const importInput = document.getElementById("importFile");
  document.getElementById("importData").addEventListener("click", () => importInput.click());
  importInput.addEventListener("change", () => {
    const file = importInput.files[0];
    importInput.value = ""; // allow re-picking the same file later
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let users;
      const text = String(reader.result);
      try { users = MudaeStore.parseUsersFile(text); }
      catch (ex) { alert("Load failed: " + ex.message); return; }
      openConfirm(
        `Replace ALL data on this device with ${users.length} user${users.length === 1 ? "" : "s"} ` +
        `from "${file.name}"? This overwrites what's currently here and can't be undone.`,
        () => {
          try { MudaeStore.importDataFile(text); }
          catch (ex) { alert("Load failed: " + ex.message); return; }
          location.reload();
        },
        "Replace");
    };
    reader.onerror = () => alert("Couldn't read that file.");
    reader.readAsText(file);
  });
}

// ---- boot ---------------------------------------------------

document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("userList")) initUsersPage();
  if (document.getElementById("charList")) initCharactersPage();
  if (document.getElementById("ufgSeriesList")) initUfgsPage();
  if (document.getElementById("ufgView")) initUfgSeriesPage();
  if (document.getElementById("addUfgForm")) initAddUfgForm();
  if (document.getElementById("editUfgForm")) initEditUfgForm();
  if (document.getElementById("altList")) renderAltImagesPage();
  if (document.getElementById("addAltImagesForm")) initAddAltImagesForm();
  if (document.getElementById("userView")) renderUserPage();
  if (document.getElementById("addUserForm")) initAddUserForm();
  if (document.getElementById("addSubmissionForm")) initAddSubmissionForm();
  if (document.getElementById("editSubmissionForm")) initEditSubmissionForm();
  renderDataBar();

  // Delegated "Copy form" handler — works on every page and survives re-renders.
  document.addEventListener("click", e => {
    const formBtn = e.target.closest(".copy-form");
    if (formBtn) { copyText(formBtn.getAttribute("data-form") || "", formBtn); return; }
    const textBtn = e.target.closest(".copy-text");
    if (textBtn) { copyText(textBtn.getAttribute("data-copy") || "", textBtn); return; }
  });
});

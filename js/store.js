/* ============================================================
   Data store (single source of truth = localStorage), with
   optional automatic sync to the real data.js file via the
   File System Access API (Chrome/Edge).

   - On first run the DB is seeded from data.js (USERS).
   - Every change is saved to localStorage AND, if a data file
     has been connected, written back to data.js automatically.
   - "Download data.js" works everywhere as a manual export.
   ============================================================ */

const MudaeStore = (function () {
  const KEY = "mudaeDB";
  const EVENTS_KEY = "mudaeEvents";
  const UFGS_KEY = "mudaeUFGs";
  const SERIES_EXTRAS_KEY = "mudaeSeriesExtras";
  const SERIES_DONE_KEY = "mudaeSeriesDone";
  const IDB_NAME = "mudaeFS";
  const IDB_STORE = "handles";
  const fsSupported = (typeof window !== "undefined") && ("showOpenFilePicker" in window);

  let fileHandle = null;
  let handleTried = false;

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  // ---- submission statuses -----------------------------------------------
  // Order here IS the default sort order on the users page.
  //   agreed  = committed to help but hasn't submitted anything yet
  //   stalled = no contact yet (hasn't joined / not responding)
  const STATUSES = [
    { id: "last-time-only", label: "Last time only",            agreed: false, stalled: false },
    { id: "in-dialogue",    label: "In dialogue",               agreed: false, stalled: false },
    { id: "agreed-server",  label: "Agreed to help — server",  agreed: true,  stalled: false },
    { id: "not-joined",     label: "Hasn't joined",            agreed: false, stalled: true  },
    { id: "not-responding", label: "Not responding",           agreed: false, stalled: true  },
    { id: "agreed-website", label: "Agreed to help — website", agreed: true,  stalled: false },
    { id: "placeholder",    label: "Sent placeholder",         agreed: false, stalled: false },
    { id: "characters-decided-no-forms", label: "Characters decided - no forms", agreed: false, stalled: false },
    { id: "characters-decided-unsent",   label: "Characters decided - unsent",   agreed: false, stalled: false },
    { id: "characters-decided-sent",     label: "Characters decided - sent",     agreed: false, stalled: false },
    { id: "added",          label: "Added both characters",    agreed: false, stalled: false }
  ];

  function statusRank(id) {
    const i = STATUSES.findIndex(s => s.id === id);
    return i < 0 ? STATUSES.length : i;
  }
  function statusLabel(id) {
    const s = STATUSES.find(x => x.id === id);
    return s ? s.label : "Unknown";
  }
  function isAgreedStatus(id) {
    const s = STATUSES.find(x => x.id === id);
    return s ? s.agreed : false;
  }
  function isStalledStatus(id) {
    const s = STATUSES.find(x => x.id === id);
    return s ? s.stalled : false;
  }
  // Users who already have submissions recorded count as "added"; the rest
  // are assumed to have only just agreed to help.
  function defaultStatus(user) {
    return (user.submissions && user.submissions.length) ? "added" : "agreed-server";
  }
  // Fills in any missing/invalid fields on older data, and migrates old
  // array-shaped submissions to the { date, characters } shape.
  // Imgur hands out *page* URLs (imgur.com/<id>) that serve HTML, so an <img>
  // tag can't load them. Rewrite those to the direct image (i.imgur.com/<id>.png).
  // Direct links, albums/galleries, and every other host are left untouched.
  function normalizeImageUrl(url) {
    const u = (url || "").trim();
    if (!u) return u;
    const m = u.match(/^https?:\/\/(?:www\.)?imgur\.com\/([A-Za-z0-9]{3,})(\.[A-Za-z0-9]+)?(?:[?#].*)?$/);
    if (!m) return u;                                   // not an imgur page URL
    const id = m[1];
    if (id === "gallery" || id === "user") return u;    // defensive: not an image id
    const ext = m[2] ? m[2].toLowerCase() : ".png";
    return "https://i.imgur.com/" + id + ext;
  }

  function normalize(db) {
    const fallbackDate = (function () {
      const e = loadEvents();
      return e.length ? e[e.length - 1] : "July 2026";
    })();
    db.forEach(u => {
      if (!Array.isArray(u.submissions)) u.submissions = [];
      // Migrate the old single "characters-decided" status to its "unsent" variant.
      if (u.status === "characters-decided") u.status = "characters-decided-unsent";
      if (!u.status || !STATUSES.some(s => s.id === u.status)) u.status = defaultStatus(u);
      u.submissions = u.submissions.map(sub => {
        let date, characters;
        if (Array.isArray(sub)) { date = fallbackDate; characters = sub; }
        else if (sub && typeof sub === "object") {
          date = sub.date || fallbackDate;
          characters = Array.isArray(sub.characters) ? sub.characters : [];
        } else { date = fallbackDate; characters = []; }
        characters.forEach(ch => { if (ch && ch.image) ch.image = normalizeImageUrl(ch.image); });
        return { date: date, characters: characters };
      });
    });
    return db;
  }

  // ---- localStorage DB ----------------------------------------------------
  function loadDB() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { /* fall through to seed */ }
    const seed = normalize((typeof USERS !== "undefined") ? clone(USERS) : []);
    localStorage.setItem(KEY, JSON.stringify(seed));
    return seed;
  }

  function persist(db) {
    localStorage.setItem(KEY, JSON.stringify(db));
    syncToFile(db); // best-effort, async
  }

  // ---- events (the submission round each submission belongs to) ----------
  // Stored newest-first; EVENTS[0] is the current event. Seeded from data.js.
  function loadEvents() {
    try {
      const raw = localStorage.getItem(EVENTS_KEY);
      if (raw) { const a = JSON.parse(raw); if (Array.isArray(a) && a.length) return a; }
    } catch (e) { /* seed below */ }
    const seed = (typeof EVENTS !== "undefined" && Array.isArray(EVENTS) && EVENTS.length)
      ? EVENTS.slice() : ["October 2026", "July 2026"];
    localStorage.setItem(EVENTS_KEY, JSON.stringify(seed));
    return seed;
  }
  function saveEvents(arr) {
    localStorage.setItem(EVENTS_KEY, JSON.stringify(arr));
    syncToFile(loadDB());
  }
  function getEvents() { return loadEvents(); }
  function mostRecentEvent() { const e = loadEvents(); return e.length ? e[0] : "July 2026"; }
  function addEvent(name) {
    name = (name || "").trim();
    if (!name) throw new Error("Event name is required.");
    const e = loadEvents();
    const existing = e.find(x => x.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    e.unshift(name); // a new event is the most recent one
    saveEvents(e);
    return name;
  }
  function importEvents(arr) {
    if (!Array.isArray(arr)) return;
    const clean = arr.filter(x => typeof x === "string" && x.trim());
    if (!clean.length) return;
    localStorage.setItem(EVENTS_KEY, JSON.stringify(clean));
    syncToFile(loadDB());
  }

  // ---- queries ------------------------------------------------------------
  function getAllUsers() { return loadDB(); }

  function findUser(username) {
    if (!username) return null;
    const w = username.toLowerCase();
    return loadDB().find(u => u.username.toLowerCase() === w) || null;
  }

  // ---- mutations ----------------------------------------------------------
  function addUser(username, type, status) {
    username = (username || "").trim();
    if (!username) throw new Error("Username is required.");
    if (!STATUSES.some(s => s.id === status)) status = "agreed-server";
    const db = loadDB();
    if (db.some(u => u.username.toLowerCase() === username.toLowerCase()))
      throw new Error("That username already exists.");
    db.push({ username: username, type: type, status: status, submissions: [] });
    persist(db);
    return username;
  }

  function renameUser(oldUsername, newUsername) {
    newUsername = (newUsername || "").trim();
    if (!newUsername) throw new Error("Username is required.");
    const db = loadDB();
    const u = db.find(x => x.username.toLowerCase() === oldUsername.toLowerCase());
    if (!u) throw new Error("User not found.");
    // Allow a case-only change of the same user, but block clashes with others.
    if (db.some(x => x !== u && x.username.toLowerCase() === newUsername.toLowerCase()))
      throw new Error("That username already exists.");
    u.username = newUsername;
    persist(db);
    return newUsername;
  }

  function setStatus(username, statusId) {
    if (!STATUSES.some(s => s.id === statusId)) throw new Error("Unknown status.");
    const db = loadDB();
    const u = db.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (!u) throw new Error("User not found.");
    u.status = statusId;
    persist(db);
  }

  // chars = array of 0, 1 or 2 characters. An empty array is a valid,
  // "placeholder" submission with no characters yet.
  function addSubmission(username, chars) {
    const db = loadDB();
    const u = db.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (!u) throw new Error("User not found: " + username);
    // New submissions always belong to the most recent event.
    u.submissions.unshift({ date: mostRecentEvent(), characters: chars || [] });
    persist(db);
    return u.username;
  }

  function getSubmission(username, index) {
    const u = findUser(username);
    if (!u || !Number.isInteger(index)) return null;
    if (index < 0 || index >= u.submissions.length) return null;
    return u.submissions[index];
  }

  function updateSubmission(username, index, chars, date) {
    const db = loadDB();
    const u = db.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (!u) throw new Error("User not found.");
    if (!Number.isInteger(index) || index < 0 || index >= u.submissions.length)
      throw new Error("Submission not found.");
    const existing = u.submissions[index] || {};
    u.submissions[index] = { date: date || existing.date || mostRecentEvent(), characters: chars || [] };
    persist(db);
    return u.username;
  }

  function deleteUser(username) {
    let db = loadDB();
    const before = db.length;
    db = db.filter(u => u.username.toLowerCase() !== username.toLowerCase());
    if (db.length === before) throw new Error("User not found: " + username);
    persist(db);
  }

  function deleteSubmission(username, index) {
    const db = loadDB();
    const u = db.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (!u) throw new Error("User not found.");
    if (index < 0 || index >= u.submissions.length) throw new Error("Submission not found.");
    u.submissions.splice(index, 1);
    persist(db);
  }

  // ---- data.js text generation -------------------------------------------
  function generateDataJs(db) {
    const header =
`/* ============================================================
   MUDAE SUBMISSIONS DATABASE   (auto-generated by the web app)
   You can also edit this by hand. See README.md for the format.
   ============================================================ */

const USERS = `;
    return header + JSON.stringify(db, null, 2) +
      ";\n\nconst EVENTS = " + JSON.stringify(loadEvents()) +
      ";\n\nconst UFGS = " + JSON.stringify(loadUfgs(), null, 2) +
      ";\n\nconst SERIES_EXTRAS = " + JSON.stringify(loadSeriesExtras(), null, 2) +
      ";\n\nconst SERIES_DONE = " + JSON.stringify(loadSeriesDone()) + ";\n";
  }

  // ---- IndexedDB (persist the file handle between reloads) ----------------
  function openIDB() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(IDB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbSet(key, val) {
    const db = await openIDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }
  async function idbGet(key) {
    const db = await openIDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const rq = tx.objectStore(IDB_STORE).get(key);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => rej(rq.error);
    });
  }

  // ---- File System Access sync -------------------------------------------
  async function loadHandle() {
    if (handleTried) return fileHandle;
    handleTried = true;
    if (!fsSupported) return null;
    try { fileHandle = await idbGet("dataFile"); } catch (e) { fileHandle = null; }
    return fileHandle;
  }

  async function ensurePermission(handle) {
    const opts = { mode: "readwrite" };
    if ((await handle.queryPermission(opts)) === "granted") return true;
    return (await handle.requestPermission(opts)) === "granted";
  }

  async function writeHandle(text) {
    if (!fileHandle) return false;
    if (!(await ensurePermission(fileHandle))) return false;
    const writable = await fileHandle.createWritable();
    await writable.write(text);
    await writable.close();
    return true;
  }

  async function syncToFile(db) {
    // Notify the cloud-sync layer (if present) that local data changed.
    try {
      if (typeof window !== "undefined" && window.MudaeSync && window.MudaeSync.onLocalSave)
        window.MudaeSync.onLocalSave();
    } catch (e) { /* ignore */ }
    try {
      await loadHandle();
      if (fileHandle) await writeHandle(generateDataJs(db));
    } catch (e) { /* best-effort; data is safe in localStorage regardless */ }
  }

  async function connectFile() {
    if (!fsSupported)
      throw new Error("Auto-save needs Chrome or Edge. Use \"Download data.js\" instead.");
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [{ description: "JavaScript",
                accept: { "text/javascript": [".js"], "application/javascript": [".js"] } }]
    });
    if (!(await ensurePermission(handle)))
      throw new Error("Write permission was not granted.");
    fileHandle = handle;
    handleTried = true;
    await idbSet("dataFile", handle);
    await writeHandle(generateDataJs(loadDB())); // sync immediately
    return true;
  }

  function download() {
    const text = generateDataJs(loadDB());
    const blob = new Blob([text], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "data.js";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---- derived character list (read live from everyone's submissions) ----
  // Skips WIP placeholders and empty slots. Tags each with the submitter.
  function getAllCharacters() {
    const list = [];
    getAllUsers().forEach(u => {
      u.submissions.forEach(sub => {
        (sub.characters || []).forEach(ch => {
          // WIP placeholders are included (filtered via the "Wip" series option).
          if (ch && ch.name)
            list.push(Object.assign({}, ch, { _user: u.username, _date: sub.date }));
        });
      });
    });
    return list;
  }

  function getAllSeries() {
    const set = new Set();
    getAllCharacters().forEach(ch => {
      const s = (ch.series || "").trim();
      if (s) set.add(s);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  // ---- up-for-grabs (UFG) catalogue, organized by series -----------------
  // A separate list of characters (NOT derived from users). Each one tracks
  // whether it has been added to the official website, and whether it is a
  // species/character-class rather than a regular character.
  function normalizeUfg(c) {
    return {
      name: c.name || "",
      gender: c.gender || "",
      type: c.type || "",
      series: (c.series || "").trim(),
      bundle: (c.bundle || c.series || "").trim(),
      image: normalizeImageUrl(c.image),
      source: c.source || "",
      note: c.note || "",
      wip: !!c.wip,
      websiteAdded: !!c.websiteAdded,
      isSpecies: !!c.isSpecies,
      isWeird: !!c.isWeird,
      awaitingConfirmation: !!c.awaitingConfirmation,
      imageless: !!c.imageless,
      // Optional extra/alternate pictures (never shown on the card; managed on
      // their own page). Each is { image, source } like a form's link + Source.
      // The form's own image stays the primary one.
      altImages: (Array.isArray(c.altImages) ? c.altImages : [])
        .map(a => (typeof a === "string")
          ? { image: normalizeImageUrl(a), source: "" }
          : { image: normalizeImageUrl(a && a.image), source: ((a && a.source) || "").trim() })
        .filter(a => a.image)
    };
  }
  function loadUfgs() {
    try {
      const raw = localStorage.getItem(UFGS_KEY);
      if (raw) { const a = JSON.parse(raw); if (Array.isArray(a)) return a.map(normalizeUfg); }
    } catch (e) { /* seed below */ }
    const seed = (typeof UFGS !== "undefined" && Array.isArray(UFGS)) ? UFGS.map(normalizeUfg) : [];
    localStorage.setItem(UFGS_KEY, JSON.stringify(seed));
    return seed;
  }
  function saveUfgs(arr) {
    localStorage.setItem(UFGS_KEY, JSON.stringify(arr));
    syncToFile(loadDB());
  }
  function getAllUfgs() { return loadUfgs(); }

  // One row per bundle: { series, count, website, species, isBundle }.
  // "series" here is the bundle name (the page); isBundle is true when the
  // bundle holds characters from more than one real series.
  function getUfgSeriesList() {
    const map = new Map();
    loadUfgs().forEach(c => {
      const b = (c.bundle || c.series || "").trim() || "(no series)";
      if (!map.has(b)) map.set(b, { series: b, count: 0, website: 0, species: 0, _series: new Set() });
      const e = map.get(b);
      if (!c.isSpecies) e.count++;   // "count" = normal characters only
      if (c.websiteAdded) e.website++;
      if (c.isSpecies) e.species++;
      e._series.add((c.series || "").trim());
    });
    return Array.from(map.values())
      .map(e => ({ series: e.series, count: e.count, website: e.website,
                   species: e.species, isBundle: e._series.size > 1 }))
      .sort((a, b) => a.series.localeCompare(b.series));
  }

  function getUfg(index) {
    const arr = loadUfgs();
    return (Number.isInteger(index) && index >= 0 && index < arr.length) ? arr[index] : null;
  }
  // Each character's series comes from its own "Series:" form line.
  function addUfgCharacters(chars) {
    if (!chars || !chars.length) throw new Error("No characters to add.");
    chars.forEach((c, i) => {
      if (!(c.series || "").trim())
        throw new Error(`Character ${i + 1} ("${c.name || "?"}") has no "Series:" line.`);
    });
    const arr = loadUfgs();
    chars.forEach(c => arr.push(normalizeUfg(c)));
    saveUfgs(arr);
    return chars.length;
  }
  function updateUfg(index, char) {
    const arr = loadUfgs();
    if (!Number.isInteger(index) || index < 0 || index >= arr.length) throw new Error("Character not found.");
    arr[index] = normalizeUfg(char);
    saveUfgs(arr);
  }
  function setUfgFlag(index, field, value) {
    if (field !== "websiteAdded" && field !== "isSpecies" && field !== "isWeird"
        && field !== "awaitingConfirmation" && field !== "imageless")
      throw new Error("Unknown flag.");
    const arr = loadUfgs();
    if (!Number.isInteger(index) || index < 0 || index >= arr.length) throw new Error("Character not found.");
    arr[index][field] = !!value;
    saveUfgs(arr);
  }
  function deleteUfg(index) {
    const arr = loadUfgs();
    if (!Number.isInteger(index) || index < 0 || index >= arr.length) throw new Error("Character not found.");
    arr.splice(index, 1);
    saveUfgs(arr);
  }
  // Move a character to a different series within its bundle (bundle unchanged).
  function setUfgSeries(index, series) {
    const arr = loadUfgs();
    if (!Number.isInteger(index) || index < 0 || index >= arr.length) throw new Error("Character not found.");
    const s = (series || "").trim();
    if (!s) throw new Error("Series name required.");
    arr[index].series = s;
    saveUfgs(arr);
  }

  // ---- alternate / extra pictures for a UFG character --------------------
  function ufgAt(arr, index) {
    if (!Number.isInteger(index) || index < 0 || index >= arr.length) throw new Error("Character not found.");
    if (!Array.isArray(arr[index].altImages)) arr[index].altImages = [];
    return arr[index];
  }
  // items: array of { image, source } (imgur page links are auto-converted).
  // Returns the number actually added (blank image / duplicate image skipped).
  function addUfgAltImages(index, items) {
    const arr = loadUfgs();
    const c = ufgAt(arr, index);
    const clean = (Array.isArray(items) ? items : [])
      .map(it => ({ image: normalizeImageUrl(it && it.image).trim(), source: ((it && it.source) || "").trim() }))
      .filter(it => it.image);
    let added = 0;
    clean.forEach(it => {
      if (!c.altImages.some(x => x.image === it.image)) { c.altImages.push(it); added++; }
    });
    if (!added) throw new Error("No new image links to add.");
    saveUfgs(arr);
    return added;
  }
  function updateUfgAltImage(index, imgIndex, image, source) {
    const arr = loadUfgs();
    const c = ufgAt(arr, index);
    if (!Number.isInteger(imgIndex) || imgIndex < 0 || imgIndex >= c.altImages.length)
      throw new Error("Image not found.");
    const img = normalizeImageUrl(image).trim();
    if (!img) throw new Error("Image link required.");
    c.altImages[imgIndex] = { image: img, source: (source || "").trim() };
    saveUfgs(arr);
  }
  function deleteUfgAltImage(index, imgIndex) {
    const arr = loadUfgs();
    const c = ufgAt(arr, index);
    if (!Number.isInteger(imgIndex) || imgIndex < 0 || imgIndex >= c.altImages.length)
      throw new Error("Image not found.");
    c.altImages.splice(imgIndex, 1);
    saveUfgs(arr);
  }

  // ---- per-series "extras": alt images for characters already in the bot
  // (not catalogued here). Keyed by series name; shown via a trailing
  // placeholder card on every series page. Each bucket is { images, characters }:
  //   images:     loose { image, source } pairs (no character)
  //   characters: [{ name, altImages: [{ image, source }] }]  (name-only chars)
  // The old flat-array shape migrates to { images: <array>, characters: [] }.
  function normalizeExtra(a) {
    return (typeof a === "string")
      ? { image: normalizeImageUrl(a), source: "" }
      : { image: normalizeImageUrl(a && a.image), source: ((a && a.source) || "").trim() };
  }
  function normalizeExtraList(arr) {
    return (Array.isArray(arr) ? arr : []).map(normalizeExtra).filter(a => a.image);
  }
  function normalizeExtraChar(c) {
    return {
      name: (c && c.name != null ? String(c.name) : "").trim(),
      altImages: normalizeExtraList(c && c.altImages)
    };
  }
  function normalizeBucket(raw) {
    if (Array.isArray(raw)) return { images: normalizeExtraList(raw), characters: [] };
    const o = (raw && typeof raw === "object") ? raw : {};
    return {
      images: normalizeExtraList(o.images),
      characters: (Array.isArray(o.characters) ? o.characters : []).map(normalizeExtraChar).filter(c => c.name)
    };
  }
  function cleanExtras(obj) {
    const out = {};
    Object.keys(obj || {}).forEach(k => {
      const b = normalizeBucket(obj[k]);
      if (b.images.length || b.characters.length) out[k] = b;
    });
    return out;
  }
  function loadSeriesExtras() {
    try {
      const raw = localStorage.getItem(SERIES_EXTRAS_KEY);
      if (raw) { const o = JSON.parse(raw); if (o && typeof o === "object") return cleanExtras(o); }
    } catch (e) { /* seed below */ }
    const seed = (typeof SERIES_EXTRAS !== "undefined" && SERIES_EXTRAS && typeof SERIES_EXTRAS === "object")
      ? cleanExtras(SERIES_EXTRAS) : {};
    localStorage.setItem(SERIES_EXTRAS_KEY, JSON.stringify(seed));
    return seed;
  }
  function saveSeriesExtras(obj) {
    localStorage.setItem(SERIES_EXTRAS_KEY, JSON.stringify(obj));
    syncToFile(loadDB());
  }
  function bucketIn(obj, series) {
    const k = (series || "").trim();
    if (!k) throw new Error("Series required.");
    obj[k] = normalizeBucket(obj[k]);
    return obj[k];
  }
  function pruneBucket(obj, series) {
    const k = (series || "").trim();
    const b = obj[k];
    if (b && !b.images.length && !b.characters.length) delete obj[k];
  }
  function cleanItems(items) {
    return (Array.isArray(items) ? items : [])
      .map(it => ({ image: normalizeImageUrl(it && it.image).trim(), source: ((it && it.source) || "").trim() }))
      .filter(it => it.image);
  }
  function pushImages(list, items) {
    let added = 0;
    cleanItems(items).forEach(it => { if (!list.some(x => x.image === it.image)) { list.push(it); added++; } });
    if (!added) throw new Error("No new image links to add.");
    return added;
  }

  // --- loose images (shown below the characters) ---
  function getSeriesExtras(series) {
    const b = loadSeriesExtras()[(series || "").trim()];
    return (b && Array.isArray(b.images)) ? b.images : [];
  }
  function addSeriesExtras(series, items) {
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    const n = pushImages(b.images, items);
    saveSeriesExtras(obj);
    return n;
  }
  function updateSeriesExtra(series, i, image, source) {
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    if (!Number.isInteger(i) || i < 0 || i >= b.images.length) throw new Error("Image not found.");
    const img = normalizeImageUrl(image).trim();
    if (!img) throw new Error("Image link required.");
    b.images[i] = { image: img, source: (source || "").trim() };
    saveSeriesExtras(obj);
  }
  function deleteSeriesExtra(series, i) {
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    if (!Number.isInteger(i) || i < 0 || i >= b.images.length) throw new Error("Image not found.");
    b.images.splice(i, 1);
    pruneBucket(obj, series);
    saveSeriesExtras(obj);
  }

  // --- name-only characters within a series bucket ---
  function getSeriesChars(series) {
    const b = loadSeriesExtras()[(series || "").trim()];
    return (b && Array.isArray(b.characters)) ? b.characters : [];
  }
  function addSeriesChar(series, name) {
    const nm = (name || "").trim();
    if (!nm) throw new Error("Name required.");
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    b.characters.push({ name: nm, altImages: [] });
    saveSeriesExtras(obj);
    return b.characters.length - 1;
  }
  function renameSeriesChar(series, ci, name) {
    const nm = (name || "").trim();
    if (!nm) throw new Error("Name required.");
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    if (!Number.isInteger(ci) || ci < 0 || ci >= b.characters.length) throw new Error("Character not found.");
    b.characters[ci].name = nm;
    saveSeriesExtras(obj);
  }
  function deleteSeriesChar(series, ci) {
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    if (!Number.isInteger(ci) || ci < 0 || ci >= b.characters.length) throw new Error("Character not found.");
    b.characters.splice(ci, 1);
    pruneBucket(obj, series);
    saveSeriesExtras(obj);
  }
  function seriesCharAt(b, ci) {
    if (!Number.isInteger(ci) || ci < 0 || ci >= b.characters.length) throw new Error("Character not found.");
    return b.characters[ci];
  }
  function getSeriesCharAlts(series, ci) {
    const chars = getSeriesChars(series);
    return (chars[ci] && Array.isArray(chars[ci].altImages)) ? chars[ci].altImages : [];
  }
  function addSeriesCharAlts(series, ci, items) {
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    const n = pushImages(seriesCharAt(b, ci).altImages, items);
    saveSeriesExtras(obj);
    return n;
  }
  function updateSeriesCharAlt(series, ci, i, image, source) {
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    const c = seriesCharAt(b, ci);
    if (!Number.isInteger(i) || i < 0 || i >= c.altImages.length) throw new Error("Image not found.");
    const img = normalizeImageUrl(image).trim();
    if (!img) throw new Error("Image link required.");
    c.altImages[i] = { image: img, source: (source || "").trim() };
    saveSeriesExtras(obj);
  }
  function deleteSeriesCharAlt(series, ci, i) {
    const obj = loadSeriesExtras();
    const b = bucketIn(obj, series);
    const c = seriesCharAt(b, ci);
    if (!Number.isInteger(i) || i < 0 || i >= c.altImages.length) throw new Error("Image not found.");
    c.altImages.splice(i, 1);
    saveSeriesExtras(obj);
  }
  function parseSeriesExtras(text) {
    if (!text || text.indexOf("SERIES_EXTRAS") < 0) return null;
    const slice = extractBalanced(text, "SERIES_EXTRAS", "{", "}");
    if (!slice) return null;
    try { const o = JSON.parse(slice); return (o && typeof o === "object" && !Array.isArray(o)) ? o : null; }
    catch (e) { return null; }
  }
  function importSeriesExtras(obj) {
    if (!obj || typeof obj !== "object") return;
    localStorage.setItem(SERIES_EXTRAS_KEY, JSON.stringify(cleanExtras(obj)));
    syncToFile(loadDB());
  }

  // ---- per-bundle "done" flags: user's own checklist on the series list,
  // marking which bundles have had all their characters added to the website.
  // Stored as a plain array of bundle names (present = checked). --------------
  function loadSeriesDone() {
    try {
      const raw = localStorage.getItem(SERIES_DONE_KEY);
      if (raw) { const a = JSON.parse(raw); if (Array.isArray(a)) return a.filter(x => typeof x === "string"); }
    } catch (e) { /* seed below */ }
    const seed = (typeof SERIES_DONE !== "undefined" && Array.isArray(SERIES_DONE))
      ? SERIES_DONE.filter(x => typeof x === "string") : [];
    localStorage.setItem(SERIES_DONE_KEY, JSON.stringify(seed));
    return seed;
  }
  function saveSeriesDone(arr) {
    localStorage.setItem(SERIES_DONE_KEY, JSON.stringify(arr));
    syncToFile(loadDB());
  }
  function isSeriesDone(name) { return loadSeriesDone().indexOf((name || "").trim()) !== -1; }
  function setSeriesDone(name, done) {
    const n = (name || "").trim();
    if (!n) return;
    const arr = loadSeriesDone();
    const i = arr.indexOf(n);
    if (done && i === -1) arr.push(n);
    else if (!done && i !== -1) arr.splice(i, 1);
    else return;
    saveSeriesDone(arr);
  }
  // True when this device holds no real data (fresh install / new origin).
  function isEmptyDB() {
    try { return loadDB().length === 0 && loadUfgs().length === 0; } catch (e) { return false; }
  }
  // The whole database serialized as data.js text (used by Download and sync).
  function exportText() { return generateDataJs(loadDB()); }
  // Apply a full data.js text to this device (used by Load and sync pull).
  // Throws if the users block can't be parsed; other blocks are optional.
  function importDataFile(text) {
    const users = parseUsersFile(text);          // throws on invalid
    const events = parseEvents(text);
    const ufgs = parseUfgs(text);
    const extras = parseSeriesExtras(text);
    const done = parseSeriesDone(text);
    if (events) importEvents(events);
    if (ufgs) importUfgs(ufgs);
    if (extras) importSeriesExtras(extras);
    if (done) importSeriesDone(done);
    importUsers(users);
    return users.length;
  }

  function parseSeriesDone(text) {
    if (!text || text.indexOf("SERIES_DONE") < 0) return null;
    const slice = extractArray(text, "SERIES_DONE");
    if (!slice) return null;
    try { const a = JSON.parse(slice); return Array.isArray(a) ? a : null; }
    catch (e) { return null; }
  }
  function importSeriesDone(arr) {
    if (!Array.isArray(arr)) return;
    localStorage.setItem(SERIES_DONE_KEY, JSON.stringify(arr.filter(x => typeof x === "string")));
    syncToFile(loadDB());
  }

  function parseUfgs(text) {
    if (!text || text.indexOf("UFGS") < 0) return null;
    const slice = extractArray(text, "UFGS");
    if (!slice) return null;
    try { const a = JSON.parse(slice); return Array.isArray(a) ? a : null; }
    catch (e) { return null; }
  }
  function importUfgs(arr) {
    if (!Array.isArray(arr)) return;
    localStorage.setItem(UFGS_KEY, JSON.stringify(arr.map(normalizeUfg)));
    syncToFile(loadDB());
  }

  // ---- import / replace the whole database -------------------------------
  // Returns the array literal that starts after `marker`, matching brackets so
  // nested arrays work and USERS is found even when EVENTS follows it.
  // Scan from `marker` to the balanced close of the first `open` bracket.
  function extractBalanced(text, marker, open, close) {
    const from = Math.max(0, text.indexOf(marker));
    const start = text.indexOf(open, from);
    if (start < 0) return null;
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === open) depth++;
      else if (c === close) { depth--; if (depth === 0) return text.slice(start, i + 1); }
    }
    return null;
  }
  function extractArray(text, marker) { return extractBalanced(text, marker, "[", "]"); }

  // Accepts either a raw JSON array or a full data.js file (const USERS = [...]).
  function parseUsersFile(text) {
    text = (text || "").trim();
    let arr = null;
    try {
      const whole = JSON.parse(text);
      if (Array.isArray(whole)) arr = whole;
    } catch (e) { /* not raw JSON — extract the USERS array below */ }
    if (!arr) {
      const slice = extractArray(text, "USERS");
      if (!slice) throw new Error("Couldn't find a users list in that file.");
      try { arr = JSON.parse(slice); }
      catch (e) { throw new Error("That file isn't valid (couldn't parse the users list)."); }
    }
    if (!Array.isArray(arr)) throw new Error("That file doesn't contain a users list.");
    arr.forEach((u, i) => {
      if (!u || typeof u.username !== "string" || !u.username.trim())
        throw new Error(`Entry ${i + 1} has no username — is this the right file?`);
    });
    return arr;
  }

  // Optional EVENTS list from a data.js file (null if the file has none).
  function parseEvents(text) {
    if (!text || text.indexOf("EVENTS") < 0) return null;
    const slice = extractArray(text, "EVENTS");
    if (!slice) return null;
    try { const a = JSON.parse(slice); return Array.isArray(a) ? a : null; }
    catch (e) { return null; }
  }

  function importUsers(arr) {
    const db = normalize(clone(arr));
    persist(db);
    return db.length;
  }

  return {
    getAllUsers, findUser,
    addUser, renameUser, addSubmission, getSubmission, updateSubmission,
    deleteUser, deleteSubmission, setStatus,
    STATUSES, statusRank, statusLabel, isAgreedStatus, isStalledStatus,
    generateDataJs, connectFile, download, loadHandle, fsSupported,
    parseUsersFile, parseEvents, parseUfgs, importUsers, importEvents, importUfgs,
    getAllCharacters, getAllSeries,
    getEvents, mostRecentEvent, addEvent,
    getAllUfgs, getUfgSeriesList, getUfg,
    addUfgCharacters, updateUfg, setUfgFlag, setUfgSeries, deleteUfg,
    addUfgAltImages, updateUfgAltImage, deleteUfgAltImage,
    getSeriesExtras, addSeriesExtras, updateSeriesExtra, deleteSeriesExtra,
    getSeriesChars, addSeriesChar, renameSeriesChar, deleteSeriesChar,
    getSeriesCharAlts, addSeriesCharAlts, updateSeriesCharAlt, deleteSeriesCharAlt,
    parseSeriesExtras, importSeriesExtras,
    isSeriesDone, setSeriesDone, parseSeriesDone, importSeriesDone,
    exportText, importDataFile, isEmptyDB,
    normalizeImageUrl
  };
})();

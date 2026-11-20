# Mudae Submissions

A small, private, single-user web app to organize Discord (Mudae) character
suggestions, grouped by the user who submitted them.

## How to run it

**Open `index.html` in a browser** (double-click it). No install.

- `index.html` — home: **View users**, **View suggested characters**,
  **View ufgs**, **Add user**.
- `users.html` — list of all users. Click one → their page.
- `characters.html` — **suggested characters**: all characters submitted by users,
  filtered by series/event or searched by name. **Derived live** from everyone's
  submissions (no separate file), so it always matches the current data.
- `ufgs.html` → `ufg.html` — **up for grabs (UFG)**: a *separate* catalogue of
  characters to grab, organized by series. Each UFG character has two flags —
  **On website** (added to the official site yet) and **Species / class** (vs a
  regular character) — toggleable on the series page. Add via `add-ufg.html`
  (paste one or many forms into a series), edit via `edit-ufg.html`. Stored as
  `const UFGS = [...]` in `data.js`, so it rides along in Download / Load.
- `user.html?u=<username>` — that user's submissions, newest first, in groups of
  2. Has **+ Add submission**, **Delete user**, and a trash icon per submission.
- `add-user.html` — create a user (username + type: alt / main / helper).
- `add-submission.html?u=<username>` — paste both character forms (see below).

> Character images are hosted on imgur/imgchest, so you need internet for the
> pictures. Everything else works offline.

## Adding a submission (paste format)

On the add-submission page you paste **both character forms** into one box.
Each character block must start with `Name:`. Recognized lines:

```
Name: <name>
Gender: <Male | Female | Both>
Type: <media type, e.g. Animanga>
Series: <series>
https://cdn.imgchest.com/files/xxxx.png     <- a line that is just the image URL
Source: <https://...> optional description  <- URLs auto-link; "Image Source:" also works
Note: <optional, usually omitted>
```

Paste two of those blocks (one per character). Source and Note are optional.

## Where the data lives — and how it's saved

- The **live database is stored in your browser** (localStorage). Every add and
  delete is saved automatically and survives closing the browser.
- **`js/data.js`** is the on-disk copy of the database (the seed on first run,
  and the export target). It's a normal `.js` file: `const USERS = [ ... ]`.

Two ways to keep `data.js` in sync with your changes (bottom status bar):

1. **Connect data file** (Chrome/Edge only): pick `js/data.js` once and grant
   write access. After that, every change is written back to `data.js`
   automatically. Status shows **Auto-save: on**.
   - Works most reliably when the folder is served over `http://localhost`
     (e.g. VS Code "Live Server", or `python -m http.server`). On a
     double-clicked `file://` page the browser may block file writing.
2. **Download data.js** (any browser): downloads an updated `data.js` you can
   drop into the `js/` folder to make changes permanent/portable.
3. **Load data file** (any browser, incl. iPhone): pick a `data.js` (or raw JSON)
   file and **replace** all data on this device with it. Handy for moving a fresh
   copy onto your phone — download on the PC, send it over (WhatsApp/AirDrop/
   Files), then load it here. It overwrites the current device's data, so you're
   asked to confirm first.

> localStorage is per-browser and per-machine. `data.js` is what makes your data
> portable and backed-up — keep it in sync via one of the two options above.

## Data format (`js/data.js`)

```js
{
  username: "katy07329",
  type: "alt",                 // "alt" | "main" | "helper"
  status: "added",             // see "Statuses" below
  submissions: [               // NEWEST first
    { date: "October 2026", characters: [ character, character ] }
    // each submission belongs to one event (date) and has 0, 1 or 2 characters
  ]
}
```

`data.js` also ends with an **events** list (the mini-database of event rounds,
newest first, not shown in the UI):

```js
const EVENTS = ["October 2026", "July 2026"];
```

New submissions are automatically filed under `EVENTS[0]` (the current event).
On a submission's **edit** page you can change its event date or create a new
one (a new event becomes the most recent). Everything rides along in the single
`data.js` via Download / Load.

### Statuses

Each user has exactly one status, tracking where they are in the current round.
This is independent of their `type`. In sort order (users page orders by this):

| id                | meaning                          | group   |
|-------------------|----------------------------------|---------|
| `last-time-only`  | Last time only                   | —       |
| `in-dialogue`     | In dialogue                      | —       |
| `agreed-server`   | Agreed to help; will use server  | agreed  |
| `not-joined`      | Hasn't joined                    | stalled |
| `not-responding`  | Not responding                   | stalled |
| `agreed-website`  | Agreed to help; will use website | agreed  |
| `placeholder`     | Already sent placeholder         | —       |
| `characters-decided-no-forms` | Characters decided - no forms | — |
| `characters-decided-unsent`   | Characters decided - unsent   | — |
| `characters-decided-sent`     | Characters decided - sent     | — |
| `added`           | Already added both characters    | —       |

The users page has two checkboxes, one per group:

- **Hide users who have only agreed** — hides `agreed-server` + `agreed-website`.
- **Hide users who haven't joined / aren't responding** — hides `not-joined` +
  `not-responding`.

Each checkbox remembers its state. Change a user's status from the dropdown on
their page. Users missing a status default to `added` if they already have
submissions, otherwise `agreed-server`.

```js
{
  name: "Tatiana Slozhno",
  gender: "Female",
  type: "Animanga",            // character's media type (not the user's type)
  series: "Spies Are Forever",
  image: "https://cdn.imgchest.com/files/....png",
  source: "<https://...> description",   // URLs auto-linked
  note: ""                     // optional; shown only when filled
}
```

## Files

```
mudae-suggestions/
  index.html            home
  users.html            users list
  user.html             one user's submissions (+ delete)
  add-user.html         create a user
  add-submission.html   paste 2 forms
  css/style.css         styling
  js/data.js            on-disk database copy / seed
  js/store.js           storage + file sync
  js/app.js             rendering + forms + delete
  README.md
```

#!/usr/bin/env node
/*
 * Cache-busting version stamper.
 *
 *   node bump-version.js        -> stamp every HTML asset link with the CURRENT
 *                                  APP_VERSION from js/app.js (?v=N)
 *   node bump-version.js next   -> increment APP_VERSION, then stamp
 *
 * Run this before each deploy (use "next" when you changed js/css) so phones
 * and PCs fetch the new code instead of a cached copy.
 */
const fs = require("fs");
const path = require("path");
const ROOT = __dirname;

const appPath = path.join(ROOT, "js", "app.js");
let app = fs.readFileSync(appPath, "utf8");
const m = app.match(/const APP_VERSION = "(\d+)";/);
if (!m) { console.error("APP_VERSION not found in js/app.js"); process.exit(1); }
let version = parseInt(m[1], 10);

if (process.argv[2] === "next") {
  version += 1;
  app = app.replace(/const APP_VERSION = "\d+";/, `const APP_VERSION = "${version}";`);
  fs.writeFileSync(appPath, app);
}

const ASSET = /((?:src|href)=")(js\/[a-z-]+\.js|css\/style\.css)(?:\?v=\d+)?(")/g;
let changed = 0;
for (const f of fs.readdirSync(ROOT)) {
  if (!f.endsWith(".html")) continue;
  const p = path.join(ROOT, f);
  const before = fs.readFileSync(p, "utf8");
  const after = before.replace(ASSET, (_, a, file, c) => `${a}${file}?v=${version}${c}`);
  if (after !== before) { fs.writeFileSync(p, after); changed++; }
}
console.log(`Stamped assets at ?v=${version} across ${changed} HTML file(s).`);

// Checks every app in apps/ and writes catalog.json, the list the Papertop Store reads.
//
//   node tools/build-catalog.mjs            check, then write catalog.json
//   node tools/build-catalog.mjs --check    check only (pull requests)
//   node tools/verify-cdn.mjs               (separately) the published files match the catalog
//
// Each app is a folder apps/<id>/ holding a Papertop package: app.json and the files it lists. Its
// store/ folder holds the pictures the Store shows (app.json `store`: a cover and up to five
// screenshots); those aren't part of the app and aren't installed. Every problem is listed and nothing
// is written while there are any. Per app the catalog has the manifest's
// fields the Store shows, the commit that last changed the folder (the Store downloads the files from
// jsDelivr at that commit) and each file's SHA-256 (it checks every file against it), so what is
// installed is exactly what was merged. Needs git history (actions/checkout with fetch-depth: 0).
import { readFileSync, writeFileSync, readdirSync, lstatSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

// The repository to check: CATALOG_ROOT, or this file's ../ (the Check workflow runs main's copy of this
// file against a pull request's checkout, so a pull request can't change the checks it's held to).
const ROOT = process.env.CATALOG_ROOT || new URL('..', import.meta.url).pathname;
const APPS = join(ROOT, 'apps');
const CHECK = process.argv.includes('--check');
const PAPERTOP = 'https://papertop.app/Applications/index.json';
const FILE_MAX = 2 * 1024 * 1024, APP_MAX = 5 * 1024 * 1024;
// The Store's pictures: WebP, PNG or JPEG. The cover is 1200 × 600; screenshots up to 1600 px on the long side.
const COVER = { width: 1200, height: 600, max: 300 * 1024 }, SHOT = { side: 1600, max: 500 * 1024, count: 5 };
const PICTURES = new Set(['.webp', '.png', '.jpg', '.jpeg']);
// Where the Store lists an app (app.json `store.category`, the same set as papertop.app's app pages) and
// the words it can be filtered by (`store.tags`, up to three). A new tag is added here, in a pull request.
const CATEGORIES = ['Games', 'Work', 'Media', 'Web', 'Making', 'AI'];
const TAGS = ['board', 'card', 'puzzle', 'word', 'arcade', 'strategy', 'sports', 'study', 'music', 'drawing', 'diagrams', 'reading', 'writing'];
// Papertop's libraries that work in an app's frame (the others are written for the page).
const LIBRARIES = new Set(['board', 'office']);
const TYPES = new Set(['.js', '.css', '.json', '.md', '.txt', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp3', '.ogg', '.wav', '.m4a', '.woff2']);
// Manifest fields the catalog carries (the Store shows them, and the install sheet reads permissions).
const FIELDS = ['id', 'name', 'version', 'papertop', 'description', 'author', 'license', 'icon', 'tile', 'keywords', 'permissions', 'width', 'height', 'single', 'fullscreen'];

const problems = [], notes = [];
const fail = (id, text) => problems.push(`${id}: ${text}`);
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// The ids Papertop's own apps have; an app that moved from Papertop to the Store (index `store.moved`) keeps its id.
let builtin = null;
try {
  const index = await (await fetch(PAPERTOP)).json();
  const moved = new Set((index.store?.moved || []).map((m) => m.id));
  builtin = new Set(index.packages.map((p) => p.manifest.id).filter((id) => !moved.has(id)));
} catch (e) { notes.push(`Couldn’t read Papertop’s app list (${e.message}); ids weren’t checked against the built-in apps.`); }

function files(dir, rel = '') {
  const out = [];
  for (const name of readdirSync(join(dir, rel)).sort()) {
    const r = rel ? rel + '/' + name : name, st = lstatSync(join(dir, r));
    if (st.isSymbolicLink()) { out.push({ name: r, link: true }); continue; }
    if (st.isDirectory()) out.push(...files(dir, r)); else out.push({ name: r, size: st.size });
  }
  return out;
}
// A picture's width and height from its header (PNG, JPEG, WebP), or null.
function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
    return null;
  }
  if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) }; }
    if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  return null;
}
// app.json `store` ({ category, tags, cover, screenshots: [{ file, alt }] }) checked, the pictures against
// the store/ folder: the catalog's `store`, each picture with its size, dimensions and SHA-256.
function storePictures(id, dir, m, list) {
  const st = m.store || {}, out = {}, used = new Set();
  if (!CATEGORIES.includes(st.category)) fail(id, `store.category: one of ${CATEGORIES.join(', ')}`);
  else out.category = st.category;
  const tags = st.tags ?? [];
  if (!Array.isArray(tags) || tags.length > 3 || new Set(tags).size !== tags.length) fail(id, 'store.tags: a list of up to three different tags');
  else {
    for (const t of tags) if (!TAGS.includes(t)) fail(id, `store.tags: “${t}” isn’t one of ${TAGS.join(', ')} (propose a new one in a pull request)`);
    if (tags.length) out.tags = tags;
  }
  const picture = (file, what) => {
    if (typeof file !== 'string' || !file.startsWith('store/')) { fail(id, `${what}: a file in store/, like store/1.webp`); return null; }
    const f = list.find((x) => x.name === file);
    if (!f) { fail(id, `${what}: ${file} isn’t in the folder`); return null; }
    if (!PICTURES.has(extname(file).toLowerCase())) { fail(id, `${what}: ${file} must be WebP, PNG or JPEG`); return null; }
    used.add(file);
    const buf = readFileSync(join(dir, file)), dim = imageSize(buf);
    if (!dim) { fail(id, `${what}: ${file} isn’t a picture this check can read`); return null; }
    return { name: file, size: buf.length, sha256: sha256(buf), ...dim };
  };
  if (st.cover != null) {
    const c = picture(st.cover, 'store.cover');
    if (c && (c.width !== COVER.width || c.height !== COVER.height)) fail(id, `store.cover: ${c.width} × ${c.height}; it must be ${COVER.width} × ${COVER.height}`);
    if (c && c.size > COVER.max) fail(id, `store.cover: over ${COVER.max / 1024} KB`);
    if (c) out.cover = c;
  }
  const shots = st.screenshots ?? [];
  if (!Array.isArray(shots) || shots.length > SHOT.count) fail(id, `store.screenshots: a list of up to ${SHOT.count}`);
  else {
    out.screenshots = [];
    shots.forEach((s, i) => {
      const what = `store.screenshots[${i}]`;
      if (typeof s?.alt !== 'string' || s.alt.trim().length < 5 || s.alt.length > 200) fail(id, `${what}.alt: what the picture shows, 5 to 200 characters`);
      const p = picture(s?.file, what);
      if (!p) return;
      if (Math.max(p.width, p.height) > SHOT.side) fail(id, `${what}: ${p.width} × ${p.height}; at most ${SHOT.side} px on the long side`);
      if (p.size > SHOT.max) fail(id, `${what}: over ${SHOT.max / 1024} KB`);
      out.screenshots.push({ ...p, alt: String(s.alt || '').trim() });
    });
    if (!out.screenshots.length) delete out.screenshots;
  }
  for (const f of list) if (f.name.startsWith('store/') && !used.has(f.name)) fail(id, `${f.name}: in store/ but not in app.json’s store`);
  return Object.keys(out).length ? out : null;
}
const version = /^\d+\.\d+\.\d+$/, papertopVersion = /^\d+\.\d+(\.\d+)?$/, colour = /^#[0-9a-f]{6}$/i;

const apps = [];
for (const id of existsSync(APPS) ? readdirSync(APPS).sort() : []) {
  const dir = join(APPS, id);
  if (!lstatSync(dir).isDirectory()) { fail(id, 'apps/ holds only app folders'); continue; }
  let m;
  try { m = JSON.parse(readFileSync(join(dir, 'app.json'), 'utf8')); } catch (e) { fail(id, `app.json: ${e.message}`); continue; }
  if (!/^[a-z0-9][a-z0-9.-]{1,39}$/.test(id)) fail(id, 'the folder name is the app’s id: 2 to 40 characters: lowercase letters, digits, dots and dashes');
  if (m.id !== id) fail(id, `app.json’s id is “${m.id}”; it must be the folder’s name`);
  // (On main only a note: a built-in moving to the Store is in the catalog before Papertop's release lists it as moved.)
  if (builtin?.has(id)) (CHECK ? fail(id, 'a built-in Papertop app has this id') : notes.push(`${id}: a built-in Papertop app has this id`));
  if (typeof m.name !== 'string' || !m.name.trim() || m.name.length > 30) fail(id, 'name: 1 to 30 characters');
  if (/[\/\\:]/.test(m.name || '')) fail(id, 'name: no / \\ or :');
  if (!version.test(m.version || '')) fail(id, 'version: three numbers, like 1.0.0');
  if (m.papertop != null && !papertopVersion.test(m.papertop)) fail(id, 'papertop: the lowest Papertop version it needs, like 1.15');
  if (typeof m.description !== 'string' || m.description.length < 20 || m.description.length > 300) fail(id, 'description: 20 to 300 characters');
  if (typeof m.license !== 'string' || !m.license.trim()) fail(id, 'license: the code’s license (MIT, Apache-2.0, …)');
  if (!/^[a-z0-9-]+$/.test(m.icon || '')) fail(id, 'icon: the name of one of Papertop’s icons, like dice-five');
  if (!Array.isArray(m.tile) || m.tile.length !== 2 || !m.tile.every((c) => colour.test(c))) fail(id, 'tile: two colours, like ["#F2D2BD", "#D9936A"]');
  if (m.runtime === 'native') fail(id, 'runtime: Store apps run sandboxed; “native” isn’t allowed');
  if (m.widget) fail(id, 'widget: widgets aren’t in the Store yet');
  for (const lib of [].concat(m.requires || [])) if (!LIBRARIES.has(lib)) fail(id, `requires: “${lib}” isn’t a library Store apps can use (${[...LIBRARIES].join(', ')})`);
  const all = files(dir), list = all.filter((f) => !f.name.startsWith('store/'));
  const names = new Set(list.map((f) => f.name));
  for (const f of [...(m.scripts || ['main.js']), ...(m.styles || [])]) if (!names.has(f)) fail(id, `${f} is listed in app.json but isn’t in the folder`);
  let total = 0;
  for (const f of list) {
    if (f.link) { fail(id, `${f.name}: links aren’t allowed`); continue; }
    if (f.name.split('/').some((p) => p.startsWith('.'))) fail(id, `${f.name}: no hidden files`);
    if (!TYPES.has(extname(f.name).toLowerCase())) fail(id, `${f.name}: not a file type the Store takes (${[...TYPES].join(' ')})`);
    if (f.size > FILE_MAX) fail(id, `${f.name}: over ${FILE_MAX / 1048576} MB`);
    total += f.size || 0;
  }
  if (total > APP_MAX) fail(id, `over ${APP_MAX / 1048576} MB in all`);
  for (const f of all) if (f.name.startsWith('store/') && (f.link || f.name.split('/').some((p) => p.startsWith('.')))) fail(id, `${f.name}: no links or hidden files`);
  const store = storePictures(id, dir, m, all.filter((f) => !f.link));
  const p = m.permissions || {};
  if (p.network?.length) notes.push(`${id} connects to ${p.network.map((n) => (n === '*' ? 'any site' : n)).join(', ')}`);
  if (p.folders && Object.keys(p.folders).length) notes.push(`${id} asks for folders: ${JSON.stringify(p.folders)}`);
  if (p.network?.length && p.folders && Object.keys(p.folders).length) notes.push(`${id} asks for both folders and the network: read what it sends.`);
  if (p.camera || p.microphone) notes.push(`${id} asks for the ${[p.camera && 'camera', p.microphone && 'microphone'].filter(Boolean).join(' and ')}`);
  let commit = '', updated = '';
  try { [commit, updated] = git('log', '-1', '--format=%H %cs', '--', `apps/${id}`).split(' '); } catch {}
  if (!commit && !CHECK) fail(id, 'not committed yet (the catalog points at the commit that last changed the folder)');
  const entry = Object.fromEntries(FIELDS.filter((k) => m[k] !== undefined).map((k) => [k, m[k]]));
  apps.push({ ...entry, ...(store ? { store } : {}), path: `apps/${id}`, commit, updated, size: total,
    files: list.filter((f) => !f.link).map((f) => ({ name: f.name, size: f.size, sha256: sha256(readFileSync(join(dir, f.name))) })) });
}

// A changed app needs a higher version than the catalog has (so installed copies are offered the update).
if (existsSync(join(ROOT, 'catalog.json'))) {
  let before = [];
  try { before = JSON.parse(readFileSync(join(ROOT, 'catalog.json'), 'utf8')).apps || []; } catch {}
  for (const a of apps) {
    const old = before.find((b) => b.id === a.id);
    if (!old) continue;
    // app.json's `store` (category, tags, pictures) is the Store's, not the app's: a change to it alone
    // doesn't need a new version. The app.json the catalog had is read from git at its commit.
    const withoutStore = (text) => { try { const j = JSON.parse(text); delete j.store; return JSON.stringify(j); } catch { return text; } };
    const appJson = (f) => {
      if (f.name !== 'app.json') return [f.name, f.sha256];
      if (f === a.files.find((x) => x.name === 'app.json')) return [f.name, withoutStore(readFileSync(join(APPS, a.id, 'app.json'), 'utf8'))];
      try { return [f.name, withoutStore(git('show', `${old.commit}:${old.path}/app.json`))]; } catch { return [f.name, f.sha256]; }
    };
    const same = JSON.stringify(old.files.map(appJson)) === JSON.stringify(a.files.map(appJson));
    const cmp = (x, y) => { const p = x.split('.').map(Number), q = y.split('.').map(Number); for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return p[i] - q[i]; return 0; };
    if (!same && version.test(a.version) && version.test(old.version) && cmp(a.version, old.version) <= 0) fail(a.id, `its files changed, so its version must be higher than ${old.version}`);
  }
}

for (const n of notes) console.log('note: ' + n);
if (process.env.GITHUB_STEP_SUMMARY && notes.length) writeFileSync(process.env.GITHUB_STEP_SUMMARY, '### For the reviewer\n\n' + notes.map((n) => `- ${n}`).join('\n') + '\n', { flag: 'a' });
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
if (CHECK) { console.log(`${apps.length} app${apps.length === 1 ? '' : 's'} checked`); process.exit(0); }
const out = JSON.stringify({ format: 1, apps }, null, 1) + '\n';
const was = existsSync(join(ROOT, 'catalog.json')) ? readFileSync(join(ROOT, 'catalog.json'), 'utf8') : '';
if (out !== was) writeFileSync(join(ROOT, 'catalog.json'), out);
console.log(`${apps.length} app${apps.length === 1 ? '' : 's'} in catalog.json${out === was ? ' (unchanged)' : ''}`);

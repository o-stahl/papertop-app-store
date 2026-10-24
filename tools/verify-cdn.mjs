// Downloads every file in catalog.json (apps' files and the Store's pictures of them) from jsDelivr, as the
// Papertop Store does, and checks each against its SHA-256. Run weekly by the Verify workflow, so a file
// the CDN serves wrong is found before a user's install fails on it.
//
//   node tools/verify-cdn.mjs [owner/repo]     (default: GITHUB_REPOSITORY, else o-stahl/papertop-app-store)
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const ROOT = process.env.CATALOG_ROOT || new URL('..', import.meta.url).pathname;
const REPO = process.argv[2] || process.env.GITHUB_REPOSITORY || 'o-stahl/papertop-app-store';
if (!existsSync(ROOT + '/catalog.json')) { console.log('No catalog.json yet: nothing to check.'); process.exit(0); }
const catalog = JSON.parse(readFileSync(ROOT + '/catalog.json', 'utf8'));
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const bad = [];
let n = 0;
for (const a of catalog.apps) {
  // The app's files, and the Store's pictures of it.
  const pictures = [a.store?.cover, ...(a.store?.screenshots || [])].filter(Boolean);
  for (const f of [...a.files, ...pictures]) {
    const url = `https://cdn.jsdelivr.net/gh/${REPO}@${a.commit}/${enc(a.path)}/${enc(f.name)}`;
    try {
      let r;
      for (let tries = 0; tries < 3; tries++) { // a commit pushed a moment ago can take jsDelivr a few seconds
        r = await fetch(url);
        if (r.ok || r.status < 500 && r.status !== 404) break;
        await new Promise((ok) => setTimeout(ok, 10e3));
      }
      if (!r.ok) { bad.push(`${a.id}/${f.name}: ${r.status}`); continue; }
      const sum = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');
      if (sum !== f.sha256) bad.push(`${a.id}/${f.name}: served file doesn't match the catalog`);
      n++;
    } catch (e) { bad.push(`${a.id}/${f.name}: ${e.message}`); }
  }
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`${n} files from ${catalog.apps.length} app${catalog.apps.length === 1 ? '' : 's'} match the catalog`);

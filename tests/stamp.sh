#!/bin/sh
# Service worker stamping test: the source keeps its placeholders (so local dev is never cached), and a stamped copy lists
# every file the page needs. Run: sh tests/stamp.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT

grep -q 'href="style.css"' "$root/assets/index.html" || { echo "assets/index.html must keep plain URLs in source"; exit 1; }
grep -q "const VERSION = '__VERSION__'" "$root/assets/sw.js" || { echo "assets/sw.js must keep its __VERSION__ placeholder"; exit 1; }
cp -R "$root/assets/." "$t/"
sh "$root/scripts/stamp-sw.sh" "$t" test123

node - "$t" <<'JS'
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = process.argv[2];
const src = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
assert.strictEqual(src.match(/const VERSION = '([^']*)'/)[1], 'test123', 'version stamped');
const list = JSON.parse(src.match(/const PRECACHE = (\[.*?\]);/s)[1]);
for (const f of list) assert.ok(fs.existsSync(path.join(dir, f)), 'precache entry exists: ' + f);
for (const must of ['index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/sheet.js', 'vendor/Tone-14.8.49.js',
  'vendor/vexflow-3.0.9.min.js', 'samples/salamander/C4.mp3', 'icon-192.png', 'icon-512.png']) assert.ok(list.includes(must), 'precached: ' + must);
assert.ok(!list.includes('sw.js'), 'sw.js does not precache itself');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#?]+)"/g)) {
  const f = m[1];
  assert.ok(!/^(https?:)?\/\//.test(f), 'external reference (breaks offline use and the CSP): ' + f);
  if (f !== './' && !f.endsWith('/')) assert.ok(list.includes(f), 'referenced by index.html but not precached: ' + f);
}
// the stamped page references its own css/js with a per-release URL
assert.ok(html.includes('href="style.css?v=test123"'), 'stylesheet URL carries the release');
const scripts = [...html.matchAll(/src="(js\/[^"]+)"/g)].map((m) => m[1]);
assert.ok(scripts.length >= 6 && scripts.every((u) => u.endsWith('.js?v=test123')), 'every app script carries the release: ' + scripts.join(' '));
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.webmanifest'), 'utf8'));
for (const i of manifest.icons) assert.ok(list.includes(i.src), 'manifest icon precached: ' + i.src);
assert.ok(!/const VERSION = '__/.test(src), 'no placeholder left');
assert.ok(/cache: 'reload'/.test(src) && /'v=' \+ VERSION/.test(src), 'app files are precached with a per-release URL and cache:reload');
console.log('stamp test ok (' + list.length + ' files precached)');
JS

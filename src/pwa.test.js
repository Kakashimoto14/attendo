import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const manifest = JSON.parse(await readFile(
  new URL('../public/manifest.webmanifest', import.meta.url),
  'utf8'
));
const serviceWorker = await readFile(
  new URL('../public/service-worker.js', import.meta.url),
  'utf8'
);
const mainEntry = await readFile(new URL('./main.jsx', import.meta.url), 'utf8');

test('PWA manifest has Attendo identity, root scope, and correctly sized icons', async () => {
  assert.equal(manifest.name, 'Attendo');
  assert.equal(manifest.short_name, 'Attendo');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/dashboard.html');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.theme_color, '#0878d1');
  assert.equal(manifest.background_color, '#f5f7fb');
  assert.ok(manifest.icons.some(icon => icon.sizes === '192x192' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable'));

  for (const icon of manifest.icons) {
    const image = await readFile(new URL(`../public${icon.src}`, import.meta.url));
    assert.equal(image.toString('ascii', 1, 4), 'PNG');
    assert.equal(image.readUInt32BE(16), Number(icon.sizes.split('x')[0]));
    assert.equal(image.readUInt32BE(20), Number(icon.sizes.split('x')[1]));
  }
});

test('service worker limits runtime caching to public static assets', () => {
  assert.match(serviceWorker, /url\.pathname\.startsWith\(STATIC_ASSET_PREFIX\)/);
  assert.match(serviceWorker, /!request\.headers\.has\('authorization'\)/);
  assert.match(serviceWorker, /response\.type !== 'basic'/);
  assert.match(serviceWorker, /private\|no-store/);
  assert.match(serviceWorker, /request\.mode === 'navigate'/);
  assert.match(serviceWorker, /fetch\(new Request\(request, \{ cache: 'no-store' \}\)\)\.catch/);
  assert.doesNotMatch(serviceWorker, /caches\.match\(/);
  assert.match(serviceWorker, /const cached = await cache\.match\(request\)/);
  assert.equal((serviceWorker.match(/cache\.put\(request,/g) ?? []).length, 1);
  assert.doesNotMatch(serviceWorker, /caches\.put\(.*(?:api|firebase|firestore)/i);
});

test('service worker registration is production-only and does not block app startup', () => {
  assert.match(mainEntry, /import\.meta\.env\.PROD && 'serviceWorker' in navigator/);
  assert.match(mainEntry, /navigator\.serviceWorker\.register\('\/service-worker\.js'/);
  assert.match(mainEntry, /updateViaCache: 'none'/);
  assert.match(mainEntry, /\.catch\(\(\) => \{\}\)/);
});

test('student portal has its own installable manifest and is precached', async () => {
  const studentManifest = JSON.parse(await readFile(
    new URL('../public/student.webmanifest', import.meta.url),
    'utf8'
  ));
  const viteConfig = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
  const studentEntry = await readFile(new URL('./student-main.jsx', import.meta.url), 'utf8');
  assert.equal(studentManifest.id, '/student.html');
  assert.equal(studentManifest.start_url, '/student.html');
  assert.equal(studentManifest.display, 'standalone');
  assert.ok(studentManifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable'));
  assert.match(serviceWorker, /new URL\('student\.webmanifest', APP_SCOPE\)/);
  assert.match(viteConfig, /'\/student\.webmanifest'/);
  assert.match(studentEntry, /navigator\.serviceWorker\.register\('\/service-worker\.js'/);
});

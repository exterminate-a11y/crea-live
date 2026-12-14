// Keeps one complete version of the app on the phone, so it opens without a network.
// A changed sw.js is installed beside the running one. The browser lets it take over once no page of the
// old version is open any more; skipWaiting would break that.

// --- written by tools/make-sw.mjs ---
const VERSION = '5bfc41782738aa3a';
const FILES = {
  'css/app.css': 'c5a51327a8dd7ff277bc2705832cb0cbe49d6681c3c29d4b28979aac0d72bb20',
  'icons/icon-180.png': '8b50e2d0414f6d4122adf4629b988fa449896f9648a765abcf57dc401cbdb00e',
  'icons/icon-192.png': 'b4f25433ebc75155b55d5731aeeaf9c07631b380c33966b099cfe25a7e59e7de',
  'icons/icon-512.png': '4fa0b833e94f5a9ea80133c9f34d110691b8fec84bcc9614e346eacb3ab719e0',
  'icons/icon-maskable-512.png': 'b15f0f720d7d98e8194a04a927837565ec29e65bc1b481db304aecde04b7f23c',
  'index.html': '80cf562bb42228742ae57d99f70ca508857a57aa26b3a697e519e7571c246373',
  'manifest.webmanifest': '4e20c9c0ed948f743c9fd89f13472723738c3860c25505c36177839c3e2e4840',
  'src/main.js': '7ed736ced90e176b331a07ea13e256d407244b595209c5073b37c675d8db1967',
  'src/model/catalog.js': 'd562a59af3e54d6b71fe697f3eb6e6fdd69d4748bc97fe97acfd385263609544',
  'src/model/core.js': '205386ae72445868a2d8bdce299c3c8f40794beb4a1d1d29b93cd4a168d9bdb0',
  'src/model/errors.js': '8375675c28996beb834854b32fdfe4b03ba38428690ee9eae474e553877e79ce',
  'src/model/history.js': '69731049122b8354bbe3af88ef1806b02b3a154997ebd4e73f0461f48a66bda8',
  'src/model/house.js': '4236f30986e8a24deecc2e1ffec42ca5511bd3d4b7bbd73dc9ef5616f9915388',
  'src/model/layout.js': '190a53f12352fc200003108432d8fc9a55243a7c611e2fd66fed15cc3aac9fdf',
  'src/model/pets.js': 'd90b38332a03e0d4a1876451d59cf8ff4d57d470dcab9f6efcc6cae0ba8689db',
  'src/model/save.js': '8acbf5656a153b195216d6ba957a072d024e8b8155044593dd6d9809ae3eb4fd',
  'src/model/store.js': 'e3e6691d8b193a14e49bb6701da18a8545b5b1546fbf545f4896954c993427db',
  'src/model/walk.js': '43cb63cc982abd0f8564809b957fc0057dd7bea403d6195c4bef6b9d1fc8260d',
  'src/offline.js': '399695e463df076245c39e4224b4b68f7f0df81d9bf4cc79549312df37f8c1ec',
  'src/ui/app.js': 'dbbc7e8b1b3edc8596194f0eb15b71c0cea9466f4ec9d28bde812aefc67490fc',
  'src/ui/copies.js': '98e14055cda6ce52008069fbc4c698e1c7d9625b5f56b6368b2ab39b4a450084',
  'src/ui/dom.js': '63418dc2d6320767f2cd96121ac2f85906c29fbb43bb6e96069586e215b5ffa8',
  'src/ui/gestures.js': 'd7f5b57d767d1b4bd45de1f60a22ece4483c17b414644930bbbf3e98490f02b1',
  'src/ui/groups.js': '1bbd75eb2e5c73708b77c7bcebaec13267bf004a378af14a7988b9820392dbd5',
  'src/ui/houses.js': '90b43d98dab95249dcb0ee12e122f95ca1aa13d8cb4a4331bbb375e971728955',
  'src/ui/loop.js': '5fff3b0d77c7c8e6d769f3a9791062fb551fdbd83c56ab2997c8723a96b9be8e',
  'src/ui/names.js': '7ab0aa20869a17810d471fcdd4bcd6664f775ba8e18f933bd628026e29e88439',
  'src/ui/overlay.js': 'a5192c64f28655c651f0b53b81688302c600cd6cb366d4a752a7585010b22ec7',
  'src/ui/plan.js': '7bb03e90dccea05e8d265e3350ca70dbcb6d03ef3c939077caa599a33c8ae338',
  'src/ui/session.js': '62381ae50c93bb8355b1b19d766cbc0fe0434e16f42756f1312f5f6710b5986a',
  'src/ui/walkinput.js': 'a8ba4c8b8f5ff6d9893fa4c21092e25c8176d247a3f3687eedd27d1a660b07a8',
  'src/ui/words.js': 'c8f8fb5ceb569f056cc4caf4daf16ce9ad23801db53e0935943b5b2cac6ae727',
  'src/view/camera.js': '87776a670b2499301e373d956d4e53b590c6eca40dae8d760f6a29814950df2c',
  'src/view/errors.js': 'c0eed2d067c3dfc17a48e6e8cdce1a617a84cd7108f0001f21863e75b5ed9501',
  'src/view/furniture/cook.js': 'c2c5bc1da709f62a17eab1a93ab3a6aad061ff0a4403a2d27dfe3da465207d8d',
  'src/view/furniture/fun.js': '349bb7753374ccd301bd7cb6d74235ef11c3d494284eef5e06f99f355f8b7779',
  'src/view/furniture/live.js': 'c4b7ce309222994c5420b151920325c426948653881030db1a62533db3a130f7',
  'src/view/furniture/shapes.js': '3f76afb8b84129fff003bc1eae0c98aaff5717d4097b87fba1d0bf9e8fd89e5a',
  'src/view/furniture/sleep.js': '6508c9b35034ee3d1d6e4f503bd2f1ab3d0fa93e563d56b00d30d597fc514ed2',
  'src/view/furniture/trim.js': '11d39e3ef8e638dbde196b696eac30e379c5871681de61209af0e48754ef4025',
  'src/view/furniture/wash.js': '886f604fbef064cffdfa25e005973b8070026b60f8c9342978c6b10535b3e76b',
  'src/view/items.js': '7610b4f5cc36c566c4d202283656c9892aab430a06d8d8a07a88efe08c81148c',
  'src/view/mesh.js': '3a503ea1109250dca57d3a117e34aca7de25064ce07d370920f1132939f1566f',
  'src/view/night.js': '02060b86cb011238c72a689305b935d21cef81fe1dcd8a550486b707707f66db',
  'src/view/paint.js': 'c5736f700a92484a6d25fb62dc3a200924ae88a81e528d8ed7a6e697ebe1849f',
  'src/view/patterns.js': 'aaf53ca266b01457b1f99d5ea70426e1bb1310e3081c4c5d0bd07872ac305991',
  'src/view/rooms.js': 'c090ede04d543514567aa5f2409c95aa71926a66936ce12d667612f3aa591cb7',
  'src/view/scene.js': '97731fe9bd50c7005a8c7d3a007bbcdba39e61fc1246ef1096698c9b7cee3a1c',
  'src/view/textures.js': 'e33402eaecc6ec08041c089b1c9e3d245f24cb56516ab096db92407451fc671b',
  'src/view/view.js': '90ab94730a2ee6727cfa3cb339770e3b32c23d3551b8a6bc7b284fd0abdac7ca',
  'vendor/three/three.core.js': '613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578',
  'vendor/three/three.module.js': '104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341',
};
// --- end ---

const ROOT = new URL('./', self.location).href;
const HOME = new URL('index.html', ROOT).href;
const HASHES = new Map(Object.entries(FILES).map(([path, hash]) => [new URL(path, ROOT).href, hash]));
// Other apps, and other copies of this one, can share the origin and so its caches.
const OURS = `crea-live ${new URL(ROOT).pathname} `;
const CACHE = OURS + VERSION;

self.addEventListener('install', (event) => event.waitUntil(download()));
self.addEventListener('activate', (event) => event.waitUntil(removeOld()));

self.addEventListener('fetch', (event) => {
  const { method, mode, url } = event.request;
  if (method !== 'GET') return;
  const wanted = new URL(url);
  wanted.hash = '';
  if (mode === 'navigate') {
    wanted.search = '';
    if (wanted.href === ROOT) wanted.href = HOME;
  }
  if (HASHES.has(wanted.href)) event.respondWith(answer(event, wanted.href));
});

async function answer(event, url) {
  const kept = await caches.open(CACHE).then((cache) => cache.match(url)).catch(() => null);
  if (kept) return kept;
  // The browser lost the copy: use the network and make the copy again.
  if (url === HOME) event.waitUntil(download().catch(() => {}));
  return fetch(event.request);
}

/** Stores all files of this version, or throws and leaves no new copy behind. */
async function download() {
  const older = await Promise.all((await ours()).map((name) => caches.open(name)));
  const files = new Map(await Promise.all(
    [...HASHES].map(async ([url, hash]) => [url, await getFile(url, hash, older)]),
  ));
  const cache = await caches.open(CACHE);
  const complete = await cache.match(HOME); // an earlier install of this version, perhaps in use
  try {
    for (const [url, file] of files) if (url !== HOME) await cache.put(url, file);
    await cache.put(HOME, files.get(HOME)); // last, so a copy that has it is complete, even when the browser stops this halfway
  } catch (e) {
    if (!complete) await caches.delete(CACHE);
    throw e;
  }
}

/** A file with exactly the listed content: from an older copy when it did not change, or from the server. */
async function getFile(url, hash, older) {
  for (const cache of older) {
    const kept = await cache.match(url);
    if (kept && await sha256(await kept.clone().arrayBuffer()) === hash) return kept;
  }
  const reply = await fetch(url, { cache: 'no-store' });
  const body = await reply.arrayBuffer();
  if (!reply.ok || await sha256(body) !== hash) throw new Error(`${url} is not from version ${VERSION}`);
  // A new response, because a page cannot be opened with one that was redirected.
  return new Response(body, { headers: { 'content-type': reply.headers.get('content-type') ?? '' } });
}

async function sha256(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function ours() {
  return (await caches.keys()).filter((name) => name.startsWith(OURS));
}

async function removeOld() {
  for (const name of await ours()) if (name !== CACHE) await caches.delete(name);
}

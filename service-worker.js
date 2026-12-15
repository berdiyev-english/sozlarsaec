/* BeWords Service Worker — static cache + cache-first word audio.
   Audio requests with a Range header are normalized to a full GET before cache lookup.
   This keeps the stored cache key consistent and avoids repeated network fetches in Chrome. */
const CACHE_NAME = 'bewords-cache-v40';
const AUDIO_CACHE_NAME = 'bewords-audio-v1';

const STATIC_ASSETS = [
  './', './index.html', './styles.css', './app.js', './grammar.js', './sentences-data.js', './words_data.js',
  'winter_svg/snow_dot.svg', 'winter_svg/snowflake.svg', 'winter_svg/snowdrift_bg.svg',
  'winter_svg/winter_tree_light.svg', 'winter_svg/winter_tree_dark.svg',
  'app-photos/bob/loading.gif', 'app-photos/pets/kitten.png', 'app-photos/pets/puppy.png',
  'app-photos/pets/panda.png', 'app-photos/pets/fox.png', 'app-photos/pets/penguin.png',
  'app-photos/pets/rabbit.png', 'app-photos/error/nophoto.jpg',
  'app-photos/motivation/m1.jpg', 'app-photos/motivation/m2.jpg', 'app-photos/motivation/m3.jpg',
  'app-photos/motivation/m4.jpg', 'app-photos/motivation/m5.jpg',
  'app-photos/bob/Bob_loading.PNG', 'app-photos/bob/instructor.png',
  'au/ui/intro.mp3', 'au/ui/fall.mp3', 'au/ui/pop.mp3', 'au/ui/streak.mp3', 'au/ui/open.mp3',
  'au/ui/incorrect.mp3', 'au/ui/final.mp3', 'au/ui/correct.mp3', 'au/ui/animal.mp3',
  'au/ui/tap.mp3', 'au/ui/coin.mp3', 'au/ui/pop_baloon.mp3', 'au/ui/new_record.mp3',
  'au/ui/ice_hit.mp3', 'au/ui/plane.mp3', 'au/ui/fire_break.mp3', 'au/ui/new_level.mp3',
  'au/ui/new_level_pet.mp3', 'au/ui/game_over.mp3'
];

const GAME_ASSETS = [
  'games/level-quiz.js', 'games/level-quiz.css',
  ...['flying_bob', '2048', 'shoot', 'blast', 'checkers', 'chess', 'water_sort', 'candy', 'merge', 'tile']
    .map(name => `games/${name}.html`),
  ...['bird.jpg', '2048.jpg', 'match3.jpg', 'blast.jpg', 'checkers.jpg', 'chess.jpg', 'water-sort.jpg',
    'candy.jpg', 'merge.jpg', 'tile.jpg', 'flying_bob.png', 'flying_bob_game_over.jpg',
    'bob-chess.png', 'bob-chess-win.png', 'bob-chess-loss.png'].map(name => `app-photos/games/${name}`),
  ...['jquery-3.5.1.min.js', 'chessboard-1.0.0.min.css', 'chessboard-1.0.0.min.js',
    'chess-0.10.2.js', 'stockfish-10.0.2.js'].map(name => `games/vendor/${name}`),
  ...['latin', 'cyrillic'].flatMap(script => [400, 600, 700, 800, 900]
    .map(weight => `fonts/nunito-${script}-${weight}-normal.woff2`)),
  'fonts/fontawesome/css/all.min.css', 'fonts/fontawesome/webfonts/fa-solid-900.woff2',
  'au/ui/pop_ballon.mp3'
];

const AUDIO_WHITELIST = new Set([
  'intro.mp3','fall.mp3','pop.mp3','streak.mp3','open.mp3','incorrect.mp3','final.mp3',
  'correct.mp3','animal.mp3','tap.mp3','coin.mp3','pop_baloon.mp3', 'pop_ballon.mp3','new_record.mp3',
  'ice_hit.mp3','plane.mp3','fire_break.mp3','new_level.mp3','new_level_pet.mp3','game_over.mp3'
]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled([...STATIC_ASSETS, ...GAME_ASSETS].map(path => cache.add(path)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map(key => {
      if (key !== CACHE_NAME && !key.startsWith('bewords-audio-')) return caches.delete(key);
    }));
    await self.clients.claim();
  })());
});

function fullAudioRequest(req) {
  // Cache audio as a complete resource, not as separate partial/range variants.
  if (!req.headers.has('range')) return req;
  const headers = new Headers(req.headers);
  headers.delete('range');
  return new Request(req.url, { method: 'GET', headers, mode: req.mode, credentials: req.credentials,
    cache: 'default', redirect: req.redirect, referrer: req.referrer, referrerPolicy: req.referrerPolicy });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const wordAudio = url.hostname === 'wooordhunt.ru' ||
    (url.hostname === 'translate.googleapis.com' && url.pathname.includes('/translate_tts')) ||
    (url.hostname === 'bewords.ru' && url.pathname.startsWith('/au/') && !url.pathname.startsWith('/au/ui/'));

  if (wordAudio) {
    event.respondWith((async () => {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const key = fullAudioRequest(req);
      const hit = await cache.match(key);
      if (hit) return hit;
      try {
        // Fetch the complete clip; Cache API cannot combine or satisfy byte ranges.
        const response = await fetch(key);
        if (response.ok || response.type === 'opaque') {
          event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
        }
        return response;
      } catch (_) {
        return new Response('', { status: 504, statusText: 'Audio unavailable offline' });
      }
    })());
    return;
  }

  if (url.pathname.endsWith('.mp3')) {
    if (!AUDIO_WHITELIST.has(url.pathname.split('/').pop())) return;
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const response = await fetch(req);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          event.waitUntil(cache.put(req, response.clone()).catch(() => {}));
        }
        return response;
      } catch (_) {
        return new Response('', { status: 504, statusText: 'Audio unavailable offline' });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(req);
      if (response.ok && url.origin === self.location.origin) {
        const cache = await caches.open(CACHE_NAME);
        event.waitUntil(cache.put(req, response.clone()).catch(() => {}));
      }
      return response;
    } catch (_) {
      const cached = await caches.match(req);
      if (cached) return cached;
      if (url.origin === self.location.origin && url.searchParams.has('v') &&
          (req.destination === 'script' || req.destination === 'style')) {
        const bundled = await caches.match(url.pathname);
        if (bundled) return bundled;
      }
      if (req.destination === 'image') {
        return (await caches.match('./app-photos/error/nophoto.jpg')) || new Response('', { status: 504 });
      }
      return new Response('', { status: 504, statusText: 'Offline and not cached' });
    }
  })());
});

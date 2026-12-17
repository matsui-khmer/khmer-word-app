// PWAオフラインキャッシュ用 Service Worker
// データや画面を更新したら CACHE_NAME のバージョン番号を上げること

const CACHE_NAME = "kw-app-v61";
const APP_SHELL = [
  "./",
  "./index.html",
  "./css/style.css",
  "./js/version.js",
  "./js/utils.js",
  "./js/sound.js",
  "./js/word-audio.js",
  "./js/storage.js",
  "./js/profile-switcher.js",
  "./js/tutorial.js",
  "./js/srs.js",
  "./js/quiz-engine.js",
  "./js/gamification.js",
  "./js/app.js",
  "./js/screens/home.js",
  "./js/screens/quiz.js",
  "./js/screens/result.js",
  "./js/screens/wordlist.js",
  "./js/screens/grammar.js",
  "./js/screens/phrases.js",
  "./js/screens/achievements.js",
  "./js/screens/shop.js",
  "./js/feedback.js",
  "./js/guide.js",
  "./js/backup.js",
  "./data/words.js",
  "./data/grammar.js",
  "./data/phrases.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  // 2026-10-29、Google Fonts と LINE のCDNをやめて自前に置いた。
  // ここに入れておかないと、オフラインのとき字が標準フォントに落ちてしまう。
  "./fonts/noto-sans-khmer.woff2",
  "./fonts/noto-sans-jp.woff2",
  "./fonts/zen-maru-gothic-500.woff2",
  "./fonts/zen-maru-gothic-700.woff2",
  "./fonts/zen-maru-gothic-900.woff2",
  "./images/line-add-friend.png",
  "./images/yt-grammar.webp",
  "./images/yt-words258.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    // cache: "reload" … ブラウザの通常のキャッシュを通さずに取り直す。
    // 通すと、公開直後に古い index.html と新しい js が混ざって保存され、次の版まで起動しないおそれがある（v1.25.0〜）
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" })))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  // 公式LINEの中継ページ(/line/)はアプリの一部ではないので、キャッシュに触れさせない。
  // キャッシュ優先で返すと転送先リンクを変更しても古いページが使われ続けてしまうため。
  if (event.request.url.includes("/line/")) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => cached);
    })
  );
});

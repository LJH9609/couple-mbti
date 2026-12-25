const CACHE_VERSION = "v1";
const APP_CACHE = `couple-mbti-app-${CACHE_VERSION}`;
const FONT_CACHE = `couple-mbti-fonts-${CACHE_VERSION}`;
const VALID_CACHES = [APP_CACHE, FONT_CACHE];

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !VALID_CACHES.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Google Fonts: 온라인에서는 네트워크/캐시 활용, 오프라인 미캐시 시 시스템 한글 글꼴로 조용히 폴백
  if (
    url.origin === "https://fonts.googleapis.com" ||
    url.origin === "https://fonts.gstatic.com"
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response && (response.ok || response.type === "opaque")) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => {
              if (cached) return cached;
              if (url.origin === "https://fonts.googleapis.com") {
                return new Response("", {
                  status: 200,
                  headers: { "Content-Type": "text/css; charset=utf-8" }
                });
              }
              return new Response("", { status: 404 });
            });
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // 다른 출처 요청은 서비스 워커가 가로채지 않음
  if (url.origin !== self.location.origin) return;

  // 페이지 탐색: 네트워크 우선(새 배포 자연 갱신) + 오프라인 캐시 폴백
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(APP_CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() =>
          caches.match("./index.html").then((cached) => cached || caches.match("./"))
        )
    );
    return;
  }

  // 앱 셸 및 정적 리소스: 캐시 우선 + 네트워크 백그라운드 갱신
  event.respondWith(
    caches.open(APP_CACHE).then((cache) =>
      cache.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});

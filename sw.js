// 오프라인 실행용 서비스 워커. 게임 파일은 최신 것을 먼저 받고, 연결이 없으면 저장본을 쓴다.
"use strict";
const CORE = "road-lesson-core-v1", VOICE = "road-lesson-voice-v2";
const FILES = ["./", "index.html", "manifest.webmanifest", "stories.js", "voices.js", "sim.js", "render.js", "main.js", "pwa.js", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-180.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CORE).then((c) => Promise.all(FILES.map((f) => c.add(new Request(f, { cache: "reload" }))))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  // 같은 주소(github.io)의 다른 사이트 저장소는 건드리지 않고 이 게임의 옛 저장본만 지운다.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("road-lesson-") && k !== CORE && k !== VOICE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 앱으로 설치하면 음성도 모두 저장해 인터넷 없이 쓸 수 있게 한다.
self.addEventListener("message", (e) => {
  if (!e.data || e.data.type !== "cache-voices" || !Array.isArray(e.data.files)) return;
  e.waitUntil((async () => {
    const c = await caches.open(VOICE), list = e.data.files.filter((f) => /^voice\/[\w-]+\.m4a$/.test(f));
    for (let i = 0; i < list.length; i += 6) {
      await Promise.all(list.slice(i, i + 6).map(async (f) => { if (!(await c.match(f))) { try { await c.add(f); } catch (err) { /* 다음 실행 때 다시 시도 */ } } }));
    }
  })());
});

// 오디오는 일부 구간만 요청하는 브라우저(특히 아이폰)가 있어 저장본을 잘라 돌려준다.
async function ranged(req, res) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m) return res;
  const buf = await res.arrayBuffer(), start = +m[1], end = m[2] ? Math.min(+m[2], buf.byteLength - 1) : buf.byteLength - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + buf.byteLength } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: { "Content-Type": res.headers.get("Content-Type") || "audio/mp4", "Content-Range": "bytes " + start + "-" + end + "/" + buf.byteLength, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
}

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.includes("/voice/")) {
    e.respondWith((async () => {
      const c = await caches.open(VOICE), hit = await c.match(url.href);
      if (hit) return ranged(req, hit);
      const res = await fetch(url.href);
      if (res.status === 200) { try { await c.put(url.href, res.clone()); } catch (err) { /* 저장 공간이 부족해도 재생은 한다 */ } return ranged(req, res); }
      return res;
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CORE);
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.status === 200) c.put(url.origin + url.pathname, res.clone());
      return res;
    } catch (err) {
      return (await c.match(url.origin + url.pathname)) || (req.mode === "navigate" && (await c.match("index.html"))) || Response.error();
    }
  })());
});

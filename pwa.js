// 앱 설치. 웹 주소로 열었을 때만 동작하고, 파일을 더블클릭해 연 경우에는 아무 일도 하지 않는다.
(function () {
  "use strict";
  const btn = document.getElementById("btnInstall"), help = document.getElementById("installHelp");
  const app = matchMedia("(display-mode: fullscreen)").matches && !document.fullscreenElement || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const web = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let ask = null;
  document.body.classList.toggle("app", app);
  if (!web) return;

  const saveVoices = () => navigator.serviceWorker.ready.then((r) => { if (r.active) r.active.postMessage({ type: "cache-voices", files: Object.values(window.VOICES || {}).map((v) => v.src) }); });
  if ("serviceWorker" in navigator) addEventListener("load", () => { navigator.serviceWorker.register("sw.js").then(() => { if (app) saveVoices(); }).catch((e) => console.warn("오프라인 저장을 쓸 수 없습니다:", e.message)); });

  if (!btn || app) return;
  btn.classList.remove("hidden");
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; });
  addEventListener("appinstalled", () => { btn.classList.add("hidden"); if (help) help.classList.add("hidden"); if ("serviceWorker" in navigator) saveVoices(); });
  btn.addEventListener("click", async () => {
    if (ask) { const a = ask; ask = null; a.prompt(); await a.userChoice; return; }
    if (!help) return;
    help.textContent = ios ? "아이폰·아이패드: Safari에서 공유 버튼을 누르고 '홈 화면에 추가'를 고르세요."
      : /Android/.test(navigator.userAgent) ? "안드로이드: Chrome 메뉴(⋮)에서 '홈 화면에 추가' 또는 '앱 설치'를 고르세요."
      : "PC: Chrome이나 Edge 주소창 오른쪽의 설치 아이콘을 누르세요.";
    help.classList.toggle("hidden");
  });
})();

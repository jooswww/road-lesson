/* 도로 위 참교육 - 입력, 화면 글자, 소리, 반복 실행 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const show = (id, on) => $(id).classList.toggle("hidden", !on);
  const setText = (el, t) => { if (el._t !== t) { el._t = t; el.textContent = t; } };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  let dead = false; const onDead = [];                           // 더 진행할 수 없을 때 소리와 진행을 멈추는 일들
  function fatal(msg) { if (msg) $("errText").textContent = msg; dead = true; for (const f of onDead) { try { f(); } catch (e) { console.error(e); } } for (const id of ["menu", "hud", "intro", "result", "fail", "pause", "ending", "toast"]) show(id, false); show("error", true); }
  $("btnReload").addEventListener("click", () => location.reload());

  if (!window.STORIES || !window.STORIES.length) { fatal("이야기 파일(stories.js)을 읽지 못했습니다. game 폴더의 파일이 모두 함께 있는지 확인해 주세요."); return; }
  let R = null;
  try { R = window.Render.create($("view")); } catch (e) { console.error(e); }
  if (!R) { fatal(); return; }
  const Sim = window.Sim, sim = Sim.create(window.STORIES), S = sim.state, DT = Sim.DT;
  const gang = () => S.behavior === "gang";

  // ------------------------------------------------------------------ 저장 (실패해도 게임은 동작)
  const KEY = "road-lesson-v1"; let save = { grades: {}, best: {}, muted: false, sub: "normal", view: "top", soft: false, ctrl: "slide", gas: true, lefty: false, vib: true, q: "auto", level: "hard" };
  // 예전 기록에 없는 설정은 기본값으로 채운다.
  const plain = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
  try { const d = JSON.parse(localStorage.getItem(KEY) || "null"); if (d && typeof d === "object") save = { grades: plain(d.grades), best: plain(d.best), muted: !!d.muted, sub: ["normal", "small", "off"].includes(d.sub) ? d.sub : "normal", view: d.view === "first" ? "first" : "top", soft: d.soft === true, ctrl: ["slide", "buttons", "tilt"].includes(d.ctrl) ? d.ctrl : "slide", gas: d.gas !== false, lefty: d.lefty === true, vib: d.vib !== false, q: ["auto", "high", "mid", "low"].includes(d.q) ? d.q : "auto", level: ["normal", "hard", "hell"].includes(d.level) ? d.level : "hard" }; } catch (e) { /* 저장을 못 쓰는 환경 */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 무시 */ } };

  // ------------------------------------------------------------------ 얼굴 그림
  const LOOK = {
    slowlane: { bg: "#ff9ec2", skin: "#ffd9b8", hair: "perm", hc: "#4a2b22", extra: "visor", lip: "#e2304a", cloth: "#b04fd0" },
    cutin: { bg: "#d8bd84", skin: "#f0bd90", hair: "bald", hc: "#333", extra: "stache", cloth: "#5e7a45" },
    shoulder: { bg: "#ffd58a", skin: "#ffdcb8", hair: "slick", hc: "#2b2420", extra: "glasses", cloth: "#2f5fa8", smirk: 1 },
    weave: { bg: "#ffe14a", skin: "#f6c79c", hair: "spike", hc: "#e04a1c", extra: "goggles", cloth: "#d42222" },
    drift: { bg: "#223a78", skin: "#bcdcff", hair: "bob", hc: "#262046", extra: "phone", cloth: "#58c47a" },
    stealth: { bg: "#15161f", skin: "#8f93a8", hair: "hat", hc: "#050508", extra: "mask", cloth: "#0b0b12" },
    tailgate: { bg: "#ff8152", skin: "#ff9d7c", hair: "flat", hc: "#1c1c1c", extra: "steam", cloth: "#7a1010" },
    cargo: { bg: "#8fb6da", skin: "#e8b284", hair: "cap", hc: "#2c67b4", extra: "beard", cloth: "#e08a1e" },
    brakecheck: { bg: "#c9a6ee", skin: "#f7dcc6", hair: "part", hc: "#3a2a55", extra: "note", cloth: "#4b2a78" },
    gang: { bg: "#3a0d12", skin: "#dda878", hair: "slick", hc: "#0c0c0c", extra: "shades", cloth: "#101014" },
    me: { bg: "#8fd0ff", skin: "#ffdcbc", hair: "short", hc: "#3a2a20", extra: "", cloth: "#1f66e8" },
    other: { bg: "#ffe9a6", skin: "#f8d2ae", hair: "short", hc: "#6a4a2c", extra: "", cloth: "#6aa35a" },
    minion: { bg: "#4a3a3c", skin: "#dcaa80", hair: "flat", hc: "#0c0c0c", extra: "shades", cloth: "#101014" }
  };
  function face(cv, key, mood) {   // mood: calm | angry | shock | soot
    const id = key + mood; if (cv._f === id) return; cv._f = id;
    const L = LOOK[key] || LOOK.other, g = cv.getContext("2d"), k = cv.width / 128; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 128, 128);
    const soot = mood === "soot", skin = L.skin, hc = L.hc, C = (c) => { g.fillStyle = c; }, W = (c, w) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; };
    const el = (x, y, a, b) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); }, ln = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
    C(soot ? "#c9c2b8" : L.bg); g.fillRect(0, 0, 128, 128);
    if (mood === "angry") { g.globalAlpha = 0.28; C("#fff"); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.beginPath(); g.moveTo(64, 66); g.lineTo(64 + Math.cos(a) * 120, 66 + Math.sin(a) * 120); g.lineTo(64 + Math.cos(a + 0.24) * 120, 66 + Math.sin(a + 0.24) * 120); g.fill(); } g.globalAlpha = 1; }
    C(soot ? "#26221f" : L.cloth); el(64, 130, 46, 28);
    if (L.hair === "perm") { C(hc); for (let i = 0; i < 11; i++) { const a = Math.PI * (0.88 + i / 10 * 1.24); el(64 + Math.cos(a) * 36, 58 + Math.sin(a) * 34, 15, 15); } }
    if (L.hair === "bob") { C(hc); el(64, 60, 43, 46); g.fillRect(21, 60, 86, 36); }
    C(skin); el(26, 70, 7, 10); el(102, 70, 7, 10); el(64, 68, 37, 41);
    if (mood === "angry" && !soot) { g.globalAlpha = 0.45; C("#ff3a20"); el(42, 82, 11, 7); el(86, 82, 11, 7); g.globalAlpha = 1; }
    C(hc);
    if (L.hair === "short" || L.hair === "part") { g.beginPath(); g.moveTo(26, 62); g.quadraticCurveTo(24, 20, 66, 22); g.quadraticCurveTo(106, 22, 102, 62); g.quadraticCurveTo(96, 44, L.hair === "part" ? 50 : 78, 42); g.quadraticCurveTo(42, 40, 26, 62); g.fill(); }
    if (L.hair === "slick") { g.beginPath(); g.moveTo(27, 58); g.quadraticCurveTo(28, 18, 66, 20); g.quadraticCurveTo(103, 18, 101, 58); g.quadraticCurveTo(94, 38, 64, 40); g.quadraticCurveTo(34, 38, 27, 58); g.fill(); W("rgba(255,255,255,.35)", 3); ln(44, 30, 58, 26); }
    if (L.hair === "flat") { g.fillRect(29, 24, 70, 20); g.fillRect(27, 36, 9, 26); g.fillRect(92, 36, 9, 26); }
    if (L.hair === "bald") { el(28, 60, 7, 14); el(100, 60, 7, 14); W(hc, 2.5); g.beginPath(); g.moveTo(46, 32); g.quadraticCurveTo(64, 14, 86, 34); g.stroke(); g.beginPath(); g.moveTo(44, 36); g.quadraticCurveTo(64, 20, 84, 38); g.stroke(); }
    if (L.hair === "spike") { g.beginPath(); g.moveTo(25, 58); for (let i = 0; i < 7; i++) { g.lineTo(26 + i * 12, 8 + (i % 2) * 6); g.lineTo(34 + i * 11, 36); } g.lineTo(103, 58); g.quadraticCurveTo(64, 34, 25, 58); g.fill(); }
    if (L.hair === "bob") { g.beginPath(); g.moveTo(27, 60); g.quadraticCurveTo(30, 28, 64, 28); g.quadraticCurveTo(98, 28, 101, 60); g.quadraticCurveTo(64, 46, 27, 60); g.fill(); }
    if (L.hair === "cap") { g.beginPath(); g.moveTo(25, 52); g.quadraticCurveTo(28, 14, 64, 14); g.quadraticCurveTo(100, 14, 103, 52); g.fill(); C(soot ? "#111" : "#1d4c8a"); g.fillRect(18, 48, 92, 8); }
    if (L.hair === "hat") { g.beginPath(); g.moveTo(32, 46); g.lineTo(38, 10); g.lineTo(90, 10); g.lineTo(96, 46); g.fill(); el(64, 47, 56, 7); }
    if (L.extra === "visor") { C(soot ? "#222" : "rgba(150,60,190,.92)"); g.beginPath(); g.moveTo(24, 50); g.quadraticCurveTo(64, 30, 104, 50); g.quadraticCurveTo(64, 46, 24, 50); g.fill(); g.beginPath(); g.moveTo(22, 51); g.quadraticCurveTo(64, 38, 106, 51); g.quadraticCurveTo(64, 62, 22, 51); g.fill(); }
    // 눈
    const shades = L.extra === "shades" && mood !== "shock", big = mood === "shock" || soot;
    if (!shades) { for (const x of [49, 79]) { C("#fff"); el(x, 68, big ? 11 : 9, big ? 12 : 8); C("#111"); el(x + (big ? 0 : (x < 64 ? 1.5 : -1.5)), 69, big ? 3.6 : 4.4, big ? 3.6 : 4.4); } }
    W(soot ? "#111" : (L.hair === "bald" ? "#3a3a3a" : L.hc), 5.5);
    if (mood === "angry") { ln(37, 52, 58, 61); ln(91, 52, 70, 61); } else if (big) { ln(38, 50, 56, 46); ln(90, 50, 72, 46); } else if (L.smirk) { ln(38, 55, 57, 55); ln(71, 52, 90, 48); } else { ln(38, 54, 57, 54); ln(71, 54, 90, 54); }
    if (shades || L.extra === "shades") { const y = shades ? 60 : 36; C("#08080c"); g.beginPath(); g.moveTo(34, y); g.lineTo(62, y); g.lineTo(58, y + 17); g.lineTo(39, y + 17); g.fill(); g.beginPath(); g.moveTo(66, y); g.lineTo(94, y); g.lineTo(89, y + 17); g.lineTo(70, y + 17); g.fill(); g.fillRect(58, y, 12, 4); W("rgba(255,255,255,.6)", 2.5); ln(42, y + 5, 49, y + 5); ln(74, y + 5, 81, y + 5); if (!soot) { W("#9c4a34", 3); ln(88, 80, 96, 94); } }
    if (L.extra === "glasses") { W("#1c1c1c", 3); for (const x of [49, 79]) { g.beginPath(); g.arc(x, 68, 13, 0, 7); g.stroke(); } ln(62, 67, 66, 67); }
    if (L.extra === "goggles") { C("#1a1a1a"); g.fillRect(25, 34, 78, 7); C(soot ? "#333" : "#48d6ff"); g.strokeStyle = "#1a1a1a"; g.lineWidth = 4; for (const x of [48, 80]) { g.beginPath(); g.ellipse(x, 37, 15, 10, 0, 0, 7); g.fill(); g.stroke(); } }
    // 입
    if (L.extra === "mask") { C(soot ? "#222" : "#0a0a12"); g.beginPath(); g.moveTo(27, 78); g.quadraticCurveTo(64, 72, 101, 78); g.quadraticCurveTo(94, 112, 64, 113); g.quadraticCurveTo(34, 112, 27, 78); g.fill(); }
    else if (mood === "angry") { C("#5a0f12"); g.beginPath(); g.moveTo(44, 96); g.quadraticCurveTo(64, 78, 84, 96); g.quadraticCurveTo(64, 104, 44, 96); g.fill(); C("#fff"); g.fillRect(53, 87.5, 22, 4.5); if (L.lip) { W(L.lip, 4); g.beginPath(); g.moveTo(44, 96); g.quadraticCurveTo(64, 78, 84, 96); g.quadraticCurveTo(64, 104, 44, 96); g.stroke(); } }
    else if (big) { C("#3c0c0e"); el(64, 94, 9, 11); }
    else { W(L.lip || "#8a3a30", 4); g.beginPath(); if (L.smirk) { g.moveTo(50, 93); g.quadraticCurveTo(70, 98, 82, 86); } else { g.moveTo(50, 92); g.quadraticCurveTo(64, 98, 78, 92); } g.stroke(); }
    if (L.extra === "stache") { C(soot ? "#111" : "#3a3230"); g.beginPath(); g.moveTo(64, 80); g.quadraticCurveTo(46, 78, 42, 90); g.quadraticCurveTo(56, 90, 64, 85); g.quadraticCurveTo(72, 90, 86, 90); g.quadraticCurveTo(82, 78, 64, 80); g.fill(); }
    if (L.extra === "beard") { g.globalAlpha = 0.35; C("#222"); g.beginPath(); g.moveTo(29, 80); g.quadraticCurveTo(64, 76, 99, 80); g.quadraticCurveTo(92, 110, 64, 110); g.quadraticCurveTo(36, 110, 29, 80); g.fill(); g.globalAlpha = 1; C("#f4f4ee"); g.fillRect(84, 96, 24, 4); }
    if (L.extra === "phone") { C("#111"); g.save(); g.translate(98, 104); g.rotate(-0.25); g.fillRect(-13, -22, 26, 44); C(soot ? "#333" : "#7fd4ff"); g.fillRect(-10, -18, 20, 34); g.restore(); }
    if (L.extra === "note") { C("#fdf6d8"); g.save(); g.translate(100, 106); g.rotate(0.15); g.fillRect(-15, -17, 30, 36); W("#999", 1.5); for (let i = 0; i < 4; i++) ln(-10, -9 + i * 7, 10, -9 + i * 7); g.restore(); }
    if (L.extra === "steam" && !soot) { C("rgba(255,255,255,.9)"); for (const s of [-1, 1]) { el(64 + s * 46, 58, 8, 7); el(64 + s * 54, 49, 6, 5); } }
    if (mood === "angry") { W("#e01818", 4); g.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.moveTo(108 + a * 3, 20 + b * 10); g.quadraticCurveTo(108 + a * 3, 20 + b * 3, 108 + a * 10, 20 + b * 3); } g.stroke(); }
    if (soot) { W("rgba(90,90,90,.75)", 4); for (const x of [40, 64, 88]) { g.beginPath(); g.moveTo(x, 20); g.quadraticCurveTo(x - 8, 12, x, 6); g.stroke(); } C("rgba(45,42,40,.6)"); for (const [x, y, a, b] of [[40, 86, 11, 6], [47, 91, 7, 5], [89, 80, 9, 7], [84, 87, 6, 4], [74, 44, 9, 4], [62, 104, 8, 4]]) el(x, y, a, b); el(70, 40, 10, 4); }
    if (mood === "shock") { C("#6cc6ff"); g.beginPath(); g.moveTo(102, 34); g.quadraticCurveTo(112, 50, 102, 54); g.quadraticCurveTo(92, 50, 102, 34); g.fill(); }
  }

  // ------------------------------------------------------------------ 소리
  const Snd = (() => {
    let ac = null, out, bed, fxg, dst, duckOn = false, eng, noiseBuf, wind, rain, beatT = 0, beat = 0, hornG = null;
    function start() {
      if (dead) return;
      if (ac) { if (ac.state !== "running" && ac.state !== "closed" && !document.hidden) ac.resume().catch(() => {}); return; }
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      try {
        ac = new A(); out = ac.createGain(); out.gain.value = save.muted ? 0 : 0.8; const comp = ac.createDynamicsCompressor(); out.connect(comp); comp.connect(ac.destination); bed = ac.createGain(); fxg = ac.createGain(); bed.connect(out); fxg.connect(out); dst = fxg; duckOn = false;
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        eng = { a: ac.createOscillator(), b: ac.createOscillator(), f: ac.createBiquadFilter(), g: ac.createGain() }; eng.a.type = "sawtooth"; eng.b.type = "square"; eng.f.type = "lowpass"; eng.g.gain.value = 0;
        eng.a.connect(eng.f); eng.b.connect(eng.f); eng.f.connect(eng.g); eng.g.connect(bed); eng.a.start(); eng.b.start();
        const loop = (freq, type) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(bed); s.start(); return g; };
        wind = loop(700, "bandpass"); rain = loop(2600, "highpass");
      } catch (e) { ac = null; }
    }
    function tone(type, f0, f1, t, vol, when) {
      if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), n = when || ac.currentTime; o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + t);
      g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.0001, n + t); o.connect(g); g.connect(dst); o.start(n); o.stop(n + t + 0.02);
    }
    function noise(type, f0, f1, t, vol, when) {
      if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), n = when || ac.currentTime; s.buffer = noiseBuf; f.type = type; f.frequency.setValueAtTime(f0, n); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), n + t);
      g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.0001, n + t); s.connect(f); f.connect(g); g.connect(dst); s.start(n, Math.random()); s.stop(n + t + 0.02);
    }
    function horn(f, t, vol) {
      if (!ac) return; const n = ac.currentTime, g = ac.createGain(), l = ac.createBiquadFilter(); l.type = "lowpass"; l.frequency.value = 2400; g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(vol, n + 0.02); g.gain.setValueAtTime(vol, n + t); g.gain.linearRampToValueAtTime(0.0001, n + t + 0.07);
      for (const k of [1, 1.26]) { const o = ac.createOscillator(); o.type = "sawtooth"; o.frequency.value = f * k; o.connect(l); o.start(n); o.stop(n + t + 0.1); } l.connect(g); g.connect(fxg);
    }
    let lastScrape = 0;
    const ev = {
      horn: () => horn(410, 0.32, 0.2), npchorn: () => { horn(300, 0.14, 0.13); setTimeout(() => horn(300, 0.3, 0.13), 200); }, civhorn: () => horn(520, 0.16, 0.05),
      hit: (e) => { const p = clamp(e.power / 18, 0.25, 1.2); noise("lowpass", 3800, 180, 0.28 + p * 0.15, 0.55 * p); tone("sine", 150, 38, 0.32, 0.75 * p); tone("square", 620, 190, 0.09, 0.12 * p); noise("highpass", 4200, 2500, 0.35, 0.14 * p); },
      civhit: () => { noise("lowpass", 2500, 200, 0.3, 0.4); tone("sine", 130, 45, 0.25, 0.5); setTimeout(() => horn(480, 0.4, 0.08), 180); },
      railhit: (e) => noise("bandpass", 2600, 900, 0.2, e.player ? 0.32 : 0.14), scrape: () => { const n = performance.now(); if (n - lastScrape > 90) { lastScrape = n; noise("bandpass", 3400, 2600, 0.12, 0.09); } },
      railbreak: () => { noise("lowpass", 6000, 200, 0.8, 0.8); tone("sawtooth", 300, 40, 0.6, 0.3); for (let i = 0; i < 5; i++) tone("triangle", 1500 + Math.random() * 1600, 500, 0.3, 0.09, ac && ac.currentTime + 0.05 + i * 0.07); },
      knockout: () => { noise("bandpass", 1500, 700, 0.8, 0.28); tone("sawtooth", 700, 180, 0.7, 0.09); }, falloff: () => tone("sine", 1300, 170, 2.6, 0.16),
      explode: (e) => { const k = e.size; noise("lowpass", 2400, 45, 2.4, 1.1 * k); tone("sine", 95, 22, 1.5, 1.1 * k); noise("highpass", 3000, 900, 0.5, 0.3 * k); if (ac) noise("lowpass", 900, 50, 1.5, 0.6 * k, ac.currentTime + 0.4); },
      broken: () => { noise("lowpass", 1200, 60, 1, 0.6); tone("sawtooth", 160, 30, 1, 0.25); }, chute: () => { noise("bandpass", 500, 1400, 0.4, 0.4); tone("sine", 520, 780, 0.25, 0.1); }, skid: (e) => noise("bandpass", 1500, 850, e.big ? 0.6 : 0.24, e.big ? 0.16 : 0.07),
      boxhit: () => { noise("lowpass", 1500, 200, 0.22, 0.5); tone("triangle", 220, 80, 0.15, 0.3); }, thud: () => tone("sine", 110, 50, 0.12, 0.2), throw: () => noise("bandpass", 700, 1700, 0.16, 0.1), trashhit: () => tone("triangle", 720, 300, 0.09, 0.2),
      warn: () => { tone("square", 880, 860, 0.09, 0.10); tone("square", 880, 860, 0.09, 0.10, ac.currentTime + 0.15); }, open: () => { tone("triangle", 660, 990, 0.14, 0.16); tone("triangle", 990, 1320, 0.16, 0.14, ac.currentTime + 0.1); }, dodge: () => noise("bandpass", 900, 2400, 0.22, 0.22), pit: () => { noise("lowpass", 3000, 200, 0.3, 0.5); noise("bandpass", 1500, 700, 0.9, 0.2); }, mirror: () => tone("triangle", 1500, 900, 0.05, 0.12), exhaust: (e) => { if (e.big && Math.random() < 0.12) noise("lowpass", 260, 90, 0.2, 0.25); },
      attack: (e) => { if (e.attack === "highbeam") tone("sine", 1800, 2600, 0.5, 0.05); else if (e.attack === "brakecheck") noise("bandpass", 1900, 900, 0.7, 0.24); },
      click: () => tone("sine", 880, 1200, 0.07, 0.13),
      line: (e) => { if (!ac) return; const base = { npc: [230, 300, 270, 340, 360, 130, 175, 150, 250, 105][S.stageIndex % 10], me: 210, other: 285 }[e.who] || 240, n = Math.min(9, Math.ceil(e.text.length / 4)); for (let i = 0; i < n; i++) tone(e.who === "me" ? "triangle" : "square", base * (0.85 + Math.random() * 0.45), base * 0.9, 0.06, e.who === "me" ? 0.09 : 0.04, ac.currentTime + i * 0.07); },
      phase: (e) => { if (!ac) return; const n = ac.currentTime; if (e.name === "rage") { tone("sawtooth", 90, 400, 0.5, 0.25); [0, 0.12, 0.24].forEach((d, i) => tone("square", [330, 415, 660][i], [330, 415, 660][i], 0.22, 0.12, n + 0.4 + d)); beatT = 0; } if (e.name === "result") [523, 659, 784, 1047].forEach((f, i) => tone("triangle", f, f, 0.36, 0.2, n + i * 0.13)); if (e.name === "fail") [300, 250, 190].forEach((f, i) => tone("triangle", f, f * 0.92, 0.34, 0.2, n + i * 0.24)); }
    };
    function update(active) {
      if (!ac || ac.state !== "running") return; const n = ac.currentTime, v = S.player.vz, drive = active && S.player.mode === "road" ? 1 : 0, set = (p, x) => p.setTargetAtTime(x, n, 0.06);
      const gear = v < 14 ? v / 14 : v < 26 ? 0.45 + (v - 14) / 22 : v < 40 ? 0.5 + (v - 26) / 26 : 0.6 + (v - 40) / 30, f = 48 + gear * 72 + (S.boosting ? 26 : 0);
      set(eng.a.frequency, f); set(eng.b.frequency, f * 0.502); set(eng.f.frequency, 260 + gear * 620 + (S.boosting ? 900 : 0)); set(eng.g.gain, drive * (0.055 + gear * 0.035 + (S.boosting ? 0.05 : 0)));
      set(wind.gain, active ? clamp((v - 15) / 40, 0, 1) * 0.055 : 0); set(rain.gain, active && S.story.time === "rain" ? 0.045 : 0);
      if (active && (S.phase === "rage" || S.phase === "argue") && !document.hidden) {   // 긴장감을 주는 짧은 반주
        dst = bed; const hot = S.phase === "rage", sp = hot ? 0.105 : 0.17; if (beatT < n) beatT = n + 0.03;
        while (beatT < n + 0.14) { const k = beat % 16, bar = Math.floor(beat / 16) % 4, root = [55, 55, 65.4, 49][bar]; if (hot || k % 2 === 0) tone("sawtooth", root * [1, 1, 2, 1, 1, 1.5, 1, 2][k % 8], root, 0.09, hot ? 0.075 : 0.035, beatT); if (hot) { if (k % 4 === 0) tone("sine", 120, 40, 0.13, 0.34, beatT); if (k % 8 === 4) noise("highpass", 1800, 1400, 0.11, 0.12, beatT); if (k % 2) noise("highpass", 7000, 6000, 0.03, 0.035, beatT); } beat++; beatT += sp; }
        dst = fxg;
      }
    }
    function duck(on) { if (!ac || on === duckOn) return; duckOn = on; bed.gain.setTargetAtTime(on ? 0.16 : 1, ac.currentTime, on ? 0.04 : 0.18); fxg.gain.setTargetAtTime(on ? 0.5 : 1, ac.currentTime, on ? 0.04 : 0.18); }
    return { start, update, duck, levels: () => (ac ? { bed: +bed.gain.value.toFixed(3), fx: +fxg.gain.value.toFixed(3), state: ac.state } : null), play: (e) => { if (ac && ev[e.type]) ev[e.type](e); }, mute(m) { if (ac) out.gain.setTargetAtTime(m ? 0 : 0.8, ac.currentTime, 0.02); }, suspend(h) { if (ac && (h || !dead)) (h ? ac.suspend() : ac.resume()).catch(() => {}); } };
  })();

  // ------------------------------------------------------------------ 음성 (파일이 없거나 재생에 실패해도 게임은 그대로 진행)
  const Voice = (() => {
    // 소리는 하나의 Audio로만 낸다. 아이폰은 화면을 누른 순간에 재생해 본 Audio만 나중에 스스로 소리를 낼 수 있다. warm은 미리 받아 두기만 한다.
    const list = () => window.VOICES || {}, warm = new Map(), bad = new Set(), able = typeof Audio !== "undefined", el = able ? new Audio() : null;
    let cur = null, held = false, open = false, turn = 0;         // cur = 지금 말하는 대사 { key, e }
    const silent = () => { const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); }; w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true); b.fill(128, 44); return "data:audio/wav;base64," + btoa(String.fromCharCode(...b)); };
    if (el) {
      el.preload = "auto";
      el.addEventListener("ended", () => { if (cur && !held) cur = null; });
      el.addEventListener("error", () => { if (cur) { bad.add(cur.key); fail(); } });
    }
    window.addEventListener("online", () => bad.clear());   // 인터넷이 끊겨 실패한 음성은 다시 시도한다
    function fail() { const c = cur; stop(); if (c && c.e && S.line && S.line.key === c.key) Snd.play(c.e); }   // 음성을 못 내면 대체 효과음
    // 사용자가 처음 누른 순간에 소리 없는 파일을 재생해 잠금을 푼다.
    function unlock() {
      if (!el || open || dead) return; if (cur) { if (!held) go(); return; }
      turn++; el.muted = false; el.src = silent();
      try { const p = el.play(); if (p && p.then) p.then(() => { open = true; }, () => { /* 다음에 누를 때 다시 */ }); else open = true; } catch (x) { /* 다음에 누를 때 다시 */ }
    }
    function stop() { turn++; cur = null; held = false; if (el && !el.paused) { try { el.pause(); } catch (x) { /* 무시 */ } } }
    function go() {
      const id = turn;
      try { const p = el.play(); if (p && p.then) p.then(() => { open = true; }, (x) => { if (id !== turn || held || !cur) return; if (x && x.name === "AbortError") return; fail(); }); } catch (x) { fail(); }
    }
    function play(key, e) {
      stop(); const v = list()[key]; if (!el || dead || !v || !v.src || bad.has(key)) return false;
      cur = { key, e }; el.muted = save.muted; el.volume = 1; el.src = v.src;
      if (paused || document.hidden) held = true; else go();
      return true;
    }
    function hold(h) { if (!cur || held === h) return; held = h; if (h) el.pause(); else go(); }
    function preload(keys) { for (const k of keys) { const v = list()[k]; if (!able || !v || !v.src || warm.has(k)) continue; const a = new Audio(); a.preload = "auto"; a.src = v.src; warm.set(k, a); if (warm.size > 8) warm.delete(warm.keys().next().value); } }
    return { play, stop, hold, unlock, preload, mute() { if (el) el.muted = save.muted; }, on: () => !!cur && !el.paused && !el.ended && !save.muted, info: () => ({ key: cur ? cur.key : "", playing: !!cur && !el.paused, time: cur ? el.currentTime : 0, dur: cur ? el.duration : 0, muted: el ? el.muted : save.muted, held, open }) };
  })();
  function preloadNext() {                                       // 곧 나올 대사를 미리 읽어 둔다
    const id = S.story.id, k = S.lineIndex + 1;
    if (S.phase === "intro") Voice.preload([id + "_provoke_0", id + "_provoke_1"]);
    else if (S.phase === "provoke") Voice.preload([id + "_provoke_" + k, id + "_argue_0"]);
    else if (S.phase === "argue") Voice.preload([id + "_argue_" + k, id + "_rage_0"]);
    else if (S.phase === "rage") Voice.preload([id + "_hit_" + (S.hitLine % Math.max(1, (S.story.hit || []).length)), id + "_fall_0"]);
  }

  // ------------------------------------------------------------------ 입력
  const keys = {}, touch = {}; let nextTap = false, hornTap = false, mirrorTap = false, paused = false, menu = true, auto = false, frozen = false;
  const coarse = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches); let touchUi = coarse; if (coarse) document.body.classList.add("touch");
  const MAP = { KeyW: "accel", ArrowUp: "accel", KeyS: "brake", ArrowDown: "brake", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", ShiftLeft: "boost", ShiftRight: "boost", Space: "boost" };
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return; Snd.start();
    const k = MAP[e.code];
    if (k) { keys[k] = true; if (k === "left" || k === "right") setDev("key"); if (document.activeElement && document.activeElement !== document.body && !menu && S.phase !== "result" && !paused) document.activeElement.blur(); if (!menu && !paused && S.phase !== "result" && S.phase !== "fail" && S.phase !== "intro") e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.code === "KeyH") { if (!paused) hornTap = true; }
    else if (e.code === "KeyM") toggleMute();
    else if (e.code === "KeyT") cycleSub();
    else if (e.code === "KeyV") toggleView();
    else if (e.code === "KeyN") { if (!paused) mirrorTap = true; }
    else if (e.code === "KeyP" || e.code === "Escape") togglePause();
    else if (e.code === "KeyR" && !menu) { if (S.phase === "fall" || (S.phase === "rage" && S.npc.mode !== "road")) return; if (paused) togglePause(); if (S.phase === "fail" || S.phase === "rage") doRetry(); else if ($("ending").classList.contains("hidden")) begin(S.stageIndex + 1); }
    else if (e.code === "Enter" || e.code === "NumpadEnter") {
      if (document.activeElement && document.activeElement.tagName === "BUTTON") return;   // 버튼이 스스로 처리
      e.preventDefault(); if (menu) $("btnStart").click(); else if (paused) togglePause(); else if (!$("ending").classList.contains("hidden")) toMenu(); else if (S.phase === "result") $("btnGo").click(); else if (S.phase === "fail") doRetry(); else nextTap = true;
    }
  });
  window.addEventListener("keyup", (e) => { const k = MAP[e.code]; if (k) keys[k] = false; });
  function release() { hornTap = nextTap = mirrorTap = false; mouse.l = mouse.r = false; mouse.boost = 0; fingers.clear(); held.clear(); stickOff(); for (const k in keys) keys[k] = false; for (const k in touch) touch[k] = false; document.querySelectorAll("#touch .on").forEach((b) => b.classList.remove("on")); }
  const autoPause = () => { release(); if (!menu && !paused && !frozen && !auto && ["provoke", "argue", "rage", "fall"].includes(S.phase)) togglePause(); };
  window.addEventListener("blur", autoPause);
  // 소리 잠금은 브라우저마다 다른 순간에 풀린다(아이폰은 손을 뗄 때).
  for (const t of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) window.addEventListener(t, () => { Snd.start(); Voice.unlock(); }, { capture: true, passive: true });
  // 마우스: 위치 = 가고 싶은 방향, 왼쪽 = 가속, 오른쪽 = 감속, 휠 위로 = 부스터, 휠 클릭 = 경적.
  // 좌우 조향은 마지막에 쓴 장치를 따른다. 마우스를 실제로 움직이거나 누르기 전에는 키보드 조작에 끼어들지 않는다.
  const mouse = { x: 0, y: 0, l: false, r: false, boost: 0, far: 0, seen: false, ui: false }, view = $("view"); let dev = "key";
  function setDev(d) { if (dev === d) return; dev = d; mouse.far = 0; document.body.classList.toggle("mouse", d === "mouse"); }
  const playing = () => !menu && !paused && S.phase !== "intro" && S.phase !== "result" && S.phase !== "fail";
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    if (mouse.seen) mouse.far = Math.min(99, mouse.far + Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y)); mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true;
    mouse.ui = !!(e.target && e.target.closest && e.target.closest("#tools, #mirrorBtn"));   // 버튼을 누르러 갈 때는 차가 따라가지 않는다
    if (mouse.l && !(e.buttons & 1)) mouse.l = false; if (mouse.r && !(e.buttons & 2)) mouse.r = false;
    if (dev !== "mouse" && mouse.far > 24 && playing() && !keys.left && !keys.right) setDev("mouse");
  });
  setInterval(() => { mouse.far *= 0.4; }, 250);
  $("mirrorBtn").addEventListener("pointerdown", (e) => { e.preventDefault(); if (playing()) mirrorTap = true; });
  view.addEventListener("pointerdown", (e) => {
    if (menu || paused) return;
    if (e.pointerType !== "mouse") { nextTap = true; return; }
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; press(e); try { view.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
  });
  // 한 버튼을 누른 채 다른 버튼을 누르면 pointerdown이 오지 않으므로 mousedown으로도 받는다.
  function press(e) { if (!playing()) return; if (S.phase === "fall") nextTap = true; setDev("mouse"); if (e.button === 0) mouse.l = true; else if (e.button === 2) mouse.r = true; }
  let hasTouch = 0; view.addEventListener("touchstart", () => { hasTouch = performance.now(); }, { passive: true });
  view.addEventListener("mousedown", (e) => { e.preventDefault(); if (menu || paused || performance.now() - hasTouch < 900) return; press(e); if (e.button === 1 && playing()) hornTap = true; });
  window.addEventListener("mouseup", (e) => { if (e.button === 0) mouse.l = false; else if (e.button === 2) mouse.r = false; });
  view.addEventListener("contextmenu", (e) => e.preventDefault());
  view.addEventListener("wheel", (e) => { e.preventDefault(); if (playing() && e.deltaY < 0) { mouse.boost = Math.min(1.8, mouse.boost + 0.8); setDev("mouse"); } else if (e.deltaY > 0) mouse.boost = 0; }, { passive: false });
  $("intro").addEventListener("click", (e) => { if (!e.target.closest("button")) nextTap = true; });
  // 터치 조향 1) 슬라이드 핸들: 손가락을 댄 자리가 가운데가 된다. 옆으로 민 만큼 꺾고, 아래로 당기면 감속, 위로 밀면 부스터.
  const slide = $("slide"), base = $("base"), knob = $("knob"), stick = { id: null, ox: 0, oy: 0, x: 0, brake: false, boost: false }, REACH = 62, PULL = 46;
  function stickDraw(dy) { knob.style.transform = "translate(" + (stick.x * REACH).toFixed(1) + "px," + clamp(dy || 0, -34, 34).toFixed(1) + "px)"; base.classList.toggle("brake", stick.brake); base.classList.toggle("boost", stick.boost); }
  function stickOff() { stick.id = null; stick.x = 0; stick.brake = stick.boost = false; base.classList.remove("live"); base.style.left = base.style.top = ""; stickDraw(0); }
  slide.addEventListener("pointerdown", (e) => {
    e.preventDefault(); if (stick.id !== null || !playing()) return; setDev("key"); const r = slide.getBoundingClientRect(); stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
    base.classList.add("live"); base.style.left = (e.clientX - r.left).toFixed(0) + "px"; base.style.top = (e.clientY - r.top).toFixed(0) + "px"; slide.classList.add("used"); stickDraw(0); try { slide.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
  });
  slide.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stick.id) return;
    const dx = e.clientX - stick.ox; if (Math.abs(dx) > REACH) stick.ox = e.clientX - Math.sign(dx) * REACH;   // 끝까지 민 뒤에는 가운데가 따라와 반대로 바로 꺾을 수 있다
    let dy = e.clientY - stick.oy; if (Math.abs(dy) > PULL + 16) { stick.oy = e.clientY - Math.sign(dy) * (PULL + 16); dy = Math.sign(dy) * (PULL + 16); }
    stick.x = clamp((e.clientX - stick.ox) / REACH, -1, 1); stick.brake = dy > (stick.brake ? PULL - 14 : PULL); stick.boost = dy < -(stick.boost ? PULL - 14 : PULL); stickDraw(dy);
  });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) slide.addEventListener(t, (e) => { if (e.pointerId === stick.id) stickOff(); });
  // 2) 좌우 버튼: 손가락이 ◀ 와 ▶ 사이를 미끄러져도 따라 바뀐다.
  const btnL = document.querySelector('[data-k="left"]'), btnR = document.querySelector('[data-k="right"]'), pad = btnL.parentElement, fingers = new Map();
  function steerTouch() { const v = [...fingers.values()]; touch.left = v.includes("left"); touch.right = v.includes("right"); btnL.classList.toggle("on", touch.left); btnR.classList.toggle("on", touch.right); }
  const sideOf = (e) => (e.clientX < (btnL.getBoundingClientRect().right + btnR.getBoundingClientRect().left) / 2 ? "left" : "right");
  pad.addEventListener("pointerdown", (e) => { e.preventDefault(); setDev("key"); try { pad.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ } fingers.set(e.pointerId, sideOf(e)); steerTouch(); });
  pad.addEventListener("pointermove", (e) => { if (fingers.has(e.pointerId)) { fingers.set(e.pointerId, sideOf(e)); steerTouch(); } });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) pad.addEventListener(t, (e) => { if (fingers.delete(e.pointerId)) steerTouch(); });
  // 3) 기울이기: 시작할 때 잡고 있던 각도를 가운데로 삼는다. 권한이 없거나 센서가 없으면 슬라이드 핸들로 돌아간다.
  const Tilt = (() => {
    let on = false, busy = false, zero = null, ang = 0, got = false;
    const rot = () => (window.screen && screen.orientation && typeof screen.orientation.angle === "number" ? screen.orientation.angle : +window.orientation || 0);
    function read(e) { if (e.beta === null || e.gamma === null || e.beta === undefined) return; got = true; const a = Sim.tiltAngle(e.beta, e.gamma, rot()); if (zero === null) { zero = a; ang = a; } else ang += (a - ang) * 0.5; }
    function stop() { on = false; got = false; window.removeEventListener("deviceorientation", read); }
    function fail(why) { stop(); if (save.ctrl !== "tilt") return; save.ctrl = "slide"; store(); drawSettings(); toast(why + " 슬라이드 핸들로 바꿨습니다.", 2600); }
    async function start() {
      if (on || busy) return; busy = true; const D = window.DeviceOrientationEvent;
      try {
        if (!D) { fail("기울기 센서가 없어"); return; }
        if (typeof D.requestPermission === "function") { let r = ""; try { r = await D.requestPermission(); } catch (e) { r = "denied"; } if (r !== "granted") { fail("기울기 사용이 허용되지 않아"); return; } }
        on = true; zero = null; got = false; window.addEventListener("deviceorientation", read);
        setTimeout(() => { if (on && !got && !document.hidden) fail("기울기 센서가 응답하지 않아"); }, 1500);
      } finally { busy = false; }
    }
    return { start, stop, center() { zero = null; }, steer: () => (on && zero !== null ? Sim.tiltSteer(ang - zero) : 0), info: () => ({ on, zero, ang }) };
  })();
  $("btnCenter").addEventListener("pointerdown", (e) => { e.preventDefault(); Tilt.center(); toast("지금 각도를 가운데로 맞췄습니다"); });
  // 페달: 같은 버튼을 두 손가락으로 눌렀다 하나만 떼도 계속 눌린 상태로 둔다.
  const held = new Map();
  document.querySelectorAll("#pedals button").forEach((b) => {
    const k = b.dataset.k;
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); held.set(e.pointerId, k); b.classList.add("on"); if (k === "horn") { if (!paused) hornTap = true; buzz(12); } else touch[k] = true; try { b.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ } });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(t, (e) => { if (!held.delete(e.pointerId)) return; if (![...held.values()].includes(k)) { touch[k] = false; b.classList.remove("on"); } });
  });
  // 놓는 신호를 놓쳐도 화면에 손가락이 하나도 없으면 모두 뗀 것으로 본다.
  for (const t of ["touchend", "touchcancel"]) window.addEventListener(t, (e) => { if (e.touches.length) return; fingers.clear(); held.clear(); stickOff(); for (const k in touch) touch[k] = false; document.querySelectorAll("#touch .on").forEach((b) => b.classList.remove("on")); }, { passive: true });
  $("sub").addEventListener("pointerdown", (e) => { e.preventDefault(); if (!menu && !paused) nextTap = true; });
  // 게임 화면에서만 길게 누르기 메뉴, 확대, 당겨서 새로고침을 막는다. 메뉴와 카드의 스크롤은 그대로 둔다.
  $("hud").addEventListener("contextmenu", (e) => e.preventDefault());
  for (const el of [view, $("hud")]) el.addEventListener("touchmove", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  for (const t of ["gesturestart", "dblclick"]) window.addEventListener(t, (e) => { if (!menu && !paused) e.preventDefault(); }, { passive: false });
  window.addEventListener("touchstart", () => { if (touchUi) return; touchUi = true; document.body.classList.add("touch"); layout(); }, { passive: true });
  const gasOn = () => touchUi && save.gas;
  function buzz(p) { if (save.vib && touchUi && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* 무시 */ } } }
  const wheelX = () => (mouse.x - window.innerWidth / 2) / Math.min(window.innerWidth / 2, 460);
  function readInput() {
    if (auto) return sim.autopilot();
    const h = (k) => keys[k] || touch[k], o = { steer: (h("right") ? 1 : 0) - (h("left") ? 1 : 0), accel: h("accel") || mouse.l, brake: h("brake") || mouse.r || stick.brake, boost: h("boost") || mouse.boost > 0 || stick.boost, horn: hornTap, next: nextTap, mirror: mirrorTap };
    if (!o.steer && touchUi) { if (stick.id !== null) o.steer = Sim.slideSteer(stick.x); else if (save.ctrl === "tilt" && dev !== "mouse") o.steer = Tilt.steer(); }
    if (!o.accel && gasOn()) o.accel = Sim.autoGas(S, o.brake);
    if (mouse.boost > 0) mouse.boost -= DT;
    if (dev === "mouse" && playing() && !o.steer && !mouse.ui) {
      if (R.isFirst()) o.steer = Sim.wheelSteer(wheelX()); else { const q = R.pick(mouse.x, mouse.y); if (q) o.aimX = q.x; }
    }
    hornTap = nextTap = mirrorTap = false; return o;
  }

  // ------------------------------------------------------------------ 화면 전환
  const click = (id, f) => $(id).addEventListener("click", (e) => { e.currentTarget.blur(); Snd.start(); Snd.play({ type: "click" }); f(); });
  let banner = 0, shownPhase = "", guided = false, guideT = 0;
  function begin(n) { if (dead) return; Voice.stop(); if (save.ctrl === "tilt" && touchUi) { Tilt.center(); Tilt.start(); } menu = false; S.menu = false; paused = false; show("menu", false); show("ending", false); show("pause", false); release(); hornTap = nextTap = false; clearPops(); sim.startStage(n); R.reset(); shownPhase = ""; syncUi(); lockZoom(); }
  function toMenu() { Voice.stop(); menu = true; S.menu = true; paused = false; for (const id of ["ending", "pause", "result", "fail", "intro", "hud"]) show(id, false); clearPops(); sim.startStage(Math.min(window.STORIES.length, S.stageIndex + 1)); drawMenu(); show("menu", true); R.reset(); lockZoom(); }
  function doRetry() { if (!sim.retry()) return; Voice.stop(); clearPops(); R.reset(); }
  function togglePause() { if (menu || S.phase === "result" || S.phase === "fail") return; paused = !paused; dirty = true; show("pause", paused); release(); if (!paused && save.ctrl === "tilt" && touchUi) { Tilt.center(); Tilt.start(); } lockZoom(); Voice.hold(paused); Snd.duck(Voice.on()); }
  function toggleMute() { save.muted = !save.muted; Snd.mute(save.muted); Voice.mute(); $("waves").style.display = save.muted ? "none" : ""; store(); }
  // 설정: 자막, 시점, 눈부심
  const SUB = { normal: "보통", small: "작게", off: "끄기" };
  const CTRL = { slide: "슬라이드 핸들", buttons: "좌우 버튼", tilt: "기울이기" }, QN = { auto: "자동", high: "높음", mid: "보통", low: "낮음" }, LV = { normal: "보통", hard: "어려움", hell: "매운맛" }, onOff = (v) => (v ? "켬" : "끔");
  const LABEL = { level: () => "난이도: " + LV[save.level], sub: () => "자막: " + SUB[save.sub], view: () => "시점: " + (save.view === "first" ? "1인칭" : "위에서"), soft: () => "눈부심 약하게: " + onOff(save.soft), ctrl: () => "조작: " + CTRL[save.ctrl], gas: () => "자동 가속: " + onOff(save.gas), lefty: () => "버튼 위치: " + (save.lefty ? "왼손잡이" : "오른손잡이"), vib: () => "진동: " + onOff(save.vib), q: () => "화질: " + QN[save.q], full: () => "전체 화면: " + onOff(!!fullEl()) };
  const fullEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function drawSettings() {
    dirty = true; sim.setLevel(save.level);
    const B = document.body; B.dataset.sub = save.sub; B.dataset.ctrl = save.ctrl; B.classList.toggle("lefty", save.lefty); B.classList.toggle("gas", save.gas); R.opt.view = save.view; R.opt.soft = save.soft; R.opt.lefty = save.lefty; R.opt.gas = save.gas;
    document.querySelectorAll("[data-set]").forEach((b) => setText(b, LABEL[b.dataset.set]()));
    setText($("subMark"), save.sub === "normal" ? "가" : save.sub === "small" ? "가" : "X"); $("subMark").style.fontSize = save.sub === "small" ? "13px" : "19px";
    setText($("viewMark"), save.view === "first" ? "1인칭" : "위");
  }
  let note = 0; function toast(t, ms) { const e = $("toast"); e.textContent = t; e.classList.toggle("wide", menu || paused || !!ms); show("toast", true); clearTimeout(note); note = setTimeout(() => show("toast", false), ms || 1300); }
  function cycleSub() { save.sub = { normal: "small", small: "off", off: "normal" }[save.sub]; store(); drawSettings(); if (!menu && !paused) toast("자막 " + SUB[save.sub]); }
  function setView(v) { save.view = v === "first" ? "first" : "top"; store(); drawSettings(); R.cam.snap = true; if (!menu && !paused) toast(save.view === "first" ? "1인칭" : "위에서 보기"); return save.view; }
  function toggleView() { setView(save.view === "first" ? "top" : "first"); }
  function toggleSoft() { save.soft = !save.soft; store(); drawSettings(); }
  const flip = (k) => () => { save[k] = !save[k]; store(); drawSettings(); };
  function cycleCtrl() { save.ctrl = { slide: "buttons", buttons: "tilt", tilt: "slide" }[save.ctrl]; release(); store(); drawSettings(); if (save.ctrl === "tilt") { Tilt.center(); Tilt.start(); } else Tilt.stop(); }
  function cycleQ() { save.q = { auto: "high", high: "mid", mid: "low", low: "auto" }[save.q]; store(); drawSettings(); quality(true); }
  function toggleFull() { const D = document, E = D.documentElement; try { const p = fullEl() ? (D.exitFullscreen || D.webkitExitFullscreen).call(D) : (E.requestFullscreen || E.webkitRequestFullscreen).call(E, { navigationUI: "hide" }); if (p && p.catch) p.catch(() => toast("이 기기에서는 전체 화면을 쓸 수 없습니다")); } catch (e) { toast("이 기기에서는 전체 화면을 쓸 수 없습니다"); } }
  function cycleLevel() { save.level = { normal: "hard", hard: "hell", hell: "normal" }[save.level]; store(); drawSettings(); }
  const SETS = { level: cycleLevel, sub: cycleSub, view: toggleView, soft: toggleSoft, ctrl: cycleCtrl, gas: flip("gas"), lefty: flip("lefty"), vib: () => { flip("vib")(); buzz(40); }, q: cycleQ, full: toggleFull };
  document.querySelectorAll("[data-set]").forEach((b) => b.addEventListener("click", () => { b.blur(); Snd.start(); Snd.play({ type: "click" }); SETS[b.dataset.set](); dirty = true; }));
  for (const t of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(t, () => { drawSettings(); layout(); });
  if (!(document.fullscreenEnabled || document.webkitFullscreenEnabled)) document.querySelectorAll('[data-set="full"]').forEach((b) => b.classList.add("hidden"));
  if (!navigator.vibrate) document.querySelectorAll('[data-set="vib"]').forEach((b) => b.classList.add("hidden"));

  // ------------------------------------------------------------------ 화질, 화면 배치, 화면 꺼짐 방지
  const STEPS = [[0, 1], [0, 0.85], [1, 0.9], [1, 0.75], [2, 0.8], [2, 0.65], [2, 0.5]], FIXED = { high: 0, mid: 2, low: 4 };   // [화질 단계, 해상도 배율]
  let gov = Sim.governor(coarse ? 2 : 0, STEPS.length), qNow = -1, dirty = true;
  function quality(force) { const n = save.q === "auto" ? gov.level : FIXED[save.q]; if (n === qNow && !force) return; qNow = n; R.setQuality(STEPS[n][0], STEPS[n][1]); gov.reset(); dirty = true; }
  let land = false, gEnd = 0;
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, was = land, c = getComputedStyle($("safe")); land = touchUi && w > h; document.body.classList.toggle("land", land);
    R.opt.inL = parseFloat(c.paddingLeft) || 0; R.opt.inR = parseFloat(c.paddingRight) || 0; R.opt.touch = touchUi; dirty = true;
    if (was !== land) { release(); setTimeout(() => Tilt.center(), 350); }
  }
  window.addEventListener("resize", layout); window.addEventListener("orientationchange", () => { release(); setTimeout(layout, 60); setTimeout(layout, 350); });
  const measure = () => { gEnd = $("gauges").getBoundingClientRect().bottom + 6; }; if (window.ResizeObserver) { const ro = new ResizeObserver(measure); ro.observe($("gauges")); ro.observe($("top")); }
  // 메뉴에서는 확대할 수 있고, 운전할 때는 확대된 화면을 원래대로 돌린다.
  function lockZoom() { const m = document.querySelector('meta[name="viewport"]'), v = "width=device-width, initial-scale=1, viewport-fit=cover" + (menu || paused ? "" : ", maximum-scale=1"); if (m.content !== v) m.content = v; }
  let lock = null, lockT = 0;
  function wake() {
    if (!navigator.wakeLock) return; const want = !menu && !paused && !dead && !document.hidden && $("ending").classList.contains("hidden"), now = performance.now();
    if (want && !lock && now > lockT) { lockT = now + 10000; navigator.wakeLock.request("screen").then((l) => { lock = l; lockT = 0; l.addEventListener("release", () => { if (lock === l) lock = null; }); }).catch(() => { /* 배터리 절약 등으로 거절될 수 있다 */ }); }
    else if (!want && lock) { const l = lock; lock = null; l.release().catch(() => {}); }
  }
  setInterval(wake, 500);
  function firstOpen() { for (let i = 0; i < window.STORIES.length; i++) if (!save.grades[window.STORIES[i].id]) return i + 1; return 1; }
  function drawMenu() {
    const box = $("stages"); box.textContent = "";
    window.STORIES.forEach((s, i) => { const b = document.createElement("button"), c = document.createElement("canvas"); c.width = c.height = 128; face(c, s.behavior, save.grades[s.id] ? "soot" : "angry"); b.append(c, document.createTextNode((i + 1) + ". " + s.nickname)); if (save.grades[s.id]) { const g = document.createElement("em"); g.textContent = save.grades[s.id]; b.append(g); } b.addEventListener("click", () => { Snd.start(); Snd.play({ type: "click" }); b.blur(); begin(i + 1); }); box.append(b); });
    const n = firstOpen(); $("btnStart").textContent = n > 1 ? n + "번부터 이어 하기" : "시작하기";
  }
  click("btnStart", () => begin(firstOpen())); click("btnNext", () => { nextTap = true; }); click("btnRetry", doRetry); click("btnAgain", () => begin(S.stageIndex + 1)); click("btnResume", togglePause); click("btnRestart", () => begin(S.stageIndex + 1)); click("btnPause", togglePause); click("btnMute", toggleMute); click("btnSub", cycleSub); click("btnView", toggleView);
  for (let i = 1; i <= 5; i++) click("btnMenu" + i, toMenu);
  const left = () => window.STORIES.findIndex((s) => !save.grades[s.id]);   // 아직 끝내지 못한 상대
  let endNow = false;   // 이번 결과로 10명을 모두 끝냈는가
  click("btnGo", () => { if (!endNow && S.stageIndex + 1 < window.STORIES.length) begin(S.stageIndex + 2); else if (left() >= 0) begin(left() + 1); else { show("result", false); show("hud", false); const b = $("endText"); b.textContent = ""; (window.ENDING || []).forEach((t) => { const p = document.createElement("p"); p.textContent = t; b.append(p); }); show("ending", true); } });

  const paras = (el, arr) => { el.textContent = ""; (arr || []).forEach((t) => { const p = document.createElement("p"); p.textContent = t; el.append(p); }); };
  function syncUi() {   // 단계가 바뀔 때만 실행
    if (menu || (shownPhase === S.phase && S.phase !== "intro")) return;
    const st = S.story, ph = S.phase; if (shownPhase !== ph) { if (ph === "intro" || ph === "result" || ph === "fail") Voice.stop(); if (ph === "provoke" && !guided) { guided = true; guideT = 14; } } shownPhase = ph; preloadNext();
    show("hud", ph !== "intro" && ph !== "result"); show("intro", ph === "intro"); show("result", ph === "result"); if (ph !== "fail") show("fail", false);
    if (ph === "intro") {
      face($("intro").querySelector("canvas"), st.behavior, "calm"); setText($("inTitle"), S.stageIndex + 1 + ". " + st.title); setText($("inPlace"), st.nickname + "  |  " + st.place);
      const ik = S.stageIndex + ":" + S.introIndex; if ($("introText")._k !== ik) { $("introText")._k = ik; paras($("introText"), st.intro.slice(0, S.introIndex + 1)); } setText($("btnNext"), S.introIndex + 1 < st.intro.length ? "다음" : "출발");
    } else { setText($("stName"), S.stageIndex + 1 + ". " + st.nickname); setText($("stPlace"), st.title); setText($("name"), st.nickname); }
    if (ph === "rage") { const b = $("banner"); b.classList.remove("go"); void b.offsetWidth; b.classList.add("go"); clearTimeout(banner); banner = setTimeout(() => b.classList.remove("go"), 1800); } else $("banner").classList.remove("go");
    if (ph === "fail") { setText($("faTitle"), S.failReason === "fall" ? "내가 떨어져 버렸다!" : "내 차가 먼저 멈췄다!"); setText($("faText"), S.failReason === "fall" ? "부서진 가드레일을 조심하세요. 분노는 그대로 남아 있으니 바로 다시 갈 수 있습니다." : "상대가 빨간 자리로 공격하면 피하고, 빈틈이 보일 때 들이받으세요. 분노는 그대로 남아 있습니다."); }
    if (ph === "result") {
      const r = S.result, rank = "CBAS", wasLeft = left() >= 0; if (!save.grades[st.id] || rank.indexOf(r.grade) > rank.indexOf(save.grades[st.id])) save.grades[st.id] = r.grade; save.best[st.id] = Math.max(save.best[st.id] || 0, r.total); store();
      face($("result").querySelector("canvas"), st.behavior, "soot"); setText($("reSub"), st.nickname + " 참교육 완료"); setText($("reTitle"), st.title); setText($("grade"), r.grade); paras($("epi"), st.epilogue); setText($("news"), st.news);
      const rows = [["참교육 성공", r.base], ["빠른 해결 (" + r.time.toFixed(1) + "초)", r.timeBonus], ["내 차 상태", r.hpBonus], ["충돌 콤보", r.combo]]; if (r.civ) rows.push(["일반 차량 충돌 " + S.civHits + "회", r.civ]); if (r.fail) rows.push(["재도전 " + S.fails + "회", r.fail]); rows.push(["합계", r.total]);
      const tb = $("score"); tb.textContent = ""; rows.forEach((w, i) => { const tr = document.createElement("tr"); if (i === rows.length - 1) tr.className = "sum"; for (const v of w) { const td = document.createElement("td"); td.textContent = typeof v === "number" ? v.toLocaleString("ko-KR") : v; tr.append(td); } tb.append(tr); });
      endNow = wasLeft && left() < 0;
      setText($("btnGo"), !endNow && S.stageIndex + 1 < window.STORIES.length ? "다음: " + window.STORIES[S.stageIndex + 1].nickname : left() >= 0 ? "남은 상대: " + window.STORIES[left()].nickname : "마지막 이야기"); $("result").scrollTop = 0;
    }
  }

  // ------------------------------------------------------------------ 떠오르는 글자
  const pops = [];
  function pop(text, x, y, z, size, color) { const e = document.createElement("div"); e.className = "pop"; e.textContent = text; e.style.fontSize = size + "px"; if (color) e.style.color = color; $("pops").append(e); pops.push({ e, x, y, z, dz: z - S.player.z, t: 0 }); if (pops.length > 9) pops.shift().e.remove(); }
  function clearPops() { for (const p of pops) p.e.remove(); pops.length = 0; }
  function handleEvents() {
    for (const e of S.events) {
      R.onEvent(e, S); if (!menu) { if (e.type === "line") { if (!Voice.play(e.key, e)) Snd.play(e); preloadNext(); } else Snd.play(e); }
      if (menu) continue;
      if (e.type === "hit") buzz(clamp(Math.round((e.power || 5) * 4), 18, 80)); else if (e.type === "warn") buzz([30, 50, 30]); else if (e.type === "railbreak" || (e.type === "explode" && e.boss)) buzz(180); else if (e.type === "civhit" || e.type === "boxhit" || e.type === "pit") buzz(50);
      if (e.type === "hit" && e.info) pop((e.info.open ? "제대로 쾅!" : e.power > 13 ? "쾅!!" : e.power > 7 ? "쿵!" : "퍽!") + " -" + e.info.dmg + (e.info.combo > 1 ? "  " + e.info.combo + "콤보" : ""), e.x, 2.2, e.z, 17 + Math.min(8, e.power * 0.4), e.info.open ? "#7dff8e" : e.boosted ? "#7fd0ff" : "#ffe14a");
      else if (e.type === "hit" && S.phase === "rage" && !e.mine) pop(e.trap ? "급제동에 당했다!" : "반격당했다!", e.x, 2.2, e.z, 18, "#ff8a7a");
      else if (e.type === "dodge") pop("피했다!", e.x, 2.2, e.z, 17, "#cfe6ff");
      else if (e.type === "open") pop({ miss: "공격 실패, 빈틈!", hit: "숨 고르는 중, 빈틈!", tired: "지쳤다, 빈틈!", pressed: "당황했다, 빈틈!" }[e.why] || "빈틈!", e.x, 2.2, e.z, 21, "#7dff8e");
      else if (e.type === "pit") pop("차가 돈다! 반대로 꺾으세요", e.x, 2.2, e.z, 18, "#ff8a7a");
      else if (e.type === "civhit" && e.counted) pop("일반 차량 충돌! -500", e.x, 2.2, e.z, 18, "#ff8a7a");
      else if (e.type === "knockout") pop(e.boss ? "균형을 잃었다!" : "부하 아웃!", e.x, 3, e.z, 25, "#ff5a3c");
      else if (e.type === "railbreak") pop("와장창!", e.x, 3, e.z, 28, "#ffffff");
      else if (e.type === "explode" && e.boss) pop("콰아앙!!", e.x, e.y + 9, e.z, 64, "#ffb52e");
      else if (e.type === "boxhit") pop("상자 퍽!", e.x, 2.2, e.z, 18, "#ffb27a");
      else if (e.type === "trashhit") pop("찰싹!", e.x, 2.2, e.z, 18, "#ffffff");
    }
    S.events.length = 0;
  }

  // ------------------------------------------------------------------ 매 화면 갱신
  const sub = $("sub"), subFace = sub.querySelector("canvas"), subName = sub.querySelector("b"), subText = sub.querySelector("p"); let subKey = "";
  const key = (k, t, m) => (touchUi ? '"' + t + '" 버튼으로' : dev === "mouse" && m ? "<kbd>" + m + "</kbd>" + (m === "휠 위로" ? "" : "으로") : "<kbd>" + k + "</kbd> 키로");
  const ATTACK_HINT = {
    highbeam: () => "상향등! 옆 차로로 피하거나 " + (touchUi ? '"거울 꺾기"' : "<kbd>N</kbd> 거울 꺾기"), ram: () => "옆에서 들이받는다! 속도를 줄여 흘려보내세요", brakecheck: () => "급제동 함정! 옆 차로로 피하세요",
    trash: () => "쓰레기 투척! 옆 차로로 비키세요", cargo: () => "짐을 떨어뜨린다! 상자를 피하세요", squeeze: () => "양쪽에서 조여 온다! 속도를 줄여 빠지세요", smoke: () => "매연! 옆 차로로 벗어나세요", spin: () => "뒤를 노린다! 속도를 올려 벗어나세요"
  };
  function hintText() {
    const n = S.npc, d = n.z - S.player.z;
    if (S.phase === "provoke") return sim.canArgue() ? key("H", "경적", "휠 클릭") + " 경적을 울려 따지세요!" : "운전하면서 무슨 일인지 지켜보세요";
    if (S.phase === "argue") return "적반하장! 분노가 차오른다 " + (touchUi ? "(화면을 누르면 빨리)" : "(<kbd>Enter</kbd> 빨리)");
    if (S.phase !== "rage") return "";
    if (n.mode !== "road") return "됐다! 이제 구경만 하세요";
    if (S.player.spinT > 0) return "차가 돈다! " + (S.player.spinDir > 0 ? "왼쪽" : "오른쪽") + "으로 꺾어 바로잡으세요";
    if (n.atk && (n.ai === "warn" || n.ai === "go")) return ATTACK_HINT[n.atk.type]();
    if (n.ai === "open") return d > -2 ? "빈틈! 지금 들이받으세요!" : "빈틈! 곧 앞으로 나옵니다";
    if (n.ai === "dodge") return "피했다! 곧 반격이 옵니다";
    if (n.ai === "setup") return d < -4 ? "뒤에서 공격을 준비합니다" : "공격을 준비합니다. 바짝 붙어 몰아붙이세요";
    if (d > 17) return key("Space", "부스터", "휠 위로") + " 따라잡으세요!";
    if (d > n.hl + S.player.hl - 0.8) return (gasOn() ? "이대로" : key("W", "가속", "왼쪽 버튼")) + " 뒤에서 들이받으세요!";
    if (d > -3.5) return "지금! " + (n.x > S.player.x ? "오른쪽" : "왼쪽") + "으로 밀어붙이세요!";
    return key("S", "감속", "오른쪽 버튼") + " 속도를 줄여 상대를 앞에 두세요";
  }
  const scaleX = (id, v) => { const e = $(id), t = clamp(v, 0, 1).toFixed(3); if (e._s !== t) { e._s = t; e.style.transform = "scaleX(" + t + ")"; } };
  const HEAD = { hatch: 1.7, sedan: 1.7, suv: 2.1, sports: 1.5, truck: 4.7, limo: 1.7 };
  let rageShown = 0;
  function updateHud(dt, alpha) {
    if (menu || S.phase === "intro" || S.phase === "result") return;
    const lerpP = (v, k) => v["p" + k] + (v[k] - v["p" + k]) * alpha, vw = window.innerWidth, vh = window.innerHeight, n = S.npc;
    rageShown = S.rage < rageShown ? S.rage : Math.min(S.rage, rageShown + Math.max(0.4, (S.rage - rageShown) * Math.min(1, dt * 5)));   // 대사를 넘겨도 분노가 뚝뚝 끊기지 않고 차오른다
    scaleX("rageBar", rageShown / 100); setText($("rageNum"), Math.round(rageShown) + "%"); $("gauges").classList.toggle("hot", S.phase === "rage" && n.mode === "road");
    const fight = S.phase === "rage"; show("balRow", fight); if (fight) { scaleX("balBar", n.balance / 100); const open = n.ai === "open" && n.mode === "road", at = n.mode === "road" && n.atk && (n.ai === "warn" || n.ai === "go"); setText($("balNum"), open ? "빈틈!" : String(Math.ceil(n.balance))); scaleX("stBar", open ? n.openT / n.openMax : n.stamina / 100); $("balRow").classList.toggle("open", open); $("hint").className = S.player.spinT > 0 || at ? "danger" : open ? "open" : ""; } else $("hint").className = "";
    const h = hintText(), he = $("hint"); if (he._h !== h) { he._h = h; he.innerHTML = h; he.style.display = h ? "" : "none"; }
    setText($("kmh"), String(Math.round(S.player.vz * 3.6))); scaleX("hpBar", S.hp / 100); $("hpBar").classList.toggle("low", S.hp < 35); scaleX("boostBar", S.boost);
    show("fail", S.phase === "fail" && S.phaseTime > (S.failReason === "fall" ? 2.5 : 1.2));

    const mid = !touchUi && vw > 560 && vw <= 960, narrow = !land && (touchUi || vw <= 560), first = R.isFirst();
    for (const id of ["gauges", "dash", "touch"]) $(id).style.visibility = S.phase === "fall" || (id === "dash" && touchUi && narrow && first) ? "hidden" : "";   // 세로 1인칭은 차 안 계기판이 속도, 부스터, 내구도를 보여 준다
    // 자막: 넓은 화면은 맨 아래 가운데, 좁은 화면은 게이지 바로 아래. 차와 앞 도로를 가리지 않는다.
    const L = S.line; sub.classList.toggle("up", narrow); sub.classList.toggle("mid", mid); sub.classList.toggle("low", land);   // 가로로 든 휴대폰은 두 엄지 사이의 맨 아래
    if (!window.ResizeObserver || gEnd < 20) measure(); const dashSub = narrow && first && vw < vh * 0.8;   // 1인칭 세로 화면에서는 계기판 위쪽에 놓아 앞차를 가리지 않는다
    if (narrow) sub.style.top = (S.phase === "fall" ? 74 : dashSub ? vh * 0.628 : gEnd).toFixed(0) + "px"; else sub.style.top = "";
    show("sub", !!L && save.sub !== "off");
    if (L && subKey !== S.stageIndex + ":" + L.n) {
      subKey = S.stageIndex + ":" + L.n; const mood = L.who !== "npc" ? (L.who === "me" && (S.phase === "rage" || S.phase === "argue") ? "angry" : "calm") : S.phase === "fall" || S.phase === "rage" ? "shock" : S.phase === "argue" ? "angry" : "calm";
      face(subFace, L.who === "npc" ? S.behavior : L.who === "me" ? "me" : gang() ? "minion" : "other", mood);
      sub.dataset.who = L.who; setText(subName, L.who === "npc" ? S.story.nickname : L.who === "me" ? "나" : gang() ? "부하" : "주변 운전자"); setText(subText, L.text);
    }
    const topEnd = narrow && !dashSub && save.sub !== "off" ? gEnd + 56 : gEnd; R.opt.hudTop = topEnd; const botEnd = vh - (land ? 64 : touchUi ? 196 : 90), rects = first ? R.mirrorRects() : null;
    const at = (v) => v === n && S.chute && S.chute.who === "npc" ? R.project(S.chute.x, S.chute.y + 9, S.chute.z) : v && v.mode !== "gone" ? R.project(lerpP(v, "x"), lerpP(v, "y") + (HEAD[v.type] || 1.7), lerpP(v, "z") + (first || v.mode === "air" ? 0 : v.hl + 0.3)) : null;   // 위에서 볼 때는 이름표를 차 앞쪽에 둔다
    const inView = (q) => q && !q.behind && q.x > 0 && q.x < vw && q.y > (first ? 0 : topEnd) && q.y < vh, minY = rects ? rects.room[1] + rects.room[3] + 26 : topEnd + 26;
    const place = (e, q) => { const ok = inView(q); e.style.display = ok ? "" : "none"; if (ok) e.style.transform = `translate(${q.x.toFixed(1)}px,${Math.max(minY, q.y).toFixed(1)}px) translate(-50%,-115%)`; return ok; };
    const np = at(n), nm = $("name"); place(nm, np); nm.classList.toggle("talk", !!L && L.who === "npc");
    const tk = $("talk"), who = L && L.who === "me" ? (first ? null : S.player) : L && L.who === "other" ? S.talker : null; if (who) place(tk, at(who)); else tk.style.display = "none";
    // 화면 밖에 있는 상대의 방향
    const off = fight && n.mode === "road" && np && !inView(np), fe = $("far"); show("far", !!off);
    if (off) {
      const dz = n.z - S.player.z, dx = n.x - S.player.x, back = dz < 0, m = Math.round(Math.abs(dz)) + "m"; let x, y;
      if (first) { const side = Math.abs(dx) > 1.9; setText(fe, side ? (dx < 0 ? "◀ " : "") + S.story.nickname + (dx > 0 ? " ▶" : "") : "▼ 바로 뒤 " + m); x = side ? (dx < 0 ? 84 : vw - 84) : rects.room[0] + rects.room[2] / 2; y = side ? rects.left[1] - 38 : rects.room[1] + rects.room[3] + 6; }
      else { setText(fe, S.story.nickname + (back ? " 뒤쪽 " : " 앞쪽 ") + m); x = np.behind ? vw / 2 : np.x; y = back ? botEnd - 34 : topEnd + 6; }
      fe.style.transform = `translate(${clamp(x, 80, vw - 80)}px,${y}px) translate(-50%,0)`;
    }
    // 마우스 조준 표시
    const aimOn = dev === "mouse" && playing() && !mouse.ui; R.opt.aim = null; document.body.classList.toggle("fp", first && aimOn); show("aim", aimOn && first);
    if (aimOn && first) $("aim").style.transform = `translate(${clamp(mouse.x, vw / 2 - 460, vw / 2 + 460).toFixed(0)}px,${(vh * 0.66).toFixed(0)}px)`;
    else if (aimOn) { const q = R.pick(mouse.x, mouse.y); if (q) R.opt.aim = { x: q.x, z: clamp(q.z, S.player.z + 5, S.player.z + 34) }; }
    show("mirrorBtn", touchUi && fight && (S.glare > 0.05 || (n.atk && n.atk.type === "highbeam" && n.ai !== "setup")));
    if (guideT > 0) guideT -= dt; show("guide", guideT > 0 && !touchUi && vw > 760);
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]; p.t += dt; if (p.t > 1.15) { p.e.remove(); pops.splice(i, 1); continue; }
      const keep = p.y < 20 && p.y > -5 ? S.player.z + p.dz : p.z, q = R.project(p.x, p.y + p.t * 1.6, keep); if (!q || q.behind) { p.e.style.opacity = 0; continue; }
      const k = Math.min(1, p.t * 8), fight3 = S.phase === "rage" || S.phase === "provoke" || S.phase === "argue";
      let x = q.x, y = q.y; if (fight3) { const me = R.project(S.player.x, 1, S.player.z), w = p.e.offsetWidth / 2; if (first) { x = vw * 0.5 + Math.min(vw * 0.2, 190) + w; y = vh * 0.30 - p.t * 24 + i * 5; } else { const right = Math.max(me.behind ? 0 : me.x, np && !np.behind ? np.x : 0); x = right + 56 + w; if (x + w > vw) x = Math.min(me.x, np && !np.behind ? np.x : me.x) - 56 - w; y = q.y - 24; } }
      p.e.style.opacity = Math.min(1, (1.15 - p.t) * 3); p.e.style.transform = `translate(${clamp(x, 70, vw - 70).toFixed(1)}px,${Math.max(topEnd + 20, y).toFixed(1)}px) translate(-50%,-50%) scale(${(1.35 - 0.35 * k).toFixed(3)})`;
    }
  }

  // ------------------------------------------------------------------ 반복 실행: 규칙은 항상 1/60초씩 진행
  let last = 0, acc = 0, clock = 0, lost = false, lostT = 0;
  function tick() { const i = menu ? {} : readInput(), l = S.line; sim.step(DT, i); if (i.next && l && !S.line) Voice.stop(); /* 마지막 대사를 넘기면 음성도 멈춘다 */ handleEvents(); R.updateFx(DT * S.timeScale, S); if (!menu) syncUi(); }
  function draw(dt, alpha) { document.body.classList.toggle("fight", !menu && S.phase === "rage"); clock += dt; S.realClock = clock; R.updateReal(paused ? 0 : dt); R.render(S, alpha, dt); updateHud(dt, alpha); Snd.update(!menu && !paused && S.phase !== "intro"); Snd.duck(Voice.on()); }
  function frame(now) {
    if (dead) return; requestAnimationFrame(frame); if (frozen || lost) { last = now; return; }
    if (now - last < (paused ? (dirty ? 0 : 400) : menu ? 30 : 0)) return;                    // 메뉴는 초당 30번, 일시정지는 바뀐 것이 있을 때만 그려 배터리를 아낀다
    dirty = false;
    let dt = (now - last) / 1000; last = now; if (!(dt > 0)) dt = 0; const raw = dt; dt = Math.min(dt, 0.1);   // 가려졌다 돌아와도 한꺼번에 진행하지 않는다
    if (!paused) { acc += dt; let k = 0; while (acc >= DT && k++ < 7) { tick(); acc -= DT; } if (acc >= DT) acc = 0; }
    draw(dt, paused ? 1 : clamp(acc / DT, 0, 1));
    if (save.q === "auto" && !menu && !paused) { gov.push(raw); quality(); }
  }
  document.addEventListener("visibilitychange", () => { last = performance.now(); acc = 0; gov.reset(); if (document.hidden) autoPause(); else release(); Snd.suspend(document.hidden); waitGpu(); });
  window.addEventListener("pagehide", autoPause);
  // 그래픽 연결이 끊기면 멈추고 기다렸다가, 돌아오면 그림을 모두 다시 만든다.
  view.addEventListener("webglcontextlost", (e) => {
    e.preventDefault(); if (dead || lost) return; lost = true; autoPause(); toast("그래픽을 다시 연결하는 중입니다...", 8000);
    waitGpu();
  });
  // 다른 앱에 가 있는 동안은 기다리기만 하고, 화면에 돌아온 뒤부터 8초를 센다.
  function waitGpu() {
    clearTimeout(lostT); if (!lost || dead || document.hidden) return; lostT = setTimeout(() => { if (lost) fatal("그래픽 연결이 끊겨 돌아오지 않습니다. 아래 버튼을 눌러 다시 열어 주세요. 지금까지의 기록은 남아 있습니다."); }, 8000);
  }
  view.addEventListener("webglcontextrestored", () => {
    if (dead) return; clearTimeout(lostT); let r = null; try { r = window.Render.create(view); } catch (e) { console.error(e); }
    if (!r) { fatal("그래픽을 다시 시작하지 못했습니다. 아래 버튼을 눌러 다시 열어 주세요. 지금까지의 기록은 남아 있습니다."); return; }
    R = r; lost = false; drawSettings(); quality(true); layout(); R.cam.snap = true; last = performance.now(); acc = 0; toast("다시 연결했습니다");
  });
  onDead.push(() => Voice.stop(), () => Snd.suspend(true), release, wake, () => Tilt.stop());

  // 자동 확인용 창구
  window.__game = {
    state: S, sim, get render() { return R; },
    startStage(n) { begin(n); draw(0.016, 1); return S.phase; },
    setPhase(name) { if (menu) begin(S.stageIndex + 1); clearPops(); sim.setPhase(name); handleEvents(); R.reset(); shownPhase = ""; syncUi(); draw(0.016, 1); return S.phase; },
    step(sec) { const n = Math.max(1, Math.round((sec || DT) / DT)); for (let i = 0; i < n; i++) { tick(); R.updateReal(DT); R.cam.vp && R.stepCamera && R.stepCamera(S, DT); } for (const p of pops) p.t += (n - 1) * DT; draw(DT, 1); return { phase: S.phase, rage: Math.round(S.rage), balance: Math.round(S.npc.balance), hp: Math.round(S.hp) }; },
    setView(v) { const r = setView(v); draw(0.016, 1); return r; }, attack(type) { const r = sim.attack(type); handleEvents(); syncUi(); R.cam.snap = true; draw(0.016, 1); return r; },
    voice: () => Object.assign(Voice.info(), { levels: Snd.levels(), line: S.line && { key: S.line.key, t: S.line.t, dur: S.line.dur } }), input: () => Object.assign({ dev, aim: R.opt.aim, menu, paused }, mouse), settings: () => ({ sub: save.sub, view: save.view, soft: save.soft, ctrl: save.ctrl, gas: save.gas, lefty: save.lefty, vib: save.vib, q: save.q }),
    pad: () => ({ stick: Object.assign({}, stick), touch: Object.assign({}, touch), held: held.size, fingers: fingers.size, steer: S.steer, accel: !!S.input.accel, brake: !!S.input.brake, boost: !!S.input.boost, tilt: Tilt.info(), land }), quality: () => ({ step: qNow, avg: gov.avg, cap: gov.cap, changes: gov.changes, lock: !!lock, lost, dead }),
    press(o) { Object.assign(keys, o || {}); if (o && o.horn) hornTap = true; if (o && o.next) nextTap = true; },
    autoplay(v) { auto = v !== false; return auto; }, freeze(v) { frozen = v !== false; return frozen; }, menu: toMenu, stats: () => R.stats(),
    snapshot() { draw(0, 1); return $("view").toDataURL("image/jpeg", 0.85); }
  };
  if (save.muted) $("waves").style.display = "none";
  layout(); drawSettings(); quality(); toMenu(); requestAnimationFrame((t) => { last = t; frame(t); });
})();

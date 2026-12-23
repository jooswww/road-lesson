/* 도로 위 참교육 - 화면과 무관한 게임 규칙.
   좌표: x = 오른쪽(+), y = 위(+), z = 진행 방향(+). 단위는 미터, 초. */
(function (root) {
  "use strict";

  const LANES = [-7.8, -4.2, -0.6, 3.0, 6.6];   // 1차로가 가장 왼쪽
  const NL = LANES.length, MID = 2;
  const SHOULDER = 9.8;
  const RAIL_L = -10.5, RAIL_R = 11.5;    // 가드레일 안쪽 면
  const EDGE_L = -11.2, EDGE_R = 12.2;    // 도로 끝
  const GROUND = -58;
  const DT = 1 / 60;
  const GRAV = 20;

  // hl = 길이 절반, hw = 너비 절반, m = 무게
  const CARS = {
    hatch:  { hl: 1.95, hw: 0.90, m: 1.0 },
    sedan:  { hl: 2.35, hw: 0.93, m: 1.1 },
    suv:    { hl: 2.35, hw: 1.00, m: 1.3 },
    sports: { hl: 2.25, hw: 0.98, m: 1.0 },
    truck:  { hl: 3.90, hw: 1.22, m: 1.9 },
    limo:   { hl: 3.50, hw: 1.00, m: 1.5 }
  };

  // tough = 받는 피해 배율(낮을수록 단단함), base = 참교육 때 속도, period = 차로를 바꾸는 간격, lat = 옆으로 움직이는 속도,
  // attack = 공격 간격, civs = 주변 차 수, react = 위험을 알아채는 시간, skill = 피할 확률, cost = 한 번 피할 때 쓰는 기력
  const TUNE = {
    slowlane:   { tough: 0.69, base: 29, period: 9.0, lat: 5, attack: 3.4, civs: 9,  react: 0.30, skill: 0.55, cost: 56 },
    cutin:      { tough: 0.65, base: 30, period: 3.2, lat: 7, attack: 3.0, civs: 9,  react: 0.34, skill: 0.62, cost: 54 },
    shoulder:   { tough: 0.66, base: 30, period: 3.2, lat: 7, attack: 2.9, civs: 13, react: 0.37, skill: 0.66, cost: 52 },
    weave:      { tough: 0.65, base: 31, period: 2.2, lat: 9, attack: 2.7, civs: 11, react: 0.44, skill: 0.80, cost: 44 },
    drift:      { tough: 0.66, base: 29, period: 3.0, lat: 6, attack: 2.9, civs: 8,  react: 0.34, skill: 0.60, cost: 50 },
    stealth:    { tough: 0.66, base: 31, period: 3.0, lat: 7, attack: 2.7, civs: 4,  react: 0.46, skill: 0.78, cost: 46 },
    tailgate:   { tough: 0.66, base: 31, period: 2.8, lat: 7, attack: 2.2, civs: 9,  react: 0.46, skill: 0.78, cost: 46 },
    cargo:      { tough: 0.51, base: 28, period: 3.8, lat: 4, attack: 2.6, civs: 8,  react: 0.30, skill: 0.45, cost: 54 },
    brakecheck: { tough: 0.60, base: 32, period: 2.6, lat: 8, attack: 2.3, civs: 7,  react: 0.52, skill: 0.88, cost: 42 },
    gang:       { tough: 0.58, base: 31, period: 3.4, lat: 6, attack: 2.2, civs: 4,  react: 0.56, skill: 0.92, cost: 40 }
  };

  // 캐릭터마다 쓰는 공격. setup = 자리를 잡는 최대 시간, warn = 예고, go = 공격 시간
  const ATTACKS = {
    slowlane: ["brakecheck", "ram"], cutin: ["trash", "ram", "brakecheck"], shoulder: ["squeeze", "highbeam", "ram"],
    weave: ["spin", "brakecheck", "ram"], drift: ["highbeam", "ram"], stealth: ["highbeam", "ram", "spin"], tailgate: ["highbeam", "ram", "spin"],
    cargo: ["cargo", "smoke", "ram"], brakecheck: ["brakecheck", "highbeam", "spin"], gang: ["squeeze", "highbeam", "ram", "smoke"]
  };
  const ATK = {
    highbeam: { setup: 5.0, warn: 0.80, go: 3.2 }, ram: { setup: 3.4, warn: 0.85, go: 0.85 }, brakecheck: { setup: 3.6, warn: 0.65, go: 1.0 },
    trash: { setup: 3.2, warn: 0.65, go: 1.9 }, cargo: { setup: 3.4, warn: 0.70, go: 2.3 }, squeeze: { setup: 3.8, warn: 0.90, go: 1.1 },
    smoke: { setup: 3.6, warn: 0.60, go: 2.4 }, spin: { setup: 3.4, warn: 0.70, go: 0.75 }
  };
  const OPEN_MISS = 1.5, OPEN_HIT = 1.2, OPEN_TIRED = 1.8, OPEN_DAMAGE = 2.0, GUARD = 0.42;   // GUARD = 자세를 잡고 있는 상대에게 주는 피해

  // 난이도 [첫 스테이지, 마지막 스테이지]. hold = 상대가 받는 피해(낮을수록 오래 버팀), bite = 상대 공격의 피해, pace = 공격 간격, dodge = 회피 확률 추가,
  // cost = 회피에 드는 기력, ease = 이 시간(초)이 지나면 상대가 조금씩 약해진다. par = 빠른 해결 점수의 기준 시간 배율
  const LEVELS = {
    normal: { hold: [0.95, 0.85], bite: [1, 1.1], pace: [1, 0.95], dodge: [0, 0.03], cost: [1, 1], ease: 30, par: 1.8 },
    hard:   { hold: [0.78, 0.66], bite: [1.2, 1.4], pace: [0.9, 0.78], dodge: [0.05, 0.08], cost: [0.95, 0.85], ease: 45, par: 1.6 },
    hell:   { hold: [0.62, 0.5], bite: [1.4, 1.7], pace: [0.8, 0.68], dodge: [0.1, 0.12], cost: [0.88, 0.8], ease: 60, par: 2 }
  };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sign = (v) => (v < 0 ? -1 : 1);

  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  let nextId = 1;
  function makeCar(type, x, z, v) {
    const c = CARS[type] || CARS.sedan;
    return {
      id: nextId++, type: CARS[type] ? type : "sedan", hl: c.hl, hw: c.hw, m: c.m,
      x, y: 0, z, vx: 0, vy: 0, vz: v,
      yaw: 0, lean: 0, spin: 0, spinV: 0, roll: 0, rollV: 0, pitch: 0, pitchV: 0,
      px: x, py: 0, pz: z, pyaw: 0, proll: 0, ppitch: 0,
      tx: x, tv: v, latMax: 5, latK: 2.4, latA: 26, acc: 9, brk: 14,
      stagger: 0, hitCd: 0, scrapeCd: 0, civCd: 0, moving: 0, talkT: 0,
      mode: "road",           // road | lost(균형 상실) | breaking(가드레일 돌파) | air | gone
      balance: 100, lostDir: 0, lights: true, braking: false, high: false, blink: 0,
      color: 0, role: "civ"
    };
  }

  // 마우스 조향. 탑뷰: 마우스 아래 도로 위치(aimX)를 부드럽게 따라간다. 1인칭: 화면 가운데에서 떨어진 만큼 핸들을 꺾는다.
  function mouseSteer(x, vx, aimX) {
    const goal = clamp(aimX, RAIL_L + 1.2, RAIL_R - 1.2);
    return clamp((goal - x) * 0.55 - vx * 0.07, -1, 1);
  }
  function wheelSteer(nx) {
    const a = Math.abs(nx) - 0.05; if (a <= 0) return 0;
    return sign(nx) * Math.min(1, Math.pow(a / 0.6, 1.25));
  }

  // 슬라이드 핸들: 손가락이 움직인 거리(-1..1)만큼 꺾는다. 가운데 근처는 섬세하게, 끝은 확실하게.
  function slideSteer(nx) {
    const a = Math.min(1, Math.abs(+nx || 0)) - 0.08; if (a <= 0) return 0;
    return sign(nx) * Math.min(1, Math.pow(a / 0.84, 1.2));
  }
  // 기울이기: 화면 오른쪽이 아래로 내려간 각도(도). 세로, 가로, 뒤집은 가로 모두 같은 뜻이 되도록 화면 회전각을 반영한다.
  function tiltAngle(beta, gamma, screenAngle) {
    const r = Math.PI / 180, b = beta * r, g = gamma * r, s = (screenAngle || 0) * r;
    const up = Math.cos(s) * -Math.cos(b) * Math.sin(g) - Math.sin(s) * Math.sin(b);
    return Math.asin(clamp(-up, -1, 1)) / r;
  }
  function tiltSteer(deg) {
    const a = Math.abs(+deg || 0) - 2; if (a <= 0) return 0;
    return sign(deg) * Math.min(1, Math.pow(a / 18, 1.15));
  }
  // 자동 가속: 싸울 때만 밟는다. 상대가 뒤로 처지거나, 옆에서 들이받으려 하거나, 차가 돌면 발을 뗀다.
  function autoGas(S, brake) {
    const n = S.npc, p = S.player;
    if (S.phase !== "rage" || brake || p.mode !== "road" || p.spinT > 0 || n.mode !== "road") return false;
    if (n.atk && (n.ai === "warn" || n.ai === "go") && (n.atk.type === "ram" || n.atk.type === "squeeze")) return false;
    return n.z - p.z > -1.5;
  }
  // 화질 자동 조절 규칙. 화면 없이도 시험할 수 있게 여기에 둔다. 걸린 시간(초)을 받아 단계(0 = 가장 좋음)를 돌려준다.
  // 느리면 빨리 내리고, 올리는 것은 오래 지켜본 뒤에 한다. 올렸다가 다시 느려지면 다음 시도를 두 배씩 미룬다.
  function governor(start, steps) {
    const G = { level: start, cap: 1 / 60, wait: 12, avg: 0, changes: 0 };
    let sum = 0, n = 0, skip = 20, slow = 0, good = 0, upAt = -1, t = 0;
    const go = (v) => { v = clamp(v, 0, steps - 1); if (v === G.level) return; G.level = v; G.changes++; skip = 12; sum = n = slow = 0; good = 0; };
    G.reset = () => { sum = n = 0; skip = 12; };
    G.push = (dt) => {
      if (!(dt > 0) || dt > 0.25) return G.level;
      t += dt; if (skip > 0) { skip--; return G.level; }
      sum += dt; if (++n < 40) return G.level;
      const avg = G.avg = sum / n; sum = n = 0;
      if (G.cap > 0.02 && avg < 0.026) G.cap = 1 / 60;            // 절전 제한이 풀렸다
      const limit = G.cap > 0.02 ? 0.0375 : 0.0205;
      if (avg > limit) {
        good = 0; if (++slow < (avg > 0.04 ? 1 : 2)) return G.level;
        if (upAt >= 0 && t - upAt < 10) G.wait = Math.min(240, G.wait * 2);
        upAt = -1;
        // 가장 낮은 화질에서도 정확히 초당 30장이면 기기의 절전 제한이다. 화질을 낮춰도 소용없으므로 되돌린다.
        if (G.level === steps - 1 && G.cap < 0.02 && Math.abs(avg - 1 / 30) < 0.0012) { G.cap = 1 / 30; go(start); G.wait = 60; return G.level; }
        go(G.level + (avg > 0.034 ? 2 : 1)); slow = 0;
      } else {
        slow = 0; good += avg * 40;
        if (G.level > 0 && good > G.wait && avg < G.cap * 1.08) { go(G.level - 1); upAt = t; }
      }
      return G.level;
    };
    return G;
  }

  function lineDuration(text) { return clamp(1.5 + String(text).length * 0.075, 1.9, 4.6); }

  function create(stories, opts) {
    opts = opts || {};
    const rng = makeRng(opts.seed || 20261223);
    const S = {
      stories, stageIndex: 0, story: null, behavior: "slowlane",
      phase: "intro", phaseTime: 0, time: 0, realTime: 0, timeScale: 1,
      rage: 0, rageFrom: 0, introIndex: 0, lineIndex: -1, line: null, lineNo: 0, linesDone: false, talker: null,
      player: null, npc: null, foes: [], traffic: [], props: [], breaks: [], chute: null, fallSide: 1,
      boost: 1, boosting: false, boostLock: false, hp: 100, civHits: 0, fails: 0, honks: 0, hits: 0,
      combo: 0, comboT: 0, maxCombo: 0, bonus: 0, rageTime: 0, explodedAt: -1,
      failReason: "", result: null, events: [], input: {}, hornCd: 0, hitLine: 0, hitLineCd: 0,
      steer: 0, glare: 0, blindT: 0, mirrorDown: false, mirrorT: 0, smoke: 0, mud: [], atkSeq: 0, dodges: 0, evades: 0, taken: 0
    };
    const voices = opts.voices || root.VOICES || {};

    const emit = (type, o) => { S.events.push(Object.assign({ type }, o || {})); };

    // ---------- 단계 준비 ----------
    function setPhase(name) {
      S.phase = name; S.phaseTime = 0;
      emit("phase", { name });
    }

    function startStage(n) {
      const idx = clamp((n | 0) - 1, 0, stories.length - 1);
      S.stageIndex = idx; S.story = stories[idx];
      S.behavior = TUNE[S.story.behavior] ? S.story.behavior : "slowlane";
      S.time = 0; S.timeScale = 1; S.civHits = 0; S.fails = 0; S.honks = 0; S.hits = 0; S.hitLine = 0;
      S.maxCombo = 0; S.bonus = 0; S.rageTime = 0; S.result = null;
      S.rage = 0; S.introIndex = 0; S.lineIndex = -1; S.line = null; S.linesDone = false;
      placeCars(false);
      setPhase("intro");
      return S;
    }

    function placeCars(forRage) {
      const st = S.story, b = S.behavior;
      const startLane = b === "slowlane" && !forRage ? 0 : MID;
      const p = makeCar("sports", LANES[startLane], 0, 26);
      p.role = "player"; S.player = p;
      const gap = { slowlane: 12, cutin: -3, shoulder: -8, weave: 14, drift: 10, stealth: 15, tailgate: -8, cargo: 16, brakecheck: 11, gang: 15 }[b];
      const lane = { slowlane: LANES[0], cutin: LANES[MID + 1], shoulder: SHOULDER, weave: LANES[1] }[b];
      const n = makeCar(st.car, lane === undefined ? LANES[MID] : lane, forRage ? 14 : gap, 26);
      n.role = "npc"; n.boss = true; n.st = 0; n.stT = 0; n.cue = false; n.timer = 0; n.thrown = 0; n.beam = 0; initAi(n);
      n.lights = b !== "stealth";
      S.npc = n; S.foes = [n];
      if (b === "gang") {
        for (let i = 0; i < 4; i++) {                            // 부하 4대: 두목을 뺀 네 차로를 막는다
          const g = makeCar("sedan", LANES[[0, 1, 3, 4][i]], 9, 26);
          g.role = "minion"; g.idx = i; g.homeLane = [0, 1, 3, 4][i]; g.side = i < 2 ? -1 : 1; g.balance = 45; g.sq = null;
          S.foes.push(g);
        }
      }
      S.traffic = []; S.props = []; S.breaks = []; S.chute = null; S.talker = null;
      if (b === "slowlane" && !forRage) {
        for (let i = 0; i < 2; i++) {     // 1차로에 줄줄이 밀린 차들
          const q = makeCar(i ? "suv" : "sedan", LANES[0], -8 - i * 8.5, 22);
          q.queue = true; q.color = i + 2; q.lane = 0; q.cruise = 27;
          S.traffic.push(q);
        }
      }
      const count = forRage ? 4 : TUNE[b].civs - 1;
      for (let i = 0; i < count; i++) spawnCiv(45 + i * 17);
      S.boost = 1; S.boosting = false; S.boostLock = false; S.hp = 100; S.combo = 0; S.comboT = 0;
      S.explodedAt = -1; S.hornCd = 0; S.hitLineCd = 0; S.steer = 0; S.failReason = "";
      S.glare = 0; S.blindT = 0; S.mirrorDown = false; S.mirrorT = 0; S.smoke = 0; S.mud = []; S.atkSeq = Math.floor(rng() * 2); S.dodges = 0; S.evades = 0; S.taken = 0;
    }

    // z 근처를 막고 있는 차로 수(지금 넣으려는 차로 포함)
    function lanesTaken(z, lane) {
      const set = new Set([lane]);
      for (const t of S.traffic) if (Math.abs(t.z - z) < 17) set.add(t.lane);
      return set.size;
    }

    function spawnCiv(ahead, laneWanted) {
      const z = S.player.z + ahead;
      const lane = laneWanted === undefined ? Math.floor(rng() * NL) : laneWanted;
      if (lanesTaken(z, lane) > 2) return null;                  // 나란히 막는 벽이 생기지 않게 두 차로 이상 비운다
      for (const t of S.traffic) if (Math.abs(t.z - z) < 13 && (t.lane === lane || Math.abs(t.x - LANES[lane]) < 2.4)) return null;
      for (const t of S.foes) if (Math.abs(t.z - z) < 12 && Math.abs(t.x - LANES[lane]) < 2.6) return null;
      const types = ["hatch", "sedan", "suv", "sedan", S.behavior === "cargo" ? "hatch" : "truck"];
      const c = makeCar(types[Math.floor(rng() * types.length)], LANES[lane], z, 22);
      c.lane = lane; c.color = Math.floor(rng() * 8); c.cruise = 21.5 - lane * 0.55 + rng() * 2.6;
      S.traffic.push(c);
      return c;
    }

    // ---------- 대사 ----------
    // 음성이 있으면 대사는 음성보다 먼저 사라지지 않는다. 음성이 없어도 규칙은 같다.
    function say(who, text, key, extra) {
      const v = voices[key], vd = v && v.dur > 0 && Number.isFinite(v.dur) ? v.dur + 0.3 : 0;
      S.line = { who, text: String(text), key, t: 0, dur: Math.max(lineDuration(text), vd) + (extra || 0), n: ++S.lineNo };
      S.talker = null;
      if (who === "npc" && S.npc) S.npc.cue = true;
      if (who === "other") S.talker = pickTalker(S.line.dur);
      emit("line", { who, text: S.line.text, key });
    }

    // 주변 운전자(10번은 부하) 중에서 화면 안에 있는 차를 골라 말하게 한다.
    function pickTalker(dur) {
      const p = S.player;
      const minions = S.foes.filter((f) => f.role === "minion" && f.mode === "road");
      if (minions.length) return minions[S.lineNo % minions.length];
      let best = null, bd = 1e9;
      for (const c of S.traffic) { const d = Math.abs(c.z - p.z - 4) + Math.abs(c.x - p.x) * 0.2; if (d < bd && d < 20) { bd = d; best = c; } }
      if (!best) {
        const l = laneOf(p.x);
        for (const k of [l === NL - 1 ? l - 1 : l + 1, l === 0 ? 1 : l - 1]) best = best || spawnCiv(-13, k);
        if (!best) best = S.traffic.slice().sort((a, b) => Math.abs(a.z - p.z) - Math.abs(b.z - p.z))[0] || null;
        if (best) best.vz = p.vz + 6;
      }
      if (best) best.talkT = dur;
      return best;
    }

    function nextLine() {
      const list = (S.phase === "provoke" ? S.story.provoke : S.story.argue) || [];
      if (S.lineIndex + 1 < list.length) {
        const l = list[++S.lineIndex];
        say(l.who, l.text, S.story.id + "_" + S.phase + "_" + S.lineIndex);
        return true;
      }
      S.linesDone = true;
      return false;
    }

    const canArgue = () => {
      if (S.phase !== "provoke") return false;
      const need = Math.min(3, S.story.provoke.length), shown = S.lineIndex + 1;   // 셋째 대사를 읽을 시간까지 준다
      return S.linesDone || shown > need || (shown === need && !!S.line && S.line.t >= 1.2);
    };
    function startProvoke() { S.lineIndex = -1; S.linesDone = false; S.line = null; S.rage = Math.max(S.rage, 5); setPhase("provoke"); }
    function startArgue() { S.lineIndex = -1; S.linesDone = false; S.rage = Math.max(S.rage, 30); S.rageFrom = S.rage; setPhase("argue"); nextLine(); }
    function startRage(reset) {
      if (reset) placeCars(true);
      tune(); S.rage = 100; S.timeScale = 1; S.rageTime = 0; S.boost = 1; S.hp = 100;
      S.linesDone = true; S.combo = 0; S.comboT = 0;
      S.npc.timer = 0; S.npc.goal = undefined; S.npc.stT = 0; S.npc.beam = 0; S.npc.high = false; initAi(S.npc);
      for (const f of S.foes) f.sq = null; for (const c of S.traffic) c.sq = null;
      setPhase("rage");
      say("me", S.story.rage, S.story.id + "_rage_0"); S.hitLineCd = S.line.dur;
    }
    // 실패 뒤 또는 참교육 중에 다시 시작. 참교육 중에 스스로 다시 하면 재도전으로 센다.
    function retry() {
      if (S.phase !== "fail" && !(S.phase === "rage" && S.npc.mode === "road")) return false;
      if (S.phase === "rage") S.fails++;
      S.bonus = 0; S.maxCombo = 0; S.hits = 0; S.hitLine = 0;
      startRage(true);
      return true;
    }
    let level = LEVELS[opts.level] ? opts.level : "hard", HARD = {};
    function tune() { const L = LEVELS[level], k = clamp(S.stageIndex / 9, 0, 1); for (const q in L) HARD[q] = Array.isArray(L[q]) ? L[q][0] + (L[q][1] - L[q][0]) * k : L[q]; }
    const setLevel = (v) => { if (LEVELS[v]) level = v; tune(); return level; };
    const assist = () => 0.15 * Math.min(3, S.fails);            // 실패할수록 조금씩 쉬워진다

    function finish() {
      const time = S.rageTime;
      const base = 4000, par = 17 * HARD.par / TUNE[S.behavior].tough;     // par = 이 상대를 빨리 끝냈다고 볼 시간
      const timeBonus = Math.round(3000 * clamp(1 - (time - par) / 60, 0, 1));
      const hpBonus = Math.round(S.hp * 20);
      const combo = Math.min(1000, Math.round(S.bonus));
      const civ = S.civHits ? -500 * S.civHits : 0, failed = S.fails ? -1500 * S.fails : 0;
      const total = Math.max(0, base + timeBonus + hpBonus + combo + civ + failed);
      const grade = total >= 9000 ? "S" : total >= 7500 ? "A" : total >= 5500 ? "B" : "C";
      S.result = { base, time, timeBonus, hpBonus, combo, civ, fail: failed, total, grade };
      S.line = null; S.timeScale = 1;
      setPhase("result");
    }

    function fail(reason) {
      if (S.phase !== "rage") return;
      S.fails++; S.failReason = reason; S.line = null; S.boosting = false;
      setPhase("fail");
    }

    // 자동 확인용: 규칙에 맞는 상태를 만들어 단계를 건너뛴다.
    function forcePhase(name) {
      if (name === "intro") startStage(S.stageIndex + 1);
      else if (name === "provoke") { placeCars(false); S.rage = 0; startProvoke(); }
      else if (name === "argue") { if (S.phase !== "provoke") placeCars(false); startArgue(); }
      else if (name === "rage") startRage(S.phase !== "argue" && S.phase !== "provoke");
      else if (name === "fall") { if (S.phase !== "rage") startRage(true); S.npc.x = S.npc.px = LANES[NL - 1]; S.npc.balance = 0; knockOut(S.npc, 1); }
      else if (name === "fail") { if (S.phase !== "rage") startRage(true); S.hp = 0; fail("broken"); }
      else if (name === "result") finish();
      return S.phase;
    }

    // ---------- NPC 행동 ----------
    function laneOf(x) { let k = 0; for (let i = 1; i < NL; i++) if (Math.abs(LANES[i] - x) < Math.abs(LANES[k] - x)) k = i; return k; }

    // 플레이어 속도에 맞춰 원하는 앞뒤 간격을 유지한다.
    function hold(n, gap, catchUp) {
      const cur = n.z - S.player.z;
      n.tv = clamp(S.player.vz + clamp((gap - cur) * 1.5, -11, catchUp || 12), 3, 62);
    }

    function throwTrash(n) {
      const dx = S.player.x - n.x, d = Math.abs(dx) > 1 ? sign(dx) : (rng() - 0.5) * 0.4;
      S.props.push({ kind: "trash", x: n.x + (Math.abs(d) === 1 ? d : -0.9), y: 1.2, z: n.z, vx: Math.abs(d) === 1 ? d * (1.5 + rng() * 2) : 0.9 + rng(), vy: 4 + rng() * 2, vz: n.vz - 9 - rng() * 4, r: rng() * 6, rv: 8, life: 3.5, look: Math.floor(rng() * 3) });
      emit("throw", { x: n.x, y: 1.2, z: n.z });
    }

    function dropBox(n) {
      S.props.push({ kind: "box", x: n.x + (rng() - 0.5) * 2.2, y: 2.4, z: n.z - n.hl - 0.4, vx: (rng() - 0.5) * 3.5, vy: 2.5, vz: n.vz - 5, r: rng() * 6, rv: 3 + rng() * 3, life: 8, look: Math.floor(rng() * 3) });
      emit("drop", { x: n.x, y: 1.5, z: n.z - n.hl });
    }

    function goState(n, st) { n.st = st; n.stT = 0; }

    function provokeAI(n, dt) {
      const p = S.player, cur = n.z - p.z, t = S.time;
      const cue = n.cue; n.cue = false;
      n.stT += dt; n.timer -= dt;
      n.acc = 13; n.brk = 15; n.latMax = 5; n.latK = 2.4; n.latA = 26; n.high = false; n.beam = 0; n.braking = false;
      switch (S.behavior) {
        case "slowlane": {
          const behind = p.x < -5.9;
          n.tx = LANES[0] + 0.15 * Math.sin(t * 0.7);
          if (behind && cur > 4 && cur < 15) n.tv = 20.5;        // 1차로에서 꿈쩍 않고 정속
          else hold(n, behind ? 11 : 5, 14);                     // 추월하려 하면 속도를 올린다
          break;
        }
        case "cutin": {
          if (n.st === 0) {                                      // 옆 차로에서 노린다
            if (n.goal === undefined || n.stT <= dt * 1.5) {
              const l = laneOf(p.x); n.side = l === 0 ? 1 : l === NL - 1 ? -1 : (n.side === 1 ? -1 : 1); n.goal = LANES[l + n.side];
            }
            n.tx = n.goal; hold(n, Math.abs(n.x - p.x) < 2.3 ? 7 : -0.5);
            if ((n.stT > 1.6 || (cue && n.stT > 0.8)) && cur < 3 && Math.abs(n.x - n.goal) < 0.7) goState(n, 1);
            if (n.stT > 6) goState(n, 0);
          } else if (n.st === 1) {                               // 깜빡이 없이 쑥
            hold(n, 9, 18); n.latMax = 12; n.latK = 5; n.latA = 60; n.tx = cur > 6.2 ? p.x : n.goal;
            if (cur > 6.2 && Math.abs(n.x - p.x) < 0.8) { goState(n, 2); emit("skid", { x: n.x, z: n.z - 1.5 }); n.thrown = 0; }
            if (n.stT > 4) goState(n, 0);
          } else {                                               // 급제동하고 쓰레기 투척
            n.tx = LANES[laneOf(n.x)];
            if (n.stT < 0.55) { n.tv = p.vz - 7; n.braking = true; } else hold(n, 8.5);
            if (n.stT > 0.7 + n.thrown * 0.55 && n.thrown < 3) { n.thrown++; throwTrash(n); }
            if (n.stT > 3.4) goState(n, 0);
          }
          break;
        }
        case "shoulder": {
          if (n.st === 0) { n.tx = SHOULDER; hold(n, -6.5); if ((n.stT > 1.2 && cur < -4.5) || n.stT > 4.5) goState(n, 1); }
          else if (n.st === 1) {
            n.tx = SHOULDER; hold(n, 13, 15); if (rng() < 0.4) emit("dust", { x: n.x + 0.6, z: n.z - n.hl });
            if (cur > 8) { goState(n, 2); emit("skid", { x: n.x, z: n.z }); }
          } else if (n.st === 2) {
            n.tx = LANES[laneOf(p.x)]; hold(n, 8.5); n.latMax = 11; n.latK = 4; n.latA = 50;
            if (n.stT > 0.8 && n.stT < 1.3) { n.tv = p.vz - 6; n.braking = true; }
            if (n.stT > 3.6) goState(n, 3);
          } else { n.tx = SHOULDER; hold(n, 6); n.latMax = 8; if (Math.abs(n.x - SHOULDER) < 0.4) goState(n, 0); }
          break;
        }
        case "weave": {
          n.latMax = 13; n.latK = 5; n.latA = 70;
          if (n.timer <= 0 || (cue && n.timer < 0.5)) {
            const l = laneOf(n.x), c = laneOf(p.x); let k = clamp(c - 2 + Math.floor(rng() * 5), 0, NL - 1); if (k === l) k = l === 0 ? 1 : l === NL - 1 ? l - 1 : l + (rng() < 0.5 ? 1 : -1);
            n.goal = LANES[k]; n.gapGoal = 7 + rng() * 10; n.timer = 0.85 + rng() * 0.5;
            emit("skid", { x: n.x, z: n.z - 1.6 });
          }
          n.tx = n.goal === undefined ? n.x : n.goal; hold(n, n.gapGoal || 12, 16);
          break;
        }
        case "drift": {
          n.tx = clamp(p.x * 0.4 + 5.4 * Math.sin(t * 0.8) + 1.3 * Math.sin(t * 2.1), -9.2, 10.1);
          n.latMax = 6; hold(n, 10 + 2.5 * Math.sin(t * 0.6));
          break;
        }
        case "stealth": {
          if (n.timer <= 0 || cue) { n.goal = rng() < 0.65 ? LANES[laneOf(p.x)] : LANES[clamp(laneOf(p.x) + (rng() < 0.5 ? 1 : -1), 0, NL - 1)]; n.timer = 3.4; }
          n.tx = n.goal === undefined ? LANES[MID] : n.goal; n.latMax = 3.4; hold(n, 10.5 + 3 * Math.sin(t * 0.5));
          break;
        }
        case "tailgate": {
          n.tx = p.x + 0.35 * Math.sin(t * 5); n.latMax = 8; n.latK = 4;
          hold(n, -(p.hl + n.hl) - 2.6 + 1.5 * Math.sin(t * 2.2));
          n.high = (t % 1.7) < 0.9; n.beam = n.high ? 0.45 : 0;      // 초당 1번보다 느리게 켰다 끈다
          if (cue || n.timer <= 0) { n.timer = 2.1; emit("npchorn", { x: n.x, z: n.z }); }
          break;
        }
        case "cargo": {
          n.tx = LANES[MID] + 0.9 * Math.sin(t * 0.9); n.latMax = 3; hold(n, 15);
          if (cue || n.timer <= 0) { n.timer = 2.3; dropBox(n); }
          break;
        }
        case "brakecheck": {
          n.tx = LANES[laneOf(p.x)]; n.latMax = 9; n.latK = 4;
          if (n.st === 0) {
            hold(n, 11, 15);
            if ((n.stT > 2.6 || (cue && n.stT > 1.2)) && cur < 15 && cur > 7) { goState(n, 1); emit("skid", { x: n.x, z: n.z - 1.5, big: 1 }); }
          } else { n.braking = true; n.brk = 26; n.tv = p.vz - 12; if (n.stT > 0.7 || cur < 5.6) goState(n, 0); }
          break;
        }
        default: {                                               // gang: 두목은 가운데 뒤에서 느긋하게
          n.tx = LANES[MID] + 0.2 * Math.sin(t); hold(n, 14.5);
        }
      }
    }

    function minionAI(g, dt) {
      const p = S.player, t = S.time;
      if (g.sq && S.phase === "rage" && S.npc.mode === "road") return;   // 협공 중에는 attackAI가 움직인다
      g.acc = 13; g.brk = 15; g.latMax = 5; g.latK = 2.6; g.latA = 30; g.braking = false;
      if (S.phase === "fall" || S.phase === "result" || S.phase === "fail") { g.tx = LANES[g.homeLane]; g.tv = 12; g.braking = g.vz > 13; return; }
      if (S.phase !== "rage") {                                  // 두목과 함께 다섯 차로를 모두 막는다
        g.tx = LANES[g.homeLane] - g.side * 0.3 * Math.max(0, Math.sin(t * 1.3 + g.idx)); hold(g, 9 + (g.idx === 1 || g.idx === 2 ? 1.6 : 0) + 0.7 * Math.sin(t * 0.8 + g.idx * 1.7));
        return;
      }
      if (S.npc.mode !== "road") { g.tx = g.x; hold(g, -16); return; }
      // 평소에는 바깥에서 기회를 노린다: 둘은 뒤, 둘은 멀리 앞
      const back = g.idx === 1 || g.idx === 2;
      g.tx = LANES[g.homeLane]; hold(g, back ? -12 : 23);
    }

    // ---------- 참교육: 살피기 -> 회피 -> 자리 잡기 -> 예고 -> 공격 -> 빈틈 ----------
    function initAi(n) { n.ai = "cruise"; n.aiT = 0; n.attackCd = 2.6; n.stamina = 100; n.atk = null; n.openT = 0; n.openHits = 0; n.lockT = 0; n.dodge = null; }
    function setAi(n, st) { n.ai = st; n.aiT = 0; }
    const inRoad = (x) => x > RAIL_L + 1.3 && x < RAIL_R - 1.3;
    function occupied(x, z, range, self) {
      for (const o of [S.player].concat(S.foes, S.traffic)) if (o !== self && (o.mode === "road" || o.mode === "lost") && Math.abs(o.x - x) < 2.3 && Math.abs(o.z - z) < range + o.hl) return true;
      return false;
    }

    // 내가 들이받으려 하는지 본다: 뒤에서 빠르게 접근하거나 옆에서 밀고 들어올 때
    function threat(n) {
      const p = S.player, dx = n.x - p.x, cur = n.z - p.z, len = n.hl + p.hl, close = p.vz - n.vz, T = TUNE[S.behavior];
      if (cur > 0 && Math.abs(dx) < p.hw + n.hw + 0.25 && close > 1.5 && cur - len < close * T.react + 1.2) return "rear";
      if (Math.abs(cur) < len - 0.2 && Math.abs(dx) < p.hw + n.hw + 2.0 && p.vx * sign(dx) > 3) return "side";
      return "";
    }

    function tryDodge(n, kind) {
      const p = S.player, T = TUNE[S.behavior];
      if (n.lockT > 0) return false;
      if (n.stamina < T.cost * HARD.cost) { openUp(n, OPEN_TIRED, "tired"); return true; }
      const skill = Math.min(0.95, T.skill + HARD.dodge) * (1 - assist()) * (S.rageTime > 80 ? 0.7 : 1);
      if (rng() > skill) { n.lockT = 0.9; return false; }        // 방심해서 못 피한다
      n.stamina -= T.cost * HARD.cost; S.dodges++;
      const away = sign(n.x - p.x || rng() - 0.5), tries = kind === "side" ? [away] : [away, -away];
      let d = null;
      for (const k of tries) { const x = n.x + k * 3.7; if (inRoad(x) && !occupied(x, n.z, 3.5, n)) { d = { kind: "lane", x }; break; } }
      if (!d) d = { kind: !occupied(n.x, n.z + 12, 8, n) ? "gas" : kind === "side" ? "brake" : "gas" };
      n.dodge = d; setAi(n, "dodge"); emit("dodge", { x: n.x, z: n.z, kind: d.kind });
      return true;
    }

    function openUp(n, time, why) {
      endFlank(n); n.atk = null; n.beam = 0; n.openT = n.openMax = time; n.openWhy = why; n.openHits = 0; n.openAge = 0;
      setAi(n, "open"); emit("open", { x: n.x, z: n.z, why });
    }

    // 살피기: 플레이어 앞에서 달리며 차로를 바꾼다.
    function cruise(n, cur) {
      const p = S.player, T = TUNE[S.behavior];
      if (cur > 34) n.tv = p.vz - 9; else if (cur > 18) n.tv = Math.min(T.base - 3, p.vz - 1);
      else if (cur > -3) n.tv = T.base; else n.tv = Math.max(30, p.vz + 10);
      n.tv = clamp(n.tv, 12, 58);
      if (cur < -3) { n.tx = p.x + (p.x > 0.5 ? -1 : 1) * 3.6; n.latMax = 8; n.timer = 0; return; }   // 뒤로 처지면 옆으로 추월
      if (S.behavior === "slowlane") { n.tx = LANES[0] + 0.3 * Math.sin(S.time); return; }
      if (S.behavior === "drift") { n.tx = clamp(n.driftX + 3.4 * Math.sin(S.time * 1.1), -9.2, 10.1); return; }
      if (n.timer <= 0) {
        n.timer = T.period * (1.0 + rng() * 0.6); const l = laneOf(n.x), k = clamp(l + (rng() < 0.5 ? -1 : 1), 0, NL - 1);
        n.goal = S.behavior === "shoulder" && rng() < 0.4 ? SHOULDER : LANES[k];
        if (S.behavior === "weave") emit("skid", { x: n.x, z: n.z - 1.6 });
      }
      n.tx = n.goal === undefined ? n.x : n.goal;
    }

    function startAttack(n, type) {
      const p = S.player;
      const okSide = (s) => inRoad(p.x + s * 3.8);
      let side = p.x > 0.5 ? -1 : 1;                             // 가까운 가드레일 쪽으로 밀 수 있는 옆자리
      if (!okSide(side) || occupied(p.x + side * 3.8, p.z, 3, n)) side = okSide(-side) ? -side : side;
      const A = { type, side, hit: 0, expo: 0, x: p.x, v: p.vz, n: 0, stuck: 0, cars: null };
      if (type === "squeeze") {
        if (!okSide(1) || !okSide(-1)) return startAttack(n, "ram");
        if (S.behavior === "gang") {
          const m = S.foes.filter((f) => f.role === "minion" && f.mode === "road");
          if (m.length < 2) return startAttack(n, "ram");
          const near = m.sort((a, b) => Math.abs(a.z - p.z) - Math.abs(b.z - p.z)).slice(0, 2).sort((a, b) => a.x - b.x);
          A.cars = [{ car: near[0], side: -1 }, { car: near[1], side: 1 }];
        } else {
          let c = null, bd = 34; for (const o of S.traffic) { const d = Math.abs(o.z - p.z); if (d < bd && o.type !== "truck") { bd = d; c = o; } }
          if (!c) { c = spawnCiv(-15, clamp(laneOf(p.x) - side, 0, NL - 1)); if (c) c.vz = p.vz; }
          if (!c) return startAttack(n, "ram");
          A.cars = [{ car: n, side }, { car: c, side: -side }];
        }
        for (const f of A.cars) f.car.sq = f;
      }
      n.atk = A; setAi(n, "setup"); emit("setup", { attack: type });
    }
    function endFlank(n) { if (n.atk && n.atk.cars) for (const f of n.atk.cars) { f.car.sq = null; if (f.car.role === "civ") { f.car.lane = laneOf(f.car.x); f.car.shoved = 2; } } }
    function nextAttack(n) { const list = ATTACKS[S.behavior]; startAttack(n, list[S.atkSeq++ % list.length]); }

    function flank(f, A, go) {                                   // 양옆 차 움직임
      const c = f.car, p = S.player; c.acc = 20; c.brk = 20; c.latK = 4; c.latA = 60; c.braking = false;
      if (go) { c.tx = A.x + f.side * 0.3; c.latMax = 7.5; c.tv = A.v; }
      else {
        const cur = c.z - p.z, wrong = (c.x - p.x) * f.side < 2.2;
        // 반대편에 있으면 뒤나 앞으로 돌아서 자리를 바꾼다(플레이어를 뚫고 지나가지 않는다).
        if (wrong && Math.abs(cur) < 7) { c.tx = c.x; c.tv = p.vz + (cur > 0 ? 11 : -11); } else { c.tx = p.x + f.side * 3.9; c.latMax = 11; hold(c, wrong ? (cur > 0 ? 8.5 : -8.5) : 0, 18); }
      }
    }

    function attackAI(n, dt, cur) {
      const p = S.player, A = n.atk, D = ATK[A.type], t = n.aiT, dx = n.x - p.x, st = n.ai, len = n.hl + p.hl; let ready = false;
      n.acc = 18; n.brk = 18; n.latMax = 9; n.latK = 4; n.latA = 60;
      // 앞자리로 가기: 옆 차로로 추월한 뒤 앞으로 들어온다.
      const front = (gap) => {
        if (cur >= len + 1) { n.tx = p.x; hold(n, gap, 16); return; }
        if (Math.abs(dx) < 2.1) { sidestep(); if (cur > 0) n.tv = p.vz + 12; return; }
        n.tx = Math.abs(dx) < 3.2 ? p.x + sign(dx) * 3.8 : n.x; n.tv = p.vz + 13;
      };
      // 플레이어와 같은 차로에서 벗어난다. 갈 곳을 한 번 정하면 끝까지 가므로 끝없이 쫓고 쫓기지 않는다.
      const sidestep = () => {
        if (A.lx === undefined || (Math.abs(n.x - A.lx) < 0.7 && Math.abs(dx) < 2.4)) {
          const first = Math.abs(dx) > 0.4 ? sign(dx) : A.side; let best = first, bs = -1e9;
          for (const k of [first, -first]) for (const d of [7.4, 3.8]) { const x = p.x + k * d; if (!inRoad(x)) continue; const sc = (k === first ? 2 : 0) + d * 0.2 - (occupied(x, n.z, 5, n) ? 4 : 0); if (sc > bs) { bs = sc; best = x; } }
          A.lx = best;
        }
        n.tx = A.lx; n.latMax = 12.5; n.latA = 90; n.latK = 6; n.tv = cur > len + 4 ? p.vz - 8 : cur > 0 ? p.vz + 1 : p.vz - 1;
        if (cur > 0 && cur < 14) A.stuck += dt;                  // 바짝 따라붙으면 상대가 당황해 빈틈을 보인다
      };
      const beside = (gap) => {                                  // 옆자리로 가기
        if (Math.abs(dx) < 2.2 && cur > -len - 1) { sidestep(); return; }
        if (Math.abs(dx) >= 2.2) A.side = sign(dx);
        n.tx = p.x + A.side * 3.6; if (!inRoad(n.tx)) n.tx = n.x; hold(n, gap, 18);
        if (cur < -len && Math.abs(dx) < 2.4) n.tv = Math.min(n.tv, p.vz + 1);
      };
      const behind = (gap) => {                                  // 뒷자리로 가기
        if (cur <= -len - 0.8) { n.tx = p.x; hold(n, gap, 14); return; }
        if (Math.abs(dx) < 2.2) { sidestep(); return; }
        n.tx = n.x; n.tv = p.vz - 14; n.brk = 26;
      };
      switch (A.type) {
        case "highbeam":
          if (S.behavior === "stealth") n.lights = st === "go";  // 꺼 두었던 등을 갑자기 켠다
          if (st === "setup") { behind(-10); ready = cur < -6 && cur > -17 && Math.abs(dx) < 1.3; A.x = p.x; }
          else {
            const w = Math.abs(p.x - A.x) < 1.1 ? 2.2 : 0.25; A.x += clamp(p.x - A.x, -w * dt, w * dt);   // 옆 차로로 빠지면 따라오지 못한다
            n.tx = A.x; n.latK = 6; hold(n, -9.5, 14); n.high = true; n.beam = st === "warn" ? 0.3 * Math.min(1, t / 0.5) : 1;
          }
          break;
        case "ram":
          if (st !== "go") {
            beside(0); if (st === "warn") n.tx = p.x + A.side * 4.0;
            ready = Math.abs(cur) < 2.6 && Math.abs(dx) > 2.2 && Math.abs(dx) < 4.9; A.x = p.x - A.side * 2.4;
            if (st === "warn" && t > 0.25) n.tv = A.v; else A.v = p.vz;   // 속도를 먼저 정하므로 그 뒤에 감속하거나 부스터를 쓰면 빗나간다
          } else { n.tx = clamp(A.x, RAIL_L + 1, RAIL_R - 1); n.latMax = 10.5; n.latA = 85; n.latK = 6; n.tv = A.v; }
          break;
        case "brakecheck":
          if (st === "setup") { front(10.5); ready = cur > 7.2 && cur < 15 && Math.abs(dx) < 1.2; A.x = p.x; }
          else if (st === "warn") { n.tx = A.x; hold(n, 10, 14); n.braking = Math.floor(t * 5) % 2 === 0; A.v = p.vz; }
          else { n.tx = A.x; n.braking = true; n.brk = 34; n.tv = Math.max(5, A.v - 23); }
          break;
        case "trash": case "cargo": {
          const box = A.type === "cargo", gap = box ? 13 : 10.5;
          if (st === "setup") {
            if (cur < 5) front(11); else { n.tx = Math.abs(dx) > 4 ? p.x + sign(dx) * 3.6 : n.x; hold(n, gap, 16); }
            ready = cur > (box ? 8.5 : 7) && cur < 20 && Math.abs(dx) < 4.6;
          } else {
            hold(n, gap, 14); n.tx = n.x;
            if (st === "warn") { if (t < 0.15) A.x = p.x; } else if (t > A.n * (box ? 0.38 : 0.34) && A.n < (box ? 5 : 3)) { throwAt(n, A, box); A.n++; }
          }
          break;
        }
        case "smoke":
          if (st === "setup") { front(9); ready = cur > 6 && cur < 14 && Math.abs(dx) < 1.4; A.x = p.x; }
          else {
            const w = Math.abs(p.x - A.x) < 1.2 ? 1.6 : 0.3; A.x += clamp(p.x - A.x, -w * dt, w * dt); n.tx = A.x; hold(n, 9, 14); A.n -= dt;
            if (A.n <= 0) { A.n = st === "go" ? 0.04 : 0.16; emit("exhaust", { x: n.x, z: n.z - n.hl, vz: n.vz, big: st === "go" }); }
          }
          break;
        case "spin":
          if (st !== "go") {
            beside(-3.3); if (st === "warn") n.tx = p.x + A.side * 3.0;
            ready = Math.abs(cur + 3.3) < 1.5 && Math.abs(dx) > 2.0 && Math.abs(dx) < 4.6; A.x = p.x - A.side * 1.2; A.v = p.vz;
          } else { n.tx = clamp(A.x, RAIL_L + 1, RAIL_R - 1); n.latMax = 9; n.latA = 80; n.latK = 6; n.tv = A.v + 2; }
          break;
        case "squeeze": {
          const go = st === "go", lock = st === "warn" && t > 0.35; if (!go) { A.x = p.x; if (!lock) A.v = p.vz; }
          for (const f of A.cars) { flank(f, A, go); if (lock) f.car.tv = A.v; }
          if (S.behavior === "gang") { n.tx = LANES[laneOf(p.x)]; hold(n, 14, 14); }
          ready = A.cars.every((f) => Math.abs(f.car.z - p.z) < 2.3 && Math.abs(f.car.x - p.x - f.side * 3.9) < 1.1);
          if (st === "setup" && (A.cars.some((f) => f.car.mode !== "road") || !inRoad(p.x + 3.8) || !inRoad(p.x - 3.8))) { endFlank(n); n.atk = null; setAi(n, "cruise"); n.attackCd = 0.4; return; }
          break;
        }
      }
      if (st === "setup") {
        if (A.stuck > 2.0) { openUp(n, OPEN_TIRED, "pressed"); return; }
        if (ready) { setAi(n, "warn"); emit("warn", { attack: A.type, x: n.x, z: n.z }); if (A.type !== "highbeam") emit("npchorn", { x: n.x, z: n.z }); }
        else if (t > D.setup) { endFlank(n); n.atk = null; setAi(n, "cruise"); n.attackCd = 0.3; }   // 자리를 못 잡으면 다른 공격
      } else if (st === "warn") { if (t >= D.warn) { setAi(n, "go"); emit("attack", { attack: A.type, x: n.x, z: n.z }); } }
      else if (t >= D.go) {
        if (A.type === "highbeam" && A.expo > 1.1) A.hit++;
        if (A.type === "smoke" && A.expo > 1.0) A.hit++;
        const hit = A.hit > 0; if (hit) S.taken++; else S.evades++;
        if (A.type === "squeeze" && !hit) for (const f of A.cars) if (f.car !== n) { f.car.stagger = 0.9; f.car.rollV += f.side * 2; }
        emit("attackEnd", { attack: A.type, hit, x: n.x, z: n.z }); openUp(n, hit ? OPEN_HIT : OPEN_MISS, hit ? "hit" : "miss");
      }
    }

    // 예고 순간에 내가 있던 자리로 던진다. 옆 차로로 비키면 맞지 않는다.
    function throwAt(n, A, box) {
      const p = S.player, T = box ? 0.75 : 0.8, aim = A.x + (box ? -A.side * [0, 3.5, 1.4, -0.4, 4.6][A.n] : (rng() - 0.5) * 0.9), z0 = n.z - (box ? n.hl + 0.4 : 0);
      const o = { kind: box ? "box" : "trash", atk: true, x: n.x + (box ? 0 : 0.9 * sign(aim - n.x || 1)), y: box ? 2.6 : 1.3, z: z0, vx: 0, vy: box ? 5.5 : 7.6, vz: 0, r: rng() * 6, rv: box ? 4 : 8, life: box ? 7 : 3, look: Math.floor(rng() * 3) };
      o.vx = (aim - o.x) / T; o.vz = p.vz - (z0 - p.z - 1) / T * (box ? 0.7 : 1);
      S.props.push(o); emit(box ? "drop" : "throw", { x: o.x, y: 1.4, z: o.z });
    }

    // 빈틈: 비틀거리며 느려진다. 닿을 수 있는 거리에 있을 때만 시간이 제대로 흐른다.
    function openMove(n, dt, cur) {
      const p = S.player; n.openAge += cur < 0 ? dt * 0.5 : dt; n.latMax = 3.5; n.acc = 18; n.brk = 14; n.high = false;
      n.openT -= dt * (cur > 9 || cur < -2 ? 0.08 : 1);
      if (cur < -2) {                                            // 뒤에 있으면 옆 차로로 나와 앞질러 준다
        if (Math.abs(n.x - p.x) < 3) { const k = p.x > 0.5 ? -1 : 1; n.tx = p.x + k * 3.6; n.latMax = 9; n.latA = 50; } else n.tx = n.x;
        n.tv = Math.abs(n.x - p.x) < 2.1 ? p.vz - 2 : p.vz + 16; n.acc = 26;
      } else { n.tx = clamp(n.x, RAIL_L + 1.5, RAIL_R - 1.5) + Math.sin(S.time * 7) * 0.5; n.tv = cur > 5 ? Math.max(12, Math.min(26, p.vz - 9)) : Math.max(14, p.vz - 3); }
      if (n.openT <= 0 || n.openAge > 7 || (n.openHits >= 2 && n.stagger <= 0)) { setAi(n, "recover"); n.stamina = Math.min(100, n.stamina + 45); emit("recover", {}); }
    }

    function rageAI(n, dt) {
      const p = S.player, cur = n.z - p.z, T = TUNE[S.behavior];
      n.cue = false; n.timer -= dt; n.attackCd -= dt; n.aiT += dt; if (n.lockT > 0) n.lockT -= dt;
      n.acc = 11; n.brk = 13; n.latMax = T.lat; n.latK = 3; n.latA = 36; n.braking = false; n.high = false; n.beam = 0;
      if (S.behavior === "stealth") n.lights = false;
      if (n.driftX === undefined || n.ai !== "cruise") n.driftX = n.x;
      if (n.ai !== "open") n.stamina = Math.min(100, n.stamina + 4 * dt);
      switch (n.ai) {
        case "cruise": {
          cruise(n, cur); const th = threat(n);
          if (th && tryDodge(n, th)) break;
          if (n.attackCd <= 0 && n.stagger <= 0) nextAttack(n);
          break;
        }
        case "dodge": {
          const d = n.dodge;
          if (d.kind === "lane") { n.tx = d.x; n.latMax = 13; n.latK = 7; n.latA = 95; n.tv = Math.max(26, p.vz - 2); }
          else if (d.kind === "gas") { n.tx = n.x; n.acc = 34; n.tv = p.vz + 15; } else { n.tx = n.x; n.brk = 32; n.tv = Math.max(8, p.vz - 14); n.braking = true; }
          if (n.aiT > 0.6) { setAi(n, "cruise"); n.goal = n.x; n.timer = 1; nextAttack(n); n.atk.counter = true; }   // 피한 다음에는 바로 반격
          break;
        }
        case "open": openMove(n, dt, cur); break;
        case "recover":
          n.acc = 20; n.tv = p.vz + 9; n.tx = Math.abs(n.x - p.x) < 2.6 && cur < 6 ? n.x + sign(n.x - p.x || 1) * 2 : n.x; if (!inRoad(n.tx)) n.tx = n.x;
          if (n.aiT > 0.9) { setAi(n, "cruise"); n.attackCd = T.attack * HARD.pace * (0.8 + rng() * 0.4); }
          break;
        default: {
          const A = n.atk, th = n.ai === "setup" && !n.sq && !A.counter ? threat(n) : "";   // 피한 직후의 반격은 끝까지 밀고 나간다
          if (th && tryDodge(n, th)) { if (A.cars) for (const f of A.cars) f.car.sq = null; n.atk = null; break; }
          attackAI(n, dt, cur);
        }
      }
    }

    // ---------- 눈부심, 매연, 앞유리 얼룩 ----------
    function senses(dt) {
      const p = S.player; let target = 0; const drive = S.phase === "provoke" || S.phase === "argue" || S.phase === "rage", A = S.npc.atk;
      if (drive) for (const f of S.foes) if (f.beam > 0 && f.mode === "road") {
        const d = p.z - f.z; if (d > 3 && d < 28 && Math.abs(f.x - p.x) < 1.9) target = Math.max(target, f.beam);
      }
      if (target > 0) S.mirrorT = 3; else if (S.mirrorT > 0) { S.mirrorT -= dt; if (S.mirrorT <= 0 && S.mirrorDown) { S.mirrorDown = false; emit("mirror", { down: false }); } }
      if (S.mirrorDown) target *= 0.28;                          // 룸미러를 꺾으면 크게 줄어든다
      if (A && A.type === "highbeam" && S.npc.ai === "go" && target > 0.5) A.expo += dt;
      if (S.blindT > 0.35) target = Math.min(target, 0.72);      // 거의 안 보이는 시간은 한 번에 0.6초를 넘지 않는다
      S.glare = clamp(S.glare + clamp(target - S.glare, -0.72 * dt, 2.0 * dt), 0, 1);   // 부드럽게 오르고, 잔상은 1~2초
      if (S.glare > 0.88) S.blindT += dt; else if (S.glare < 0.25) S.blindT = 0;
      let sm = 0; if (drive && A && A.type === "smoke" && S.npc.ai === "go") { const d = S.npc.z - p.z; if (d > 2 && d < 20 && Math.abs(S.npc.x - p.x) < 2.2) { sm = 1; A.expo += dt; } }
      S.smoke = clamp(S.smoke + (sm ? 1.5 : -0.9) * dt, 0, 1);
      if (S.mud.length) { for (const m of S.mud) m.t += dt; S.mud = S.mud.filter((m) => m.t < m.life); }
    }

    // 확인용: 자리를 잡은 상태에서 바로 예고부터 시작한다.
    function forceAttack(type) {
      if (!ATK[type]) return false;
      if (S.phase !== "rage" || S.npc.mode !== "road") startRage(true);
      const n = S.npc, p = S.player; endFlank(n); n.atk = null; S.traffic = S.traffic.filter((c) => Math.abs(c.z - p.z) > 32); n.stagger = 0;
      startAttack(n, type); const A = n.atk;
      const put = (c, x, gap) => { c.x = c.px = x; c.z = c.pz = p.z + gap; c.vz = p.vz; c.vx = 0; };
      const at = { highbeam: [p.x, -9.5], ram: [p.x + A.side * 3.8, 0], brakecheck: [p.x, 10.5], trash: [p.x, 10.5], cargo: [p.x, 13], smoke: [p.x, 9], spin: [p.x + A.side * 2.9, -3.3], squeeze: [p.x, 14] }[A.type];
      put(n, at[0], at[1]); if (A.cars) for (const f of A.cars) put(f.car, p.x + f.side * 3.9, 0);
      setAi(n, "warn"); emit("warn", { attack: A.type, x: n.x, z: n.z });
      return A.type;
    }

    // ---------- 차 움직임 ----------
    function moveCar(v, dt) {
      if (v.mode === "gone") return;
      if (v.mode === "air") {
        v.vy -= GRAV * dt; v.x += v.vx * dt; v.y += v.vy * dt; v.z += v.vz * dt;
        v.vz *= Math.exp(-0.25 * dt); v.vx *= Math.exp(-0.15 * dt);
        v.roll += v.rollV * dt; v.pitch += v.pitchV * dt; v.spin += v.spinV * dt; v.yaw = v.lean + v.spin;
        if (v.y < GROUND + 0.7) { v.y = GROUND + 0.7; landed(v); }
        return;
      }
      const lost = v.mode === "lost" || v.mode === "breaking";
      if (lost) {
        const want = v.lostDir * 14;
        v.vx += clamp(want - v.vx, -34 * dt, 34 * dt);
        v.vz += clamp(24 - v.vz, -9 * dt, 0);
        v.spinV = clamp(v.spinV + v.lostDir * 5 * dt, -5, 5); v.spin += v.spinV * dt;
      } else {
        if (v.stagger > 0) { v.stagger -= dt; v.vx *= Math.exp(-1.5 * dt); }
        else {
          const want = clamp((v.tx - v.x) * v.latK, -v.latMax, v.latMax);
          v.vx += clamp(want - v.vx, -v.latA * dt, v.latA * dt);
        }
        v.vz = Math.max(0, v.vz + clamp(v.tv - v.vz, -v.brk * dt, v.acc * dt));
        v.spinV += (-v.spin * 38 - v.spinV * 7) * dt; v.spin += v.spinV * dt;
      }
      v.x += v.vx * dt; v.z += v.vz * dt;
      const ay = Math.atan2(v.vx, Math.max(10, v.vz)) * 1.15;
      v.lean += (ay - v.lean) * Math.min(1, dt * 12);
      v.yaw = v.lean + v.spin;
      const rollGoal = lost ? v.lostDir * 0.32 : clamp(-v.vx * 0.012, -0.12, 0.12);
      v.rollV += ((rollGoal - v.roll) * 90 - v.rollV * 9) * dt; v.roll += v.rollV * dt;
      const pitchGoal = v.braking ? 0.05 : 0;                    // 양수 = 앞이 숙여짐
      v.pitchV += ((pitchGoal - v.pitch) * 90 - v.pitchV * 10) * dt; v.pitch += v.pitchV * dt;
      v.roll = clamp(v.roll, -0.6, 0.6); v.pitch = clamp(v.pitch, -0.3, 0.3);
      if (v.hitCd > 0) v.hitCd -= dt;
      if (v.scrapeCd > 0) v.scrapeCd -= dt;
    }

    function gapAt(side, z) {
      for (const b of S.breaks) if (b.side === side && z > b.z0 && z < b.z1) return true;
      return false;
    }

    function breakRail(v, side) {
      S.breaks.push({ side, z0: v.z - 5, z1: v.z + 9 });
      if (S.breaks.length > 12) S.breaks.shift();
      emit("railbreak", { side, x: side > 0 ? RAIL_R : RAIL_L, y: 0.6, z: v.z, vz: v.vz });
    }

    // 상대가 떨어지는 순간에는 나까지 떨어지지 않게 도로로 되돌린다.
    function keepPlayer() {
      const p = S.player;
      if (p.mode !== "breaking") return;
      p.mode = "road"; p.vx = 0; p.x = clamp(p.x, RAIL_L + p.hw, RAIL_R - p.hw); p.spin = p.spinV = 0;
    }

    function rails(v, dt) {
      if (v.mode === "air" || v.mode === "gone") return;
      const side = v.x > 0.5 ? 1 : -1;
      const lim = side > 0 ? RAIL_R - v.hw : RAIL_L + v.hw;
      if (v.mode !== "breaking" && (v.x - lim) * side > 0) {
        const spd = Math.max(0, v.vx * side), rage = S.phase === "rage";
        const isP = v.role === "player", foe = v.boss || v.role === "minion";
        if (rage && (foe || (isP && S.npc.mode === "road")) && gapAt(side, v.z) && (!v.boss || v.mode === "lost" || v.balance < 25)) { v.mode = "breaking"; v.lostDir = side; if (v.boss) keepPlayer(); }
        else if (foe && (v.mode === "lost" || (rage && spd > 6 && v.balance < (v.boss ? 8 : 28)))) {
          v.mode = "breaking"; v.lostDir = side; v.vx = side * Math.max(8.5, spd); breakRail(v, side); if (v.boss) keepPlayer();
        } else if (isP && rage && S.npc.mode === "road" && spd > 12.4) {
          v.mode = "breaking"; v.lostDir = side; breakRail(v, side);
        } else {
          v.x = lim; v.vx = spd > 1.5 ? -side * spd * 0.35 : 0;
          if (spd > 3 && v.hitCd <= 0) {
            v.hitCd = 0.3; v.rollV += side * spd * 0.25; v.spinV -= side * spd * 0.35;
            emit("railhit", { x: v.x + side * v.hw, y: 0.6, z: v.z, power: spd, player: isP, vz: v.vz });
            if (isP) hurt(spd * 0.7);
            if (foe && rage) damage(v, spd * 0.8 * (v.boss ? TUNE[S.behavior].tough : 1), side);
          } else if (v.scrapeCd <= 0 && v.vz > 5) { v.scrapeCd = 0.06; emit("scrape", { x: v.x + side * v.hw, y: 0.5, z: v.z, side, vz: v.vz }); }
        }
      }
      if (v.mode === "breaking" && (v.x > EDGE_R || v.x < EDGE_L)) fallOff(v);
    }

    function fallOff(v) {
      const side = v.x > 0 ? 1 : -1;
      v.mode = "air"; v.vy = 3.2; v.vx = side > 0 ? clamp(v.vx, 5.5, 8.5) : -clamp(-v.vx, 4, 5);   // 왼쪽은 반대편 고가도로에 닿지 않게
      v.vz = Math.min(v.vz, 24); v.rollV = side * (2.6 + rng()); v.pitchV = 0.9 + rng() * 0.8; v.spinV = side * (0.8 + rng());
      if (v.boss) {
        S.fallSide = side; S.explodedAt = -1; S.boosting = false;
        setPhase("fall"); say("npc", S.story.fall, S.story.id + "_fall_0", 0.8);
      } else if (v.role === "minion") { S.bonus += 700; emit("minion", { x: v.x, y: v.y, z: v.z }); }
      else if (v.role === "player") { S.fallSide = side; fail("fall"); }
      emit("falloff", { x: v.x, y: v.y, z: v.z });
    }

    function landed(v) {
      v.mode = "gone"; v.vx = v.vy = v.vz = 0;
      emit("explode", { x: v.x, y: GROUND, z: v.z, size: v.role === "minion" ? 0.7 : 1, boss: !!v.boss });
      if ((v.boss && S.phase === "fall") || (v.role === "player" && S.phase === "fail")) {
        S.explodedAt = S.phaseTime;
        S.chute = { x: v.x, y: GROUND + 2, z: v.z, vx: S.fallSide * 2.5, vy: 33, vz: 3, open: 0, spin: 0, t: 0, px: v.x, py: GROUND + 2, pz: v.z, who: v.role };
      }
    }

    // 폭발 뒤 튀어 올라 낙하산을 편다.
    function moveChute(dt) {
      const c = S.chute; if (!c) return;
      c.px = c.x; c.py = c.y; c.pz = c.z; c.t += dt;
      if (c.vy > 1 && c.open === 0) { c.vy -= GRAV * dt; c.spin += 9 * dt; }
      else {
        if (c.open === 0) emit("chute", { x: c.x, y: c.y, z: c.z });
        c.open = Math.min(1, c.open + dt * 3); c.vy += (-3.4 - c.vy) * Math.min(1, dt * 4);
        c.spin += (Math.round(c.spin / (Math.PI * 2)) * Math.PI * 2 - c.spin) * Math.min(1, dt * 6);
      }
      c.x += c.vx * dt; c.y = Math.max(GROUND + 1, c.y + c.vy * dt); c.z += c.vz * dt;
    }

    // ---------- 충돌 ----------
    function hurt(d) {
      d *= 1 - assist();
      if (S.phase === "rage") {
        S.hp = Math.max(0, S.hp - d);
        if (S.hp <= 0 && S.player.mode === "road" && S.npc.mode === "road") { emit("broken", { x: S.player.x, y: 0.8, z: S.player.z }); fail("broken"); }
      } else if (S.phase === "provoke" || S.phase === "argue") S.hp = Math.max(40, S.hp - d * 0.5);
    }

    function damage(v, d, dir) {
      if (v.mode !== "road") return;
      d *= (v.boss ? HARD.hold : 1) * (1 + assist()) * (1 + clamp((S.rageTime - HARD.ease) * 0.05, 0, 2));   // 오래 걸리면 조금씩 쉽게
      v.balance = Math.max(0, v.balance - d);
      if (v.balance <= 0) knockOut(v, dir);
    }

    // 균형 상실: 가까운 쪽 가드레일로 미끄러진다.
    function knockOut(v, dir) {
      const p = S.player;
      if (Math.abs(p.z - v.z) < 6 && (p.x - v.x) * dir > 0) dir = -dir;   // 플레이어가 막은 쪽은 피한다
      if (v.boss) { keepPlayer(); endFlank(v); v.atk = null; v.beam = 0; v.high = false; }   // 하던 공격과 상향등을 끝낸다
      v.balance = 0; v.mode = "lost"; v.lostDir = dir; v.vx = dir * Math.max(6, Math.abs(v.vx)); v.stagger = 0;
      emit("knockout", { x: v.x, y: 0.8, z: v.z, boss: !!v.boss });
    }

    // 빈틈에 맞으면 피해가 크다.
    const openMul = (n) => (n.boss && n.ai === "open" ? OPEN_DAMAGE : n.boss ? GUARD : 1);
    const going = (n, type) => !!n.boss && n.ai === "go" && !!n.atk && n.atk.type === type;
    function pit(p, n) {                                         // 뒤 모서리를 밀려 차가 돈다
      n.atk.hit++; p.spinT = 1.5; p.spinDir = -n.atk.side; p.spinV += p.spinDir * 3; hurt(5 * HARD.bite); emit("pit", { x: p.x, z: p.z });
    }

    function countHit(v, d) {
      S.hits++; S.combo = S.comboT > 0 ? S.combo + 1 : 1; S.comboT = 3.2; S.maxCombo = Math.max(S.maxCombo, S.combo);
      S.bonus += 40 + 25 * Math.min(8, S.combo - 1);
      const lines = S.story.hit;
      if (v.boss && S.hitLineCd <= 0 && lines && lines.length && v.mode === "road") {
        const k = S.hitLine++ % lines.length; say("npc", lines[k], S.story.id + "_hit_" + k); S.hitLineCd = S.line.dur;
      }
      const open = !!v.boss && v.ai === "open"; if (open) v.openHits++;
      return { combo: S.combo, dmg: Math.round(d), open };
    }

    function collideFoe(p, n, dt) {
      if (n.mode === "air" || n.mode === "gone" || p.mode !== "road") return;
      const dx = n.x - p.x, dz = n.z - p.z;
      const ox = p.hw + n.hw - Math.abs(dx), oz = p.hl + n.hl - Math.abs(dz);
      if (ox <= 0 || oz <= 0) return;
      const rage = S.phase === "rage", tough = n.boss ? TUNE[S.behavior].tough : 1;
      const weak = n.boss ? 0.7 + 0.7 * (1 - n.balance / 100) : 1 + 0.8 * (1 - n.balance / 100);   // 버티기가 줄수록 더 크게 밀린다
      const cx = p.x + dx * 0.5, cz = p.z + dz * 0.5;
      if (ox * 1.5 < oz) {                                        // 옆면 충돌
        const s = sign(dx), rel = (p.vx - n.vx) * s, share = rage ? 0.75 : 0.2;
        const flankHit = !!n.sq && S.npc.ai === "go", mine = !flankHit && !going(n, "ram") && !going(n, "spin") && p.vx * s >= -n.vx * s;
        n.x += s * ox * share; p.x -= s * ox * (1 - share);
        if (rel > 0) {
          if (rage) { n.vx += s * rel * (mine ? 1.15 * weak : 0.5) / Math.pow(n.m, 0.35); p.vx -= s * rel * (mine ? 0.45 : 0.95); }
          else { n.vx += s * rel * 0.3; p.vx -= s * rel * 0.85; }
        }
        if (rel > 2.2 && n.hitCd <= 0) {
          n.hitCd = 0.32; n.stagger = Math.max(n.stagger, (rage ? 0.4 : 0.12) + rel * 0.03);
          n.rollV += s * rel * 0.55; p.rollV -= s * rel * 0.3; n.spinV += s * sign(-dz) * rel * 0.3;
          let info = null;
          if (rage) {
            const d = (4.5 + rel * 1.0) * tough * (mine ? openMul(n) : 0.25);
            info = mine ? countHit(n, d) : null;
            damage(n, d, s);
            if (!mine) {
              p.knockT = 0.9;
              if (going(n, "spin")) pit(p, n); else { hurt((3.5 + Math.min(6, rel * 0.45)) * HARD.bite); if ((going(n, "ram") || flankHit) && S.npc.atk) S.npc.atk.hit++; }
            }
          } else hurt(3);
          emit("hit", { x: cx, y: 0.7, z: cz, power: rel * 1.4, mine, info, nx: s, vz: p.vz, rage });
        } else if (rage && n.mode === "road") {                   // 붙어서 계속 밀기
          if (S.steer * s > 0.2) { n.vx += s * 10 * dt * weak; damage(n, 7 * tough * openMul(n) * dt, s); }
          if (n.scrapeCd <= 0) { n.scrapeCd = 0.05; emit("scrape", { x: p.x + s * p.hw, y: 0.6, z: cz, side: s, vz: p.vz }); }
        }
      } else {                                                    // 앞뒤 충돌
        const s = sign(dz), trap = going(n, "brakecheck") && s > 0, mine = s > 0 && !trap;
        let rel = (p.vz - n.vz) * s;
        n.z += s * oz * 0.6; p.z -= s * oz * 0.4;
        if (rel > 0) { p.vz -= s * rel * 0.8; n.vz += s * rel * (rage ? 0.75 : 0.5); }
        if (rage && mine && n.mode === "road" && (S.input.accel || S.boosting)) {
          // 범퍼를 붙이고 계속 밀면 상대가 점점 버티지 못하고 한 번씩 크게 미끄러진다.
          n.pushT = (n.pushT || 0) + dt; damage(n, 4 * tough * openMul(n) * dt, n.x > 0.5 ? 1 : -1);
          if (n.pushT > 0.5) { n.pushT = 0; rel = Math.max(rel, 5); p.vz -= 2; n.vz += 3; }
        }
        if (rel <= 2.2 || n.hitCd > 0) return;
        n.hitCd = 0.32; n.pushT = 0;
        // 정면으로 박아도 상대가 미끄러져 옆으로 밀린다.
        const dir = Math.abs(dx) > 0.35 ? sign(dx) : (n.x > 0.5 ? 1 : -1);
        n.pitchV += (mine ? 1.6 : -1) + rel * 0.08; p.pitchV += rel * 0.08;
        if (rage) {
          const boosted = S.boosting && mine;
          n.stagger = 0.55 + rel * 0.02;
          n.vx += dir * (3.6 + rel * 0.3) * weak / Math.pow(n.m, 0.35);
          n.spinV += -dir * (2 + rel * 0.22); n.rollV += dir * (1.2 + rel * 0.1);
          const d = (5 + rel * 0.6 + (boosted ? 3 : 0)) * tough * (mine ? openMul(n) : 0.25);
          if (trap) { n.atk.hit++; p.knockT = 0.9; }
          const info = mine ? countHit(n, d) : null;
          damage(n, d, dir); hurt(mine ? rel * 0.1 : (3.5 + Math.min(6.5, rel * 0.4)) * HARD.bite);
          emit("hit", { x: cx, y: 0.7, z: cz, power: rel, mine, info, nx: 0, vz: p.vz, rage, boosted, trap });
        } else { n.vx += dir * 0.8; hurt(2); emit("hit", { x: cx, y: 0.7, z: cz, power: rel * 0.7, mine, nx: 0, vz: p.vz, rage }); }
      }
    }

    function collideCiv(v, c, isPlayer) {
      if (v.mode === "air" || v.mode === "gone") return;
      const dx = c.x - v.x, dz = c.z - v.z;
      const ox = v.hw + c.hw - Math.abs(dx), oz = v.hl + c.hl - Math.abs(dz);
      if (ox <= 0 || oz <= 0) return;
      const s = Math.abs(dx) > 0.05 ? sign(dx) : (c.x > 0.5 ? -1 : 1);
      if (!isPlayer) {                                            // NPC는 다른 차를 밀치고 지나간다
        c.vx = s * Math.max(4, Math.abs(c.vx)); c.x += s * Math.min(ox, 0.12); c.stagger = 0.25; c.rollV += s * 0.2;
        if (c.civCd <= 0) { c.civCd = 1.5; c.shoved = 1.5; emit("scrape", { x: v.x + s * v.hw, y: 0.6, z: c.z, side: s, vz: c.vz }); emit("civhorn", { x: c.x, z: c.z }); }
        return;
      }
      let power, mine;                                            // mine = 내가 가서 박은 경우만 감점
      if (ox * 1.5 < oz) {
        power = (v.vx - c.vx) * s; mine = v.vx * s > 1 && v.vx * s >= -c.vx * s; c.x += s * ox * 0.6; v.x -= s * ox * 0.4;
        if (power > 0) { c.vx += s * power * 0.8; v.vx -= s * power * 0.7; }
      } else {
        const f = sign(dz); power = (v.vz - c.vz) * f; mine = f > 0; c.z += f * oz * 0.6; v.z -= f * oz * 0.4;
        if (power > 0) { v.vz -= f * power * 0.6; c.vz += f * power * 0.6; c.vx += s * 2.5; }
      }
      if (power > 2 && c.civCd <= 0) {
        c.civCd = 2; c.stagger = 0.4; c.rollV += s * 1.5; c.spinV += s * 1.6;
        const active = S.phase === "provoke" || S.phase === "argue" || S.phase === "rage";
        if (c.sq && S.npc.ai === "go" && S.npc.atk) { S.npc.atk.hit++; hurt(5); }   // 협공에 끼임
        const counted = active && !c.sq && mine && !(c.shoved > 0) && !(v.knockT > 0);
        if (counted) { S.civHits++; hurt(3 + power * 0.15); }
        emit("civhit", { x: v.x + dx * 0.5, y: 0.7, z: v.z + dz * 0.5, power, vz: v.vz, counted });
      }
    }

    // ---------- 일반 차량 ----------
    function traffic(dt) {
      const p = S.player, all = [p].concat(S.foes, S.traffic);
      for (const c of S.traffic) {
        if (c.civCd > 0) c.civCd -= dt;
        if (c.shoved > 0) c.shoved -= dt;
        if (c.sq) { c.high = false; moveCar(c, dt); rails(c, dt); continue; }
        let v = c.queue ? 27 : c.cruise;
        c.high = false; c.braking = false;
        if (c.talkT > 0) { c.talkT -= dt; v = clamp(p.vz + clamp((5 - (c.z - p.z)) * 1.2, -14, 16), 6, 50); }   // 말하는 동안 화면 안에 머문다
        if (c.queue) {
          c.high = Math.sin(S.time * 9 + c.id) > 0.2 && (S.time + c.id * 0.7) % 2.2 < 0.7;
          if (S.phase !== "intro" && S.phase !== "provoke" && S.phase !== "argue") { v = 18; c.high = false; }
        }
        for (const o of all) {
          if (o === c || (o.mode !== "road" && o.mode !== "lost") || Math.abs(o.x - c.x) > o.hw + c.hw + 0.15 || o.z <= c.z) continue;
          const g = o.z - c.z - o.hl - c.hl;
          if (g < 16) { const lim = Math.max(0, o.vz + (g - 3.5) * 0.9); if (lim < v) { v = lim; c.braking = v < c.vz - 1.5; } }
        }
        if (S.npc.mode === "lost" && Math.abs(c.z - S.npc.z) < 40 && c.z < S.npc.z + 5) { v = 10; c.braking = true; }
        c.brk = c.talkT > 0 ? 14 : 18;
        c.tv = v; c.tx = LANES[c.lane]; c.latMax = 3;
        // 민폐 차가 뒤에서 달려오면 빈 차로로 피한다.
        if (c.stagger <= 0 && !c.moving) for (const f of S.foes) {
          const d = c.z - f.z;
          if (f.mode !== "road" || Math.abs(f.x - c.x) > 2.2 || d < 0 || d > 22 || f.vz < c.vz + 1) continue;
          const k = c.lane === 0 ? 1 : c.lane === NL - 1 ? c.lane - 1 : c.lane + (rng() < 0.5 ? 1 : -1);
          if (lanesTaken(c.z, k) <= 3 && all.every((o) => o === c || Math.abs(o.z - c.z) > 9 || Math.abs(o.x - LANES[k]) > 2.2)) { c.lane = k; c.moving = 1.5; break; }
        }
        if (c.moving) { c.moving = Math.max(0, c.moving - dt); c.blink = c.moving ? sign(LANES[c.lane] - c.x) : 0; }
        moveCar(c, dt); rails(c, dt);
      }
      S.traffic = S.traffic.filter((c) => c.z > p.z - 75 && c.z < p.z + 230);
      const want = S.phase === "rage" ? Math.min(7, TUNE[S.behavior].civs) : TUNE[S.behavior].civs;
      if (S.traffic.length < want && S.phase !== "fall") spawnCiv(110 + rng() * 80);
    }

    function updateProps(dt) {
      const p = S.player;
      for (const o of S.props) {
        o.life -= dt; o.vy -= GRAV * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.r += o.rv * dt;
        const h = o.kind === "box" ? 0.5 : 0.12;
        if (o.y < h && o.x > EDGE_L && o.x < EDGE_R && o.y > -2) {
          if (o.vy < -3 && o.kind === "box") emit("thud", { x: o.x, y: 0.2, z: o.z });
          o.y = h; o.vy = o.vy < -2 ? -o.vy * 0.35 : 0; o.vx *= Math.exp(-4 * dt); o.vz *= Math.exp(-0.9 * dt); o.rv *= Math.exp(-1.5 * dt);
        }
        const r = o.kind === "box" ? 0.5 : 0.1;
        if (!o.hit && p.mode === "road" && o.y < 1.7 && o.y > -0.5 && Math.abs(o.x - p.x) < p.hw + r && Math.abs(o.z - p.z) < p.hl + r) {
          o.hit = true;
          if (o.kind === "box") { o.life = 0; hurt(6); if (o.atk && S.npc.atk && S.npc.atk.type === "cargo") S.npc.atk.hit++; p.vz *= 0.86; p.pitchV += 0.7; emit("boxhit", { x: o.x, y: 0.7, z: o.z, vz: p.vz, look: o.look }); }
          else { o.vz = p.vz * 0.9; o.vy = 5; o.vx = (rng() - 0.5) * 6; emit("trashhit", { x: o.x, y: 1, z: o.z });
            if (S.mud.length < 5) S.mud.push({ x: (rng() - 0.5) * 1.1, y: 0.1 + rng() * 0.5, r: 0.16 + rng() * 0.12, t: 0, life: 4.5, look: o.look, seed: rng() * 20 });
            if (o.atk) { hurt(2.5); if (S.npc.atk && S.npc.atk.type === "trash") S.npc.atk.hit++; } }
        }
      }
      S.props = S.props.filter((o) => o.life > 0 && o.z > p.z - 60 && o.y > GROUND);
    }

    // ---------- 플레이어 ----------
    function drivePlayer(dt) {
      const p = S.player, i = S.input, ph = S.phase;
      S.boosting = false;
      if (p.mode === "air" || p.mode === "gone") { S.steer = 0; moveCar(p, dt); return; }
      const control = p.mode === "road" && (ph === "provoke" || ph === "argue" || ph === "rage");
      let steer = 0, goal, acc = 9, latMax = 9.5;
      p.braking = false;
      const follow = (width, room) => {                           // 앞차와 간격 자동 유지
        for (const o of S.foes.concat(S.traffic)) {
          if (o.mode !== "road" || o.z <= p.z || Math.abs(o.x - p.x) > width) continue;
          const g = o.z - p.z - o.hl - p.hl;
          if (g < 18) { const lim = Math.max(5, o.vz + (g - room) * 1.1); if (lim < goal) { goal = lim; acc = 22; } }
        }
      };
      if (control) {
        const rage = ph === "rage";
        steer = Number.isFinite(i.aimX) ? mouseSteer(p.x, p.vx, i.aimX) : clamp(+i.steer || 0, -1, 1);
        goal = rage ? 32 : 26;
        if (i.accel) { goal = rage ? 43 : 35; acc = rage ? 15 : 10; }
        if (i.boost && !i.brake && S.boost > 0 && !S.boostLock) {
          S.boosting = true; goal = rage ? 56 : 42; acc = 26; latMax = 11.5;
          S.boost = Math.max(0, S.boost - dt / 3); if (S.boost <= 0) S.boostLock = true;
        } else { S.boost = Math.min(1, S.boost + dt / 5); if (S.boost > 0.25) S.boostLock = false; }
        if (i.brake) { goal = rage ? 14 : 12; acc = 22; p.braking = true; }
        if (!rage && !i.accel && !S.boosting) follow(1.95, 4);    // 손을 떼면 대화에 집중할 수 있다
      } else {
        goal = ph === "fall" ? 14 : ph === "fail" ? 0 : 25;
        const tx = ph === "fail" ? SHOULDER : LANES[ph === "intro" ? (S.behavior === "slowlane" ? 0 : MID) : laneOf(p.x)];
        steer = clamp((tx - p.x) * 0.5 - p.vx * 0.05, -0.6, 0.6);
        if (ph === "intro" || ph === "result") follow(2, 5);
      }
      S.steer = steer;
      if (p.mode === "road") {
        let wantV = steer * latMax;
        if (p.spinT > 0) {                                       // 차가 도는 중: 반대로 조향하면 빨리 잡힌다
          const counter = steer * -p.spinDir > 0.3; p.spinT -= dt * (counter ? 3.2 : 1); p.spinV += p.spinDir * (counter ? 6 : 26) * dt;
          wantV = p.spinDir * 5.5 + steer * 5; goal = Math.min(goal, 24); if (p.spinT <= 0) emit("spinsave", { counter });
        }
        p.vx += clamp(wantV - p.vx, -46 * dt, 46 * dt);
        p.vz += clamp(goal - p.vz, -Math.max(acc, 11) * dt, acc * dt);
      }
      p.tx = p.x; p.tv = p.vz; p.latA = 0;                        // 직접 조향한 속도를 그대로 쓴다
      moveCar(p, dt); rails(p, dt);
    }

    // ---------- 한 걸음 ----------
    function savePrev(v) { v.px = v.x; v.py = v.y; v.pz = v.z; v.pyaw = v.yaw; v.proll = v.roll; v.ppitch = v.pitch; }

    function step(realDt, input) {
      const dt0 = realDt === undefined ? DT : realDt;
      const inp = S.input = input || {};
      S.phaseTime += dt0; S.realTime += dt0;
      let ts = 1;                                                 // 느린 화면
      if (S.phase === "fall" || (S.phase === "fail" && S.failReason === "fall")) {
        const e = S.explodedAt;
        if (e < 0) ts = S.phaseTime < 0.9 ? 0.28 : 0.62;
        else ts = S.phaseTime - e < 0.8 ? 0.35 : 0.9;
      } else if (S.phase === "rage" && S.npc.mode !== "road") ts = 0.55;
      S.timeScale += (ts - S.timeScale) * Math.min(1, dt0 * 14);
      const dt = dt0 * S.timeScale;
      S.time += dt;

      savePrev(S.player); S.foes.forEach(savePrev); S.traffic.forEach(savePrev);
      if (S.hornCd > 0) S.hornCd -= dt0;
      if (S.player.knockT > 0) S.player.knockT -= dt;
      if (S.hitLineCd > 0) S.hitLineCd -= dt0;
      if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }
      if (S.line) S.line.t += dt0;

      if (inp.horn && S.hornCd <= 0 && (S.phase === "provoke" || S.phase === "argue" || S.phase === "rage")) {
        S.hornCd = 0.45; S.honks++; emit("horn", { x: S.player.x, z: S.player.z });
        if (S.phase === "provoke") {
          if (canArgue()) { S.rage = Math.min(60, S.rage + 8); startArgue(); }
          else S.rage = Math.min(50, S.rage + 1.5);              // 아직 이야기가 덜 나왔으면 소리만
        }
      }

      if (inp.mirror && (S.phase === "provoke" || S.phase === "argue" || S.phase === "rage")) { S.mirrorDown = !S.mirrorDown; S.mirrorT = 3; emit("mirror", { down: S.mirrorDown }); }

      const skip = inp.next && S.line && S.line.t > 0.25;
      const over = S.line && S.line.t > S.line.dur;
      switch (S.phase) {
        case "intro":
          if (inp.next) { emit("click"); if (S.introIndex + 1 < S.story.intro.length) S.introIndex++; else startProvoke(); }
          break;
        case "provoke":
          S.rage = Math.min(50, S.rage + 2.1 * dt0);
          if (!S.linesDone && ((!S.line && S.phaseTime > 0.7) || over || skip)) { if (skip) emit("click"); if (!nextLine()) S.line = null; }
          break;
        case "argue": {
          const n = Math.max(1, (S.story.argue || []).length);
          const prog = clamp((S.lineIndex + clamp(S.line ? S.line.t / S.line.dur : 1, 0, 1)) / n, 0, 1);
          S.rage = Math.max(S.rage, S.rageFrom + (100 - S.rageFrom) * prog);
          if (!S.line || over || skip) { if (skip) emit("click"); if (!nextLine()) startRage(false); }
          break;
        }
        case "rage":
          if (S.npc.mode === "road") S.rageTime += dt0;
          if (over) S.line = null;
          break;
        case "fall":
          if (over) S.line = null;
          if (S.explodedAt >= 0 && (S.phaseTime - S.explodedAt > 5.4 || (inp.next && S.phaseTime - S.explodedAt > 1.2))) finish();
          break;
      }

      drivePlayer(dt);
      for (const f of S.foes) {
        if (f.mode === "road") {
          if (!f.boss) minionAI(f, dt);
          else if (S.phase === "rage") rageAI(f, dt);
          else if (S.phase === "fail") { f.tv = 30; f.tx = LANES[MID]; f.braking = false; f.beam = 0; f.high = false; }
          else provokeAI(f, dt);
        }
        moveCar(f, dt); rails(f, dt);
      }
      traffic(dt); updateProps(dt); moveChute(dt); senses(dt);

      if (S.player.mode === "road") {
        for (const f of S.foes) collideFoe(S.player, f, dt);
        for (const c of S.traffic) collideCiv(S.player, c, true);
      }
      for (const f of S.foes) for (const c of S.traffic) collideCiv(f, c, false);
      for (let a = 0; a < S.foes.length; a++) for (let b = a + 1; b < S.foes.length; b++) separate(S.foes[a], S.foes[b]);
      for (let a = 0; a < S.traffic.length; a++) for (let b = a + 1; b < S.traffic.length; b++) separate(S.traffic[a], S.traffic[b]);
      return S;
    }

    function separate(a, b) {
      if (a.mode !== "road" || b.mode !== "road") return;
      const dx = b.x - a.x, dz = b.z - a.z, ox = a.hw + b.hw - Math.abs(dx), oz = a.hl + b.hl - Math.abs(dz);
      if (ox <= 0 || oz <= 0) return;
      if (ox < oz) { const s = sign(dx); a.x -= s * ox * 0.5; b.x += s * ox * 0.5; } else { const s = sign(dz); a.z -= s * oz * 0.5; b.z += s * oz * 0.5; }
    }

    // ---------- 자동 조종(시험과 시연용). 사람과 같은 입력만 쓴다. ----------
    // 피하고 되받아치는 사람처럼 조종한다. style "simple"은 부스터를 쓰지 않는다. seen = 늦게 알아챈 상대 상태(초보 조종용)
    function autopilot(style, seen) {
      const p = S.player, n = S.npc, o = {}, boost = style !== "simple";
      const edge = (q) => { if ((p.x > RAIL_R - 1.8 && q.steer > 0) || (p.x < RAIL_L + 1.8 && q.steer < 0)) q.steer = 0; return q; };
      if (S.phase === "intro") o.next = S.phaseTime > 0.5;
      else if (S.phase === "provoke") o.horn = S.linesDone;
      else if (S.phase === "rage" && n.mode === "road") {
        const v = seen || { x: n.x, z: n.z, vx: n.vx, ai: n.ai, t: n.aiT, type: n.atk && n.atk.type, side: n.atk && n.atk.side };
        const cur = v.z - p.z, dx = v.x - p.x, len = n.hl + p.hl, act = v.ai === "warn" || v.ai === "go";
        const lane = () => {                                     // 비어 있는 옆 차로
          const l = laneOf(p.x), order = (p.x > 0.5 ? [l - 1, l + 1] : [l + 1, l - 1]).filter((k) => k >= 0 && k < NL);
          for (const k of order) if (![].concat(S.traffic, S.foes).some((c) => c.mode === "road" && Math.abs(c.x - LANES[k]) < 2.2 && c.z - p.z > -7 && c.z - p.z < 16)) return LANES[k];
          return LANES[order[0]];
        };
        if (p.spinT > 0) { o.steer = -p.spinDir; return o; }
        if (act && (v.type === "ram" || v.type === "squeeze")) { S.pilot = null; o.brake = v.ai === "go" || v.t > 0.3; o.steer = 0; return o; }
        if (act && v.type === "spin") { o.accel = true; o.boost = boost; o.steer = -(v.side || 1) * 0.5; return edge(o); }
        if (act) {
          if (!S.pilot || S.pilot.t < S.rageTime - 3.5) S.pilot = { x: lane(), t: S.rageTime };
          o.aimX = S.pilot.x; o.accel = v.type === "highbeam"; return o;
        }
        S.pilot = null;
        if (cur > len - 0.6) {
          o.accel = true; o.steer = clamp((dx + v.vx * 0.15) * 0.6 - p.vx * 0.04, -1, 1);
          o.boost = boost && S.boost > 0.25 && Math.abs(dx) < 1.6 && (v.ai === "open" || cur > 12) && cur < 26;
          for (const c of S.traffic) if (c.z > p.z && c.z - p.z < 17 && c.z < v.z && Math.abs(c.x - p.x) < 2.2) o.steer = c.x > p.x ? -0.8 : 0.8;
        } else if (cur > -2.8) { o.steer = Math.abs(dx) < 6 ? sign(dx) : 0; o.accel = cur > 0.5; o.brake = cur < -1; }
        else { o.brake = cur < -5; o.steer = 0; }
        return edge(o);
      }
      return o;
    }

    startStage(1);
    return { state: S, startStage, step, setPhase: forcePhase, retry, canArgue, autopilot, attack: forceAttack, setLevel };
  }

  const Sim = { create, LANES, SHOULDER, RAIL_L, RAIL_R, EDGE_L, EDGE_R, GROUND, DT, CARS, TUNE, ATTACKS, ATK, LEVELS, lineDuration, mouseSteer, wheelSteer, slideSteer, tiltAngle, tiltSteer, autoGas, governor };
  root.Sim = Sim;
  if (typeof module !== "undefined" && module.exports) module.exports = Sim;
})(typeof window !== "undefined" ? window : globalThis);

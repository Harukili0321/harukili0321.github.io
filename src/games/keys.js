// 敲键盘：跟着歌敲 D F J K，音符从显示器上沿落到桌上那把键盘上（手机落到屏幕下方四块）。
// 谱面是 tools/chart.mjs 事先排好的，和歌放在一起；音符的位置只看歌放到了哪儿，中间卡一下也不会错位
import "./keys.css";
import * as THREE from "three";
import room from "../room.json";
import { FONT, MIX, world } from "../gl.js";
import { fit, H, W } from "../screen.js";

const SONG = "sakura-tears", LEVEL = "easy";     // 第一版只有这一首、轻松一档
const CODES = ["KeyD", "KeyF", "KeyJ", "KeyK"], LETTERS = ["D", "F", "J", "K"], TONES = ["#ff9fd0", "#b9a8ff", "#b9a8ff", "#ff9fd0"];
const LEAD = 1.75;                               // 从上沿落到键上要几秒
const JUST = .07, NEAR = .15;                    // 差多少秒以内算“准”，算“好”；再差就是漏了
const WORTH = { just: 1, near: .6, miss: 0 }, WORDS = { just: "准", near: "好", miss: "漏" };
const RANKS = [[1, "一下不差"], [.92, "稳稳当当"], [.78, "越敲越顺"], [.55, "有点感觉了"], [0, "先热热身"]];
const REWIND = 1.6;                              // 停下再接着玩，往回倒几秒
const TICK = .7, TAPS = 8, STEADY = .07;         // 对拍：几秒嗒一声，敲几下，彼此差多少秒以内才算数
const PALE = "#fbf4ff", INK = "#120b2e", PINK = "#ff9fd0", LILAC = "#b9a8ff", SOFT = "#b3a8d8", SLANT = .21;
const memo = (k, v) => { try { return v === undefined ? JSON.parse(localStorage.getItem(k)) : localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1], clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 四条光道和上面的音符。直接按屏幕位置画：每条道有三个点（显示器上沿、下沿、键上），aS 是走到了哪儿，0 在最上面，1 正好落到键上，还能再往下滑一点
const MOST = 48, DRAW = /* glsl */ `
uniform vec3 uTone[4]; uniform float uOn, uPulse[4];
in float vKind, vK; flat in int vLane;
void main() {
  vec3 tone = toLinear(uTone[vLane]);
  vec2 p = vUv * 2. - 1.;
  if (vKind < .5) {                              // 光道：中间压暗，好看清音符；两边一道细线，按下去整条亮一下
    float edge = smoothstep(1. - fwidth(p.x) * 2.5, 1., abs(p.x)), top = smoothstep(0., .10, vUv.y), k = uPulse[vLane] * vUv.y * vUv.y;
    float a = .56 * top * uOn, land = smoothstep(.972, .980, vUv.y) * (1. + 1.6 * uPulse[vLane]);     // 最下面一道亮线，落到这儿就敲
    o = vec4((tone * (edge * (.22 + .5 * k) + k * .22 + land * .7) + vec3(.004, .002, .012) * a) * top * uOn, a);
  } else if (vKind < 1.5) {                      // 音符：斜边的一块，中间发白
    vec2 q = abs(p), w = fwidth(p);
    float a = smoothstep(1., 1. - w.x * 1.5, q.x) * smoothstep(1., 1. - w.y * 1.5, q.y), rim = max(smoothstep(.80, .86, q.x), smoothstep(.52, .62, q.y));
    vec3 c = mix(mix(vec3(1., .96, 1.), tone, .30), tone * 1.25, rim);
    o = vec4(c * a * vK * uOn, a * .92 * vK * uOn);
  } else {                                       // 敲中：一道光从键上弹起来
    float a = exp(-sq(p.x) * 2.6) * smoothstep(1., .72, abs(p.x)) * exp(-(1. - vUv.y) * mix(9., 3.2, vK)) * smoothstep(1., .94, vUv.y);
    o = vec4(mix(tone, vec3(1., .94, 1.), .35) * a * vK * vK * 2.2 * uOn, 0.);
  }
}`;
function lanes() {
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [], rows = 14;
  for (let i = 0; i <= rows; i++) pos.push(-1, i / rows, 0, 1, i / rows, 0);
  for (let i = 0; i < rows; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("aNote", a);
  const u = { uP: { value: Array.from({ length: 12 }, () => new THREE.Vector3()) }, uBend: { value: .7 }, uLong: { value: .05 }, uAspect: { value: 1 }, uOn: { value: 0 }, uPulse: { value: [0, 0, 0, 0] }, uTone: { value: TONES.map(c => { const n = parseInt(c.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); }) } };
  const m = world(DRAW, u, { ...MIX, depthTest: false, side: THREE.DoubleSide });
  m.vertexShader = /* glsl */ `precision highp float;
uniform vec3 uP[12]; uniform float uBend, uLong, uAspect;
in vec3 position; in vec4 aNote;                 // aNote：第几条道，走到哪儿，画什么（0 光道，1 音符，2 敲中），多亮
out vec2 vUv; out vec3 vW, vN; out float vKind, vK; flat out int vLane;
void main() {
  int i = int(aNote.x + .5) * 3; float kind = aNote.z, y = position.y;
  float s = kind < .5 ? y : kind < 1.5 ? aNote.y + (y - .5) * uLong : 1. - (1. - y) * .34;
  vec3 a = s < uBend ? uP[i] : uP[i + 1], b = s < uBend ? uP[i + 1] : uP[i + 2];
  vec3 p = mix(a, b, s < uBend ? s / uBend : (s - uBend) / (1. - uBend));
  float lean = kind > .5 && kind < 1.5 ? (.5 - y) * p.z * .30 : 0.;
  vUv = vec2(position.x * .5 + .5, y); vW = vN = vec3(0.); vKind = kind; vK = aNote.w; vLane = i / 3;
  gl_Position = vec4(p.x + position.x * p.z * (kind < .5 ? 1. : kind < 1.5 ? .86 : 1.5) + lean, p.y, 0., 1.);
}`;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 60;
  return { mesh, a, u };
}

/** 声音放到哪儿了。浏览器报的进度一跳一跳的，中间用钟补上；歌停了、卡住了，它也停 */
class Clock {
  constructor(audio) { this.audio = audio; this.v = audio.currentTime; this.now = performance.now(); this.raw = -1; this.held = 0; }
  tick(now = performance.now()) {
    const { audio } = this, raw = audio.currentTime, dt = Math.max(0, now - this.now) / 1000;
    this.now = now;
    this.held = raw === this.raw ? this.held + dt : 0;
    this.raw = raw;
    this.going = !audio.paused && this.held < .1;
    const v = this.v + (this.going ? dt : 0), off = raw - v;
    this.v = !this.going || Math.abs(off) > .1 ? raw : v + off * Math.min(1, dt * 4);
    return this.v;
  }
  /** 某一刻（事件的 timeStamp）放到了哪儿 */
  at(stamp) { const d = (stamp - this.now) / 1000; return this.v + (this.going && Math.abs(d) < .5 ? d : 0); }
}

/** 一段嗒嗒声，和歌走同一条路放出来，量到的延迟才是一样的 */
function ticking(n) {
  const rate = 22050, len = Math.round((n + 1) * TICK * rate), b = new DataView(new ArrayBuffer(44 + len * 2)), put = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  put(0, "RIFF"); b.setUint32(4, 36 + len * 2, true); put(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); put(36, "data"); b.setUint32(40, len * 2, true);
  for (let k = 1; k <= n; k++) for (let i = 0; i < rate * .06; i++) b.setInt16(44 + (Math.round(k * TICK * rate) + i) * 2, 19000 * Math.sin(i * 2 * Math.PI * (k % 4 === 1 ? 1560 : 1040) / rate) * Math.exp(-i / 260), true);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
}

function slab(c, a, b, y0, y1) {
  c.beginPath();
  for (const [x, y] of [[a, y0], [b, y0], [b, y1], [a, y1]]) c.lineTo(x + SLANT * (H / 2 - y), y);
  c.closePath();
}

export default class Keys {
  constructor({ stage, sound, player }) {
    Object.assign(this, { stage, sound, player });
    this.still = true;                           // 镜头不动：D 平时是往右转头
    this.phase = "menu";                         // menu 还没开始，play 在敲，rest 停着，tune 对拍，done 敲完了
    this.best = memo("keys-best")?.[`${SONG}/${LEVEL}`] ?? null;
    this.lag = memo("keys-lag") ?? 0;            // 对拍量出来的延迟，比浏览器自己报的多几秒
    this.glow = this.sad = 0;                    // 敲中了屋里亮一下，漏了暗一下
    this.pop = null;                             // 刚敲的那一下：{ kind, t }
    this.sparks = [];
    this.off = new AbortController();
  }

  async start() {
    const { stage, player } = this, { monitor } = stage, url = `/music/${SONG}.json`;
    this.index = player.songs.findIndex(s => s.id === SONG);
    if (this.index < 0) throw new Error("歌单里没有 " + SONG);
    const [chart] = await Promise.all([fetch(url).then(r => (r.ok ? r.json() : Promise.reject(new Error(`${url} ${r.status}`)))), document.fonts.load(`40px ${FONT}`, "开始继续对拍再来一次重来算了跟着敲八下对好了停一停最好新纪录连" + Object.values(WORDS).join("") + RANKS.map(r => r[1]).join("") + "DFJK0123456789%").catch(() => {})]);
    if (this.gone) return;
    this.notes = chart[LEVEL].flatMap(([ms, ...ks]) => ks.map(lane => ({ t: ms / 1000, lane })));
    this.last = this.notes.at(-1).t;
    this.lanes = lanes();
    await stage.compile(this.lanes.mesh);
    if (this.gone) return;
    this.before = { on: player.playing, i: player.i, at: player.started ? player.audio.currentTime : 0, started: player.started, deck: stage.deck, focus: stage.wantFocus };
    this.clock = new Clock(player.audio);
    stage.look.face(0);
    stage.scene.add(this.lanes.mesh);
    this.dress();
    monitor.guest = { at: () => false, hover: () => false, draw: (c, t, dt) => this.paint(c, t, dt) };
    monitor.rest(true);
    monitor.dirty = true;
    stage.rule = (t, dt) => this.rule(t, dt);
  }

  // ---- 页面上的四块和按钮
  dress() {
    const make = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; }, { signal } = this.off;
    const ui = this.ui = make("section", ""), pads = make("div", "pads"), row = make("div", "row");
    ui.id = "keys";
    ui.ariaLabel = "敲键盘";
    this.pads = LETTERS.map((k, i) => { const b = make("button", ""); b.type = "button"; b.tabIndex = -1; b.ariaLabel = k; b.style.setProperty("--tone", TONES[i]); if (matchMedia("(hover: hover)").matches) b.append(make("b", "", k)); pads.append(b); return b; });
    this.go = make("button", "go", "开始"); this.anew = make("button", "go quiet anew", "重来"); this.fit = make("button", "go quiet", "对拍");
    this.go.type = this.anew.type = this.fit.type = "button";
    this.go.addEventListener("click", () => this.main());
    this.anew.addEventListener("click", () => this.play());
    this.fit.addEventListener("click", () => this.tune());
    row.append(this.go, this.anew, this.fit);
    ui.append(pads, row);
    document.body.append(ui);
    this.pads.forEach((b, i) => {
      b.addEventListener("pointerdown", e => { if (e.button) return; e.preventDefault(); if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId); this.press(i, e.timeStamp); });
      b.addEventListener("touchstart", e => e.preventDefault(), { passive: false });   // 手机上连着点不放大，长按不弹菜单
    });
    ui.addEventListener("contextmenu", e => e.preventDefault());
    ui.addEventListener("wheel", e => e.preventDefault(), { passive: false });
    this.player.audio.addEventListener("pause", () => { const { audio } = this.player; if (this.phase === "play" && audio.paused && !audio.ended) this.show("rest"); }, { signal });
    document.addEventListener("visibilitychange", () => { if (document.hidden) { if (this.phase === "play") this.player.audio.pause(); else if (this.phase === "tune") this.untune(); } }, { signal });
    this.go.focus({ preventScroll: true, focusVisible: false });
  }

  show(phase) {
    this.phase = phase;
    this.ui.classList.toggle("play", phase === "play" || phase === "tune");
    this.ui.classList.toggle("rest", phase === "rest");
    this.go.textContent = { play: "停一停", rest: "继续", tune: "算了", done: "再来一次" }[phase] ?? "开始";
    if (phase === "play" || phase === "tune") document.activeElement?.blur(); else this.go.focus({ preventScroll: true, focusVisible: false });
    this.stage.monitor.dirty = true;
  }
  main() { ({ play: () => this.player.audio.pause(), rest: () => this.resume(), tune: () => this.untune() }[this.phase] ?? (() => this.play()))(); }

  // ---- 玩
  /** 歌要在点下去的这一刻就开始放，手机才让出声 */
  play() {
    const { player } = this, { audio } = player;
    for (const n of this.notes) n.hit = null;
    Object.assign(this, { count: { just: 0, near: 0, miss: 0 }, run: 0, top: 0, pop: null, fresh: false, sparks: [] });
    if (player.i !== this.index || !player.started) player.pick(this.index); else { audio.currentTime = 0; player.play(); }
    this.clock = new Clock(audio);
    this.show("play");
    this.sound.enter();
  }
  resume() {
    const { audio } = this.player;
    if (this.player.i !== this.index) { this.play(); return; }
    audio.currentTime = Math.max(0, audio.currentTime - REWIND);
    this.player.play();
    this.clock = new Clock(audio);
    this.show("play");
  }
  /** 从音箱里出来，比浏览器报的进度晚多少秒 */
  get delay() { const { ctx } = this.player; return (ctx?.outputLatency || ctx?.baseLatency || 0) + this.lag; }

  /** 按下第 i 个键。stamp 是按下的那一刻，不是这一帧 */
  press(i, stamp) {
    if (this.phase === "rest") return;
    const pad = this.pads[i];
    pad.classList.add("on");
    clearTimeout(pad.timer);
    pad.timer = setTimeout(() => pad.classList.remove("on"), 90);
    this.lanes.u.uPulse.value[i] = 1;
    this.sound.key(i * 3);
    if (this.phase !== "play") { this.strike(i); if (this.phase === "tune") this.tap(stamp); return; }
    const t = this.clock.at(stamp) - this.delay, n = this.notes.find(n => n.lane === i && !n.hit && Math.abs(n.t - t) <= NEAR);
    if (n) this.judge(n, Math.abs(n.t - t) <= JUST ? "just" : "near"); else this.strike(i);
  }
  /** 桌上的键盘跟着亮：敲中了一片亮起来，再荡开一圈 */
  strike(i, kind) {
    const { keys } = this.stage.toys, me = keys.index(CODES[i]);
    keys.press(me, !!kind);
    if (kind === "just") keys.keys.forEach((k, n) => { if (n !== me && this.quarter(k) === i) k.v = Math.max(k.v, 1.1); });
  }
  quarter(k) { const all = this.stage.toys.keys.keys, a = all[0].x - all[0].w / 2; return clamp(Math.floor((k.x - a) / (-2 * a) * 4), 0, 3); }

  judge(n, kind) {
    n.hit = kind;
    this.count[kind]++;
    this.pop = { kind, t: 0 };
    if (kind === "miss") { this.run = 0; this.sad = 1; } else {
      this.run++;
      this.top = Math.max(this.top, this.run);
      this.glow = kind === "just" ? 1 : .6;
      this.sparks.push({ lane: n.lane, k: kind === "just" ? 1 : .7 });
      this.strike(n.lane, kind);
      if (this.run % 25 === 0) this.stage.neko.mind.wear({ face: "sing", secs: 4, move: "swing", fx: "note" });
    }
    this.stage.monitor.dirty = true;
  }
  get score() { return this.notes.reduce((s, n) => s + (WORTH[n.hit] ?? 0), 0) / this.notes.length; }

  finish() {
    const score = this.score, { neko } = this.stage;
    this.fresh = score > (this.best ?? 0);
    if (this.fresh) { this.best = score; memo("keys-best", { ...memo("keys-best"), [`${SONG}/${LEVEL}`]: score }); }
    neko.mind.wear(score >= .78 ? { face: "star", secs: 4, move: "bounce", fx: "spark" } : { face: "happy", secs: 3.4, move: "nod", fx: "note" }, true);
    this.show("done");
  }

  // ---- 对拍：听着嗒嗒声敲八下，取中间那个差值
  tune() {
    const { player, stage } = this, { audio } = player;
    this.tuned = { taps: [], from: this.phase, back: player.playing, ok: 0 };
    audio.pause();
    player.wire();                               // 一首歌都还没放过的话，先接好，嗒嗒声才和歌走同一条路
    if (!this.tock) {
      const a = this.tock = new Audio(ticking(40));
      if (player.ctx) player.ctx.createMediaElementSource(a).connect(player.amp); else a.volume = player.gain;
      a.addEventListener("ended", () => this.untune());
    }
    player.ctx?.resume();
    this.tock.currentTime = 0;
    this.tock.play().catch(() => this.untune());
    this.beat = new Clock(this.tock);
    this.show("tune");
    stage.monitor.dirty = true;
  }
  tap(stamp) {
    const T = this.tuned, t = this.beat.at(stamp);
    if (T.ok || t < TICK * .8) return;
    const d = t - Math.floor((t + .15) / TICK) * TICK;      // 离哪一声嗒最近。声音只会晚到，所以往后多认一些
    T.taps.push(d);
    if (T.taps.length > TAPS) T.taps.shift();
    const mid = median(T.taps);
    if (T.taps.length === TAPS && median(T.taps.map(v => Math.abs(v - mid))) <= STEADY) {
      this.lag = clamp(mid - (this.delay - this.lag), -.1, .6);
      memo("keys-lag", this.lag);
      T.ok = .001;
      this.sound.chime();
    }
    this.stage.monitor.dirty = true;
  }
  /** 收起对拍，回到刚才那儿：在放的歌接着放，敲到一半的还能继续 */
  untune() {
    if (this.phase !== "tune") return;
    this.tock.pause();
    this.show(this.tuned.from);
    if (this.tuned.back) this.player.play();
  }

  // ---- 每一帧
  rule(t, dt) {
    const { stage, clock, phase } = this, { u, a } = this.lanes, s = stage.shared, ease = k => 1 - Math.exp(-dt * k), soft = stage.calm ? .4 : 1;
    this.place();
    u.uOn.value += ((phase === "play" ? 1 : 0) - u.uOn.value) * ease(7);
    u.uPulse.value = u.uPulse.value.map(v => v * Math.exp(-dt * 7));
    this.glow *= Math.exp(-dt * 6); this.sad *= Math.exp(-dt * 3.4);
    s.uNeon.value *= 1 + .75 * this.glow * soft;
    s.uBeat.value = Math.max(s.uBeat.value, .7 + 1.5 * this.glow * soft);
    s.uDim.value *= (1 + .16 * this.glow * soft) * (1 - .34 * this.sad * soft);
    stage.neko.idle = 0;                         // 敲着键盘呢，她别当成没人动，打瞌睡、找话说
    if (this.pop) this.pop.t += dt;

    let n = 4;
    for (let i = 0; i < 4; i++) a.setXYZW(i, i, 0, 0, 1);
    if (phase === "play") {
      const now = clock.tick() - this.delay;
      if (this.player.i !== this.index) { this.over(); return; }
      for (const o of this.notes) {
        const k = 1 - (o.t - now) / LEAD;
        if (!o.hit && now - o.t > NEAR) this.judge(o, "miss");
        if (k > 0 && k < 1.14 && (!o.hit || o.hit === "miss") && n < MOST - 8) a.setXYZW(n++, o.lane, k, 1, o.hit ? .30 * clamp((1.14 - k) * 9, 0, 1) : clamp(k * 14, 0, 1));
      }
      if ((now > this.last + 1 || now < this.last - 5) && this.notes.every(o => o.hit)) this.finish();   // 单曲循环的时候，歌一放完就又从头了
    } else if (phase === "tune") {
      this.beat.tick();
      if (this.tuned.ok && (this.tuned.ok += dt) > 1.3) this.untune();
    }
    for (const p of this.sparks) { p.k -= dt * 3.2; if (p.k > 0 && n < MOST) a.setXYZW(n++, p.lane, 1, 2, p.k); }
    this.sparks = this.sparks.filter(p => p.k > 0);
    this.lanes.mesh.geometry.instanceCount = n;
    a.needsUpdate = true;
    this.lanes.mesh.visible = u.uOn.value > .01;
  }
  /** 放完了，或者有人换了歌 */
  over() { if (this.notes.every(n => n.hit)) this.finish(); else this.show("menu"); }

  /** 光道和四块摆在哪儿：上半截贴着显示器，电脑上落到桌上的键盘，手机上落到屏幕下方 */
  place() {
    const { stage, ui } = this, { u } = this.lanes, big = this.big = innerWidth < innerHeight || matchMedia("(pointer: coarse)").matches, { keys } = stage.toys, S = room.screen;
    stage.deck = { left: big ? 0 : 1, low: big ? .36 : .12, keys: !big };   // 手机横过来，下面三分之一留给四块
    stage.wantFocus = 1;
    const at = (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(stage.camera); return [v.x, v.y]; }, px = (x, y) => [(x + 1) / 2 * innerWidth, (1 - y) / 2 * innerHeight];
    const span = big ? .60 : .40, w = S.w * span / 4, deep = x => S.c[2] + S.R * (1 - Math.cos(x / S.R)) + .004, all = keys.keys, lo = all[0].x - all[0].w / 2, m = keys.mesh.matrixWorld;
    if (big) stage.unzoom(); else { stage.pin = [0, -.9]; stage.wantZoom = clamp(1.84 * stage.zoom / (at(0, S.c[1] + S.h / 2, S.c[2])[1] + .9), 1, 1.11); }   // 凑近一点，显示器上沿还得在画面里
    ui.classList.toggle("big", big);
    this.pads.forEach((b, i) => {
      const x = (i - 1.5) * w, p = u.uP.value.slice(i * 3, i * 3 + 3);
      let box;                                   // 这一块在窗口里的位置：左、上、宽、高
      if (big) {
        const g = Math.min(innerWidth, 560), top = px(...at(0, S.c[1] - S.h / 2, S.c[2]))[1] + (innerHeight > innerWidth ? innerHeight * .16 : 24);
        box = [(innerWidth - g) / 2 + g / 4 * i, top, g / 4, innerHeight - top];
      } else {
        const k = -lo / 2, c = [[i, -1.4], [i + 1, -1.4], [i, 3.3], [i + 1, 3.3]].map(([n, r]) => { const v = new THREE.Vector3(lo + n * k, .029, r < 0 ? all[0].z - .012 : all.at(-1).z + .012).applyMatrix4(m); return px(...at(v.x, v.y, v.z)); });
        box = [(c[0][0] + c[2][0]) / 2, c[0][1], (c[1][0] + c[3][0] - c[0][0] - c[2][0]) / 2, c[2][1] - c[0][1] + 44];
      }
      const land = big ? box[1] + 34 : box[1] + (box[3] - 44) * .5, mid = box[0] + box[2] / 2, wide = box[2] / 2 - 4;
      [[...at(x, S.c[1] + S.h / 2 - .012, deep(x))], [...at(x, S.c[1] - S.h / 2 + .012, deep(x))]].forEach(([X, Y], j) => p[j].set(X, Y, (at(x + w / 2, S.c[1], deep(x))[0] - at(x - w / 2, S.c[1], deep(x))[0]) / 2 - .004));
      p[2].set(mid / innerWidth * 2 - 1, 1 - land / innerHeight * 2, wide / innerWidth * 2);
      const key = box.map(v => Math.round(v * 2) / 2).join();
      if (b.box !== key) { b.box = key; ["--x", "--y", "--w", "--h"].forEach((k, j) => b.style.setProperty(k, Math.round(box[j] * 2) / 2 + "px")); }
    });
    const [p0, p1, p2] = u.uP.value, a = p0.y - p1.y, c = p1.y - p2.y;
    u.uBend.value = a / (a + c);
    u.uLong.value = (big ? 32 : 28) / innerHeight * 2 / (a + c);
  }

  // ---- 显示器上画的：左边封面，中间留给光道，右边连中几下；没在敲的时候写歌名和评价
  paint(c, t, dt) {
    const { monitor, player } = this.stage, song = player.songs[this.index], art = monitor.art(song), { phase } = this, live = phase === "play" || phase === "rest";
    monitor.wash(c, SONG, art);
    const ready = art instanceof HTMLCanvasElement || art.naturalWidth > 0, left = this.big && live ? 210 : 386, lean = y => SLANT * (H / 2 - y);
    c.save();
    slab(c, -90, left, 0, H);
    c.clip();
    c.fillStyle = "#2a1c5e"; c.fillRect(0, 0, 460, H);
    if (ready) { const s = Math.min(art.naturalWidth || art.width, art.naturalHeight || art.height); c.drawImage(art, 0, 0, s, s, left - 406, 0, H, H); }
    c.restore();
    c.fillStyle = PINK; slab(c, left, left + 8, 0, H); c.fill();
    c.textAlign = "left";
    const write = (s, x, y, size, color, room = W - 40 - x - lean(y)) => { c.fillStyle = color; return fit(c, s, x + lean(y), y, size, room, 24); };
    if (phase === "tune") {
      const T = this.tuned;
      c.textAlign = "center";
      write(T.ok ? "对好了" : "跟着敲八下", W / 2 + 190, 200, 120, PALE, 760);
      for (let i = 0; i < TAPS; i++) { c.fillStyle = i < T.taps.length ? (T.ok ? PINK : LILAC) : "rgb(251 244 255 / .2)"; slab(c, 470 + i * 92, 470 + i * 92 + 70, 300, 370); c.fill(); }
    } else if (live) {
      const x = this.big ? 1040 : 930, k = this.pop ? Math.max(0, 1 - this.pop.t / .18) : 0, a = this.pop ? clamp(1.6 - this.pop.t * 2, 0, 1) : 0;
      if (this.run > 1) write(String(this.run), x, 330, 190 + 26 * k, PALE, W - 20 - x);
      if (a > 0) { c.globalAlpha = a; write(WORDS[this.pop.kind], x, 150, 96 + 30 * k, { just: PINK, near: LILAC, miss: SOFT }[this.pop.kind]); c.globalAlpha = 1; }
      const f = clamp(player.audio.currentTime / (player.audio.duration || 1), 0, 1);
      c.fillStyle = "rgb(251 244 255 / .24)"; slab(c, x, W - 60, 430, 440); c.fill();
      c.fillStyle = PALE; slab(c, x, x + (W - 60 - x) * f, 430, 440); c.fill();
      if (phase === "rest") { c.fillStyle = "rgb(13 7 34 / .6)"; c.fillRect(0, 0, W, H); c.textAlign = "center"; write("停一停", W / 2, 310, 130, PALE, 800); }
    } else if (phase === "done") {
      const { just, near, miss } = this.count, pct = Math.floor(this.score * 100 + 1e-6);
      write(RANKS.find(r => this.score >= r[0])[1], 440, 180, 130, PALE);
      const w = write(`${pct}%`, 440, 320, 112, PINK, 400);
      write(this.fresh ? "新纪录" : `最好 ${Math.floor(this.best * 100 + 1e-6)}%`, 440 + w + 50, 320, 52, this.fresh ? "#ffe07a" : SOFT);
      write(`准 ${just}   好 ${near}   漏 ${miss}   连 ${this.top}`, 440, 440, 60, PALE);
    } else {
      write(song.title, 440, 220, 128, PALE);
      if (song.artist) write(song.artist, 440, 306, 54, "#ffc4e2");
      if (this.best !== null) write(`最好 ${Math.floor(this.best * 100 + 1e-6)}%`, 440, 440, 60, LILAC);
    }
    c.textAlign = "left";
    return live || phase === "tune" || !ready;
  }

  // ---- 入口（main.js）问的
  pick() { return null; }
  hover() { return false; }
  key(e) {
    const i = CODES.indexOf(e.code);
    if (i >= 0) { if (!e.repeat) this.press(i, e.timeStamp); return true; }
    if (/^Key[WAS]$/.test(e.code)) return true;                                   // 平时是转头
    if (e.code === "Space" && (e.repeat || this.phase === "play")) { if (!e.repeat) this.main(); return true; }
    return false;
  }

  /** 屋里恢复原样。来之前歌在放就接着放，没在放就停回原来的地方 */
  stop() {
    if (this.gone) return;
    this.gone = true;
    this.off.abort();
    this.tock?.pause();
    if (this.tock) URL.revokeObjectURL(this.tock.src);
    const { stage, player, before: b } = this;
    if (this.lanes) { stage.scene.remove(this.lanes.mesh); this.lanes.mesh.geometry.dispose(); this.lanes.mesh.material.dispose(); }
    if (!b) return;
    this.ui.remove();
    stage.rule = null;
    stage.deck = b.deck; stage.wantFocus = b.focus;
    stage.unzoom();
    stage.monitor.guest = null; stage.monitor.dirty = true;
    stage.monitor.rest(false);
    if (b.on) { if (!player.playing) player.play(); } else { if (player.i !== b.i) player.pick(b.i, false); player.audio.pause(); if (b.started) player.audio.currentTime = b.at; }
  }
}

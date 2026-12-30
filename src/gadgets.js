// 要现场画的小物件：掌机里的游戏、床头平板、机柜屏、门锁、空调温度、地球仪、魔方、键盘灯、彩灯、扫地机器人。
// 它们盖在底图里原来的位置上，位置由 room/spots.py 从建模脚本里算出来
import * as THREE from "three";
import spots from "./spots.json";
import { ADD, canvas, FONT, LIT, MIX, texOf, world } from "./gl.js";
import { place } from "./props.js";

const { screens } = spots, TAU = Math.PI * 2, { lerp, clamp, smoothstep } = THREE.MathUtils;
const V3 = (...a) => new THREE.Vector3(...a), rand = (a, b) => a + Math.random() * (b - a), range = n => [...Array(n).keys()];

const PANEL = "uniform sampler2D tMap; uniform float uOn; void main() { o = vec4(toLinear(texture(tMap, vUv).rgb) * uOn, .6); }";
const LIGHT = "uniform sampler2D tMap; uniform float uOn; void main() { o = vec4(toLinear(texture(tMap, vUv).rgb) * uOn, 0.); }";

/** 一块画布贴在小屏幕上 */
export class Panel {
  constructor(spec, w, h, bright, { add = false, lift = .0016 } = {}) {
    this.c = canvas(w, h);
    this.x = this.c.getContext("2d");
    this.tex = texOf(this.c, true);
    this.u = { tMap: { value: this.tex }, uOn: { value: bright } };
    this.mesh = place(new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h), world(add ? LIGHT : PANEL, this.u, add ? ADD : {})), spec.m);
    this.mesh.translateZ(lift);
  }
  paint(f) { f(this.x, this.c.width, this.c.height); this.tex.needsUpdate = true; }
}

// ---- 掌机：小猫在屋顶上跑。没人玩时自己跑，点一下开始，再点就是跳（空中还能再跳一次）
const GROUND = 222, CAT = 96;
export class Pad extends Panel {
  constructor() {
    super(screens.pad, 480, 270, .92);
    try { this.best = +localStorage.getItem("cat") || 0; } catch { this.best = 0; }
    this.reset("demo");
  }
  reset(mode) { Object.assign(this, { mode, y: 0, vy: 0, jumps: 0, run: 0, bonus: 0, speed: mode === "play" ? 215 : 190, things: [], next: 260, t: 0 }); }
  get score() { return Math.floor(this.run / 24) + this.bonus; }
  /** 返回这一下是开始还是跳 */
  tap() {
    if (this.mode !== "play") { this.reset("play"); return "start"; }
    if (this.jumps > 1) return "";
    this.vy = this.jumps ? 430 : 500;
    this.jumps++;
    return "jump";
  }
  update(dt) {
    if (this.mode === "demo" && (this.idle = (this.idle ?? 0) + dt) < .045) return ""; // 没人玩时一秒画二十来次就够
    if (this.mode === "demo") { dt = this.idle; this.idle = 0; }
    this.t += dt;
    if (this.mode === "over") { if (this.t > 2.6) this.reset("demo"); this.paint((c, w, h) => this.draw(c, w, h)); return ""; }
    let said = "";
    this.speed = Math.min(430, this.speed + dt * (this.mode === "play" ? 6.5 : 0));
    this.run += this.speed * dt;
    if (this.run > this.next) {
      const n = Math.random() < .5 ? 1 : Math.random() < .7 ? 2 : 3;
      this.things.push({ x: this.run + 420, w: rand(26, 40), h: 13 * n + 6, n, hue: Math.floor(rand(0, 5)) });
      if (Math.random() < .45) this.things.push({ x: this.run + 420 + rand(110, 170), w: 22, h: 0, star: rand(56, 104) });
      this.next = this.run + rand(250, 460) * Math.sqrt(this.speed / 200);
    }
    this.things = this.things.filter(o => o.x > this.run - CAT - 60);
    this.vy -= 1500 * dt;
    this.y += this.vy * dt;
    if (this.y <= 0) { this.y = this.vy = 0; this.jumps = 0; }
    for (const o of this.things) {
      const x = o.x - this.run;
      if (this.mode === "demo" && !o.star && !this.jumps && x > 0 && x < this.speed * .20 + 14) { this.vy = 500; this.jumps = 1; }
      if (x > 20 || x + o.w < -20) continue;
      if (o.star) { if (Math.abs(o.star - this.y - 20) < 34) { o.x = -1e4; this.bonus += 10; said = "star"; } }
      else if (this.y < o.h - 7 && x < 13 && x + o.w > -13 && this.mode === "play") {
        this.last = this.score;
        this.record = this.last > this.best;
        if (this.record) { this.best = this.last; try { localStorage.setItem("cat", this.best); } catch { /* 存不了就算了 */ } }
        this.mode = "over"; this.t = 0;
        said = "over";
      }
    }
    this.paint((c, w, h) => this.draw(c, w, h));
    return said;
  }
  draw(c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h), R = this.run;
    for (const [t, k] of [[0, "#2c1c66"], [.55, "#8a3f9c"], [1, "#f08ab0"]]) g.addColorStop(t, k);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffe9d6"; c.beginPath(); c.arc(372, 74, 34, 0, TAU); c.fill();
    const wild = n => Math.abs(Math.sin(n) * 43758.5) % 1;
    for (const [k, col, tall] of [[.18, "#6a358f", 118], [.42, "#40226f", 74]]) for (let i = Math.floor(R * k / 46) - 1; i < (R * k + w) / 46 + 1; i++) { // 远近两排楼
      const x = i * 46 - R * k, y = GROUND - 26 - wild(i * 12.9 + tall) * tall;
      c.fillStyle = col; c.fillRect(x, y, 41, h);
      if (k > .3) { c.fillStyle = "#ffcf8a"; for (const j of range(5)) if (wild(i * 7.1 + j * 3.3) > .5) c.fillRect(x + 7 + j % 2 * 17, y + 9 + j * 12, 7, 6); }
    }
    c.fillStyle = "#1c1140"; c.fillRect(0, GROUND, w, h);
    c.fillStyle = "#b9a8ff"; c.fillRect(0, GROUND, w, 3);
    c.fillStyle = "#35246c"; for (let i = 0; i < 12; i++) c.fillRect(i * 44 - R % 44, GROUND + 13, 26, 5);
    for (const o of this.things) {
      const x = CAT + o.x - R;
      if (o.star) {
        c.fillStyle = "#ffe07a"; c.save(); c.translate(x + 11, GROUND - o.star); c.rotate(this.t * 2); c.beginPath();
        for (let i = 0; i < 8; i++) { const a = i * TAU / 8, r = i % 2 ? 5 : 14; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        c.fill(); c.restore();
      }
      else for (let i = 0; i < o.n; i++) {
        c.fillStyle = ["#ff9fd0", "#ffd27a", "#7fe3ee", "#b9a8ff", "#ff8a6a"][(o.hue + i * 2) % 5];
        c.fillRect(x + (i % 2 ? 3 : 0), GROUND - 13 * (i + 1) - 4, o.w - (i % 2 ? 5 : 0), 12); c.fillStyle = "#fff6e6";
        c.fillRect(x + o.w * .7, GROUND - 13 * (i + 1) - 2, o.w * .2, 8);
      }
    }
    const y = GROUND - this.y - 17, step = R / 15, air = this.y > 1, dead = this.mode === "over"; // 猫
    c.save(); c.translate(CAT, y); if (dead) c.rotate(-.25);
    c.strokeStyle = c.fillStyle = "#fff4ea"; c.lineCap = "round";
    c.lineWidth = 6; c.beginPath(); c.moveTo(-15, -3); c.quadraticCurveTo(-31, -6 + Math.sin(this.t * 9) * 5, -29, -23); c.stroke();
    c.lineWidth = 5.5; for (const [x, p] of [[-11, 0], [-6, 2.4], [8, 1.2], [13, 3.6]]) {
      c.beginPath(); c.moveTo(x, 4); c.lineTo(x + (air ? (x > 0 ? 9 : -9) : Math.sin(step + p) * 7), air ? 9 : 16 - Math.max(0, Math.cos(step + p)) * 5); c.stroke();
    }
    c.beginPath(); c.ellipse(0, -3, 19, 10.5, -.05, 0, TAU); c.fill();
    c.beginPath(); c.arc(17, -13, 10.5, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(9, -18); c.lineTo(10, -31); c.lineTo(18, -23); c.moveTo(18, -23); c.lineTo(26, -30); c.lineTo(26, -17); c.fill();
    c.fillStyle = "#ff9fd0"; c.beginPath(); c.moveTo(12, -20); c.lineTo(12, -26); c.lineTo(16, -22); c.fill();
    c.fillStyle = "#2a1758"; c.beginPath(); c.arc(21, -14, dead ? 1.2 : 2.6, 0, TAU); c.fill();
    c.restore();
    c.fillStyle = "#fff6ff"; c.textBaseline = "alphabetic";
    if (dead) { c.fillStyle = "rgb(23 13 56 / .55)"; c.fillRect(0, 0, w, h); c.textAlign = "center"; c.fillStyle = this.record ? "#ffe07a" : "#fff6ff"; c.font = `110px ${FONT}`; c.fillText(this.last, w / 2, 170); }
    else if (this.mode === "play") { c.textAlign = "right"; c.font = `40px ${FONT}`; c.fillText(this.score, w - 18, 46); }
    else { if (this.best) { c.textAlign = "right"; c.font = `40px ${FONT}`; c.fillText(this.best, w - 18, 46); } if (this.t % 1.2 < .8) { c.beginPath(); c.moveTo(222, 100); c.lineTo(262, 122); c.lineTo(222, 144); c.fill(); } }
  }
}

// ---- 床头平板：正在放的歌
export class Tablet extends Panel {
  constructor(monitor, player) { super(screens.tablet, 500, 350, .74); this.monitor = monitor; this.player = player; this.wait = 0; }
  update(dt) {
    if ((this.wait -= dt) > 0) return;
    this.wait = this.player.playing ? .25 : 1.5;
    const P = this.player, art = this.monitor.art(P.song);
    this.paint((c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#3a226e"); g.addColorStop(1, "#d064be");
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.save(); c.beginPath(); c.roundRect(34, 66, 200, 200, 17); c.clip(); c.fillStyle = "#f6bcd6"; c.fillRect(34, 66, 200, 200);
      if (art.width) { const s = Math.min(art.width, art.height); c.drawImage(art, (art.width - s) / 2, (art.height - s) / 2, s, s, 34, 66, 200, 200); }
      c.restore();
      c.fillStyle = "#fffaff"; c.textAlign = "left"; c.textBaseline = "alphabetic"; c.font = `44px ${FONT}`;
      c.save(); c.beginPath(); c.rect(262, 0, 212, h); c.clip(); const tw = c.measureText(P.song.title).width; c.font = `${Math.max(24, Math.min(44, 44 * 208 / tw))}px ${FONT}`; c.fillText(P.song.title, 262, 126); c.restore();
      c.fillStyle = "rgb(255 250 255 / .35)"; c.fillRect(262, 162, 204, 7);
      c.fillStyle = "#fffaff"; c.fillRect(262, 162, 204 * P.progress, 7); c.beginPath(); c.arc(262 + 204 * P.progress, 165.5, 9, 0, TAU); c.fill();
      c.beginPath(); if (P.playing) { c.rect(346, 206, 12, 42); c.rect(370, 206, 12, 42); } else { c.moveTo(348, 204); c.lineTo(388, 227); c.lineTo(348, 250); } c.fill();
    });
  }
}

// ---- 门锁
export class Lock extends Panel {
  constructor() { super(screens.lock, 270, 450, 1.3); this.open = this.alarm = false; this.draw(); }   // alarm：整块变红
  toggle() { this.open = !this.open; this.draw(); }
  /** 红着等停电的时候，底下三个点轮着亮：东西还在下 */
  wait(t) { const n = Math.floor(t * 2.6) % 4; if (this.alarm && n !== this.n) { this.n = n; this.draw(); } }
  draw() {
    if (this.guest) { this.paint(this.guest); return; }   // 封锁的时候画什么由 blackout.js 定
    const { alarm } = this, open = this.open && !alarm, col = alarm ? "#ff2438" : open ? "#ffb0dc" : "#6ef0d6", back = alarm ? "#24030a" : "#080e18";
    this.paint((c, w, h) => {
      c.fillStyle = back; c.fillRect(0, 0, w, h);
      c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = alarm ? "#ff4a5a" : open ? "#ffd6ec" : "#96e2f0"; c.font = `46px ${FONT}`; c.fillText("21F", w / 2, 56);
      c.strokeStyle = c.fillStyle = col; c.lineWidth = 13; c.beginPath();
      if (open) {
        c.arc(w / 2 + 40, 168, 38, Math.PI, TAU); c.moveTo(w / 2 + 2, 168); c.lineTo(w / 2 + 2, 196);
      } else { c.arc(w / 2, 168, 38, Math.PI, TAU); c.moveTo(w / 2 - 38, 168); c.lineTo(w / 2 - 38, 196); c.moveTo(w / 2 + 38, 168); c.lineTo(w / 2 + 38, 196); }
      c.stroke();
      c.beginPath(); c.roundRect(w / 2 - 60, 190, 120, 88, 16); c.fill();
      c.fillStyle = back; c.beginPath(); c.ellipse(w / 2, 238, 13, 10, 0, 0, TAU); c.fill(); for (const [x, y] of [[-15, 224], [-6, 216], [6, 216], [15, 224]]) { c.beginPath(); c.ellipse(w / 2 + x, y, 4, 5.4, 0, 0, TAU); c.fill(); }
      c.fillStyle = alarm ? "#ff4a5a" : open ? "#ffe4f3" : "#d6f6f6"; c.font = `58px ${FONT}`; c.fillText(open ? "已开锁" : "已上锁", w / 2, 332);
      c.fillStyle = col; for (const i of range(3)) { c.globalAlpha = open || alarm && i < this.n ? 1 : .35; c.beginPath(); c.arc(w / 2 + (i - 1) * 32, 398, 7, 0, TAU); c.fill(); } c.globalAlpha = 1;
    });
  }
}

/** 一小块会亮的字，盖在借来的底图上：空调温度、门垫上的字 */
export class Words {
  constructor(spec, cover, w, h, bright) {
    this.group = new THREE.Group();
    this.cover = place(cover, spec.m).translateZ(.0012);
    this.text = new Panel(spec, w, h, bright, { add: true, lift: .0022 });
    this.group.add(this.cover, this.text.mesh);
    this.group.visible = false;
    this.bright = bright;
  }
  say(s, px, col) {
    this.group.visible = true;
    this.text.paint((c, w, h) => { c.fillStyle = "#000"; c.fillRect(0, 0, w, h); c.fillStyle = col; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `${px}px ${FONT}`; c.fillText(s, w / 2, h * .53); });
  }
  fade(k) { this.group.visible = k > .01; this.cover.material.uniforms.uAlpha.value = k; this.text.u.uOn.value = this.bright * k; }
}

// ---- 机柜屏：流量一直在走
const TRAFFIC = /* glsl */ `
uniform float uTime, uBusy;
void main() {
  vec2 p = vUv; vec3 c = vec3(.0018, .003, .007);
  for (int k = 0; k < 3; k++) {
    float x = (p.x - .023 - float(k) * .231) / .2, y = (p.y - .13) / .56;
    if (x < 0. || x > 1.) continue;
    float s = x * 9. + uTime * (.9 + uBusy * 2.4) + float(k) * 31., v = .14 + .72 * (vnoise(vec2(s, 1.7)) * .7 + vnoise(vec2(s * 3.1, 9.2)) * .3) + uBusy * .16;
    vec3 col = k == 0 ? vec3(.12, .72, .87) : k == 1 ? vec3(.43, .26, 1.) : vec3(1., .29, .52);
    c += col * (smoothstep(v, v - .02, y) * step(0., y) * .16 + smoothstep(.055, .02, abs(y - v)) * .95 + step(abs(y + .02), .012) * .1);
  }
  float i = floor((p.x - .738) / .0385), f = fract((p.x - .738) / .0385);
  if (i >= 0. && i < 6. && f < .64) { float h = .22 + .68 * vnoise(vec2(i * 7.7, uTime * (.8 + uBusy * 3.))) + uBusy * .1, y = (p.y - .13) / .68; if (y > 0. && y < h) c += h < .78 ? vec3(.16, .87, .51) : vec3(1., .45, .10); }
  o = vec4(c * 1.5, .5);
}`;
export const traffic = () => {
  const { w, h, m } = screens.rack, mesh = place(new THREE.Mesh(new THREE.PlaneGeometry(w, h), world(TRAFFIC, { uTime: { value: 0 }, uBusy: { value: 0 } })), m);
  mesh.translateZ(.0016);
  return mesh;
};

// ---- 地球仪和魔方：和底图里一模一样的位置和大小，但是能转
const GLOBE = LIT + /* glsl */ `
uniform float uSpin;
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); float n = dot(i, vec3(1., 57., 113.)); return mix(mix(mix(hash1(n), hash1(n + 1.), f.x), mix(hash1(n + 57.), hash1(n + 58.), f.x), f.y), mix(mix(hash1(n + 113.), hash1(n + 114.), f.x), mix(hash1(n + 170.), hash1(n + 171.), f.x), f.y), f.z); }
void main() {
  float a = vUv.x * 6.28318 + uSpin, b = (vUv.y - .5) * 3.14159;
  vec3 s = vec3(cos(a) * cos(b), sin(b), sin(a) * cos(b)), n = normalize(vN);
  float land = smoothstep(.50, .525, n3(s * 1.9 + 4.) * .6 + n3(s * 4.3 + 9.) * .28 + n3(s * 9. + 2.) * .12);
  vec3 col = mix(vec3(.025, .023, .155), vec3(.42, .27, .64), land * (.80 + .20 * n3(s * 14.)));
  vec3 l = vec3(.12, .08, .20) + vec3(.95, .42, 1.15) * pow(max(n.y * .8 + n.z * .25, 0.), 1.6) * .62 + vec3(.9, .85, 1.) * pow(max(dot(n, normalize(vec3(.35, .1, .93))), 0.), 2.) * .24;
  float gloss = pow(max(dot(n, normalize(vec3(.55, .80, .15))), 0.), 26.);
  o = vec4((dimmed(col * l + vec3(.55, .28, .70) * gloss * .16, vec3(uRoom)) + col * window(n)) * uDim, 1.);
  if (uCut > 0.) o.rgb += blackout((col * .7 + .02) * (.35 + .65 * max(n.x, 0.)), vW, 0.);
}`;
export class Globe {
  constructor(shared) {
    this.u = { ...shared, uSpin: { value: 0 } };
    this.mesh = place(new THREE.Mesh(new THREE.SphereGeometry(spots.globe.r * 1.012, 48, 28), world(GLOBE, this.u)), spots.globe.m);
    this.v = 0;
  }
  spin() { this.v = Math.min(26, this.v + 11); }
  update(dt) { this.v *= Math.exp(-dt * .75); this.u.uSpin.value += this.v * dt; }
}

const CUBE = LIT + /* glsl */ `
uniform vec3 uCol[6];
void main() {
  float k = floor(vUv.x); vec2 p = abs(vec2(fract(vUv.x), vUv.y) - .5);
  vec3 n = normalize(vN), a = vec3(.006);
  if (k > .5) a = mix(a, uCol[int(k - .5)], smoothstep(.45, .42, max(p.x, p.y)) * smoothstep(.62, .58, p.x + p.y > .8 ? 1. : 0.));
  vec3 l = vec3(.20, .16, .30) + vec3(1., .62, .55) * max(n.y, 0.) * .42 + vec3(.55, .42, .80) * max(dot(n, normalize(vec3(.8, .1, -.6))), 0.) * .42;
  o = vec4((dimmed(a * l, vec3(uRoom)) + a * window(n)) * uDim, 1.);
  if (uCut > 0.) o.rgb += blackout(a * (.4 + .6 * max(n.x, 0.)), vW, 0.);
}`;
export class Cube {
  constructor(shared) {
    const col = ["#e8e6ee", "#f2b33c", "#d8443c", "#7c5cf0", "#3fae6a", "#ee8fc0"].map(c => new THREE.Vector3(...new THREE.Color().setStyle(c).toArray()));
    this.cubies = [];
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) this.cubies.push({ at: V3(x, y, z), home: V3(x, y, z), q: new THREE.Quaternion() });
    const n = 27 * 24, g = new THREE.BufferGeometry(), idx = [], uv = [];
    this.faces = []; // 每个面：属于哪一小块、法线、四个角
    for (const c of this.cubies) [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach((d, f) => {
      const N = V3(...d), U = Math.abs(d[1]) ? V3(1, 0, 0) : V3(0, 1, 0), W = U.clone().cross(N), k = this.faces.length * 4, on = c.home.dot(N) > .5 ? f + 1 : 0;
      this.faces.push([c, N, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => N.clone().multiplyScalar(.5).addScaledVector(W, a * .5).addScaledVector(U, b * .5))]);
      uv.push(on, 0, on + .9999, 0, on + .9999, 1, on, 1);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    });
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = place(new THREE.Mesh(g, world(CUBE, { ...shared, uCol: { value: col } }, { side: THREE.DoubleSide })), spots.cube.m);
    this.mesh.translateY(spots.cube.s / 2);
    this.mesh.frustumCulled = false;
    this.queue = [];
    this.angle = 0;
    for (const _ of range(24)) { this.queue = [this.any()]; this.finish(); } // 先打乱
    this.queue = [];
    this.shape();
  }
  any() { return { axis: Math.floor(rand(0, 3)), side: Math.random() < .5 ? -1 : 1, dir: Math.random() < .5 ? -1 : 1 }; }
  twist() { while (this.queue.length < 6) { const m = this.any(); if (m.axis !== this.queue.at(-1)?.axis) this.queue.push(m); } }
  turn(m, a) { return new THREE.Quaternion().setFromAxisAngle(V3(+(m.axis === 0), +(m.axis === 1), +(m.axis === 2)), a * m.dir); }
  in(m, c) { return Math.round(c.at.getComponent(m.axis)) === m.side; }
  finish() { const m = this.queue.shift(), q = this.turn(m, Math.PI / 2); for (const c of this.cubies) if (this.in(m, c)) { c.at.applyQuaternion(q).round(); c.q.premultiply(q); } this.angle = 0; }
  update(dt) {
    if (!this.queue.length) return false;
    this.angle += dt / .17;
    const done = this.angle >= 1;
    if (done) this.finish();
    this.shape();
    return done;
  }
  shape() {
    const m = this.queue[0], live = m && this.turn(m, smoothstep(this.angle, 0, 1) * Math.PI / 2), s = spots.cube.s / 3 * 1.012, { position: p, normal: n } = this.mesh.geometry.attributes, v = V3();
    this.faces.forEach(([c, N, q], f) => {
      const move = live && this.in(m, c);
      q.forEach((k, i) => { v.copy(k).applyQuaternion(c.q).add(c.at); if (move) v.applyQuaternion(live); v.multiplyScalar(s); p.setXYZ(f * 4 + i, v.x, v.y, v.z); });
      v.copy(N).applyQuaternion(c.q); if (move) v.applyQuaternion(live);
      for (const i of range(4)) n.setXYZ(f * 4 + i, v.x, v.y, v.z);
    });
    p.needsUpdate = n.needsUpdate = true;
  }
}

// ---- 键盘：按下的键亮起来，往四周荡开一圈。敲真键盘时，桌上的这把也跟着亮
const abc = s => [...s].map(k => "Key" + k);
const KEYS = [
  ["Escape", ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => "Digit" + n), "Minus", "Equal", "Backspace"],
  ["Tab", ...abc("QWERTYUIOP"), "BracketLeft", "BracketRight", "Backslash"],
  ["CapsLock", ...abc("ASDFGHJKL"), "Semicolon", "Quote", "Enter"],
  ["ShiftLeft", ...abc("ZXCVBNM"), "Comma", "Period", "Slash", "ShiftRight", "ArrowUp"],
  ["ControlLeft", "MetaLeft", "AltLeft", "Space", "AltRight", "ArrowLeft", "ArrowDown", "ArrowRight"],
];
const WIDE = [[...Array(13).fill(1), 2], [1.5, ...Array(12).fill(1), 1.5], [1.75, ...Array(11).fill(1), 2.25], [2.25, ...Array(10).fill(1), 1.75, 1], [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25]]; // 和 front.py 的 keyboard 一致
export class Keys {
  constructor(shared) {
    const u = .0178, pos = [], uv = [], id = [], idx = [];
    this.keys = [];
    WIDE.forEach((row, r) => {
      const k = 15 / row.reduce((a, b) => a + b, 0);
      let x = -7.5 * u;
      row.forEach((w, i) => {
        const W = w * u * k, a = W / 2 - .001, n = this.keys.length, y = .0290, z = -(2 - r) * u;
        this.keys.push({ code: KEYS[r][i], x: x + W / 2, z, w: W, v: 0 });
        for (const [s, t] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { pos.push(x + W / 2 + s * a, y, z + t * (u / 2 - .001)); uv.push((s + 1) / 2 * W / u, (1 - t) / 2); id.push(n, W / u); }
        idx.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
        x += W;
      });
    });
    const g = new THREE.BufferGeometry(), N = Math.ceil(this.keys.length / 4);
    for (const [k, v, n] of [["position", pos, 3], ["uv", uv, 2], ["k", id, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    g.setIndex(idx);
    this.level = { value: range(N).map(() => new THREE.Vector4(0, 0, 0, 0)) };
    const m = world(LIT + "in float vK, vL; void main() { vec2 p = vec2(vUv.x - .5 * vL, vUv.y - .5), q = max(abs(p) - vec2(.5 * vL - .22, .28), 0.); float d = length(q); vec3 c = mix(rgbAt(vW), vec3(1., .86, 1.), .18); o = vec4(c * vK * (smoothstep(.20, .12, d) * 2.6 + exp(-d * 9.) * .5), 0.); }", { ...shared, uK: this.level }, { ...ADD, side: THREE.DoubleSide });
    m.vertexShader = `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec4 uK[${N}]; in vec3 position; in vec2 uv, k; out vec3 vW, vN; out vec2 vUv; out float vK, vL;
void main() { int i = int(k.x + .5); vK = uK[i / 4][i % 4]; vL = k.y; vN = vec3(0.); vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
    this.mesh = place(new THREE.Mesh(g, m), spots.keyboard);
    this.mesh.renderOrder = 6;
    this.rings = [];
  }
  /** 世界坐标里的一点离哪个键最近 */
  at(p) {
    const q = this.mesh.worldToLocal(p.clone()), far = k => Math.max(0, Math.abs(q.x - k.x) - k.w / 2) + Math.max(0, Math.abs(q.z - k.z) - .009);
    return this.keys.reduce((best, k, i, all) => (far(k) < far(all[best]) ? i : best), 0);
  }
  index(code) { return this.keys.findIndex(k => k.code === code); }
  press(i, ring = true) { if (i < 0) return; this.keys[i].v = 1.6; if (ring) this.rings.push({ x: this.keys[i].x, z: this.keys[i].z, t: 0 }); }
  update(dt) {
    this.rings = this.rings.filter(r => (r.t += dt) < 1);
    let any = false;
    this.keys.forEach((k, i) => {
      k.v *= Math.exp(-dt * 7);
      let v = k.v;
      for (const r of this.rings) { const d = Math.hypot(k.x - r.x, k.z - r.z) - r.t * .34; v += Math.exp(-d * d * 5200) * Math.exp(-r.t * 3.4) * .9; }
      this.level.value[i >> 2].setComponent(i & 3, v < .004 ? 0 : v);
      any ||= v > .004;
    });
    this.mesh.visible = any;
  }
}

// ---- 床头那串彩灯：点一下换一种闪法
export class Bulbs {
  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(spots.bulbs.flat(), 3));
    this.u = { uTime: { value: 0 }, uPx: { value: 1 }, uMode: { value: 0 }, uOn: { value: 0 } };
    this.points = new THREE.Points(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, ...ADD, uniforms: this.u,
      vertexShader: `precision highp float; uniform mat4 modelViewMatrix, projectionMatrix; uniform float uTime, uPx, uMode, uOn; in vec3 position; out vec3 vC;
void main() { float i = float(gl_VertexID); vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; gl_PointSize = uPx * .12 / -v.z;
  vec3 h = .5 + .5 * cos(6.28318 * (fract(i * .381 + (uMode > 2.5 ? uTime * .12 : 0.)) + vec3(0., .33, .67)));
  float k = uMode < 1.5 ? pow(.5 + .5 * sin(uTime * (2.2 + fract(i * .77) * 2.) + i * 2.4), 3.) : uMode < 2.5 ? pow(max(0., cos(uTime * 3.4 - i * .5)), 8.) * 1.3 : .75;
  vC = mix(vec3(1., .55, .22), h * h * 1.6, uMode < 1.5 ? .85 : uMode < 2.5 ? .15 : 1.) * k * uOn; }`,
      fragmentShader: "precision highp float; in vec3 vC; out vec4 o; void main() { float d = length(gl_PointCoord - .5) * 2.; o = vec4(vC * (exp(-d * d * 46.) * 16. + exp(-d * 4.6) * 1.1 * smoothstep(1., .5, d)), 0.); }",
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.mode = 0;
  }
  next() { this.mode = (this.mode + 1) % 4; if (this.mode) this.u.uMode.value = this.mode; }
  update(t, dt, px) { this.u.uTime.value = t; this.u.uPx.value = px; this.u.uOn.value += ((this.mode ? 1 : 0) - this.u.uOn.value) * (1 - Math.exp(-dt * 6)); this.points.visible = this.u.uOn.value > .01; }
}

// ---- 扫地机器人：点一下出门转一圈，再点就回去。停着的时候显示的是底图里那台
const ROBOT = LIT + /* glsl */ `
uniform vec3 uAt; uniform float uTurn, uLed;
void main() {
  vec3 q = vW - uAt, n = normalize(vN);
  vec2 p = mat2(cos(uTurn), sin(uTurn), -sin(uTurn), cos(uTurn)) * q.xz;
  float r = length(p), px = fwidth(r);
  vec3 a = vec3(.022, .021, .030), e = vec3(0.);
  if (q.y > .079 && r > .046) {
    a = mix(vec3(.76, .74, .86), a, smoothstep(.150 - px, .150, r));
    e = vec3(.46, .24, 1.) * (smoothstep(.0035 + px, .0015, abs(r - .054)) * 3.4 + exp(-abs(r - .054) * 90.) * .22) * uLed;
    vec2 b = abs(p - vec2(0., .092)) - vec2(.018, .002);
    a = mix(a, vec3(.03), smoothstep(.006 + px, .006, length(max(b, 0.))));
  }
  vec3 l = vec3(.055, .045, .105) + vec3(.40, .28, .80) * max(n.y, 0.) * .50 + vec3(.10, .07, .20) * max(-n.z, 0.);
  o = vec4((dimmed(a * l, vec3(uRoom)) + a * window(n) + e) * uDim, 1.);
  if (uCut > 0.) o.rgb += blackout(a * (.35 + .65 * max(n.y, 0.)), vW, 0.);
}`;
/** 平铺在地上的长圆形，两头圆心在 a、b，半径 r。uv 从边上的 0 到中间的 .5，给补丁的边化开用 */
function capsule(a, b, r, n = 48) {
  const g = new THREE.BufferGeometry(), pos = [], uv = [], idx = [], dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (let i = 0; i <= n; i++) for (const k of [0, 1]) {
    const q = i / n * TAU - Math.PI / 2, c = i <= n / 2 ? b : a;
    pos.push(c[0] + Math.sin(dir + q) * r * k, .001, c[1] + Math.cos(dir + q) * r * k);
    uv.push(k ? 0 : .5, .5);
  }
  for (let i = 0; i <= n; i++) { const p = i * 2, q = (i + 1) % (n + 1) * 2; idx.push(p, p + 1, q + 1, p, q + 1, q); }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const PATH = [[-.80, 3.57], [-.82, 3.18], [-.20, 3.02], [.62, 3.10], [1.10, 2.86], [1.04, 2.10], [.96, 1.36], [.30, 1.02], [-.50, 1.10], [-.98, 1.56], [-.92, 2.20], [-.30, 2.42], [.10, 2.72], [-.40, 3.06], [-.80, 3.14]];
export class Robot {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    const shape = [[0, .008], [.148, .008], [.166, .018], [.169, .030], [.169, .066], [.164, .076], [.152, .0825], [0, .0850]].map(p => new THREE.Vector2(...p)), eye = [[.0445, .084], [.0450, .100], [.0415, .1040], [0, .1046]].map(p => new THREE.Vector2(...p));
    this.u = { ...stage.shared, uAt: { value: V3() }, uTurn: { value: 0 }, uLed: { value: 1 } };
    const m = this.skin = world(ROBOT, this.u, { transparent: true }); // 要画在地面补丁的后面
    this.body = new THREE.Group();
    this.body.add(new THREE.Mesh(new THREE.LatheGeometry(shape, 72), m), new THREE.Mesh(new THREE.LatheGeometry(eye, 40), m));
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(.62, .62).rotateX(-Math.PI / 2), world(/* glsl */ `
uniform float uDim;
void main() { // 底下的影子，外面一圈淡淡的紫光
  float r = length(vUv - .5) * .62;
  o = vec4(vec3(.10, .055, .24) * smoothstep(.31, .17, r) * .10 * uDim, smoothstep(.25, .15, r) * .82);
}`, { uDim: stage.shared.uDim }, { ...MIX, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
    this.shade.position.y = .0035;
    this.shade.renderOrder = 2;
    this.body.children.forEach((b, i) => { b.renderOrder = 3 + i; });
    this.floor = stage.patch("back", capsule([-.792, 3.548], [-.849, 3.703], .190), { shift: V3(.865, 0, 0), least: V3(-.072, -9, -9), depth: false, soft: .05 }); // 机器人出门以后，用右边隔一块砖的地面盖住底图里那台，砖缝正好接上；再往左是拖鞋，不借
    this.group.add(this.floor, this.shade, this.body);
    this.curve = new THREE.CatmullRomCurve3(PATH.map(([x, z]) => V3(x, 0, z)), true, "centripetal");
    this.length = this.curve.getLength();
    this.s = 0; this.v = 0; this.on = false;
    this.group.visible = false;
  }
  toggle() { this.on = !this.on; return this.on; }
  get away() { return this.s > 0; }
  update(t, dt) {
    const L = this.length, home = Math.min(this.s, L - this.s);
    // 出门就一直转圈；叫回去时走近的那头
    const want = this.hold ? 0 : this.on ? this.pace ?? .34 : this.s <= 0 ? 0 : this.s > L / 2 ? .46 : -.46;
    this.v += (want * clamp(home * 5 + .12, .2, 1) - this.v) * (1 - Math.exp(-dt * 3.5));
    if (this.on || this.s > 0) this.s += this.v * dt;
    if (this.s >= L) this.s = this.on ? this.s - L : 0;
    if (this.s < 0) this.s = 0;
    if (!this.on && home < .012) { this.s = 0; this.v = 0; }
    this.group.visible = this.s > 0;
    if (!this.group.visible) return this.at;
    const p = this.curve.getPointAt(clamp(this.s / L, 0, 1)), d = this.curve.getTangentAt(clamp(this.s / L, 0, 1));
    this.at = p;
    this.body.position.copy(p); this.shade.position.set(p.x, .0035, p.z);
    this.u.uAt.value.copy(p);
    this.u.uTurn.value = Math.atan2(d.x, d.z) * smoothstep(home, .02, .3);
    this.u.uLed.value = .75 + .25 * Math.sin(t * 5);
    this.floor.material.uniforms.uAlpha.value = smoothstep(home, 0, .03);
    this.skin.depthTest = home > .5; // 刚出门时，底图里那台的模型还挡在那儿，不跟它比前后
    return p;
  }
}

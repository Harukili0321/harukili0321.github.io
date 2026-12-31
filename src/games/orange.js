// 叠橘子：她枕着胳膊睡着了，往她头上叠橘子，看能叠多高。
// 不用物理引擎：每个橘子只记比下面那个偏了多少，算出整摞的重心，重心偏多少整摞就歪多少，歪过头全倒。
// 长度以她那张立绘的高为 1，原点在她头顶，往上、往右是正的；画的时候交给 neko.put，和她落在同一块竖直面上，宽屏竖屏、镜头怎么转都贴得住
import "./orange.css";
import * as THREE from "three";
import { canvas, COMMON, OVER, texOf } from "../gl.js";
import { FACES } from "../neko-face.js";
import { SPOTS } from "../neko-spots.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils, { sin, cos, abs, min, max, PI, exp, hypot, random, floor } = Math;
const CROWN = [.315, .112], HEAD = [-.022, -.163, .235, .175];      // 头顶在立绘上的哪儿；头当成一个椭圆，倒下来的橘子会从上面滚开
const SIZE = .062, SHRINK = .9, FLAT = .80;                       // 第一批橘子的半径，每五个小一号，橘子是扁的
const GAP = .20, SWING = .27;                                     // 手里这个离最上面多高，左右摆多宽
const HOLD = .62, NEAT = .11;                                     // 偏出多少（半径之和的几成）就滑下去；多准算正好
const LEAN = .80, FALL = .34;                                     // 重心偏一个橘子宽，整摞歪几弧度；歪过多少就倒
const G = 5.2, MAX = 110, BEST = "orange-best";
const LINES = 7;                                                  // 她身上算几盏灯，和 neko.js 一样
FACES.stare = { ...FACES.calm, lip: "flat", up: 1.5, sad: -5, ear: .3, wag: .3, beat: .5 };      // 醒了，盯着你

const radius = n => SIZE * SHRINK ** min(8, floor(n / 5)), pace = n => min(3.3, 1.75 * 1.10 ** floor(n / 5));
const memo = v => { try { return v === undefined ? +localStorage.getItem(BEST) || 0 : localStorage.setItem(BEST, v); } catch { return 0; } };

// ---- 现画的一张小图：三种橘子、影子、吊着橘子的线
const CELL = 256, COLS = 5, BODY = 100, SHADOW = 3, STRING = 4;
function paint() {
  const c = canvas(CELL * COLS, CELL), x = c.getContext("2d"), oval = (X, Y, a, b, r = 0) => { x.beginPath(); x.ellipse(X, Y, a, b, r, 0, PI * 2); };
  x.lineJoin = x.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const tall = BODY * .86;
    x.save(); x.translate(CELL * (k + .5), CELL / 2 + 6); x.rotate((k - 1) * .10);
    oval(0, 0, BODY, tall); x.fillStyle = "#ff9c24"; x.fill();
    x.save(); x.clip();
    x.fillStyle = "#f2790f"; x.beginPath(); x.rect(-130, -130, 260, 260); x.ellipse(-16, -20, BODY * .98, tall * .96, 0, 0, PI * 2, true); x.fill();        // 右下的暗面
    x.fillStyle = "#dc5c08"; x.beginPath(); x.rect(-130, -130, 260, 260); x.ellipse(-26, -38, BODY * 1.12, tall * 1.16, 0, 0, PI * 2, true); x.fill();
    x.fillStyle = "#ffc055"; oval(-38, -28, 34, 21, -.5); x.fill();
    x.fillStyle = "#fff1c4"; oval(-47, -35, 13, 7.5, -.5); x.fill();
    x.fillStyle = "rgb(214 92 8 / .55)";
    for (let i = 0; i < 26; i++) { const a = i * 2.4 + k, r = 30 + 62 * ((i * .618) % 1); oval(cos(a) * r, sin(a) * r * .84, 2.6, 2); x.fill(); }   // 皮上的小坑
    x.restore();
    oval(0, 0, BODY, tall); x.lineWidth = 6.5; x.strokeStyle = "#7d2f16"; x.stroke();
    x.fillStyle = "#e07412"; oval(4, -tall * .80, 25, 8); x.fill();
    if (k === 1) { // 带一片叶子
      x.beginPath(); x.moveTo(6, -tall * .84); x.bezierCurveTo(22, -126, 66, -132, 92, -106); x.bezierCurveTo(70, -84, 34, -76, 6, -tall * .84);
      x.fillStyle = "#74b551"; x.fill(); x.lineWidth = 5.5; x.strokeStyle = "#274d2b"; x.stroke();
      x.lineWidth = 3; x.beginPath(); x.moveTo(12, -tall * .86); x.quadraticCurveTo(46, -106, 80, -106); x.stroke();
    }
    x.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * PI / 5 - PI / 2, r = i % 2 ? 7 : 19; x.lineTo(4 + cos(a) * r, -tall * .81 + sin(a) * r * .5); }
    x.closePath(); x.fillStyle = "#5f9a43"; x.fill(); x.lineWidth = 4; x.strokeStyle = "#274d2b"; x.stroke();
    x.restore();
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 120);
  g.addColorStop(0, "rgb(20 8 46 / .62)"); g.addColorStop(.5, "rgb(20 8 46 / .34)"); g.addColorStop(1, "rgb(20 8 46 / 0)");
  x.save(); x.translate(CELL * (SHADOW + .5), CELL / 2); x.fillStyle = g; x.fillRect(-126, -126, 252, 252); x.restore();
  const s = x.createLinearGradient(0, 0, 0, CELL);
  s.addColorStop(0, "rgb(255 238 214 / 0)"); s.addColorStop(.6, "rgb(255 238 214 / .9)"); s.addColorStop(1, "rgb(255 238 214 / 1)");
  x.fillStyle = s; x.fillRect(CELL * (STRING + .5) - 44, 0, 88, CELL);
  return c;
}

const VERT = /* glsl */ `
precision highp float;
uniform mat4 viewMatrix, projectionMatrix;
in vec3 position; in vec2 uv; in vec4 look;
out vec3 vW; out vec2 vUv; out vec4 vL;
void main() { vW = position; vUv = uv; vL = look; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
// 和她用同一套灯：给整张画染色。橘子是圆的，朝着灯的那一面再亮一点
const FRAG = COMMON + /* glsl */ `
uniform sampler2D tMap; uniform vec3 uX, uY, uZ, uAmb, uLc[${LINES}]; uniform vec4 uLp[${LINES}]; uniform float uKey, uSat;
in vec3 vW; in vec2 vUv; in vec4 vL; out vec4 o;     // vL：这一点在橘子上的哪儿（中心是 0，边上是 1），多浓，多亮
void main() {
  vec4 m = crisp(tMap, vUv);
  float a = m.a * vL.z;
  if (a < .004) discard;
  vec3 c = toLinear(m.rgb / max(m.a, .004)), L = uAmb, n = normalize(uX * vL.x + uY * vL.y + uZ * sqrt(max(.12, 1. - dot(vL.xy, vL.xy))));
  for (int i = 0; i < ${LINES}; i++) {
    vec3 d = uLp[i].xyz - vW; float r = length(d);
    vec3 l = uLc[i] / (1. + sq(r / uLp[i].w));
    L += mix(vec3(dot(l, vec3(.30, .50, .20))), l, uSat * .8) * (.42 + .58 * dot(n, d / r));
  }
  float top = max(L.r, max(L.g, L.b));
  if (top < .5) { L = max(L, vec3(.02)) * .5 / max(top, .02); top = .5; }      // 叠到天花板底下也得看得清
  if (top > .82) L *= (1. - .18 * exp(-(top - .82) / .18)) / top;
  o = vec4(unfilm(c * L * uKey * 1.12 * vL.w) * a, a);
}`;

// 摞高了她就出了画面：左下角开一扇小窗接着看她的耳朵。她的画是现成的（neko.rt），裁出头来就行
const PEEK_V = /* glsl */ `
precision highp float;
uniform vec4 uBox; in vec3 position; out vec2 vP;
void main() { vP = position.xy; gl_Position = vec4(uBox.xy + position.xy * uBox.zw, 0., 1.); }`;
const PEEK_F = COMMON + /* glsl */ `
uniform sampler2D tNeko, tMap; uniform vec4 uView, uCrop, uOne; uniform vec2 uPx; uniform float uTone;
in vec2 vP; out vec4 o;       // uPx：小窗的半宽半高（像素）；uCrop：对着立绘上的哪一块；uOne：她头上那个橘子
void main() {
  vec2 p = vP * uPx, at = uCrop.xy + vec2(vP.x, -vP.y) * uCrop.zw;
  float d = min(uPx.x - uPx.y * .13 - abs(p.x - p.y * .13), uPx.y - abs(p.y)), a = smoothstep(0., 1.4, d);
  if (a < .004) discard;
  vec4 m = texture(tNeko, (at - uView.xy) / uView.zw);
  vec3 c = mix(vec3(.13, .10, .30), vec3(.33, .25, .58), vP.y * .5 + .5) * (1. - m.a) + m.rgb;
  vec2 q = (at - uOne.xy) / uOne.z;
  if (uOne.z > 0. && max(abs(q.x), abs(q.y)) < .99) { vec4 n = texture(tMap, vec2((uOne.w + .5 + q.x * .5) / ${COLS}., .5 - q.y * .5)); c = c * (1. - n.a) + n.rgb; }
  c = mix(c * uTone, vec3(.73, .66, 1.), 1. - smoothstep(2.2, 3.4, d));
  o = vec4(unfilm(toLinear(c)) * a, a);
}`;

const v3 = new THREE.Vector3(), w3 = new THREE.Vector3();

export default class Orange {
  constructor({ stage, sound }) {
    Object.assign(this, { stage, sound, neko: stage.neko, calm: stage.calm });
    this.t = this.slide = this.side = this.peek = 0;  // slide：镜头抬到头以后，整摞往下挪多少；side：镜头往旁边跟多少；peek：小窗开了多少
    this.ear = 0; this.wob = 0; this.tone = 1;       // 耳朵竖起多少；整摞抖多大；多亮（减少动态效果时用明暗代替抖）
    this.loose = [];                                 // 滑下去的、倒下来的
  }

  // ---- 开始和结束
  async start() {
    const { stage, neko } = this;
    await Promise.race([neko.art("lean"), new Promise(r => setTimeout(r, 8000))]);
    if (this.gone) return;
    if (!neko.ready.lean) throw new Error("她还没下好");
    this.before = { focus: stage.wantFocus, flash: stage.city.nextFlash, rule: stage.rule };
    stage.hover(null);
    stage.unzoom(); stage.look.stop();
    Object.assign(stage.look, { aim: null, held: false, vy: 0, vp: 0, lean: () => [0, 0] });      // 镜头归这里管，不跟着鼠标偏
    stage.wantFocus = 0;
    stage.city.nextFlash = Infinity;                 // 什么时候打雷也归这里管
    neko.mute = true;
    neko.mind.update = neko.mind.tell = () => {};    // 睡着还是醒了由这里定：鼠标动一下、打一声雷，平时都会把她吵醒
    neko.hands.away(); neko.hands.update = () => ({});      // 手凑过来躲一躲、没事自己抖一只、扑鼠标，这些也先停下：耳朵一动就会被当成预兆
    for (const e of neko.hands.ears) e.x = e.v = 0;
    neko.seen = () => true;                          // 镜头抬上去看不见她了，也接着画：小窗里要用
    this.build();
    this.again();
    stage.rule = (t, dt) => this.update(min(dt, .05));
  }

  build() {
    const g = this.geo = new THREE.BufferGeometry(), arr = (k, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX * 4 * n), n).setUsage(THREE.DynamicDrawUsage));
    arr("position", 3); arr("uv", 2); arr("look", 4);
    g.setIndex([...Array(MAX)].flatMap((_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 4 + k)));
    const art = paint(), { uX, uY, uZ, uAmb, uLc, uLp, uKey, uSat } = this.neko.u;
    this.tex = Object.assign(texOf(art, true), { premultiplyAlpha: true });
    this.mesh = Object.assign(new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, ...OVER, depthTest: false, side: THREE.DoubleSide, vertexShader: VERT, fragmentShader: FRAG, uniforms: { tMap: { value: this.tex }, uX, uY, uZ, uAmb, uLc, uLp, uKey, uSat } })), { frustumCulled: false, renderOrder: 36 });      // 画在她搭在外面的手臂后面一点点
    const V4 = () => ({ value: new THREE.Vector4() });
    this.pu = { tNeko: { value: null }, tMap: { value: this.tex }, uView: V4(), uCrop: { value: new THREE.Vector4(.30, .222, .278, .222) }, uOne: V4(), uBox: V4(), uPx: { value: new THREE.Vector2(1, 1) }, uTone: { value: 1 } };
    this.pane = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, ...OVER, depthTest: false, vertexShader: PEEK_V, fragmentShader: PEEK_F, uniforms: this.pu })), { frustumCulled: false, renderOrder: 60, visible: false });
    this.stage.scene.add(this.mesh, this.pane);
    const ui = this.ui = Object.assign(document.createElement("div"), { id: "orange" }), icon = canvas(96, 96);
    icon.getContext("2d").drawImage(art, CELL + 14, 0, 228, 228, 0, 0, 96, 96);
    ui.innerHTML = `<p class="n" role="status"><img alt=""><b>0</b></p><div class="end" inert><p class="best"></p><button class="go" type="button">再来</button></div>`;
    ui.querySelector("img").src = icon.toDataURL();
    ui.querySelector("button").addEventListener("click", () => { this.sound.click(); this.again(); });
    document.body.append(ui);
  }

  /** 从头来一局 */
  again() {
    const { neko } = this;
    this.pile = []; this.theta = this.omega = 0; this.stir = this.row = 0;
    this.loose = this.loose.filter(o => o.y > -.9).map(o => ({ ...o, fade: o.fade ?? .4 }));
    this.over = false; this.drop = null; this.ended = 0;
    this.shake = null; this.next = 6.5; this.ear = this.wob = 0; this.tone = 1;
    this.lift();
    neko.mind.nap = 2; neko.sink = 1; neko.pops.clear(); neko.act(null); neko.waving = 0;
    this.mood("sleep");
    this.ui.classList.remove("over");
    this.ui.querySelector(".end").inert = true;
    this.count();
  }

  stop() {
    if (this.gone) return;
    this.gone = true;
    const { stage, neko, before: b } = this;
    this.ui?.remove();
    if (!b) return;                                  // 还没开始就走了
    stage.scene.remove(this.mesh, this.pane);
    for (const o of [this.geo, this.tex, this.mesh.material, this.pane.geometry, this.pane.material]) o.dispose();
    delete neko.seen; delete neko.mind.update; delete neko.mind.tell; delete neko.hands.update;
    stage.rule = b.rule ?? null; stage.wantFocus = b.focus;
    stage.city.nextFlash = max(b.flash, stage.time + 8);
    delete stage.look.lean;
    stage.look.face(0); stage.unzoom();
    Object.assign(neko, { stay: null, mute: false, move: null, sink: 0, ears: 0 });
    neko.mind.nap = 0; neko.mind.still = 0; neko.mind.next = 6;
    this.mood(neko.baseFace());
  }

  // ---- 操作：按下就放手，不等抬起来
  still = true;
  press() { this.release(); return true; }
  key(e) {
    if (/^[-_=+m]$/i.test(e.key) || !/^( |Enter|Arrow\w+|[wasd])$/i.test(e.key)) return false;      // 音量、Tab、Esc 照旧
    if (/^( |Enter)$/.test(e.key) && document.activeElement?.closest("button, a")) return false;
    if (/^( |Enter|ArrowDown|s)$/i.test(e.key) && !e.repeat) { if (this.over) { if (this.ended > .6) this.again(); } else this.release(); }
    return true;
  }
  release() {
    const h = this.hang;
    if (this.over || !h || h.age < .16) return;
    this.hang = null;
    this.drop = { ...h, vx: 0, vy: 0 };
    this.sound.tick();
  }

  // ---- 一摞橘子
  /** 手里再拿一个 */
  lift() { const n = this.pile.length, r = radius(n); this.hang = { r, kind: this.kind(n), age: 0, x: 0, y: 0, rot: 0, turn: (n % 2 ? PI : 0) + .25 }; }
  kind(n) { return [1, 0, 2, 0, 1, 2, 0][n % 7]; }

  /** 每个橘子现在在哪儿：从头顶往上一个接一个，越往上歪得越多 */
  settle() {
    const { pile, theta } = this, n = pile.length;
    let x = 0, y = -.004, under = 0, a = this.tilt;
    pile.forEach((o, i) => {
      const s = under + o.r, up = (i ? s : o.r) * FLAT * Math.sqrt(1 - .7 * min(1, abs(o.off) / s) ** 2) * (1 - .10 * o.squash);
      a = this.tilt + theta * (.4 + .6 * (i + 1) / n) + this.wob * sin(this.t * 41 - i * .7) * (.5 + .5 * i / n);
      x += o.off * cos(a) + up * sin(a); y += up * cos(a) - o.off * sin(a);
      Object.assign(o, { x, y, rot: a + o.spin });
      under = o.r;
    });
    return { x, y, r: under, a };
  }
  /** 重心偏出头顶多远。橘子越大越沉 */
  get heavy() { let x = 0, sum = 0, all = 0; for (const o of this.pile) { x += o.off; const m = o.r ** 3; sum += m * x; all += m; } return all ? sum / all : 0; }

  /** 落到顶上了：稳住、滑下去，还是压歪了整摞 */
  land(o, top) {
    const n = this.pile.length, s = n ? top.r + o.r : SIZE * 2.1, dx = o.x - top.x, shaking = this.shake?.on, room = HOLD * (shaking ? .20 : 1), side = Math.sign(dx) || 1;
    this.drop = null;
    if (abs(dx) > s * room) { // 滑下去，掉在她头上
      this.loose.push({ ...o, vx: side * (.30 + random() * .15), vy: .42, spin: side * 5, hits: 0 });
      if (abs(dx) < s) this.omega += side * .20 * min(1, n / 6);
      this.sound.sweep(1400, 420, .16, .10); this.row = 0;
      this.disturb(shaking);
    } else {
      const neat = abs(dx) < s * NEAT, up = s * FLAT, off = n ? ((neat ? 0 : dx) - up * sin(top.a)) / max(.6, cos(top.a)) : neat ? 0 : dx;
      this.pile.push({ r: o.r, kind: o.kind, off: clamp(off, -s * .8, s * .8), spin: (random() - .5) * .24, squash: 1 });
      this.settle();
      this.omega += neat ? -this.omega * .5 : dx / s * .75;
      this.sound.pad();
      if (neat) { this.sound.on && this.sound.note(523.25 * 2 ** (min(12, this.row) / 12), 0, .3, .045); this.twinkle(o); }
      if (++this.row % 4 === 0 && this.stir) { this.stir--; this.rest(); }                 // 连着放稳四个，她又睡沉了一点
      this.count();
    }
    if (!this.over) this.lift();
  }

  /** 吵到她了：头一回睁一只眼看看，第二回就一直眯着一只，第三回就醒了。耳朵正抖着的时候掉的算两回 */
  disturb(shaking) {
    this.stir += shaking ? 2 : 1;
    this.flick = .5;
    if (this.stir > 2) { this.topple(Math.sign(this.theta) || 1); return; }
    this.rest();
    if (this.stir === 1) this.neko.face.show("oneeye", 1.3, true);
  }
  rest() { this.mood(this.stir > 1 ? "oneeye" : "sleep"); }
  mood(face) { const { face: f } = this.neko; f.rest = face; f.show(face, 0, true); }

  /** 全倒了。最底下那个还留在她头上 */
  topple(side) {
    this.over = true; this.hang = null; this.shake = null; this.wob = 0; this.tone = 1; this.ended = 0;
    if (this.drop) { this.loose.push({ ...this.drop, vx: side * .2, spin: 0, hits: 0 }); this.drop = null; }
    const { pile } = this, n = pile.length;
    pile.forEach((o, i) => { if (i || n < 2) this.loose.push({ r: o.r, kind: o.kind, x: o.x, y: o.y, rot: o.rot, vx: side * (.12 + .95 * i / n) + (random() - .5) * .3, vy: .1 + random() * .35, spin: side * (1 + random() * 5), hits: 0, wait: this.calm ? 0 : (1 - i / n) * .10, fade: this.calm ? .5 : undefined }); });
    if (n > 1) { pile.length = 1; pile[0].off *= .4; } else pile.length = 0;
    this.theta = this.omega = 0;
    this.score = n;
    this.sound.rattle();
  }

  /** 醒了，看着你 */
  wake() {
    const { neko } = this, best = memo(), fresh = this.score > best;
    if (fresh) memo(this.score);
    neko.mind.nap = 0; neko.sink = 0;
    neko.face.rest = "stare"; neko.face.show("wow", .55, true);
    this.flick = .7; this.sound.meow();
    this.ui.querySelector(".best").textContent = fresh ? "新纪录" : `最高 ${best}`;
    this.ui.classList.toggle("new", fresh);
  }

  count() {
    const n = this.pile.length, b = this.ui.querySelector("b");
    b.textContent = n;
    if (n && !this.calm) b.animate([{ transform: "scale(1.28)" }, { transform: "none" }], { duration: 220, easing: "ease-out" });
  }
  twinkle(o) { if (this.calm) return; const { h } = this.neko.spot; for (const s of [-1, 1]) this.neko.sparks.burst("star", this.at(v3, o.x + s * o.r * 1.15, o.y - o.r * .3, .06), { v: [s * .06, .10, 0], wide: .03, from: 0, size: h * .055, life: .55, colors: ["#ffe07a"], spin: 3, drag: 1.6 }); }

  // ---- 她的耳朵。抖之前先竖起来动一下；打雷的时候闪电就是预兆
  twitch(dt) {
    const n = this.pile.length;
    if (this.flick > 0) this.flick -= dt;
    if (!this.shake) {
      if (n > 2 && (this.next -= dt) < 0) {
        const bolt = !this.calm && !!this.stage.city.wantRain && n > 5 && random() < .4;
        this.shake = { t: 0, bolt, wait: bolt ? .55 : max(.62, .95 - n * .014), last: .75 };
        if (bolt) { this.stage.city.strike(); this.sound.thunder(); }
      }
    } else {
      const s = this.shake, was = s.on;
      s.t += dt; s.on = s.t > s.wait && s.t < s.wait + s.last;
      if (s.on && !was) { this.omega += (Math.sign(this.theta) || 1) * .24; this.sound.rustle(); }
      if (s.t > s.wait + s.last) { this.shake = null; this.next = lerp(5, 2.8, min(1, n / 25)) + random() * 2.6; }
    }
    const s = this.shake, T = s?.t ?? 0, omen = s && !s.on ? smoothstep(T, 0, .10) : 0, on = s?.on ? 1 - .5 * (T - s.wait) / s.last : 0, go = (k, to, v) => { this[k] += (to - this[k]) * (1 - exp(-dt * v)); };
    // 预兆：两只耳朵往外一撇，连着轻轻弹两下，最底下那个跟着颠；抖：来回快甩
    const ear = this.calm ? 0 : omen * (.26 + .20 * abs(sin(T * 13))) + on * .36 * sin(this.t * 44) + (this.flick > 0 ? .2 * sin(this.t * 40) * this.flick * 2 : 0);
    this.ear = ear; go("wob", this.calm ? 0 : on * .050 + omen * .006, 26);
    go("tone", this.calm ? (s?.on ? .20 : omen ? .48 : 1) : 1, 18);
  }

  // ---- 每帧
  update(dt) {
    const { neko, stage } = this, doll = neko.a?.doll;
    this.t += dt;
    neko.stay = innerWidth < innerHeight * 1.5 ? "top" : "pc";
    Object.assign(neko, { ears: 0, zz: 9, idle: 99, glance: 3, px: stage.look.mx, py: stage.look.my, move: { secs: 1e9, t: 0, side: 1, f: () => ({ ear: this.ear * .062 }) } });      // 耳朵、眼睛听这里的：平时随便抖的那几下会被当成预兆
    // 她还没趴好（刚从别处过来，或者手机横竖换了）：镜头先转过去，等她趴稳了再开始
    const here = neko.name === neko.stay && neko.a?.name === "lean" && !!doll?.J && neko.k > .9;
    this.mesh.visible = here;
    if (!here) { this.pane.visible = false; this.frame(dt, false); return; }
    const [c, s, X, Y] = doll.J.head;
    this.base = [c * CROWN[0] - s * CROWN[1] + X, s * CROWN[0] + c * CROWN[1] + Y];      // 头顶跟着呼吸、歪头走
    this.tilt = this.calm ? 0 : Math.atan2(s, c) * .5;

    if (!this.over) {
      this.twitch(dt);
      const n = this.pile.length, to = LEAN * min(1, .3 + n * .08) * this.heavy / SIZE / 2, w = lerp(9, 4.4, min(1, n / 24));
      if (this.calm) this.theta += (to - this.theta) * (1 - exp(-dt * 5));
      else for (let i = 0; i < 4; i++) { this.omega += (w * w * (to - this.theta) - 2 * .15 * w * this.omega) * dt / 4; this.theta += this.omega * dt / 4; }
    } else { this.ended += dt; this.twitch(0); }
    for (const o of this.pile) o.squash *= exp(-dt * 11);
    const top = this.settle();
    if (!this.over && abs(this.theta) > lerp(FALL, FALL * .7, min(1, this.pile.length / 30))) this.topple(Math.sign(this.theta));
    this.top = this.over ? 0 : top.y + top.r * FLAT * (this.pile.length ? 1 : 0);

    const h = this.hang, d = this.drop;
    if (h) { // 吊着左右摆；最上面那个歪到哪边，摆的中心跟过去一半
      h.age += dt; h.turn += dt * pace(this.pile.length);
      const wide = SWING + abs(top.x) * .5, x = top.x * .5 + wide * cos(h.turn), a = (x - top.x * .5) * .75;
      const y = this.top + GAP + h.r + .06 * a * a;
      this.level = this.level === undefined || h.age < dt * 1.5 ? y : this.level + (y - this.level) * (1 - exp(-dt * 9));
      Object.assign(h, { x, y: this.level + .16 * (1 - smoothstep(h.age, 0, .22)), rot: -a * .5 });
    }
    if (d) {
      d.vy -= G * 1.7 * dt; d.y += d.vy * dt;
      const s = this.pile.length ? top.r + d.r : 0, dx = d.x - top.x, hit = this.pile.length ? top.y + s * FLAT * Math.sqrt(max(0, 1 - .7 * min(1, abs(dx) / s) ** 2)) : d.r * FLAT;
      if (d.y <= hit) { d.y = hit; this.land(d, top); }
    }
    this.tumble(dt);
    if (this.over && !this.woke && this.ended > .75) { this.woke = true; this.wake(); }
    if (!this.over) this.woke = false;
    if (this.over && this.ended > 1.5 && !this.ui.classList.contains("over")) { this.ui.classList.add("over"); const e = this.ui.querySelector(".end"); e.inert = false; e.querySelector("button").focus({ preventScroll: true, focusVisible: false }); }
    if (this.over) this.ui.querySelector("b").textContent = this.score;
    this.lean = top.x;
    this.frame(dt);
    this.window(dt);
    this.draw();
  }

  /** 掉下来的：从她头上滚开，在桌上弹一下，滚出去 */
  tumble(dt) {
    const floor = -(this.neko.spot.foot - CROWN[1]);
    for (const o of this.loose) {
      if ((o.wait = (o.wait ?? 0) - dt) > 0) continue;
      o.vy -= G * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.rot += o.spin * dt;
      const [hx, hy, a, b] = HEAD, ex = (o.x - hx) / (a + o.r * .8), ey = (o.y - hy) / (b + o.r * .8), q = hypot(ex, ey);
      if (q < 1 && o.y > hy) {
        const nx = ex / a, ny = ey / b, l = hypot(nx, ny) || 1, vn = (o.vx * nx + o.vy * ny) / l;
        o.x = hx + ex / q * (a + o.r * .8); o.y = hy + ey / q * (b + o.r * .8);
        if (vn < 0) { o.vx -= 1.38 * vn * nx / l; o.vy -= 1.38 * vn * ny / l; if (o.hits++ < 1) this.sound.pad(); }
        o.vx += (Math.sign(o.x - hx) || 1) * .5 * dt;
      }
      if (o.y < floor + o.r * FLAT && abs(o.x) < .44 && o.vy < 0) { o.y = floor + o.r * FLAT; o.vy *= -.34; o.vx = o.vx * .8 + (Math.sign(o.x) || 1) * .12; o.spin = o.vx * 9; }
      if (o.fade !== undefined) o.fade -= dt;
    }
    this.loose = this.loose.filter(o => o.y > -2.2 && !(o.fade <= 0));
  }

  // ---- 镜头：她的脸、整摞、手里这个都放得下就都放；放不下时先保证最上面几个够大
  frame(dt, here = true) {
    this.cam ??= this.stage.zoom;
    const { stage, neko } = this, spot = SPOTS[neko.stay], e = stage.base, tall = innerHeight, [X, Y, Z] = ["x", "y", "z"].map((k, i) => spot.at[i] - stage.eye[k]);
    const one = (here ? hypot(neko.o.ux, neko.o.uy) : 1 / hypot(X, Z)) * spot.h / e.h * tall;      // 没放大的时候，立绘的高合多少像素
    const slim = neko.stay === "top", over = this.over || !here, pad = slim ? 84 : min(40, tall * .06), room = tall - pad - 18, small = min(32, tall * .06);
    const hi = over ? .42 : max(.42, this.top + GAP + .16), lo = -.50, most = min(3.2, innerWidth * .96 / (2 * (SWING + .09) * one)), least = min(most, small / (radius(this.pile.length) * 2 * one));
    const z = clamp(room / ((hi - lo) * one), least, most), view = room / (z * one), mid = max(hi - view / 2, (hi + lo) / 2) + (pad - 18) / 2 / (z * one), k = this.calm ? 1 : 1 - exp(-dt * 3.4), L = stage.look;
    this.side += ((over ? 0 : (this.lean ?? 0) * .7) - this.side) * k;
    if (here) this.at(v3, this.side, mid).sub(stage.eye); else v3.set(X, Y + spot.h * .5, Z);
    let pitch = Math.atan2(v3.y, hypot(v3.x, v3.z)) - Math.atan(e.cy); const yaw = Math.atan2(v3.x, -v3.z);
    // 抬头最多抬到能看见一截窗户，再往上全是天花板。再高就换成整摞往下挪，这时候她早就出了画面
    const extra = (pitch - (slim ? .62 : .58)) / (one * this.cam * stage.angle);
    this.slide = over && this.slide < .02 ? 0 : max(0, this.slide + extra * (over ? 1 - exp(-dt * 9) : k));
    pitch = min(pitch, slim ? .62 : .58);
    L.aim = null; L.vy = L.vp = 0;
    L.yaw += Math.atan2(sin(yaw - L.yaw), cos(yaw - L.yaw)) * k; L.pitch += (pitch - L.pitch) * k;
    this.cam *= (z / this.cam) ** k;
    stage.zoom = stage.wantZoom = this.cam; stage.pin = [0, 0]; stage.panX = stage.panY = 0;
  }

  /** 左下角的小窗 */
  window(dt) {
    const { neko, pu, pane, pile } = this, up = !this.over && this.at(v3, 0, -.06).project(this.stage.camera).y < -1, on = up ? 1 : 0;
    this.peek = this.calm ? on : this.peek + (on - this.peek) * (1 - exp(-dt * 10));
    if (!(pane.visible = this.peek > .01 && !!neko.rt)) return;
    const h = clamp(min(innerHeight * .13, innerWidth * .155), 50, 84), w = h * 1.25, m = max(14, innerWidth * .018), first = pile[0];
    pu.tNeko.value = neko.rt.texture; pu.uView.value.set(...neko.a.doll.view); pu.uPx.value.set(w, h);
    pu.uBox.value.set((m + w) / innerWidth * 2 - 1, (m + h - (1 - this.peek) * (h * 2 + m * 2)) / innerHeight * 2 - 1, w / innerWidth * 2, h / innerHeight * 2);
    if (first) pu.uOne.value.set(this.base[0] + first.x, this.base[1] - first.y, first.r * CELL / 2 / BODY, first.kind); else pu.uOne.value.set(0, 0, 0, 0);
    pu.uTone.value = this.tone;
  }

  /** 头顶往右 x、往上 y 的一点在屋里哪儿 */
  at(out, x, y, z = 0) { const { neko, base } = this, s = neko.spot; return neko.put(out, (base[0] + x - neko.mid) * s.h, (s.foot - base[1] + y - this.slide) * s.h, z * s.h, s.behind ?? 1); }

  // ---- 画
  draw() {
    this.n = 0;
    const { pile, tilt, tone, geo } = this, h = this.hang, first = pile[0];
    const ball = (o, a = 1) => { const q = o.r * CELL / 2 / BODY, k = o.squash ?? 0; this.quad(o.kind, o.x, o.y, q * (1 + .10 * k), q * (1 - .12 * k), o.rot, a, tone, CELL / 2 / BODY); };
    if (first) this.quad(SHADOW, first.x, -.008, first.r * 1.35, first.r * .42, tilt, 1, 1, 0);
    pile.slice(-60).forEach(o => ball(o));
    for (const o of this.loose) ball(o, o.fade === undefined ? 1 : clamp(o.fade / .3, 0, 1));
    if (this.drop) ball(this.drop);
    if (h) {
      const long = .62, a = smoothstep(h.age, 0, .12), up = h.r * .66;
      this.quad(STRING, h.x + sin(h.rot) * (up + long / 2), h.y + cos(h.rot) * (up + long / 2), .0085, long / 2, h.rot, a * .85, 1, 0);
      ball(h, a);
    }
    for (const k in geo.attributes) geo.attributes[k].needsUpdate = true;
    geo.setDrawRange(0, this.n * 6);
  }
  quad(cell, x, y, w, h, rot, alpha, tone, edge) {
    if (this.n >= MAX) return;
    const { position: P, uv: U, look: L } = this.geo.attributes, c = cos(rot), s = sin(rot);
    for (let i = 0; i < 4; i++) {
      const a = i % 2 ? 1 : -1, b = i >> 1 ? 1 : -1, k = this.n * 4 + i, X = a * w, Y = b * h;
      this.at(w3, x + X * c + Y * s, y + Y * c - X * s);
      P.setXYZ(k, w3.x, w3.y, w3.z);
      U.setXY(k, (cell + .5 + a * .498) / COLS, .5 + b * .498);
      L.setXYZW(k, a * edge * c + b * edge * s, b * edge * c - a * edge * s, alpha, tone);
    }
    this.n++;
  }
}

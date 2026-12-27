// 图库：平时是右墙前的一排全息投影；打开后屋里的灯压暗，画面飞出来围着镜头转
import * as THREE from "three";
import room from "./room.json";
import { ADD, OVER, picture, SWAY, world } from "./gl.js";
import { standee } from "./hologram.js";
import { pictures } from "./pictures.js";

const { lerp, clamp, smoothstep } = THREE.MathUtils, ease = t => t * t * (3 - 2 * t);
const SPOT = room.gallery, WALL = new THREE.Matrix4().fromArray(SPOT.m), BACK = WALL.clone().invert(), EYE = new THREE.Vector3(...room.eye);
export const YAW = Math.atan2(-SPOT.m[8], SPOT.m[10]);              // 正对这面墙的方向
const AHEAD = new THREE.Vector3(Math.sin(YAW), 0, -Math.cos(YAW)), RIGHT = new THREE.Vector3(Math.cos(YAW), 0, Math.sin(YAW)), UP = new THREE.Vector3(0, 1, 0);
const GAP = .06, GLOW = .03, BELT = .035;                           // 墙上的间隔；画面外一圈辉光的宽度；传送带速度（米/秒）
const REACH = SPOT.w / 2, FADE = .32;                               // 传送带和台面上那条发光缝一样宽，刚好占满木格栅；两头这么长的一段（米）慢慢淡入淡出
const NEAR = 1.25, FAR = 1.42;                                      // 打开后当前张和两侧离镜头多远
let N = 0, LOOP = false;                                            // 有几张；够不够首尾相接。要等仅自己可见的也补进来（pictures.js 的 ready）才数得准
const mod = (a, n) => ((a % n) + n) % n;

// 摆设晃到投影和光幕前面时，挡住的地方不画
const COVER = SWAY + /* glsl */ `
uniform vec3 uEye;
float open() { vec3 to, hid; return swayed(vW - uEye, to, hid) > 0. ? 0. : 1.; }`;
const CARD = COVER + /* glsl */ `
uniform sampler2D tMap; uniform vec2 uSize; uniform vec3 uTint;
uniform float uTime, uSeed, uReady, uCut, uLevel, uHot, uShow, uAlpha, uX, uReach, uGlitch;
void main() {
  vec2 p = (vUv - .5) * (uSize + ${(GLOW * 2).toFixed(3)}), q = uSize * .5 - abs(p), f = p / uSize + .5;
  float d = min(q.x, q.y), px = fwidth(p.y) + 1e-6, inside = smoothstep(-px * .5, px * .5, d);
  vec2 uv = vec2(f.x, 1. - f.y);
  if (uGlitch > .01) { // 刚换到这张时横带错位一下，停稳后就是干净的图
    float b = floor(f.y * 26.), k = floor(uTime * 28.);
    uv.x += step(1. - uGlitch * .55, hash2(vec2(b, k + uSeed))) * (hash2(vec2(b, k + 7.)) - .5) * .18 * uGlitch;
  }
  vec4 m = crisp(tMap, uv);
  vec3 c = toLinear(m.rgb / max(m.a, .004)) * .90 * uLevel * mix(vec3(.86, .74, 1.22), vec3(1.), uLevel); // 两侧的压暗，带一点紫，不发灰
  c *= 1. - .026 * (.5 + .5 * sin(p.y * 1800. - uTime * 7.)) * smoothstep(.0014, .0005, px);
  float a = m.a * inside;

  // 出现：从下往上扫出来。传送带两头像光一样慢慢淡掉
  float edge = uReady * 1.16 - .08, rough = (vnoise(f * vec2(42., 9.) + uTime * 2.) - .5) * .06;
  float shown = smoothstep(edge, edge - .03, f.y + rough * step(uReady, .999)) * smoothstep(uReach, uReach - ${FADE.toFixed(2)}, abs(uX + p.x)) * uAlpha * (uShow > 0. ? 1. : open());
  float sweep = exp(-sq((f.y - edge) * 30.)) * smoothstep(1., .9, uReady) * smoothstep(0., .05, uReady) * inside * uAlpha;

  vec3 back = vec3(0.);
  float dim = 0.;
  if (uCut > .5) { // 抠图：背后垫一块很暗的网格
    vec2 g = abs(fract(p / .05) - .5) * .05;
    float grid = smoothstep(.0006 + px, .0006, .025 - max(g.x, g.y)) * .035 + .006 * (1. - f.y);
    float halo = textureLod(tMap, clamp(uv, .02, .98), 4.2).a * (1. - m.a);
    back = (uTint * (grid + halo * .16) + vec3(.004, .003, .009)) * inside;
    dim = .62 * inside;
  }
  float t = .0009 + px * .4, L = .040 + .030 * uShow;
  float line = smoothstep(t + px, t, abs(d)) * (.30 + .5 * uHot) + smoothstep(t * 2.6 + px, t * 2.6, abs(d - t)) * step(q.x, L) * step(q.y, L) * step(-.002, d) * 1.5;
  float aura = exp(-max(-d, 0.) * 130.) * (1. - inside) * (.10 + .30 * uHot + .05 * uShow);
  vec3 add = mix(uTint, vec3(.75, .72, 1.), .35) * (line + aura) * (.35 + .65 * uLevel) * shown + vec3(.85, .75, 1.) * sweep * 1.6;
  o = vec4((unfilm(c) * a + back * (1. - a)) * shown + add, (a + dim * (1. - a)) * shown);
}`;

const CURTAIN = COVER + /* glsl */ `
uniform vec3 uTint; uniform float uTime, uSeed, uLevel, uX, uW, uReach;
void main() {
  float s = vUv.x, y = clamp(vUv.y, 0., 1.);   // 抗锯齿取样会略微超出边界
  float rays = .35 + 1.1 * vnoise(vec2(s * 19. + uSeed * 9., uTime * .45)) * vnoise(vec2(s * 57. - uTime * .3, uSeed * 5.));
  float dust = smoothstep(.84, .99, vnoise(vec2(s * 60., y * 26. - uTime * 1.1) + uSeed * 17.));
  float a = (rays * (.06 + .94 * pow(1. - y, 1.7)) + dust * .5 * (1. - y)) * smoothstep(0., .09, s) * smoothstep(1., .91, s);
  a *= smoothstep(uReach, uReach - .22, abs(uX + (s - .5) * uW));   // 传送带两端跟着画面一起淡出
  o = vec4(uTint * a * uLevel * open(), 0.);
}`;

const linear = hex => new THREE.Color().setStyle(hex);       // three 会把 sRGB 转成线性
const VIOLET = new THREE.Color(.34, .24, 1.0);

class Card {
  constructor(p, i) {
    this.p = p; this.i = i;
    this.ratio = p.w / p.h;
    this.tint = linear(p.color);
    if (p.cut) this.tint.lerp(VIOLET, .75);                  // 白底图的平均色太白，换成角色的紫色调
    this.glowTint = this.tint.clone().lerp(VIOLET, .45);
    this.ready = this.hot = this.glitch = 0;
    this.wall = { p: new THREE.Vector3(), q: new THREE.Quaternion().setFromRotationMatrix(WALL) };
    this.arc = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
    const g = new THREE.PlaneGeometry(1, 1);
    this.u = {
      tMap: { value: null }, uSize: { value: new THREE.Vector2() }, uTint: { value: this.glowTint }, uTime: { value: 0 }, uSeed: { value: i * .37 + .11 }, uReady: { value: 0 }, uCut: { value: p.cut ? 1 : 0 },
      uLevel: { value: 1 }, uHot: { value: 0 }, uShow: { value: 0 }, uAlpha: { value: 1 }, uX: { value: 0 }, uReach: { value: 99 }, uGlitch: { value: 0 },
    };
    this.mesh = new THREE.Mesh(g, world(CARD, this.u, OVER));
    this.mesh.name = "card";
    this.mesh.userData.i = i;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;

    const K = 10, uv = [], idx = [];
    for (let k = 0; k <= K; k++) { uv.push(k / K, 0, k / K, 1); if (k < K) idx.push(k * 2, k * 2 + 2, k * 2 + 3, k * 2, k * 2 + 3, k * 2 + 1); }
    const b = new THREE.BufferGeometry();
    b.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array((K + 1) * 6), 3));
    b.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    b.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array((K + 1) * 6), 3));
    b.setIndex(idx);
    this.b = { uTint: { value: this.glowTint }, uTime: { value: 0 }, uSeed: { value: i * .73 + .2 }, uLevel: { value: 0 }, uX: { value: 0 }, uW: { value: SPOT.h * p.w / p.h }, uReach: { value: 99 } };
    this.beam = new THREE.Mesh(b, world(CURTAIN, this.b, { ...ADD, side: THREE.DoubleSide }));
    this.beam.frustumCulled = false;
    this.beam.visible = false;
  }

  async load() {
    if (this.loading) return;
    this.loading = true;
    try { this.small = await picture(this.p.cut ?? this.p.thumb); this.u.tMap.value ??= this.small; } catch (e) { console.warn(e); }
  }

  /** 当前张换成大图 */
  async sharpen(on) {
    if (!on) this.failed = false; // 没下成的，等它转走再转回来时再试
    if (on && !this.big && !this.failed) {
      this.big = "wait";
      try {
        const t = await picture(this.p.cut ? this.p.full : this.p.url);
        if (this.big !== "wait") { t.dispose(); return; }
        this.big = t;
        this.u.tMap.value = t;
      } catch { this.big = null; this.failed = true; }
    } else if (!on && this.big) {
      if (this.big !== "wait") { this.u.tMap.value = this.small; this.big.dispose(); }
      this.big = null;
    }
  }
}

export class Gallery {
  constructor(calm) {
    N = pictures.length;
    LOOP = N > 3;
    this.calm = calm;
    this.group = new THREE.Group();
    this.cards = pictures.map((p, i) => new Card(p, i));
    for (const c of this.cards) this.group.add(c.beam, c.mesh);
    this.targets = this.cards.map(c => c.mesh);
    this.total = this.cards.reduce((s, c) => s + SPOT.h * c.ratio, 0) + GAP * Math.max(0, N - 1);
    this.belt = this.total > SPOT.w;                         // 一排放不下就像传送带一样慢慢移动
    let x = 0;
    for (const c of this.cards) { c.w0 = SPOT.h * c.ratio; c.x0 = x + c.w0 / 2; x += c.w0 + GAP; }
    this.loop = Math.max(x, SPOT.w + 1.5 * Math.max(0, ...this.cards.map(c => c.w0))); // 图少的时候空出一截，免得还在墙上就绕回去了
    this.shift = this.glide = 0;                             // 传送带走到哪儿了；还要再走多远，才能把最后看的那张送到正中
    this.e = 0;                                              // 0 挂在墙上，1 全部展开
    this.pos = this.aim = 0; this.speed = 0;                 // 转到第几张；aim 是要停的那张，可以超出范围（首尾相接）
    this.on = this.dragging = false;
    this.hush = 0;                                           // 猫娘本人站到旁边时，柜子上的小投影先熄掉
    this.hover = -1;
    this.bar = 0;                                            // 底部操作条占画面高的比例
    this.light = new THREE.Color(0, 0, 0);
    if (room.figure) {
      this.figure = standee("/holo/cat-bread.webp", room.figure.h, 1);
      const m = new THREE.Matrix4().fromArray(room.figure.m);
      this.stand = new THREE.Group();
      this.stand.position.setFromMatrixPosition(m);
      this.stand.quaternion.setFromRotationMatrix(m);
      this.figure.position.y = room.figure.h / 2 + .022;
      this.stand.add(this.figure);
      this.group.add(this.stand);
    }
  }

  /** 哪样摆设正在晃，投影和光幕也得知道 */
  behind(shared) {
    const pick = Object.fromEntries(["uEye", "tOwn", "uBendA", "uBendB", "uBendC", "uBendD", "uBendE"].map(k => [k, shared[k]]));
    for (const c of this.cards) { Object.assign(c.mesh.material.uniforms, pick); Object.assign(c.beam.material.uniforms, pick); }
  }

  get index() { return mod(Math.round(this.pos), N); }
  get picked() { return mod(this.aim, N); }

  open(i) {
    this.on = true;
    this.pos = this.aim = this.first = i;
    this.speed = this.glide = 0;
    this.last = -1;
  }
  /** 收回墙上。最后看的那张要是不在墙上露着，传送带就转到它在正中 */
  close() {
    if (this.dragging) this.aim = Math.round(this.pos);
    this.on = this.dragging = false;
    this.hover = -1;
    if (!this.belt) return;
    const c = this.cards[this.picked], x = this.along(c), far = mod(x + this.loop / 2, this.loop) - this.loop / 2;
    if (Math.abs(x) < REACH - FADE - (c.i === this.first ? 0 : c.w0 / 2)) return;
    if (this.e === 1 || this.calm) this.shift += far; else this.glide = far; // 全部展开时墙上是空的，直接换位置；还没展开完就等收好了再滑过去
  }
  /** 这张在墙上的哪儿，正中是 0 */
  along(c) {
    if (!this.belt) return c.x0 - this.total / 2;
    const from = -REACH - c.w0;
    return mod(c.x0 - SPOT.w / 2 - this.shift - from, this.loop) + from;
  }

  /** 转到第 i 张，走近的那一边 */
  go(i) {
    const now = this.picked;
    if (i === now) return;
    this.aim += LOOP ? mod(i - now + Math.floor(N / 2), N) - Math.floor(N / 2) : i - now;
    this.cards[i].glitch = this.calm ? 0 : 1;
  }
  step(d) {
    if (N < 2) return;
    const to = LOOP ? this.aim + d : clamp(this.aim + d, 0, N - 1);
    if (to === this.aim) return;
    this.aim = to;
    this.cards[this.picked].glitch = this.calm ? 0 : 1;
  }
  drag(d) { this.dragging = true; this.pos -= d; if (!LOOP) this.pos = clamp(this.pos, -.3, N - .7); }
  release(v) {
    this.dragging = false;
    const to = Math.round(this.pos - clamp(v * .22, -.9, .9));
    this.aim = LOOP ? to : clamp(to, 0, N - 1);
    this.speed = -v;
  }

  /** 打开时镜头正对着的是哪一张 */
  nearest(dir) {
    let best = 0, max = -2;
    for (const c of this.cards) { const d = c.mesh.position.clone().sub(EYE).normalize().dot(dir); if (c.mesh.visible && d > max) { max = d; best = c.i; } }
    return best;
  }

  /** 收着的时候，两头已经淡掉的那截点不到 */
  within(p) { return this.e > .02 || !this.belt || Math.abs(p.clone().applyMatrix4(BACK).x) < REACH - FADE / 2; }

  offset(i) { const o = i - this.pos; return LOOP ? mod(o + N / 2, N) - N / 2 : o; }

  /** view: 画面高 h、中心 cy（正切坐标）、宽高比 a、画面有多少像素高 px */
  update(t, dt, live, view) {
    this.e = this.calm ? (this.on ? 1 : 0) : clamp(this.e + (this.on ? dt / 1.0 : -dt / .85), 0, 1);
    if (this.calm && this.on !== this.was) { this.was = this.on; this.fade = 0; }
    this.fade = Math.min(1, (this.fade ?? 1) + dt * 3.2);
    if (!this.dragging) { // 临界阻尼
      const w = 2 / .20, x = w * dt, k = 1 / (1 + x + .48 * x * x + .235 * x * x * x), d = this.pos - this.aim, v = (this.speed + w * d) * dt;
      this.speed = (this.speed - w * v) * k;
      this.pos = this.aim + (d + v) * k;
    }
    if (this.belt && this.hover < 0 && !this.on && !this.calm) this.shift += dt * BELT;
    if (this.glide && this.e < .02) { const d = Math.abs(this.glide) < .002 ? this.glide : this.glide * (1 - Math.exp(-dt * 6)); this.shift += d; this.glide -= d; }

    // 展开后的排法：当前张最大，两侧按宽度依次挨着排成弧
    const top = view.a < 1 ? .115 : .045, low = this.bar + .035, wide = view.a < 1 ? .88 : .60, reach = LOOP ? Math.min(2.8, N / 2) : 2.8;
    const middle = view.cy + view.h * (low - top) / 2, near = [];
    for (const c of this.cards) {
      c.o = this.offset(c.i);
      if (Math.abs(c.o) > reach + .4 && this.e > 0) continue;
      const big = Math.min(view.h * Math.min(.78, 1 - top - low), view.h * view.a * wide / c.ratio, 1.15 * c.p.h / view.px * view.h);
      c.h1 = big * NEAR * lerp(1, .60, ease(Math.min(1, Math.abs(c.o))));
      near.push(c);
    }
    near.sort((a, b) => a.o - b.o);
    const gap = view.a < 1 ? .05 : .085, first = near.findLastIndex(c => c.o <= 0);
    const span = (a, b) => (a.h1 * a.ratio + b.h1 * b.ratio) / 2 + gap;
    if (near.length) {
      const j = Math.max(0, first), frac = near[j + 1] ? clamp(-near[j].o, 0, 1) : 0;
      near[j].x1 = near[j + 1] ? -span(near[j], near[j + 1]) * frac : -near[j].o * .8;
      for (let k = j + 1; k < near.length; k++) near[k].x1 = near[k - 1].x1 + span(near[k - 1], near[k]);
      for (let k = j - 1; k >= 0; k--) near[k].x1 = near[k + 1].x1 - span(near[k], near[k + 1]);
    }

    const mix = new THREE.Color(0, 0, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), basis = new THREE.Matrix4();
    let sum = 0;
    for (const c of this.cards) {
      const far = Math.min(1, Math.abs(c.o)), e = this.calm ? this.e : ease(clamp(this.e * 1.28 - Math.min(.28, Math.abs(c.o) * .09), 0, 1)), inArc = near.includes(c) || this.e === 0;
      const x = this.along(c), onWall = !this.belt || Math.abs(x) - c.w0 / 2 < REACH, soon = !onWall && x > 0 && x - c.w0 / 2 < REACH + 1;
      const alpha = lerp(onWall ? 1 : 0, inArc ? smoothstep(reach - Math.abs(c.o), 0, .5) : 0, e) * this.fade;
      c.hot += ((this.hover === c.i ? 1 : 0) - c.hot) * Math.min(1, dt * 10);
      c.glitch = Math.max(0, c.glitch - dt * 3.2);
      const show = alpha > .003 && live > 0;
      c.mesh.visible = show;
      c.beam.visible = show && e < .98;
      if (soon && live > 0) { c.load(); if (c.u.tMap.value) c.ready = 1; } // 快轮到的先下好，淡进来时已经是完整的
      if (!show) { if (c.failed || (c.big && c.big !== "wait")) c.sharpen(false); continue; }
      c.load();
      c.ready = clamp(c.ready + (c.u.tMap.value ? dt / (this.calm ? .3 : .85) : 0), 0, 1);

      const bob = this.calm ? 0 : 1 - e;
      c.wall.p.set(x, Math.sin(t * .8 + c.i * 1.7) * .006 * bob, c.hot * .05 * (1 - e) + Math.sin(t * .53 + c.i * 2.3) * .006 * bob).applyMatrix4(WALL);
      const rad = lerp(NEAR, FAR, ease(far)), th = (c.x1 ?? 0) / NEAR;
      const dir = a.copy(AHEAD).multiplyScalar(Math.cos(th)).addScaledVector(RIGHT, Math.sin(th));
      c.arc.p.copy(EYE).addScaledVector(dir, rad).addScaledVector(UP, middle * rad);
      b.copy(RIGHT).multiplyScalar(Math.cos(th)).addScaledVector(AHEAD, -Math.sin(th));
      c.arc.q.setFromRotationMatrix(basis.makeBasis(b, UP, dir.clone().negate()));
      const h = lerp(SPOT.h, (c.h1 ?? SPOT.h) * rad / NEAR, e), w = h * c.ratio, m = c.mesh, u = c.u;
      m.position.lerpVectors(c.wall.p, c.arc.p, e).addScaledVector(UP, Math.sin(Math.PI * e) * .05);
      m.quaternion.slerpQuaternions(c.wall.q, c.arc.q, e);
      m.scale.set(w + GLOW * 2, h + GLOW * 2, 1);
      m.renderOrder = 30 - Math.min(9, Math.abs(c.o));
      m.material.depthTest = e < .02;
      u.uSize.value.set(w, h);
      u.uTime.value = c.b.uTime.value = t;
      u.uReady.value = c.ready;
      u.uLevel.value = lerp(1, lerp(1, .34, ease(far)), e);
      u.uHot.value = c.hot;
      u.uShow.value = e;
      u.uAlpha.value = alpha;
      u.uX.value = c.b.uX.value = x * (1 - e);
      u.uReach.value = c.b.uReach.value = this.belt && e < .02 ? REACH : 99;
      u.uGlitch.value = c.glitch;
      c.sharpen(this.on && this.e > .9 && Math.abs(c.o) < .5 || (!!c.big && this.on && Math.abs(c.o) < 1.6));

      // 光幕：从墙边的发光缝一直连到画面下沿；飞出来以后变成脚下的一小片光
      const pos = c.beam.geometry.attributes.position, K = pos.count / 2 - 1;
      for (let k = 0; k <= K; k++) {
        const s = k / K - .5;
        a.set(x + s * c.w0 * .72, SPOT.slit[0], SPOT.slit[1]).applyMatrix4(WALL);
        b.set(s * w * .5, -h * .5 - h * .20, .0).applyQuaternion(m.quaternion).add(m.position);
        a.lerp(b, e);
        pos.setXYZ(k * 2, a.x, a.y, a.z);
        b.set(s * w * .985, -h * .5, 0).applyQuaternion(m.quaternion).add(m.position);
        pos.setXYZ(k * 2 + 1, b.x, b.y, b.z);
      }
      pos.needsUpdate = true;
      c.beam.renderOrder = 12;
      c.beam.material.depthTest = e < .02;
      c.b.uLevel.value = (.62 + .5 * c.hot) * c.ready * alpha * lerp(1, .0, e) * live;

      const near1 = lerp(1, Math.max(0, 1 - Math.abs(c.o)) * 2.4, this.e) * c.ready * alpha;
      mix.r += c.tint.r * near1; mix.g += c.tint.g * near1; mix.b += c.tint.b * near1;
      sum += lerp(1, 0, this.e);
    }
    const k = 1 / Math.max(1, sum);
    this.light.lerp(mix.multiplyScalar(k * live), 1 - Math.exp(-dt * 6));
    if (this.stand) { this.figure.userData.tick(t, live * (1 - this.hush) * (1 - ease(Math.min(1, this.e * 1.6)))); }
    if (this.on && this.index !== this.last) { this.last = this.index; this.onchange?.(this.index); }
  }
}

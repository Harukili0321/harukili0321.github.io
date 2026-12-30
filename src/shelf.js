// 书架：每条书脊现场画，按底图里反推出来的光着色，正好盖在原来的位置上。
// 鼠标指着会探出来；点了从书架上飞到面前，拖着转，看封面和封底。书名在 books.json，位置和受光在 shelf.json
import * as THREE from "three";
import shelves from "./books.json";
import room from "./room.json";
import data from "./shelf.json";
import { canvas, COMMON, LIT, MIX, stream, texOf, world } from "./gl.js";
import { colors, FACES, jacket, spine } from "./jacket.js";
import { MID } from "./sign.js";

const { lerp, clamp, smoothstep } = THREE.MathUtils, ease = t => t * t * (3 - 2 * t);
const EYE = new THREE.Vector3(...room.eye), N = data.books.length, OUT = .026;  // 指着时探出来多少（米）
const FRONT = .40, BACK = Math.PI - .22;                                          // 停下来时的角度：斜一点，看得到书脊
const V3 = (...a) => new THREE.Vector3(...a);
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rest = ms => new Promise(r => setTimeout(r, ms));

/** 书架上的每个位置，和放在这里的书。t、d、h 是厚、深、高（毫米） */
export const SLOTS = (() => {
  const books = Object.fromEntries(shelves.map(s => [s.at, s.books.flatMap(b => Array(b.volumes ?? 1).fill({ ...b, face: b.face ?? s.face }))])), all = Object.values(books).flat(), n = {}, run = {};
  return data.books.map(([z, x, y, w, a, b, c, d, t, deep, h, bg, set, hard], i) => {
    const at = data.zones[z], q = new THREE.Quaternion(a, b, c, d).normalize(), list = books[at]?.length ? books[at] : all; // 哪一层没写书，就从所有书里拿
    n[at] = (n[at] ?? -1) + 1;
    if (set >= 0) run[at] = (run[at] ?? -1) + 1;
    return { i, at, t, d: deep, h, hard, bg: data.colors[bg], set: set < 0 ? undefined : set, vol: run[at] ?? 0, book: list[n[at] % list.length], p: V3(x, y, w), q, right: V3(1, 0, 0).applyQuaternion(q), up: V3(0, 1, 0).applyQuaternion(q), out: V3(0, 0, 1).applyQuaternion(q) };
  });
})();
export const TITLES = SLOTS.map(s => s.book.title);

const LUM = "vec3(.2126, .7152, .0722)";
const SPINE_V = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform mat4 viewMatrix, projectionMatrix; uniform sampler2D tLight;
in vec3 position; in vec2 k;                       // k.x：0 书脊，1 侧面，2 上下两头；k.y：第几档高度
in vec3 aP, aS, aBg; in vec4 aQ, aUv; in float aOut;
out vec3 vW, vBg, vGloss, vUv; out vec4 vBase, vMore; out vec2 vDay;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vW = aP + turn(aQ, vec3(position.xy * aS.xy, position.z * max(aOut, 0.) + .0007));
  int at = int(k.y + .5) * 2;
  vBase = texelFetch(tLight, ivec2(at, gl_InstanceID), 0);
  vMore = texelFetch(tLight, ivec2(at + 1, gl_InstanceID), 0);
  vGloss = texelFetch(tLight, ivec2(8, gl_InstanceID), 0).rgb;
  vec4 day = texelFetch(tLight, ivec2(9 + at / 4, gl_InstanceID), 0);
  vDay = at % 4 == 0 ? day.xy : day.zw;              // 白天的两路：天光，傍晚的太阳
  vUv = vec3(mix(aUv.xy, aUv.zw, vec2(position.x + .5, position.y)), k.x);
  vBg = aBg;
  gl_Position = aOut < 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(vW, 1.);   // 被抽走的不画
}`;
const SPINE_F = COMMON + LIT + /* glsl */ `
in vec3 vW, vBg, vGloss, vUv; in vec4 vBase, vMore; in vec2 vDay;
uniform sampler2D tMap; uniform float uIn;
out vec4 o;
void main() {
  vec3 a = vUv.z < .5 ? toLinear(texture(tMap, vUv.xy).rgb) : vUv.z < 1.5 ? vBg * .85 : vec3(.52, .46, .37);
  float l = dot(a, ${LUM});
  vec3 n = neonAt(vW), c = lit(a * vBase.rgb + vGloss, a * vBase.a, vec3(dot(a, n) / (n.r + n.g + n.b) * vMore.x, (a.g + a.b) * .5 * vMore.y, l * vMore.z), l * vMore.w, vW, .3) + a * (uDay * vDay.x + uBeam * vDay.y) * uDim;
  if (uCut > 0.) c += blackout(a * .62 + .004, vW, .3);
  o = vec4(c * uIn, uIn);
}`;

const VOLUME = /* glsl */ `
uniform sampler2D tMap; uniform vec3 uCam, uSide, uShelf, uKey; uniform float uE, uThick;
void main() {
  vec3 n = normalize(vN), v = normalize(uCam - vW), a;
  float gloss = 0.;
  if (vUv.x < 1.5) { a = toLinear(crisp(tMap, vUv).rgb); gloss = 1.; }
  else if (vUv.x < 3.5) a = uSide;
  else { float s = (vUv.x - 4.) * uThick; a = vec3(.80, .74, .62) * (.74 + .26 * vnoise(vec2(s * 5200., vUv.y * 5.))) * (.86 + .14 * smoothstep(0., .0012, min(s, uThick - s))); }  // 书口：一页一页的细线
  float d = max(dot(n, uKey), 0.), h = max(dot(normalize(uKey + v), n), 0.);
  vec3 open = a * (.44 + .60 * d) + gloss * (vec3(1., .95, .90) * pow(h, 38.) * .10 + vec3(.55, .48, 1.) * pow(1. - max(dot(n, v), 0.), 3.) * .10);
  o = vec4(mix(a * uShelf, unfilm(open), uE), mix(1., .06, uE));
}`;

/** 一本书的模型：书衣包着书芯。原点在书的正中，书脊朝 +z，封面朝 +x */
function bookGeometry(t, d, h, u, hard) {
  const pos = [], uv = [], nor = [], idx = [], X = t / 2, Y = h / 2, Z = d / 2, b = hard ? .0024 : .0009, lip = hard ? .0032 : .0007;
  const quad = (o, a, c, n, q) => { // o 左下角，a 往右，c 往上
    const k = pos.length / 3;
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(o[0] + a[0] * i + c[0] * j, o[1] + a[1] * i + c[1] * j, o[2] + a[2] * i + c[2] * j); uv.push(lerp(q[0], q[2], i), lerp(q[1], q[3], j)); nor.push(...n); }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const side = [2, 0, 2, 0], T = t - b * 2, D = d - lip - b, H = h - lip * 2;
  quad([X, -Y, Z], [0, 0, -d], [0, h, 0], [1, 0, 0], [u[1], 0, 1, 1]);
  quad([-X, -Y, -Z], [0, 0, d], [0, h, 0], [-1, 0, 0], [0, 0, u[0], 1]);
  quad([-X, -Y, Z], [t, 0, 0], [0, h, 0], [0, 0, 1], [u[0], 0, u[1], 1]);
  for (const s of [1, -1]) { // 封面、封底这两片硬壳的边和里子
    const x = s > 0 ? X - b : -X;
    quad([x, Y, Z], [b, 0, 0], [0, 0, -d], [0, 1, 0], side);
    quad([x, -Y, -Z], [b, 0, 0], [0, 0, d], [0, -1, 0], side);
    quad([x + b, -Y, -Z], [-b, 0, 0], [0, h, 0], [0, 0, -1], side);
    quad([s * (X - b), -Y, s * -Z], [0, 0, s * d], [0, h, 0], [-s, 0, 0], side);
  }
  quad([-X + b, Y, Z], [T, 0, 0], [0, 0, -b], [0, 1, 0], side);
  quad([-X + b, -Y, Z - b], [T, 0, 0], [0, 0, b], [0, -1, 0], side);
  quad([X - b, -H / 2, -Z + lip], [-T, 0, 0], [0, H, 0], [0, 0, -1], [4, 0, 5, 1]);
  quad([-X + b, H / 2, Z - b], [T, 0, 0], [0, 0, -D], [0, 1, 0], [4, 0, 5, 1]);
  quad([-X + b, -H / 2, -Z + lip], [T, 0, 0], [0, 0, D], [0, -1, 0], [4, 0, 5, 1]);
  const g = new THREE.BufferGeometry();
  for (const [k, v, n] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
  g.setIndex(idx);
  return g;
}

/** 从书架上抽出来的一本 */
class Volume {
  constructor(slot, lite, aniso) {
    this.slot = slot;
    this.e = 0; this.on = true;
    this.yaw = FRONT; this.pitch = 0; this.aim = FRONT;
    this.vy = this.vp = 0;
    const { c, u } = jacket(slot.book, slot, lite ? 4 : 6), [t, d, h] = [slot.t, slot.d, slot.h].map(v => v / 1000);
    this.tex = texOf(c, true);
    this.tex.anisotropy = aniso;
    this.size = { t, d, h };
    this.u = { tMap: { value: this.tex }, uCam: { value: V3() }, uSide: { value: new THREE.Color().setStyle(colors(slot.book, slot).bg).multiplyScalar(.8) }, uShelf: { value: V3() }, uKey: { value: V3() }, uE: { value: 0 }, uThick: { value: t } };
    this.mesh = new THREE.Mesh(bookGeometry(t, d, h, u, slot.hard), world(VOLUME, this.u, { side: THREE.DoubleSide, blending: THREE.NoBlending }));
    this.mesh.frustumCulled = false;
    // 抽走以后留下的空档
    this.hole = new THREE.Mesh(new THREE.BoxGeometry(t + .0006, h + .0012, d), world("uniform float uDim; void main() { float e = min(vUv.x, 1. - vUv.x); o = vec4(mix(vec3(.011, .008, .015), vec3(.0012, .0010, .0020), smoothstep(0., .34, e)) * uDim, 1.); }", { uDim: { value: 1 } }));
    this.home = slot.p.clone().addScaledVector(slot.up, h / 2).addScaledVector(slot.out, -d / 2);
    this.hole.position.copy(this.home).addScaledVector(slot.out, .0005);
    this.hole.quaternion.copy(slot.q);
  }

  /** 转起来带惯性，松手后停在离得近的那一面 */
  update(dt, held, calm) {
    if (held) return;
    const w = calm ? 60 : 9, k = 1 - Math.exp(-dt * w * .62);
    this.yaw += (this.aim - this.yaw) * k;
    this.pitch += (0 - this.pitch) * k;
  }
  settle(v) {
    const y = this.yaw + clamp(v * .16, -1.2, 1.2), n = Math.round((y - FRONT) / Math.PI);
    this.aim = n * Math.PI + (n % 2 ? BACK - Math.PI : FRONT);
  }
  get back() { return Math.abs(Math.round((this.aim - FRONT) / Math.PI)) % 2 === 1; }
  flip() { const n = Math.round((this.aim - FRONT) / Math.PI) + 1; this.aim = n * Math.PI + (n % 2 ? BACK - Math.PI : FRONT); }
  dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.hole.geometry.dispose(); this.hole.material.dispose(); }
}

export class Shelf {
  constructor(stage, tag) {
    this.stage = stage;
    this.tag = tag;
    this.group = new THREE.Group();
    this.hovered = this.open = -1;
    this.flying = [];              // 正在飞的，最后一本是打开着的
    this.e = 0;                    // 屋里压暗多少
    this.bar = 0;                  // 底部按钮占画面高的比例
    this.held = false;
    this.light = this.buildLight();
    this.outs = new Float32Array(N);
    this.wants = new Float32Array(N);
  }

  buildLight() { // 每本书 4 档高度 × 8 路光，再加一点反光（3 个数，空 1 个），最后是 4 档高度 × 白天的 2 路
    const b = bytes(data.light), n = 43, f = new Float32Array(N * 44);
    for (let i = 0; i < N; i++) for (let k = 0; k < n; k++) { const x = (b[i * n + k] / 255) ** 2.2; f[i * 44 + k + (k > 34)] = 2 * x / (1.0005 - x); }
    const t = new THREE.DataTexture(f, 11, N, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    this.lights = f;
    return t;
  }

  /** 排一张大图，把所有书脊画上去；一点点画，不卡画面 */
  async load(lite) {
    const text = { song: "", brush: "", slim: "", clean: "0123456789" }, fetch = (f, s) => document.fonts.load(`40px ${FACES[f].split(",")[0]}`, s); // 只点名第一种，不然后备字体也会跟着下载
    for (const { book } of SLOTS) { text[FACES[book.face] ? book.face : "song"] += book.title; text.song += book.author; }
    await Promise.race([Promise.all(Object.entries(text).map(([f, s]) => fetch(f, s))), rest(12000)]).catch(() => {});
    const k = lite ? 1.15 : 2.1, W = lite ? 2048 : 4096, order = [...SLOTS].sort((a, b) => b.h - a.h);
    let x = 1, y = 1, tall = 0;
    for (const s of order) {
      s.w0 = Math.round(s.t * k); s.h0 = Math.round(s.h * k);
      if (x + s.w0 + 1 > W) { x = 1; y += tall + 3; tall = 0; }
      s.x0 = x; s.y0 = y; x += s.w0 + 3; tall = Math.max(tall, s.h0);
    }
    const H = y + tall + 1, c = canvas(W, H), g = c.getContext("2d", { alpha: false, willReadFrequently: true }); // 用处理器画，画完分条传给显卡，屋里的画面不顿
    let t = performance.now();
    for (const s of order) {
      spine(g, s.book, s, s.x0 - 1, s.y0 - 1, s.w0 + 2, s.h0 + 2);
      if (performance.now() - t > 6) { await rest(8); t = performance.now(); }
    }
    this.atlas = await stream(this.stage.renderer, c, THREE.RGBAFormat, true, () => new Promise(requestAnimationFrame), false, lite ? 4 : 8);
    this.mesh = this.build(W, H);
    this.group.add(this.mesh);
    fetch("song", SLOTS.map(s => s.book.note).join("")).catch(() => {}); // 封底上的字：书架画完了再下，不等它
  }

  build(W, H) {
    const pos = [], kind = [], idx = [], face = (p, k) => { const n = pos.length / 3; p.forEach(q => { pos.push(...q); kind.push(k, q[3] ?? Math.round(q[1] * 3)); }); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (let i = 0; i < 3; i++) face([[-.5, i / 3, 1], [.5, i / 3, 1], [.5, (i + 1) / 3, 1], [-.5, (i + 1) / 3, 1]], 0);
    face([[.5, 0, 1], [.5, 0, 0], [.5, 1, 0], [.5, 1, 1]], 1);
    face([[-.5, 0, 0], [-.5, 0, 1], [-.5, 1, 1], [-.5, 1, 0]], 1);
    face([[-.5, 1, 1], [.5, 1, 1], [.5, 1, 0], [-.5, 1, 0]], 2);
    face([[-.5, 0, 0], [.5, 0, 0], [.5, 0, 1], [-.5, 0, 1]], 2);
    const g = new THREE.InstancedBufferGeometry(), inst = (name, n, f) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(SLOTS.flatMap(f)), n));
    g.instanceCount = N;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("k", new THREE.Float32BufferAttribute(kind, 2));
    g.setIndex(idx);
    inst("aP", 3, s => s.p.toArray());
    inst("aS", 3, s => [s.t / 1000, s.h / 1000, 0]);
    inst("aQ", 4, s => s.q.toArray());
    inst("aBg", 3, s => new THREE.Color().setStyle(s.bg).toArray());
    inst("aUv", 4, s => [s.x0 / W, (s.y0 + s.h0) / H, (s.x0 + s.w0) / W, s.y0 / H]);
    inst("aOut", 1, () => [0]);
    g.attributes.aOut.setUsage(THREE.DynamicDrawUsage);
    this.outAttr = g.attributes.aOut;
    const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SPINE_V, fragmentShader: SPINE_F, uniforms: { ...this.stage.shared, tMap: { value: this.atlas }, tLight: { value: this.light }, uIn: { value: 0 } },
      ...MIX, depthWrite: true,
    }));
    m.frustumCulled = false;
    m.renderOrder = -1;            // 先于别的半透明东西
    return m;
  }

  /** 视线多远处碰到这本书露在外面的那一块：探出来的不只是书脊，还有侧面。没碰到是 Infinity */
  reach(s, o, d) {
    const out = this.outs[s.i];
    if (out < 0 || d.dot(s.out) > -.02) return Infinity;
    const p = o.clone().sub(s.p);
    let near = 0, far = Infinity;
    for (const [axis, a, b] of [[s.right, -s.t / 2000 - .0006, s.t / 2000 + .0006], [s.up, 0, s.h / 1000], [s.out, 0, out]]) {
      const k = 1 / (d.dot(axis) || 1e-9), at = p.dot(axis), m = (a - at) * k, n = (b - at) * k;
      near = Math.max(near, Math.min(m, n));
      far = Math.min(far, Math.max(m, n));
      if (near > far) return Infinity;
    }
    return near;
  }
  /** 视线碰到的是哪本书；返回 [第几本, 多远] */
  hit({ origin: o, direction: d }) {
    let best = this.hovered, near = best < 0 ? Infinity : this.reach(SLOTS[best], o, d);
    if (near < Infinity) return [best, near]; // 已经指着的那本优先，不然它一探出来，鼠标就落到别处了
    for (const s of SLOTS) { const t = this.reach(s, o, d); if (t < near) { near = t; best = s.i; } }
    return near < Infinity ? [best, near] : null;
  }

  hover(i) {
    if (this.open >= 0) i = -1;
    if (i === this.hovered) return;
    this.hovered = i;
    this.wants.fill(0);
    for (const f of this.flying) this.wants[f.slot.i] = -1;
    if (i < 0) { this.tag?.classList.remove("on"); return; }
    this.wants[i] = OUT;
    for (const k of [i - 1, i + 1]) if (SLOTS[k]?.at === SLOTS[i].at && SLOTS[k].p.distanceTo(SLOTS[i].p) < .06 && this.wants[k] === 0) this.wants[k] = OUT * .22; // 旁边两本跟着松动一点
    if (this.tag) {
      const { title, author, volumes } = SLOTS[i].book;
      this.tag.replaceChildren(Object.assign(document.createElement("b"), { textContent: title + (volumes ? ` ${SLOTS[i].vol + 1}` : "") }), author);
      this.tag.classList.add("on");
    }
  }

  book(i) { return SLOTS[i]; }
  /** 书名在第几本；同名的取第一本 */
  find(title) { return TITLES.indexOf(title); }

  get count() { return N; }
  toward(i, dir) { return SLOTS[i].p.clone().sub(EYE).normalize().dot(dir); }

  /** 正对这本书的方向 */
  facing(i) {
    const s = SLOTS[i], d = s.p.clone().addScaledVector(s.up, s.h / 2000).sub(EYE);
    return [Math.atan2(d.x, -d.z), clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)) * .7, -.42, .42)];
  }

  async take(i) {
    const s = SLOTS[i], job = this.job = {};
    this.open = i;
    this.hover(-1);
    await Promise.race([document.fonts.load(`40px ${FACES.song}`, (s.book.note ?? "") + "年首次出版"), rest(500)]).catch(() => {});
    if (job !== this.job || this.open !== i) return; // 等字体的工夫又换了一本
    const v = this.flying.find(f => f.slot === s) ?? new Volume(s, this.stage.lite, this.stage.lite ? 4 : 8);
    for (const f of this.flying) f.on = false;
    v.on = true;
    if (!this.flying.includes(v)) { this.flying.push(v); this.group.add(v.mesh, v.hole); this.outs[i] = this.wants[i] = -1; }
    this.now = v;
  }
  put() { this.job = null; this.open = -1; this.held = false; for (const f of this.flying) f.on = false; this.now = null; }

  /** 视线有没有碰到打开着的那本 */
  touch(ray) { return !!this.now && ray.intersectObject(this.now.mesh, false).length > 0; }
  drag(dx, dy) {
    const v = this.now, k = 5 / Math.min(innerWidth, innerHeight * 1.2);
    if (!v) return;
    this.held = true;
    v.yaw += dx * k;
    v.pitch = clamp(v.pitch + dy * k * .7, -.7, .7);
    this.speed = (this.speed ?? 0) * .6 + dx * k / Math.max(.004, (performance.now() - (this.at ?? 0)) / 1000) * .4;
    this.at = performance.now();
  }
  release() { if (this.held) this.now?.settle(performance.now() - this.at < 90 ? this.speed : 0); this.held = false; this.speed = 0; }

  update(t, dt, view) {
    const { camera, look, calm, shared: s, monitor } = this.stage;
    if (this.mesh) {
      const u = this.mesh.material.uniforms.uIn;
      if (u.value < 1) u.value = Math.min(1, u.value + dt * 2);
      let moved = false;
      const k = 1 - Math.exp(-dt * 15);
      for (let i = 0; i < N; i++) {
        const w = this.wants[i], o = this.outs[i];
        if (w === o) continue;
        this.outs[i] = w < 0 || Math.abs(w - o) < 2e-4 ? w : o + (w - o) * k;
        moved = true;
      }
      if (moved) { this.outAttr.array.set(this.outs); this.outAttr.needsUpdate = true; }
    }
    if (this.hovered >= 0 && this.tag) { // 书名牌跟着书走
      const b = SLOTS[this.hovered], q = b.p.clone().addScaledVector(b.up, b.up.y > .5 ? b.h / 1000 : b.h / 2000).addScaledVector(b.right, b.up.y > .5 ? 0 : b.t / 2000 * Math.sign(b.right.y)).addScaledVector(b.out, OUT).project(camera);
      const x = (q.x + 1) / 2 * innerWidth, y = (1 - q.y) / 2 * innerHeight, w = this.tag.offsetWidth / 2 + 12;
      this.tag.style.transform = `translate(${clamp(x, w, innerWidth - w).toFixed(1)}px, ${Math.max(this.tag.offsetHeight + 16, y - 10).toFixed(1)}px) translate(-50%, -100%)`;
    }

    this.e = clamp(this.e + (this.now ? dt / .7 : -dt / .6), 0, 1);
    if (!this.flying.length) return;
    // 打开的书摆在画面正中：不跟着鼠标偏头，所以会有一点前后错开的感觉
    const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(look.pitch, -look.yaw, 0, "YXZ")), top = view.a < 1 ? .13 : .06, low = this.bar + .04;
    const mid = view.cy + view.h * (low - top) / 2, tall = Math.min(.70, 1 - top - low), key = V3(.18, .42, .89).normalize().applyQuaternion(face);
    for (const f of [...this.flying]) {
      f.e = clamp(f.e + (f.on ? dt / (calm ? .25 : .95) : -dt / (calm ? .25 : .75)), 0, 1);
      if (!f.on && f.e <= 0) {
        this.flying.splice(this.flying.indexOf(f), 1);
        this.group.remove(f.mesh, f.hole);
        f.dispose();
        this.outs[f.slot.i] = .004; this.wants[f.slot.i] = 0;
        this.onback?.();
        continue;
      }
      f.update(dt, this.held && f === this.now, calm);
      const { t: thick, d, h } = f.size, D = Math.max(h / (tall * view.h), (d * 1.1 + thick) / (view.h * view.a * .80)), sway = calm ? 0 : Math.sin(t * .7) * .045;
      const go = ease(smoothstep(f.e, .20, 1)), slide = ease(clamp(f.e / .34, 0, 1));
      const from = f.home.clone().addScaledVector(f.slot.out, (d + .012) * slide), to = V3(0, mid, -1).applyQuaternion(face).multiplyScalar(D).add(camera.position);
      const q = face.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(f.pitch, 0, 0))).multiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), -Math.PI / 2 + f.yaw + sway));
      f.mesh.position.lerpVectors(from, to, go).addScaledVector(V3(0, 1, 0), Math.sin(Math.PI * go) * .035);
      f.mesh.quaternion.slerpQuaternions(f.slot.q, q, go);
      f.mesh.material.transparent = go > .04;      // 离开书架以后最后才画：它在最前面，后面那些不比远近的小东西（玩偶的眼睛、小灯）不能从书里透出来
      f.mesh.renderOrder = go > .04 ? 60 : 0;
      f.u.uCam.value.copy(camera.position);
      f.u.uKey.value.copy(key);
      f.u.uE.value = smoothstep(f.e, .10, .62);
      const i = f.slot.i * 44, L = this.lights, lift = 1 + go * 2; // 还在书架上时，用书架上的光
      f.u.uShelf.value.set(L[i + 16], L[i + 17], L[i + 18]).multiplyScalar(s.uRoom.value).addScaledVector(V3(...s.uTv.value.toArray()), L[i + 19]).addScaledVector(V3(...s.uDay.value.toArray()), L[i + 40]).addScaledVector(V3(...s.uBeam.value.toArray()), L[i + 41]).multiplyScalar(s.uDim.value * lift);
      f.u.uShelf.value.addScaledVector(V3(...MID), L[i + 20] * s.uNeon.value * s.uDim.value);
      f.hole.material.uniforms.uDim.value = s.uDim.value;
    }
  }
}

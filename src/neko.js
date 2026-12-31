// 住在屋里的猫娘。平面的画（tools/neko.py），铺在一张网格上：头发、尾巴、耳朵会晃，颜色跟着屋里的灯变；会呼吸、甩尾巴、跟着鼠标歪头。
// 你往哪儿看她就在哪儿：待的地方、有哪些姿势在 neko-spots.js，脸在 neko-face.js，小动作在 neko-moves.js，什么时候做什么在 neko-mind.js，手碰到她怎么样在 neko-touch.js，来的是谁、说什么在 neko-temper.js
import * as THREE from "three";
import room from "./room.json";
import { COMMON, picture } from "./gl.js";
import { ARTS, BOUNCE, SPOTS, WINDOW } from "./neko-spots.js";
import { Doll, Poise } from "./neko-doll.js";
import { Face } from "./neko-face.js";
import { Mind } from "./neko-mind.js";
import { MOVES } from "./neko-moves.js";
import { Pops } from "./neko-pops.js";
import { Temper } from "./neko-temper.js";
import { FLICK, Touch } from "./neko-touch.js";
import { Sparks } from "./sparks.js";

/** 看书的时候，这几种表情眼睛都在书上 */
const READING = new Set(["calm", "amused", "gasp", "moved", "racy"]);

const { clamp, lerp, smoothstep } = THREE.MathUtils, EYE = new THREE.Vector3(...room.eye), LAMPS = 7, TAU = Math.PI * 2, any = a => a[Math.floor(Math.random() * a.length)];

const VERT = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position; in vec2 uv;
out vec3 vW; out vec2 vUv;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;

const BODY = /* glsl */ `
uniform sampler2D tMap, tPatch, tFace, tFront, tPart;
uniform vec3 uX, uY, uZ, uAmb, uLc[${LAMPS}]; uniform vec4 uLp[${LAMPS}], uBox, uPart, uRect;
uniform vec2 uSpan; uniform float uBack[${LAMPS}], uShow, uKey, uSat, uTime, uFloor, uFoot, uGround, uDoll, uFront, uRatio, uEdge, uFace, uOwn;
/** 和 crisp 一样，斜率由外面给：在 if 里面取样，边上才不会出一条线 */
vec4 fineAt(sampler2D t, vec2 uv, vec2 a, vec2 b) {
  vec2 A = a * .5, B = b * .5;
  return .25 * (textureGrad(t, uv + a * .125 + b * .375, A, B) + textureGrad(t, uv - a * .125 - b * .375, A, B) + textureGrad(t, uv + a * .375 - b * .125, A, B) + textureGrad(t, uv - a * .375 + b * .125, A, B));
}
bool within(vec2 q) { return min(q.x, q.y) > 0. && max(q.x, q.y) < 1.; }
/** 身上的一点什么颜色。差分只换掉一块（uRect），那一块从 tPatch 取；脸上的表情已经拼好了，整张盖上去 */
vec4 her(vec2 uv) {
  vec2 a = dFdx(uv), b = dFdy(uv), p = (uv - uRect.xy) / max(uRect.zw, 1e-5), q = (uv - uBox.xy) / uBox.zw;
  vec4 m = uRect.z > 0. && within(p) ? fineAt(tPatch, p, a / uRect.zw, b / uRect.zw) : fineAt(tMap, uv, a, b);
  if (uFace > .5 && within(q)) { vec4 f = fineAt(tFace, q, a / uBox.zw, b / uBox.zw) * m.a; m = f + m * (1. - f.a); }
  return m;
}
float body(vec2 uv) {
  float a;
  if (uDoll > .5) a = uFront > .5 ? textureLod(tPatch, uv, 2.).a : textureLod(tMap, uv, 2.).a;      // 描边光看整个人的轮廓，手臂和身子之间不亮
  else {
    vec2 p = (uv - uRect.xy) / max(uRect.zw, 1e-5);
    a = uRect.z > 0. && within(p) ? textureLod(tPatch, p, 2.).a : textureLod(tMap, uv, 2.).a;
    if (uOwn > .5) a = max(a, textureLod(tPart, (uv - uPart.xy) / uPart.zw, 2.).a);
  }
  return a;
}
void main() {
  vec2 uv = vec2(vUv.x, 1. - vUv.y);
  float low = uSpan.x + uv.y * uSpan.y;       // 在立绘上多高（拆开来的画，画布比立绘大一圈）
  vec4 m = uOwn > .5 ? crisp(tPart, (uv - uPart.xy) / uPart.zw) : uFloor > .5 ? textureLod(tMap, uv, 2.6) : her(uv);
  // 出现和离开：从下往上化成光点
  float edge = uShow * 1.24 - .12, y = vUv.y + (vnoise(vUv * vec2(34., 46.) + uTime) - .5) * .16;
  float a = m.a * (1. - smoothstep(edge - .02, edge + .02, y));
  if (uFloor > .5) a *= .30 * sq(smoothstep(uFoot - .20, uFoot, low));   // 地板上的倒影：越往下越淡
  float dark = 0.;
  if (uFront > .5 && uDoll > .5) dark = textureLod(tMap, uv - vec2(0., .012), 3.).a * .6 * smoothstep(.9, 1., uShow);
  else if (uFront > .5) { a *= texture(tFront, uv).r; dark = textureLod(tFront, uv - vec2(0., .012), 3.).r * .6 * smoothstep(.9, 1., uShow); }   // 手臂和袖子，下面压一道影子
  if (max(a, dark) < .004) discard;
  // 平涂的画不算明暗起伏：屋里的灯只给整张画染色，朝着灯的那一侧描一道亮边
  vec3 c = toLinear(m.rgb / max(m.a, .004)), L = uAmb, rim = vec3(0.);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 d = uLp[i].xyz - vW;
    float r = length(d);
    vec3 l = uLc[i] / (1. + sq(r / uLp[i].w));
    d /= r;
    L += mix(vec3(dot(l, vec3(.30, .50, .20))), l, uSat) * (.5 + .5 * dot(uZ, d));
    vec2 to = normalize(vec2(dot(d, uX), dot(d, uY)) + 1e-4) * uEdge;
    if (uBack[i] > 0.) rim += l * uBack[i] * smoothstep(.05, 1., m.a - .5 * (body(uv + vec2(to.x / uRatio, -to.y)) + body(uv + vec2(to.x / uRatio, -to.y) * .5)));
  }
  float top = max(L.r, max(L.g, L.b));
  if (top > .78) L *= (1. - .22 * exp(-(top - .78) / .22)) / top;       // 屋里再亮也不超过原画的亮度，不然脸会白成一片
  L *= 1. - uGround * .30 * smoothstep(uFoot - .60, uFoot, low);      // 站着的时候，越靠近地板越暗
  float glow = smoothstep(edge - .16, edge, y) * step(uShow, .999);
  o = vec4((unfilm(c * L * uKey) + rim * uKey + vec3(.75, .55, 1.4) * glow * 1.6) * a, a + dark * (1. - a));
}`;

const SHADE = /* glsl */ `
uniform float uK;
void main() { o = vec4(0., 0., 0., uK * sq(1. - smoothstep(0., 1., length(vUv * 2. - 1.)))); }`;

// 盖在场景上。透明度那一路告诉后期这里要多少光晕、暗角和颗粒（1 是实景，0 是屏幕和墙上的画）：她只吃三成，深色才不会发灰
const INTO = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ConstantAlphaFactor, blendAlpha: .3, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const shader = (frag, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: COMMON + "in vec3 vW; in vec2 vUv;\nout vec4 o;\n" + frag, uniforms, ...INTO });

/** 从根到梢的一条骨头：返回某一点离它多远、在骨头的什么位置（根是 0，梢是 1） */
function chain(pts) {
  const seg = [];
  let all = 0;
  for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push([a, b, l, all]); all += l; }
  return (x, y) => {
    let best = 9, s = 0;
    for (const [a, b, l, at] of seg) {
      const t = clamp(((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (l * l), 0, 1), d = Math.hypot(x - lerp(a[0], b[0], t), y - lerp(a[1], b[1], t));
      if (d < best) { best = d; s = (at + l * t) / all; }
    }
    return [best, s];
  };
}

/** 铺在画上的网格，只认有画的格子：沿着身子走得到的才算相连，隔着空隙的两块互不牵连 */
class Sheet {
  constructor(cols, rows, ratio, solid) {
    this.W = cols + 1; this.N = this.W * (rows + 1);
    this.x = Float32Array.from({ length: this.N }, (_, i) => i % this.W / cols * ratio);
    this.y = Float32Array.from({ length: this.N }, (_, i) => Math.floor(i / this.W) / rows);
    this.on = Uint8Array.from({ length: this.N }, (_, i) => (solid(this.x[i] / ratio, this.y[i]) > .35 ? 1 : 0));
    const { W, N } = this;
    this.near = Array.from({ length: N }, (_, i) => { const c = i % W, l = c > 0, r = c < W - 1, u = i >= W, d = i < N - W; return [l && i - 1, r && i + 1, u && i - W, d && i + W, l && u && i - W - 1, r && u && i - W + 1, l && d && i + W - 1, r && d && i + W + 1]; });
    const seen = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (this.on[i] && !seen[i]) { const part = this.reach(this.x[i], this.y[i], () => true), size = part.reduce((a, v) => a + v, 0); for (let j = i; j < N; j++) if (part[j]) { seen[j] = 1; if (size < N * .01) this.on[j] = 0; } } // 飘在外面的细发丝不单独算，跟着最近的一大块走
  }

  /** 从一点出发，在 ok 的范围里走得到的地方 */
  reach(x, y, ok) {
    const got = new Uint8Array(this.N);
    let from = -1, best = 9;
    for (let i = 0; i < this.N; i++) { const d = Math.hypot(this.x[i] - x, this.y[i] - y); if (this.on[i] && d < best) { best = d; from = i; } }
    for (const todo = [from]; todo.length;) { const i = todo.pop(); if (i < 0 || got[i] || !this.on[i] || !ok(i)) continue; got[i] = 1; for (let k = 0; k < 4; k++) if (this.near[i][k] !== false) todo.push(this.near[i][k]); }
    return got;
  }

  /** one 的地方是 1，zero 的地方是 0，中间沿着身子最平缓地过渡。free 的地方就算碰着 one 也不被它带动 */
  blend(one, zero, free) {
    const w = Float32Array.from(one);
    for (let k = 0; k < 170; k++) for (let i = 0; i < this.N; i++) {
      if (!this.on[i] || one[i] || zero[i]) continue;
      let sum = 0, n = 0;
      for (let q = 0; q < 4; q++) { const j = this.near[i][q]; if (j !== false && this.on[j] && !(free[i] && one[j])) { sum += w[j]; n++; } }
      if (n) w[i] += (sum / n - w[i]) * 1.88;
    }
    return this.grow(w.map(v => clamp(v, 0, 1)));
  }

  /** 沿着身子量，每一处离骨头有多远、归骨头的哪一段管。from 是起点到骨头的距离（不是起点的写 9），part 是起点在骨头的什么位置，wall 是过不去的地方 */
  far(from, part, wall) {
    const d = Float32Array.from(from), p = Float32Array.from(part), dx = this.x[1], dy = this.y[this.W], step = [dx, dx, dy, dy, ...Array(4).fill(Math.hypot(dx, dy))];
    for (let k = 0, moved = true; moved && k < 24; k++) {
      moved = false;
      for (let n = 0; n < this.N; n++) { const i = k % 2 ? this.N - 1 - n : n; if (this.on[i] && !wall[i]) for (let q = 0; q < 8; q++) { const j = this.near[i][q]; if (j !== false && this.on[j] && d[j] + step[q] < d[i] - 1e-5) { d[i] = d[j] + step[q]; p[i] = p[j]; moved = true; } } }
    }
    return [d, p];
  }

  /** 抹匀几遍，去掉突然的变化 */
  soften(w) {
    for (let k = 0; k < 4; k++) { const o = w.slice(); for (let i = 0; i < this.N; i++) { if (!this.on[i]) continue; let sum = o[i] * 2, n = 2; for (let q = 0; q < 4; q++) { const j = this.near[i][q]; if (j !== false && this.on[j]) { sum += o[j]; n++; } } w[i] = sum / n; } }
    return w;
  }

  /** 画外面那几圈空格子跟着最近的画走，边上才不会裂开 */
  grow(w) {
    const know = this.on.slice();
    for (let k = 0; k < 12; k++) {
      const add = [];
      for (let i = 0; i < this.N; i++) { if (know[i]) continue; let sum = 0, n = 0; for (const j of this.near[i]) if (j !== false && know[j]) { sum += w[j]; n++; } if (n) add.push([i, sum / n]); }
      for (const [i, v] of add) { w[i] = v; know[i] = 1; }
    }
    return w;
  }
}

/** 把轮廓读回来，好知道点没点到她。way：看哪个通道，立绘看透明度，手臂那张看红色 */
function outline(image, way = 3, W = 96, H = 144) {
  const x = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  x.drawImage(image, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data;
  return (u, v) => d[(clamp(v * H | 0, 0, H - 1) * W + clamp(u * W | 0, 0, W - 1)) * 4 + way] / 255;
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

export class Neko {
  constructor(calm, lite) {
    this.calm = calm; this.lite = lite;
    const V3 = () => ({ value: new THREE.Vector3() }), V4 = (...v) => ({ value: new THREE.Vector4(...v) }), many = f => ({ value: Array.from({ length: LAMPS }, f) });
    this.u = {
      tMap: { value: null }, tPatch: { value: null }, tFace: { value: null }, tFront: { value: null }, tPart: { value: null }, uPart: V4(0, 0, 1, 1), uBox: V4(9, 9, 1, 1), uRect: V4(0, 0, 0, 0), uSpan: { value: new THREE.Vector2(0, 1) }, uX: V3(), uY: V3(), uZ: V3(), uAmb: V3(),
      uLp: many(() => new THREE.Vector4(0, 0, 0, 1)), uLc: many(() => new THREE.Vector3()), uBack: many(() => 0),
      ...Object.fromEntries(Object.entries({ uShow: 0, uKey: 1, uSat: .6, uTime: 0, uFloor: 0, uFoot: 1, uGround: 0, uDoll: 0, uFront: 0, uRatio: 1, uEdge: .0065, uFace: 0, uOwn: 0 }).map(([k, value]) => [k, { value }])),
    };
    this.geo = new THREE.PlaneGeometry(1, 1, lite ? 36 : 64, lite ? 54 : 96);
    this.card = new THREE.PlaneGeometry(1, 1, 10, 16);           // 拆开来的画：叠好以后就是一块平板
    this.rt = this.rf = null;                    // 零件叠在这张图上；搭在前面的手臂单独一张
    this.poise = new Poise();                    // 身子怎么跟着头走
    this.mesh = Object.assign(new THREE.Mesh(this.geo, shader(BODY, this.u)), { name: "neko", frustumCulled: false, renderOrder: 34 }); // 在墙上的投影（21 到 30）前面
    this.shade = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shader(SHADE, { uK: { value: 0 } })), { renderOrder: 33 });
    this.glass = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 8, 4), shader(BODY, { ...this.u, uFloor: { value: 1 }, uFace: { value: 0 } })), { frustumCulled: false, renderOrder: 33 });   // 脚下的倒影
    this.glass.material.depthTest = false;
    this.arms = Object.assign(new THREE.Mesh(this.geo, shader(BODY, { ...this.u, tMap: { value: null }, uFront: { value: 1 } })), { frustumCulled: false, renderOrder: 35 });   // 趴着的时候，手臂和袖子搭在东西上面
    this.arms.material.depthTest = false;
    // 单独一层的东西：手在身前整块跟着袖口走，尾巴在身后自己甩。和身子画在同一张网上的话，头一歪手会被拉弯，尾巴一甩挨着的头发会被扯歪
    const part = renderOrder => { const m = Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), shader(BODY, { ...this.u, tPart: { value: null }, uPart: V4(0, 0, 1, 1), uOwn: { value: 1 }, uFace: { value: 0 } })), { frustumCulled: false, renderOrder }); m.material.depthTest = false; return m; };
    this.parts = { tail: part(33.5), hands: part(35) };
    this.sparks = new Sparks();
    this.sparks.off = calm;
    this.pops = new Pops();                      // 问号、爱心这些小符号
    this.group = new THREE.Group().add(this.shade, this.glass, this.mesh, this.arms, ...Object.values(this.parts), this.sparks.points, this.pops.mesh);
    this.mesh.visible = this.shade.visible = this.glass.visible = this.arms.visible = this.parts.tail.visible = this.parts.hands.visible = false;
    this.arts = {}; this.ready = {}; this.files = {}; this.fails = new Map();      // 下载中的、下好了的画；每个文件只下一次
    this.o = Object.fromEntries(["c", "a", "n", "r", "u", "f"].map(k => [k, new THREE.Vector3()]));   // 怎么落到画面上，见 stand
    this.k = 0;                                  // 0 不在，1 站好了
    this.hx = this.hy = this.gx = this.gy = 0;   // 头歪向哪边、眼睛看向哪边，-1 到 1
    this.idle = 9; this.glance = 3; this.side = .8;
    this.joy = this.rub = this.grin = 0;         // 还要开心多久；刚蹭了多少；开心到几成
    this.hop = this.ears = this.waving = this.wait = this.smile = 0;
    this.heart = 0; this.zz = 1;
    this.hot = false;                            // 鼠标停在她身上
    this.face = new Face(calm);
    this.hands = new Touch(this);                // 手碰到她、在她旁边晃
    this.phones = 0; this.tuneFor = 0;           // 耳机戴到几成；歌放了多久
    this.jx = this.jy = this.hopEye = 0;         // 眼睛自己的小跳动
    this.temper = new Temper(this);              // 对来客和对主人不一样
    this.mind = new Mind(this);                  // 屋里有事她有反应，没事自己找点事做
    this.fond = false;                           // 来的是主人
    this.shy = this.flee = this.glad = 0;        // 还要躲多久、往哪边躲；多高兴，尾巴甩得更开
    this.out = false;                            // 出门了，不在屋里（停电的时候，见 blackout.js）
    this.flip = 0; this.doing = null; this.doingT = 0;     // 换姿势换到哪一步；这会儿在做什么、还做多久
    this.dip = .045; this.rock = .003;           // 换的时候蹲多深；身子左右晃多开
    this.move = null; this.wagT = 0;             // 正做着的小动作；尾巴自己的钟，高兴了走得快
    this.sink = this.low = 0;                    // 睡着了，头沉下去
    this.eyeOn = null; this.close = 0; this.away = 0; this.peekWait = 0; this.peekHold = 0;           // 正看着屋里的哪一点；鼠标凑在脸前多久了；偏开眼时往哪边躲；害羞时偶尔偷看
  }

  /** 一个文件只下一次、只占一份显存：几张差分共用一张底。way 是看哪个通道认轮廓，不写就不认 */
  file(name, priority, way) {
    return (this.files[name] ??= { used: 0, got: window.early.then(({ ext }) => picture(`/neko/${name}.${ext}`, priority, this.old?.has(name) ? "reload" : "default")).then(t => {
      if (way !== undefined) t.userData.shape = outline(t.image, way);
      if (name.endsWith("-face")) Object.assign(t, { generateMipmaps: false, minFilter: THREE.LinearFilter, anisotropy: 1 });   // 零件照原大小拼，用不着缩小的几级
      if (name.endsWith("-front")) t.format = THREE.RedFormat;
      return t;
    }).catch(e => { delete this.files[name]; throw e; }) }).got;
  }

  /** 下载一张画。没下成（或者一分半还没下完）就过几秒再试，不会一直重来 */
  art(name, priority = "high") {
    const load = async () => {
      if (ARTS[name].data) return this.piece(name, priority);
      const s = ARTS[name], { map: m = name, patch: p, face: f, front: r, tail: a, hands: h } = s.files ?? {}, names = [m, p, f, r, a, h];
      const [map, patch, face, front, tail, hands] = await Promise.all(names.map((k, i) => (k ? this.file(k, priority, [3, 3, undefined, 0, 3, 3][i]) : null)));
      const ratio = map.userData.ratio, shape = t => t.userData.shape, part = (t, [x, y, w, h], none) => (u, v) => { const a = (u * ratio - x) / w, b = (v - y) / h; return a > 0 && a < 1 && b > 0 && b < 1 ? shape(t)(a, b) : none(u, v); };
      const bare = patch ? part(patch, s.patch, shape(map)) : shape(map), more = [tail && part(tail, s.tail.box, () => 0), hands && part(hands, s.hands.box, () => 0)].filter(Boolean), solid = !more.length ? bare : (u, v) => Math.max(bare(u, v), ...more.map(f => f(u, v)));   // 点尾巴、点手也算点到她
      const twin = s.of && ARTS[s.of].bones === s.bones && this.ready[s.of]?.rest && this.ready[s.of], rest = twin ? twin.rest : this.bind(s, ratio, bare);      // 骨头一样的差分，不用再算一遍
      for (const k of names) if (k) this.files[k].used++;
      this.ready[name] = { name, names, map, patch, face, front, ratio, solid, rest, arms: front && shape(front), own: this.own(s, ratio, rest, { tail, hands }) };
    };
    return this.arts[name] ??= Promise.race([load(), new Promise((_, no) => setTimeout(no, 9e4, new Error(`${name} 下得太慢`)))])
      .then(() => { this.fails.delete(name); }, e => { const n = this.fails.get(name) ?? 0; this.fails.set(name, n + 1); console.warn(e); setTimeout(() => delete this.arts[name], Math.min(12e4, 4000 * 2 ** n)); });      // 一直不行就越等越久，别一直占着网
  }

  /** 拆成一层层的画 */
  async piece(name, priority) {
    const s = ARTS[name];
    if (s.set) {                                 // 同一个身子换手臂：和底用的是同一份
      await this.art(s.of, priority);
      const base = this.ready[s.of];
      if (!base) throw new Error(`${s.of} 还没下好`);
      for (const k of base.names) this.files[k].used++;
      this.ready[name] = { ...base, name, set: s.set };
      return;
    }
    const twin = Object.values(this.ready).find(q => q.set && ARTS[q.name]?.of === name);
    if (twin) {
      for (const k of twin.names) this.files[k].used++;
      this.ready[name] = { ...twin, name, set: undefined };
      return;
    }
    const names = [s.files.doll, s.files.face], [sheet, face] = await Promise.all(names.map(k => this.file(k, priority))), [W, H] = s.data.sheet;
    if (sheet.image.width * H !== sheet.image.height * W) { this.old = new Set([...this.old ?? [], ...names]); for (const k of names) delete this.files[k]; throw new Error(`${name} 的图和坐标不是同一版`); }      // 刚更新过，浏览器手里还是旧图：过几秒绕开缓存重新取，别拼出一张错位的
    const doll = new Doll(s.data, sheet, s.doll, s.face, s.head), ratio = s.data.size[0] / s.data.size[1];
    for (const k of names) this.files[k].used++;
    this.ready[name] = { name, names, doll, face, ratio, own: {}, solid: (u, v) => (doll.hit(u * ratio, v, true) ? 1 : 0) };
  }

  /** 用不着了：从显存里放掉。下次要用会重新取 */
  drop(name) {
    const a = this.ready[name];
    if (!a) return;
    if (!a.set) for (const q of Object.values(this.ready)) if (q.set && ARTS[q.name]?.of === name && q !== this.a) this.drop(q.name);
    delete this.ready[name]; delete this.arts[name];
    for (const k of a.names ?? []) { const f = this.files[k]; if (f && --f.used <= 0) { delete this.files[k]; f.got.then(t => t.dispose()); } }
    for (const o of Object.values(a.own ?? {})) o.geo.dispose();
    if (a.doll && !Object.values(this.ready).some(q => q.doll === a.doll)) a.doll.dispose();
  }

  /** 手机显存小：走远了的那几处，最早用过的先放掉 */
  trim() {
    const here = Object.keys(SPOTS).filter(k => (SPOTS[k].like ?? k) === this.by).flatMap(k => [SPOTS[k].art, SPOTS[k].idle]).flatMap(k => k ? [k, ARTS[k]?.of] : []);
    const keep = new Set([this.a?.name, ARTS[this.a?.name]?.of, ...here].filter(Boolean));
    const far = Object.values(this.ready).filter(a => !keep.has(a.name)).sort((a, b) => (a.seen ?? 0) - (b.seen ?? 0));
    while (Object.keys(this.ready).length > 7 && far.length) this.drop(far.shift().name);
  }

  /** 还没进屋就先下第一眼要用的那张 */
  prepare(slim) { this.art(SPOTS[this.want(0, slim)].art); this.pops.load(); }

  /** 每个顶点跟着什么动：头带动多少，哪几条骨头各带动多少。头是一整块（从头中间出发、脖子以上走得到的地方），往下在肩颈那一段慢慢减到 0，
      所以头歪过去，脸和发髻不会被拉长，也扯不到旁边举着的手。每张图只算一次 */
  bind(s, R, solid) {
    const { widthSegments, heightSegments } = this.geo.parameters, g = new Sheet(widthSegments, heightSegments, R, solid), { c, r, neck, drop = .22, fall } = s.head, tall = Math.hypot(c[0] - neck[0], c[1] - neck[1]);
    const above = i => ((g.x[i] - neck[0]) * (c[0] - neck[0]) + (g.y[i] - neck[1]) * (c[1] - neck[1])) / tall;                       // 顺着脖子往头顶的方向，高出脖子多少
    const side = i => Math.abs((g.x[i] - c[0]) * (c[1] - neck[1]) - (g.y[i] - c[1]) * (c[0] - neck[0])) / tall / r[0];                      // 往两边偏出去多少，头的半宽是 1
    const list = s.bones.map((b, i) => { const f = chain(b.ear ? [b.pts[0].map((v, k) => v + (v - b.pts[1][k]) * .5), b.pts[1]] : b.pts), at = Array.from({ length: g.N }, (_, i) => f(g.x[i], g.y[i])); const tail = !i && !s.tail && !b.still; return { b: { ...b, tail }, at, limb: tail || b.wave ? at.map(([d], i) => g.on[i] && d < (b.core ?? b.r * .8)) : null }; });
    const limb = i => list.some(o => o.limb?.[i]), skull = g.reach(...c, i => above(i) > .006 && side(i) < 1.1 && !limb(i)).map((v, i) => (v || g.on[i] && above(i) > .006 && Math.hypot((g.x[i] - c[0]) / r[0], (g.y[i] - c[1]) / r[1]) < .95 && !limb(i) ? 1 : 0));
    // 手和尾巴都拆成单独一层的画（写了 fall），身子上没有互不相干的东西了，直接按位置平滑地减：按连不连着来算，细发丝断开的地方会跳一下，头歪到底就掐出个豁口。两边减得早，头歪了，举着的手不跟着一高一低
    const slope = (_, i) => { const k = smoothstep(side(i), .3, .8), [from, long] = [0, 1].map(q => lerp(fall[0][q], fall[1][q], k)); return 1 - smoothstep(from - above(i), 0, long); };
    const head = fall ? Float32Array.from({ length: g.N }, slope) : g.blend(skull, Uint8Array.from({ length: g.N }, (_, i) => (above(i) < -drop ? 1 : 0)), Uint8Array.from({ length: g.N }, (_, i) => (list.some(o => o.limb?.[i] && o.at[i][1] > .5) ? 1 : 0)));   // 尾巴尖、手碰着头发也不跟着头走
    const curl = Uint8Array.from({ length: g.N }, (_, i) => (list.some(o => o.b.thin && o.at[i][0] < o.b.r) ? 1 : 0));                             // 呆毛夹在两只耳朵中间，耳朵动别带着它
    const bones = list.map(({ b, at }) => {                                                                                                // 尾巴、举着的手、头，互相当成墙，谁也不带动谁
      if (b.ear) { b.turn = Math.sign(b.dir[0]) / Math.hypot(b.pts[0][0] - b.pts.at(-1)[0], b.pts[0][1] - b.pts.at(-1)[1]); const [d] = g.far(at.map(([d, p], i) => (g.on[i] && p > .3 && d < b.r * .5 && !curl[i] ? d : 9)), at.map(a => a[1]), curl); return [b, g.grow(d.map((d, i) => (1 - smoothstep(d, b.r, b.r * 2.2)) * smoothstep(at[i][1], .05, .80))).map((w, i) => (curl[i] ? 0 : w)), at.map(a => a[1])]; } // 耳朵绕着根部转，根部那一小段慢慢弯过去。呆毛的尖太细，是空格子，也别算给耳朵
      if (b.thin) return [b, at.map(([d]) => 1 - smoothstep(d, b.r, b.r * 1.6)), at.map(a => a[1])];                                       // 呆毛太细，网格上连不成一条，直接按距离
      const wall = Uint8Array.from({ length: g.N }, (_, i) => (skull[i] || list.some(o => o.b !== b && o.limb?.[i]) ? 1 : 0)), [d, p] = g.far(at.map(([d], i) => (g.on[i] && !wall[i] && d < b.r * .4 ? d : 9)), at.map(a => a[1]), wall);
      return [b, g.grow(g.soften(d.map(d => 1 - smoothstep(d, b.r, b.r + (b.soft ?? .10))))), g.grow(g.soften(p.map(p => Math.min(1, p / (b.curl ?? 1)))))];
    });
    return Array.from({ length: g.N }, (_, i) => ({ x: g.x[i], y: g.y[i], hw: head[i], up: clamp(s.foot - g.y[i], 0, 1), b: bones.filter(b => b[1][i] > .001).map(([b, w, p]) => [b, w[i], p[i]]) }));
  }

  /** 单独一层的手和尾巴，各铺一小块自己的网格。每一点记着位置和自己甩多少：手是硬的一整块，不甩；尾巴从根到梢，卷起来的尖是一整块。
      from 是它连着身子的地方，身子上那一点走到哪儿，整层就跟到哪儿 */
  own(s, R, rest, maps) {
    const { widthSegments: W, heightSegments: H } = this.geo.parameters, under = ([x, y]) => rest[Math.round(y * H) * (W + 1) + Math.round(x / R * W)], out = {};
    const lay = (name, C, L, soft, list) => {
      const uv = [], index = [], geo = new THREE.BufferGeometry();
      const each = list.map(({ box: [x0, y0, w, h], root, much }) => {
        const o = uv.length / 2, dots = [], n = C + 1;
        for (let j = 0; j <= L; j++) for (let i = 0; i <= C; i++) {
          const x = x0 + w * i / C, y = y0 + h * j / L, a = o + j * (C + 1) + i, b = a + C + 1;
          dots.push([x, y, much(x, y)]); uv.push(x / R, 1 - y);
          if (i < C && j < L) index.push(a, b, a + 1, b, b + 1, a + 1);
        }
        for (let k = 0; k < soft; k++) { const m = dots.map(d => d[2]); dots.forEach((d, q) => { const i = q % n, j = Math.floor(q / n); d[2] = (m[q] * 2 + m[i ? q - 1 : q] + m[i < C ? q + 1 : q] + m[j ? q - n : q] + m[j < L ? q + n : q]) / 6; }); }   // 抹匀，弯的内侧才没有急转
        return { from: under(root), dots };
      });
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(index);
      out[name] = { map: maps[name], geo, each };
    };
    if (s.tail) { const f = chain(s.tail.pts); lay("tail", 20, 32, 14, [{ box: s.tail.box, root: s.tail.pts[0], much: (x, y) => Math.min(1, f(x, y)[1] / s.tail.curl) }]); }
    if (s.hands) lay("hands", 8, 16, 0, s.hands.each.map(o => ({ ...o, much: () => 0 })));
    return out;
  }

  /** 待的地方归哪一处算：同一个角落可以有两个站位 */
  get by() { return this.spot?.like ?? this.name; }

  /** 看哪边就在哪边。现在待的地方多留一点余量，在分界处来回看不会跳来跳去 */
  want(h, slim) {
    if (this.stay) return this.stay;             // 停电的时候，站哪儿由剧情定（blackout-base.js）
    const fits = (k, slack) => { const { turn: [a, b], narrow = slim } = SPOTS[k]; return narrow === slim && (h - a + slack + TAU) % TAU < b - a + slack * 2; };
    return this.name && fits(this.name, .12) ? this.name : Object.keys(SPOTS).find(k => fits(k, 0)) ?? this.name;
  }

  seen(cam) {
    const s = this.spot;
    v1.set(s.at[0], s.at[1] + s.h * s.foot * .55, s.at[2]);
    const wide = s.h * this.a.ratio * .8 / Math.max(.3, v1.distanceTo(cam.position)) * cam.projectionMatrix.elements[0];
    v1.project(cam);
    return v1.z < 1 && Math.abs(v1.x) < 1 + wide;
  }

  /** 定好她这一帧怎么落在画面上。一块竖着的画，从上往下看会头大脚小，到了画面边上会被拉宽，所以不按实物投影：
      身上只有两点（画面里看得到的最低处和最高处）落在真实位置，中间按原画的比例铺开，镜头怎么转都不变形，脚也不打滑 */
  stand({ cam, eye, half }) {
    const s = this.spot, o = this.o, m = cam.matrixWorld.elements, tall = s.h * s.foot;
    o.c.copy(eye);
    o.a.set(...s.at).sub(eye);
    o.n.set(-o.a.x, 0, -o.a.z).normalize();
    o.r.set(m[0], m[1], m[2]); o.u.set(m[4], m[5], m[6]); o.f.set(-m[8], -m[9], -m[10]);
    const flat = Math.hypot(o.a.x, o.a.z), pitch = Math.asin(clamp(o.f.y, -1, 1)), reach = Math.atan(half) * .95;
    const level = a => flat * Math.tan(clamp(a, -1.4, 1.4)) - o.a.y;                          // 仰角 a 的视线打在她身上多高
    const y2 = clamp(level(pitch + reach), tall * .35, tall), y1 = clamp(level(pitch - reach), 0, y2 - tall * .35);
    const at = y => { const d = o.a.dot(o.f) + y * o.f.y; return [(o.a.dot(o.r) + y * o.r.y) / d, (o.a.dot(o.u) + y * o.u.y) / d]; };
    const p = at(y1), q = at(y2);
    let ux = (q[0] - p[0]) / (y2 - y1), uy = (q[1] - p[1]) / (y2 - y1);
    if (s.asleep) { // 躺着的时候和床沿对齐：方向取身子下面那条线，大小取横竖两个方向的中间值
      const w = s.h * this.a.ratio * .35, side = k => { v2.set(o.n.z, 0, -o.n.x).multiplyScalar(k).add(o.a); const d = v2.dot(o.f); return [v2.dot(o.r) / d, v2.dot(o.u) / d]; }, a = side(-w), b = side(w);
      const hx = (b[0] - a[0]) / w / 2, hy = (b[1] - a[1]) / w / 2, k = Math.sqrt(Math.hypot(ux, uy) / Math.hypot(hx, hy));
      ux = -hy * k; uy = hx * k;
    }
    Object.assign(o, { x: p[0], y: p[1], ux, uy, y1, len: o.a.length(), d: o.a.dot(o.n) });
  }

  /** 落脚点往右 X、往上 Y 米的一点放在屋里哪儿：先定画面上的方向，再沿着视线放到她站的竖直面上，远近遮挡照样成立。Z 是朝镜头鼓出来多少，far 推远几倍 */
  put(out, X, Y, Z = 0, far = 1) {
    const o = this.o, { c, r, u, f, n } = o, v = Y - o.y1, a = o.x + o.ux * v + o.uy * X, b = o.y + o.uy * v - o.ux * X;
    const x = f.x + r.x * a + u.x * b, y = f.y + r.y * a + u.y * b, z = f.z + r.z * a + u.z * b, t = o.d / (x * n.x + z * n.z) * (1 - Z / o.len) * far;
    return out.set(c.x + x * t, c.y + y * t, c.z + z * t);
  }

  /** 这个姿势没事时的默认脸 */
  baseFace(s = this.spot) { return s?.asleep && !this.mind.up || this.mind.nap > 1 ? "sleep" : s?.rest ?? "calm"; }

  /** 摆成这张画的样子 */
  wear(a) {
    const s = this.spot = { ...SPOTS[this.name], ...ARTS[a.name] }, u = this.u, R = a.ratio, rect = (v, b) => v.set(b[0] / R, b[1], b[2] / R, b[3]);
    s.h *= s.tall ?? 1; this.mid = s.mid ?? R / 2;
    this.a = a; a.seen = performance.now();
    u.tMap.value = a.map; u.tPatch.value = a.patch; u.tFront.value = a.front;
    if (a.patch) rect(u.uRect.value, s.patch); else u.uRect.value.set(0, 0, 0, 0);
    this.face.wear(a.face && s.face, a.face);
    this.hands.wear(s); a.doll?.wear("phones", this.phones); a.doll?.wear("puff", this.hands.fluff.x);
    if (a.face) { rect(u.uBox.value, s.face.box); u.tFace.value = this.face.rt.texture; }
    const prevRest = this.face.rest, nextRest = this.baseFace(s);
    this.face.alias = s.rest ?? null;
    this.face.fang = !!s.fang;
    this.face.rest = nextRest;
    if (prevRest !== nextRest) {
      if (this.face.name === prevRest || this.face.want === prevRest) {
        this.face.name = nextRest; this.face.want = null; this.face.left = 0;
      }
      if (this.flip > 0 || this.face.still || this.calm || this.k < 1) {
        this.face.snap();
        const L = this.face.f.look;
        if (L && this.face.f.fixed) { this.gx = L[0]; this.gy = L[1]; }
        else if (!L) [this.gx, this.gy] = s.book ?? [0, 0];
      }
      this.peekWait = this.peekHold = 0;
    }
    u.uFace.value = a.face ? 1 : 0; u.uRatio.value = R; u.uFoot.value = s.foot;
    const [vx, vy, vw, vh] = a.doll?.view ?? [0, 0, R, 1];
    u.uSpan.value.set(vy, vh); u.uEdge.value = .0065 / vh; this.mesh.geometry = a.doll ? this.card : this.geo; this.mesh.geometry.boundingSphere = this.geo.boundingSphere;
    this.arms.geometry = this.mesh.geometry; u.uDoll.value = a.doll ? 1 : 0;
    if (a.doll) { u.uRatio.value = vw / vh; u.uFace.value = 0; u.tFront.value = null; a.doll.dress(a.set ?? null, this.k < 1 || this.calm); } else this.arms.material.uniforms.tMap.value = a.map;
    for (const k in a.own) { const m = this.parts[k]; m.geometry = a.own[k].geo; m.material.uniforms.tPart.value = a.own[k].map; rect(m.material.uniforms.uPart.value, s[k].box); }
  }

  /** 换个地方待。画要先下好 */
  go(name) {
    const s = SPOTS[name], a = this.ready[s.art];
    this.name = name;
    this.hands.reset();
    this.wear(a);
    this.u.uGround.value = s.open ? 1 : 0;
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(s.at[0], s.at[1] + s.h * (this.spot.foot - .5), s.at[2]), s.h * Math.hypot(1, a.ratio) + .4);
    this.mesh.geometry.boundingSphere = this.geo.boundingSphere;
    this.mesh.material.depthTest = !s.open;
    this.joy = this.rub = this.wait = this.grin = this.flip = 0;
    this.face.still = false; this.doing = this.move = this.eyeOn = null;
    this.waving = s.idle ? 4 : 3.4;
    this.fresh = true; this.leaving = false;
    this.pops.clear();
    for (const k in SPOTS) if ((SPOTS[k].like ?? k) === this.by) for (const a of [SPOTS[k].art, SPOTS[k].idle, ...(this.lite ? [] : Object.values(SPOTS[k].alt ?? {}))]) if (a) this.art(a, "low");   // 同一处还有另一个站位、别的姿势的，画也先下好：手机上是走到哪儿才下哪儿的，转过去要能马上看见她
    if (this.lite) this.trim();
  }

  /** 看不见她了：咕噜声停下，心情也放下 */
  quiet() { this.joy = this.rub = 0; this.pops.clear(); this.hands.away(); if (this.purring) { this.purring = 0; this.onpurr?.(false); } }

  /** 屋里出了件事（换台、点了摆设……），看她要不要理。d 见 neko-mind.js */
  tell(what, d) { this.mind.tell(what, d); }

  /** 换个姿势做一会儿：pose 是这一处 alt 里的名字，null 是别做了 */
  act(pose, secs = 3) { this.doing = pose; this.doingT = secs; }

  /** 做一个小动作 */
  play(name, side = Math.random() < .5 ? -1 : 1) { if (!this.calm && MOVES[name]) this.move = { secs: MOVES[name][0], f: MOVES[name][1], t: 0, side }; }

  /** 旁边冒一个小符号 */
  pop(kind) {
    if (this.calm || !this.spot) return;
    const s = this.spot, tail = s.tail ?? (s.bones[0].still ? null : s.bones[0]), free = tail && tail.pts.at(-1)[0] > s.head.c[0] ? -1 : 1;      // 哼气的云很宽，冒在没有尾巴的那边
    this.pops.add(kind, kind === "puff" ? free : Math.random() < .7 ? 1 : -1);
  }

  /** 往屋里的哪一点看一眼 */
  attend(point, secs) { this.eyeOn = { p: point.clone(), t: secs }; }

  /** 该摆哪个姿势。换的时候蹲一下、闭着眼，最低的那一刻换图，再弹起来 */
  turn(dt) {
    const s = SPOTS[this.name];
    if (this.flip) {
      this.flip = Math.max(0, this.flip - dt / .24);
      this.face.still = this.flip > 0;
      if (this.flip < .5 && this.next) { this.wear(this.next); this.next = null; this.ears = Math.max(this.ears, .7); }
      return;
    }
    if (!s.alt) return;                          // 剧情里的站位，姿势由剧情定
    if ((this.doingT -= dt) < 0) this.doing = null;
    const to = s.alt[this.doing] ?? (this.waving > 0 ? s.art : s.idle ?? s.art), from = this.a.name;
    if (to === from) return;
    if (!this.ready[to]) { this.art(to); return; }
    if (this.calm || ARTS[to].swift || ARTS[from].swift || this.ready[to].doll && this.ready[to].doll === this.a.doll) { this.wear(this.ready[to]); return; }      // 只换手臂的，手自己抬上来，身子不用蹲
    this.next = this.ready[to]; this.flip = 1; this.face.still = true;
    this.dip = (ARTS[to].of ?? to) === (ARTS[from].of ?? from) ? .016 : .045;      // 只换手的，轻轻一沉就够
  }

  /** 空闲时把别的立绘也下好，转过去、换姿势都不用等 */
  async warm() { this.pops.load(); for (const name of Object.keys(ARTS)) { await this.art(name, "low"); await new Promise(r => setTimeout(r, 200)); } }

  /** 点到的是不是她：头、身子，或者没点到。顺便记下是不是尾巴、耳朵 */
  touch(uv) {
    if (this.a.doll) {
      if (this.k < .9) return null;
      const [x, y, w, h] = this.a.doll.view, k = this.a.doll.hit(x + uv.x * w, y + (1 - uv.y) * h)?.name.replace("puff", "tail");
      if (!k) return null;
      const skull = /^(head|skin|face|bang|side|top|bun|pin|pend|ahoge|phones|ear)/.test(k), at = skull && !this.spot.asleep ? this.hands.zone(...this.a.doll.level("face", x + uv.x * w, y + (1 - uv.y) * h)) : null;
      this.hit = k;
      this.part = at ?? (/^ear/.test(k) ? "ear" : /^(tail|ahoge|pin|pend|wave)/.test(k) ? k.replace(/^pend.*/, "pin").replace("wave", "hand") : skull ? "head" : "body");      // 鼻子、脸颊、耳朵、呆毛、发夹、尾巴、举着的手，各有各的反应
      return skull ? "head" : "body";
    }
    if (this.k < .9 || this.a.solid(uv.x, 1 - uv.y) < .5) return null;
    const s = this.spot, { c, r } = s.head, x = uv.x * this.a.ratio, y = 1 - uv.y, on = (b, d) => chain(b.pts)(x, y)[0] < d, head = y < c[1] + r[1] * .25 && Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1]) < 1.15, tail = s.tail ?? (s.bones[0].still || s.asleep ? null : s.bones[0]);
    this.part = s.bones.some(b => b.ear && on(b, r[1] * .20)) ? "ear" : !head && tail && on(tail, .040) ? "tail" : head ? "head" : "body";
    return head || this.part === "ear" ? "head" : "body";
  }

  /** 点在搭在外面的手臂和袖子上：它们画在最前面，再近的东西也该让给她 */
  onArm(uv) {
    if (this.k < .9 || !this.spot.front) return false;
    if (!this.a.doll) return this.a.arms(uv.x, 1 - uv.y) > .5;
    const [x, y, w, h] = this.a.doll.view;
    return !!this.a.doll.hit(x + uv.x * w, y + (1 - uv.y) * h)?.front;
  }

  poke() {
    this.hop = this.ears = 1;
    if (this.a.doll && FLICK[this.hit]) this.a.doll.flick(this.hit, FLICK[this.hit]());
    if (this.part === "nose") this.hands.boop = .75;
    this.mind.poke(this.part);
  }

  /** 画面上的一点落在立绘的哪儿（图高为 1）。她那块板在画面上从不变形，拿头中间和旁边一点就能反推 */
  locate(mx, my, cam) {
    const { c } = this.spot.head, k = innerWidth / innerHeight, a = this.spotAt(c[0], c[1]).project(cam), ax = a.x * k, ay = a.y, b = this.spotAt(c[0] + .1, c[1]).project(cam), ux = (b.x * k - ax) / .1, uy = (b.y - ay) / .1, l = ux * ux + uy * uy || 1, X = mx * k - ax, Y = my - ay;
    return [c[0] + (X * ux + Y * uy) / l, c[1] + (X * uy - Y * ux) / l];
  }

  /** 扑到了：在手那儿蹦出几颗星星 */
  catch(x, y) { this.sparks.burst("star", this.spotAt(x, y, .06), { n: 9, v: [0, this.spot.h * .16, 0], wide: this.spot.h * .24, from: 0, size: this.spot.h * .042, life: .8, colors: ["#ffe07a", "#ff9fd0", "#cdb8ff"], spin: 4, drag: 1.8 }); }

  /** 在头上蹭：d 是移动了多少像素 */
  /** 头被蹭了 d 个像素。手机上她的头小，手指挪不了多远，按头有多大折算 */
  stroke(d) {
    const { c, r } = this.spot.head, [a, b] = this.cam ? [-1, 1].map(k => this.spotAt(c[0] + r[0] * k, c[1]).project(this.cam).x) : [0, 1], wide = Math.abs(b - a) / 2 * innerWidth;
    this.rub = Math.min(260, this.rub + d * clamp(110 / Math.max(1, wide), 1, 2.2));
    this.temper.stroke();
  }

  say(text) {
    if (this.mute || !text) return;
    if (this.mesh.visible && !this.spot.mute) this.face.speak(text);
    this.onsay?.(text, clamp(1.5 + text.length * .17, 2, 4));
  }

  /** 立绘上的一点（图高为 1）在屋里的位置 */
  spotAt(x, y, z = 0) { const s = this.spot; return this.put(v2, (x - this.mid) * s.h, (s.foot - y) * s.h, z * s.h); }

  /** 头顶在画面上的位置，气泡用 */
  above(cam) { const p = this.spotAt(this.spot.head.c[0], -.012).project(cam); return p.z < 1 ? [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight] : null; }

  burst(n) { // 从轮廓里撒出星星
    const s = this.spot, f = s.h * .22, low = s.front ? s.foot : 1;
    for (let i = 0, k = 0; i < n && k < n * 9; k++) {
      const u = Math.random(), v = Math.random() * low;
      if (this.a.solid(u, v) < .6) continue;
      i++;
      this.sparks.burst("star", this.spotAt(u * this.a.ratio, v, .05), { v: [0, f * .8, 0], wide: f, from: 0, size: s.h * lerp(.018, .056, Math.random() ** 2), life: .9, colors: [any(["#cdb8ff", "#ffe07a", "#ff9fd0"])], spin: 3, drag: 1.6 });
    }
  }

  float(kind, o) { // 头顶飘出爱心或 z
    const { h, head: { c, r } } = this.spot, side = Math.random() - .5;
    this.sparks.burst(kind, this.spotAt(c[0] + r[0] * side * 1.2, c[1] - r[1] * .75, .08), { v: [side * .05, h * .15, 0], wide: .01, from: 0, drag: .5, ...o, size: h * o.size });
  }

  /** env：镜头、朝向和屋里的灯，见 stage.js */
  update(t, dt, env) {
    this.sparks.update(dt, env.px);
    if (this.spot) this.stand(env);
    this.place(dt, env);
    const s = this.spot, u = this.u, m = this.mesh;
    if (!s) return;
    this.cam = env.cam;
    const show = env.on ? this.k * Math.max(0, 1 - env.hide * 1.8) : 0;
    u.uShow.value = show;
    u.uTime.value = t;
    m.visible = show > .002 && this.seen(env.cam);
    this.shade.visible = m.visible && !!s.shade;
    this.glass.visible = m.visible && !!s.open;
    this.arms.visible = m.visible && !!s.front;
    this.mind.update(t, dt, env, m.visible);
    if (!m.visible) { for (const k in this.parts) this.parts[k].visible = false; this.quiet(); return; }
    this.turn(dt);
    this.lively = this.hands.update(t, dt, env);
    this.listen(dt, env);
    for (const k in this.parts) this.parts[k].visible = !!this.a.own[k];   // 换了姿势，上一张单独的手和尾巴当场收起来
    this.feel(t, dt, env);
    this.gaze(dt, env);
    this.temper.update(dt, env);

    // 打光按她真的站在那儿、面向屋子中央来算，镜头转动时身上的光不会跟着跑
    const yaw = Math.atan2(EYE.x - s.at[0], EYE.z - s.at[2]);
    u.uX.value.set(Math.cos(yaw), 0, -Math.sin(yaw)); u.uY.value.set(0, 1, 0); u.uZ.value.set(Math.sin(yaw), 0, Math.cos(yaw));
    if (s.shade) {
      this.shade.position.set(s.at[0], s.shade.y, s.at[2] + (s.shade.dz ?? 0));
      this.shade.rotation.y = yaw;
      this.shade.scale.set(s.shade.w, 1, s.shade.d);
      this.shade.material.uniforms.uK.value = s.shade.k * show;
    }
    const d = env.day, gray = d.r * .3 + d.g * .5 + d.b * .2;
    u.uAmb.value.set(...s.amb).multiplyScalar(lerp(.35, 1, env.room)).add(v1.set(d.r + gray, d.g + gray, d.b + gray).multiplyScalar(BOUNCE / 2));   // 天光只取一半的颜色，肤色才不会发蓝
    u.uKey.value = env.dim * (s.key ?? 1);
    const all = [...s.lights, ...WINDOW];
    for (let i = 0; i < LAMPS; i++) {
      const l = all[i], c = l && (typeof l.c === "string" ? env[l.c] : l.c), k = !l ? 0 : l.sun ? s.sun ?? 1 : l.on ? env[l.on] : typeof l.c === "string" ? 1 : env.room;   // 固定颜色的灯跟着屋里的总开关
      u.uLc.value[i].set(...(c ? c.toArray?.() ?? c : [0, 0, 0])).multiplyScalar(l ? l.k * k : 0);
      u.uBack.value[i] = l?.rim ?? 0;
      if (l) u.uLp.value[i].set(...l.p, l.r);
    }
    this.pose(t, dt, env);
    if (this.a.face) { const { size, box } = s.face, k = size[1] / box[3] * (s.look ?? 0); this.face.paint(env.renderer, this.gx * k, -this.gy * k * .6, this.hands.cross * k); }
    if (this.a.doll) this.stack(env);
    this.pops.update(dt, s.head, (v, x, y) => this.put(v, (x - this.mid) * s.h, (s.foot - y) * s.h, .1 * s.h), env.dim * show);
  }

  /** 该在哪儿。镜头转过去之前就先到；两处同时看得见时才化成光点挪过去 */
  place(dt, { on, hide, heading, slim, cam }) {
    if (!on || hide) return;
    let to = this.want(heading, slim);
    if (!this.ready[SPOTS[to].art]) { this.art(SPOTS[to].art); if (!this.spot) return; to = this.name; }   // 那边的画还没下好，先待在原地
    if (!this.spot) { this.go(to); return; }
    if (this.leaving) { this.k = Math.max(0, this.k - dt / .32); if (!this.k) this.go(to); return; }
    if (to !== this.name) {
      this.wait += dt;
      if (this.calm || !this.k || !this.seen(cam)) { this.k = 0; this.go(to); return; }
      if (this.wait > .16) { this.leaving = true; this.burst(26); }
      return;
    }
    this.wait = 0;
    if (this.k === 1) return;
    if (!this.k) this.shown = !this.calm && this.seen(cam);  // 就在眼前出现才要特效
    this.k = this.shown ? Math.min(1, this.k + dt / .46) : 1;
    if (this.k < 1 || !this.fresh) return;
    this.fresh = false;
    if (this.shown) this.burst(22);
    if (this.stay) return;
    const first = !this.met && this.seen(cam);
    if (!this.news) this.mind.arrive(first);
    if (this.news) { this.met = true; this.temper.told.add(this.temper.at = this.by); this.say(this.news); this.news = null; }
    else if (first) { this.met = true; this.temper.greet(); }
  }

  /** 从外面回来了。text 是进门说的话，不写就当没出去过 */
  back(text = null) { this.out = false; this.k = 0; this.fresh = !!text || !this.met; this.news = text; this.temper.tick = Date.now(); if (text) this.hop = this.ears = 1; }

  /** 放着歌就把耳机戴上，停了再摘 */
  listen(dt, { playing, volume }) {
    const { doll } = this.a, has = doll?.by.phones, on = playing && volume > .02 && !this.spot.asleep && !this.mind.nap;
    this.tuneFor = on ? Math.max(0, this.tuneFor) + dt : Math.min(0, this.tuneFor) - dt;      // 放了多久；停着的时候是负的
    const was = this.phones, to = this.tuneFor > 5 ? 1 : this.tuneFor < -1.2 ? 0 : Math.round(was);      // 刚停、刚放的时候维持原样；戴到一半的，戴完或者摘完，不悬在头上
    if (!has || to === was) return;
    this.phones = this.calm ? to : clamp(was + Math.sign(to - was) * dt / .34, 0, 1);
    doll.wear("phones", this.phones);
    if (to && this.phones === 1) { this.ears = Math.max(this.ears, .7); this.mind.tell("phones"); }
  }

  /** 心情：被摸得舒服、打呼噜、睡着了冒 z、耳朵抖一抖 */
  feel(t, dt, { flash, room }) {
    const less = (k, v) => { this[k] = Math.max(0, this[k] - v * dt); };
    less("rub", 130); less("joy", 1); less("shy", 1); less("waving", 1); less("hop", 2.6); less("ears", 2.2);
    if (!this.a.doll && Math.random() < dt * .10) this.ears = Math.max(this.ears, .6);      // 拆开来的画，耳朵抖不抖归 neko-touch.js 管
    const happy = this.joy > 0 ? 1 : 0;
    if (happy !== (this.purring ?? 0)) { this.purring = happy; this.onpurr?.(!!happy && this.fond); if (happy && this.name === "backr") this.waving = Math.max(this.waving, 2); }
    if (happy && this.mind.free) this.mind.pet(dt, this.fond);
    if (happy && this.fond && !this.calm && (this.heart -= dt) < 0) { this.heart = .34; this.float("heart", { size: .062, life: 1.5, colors: ["#ff9fd0"] }); }
    if ((this.spot.asleep && !this.mind.up || this.mind.nap > 1) && !this.calm && (this.zz -= dt) < 0) { this.zz = 2.3; this.float("z", { size: .052, life: 3, colors: ["#d6caff"] }); }
    if (flash > .55 && !this.scared) { this.scared = true; this.ears = 1; this.face.blink(t); } else if (flash < .1) this.scared = false;       // 打雷
    this.grin = clamp(this.grin + (happy ? dt : -dt) * 12, 0, 1);
    this.glad += ((this.fond ? .35 + happy * .65 : 0) - this.glad) * (1 - Math.exp(-dt * 3));
    this.low += (this.sink - this.low) * (1 - Math.exp(-dt * 1.6));
    this.face.dark += ((this.hands.hunt ? 1 : clamp((.62 - room) / .5, 0, .85) + (this.hands.far < 1.5 && (this.hands.finger || this.idle < 2) ? .25 : 0)) * (flash > .4 ? .1 : 1) - this.face.dark) * (1 - Math.exp(-dt * (this.hands.hunt ? 9 : 2.2)));      // 屋里暗了，瞳孔慢慢放大；盯上猎物一下子放大
    this.face.update(t, dt, this.mind.nap > 1 ? 0 : this.mind.tired ?? 0);
  }

  /** 看哪儿：屋里有事就看那边，鼠标在动就看鼠标，停一会儿就回来看你，偶尔往旁边瞟一眼 */
  gaze(dt, { cam, mx, my }) {
    const s = this.spot, { c } = s.head, wide = innerWidth / innerHeight, p = this.spotAt(c[0], c[1] + s.head.r[1] * .4).project(cam), go = (k, to, v) => { this[k] += (to - this[k]) * (1 - Math.exp(-dt * v)); }, { look, head, fixed, peek } = this.face.f, off = s.asleep && !this.mind.up || this.mind.nap > 1;
    if (mx !== this.px || my !== this.py) { this.px = mx; this.py = my; this.idle = 0; }
    this.idle += dt;
    const near = this.idle < 2 && Math.hypot((mx - p.x) * wide, my - p.y) < .34;
    if ((this.close = near ? this.close + dt : 0) > 1.2) { this.close = -6; this.tell("near"); }
    let x = 0, y = 0;
    const attending = !!(this.eyeOn && !off);
    if (attending) {
      const q = v3.copy(this.eyeOn.p).project(cam), back = q.z > 1 ? -1 : 1;
      x = clamp((q.x - p.x) * 1.6 * back, -1, 1); y = clamp((q.y - p.y) * 1.6 * back, -1, 1);
      if ((this.eyeOn.t -= dt) < 0) this.eyeOn = null;
    } else if (this.idle < 3 && !off) { x = clamp((mx - p.x) * 1.5, -1, 1); y = clamp((my - p.y) * 1.5, -1, 1); }
    else if ((this.glance -= dt) < 0) { if (this.glance < -.7) this.glance = 2.5 + Math.random() * 4; else { x = this.side; y = .1; } }
    else if (this.glance > 2) this.side = Math.random() < .5 ? -.8 : .8;
    const mx0 = x, my0 = y;
    if (peek && !off && !this.calm && !attending) {
      if (this.peekHold > 0) { if ((this.peekHold -= dt) <= 0) this.peekWait = 2.8 + Math.random() * 6.2; }
      else if (this.peekWait > 0) { if ((this.peekWait -= dt) <= 0) this.peekHold = .85 + Math.random() * .35; }
      else this.peekWait = 2.8 + Math.random() * 4.8;
    } else this.peekWait = this.peekHold = 0;
    if (look && !off && !(peek && attending)) {                                               // fixed 固定方向（pout/hmph 固定往左，hugshy 固定往右）；peek 时有动静照看动静，平时偶尔快速偷看；其余偏开眼往鼠标反方向躲，中线留迟滞带，往右最多 1.2
      if (peek && this.peekHold > 0) { this.away = 0; x = 0; y = 0; }
      else {
        if (fixed) { this.away = 0; x = look[0]; }
        else {
          const d = (mx - p.x) * wide;
          if (this.idle < 3 && Math.abs(d) > .10) this.away = d > 0 ? -1 : 1;
          else this.away ||= this.idle < 3 && Math.abs(d) > .01 ? (d > 0 ? -1 : 1) : Math.sign(look[0]) || 1;
          x = Math.min(1.2, Math.abs(look[0]) * this.away);
        }
        y = look[1];
      }
    } else this.away = 0;
    // 看着书：眼睛在书上一行一行地扫。鼠标凑近了抬眼看它，隔一阵子也会抬头看你一眼
    const book = s.book && !off && !attending && !look && !near && READING.has(this.face.name) && !(this.calm ? 0 : this.up(dt));
    if (book) [x, y] = this.calm ? s.book : this.lines(dt, s.book);
    if ((this.calm && !book) || off) x = y = 0;
    const freeHead = head === "free", follow = look && head !== undefined && !freeHead ? head : 1;
    let hx = book ? mx0 * .4 : clamp(freeHead ? (this.calm || off ? 0 : mx0) : x, -1, 1) * follow, hy = book ? my0 * .4 : clamp(freeHead ? (this.calm || off ? 0 : my0) : y, -1, 1) * follow;        // 眼睛能瞟得更远，头只跟到这儿；freeHead 时头照旧跟鼠标
    if (this.shy > 0 && !this.calm) { this.flee ||= mx < p.x ? 1 : -1; hx = this.flee * 1.5; hy = -.9; x = -this.flee; } else this.flee = 0;  // 怕生：头往旁边躲，眼睛还盯着那只手
    if ((this.hopEye -= dt) < 0) { this.hopEye = .5 + Math.random() * 2.1; [this.jx, this.jy] = Math.random() < .3 ? [0, 0] : [(Math.random() - .5) * .22, (Math.random() - .5) * .14]; }      // 盯着一处看，眼睛也不是死的
    const ev = peek ? 38 : this.hands.hunt ? 30 : 18, live = this.calm || off || fixed ? 0 : 1;
    if (this.hands.hunt && !off) { const { x: X, y: Y } = this.hands, { c, r } = s.head; x = clamp((X - c[0]) / r[0] * .75, -1.25, 1.25); y = clamp((c[1] - Y) / r[1] * .6, -1.1, 1.1); hx = clamp(x * 1.15, -1.3, 1.3); hy = clamp(y, -1, 1); }      // 盯上猎物了，头和眼睛都跟着
    go("gx", x + this.jx * live, ev); go("gy", y + this.jy * live, ev); go("hx", hx, this.shy > 0 ? 14 : this.hands.hunt ? 11 : 5); go("hy", hy, this.hands.hunt ? 11 : 5);
  }

  /** 眼睛在书上扫到哪儿：一行跳五六下，扫完回到行首，下一行低一点，扫完一页从头来 */
  lines(dt, [x, y]) {
    const l = this.line ??= { n: 0, row: 0, t: 0 };
    if ((l.t -= dt) < 0) { l.n = (l.n + 1) % 6; if (!l.n) l.row = (l.row + 1) % 7; l.t = l.n ? .17 + Math.random() * .22 : .34; }
    return [x + (l.n / 5 - .5) * .8, y - l.row * .06];
  }

  /** 看着看着抬眼看你一下 */
  up(dt) { if ((this.lift = (this.lift ?? 6) - dt) < -1.3) this.lift = 7 + Math.random() * 9; return this.lift < 0; }

  /** 拆开来的画：把这一刻的动作交给骨架，再把平板立到屋里 */
  play2d(t, dt, { g, jump, duck, ears, wagging, live, wave }) {
    const s = this.spot, { doll } = this.a, [vx, vy, vw, vh] = doll.view, P = this.card.attributes.position, { widthSegments: C, heightSegments: L } = this.card.parameters, [amp, w] = s.breath ?? [.0024, 1.5];
    const m = this.poise.step(t, dt, { hx: this.hx, hy: this.hy, g, amp, w, give: s.nod ?? 1, joy: this.grin, low: this.low, shy: this.shy, live: s.asleep ? 0 : live, breathe: live });
    if (s.front) { m.lean *= .4; m.late *= .5; }            // 趴着的时候胳膊压在东西上，上身只轻轻动
    doll.pose(t, dt, { ...m, x: g.x, y: jump, dip: duck * .42 + g.dip, ears: ears / .062, earL: this.hands.ears[0].x * live, earR: this.hands.ears[1].x * live, live, wag: wagging * (1 - .75 * Math.min(1, this.hands.fluff.x)), fast: this.wagT, wave, aim: g.aim });
    const big = 1 + g.big;
    for (let j = 0, i = 0; j <= L; j++) for (let k = 0; k <= C; k++, i++) { this.put(v3, (vx + vw * k / C - this.mid) * s.h * big, (s.foot - vy - vh * j / L) * s.h * big, 0, s.behind ?? 1); P.setXYZ(i, v3.x, v3.y, v3.z); }
    P.needsUpdate = true;
    if (this.glass.visible) this.mirror(([x, y]) => [(x - vx) / vw, 1 - (y - vy) / vh]);
  }

  /** 正做着的小动作这一刻挪多少 */
  gesture(dt) {
    const m = this.move, all = { tilt: 0, nod: 0, turn: 0, x: 0, y: 0, ear: 0, big: 0, dip: 0, aim: 0, ...this.lively };
    if (!m) return all;
    const q = (m.t += dt) / m.secs;
    if (q >= 1) { this.move = null; return all; }
    for (const [k, v] of Object.entries(m.f(q, m.side))) all[k] += v;
    return all;
  }

  /** 零件叠成一张图。图开多大看她在屏幕上有多高 */
  stack({ cam, renderer }) {
    const { doll } = this.a, o = this.o, tall = Math.hypot(o.ux, o.uy) * this.spot.h * cam.projectionMatrix.elements[5] / 2 * renderer.domElement.height * doll.view[3], most = doll.data.size[1] * doll.view[3];
    let H = this.rt?.height ?? 0;
    if (tall > H * 1.05 || tall < H * .55 || !H) H = Math.round(clamp(tall * 1.25, 480, most) / 32) * 32;
    const W = Math.round(H * doll.view[2] / doll.view[3]);
    this.rt ??= new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    if (this.spot.front) { this.rf ??= this.rt.clone(); if (this.rf.width !== W || this.rf.height !== H) this.rf.setSize(W, H); this.arms.material.uniforms.tMap.value = this.rf.texture; }
    doll.paint(renderer, this.rt, this.face.rt.texture, this.spot.front && this.rf);
    this.u.tMap.value = this.u.tPatch.value = this.rt.texture;
  }

  /** 动作：全在网格上现算 */
  pose(t, dt, env) {
    const s = this.spot, R = this.a.ratio, H = s.head, duck = Math.sin(this.flip * Math.PI) * this.dip, live = this.calm ? 0 : 1, awake = s.asleep ? 0 : live, joy = this.grin, [ba, bw] = s.breath ?? [.0036, 1.75], g = this.gesture(dt), { ear: mood, wag, beat } = this.face;
    this.wagT += dt * beat;
    // 只有趴着的时候跟着歌点头（nod）
    const air = t => Math.sin(t * bw) * ba * 1.6 * live, breath = air(t), sway = Math.sin(t * .9) * (this.rock += ((s.rock ?? .003) - this.rock) * (1 - Math.exp(-dt * 1.5))) * awake, nod = (s.front && !this.mind.nap ? env.beat * .007 * live : 0) + this.low * .012, jump = (this.hop > 0 ? Math.sin((1 - this.hop) * Math.PI) * .012 * live : 0) + g.y;
    const nod1 = s.nod ?? 1, tilt = this.hx * .055 * nod1 + (Math.sin(t * .62) * .020 + joy * Math.sin(t * 5) * .010) * awake + (g.tilt + this.low * .05) * lerp(nod1, 1, .3), ct = Math.cos(tilt), st = Math.sin(tilt), ears = (Math.sin(this.ears * 19) * .010 * this.ears * live) + joy * .010 + Math.min(1, this.shy * 4) * .016 * live + mood * .015 * live + g.ear, hand = Math.min(1, this.waving * 1.5);
    const headX = this.hx * .010 * nod1 + g.turn, headY = nod + joy * .006 + g.nod - this.hy * .005, wagging = (1 + this.glad) * wag;
    if (this.a.doll) { this.play2d(t, dt, { g, jump, duck, ears, wagging, live, wave: hand * .10 * Math.sin(t * 8.5) * live }); return; }
    const pos = this.geo.attributes.position, back = s.behind ?? 1, rest = this.a.rest;
    let X = 0, Y = 0;
    const move = v => { // 身子上的一点现在在哪儿
      let { x, y } = v;
      for (const [b, w, p] of v.b) {
        if (b.ear) { const q = ears * b.turn * w, X = x - b.pts[0][0], Y = y - b.pts[0][1]; x += X * (Math.cos(q) - 1) - Y * Math.sin(q); y += X * Math.sin(q) + Y * (Math.cos(q) - 1); continue; }
        if (b.arm) { y += v.up * (breath - air(t - b.arm)) * p * w; continue; }
        const a = (b.amp * Math.sin((b.tail ? this.wagT : t) * b.w - p * b.lag + (b.ph ?? 0)) * live * (b.wave ? hand : b.tail ? wagging : 1)) * p ** (b.pow ?? 1.4) * w;
        x += b.dir[0] * a; y += b.dir[1] * a;
      }
      if (v.hw > 0) { // 头整块跟着鼠标偏一点、歪一点，脸上哪儿都不拉扯
        const dx = x - H.neck[0], dy = y - H.neck[1];
        x += (dx * ct - dy * st - dx + headX) * v.hw;
        y += (dx * st + dy * ct - dy + headY) * v.hw;
      }
      y -= v.up * breath + jump * Math.min(1, v.up * 4);
      x += v.up * v.up * sway + g.x * Math.min(1, v.up * 3) + (x - this.mid) * (duck * .35 + g.big);
      y += Math.max(0, s.foot - y) * (duck - g.big);
      X = x; Y = y;
    };
    for (let i = 0; i < rest.length; i++) { move(rest[i]); this.put(v3, (X - this.mid) * s.h, (s.foot - Y) * s.h, 0, back); pos.setXYZ(i, v3.x, v3.y, v3.z); }
    pos.needsUpdate = true;
    const T = s.tail;
    for (const k in this.a.own) {
      const { geo, each } = this.a.own[k], P = geo.attributes.position;
      let i = 0;
      for (const { from, dots } of each) {
        move(from);
        const dx = X - from.x, dy = Y - from.y;
        for (const [x, y, much] of dots) {
          let a = x, b = y;
          if (much) { const q = T.amp * Math.sin(this.wagT * T.w - much * T.lag) * live * wagging * much ** T.pow; a += T.dir[0] * q; b += T.dir[1] * q; }
          this.put(v3, (a + dx - this.mid) * s.h, (s.foot - b - dy) * s.h, 0, back);
          P.setXYZ(i++, v3.x, v3.y, v3.z);
        }
      }
      P.needsUpdate = true;
    }
    if (this.glass.visible) this.mirror(([x, y]) => [x / R, 1 - y]);
  }

  /** 地板上的倒影。uv 把立绘上的一点换成贴图上的位置 */
  mirror(uv) {
    const s = this.spot, R = this.a.ratio, { position: P, uv: U } = this.glass.geometry.attributes;
    for (let i = 0; i < P.count; i++) {
      const x = i % 9 / 8, y = Math.floor(i / 9) / 4 * .20;    // 从鞋底往下铺，照着鞋底往上那一截取色；起点藏在鞋底后面，中间不留缝
      this.put(v3, (x * R - this.mid) * s.h, (.007 - y) * s.h);
      P.setXYZ(i, v3.x, v3.y, v3.z);
      U.setXY(i, ...uv([x * R, s.foot - .007 - y]));
    }
    P.needsUpdate = U.needsUpdate = true;
  }
}

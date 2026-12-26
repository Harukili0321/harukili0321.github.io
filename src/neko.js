// 住在屋里的猫娘。平面的画（tools/neko.py），铺在一张网格上：头发、尾巴、耳朵会晃，表情整块换，颜色跟着屋里的灯变；
// 会呼吸、眨眼、甩尾巴、跟着鼠标歪头。你往哪儿看她就在哪儿，待的地方和说的话在 neko-spots.js
import * as THREE from "three";
import room from "./room.json";
import { COMMON, picture } from "./gl.js";
import { ARTS, SPOTS } from "./neko-spots.js";
import { Temper } from "./neko-temper.js";
import { BOUNCE, WINDOW } from "./neko-spots.js";
import { Sparks } from "./sparks.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils, EYE = new THREE.Vector3(...room.eye), LAMPS = 7, TAU = Math.PI * 2, any = a => a[Math.floor(Math.random() * a.length)];

const VERT = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position; in vec2 uv;
out vec3 vW; out vec2 vUv;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;

const BODY = /* glsl */ `
uniform sampler2D tMap, tFace, tFront, tPart;
uniform vec3 uX, uY, uZ, uAmb, uLc[${LAMPS}]; uniform vec4 uLp[${LAMPS}], uBox, uPart;
uniform vec2 uLook; uniform float uBack[${LAMPS}], uShow, uKey, uSat, uTime, uFloor, uFoot, uGround, uFront, uRatio, uEdge, uFace, uEyes, uLips, uOwn;
// 脸上会变的东西都单独画好，一列五格：0 闭眼、1 眯眼笑、2 小猫嘴、3 眼珠、4 眼眶。盖上去就行，哪儿都不拉伸
vec4 tile(vec2 uv, float row) {
  vec2 q = (uv - uBox.xy) / uBox.zw, i = step(vec2(0.), q) * step(q, vec2(1.));
  return crisp(tFace, vec2(clamp(q.x, 0., 1.), (clamp(q.y, .002, .998) + row) / 5.)) * i.x * i.y;
}
vec4 over(vec4 m, vec4 f) { return f + m * (1. - f.a); }
vec4 face(vec4 m, vec2 uv) {
  m = over(m, tile(uv - uLook, 3.) * tile(uv, 4.).a);   // 眼珠在眼眶里平移。闭眼和眯眼是整块盖在它上面，这个姿势没画的话就还睁着，不会露出白眼
  if (uEyes > -.5) m = over(m, tile(uv, uEyes));
  return uLips < 0. ? m : over(m, tile(uv, uLips));
}
float body(vec2 uv) { float a = textureLod(tMap, uv, 2.).a; return uOwn > .5 ? max(a, textureLod(tPart, (uv - uPart.xy) / uPart.zw, 2.).a) : a; }
void main() {
  vec2 uv = vec2(vUv.x, 1. - vUv.y);
  vec4 m = uOwn > .5 ? crisp(tPart, (uv - uPart.xy) / uPart.zw) : uFloor > .5 ? textureLod(tMap, uv, 2.6) : crisp(tMap, uv);
  if (uFace > .5) m = face(m, uv);
  // 出现和离开：从下往上化成光点
  float edge = uShow * 1.24 - .12, y = vUv.y + (vnoise(vUv * vec2(34., 46.) + uTime) - .5) * .16;
  float a = m.a * (1. - smoothstep(edge - .02, edge + .02, y));
  if (uFloor > .5) a *= .30 * sq(smoothstep(uFoot - .20, uFoot, uv.y));   // 地板上的倒影：越往下越淡
  float dark = 0.;
  if (uFront > .5) { a *= texture(tFront, uv).r; dark = textureLod(tFront, uv - vec2(0., .012), 3.).r * .6 * smoothstep(.9, 1., uShow); }   // 手臂和袖子，下面压一道影子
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
  L *= 1. - uGround * .30 * smoothstep(uFoot - .60, uFoot, uv.y);      // 站着的时候，越靠近地板越暗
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
function outline(image, way = 3) {
  const W = 96, H = 144, x = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  x.drawImage(image, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data;
  return (u, v) => d[(clamp(v * H | 0, 0, H - 1) * W + clamp(u * W | 0, 0, W - 1)) * 4 + way] / 255;
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

export class Neko {
  constructor(calm, lite) {
    this.calm = calm;
    const V3 = () => ({ value: new THREE.Vector3() }), many = f => ({ value: Array.from({ length: LAMPS }, f) });
    this.u = {
      tMap: { value: null }, tFace: { value: null }, tFront: { value: null }, tPart: { value: null }, uPart: { value: new THREE.Vector4(0, 0, 1, 1) }, uBox: { value: new THREE.Vector4(9, 9, 1, 1) }, uLook: { value: new THREE.Vector2() }, uX: V3(), uY: V3(), uZ: V3(), uAmb: V3(),
      uLp: many(() => new THREE.Vector4(0, 0, 0, 1)), uLc: many(() => new THREE.Vector3()), uBack: many(() => 0),
      ...Object.fromEntries(Object.entries({ uShow: 0, uKey: 1, uSat: .6, uTime: 0, uFloor: 0, uFoot: 1, uGround: 0, uFront: 0, uRatio: 1, uEdge: .0065, uFace: 0, uEyes: -1, uLips: -1, uOwn: 0 }).map(([k, value]) => [k, { value }])),
    };
    this.geo = new THREE.PlaneGeometry(1, 1, lite ? 36 : 64, lite ? 54 : 96);
    this.mesh = Object.assign(new THREE.Mesh(this.geo, shader(BODY, this.u)), { name: "neko", frustumCulled: false, renderOrder: 34 }); // 在墙上的投影（21 到 30）前面
    this.shade = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shader(SHADE, { uK: { value: 0 } })), { renderOrder: 33 });
    this.glass = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 8, 4), shader(BODY, { ...this.u, uFloor: { value: 1 }, uFace: { value: 0 } })), { frustumCulled: false, renderOrder: 33 });   // 脚下的倒影
    this.glass.material.depthTest = false;
    this.arms = Object.assign(new THREE.Mesh(this.geo, shader(BODY, { ...this.u, uFront: { value: 1 } })), { frustumCulled: false, renderOrder: 35 });   // 趴着的时候，手臂和袖子搭在东西上面
    this.arms.material.depthTest = false;
    // 单独一层的东西：手在身前整块跟着袖口走，尾巴在身后自己甩。和身子画在同一张网上的话，头一歪手会被拉弯，尾巴一甩挨着的头发会被扯歪
    const part = renderOrder => { const m = Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), shader(BODY, { ...this.u, tPart: { value: null }, uPart: { value: new THREE.Vector4(0, 0, 1, 1) }, uOwn: { value: 1 }, uFace: { value: 0 } })), { frustumCulled: false, renderOrder }); m.material.depthTest = false; return m; };
    this.parts = { tail: part(33.5), hands: part(35) };
    this.sparks = new Sparks();
    this.sparks.off = calm;
    this.group = new THREE.Group().add(this.shade, this.glass, this.mesh, this.arms, ...Object.values(this.parts), this.sparks.points);
    this.mesh.visible = this.shade.visible = this.glass.visible = this.arms.visible = this.parts.tail.visible = this.parts.hands.visible = false;
    this.arts = {}; this.ready = {};             // 下载中的、下好了的画
    this.o = Object.fromEntries(["c", "a", "n", "r", "u", "f"].map(k => [k, new THREE.Vector3()]));   // 怎么落到画面上，见 stand
    this.k = 0;                                  // 0 不在，1 站好了
    this.hx = this.hy = this.gx = this.gy = 0;   // 头歪向哪边、眼睛看向哪边，-1 到 1
    this.idle = 9; this.glance = 3; this.side = .8;
    this.joy = this.rub = this.grin = 0;         // 还要开心多久；刚蹭了多少；眯眼换到哪一步
    this.hop = this.ears = this.smile = this.waving = this.wait = 0;
    this.blinkAt = 2; this.shut = -9; this.heart = 0; this.zz = 1;
    this.hot = false;                            // 鼠标停在她身上
    this.temper = new Temper(this);              // 对来客和对主人不一样
    this.fond = false;                           // 来的是主人
    this.shy = this.flee = this.glad = 0;        // 还要躲多久、往哪边躲；多高兴，尾巴甩得更开
    this.out = false;                            // 出门了，不在屋里（停电的时候，见 blackout.js）
    this.away = this.flip = 0; this.bored = 10;  // 换的那个姿势还要待多久；正换到哪一步；多久以后自己换一次
    this.dip = .045; this.rock = .003;           // 换的时候蹲多深；身子左右晃多开
  }

  /** 下载一张画。没下成（或者一分半还没下完）就过几秒再试，不会一直重来 */
  art(name, priority = "high") {
    const load = async () => {
      const s = ARTS[name], { ext } = await window.early, file = k => picture(`/neko/${k && s.of || name}${k}.${ext}`, priority);
      const [map, face, front, tail, hands] = await Promise.all([file(""), ...["face", "front", "tail", "hands"].map(k => (s[k] ? file("-" + k) : null))]), ratio = map.userData.ratio, bare = outline(map.image);
      const [x, y, w, h] = s.tail?.box ?? [], fur = tail && outline(tail.image), solid = !tail ? bare : (u, v) => { const a = (u * ratio - x) / w, b = (v - y) / h; return Math.max(bare(u, v), a > 0 && a < 1 && b > 0 && b < 1 ? fur(a, b) : 0); };   // 点尾巴也算点到她
      const rest = this.bind(s, ratio, bare);
      this.ready[name] = { name, map, face, front, ratio, solid, rest, arms: front && outline(front.image, 0), own: this.own(s, ratio, rest, { tail, hands }) };
    };
    return this.arts[name] ??= Promise.race([load(), new Promise((_, no) => setTimeout(no, 9e4, new Error(`${name} 下得太慢`)))])
      .catch(e => { console.warn(e); setTimeout(() => delete this.arts[name], 4000); });
  }

  /** 用不着了：从显存里放掉。下次要用会重新取 */
  drop(name) { const a = this.ready[name]; delete this.ready[name]; delete this.arts[name]; for (const t of [a?.map, a?.face, a?.front, ...Object.values(a?.own ?? {}).flatMap(o => [o.map, o.geo])]) t?.dispose(); }

  /** 还没进屋就先下第一眼要用的那张 */
  prepare(slim) { this.art(SPOTS[this.want(0, slim)].art); }

  /** 每个顶点跟着什么动：头带动多少，哪几条骨头各带动多少。头是一整块（从头中间出发、脖子以上走得到的地方），往下在肩颈那一段慢慢减到 0，
      所以头歪过去，脸和发髻不会被拉长，也扯不到旁边举着的手。每张图只算一次 */
  bind(s, R, solid) {
    const { widthSegments, heightSegments } = this.geo.parameters, g = new Sheet(widthSegments, heightSegments, R, solid), { c, r, neck, drop = .22, fall } = s.head, tall = Math.hypot(c[0] - neck[0], c[1] - neck[1]);
    const above = i => ((g.x[i] - neck[0]) * (c[0] - neck[0]) + (g.y[i] - neck[1]) * (c[1] - neck[1])) / tall;                       // 顺着脖子往头顶的方向，高出脖子多少
    const side = i => Math.abs((g.x[i] - c[0]) * (c[1] - neck[1]) - (g.y[i] - c[1]) * (c[0] - neck[0])) / tall / r[0];                      // 往两边偏出去多少，头的半宽是 1
    const list = s.bones.map((b, i) => { const f = chain(b.ear ? [b.pts[0].map((v, k) => v + (v - b.pts[1][k]) * .5), b.pts[1]] : b.pts), at = Array.from({ length: g.N }, (_, i) => f(g.x[i], g.y[i])); const tail = !i && !s.tail; return { b: { ...b, tail }, at, limb: tail || b.wave ? at.map(([d], i) => g.on[i] && d < (b.core ?? b.r * .8)) : null }; });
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

  /** 摆成这张画的样子 */
  wear(a) {
    const s = this.spot = { ...SPOTS[this.name], ...ARTS[a.name] }, u = this.u, R = a.ratio;
    s.h *= s.tall ?? 1; this.mid = s.mid ?? R / 2;
    this.a = a;
    u.tMap.value = a.map; u.tFace.value = a.face; u.tFront.value = a.front;
    if (a.face) u.uBox.value.set(s.face[0] / R, s.face[1], s.face[2] / R, s.face[3]);
    u.uFace.value = a.face ? 1 : 0; u.uRatio.value = R; u.uFoot.value = s.foot;
    for (const k in a.own) { const m = this.parts[k], [x, y, w, h] = s[k].box; m.geometry = a.own[k].geo; m.material.uniforms.tPart.value = a.own[k].map; m.material.uniforms.uPart.value.set(x / R, y, w / R, h); }
  }

  /** 换个地方待。画要先下好 */
  go(name) {
    const s = SPOTS[name], a = this.ready[s.art];
    this.name = name;
    this.wear(a);
    this.u.uGround.value = s.open ? 1 : 0;
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(s.at[0], s.at[1] + s.h * (this.spot.foot - .5), s.at[2]), s.h * Math.hypot(1, a.ratio) + .4);
    this.mesh.material.depthTest = !s.open;
    this.joy = this.rub = this.wait = this.grin = this.away = this.flip = 0;
    this.smile = 5; this.waving = s.idle ? 5 : 3.4; this.bored = s.alt?.first ?? 10;
    this.lips = -1;
    this.fresh = true; this.leaving = false;
    for (const k in SPOTS) if ((SPOTS[k].like ?? k) === this.by) for (const a of [SPOTS[k].art, SPOTS[k].idle]) if (a) this.art(a, "low");   // 同一处还有另一个站位、另一种手势的，画也先下好：手机上是走到哪儿才下哪儿的，转过去要能马上看见她
  }

  /** 看不见她了：咕噜声停下，心情也放下 */
  quiet() { this.joy = this.rub = 0; if (this.purring) { this.purring = 0; this.onpurr?.(false); } }

  /** 有事情发生：换台 screen、鼠标指着墙上的画 card、靠近她的脸 near、点她 poke。这个地方在意的话，就换个姿势待一会儿 */
  notice(what) { const b = this.spot?.alt; if (b?.on.includes(what)) this.away = Math.max(this.away, b.stay); }

  /** 该摆哪个姿势。换的时候蹲一下、闭着眼，最低的那一刻换图，再弹起来 */
  turn(dt) {
    const s = SPOTS[this.name], b = s.alt;
    if (this.flip) {
      this.flip = Math.max(0, this.flip - dt / .24);
      if (this.flip < .5 && this.next) { this.wear(this.next); this.next = null; this.ears = .7; }
      return;
    }
    if (!b) return;
    this.away = Math.max(0, this.away - dt);
    if (s.idle) {
      if (this.away > 0) this.waving = 0; else if (this.joy > 0) this.waving = Math.max(this.waving, 1.6);           // 摸完再举一会儿，不会手一拿开就放下
      if (this.away > 0 || this.waving > 0) this.bored = Math.max(this.bored, 7);                                   // 换回 idle 至少待够七秒，才会自己再换
    }
    if (!this.calm && (this.bored -= dt) < 0) { this.bored = 9 + Math.random() * 9; if (s.idle && Math.random() < .5) this.waving = 4; else this.notice("bored"); }        // 没人理也会自己换换
    const to = (this.joy > 0 || this.shy > 0 ? b.pet : this.away > 0) ? b.art : s.idle && this.waving <= 0 ? s.idle : s.art;
    if (to === this.a.name) return;
    if (!this.ready[to]) { this.art(to); return; }
    if (this.calm) this.wear(this.ready[to]); else { this.next = this.ready[to]; this.flip = 1; this.dip = (ARTS[to].of ?? to) === (ARTS[this.a.name].of ?? this.a.name) ? .016 : .045; }   // 只换手的，轻轻一沉就够
  }

  /** 空闲时把别的立绘也下好，转过去、换姿势都不用等 */
  async warm() { for (const name of Object.keys(ARTS)) { await this.art(name, "low"); await new Promise(r => setTimeout(r, 200)); } }

  /** 点到的是不是她：头、身子，或者没点到 */
  touch(uv) {
    if (this.k < .9 || this.a.solid(uv.x, 1 - uv.y) < .5) return null;
    const { c, r } = this.spot.head, x = uv.x * this.a.ratio, y = 1 - uv.y;
    return y < c[1] + r[1] * .25 && Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1]) < 1.15 ? "head" : "body";
  }

  /** 点在搭在外面的手臂和袖子上：它们画在最前面，再近的东西也该让给她 */
  onArm(uv) { return this.k >= .9 && !!this.spot.front && this.a.arms(uv.x, 1 - uv.y) > .5; }

  poke() { this.hop = this.ears = 1; this.smile = 3.2; this.waving = 2.4; this.notice("poke"); this.temper.poke(); }

  /** 在头上蹭：d 是移动了多少像素 */
  stroke(d) { this.rub = Math.min(260, this.rub + d); this.temper.stroke(); }

  say(text) { if (!this.mute) this.onsay?.(text, clamp(1.3 + text.length * .16, 1.8, 3.4)); }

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
    const show = env.on ? this.k * Math.max(0, 1 - env.hide * 1.8) : 0;
    u.uShow.value = show;
    u.uTime.value = t;
    m.visible = show > .002 && this.seen(env.cam);
    this.shade.visible = m.visible && !!s.shade;
    this.glass.visible = m.visible && !!s.open;
    this.arms.visible = m.visible && !!s.front;
    if (!m.visible) { for (const k in this.parts) this.parts[k].visible = false; this.quiet(); return; }
    this.turn(dt);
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
    if (!this.k) this.pop = !this.calm && this.seen(cam);  // 就在眼前出现才要特效
    this.k = this.pop ? Math.min(1, this.k + dt / .46) : 1;
    if (this.k < 1 || !this.fresh) return;
    this.fresh = false;
    if (this.pop) this.burst(22);
    if (this.news) { this.met = true; this.temper.told.add(this.temper.at = this.by); this.say(this.news); this.news = null; }
    else if (!this.met && this.seen(cam)) { this.met = true; this.temper.greet(); }
  }

  /** 从外面回来了。text 是进门说的话，不写就当没出去过 */
  back(text = null) { this.out = false; this.k = 0; this.fresh = !!text || !this.met; this.news = text; this.temper.tick = Date.now(); if (text) this.hop = this.ears = 1; }

  /** 心情和表情。像动画那样一格一格换：睁眼、半闭、闭上，中间不渐变 */
  feel(t, dt, { flash }) {
    const u = this.u, less = (k, v) => { this[k] = Math.max(0, this[k] - v * dt); };
    less("rub", 130); less("joy", 1); less("shy", 1); less("smile", 1); less("waving", 1); less("hop", 2.6); less("ears", 2.2);
    const happy = this.joy > 0 ? 1 : 0;
    if (happy !== (this.purring ?? 0)) { this.purring = happy; this.onpurr?.(!!happy && this.fond); }
    if (happy && this.fond && !this.calm && (this.heart -= dt) < 0) { this.heart = .34; this.float("heart", { size: .062, life: 1.5, colors: ["#ff9fd0"] }); }
    if (this.spot.asleep && !this.calm && (this.zz -= dt) < 0) { this.zz = 2.3; this.float("z", { size: .052, life: 3, colors: ["#d6caff"] }); }
    if (t > this.blinkAt) { this.shut = t; this.blinkAt = t + (Math.random() < .18 ? .34 : 2.2 + Math.random() * 3.8); } // 隔几秒一次，偶尔连着两次
    if (flash > .55 && !this.scared) { this.scared = true; this.ears = 1; this.shut = t; } else if (flash < .1) this.scared = false;       // 打雷
    if (Math.random() < dt * .10) this.ears = Math.max(this.ears, .6);
    this.grin = clamp(this.grin + (happy ? dt : -dt) * 12, 0, 1);
    this.glad += ((this.fond ? .35 + happy * .65 : 0) - this.glad) * (1 - Math.exp(-dt * 3));
    if (!this.a.face) return;
    const q = this.calm ? 9 : t - this.shut, shut = q < .11 || this.flip > 0;
    u.uEyes.value = this.grin > .5 ? 1 : shut ? 0 : -1;
    // 没事的时候抿成小猫嘴，趁眨眼闭上的那一下换；要笑就马上笑
    if (this.shy <= 0 && (this.smile > 0 || this.hot || happy)) this.lips = -1;
    else if (this.lips < 0) { if (this.calm || shut) this.lips = 2; else if (q > .6) this.shut = t; }
    u.uLips.value = this.lips;
  }

  /** 看哪儿：鼠标在动就看鼠标，停一会儿就回来看你，偶尔往旁边瞟一眼 */
  gaze(dt, { cam, mx, my }) {
    const s = this.spot, { c } = s.head, p = this.spotAt(c[0], c[1] + s.head.r[1] * .4).project(cam), go = (k, to, v) => { this[k] += (to - this[k]) * (1 - Math.exp(-dt * v)); };
    if (mx !== this.px || my !== this.py) { this.px = mx; this.py = my; this.idle = 0; if (Math.hypot((mx - p.x) * innerWidth / innerHeight, my - p.y) < .42) this.notice("near"); }
    this.idle += dt;
    let x = 0, y = 0;
    if (this.idle < 3 && !s.asleep) { x = clamp((mx - p.x) * 1.5, -1, 1); y = clamp((my - p.y) * 1.5, -1, 1); }
    else if ((this.glance -= dt) < 0) { if (this.glance < -.7) this.glance = 2.5 + Math.random() * 4; else { x = this.side; y = .1; } }
    else if (this.glance > 2) this.side = Math.random() < .5 ? -.8 : .8;
    if (this.calm || s.asleep) x = y = 0;
    let [hx, hy] = [x, y];
    if (this.shy > 0 && !this.calm) { this.flee ||= mx < p.x ? 1 : -1; hx = this.flee * 1.5; hy = -.9; x = -this.flee; } else this.flee = 0;  // 怕生：头往旁边躲，眼睛还盯着那只手
    go("gx", x, 16); go("gy", y, 16); go("hx", hx, this.shy > 0 ? 14 : 5); go("hy", hy, 5);
    this.u.uLook.value.set(this.gx * (s.look ?? 0) / this.a.ratio, -this.gy * (s.look ?? 0) * .6);
  }

  /** 动作：全在网格上现算 */
  pose(t, dt, env) {
    const s = this.spot, R = this.a.ratio, H = s.head, duck = Math.sin(this.flip * Math.PI) * this.dip, live = this.calm ? 0 : 1, awake = s.asleep ? 0 : live, joy = this.grin, [ba, bw] = s.breath ?? [.0036, 1.75];
    // 只有趴着的时候跟着歌点头（nod）
    const air = t => Math.sin(t * bw) * ba * 1.6 * live, breath = air(t), sway = Math.sin(t * .9) * (this.rock += ((s.rock ?? .003) - this.rock) * (1 - Math.exp(-dt * 1.5))) * awake, nod = s.front ? env.beat * .007 * live : 0, jump = this.hop > 0 ? Math.sin((1 - this.hop) * Math.PI) * .012 * live : 0;
    const nod1 = s.nod ?? 1, tilt = this.hx * .055 * nod1 + (Math.sin(t * .62) * .020 + joy * Math.sin(t * 5) * .010) * awake, ct = Math.cos(tilt), st = Math.sin(tilt), ears = (Math.sin(this.ears * 19) * .010 * this.ears * live) + joy * .010 + Math.min(1, this.shy * 4) * .016 * live, hand = Math.min(1, this.waving * 1.5);
    const pos = this.geo.attributes.position, back = s.behind ?? 1, rest = this.a.rest;
    let X = 0, Y = 0;
    const move = v => { // 身子上的一点现在在哪儿
      let { x, y } = v;
      for (const [b, w, p] of v.b) {
        if (b.ear) { const q = ears * b.turn * w, X = x - b.pts[0][0], Y = y - b.pts[0][1]; x += X * (Math.cos(q) - 1) - Y * Math.sin(q); y += X * Math.sin(q) + Y * (Math.cos(q) - 1); continue; }
        if (b.arm) { y += v.up * (breath - air(t - b.arm)) * p * w; continue; }
        const a = (b.amp * Math.sin(t * b.w - p * b.lag + (b.ph ?? 0)) * live * (b.wave ? hand : b.tail ? 1 + this.glad : 1)) * p ** (b.pow ?? 1.4) * w;
        x += b.dir[0] * a; y += b.dir[1] * a;
      }
      if (v.hw > 0) { // 头整块跟着鼠标偏一点、歪一点，脸上哪儿都不拉扯
        const dx = x - H.neck[0], dy = y - H.neck[1];
        x += (dx * ct - dy * st - dx + this.hx * .010 * nod1) * v.hw;
        y += (dx * st + dy * ct - dy - this.hy * .005 + nod + joy * .006) * v.hw;
      }
      y -= v.up * breath + jump * Math.min(1, v.up * 4);
      x += v.up * v.up * sway + (x - this.mid) * duck * .35;
      y += Math.max(0, s.foot - y) * duck;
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
          if (much) { const q = T.amp * Math.sin(t * T.w - much * T.lag) * live * (1 + this.glad) * much ** T.pow; a += T.dir[0] * q; b += T.dir[1] * q; }
          this.put(v3, (a + dx - this.mid) * s.h, (s.foot - b - dy) * s.h, 0, back);
          P.setXYZ(i++, v3.x, v3.y, v3.z);
        }
      }
      P.needsUpdate = true;
    }
    if (!this.glass.visible) return;
    const { position: P, uv: U } = this.glass.geometry.attributes;
    for (let i = 0; i < P.count; i++) {
      const x = i % 9 / 8, y = Math.floor(i / 9) / 4 * .20;    // 从鞋底往下铺，照着鞋底往上那一截取色；起点藏在鞋底后面，中间不留缝
      this.put(v3, (x * R - this.mid) * s.h, (.007 - y) * s.h);
      P.setXYZ(i, v3.x, v3.y, v3.z);
      U.setXY(i, x, 1.007 - s.foot + y);
    }
    P.needsUpdate = U.needsUpdate = true;
  }
}

// 拆开来动的身子。每个零件是一块硬纸板，只转、只挪，从不拉伸；头发、尾巴、飘带顺着自己的骨头弯，长短宽窄都不变。
// 所有零件从后到前叠成一张透明的图，neko.js 再把这张图立在屋里打光：描边光看的是叠好以后的轮廓，零件之间不会露出接缝。
// 零件在小图里的哪儿写在 neko-art.json，关节和骨头写在 neko-rigs.json，都由拆图的工具生成
import * as THREE from "three";
import { COMMON, MIX } from "./gl.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils, STEP = 1 / 120;

// ---- 一块纸板现在在哪儿：[cos, sin, x, y]
/** 绕 p 转 a，再挪 x、y */
const turn = (p, a, x = 0, y = 0) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, p[0] - c * p[0] + s * p[1] + x, p[1] - s * p[0] - c * p[1] + y]; };
/** 先按 b 动，再跟着 a 动 */
const join = ([c, s, x, y], [C, S, X, Y]) => [c * C - s * S, s * C + c * S, c * X - s * Y + x, s * X + c * Y + y];
const at = ([c, s, x, y], X, Y) => [c * X - s * Y + x, s * X + c * Y + y];
const undo = ([c, s, x, y], X, Y) => [c * (X - x) + s * (Y - y), c * (Y - y) - s * (X - x)];
const angle = m => Math.atan2(m[1], m[0]);

/** 零件接在哪儿，转身、低头的时候挪多少（图高为 1）：离脸近的挪得多，在后面的往反方向挪，看着就像转过去了。名字开头对上哪条算哪条。
    写了四个数的，后两个是根上挪多少，越往梢上挪得越多。前发（HAIR）不看这里的数，见 field */
const KIND = [
  [/^face$/, "head", .0078, .0062], [/^(bang|side|top|phones|pin|pend|ahoge)/, "head", 0, 0], [/^lock/, "head", .0040, .0028, .0020, .0018],
  [/^(skin|head)/, "head", .0018, .0028], [/^ear/, "head", -.0012, .0012], [/^bun/, "head", -.0030, -.0004], [/^hair/, "head", -.0036, -.0014],
  [/^quilt/, "ground", 0, 0], [/^(leg|shoe)/, "leg", 0, 0], [/^(tail|puff)/, "hip", -.0040, 0], [/^(bow|sash)/, "hip", .0030, 0], [/^rib/, "hip", .0024, 0], [/^(skirt|frill|over)/, "hip", .0008, 0],
  [/^jabot/, "cape", .0036, 0], [/^cape/, "cape", .0018, 0], [/^bodice/, "chest", .0012, 0], [/^(hand|book|hold|wave)/, "arm", .0036, 0], [/^arm/, "arm", .0006, 0], [/^neck/, "neck", .0012, .0006],
];

/** 每种零件怎么晃，数的意思见 Strand。长的软、慢，短的硬、快；挂坠最活；衣服只跟着人走 */
const SWING = [
  [/^(tail|puff)/, { amp: .018, w: 1.05, hang: 0, grow: 1.34, k: 5, drag: .35, max: .22, give: .9 }],
  [/^hair._in/, { amp: .004, w: .87, k: 4.7, soft: .34, give: .25 }], [/^hair._[c-z]/, { amp: .009, w: 1.23, hang: .3, k: 6.2, soft: .30, max: .20 }], [/^hair/, { amp: .006, w: 1.05, k: 5.6, soft: .32, give: .7 }],
  [/^lock/, { amp: .006, w: 1.13, hang: .7, k: 6.8, soft: .30, max: .20 }], [/^side/, { amp: .0035, w: 1.16, hang: .34, drag: .34, k: 8.4, soft: .38 }], [/^bang/, { amp: .003, w: 1.18, hang: .20, drag: .26, k: 10, soft: .40 }],
  [/^ahoge/, { amp: .012, w: 1.7, hang: 0, drag: .9, k: 9.5, soft: .16, max: .42, give: 2.4 }], [/^ear/, { stiff: true }], [/^wave/, {}], [/^bun/, { stiff: true, amp: .002, w: 1.35, hang: .10, drag: .22, k: 10, soft: .30 }],
  [/^pend/, { stiff: true, amp: .010, w: 1.52, hang: .95, drag: 1.35, k: 7.8, soft: .11, max: .55, give: 3 }], [/^jabot/, { stiff: true, amp: .003, w: 1.1, hang: .5, drag: .4, k: 7.5, soft: .32 }],
  [/^skirt/, { stiff: true, amp: .0016, w: .8, hang: .4, drag: .26, k: 5.6, soft: .32 }], [/^frill/, { on: "skirt", stiff: true, amp: .0014, w: 1.05, hang: 0, drag: .12, k: 5.4, soft: .28 }], [/^over/, { on: "skirt", stiff: true, amp: .0010, w: .95, hang: 0, drag: .09, k: 6.4, soft: .32 }],
  [/^rib/, { amp: .004, w: 1.03, hang: .4, drag: .45, k: 5.8, soft: .30, give: .7 }],
];

/** 前发：刘海、鬓发、头顶，还有架在上面的耳机，整片一起转。发夹、挂坠、呆毛钉在上面，跟着扎根的那一点走 */
const HAIR = /^(bang|side|top|phones)/, STUCK = /^(pin|pend|ahoge)/;

const JOINTS = ["ground", "leg", "hip", "chest", "cape", "arm", "neck", "head"];

/** 身子怎么跟着头走：头先动，肩膀慢半拍跟上，重心往另一边让。没事的时候隔几秒换个舒服的姿势，换过去就停住，不来回晃 */
export class Poise {
  constructor() { this.s = {}; this.wait = 1.2; this.rest = { tilt: 0, yaw: 0, pitch: 0, shift: 0 }; }

  /** 弹簧：w 多快，z 多稳（小于 1 会稍微过头一点再回来） */
  to(k, x, w, z, dt) {
    const s = (this.s[k] ??= { x, v: 0 });
    for (let left = Math.min(dt, .1); left > 1e-6; left -= STEP) { const h = Math.min(left, STEP); s.v += (w * w * (x - s.x) - 2 * z * w * s.v) * h; s.x += s.v * h; }
    return s.x;
  }

  /** 换个姿势：头歪向哪边、脸朝哪边、重心放在哪条腿上 */
  shift() {
    const { rest: r } = this, side = Math.random() < .68 ? -Math.sign(r.tilt || Math.random() - .5) : Math.sign(r.tilt || 1), calm = Math.random() < .3;
    this.wait = 2.8 + Math.random() * 4.6;
    r.tilt = side * (calm ? .006 : .014 + Math.random() * .030); r.yaw = calm ? 0 : (Math.random() - .5) * .9; r.pitch = -.18 + Math.random() * .5;
    if (Math.random() < .45) r.shift = -side * (.0015 + Math.random() * .0035);
  }

  /** 吸气快、呼气慢，中间稍微停一停：0 到 1 */
  air(t, w) { const q = ((t * w / (Math.PI * 2)) % 1 + 1) % 1, e = k => k * k * (3 - 2 * k); return q < .38 ? e(q / .38) : q < .46 ? 1 : 1 - e((q - .46) / .54); }

  /** hx、hy 头跟着看向哪边；g 正做着的小动作；amp、w 呼吸的幅度和快慢；give 头动得比平常少几成；joy 被摸得开心；low 睡着了头沉下去 */
  step(t, dt, { hx, hy, g, amp, w, give, joy, low, shy, live, breathe = live }) {
    const { rest: r } = this, busy = Math.abs(hx) + Math.abs(hy) > .25 || joy > .1 || shy > 0;
    if (live && !busy && (this.wait -= dt) < 0) this.shift();
    const k = live * (busy ? .35 : 1), gt = g.tilt * live, gy = g.turn / .0085 * .7 * live, gp = g.nod / .0085 * .8 * live;
    const tilt = this.to("tilt", (r.tilt * k + hx * .034 + low * .05) * give, 7.2, .80, dt) + gt + joy * Math.sin(t * 5) * .012 * live + Math.sin(t * .83) * .0022 * live;
    const yaw = this.to("yaw", (r.yaw * k + hx * .95) * lerp(give, 1, .5), 8.5, .82, dt) + gy + Math.sin(t * .57 + 1) * .05 * live;
    const pitch = this.to("pitch", (r.pitch * k - hy * .75 + joy * .35 + low * 1.5) * lerp(give, 1, .5), 8.5, .82, dt) + clamp(gp, -1.6, 2);
    return this.settle(tilt, yaw, pitch, { r, k, t, w, amp, dt, breathe });
  }

  /** 头定了，身子再跟。转头、低头都有上限：转多了五官会挤到一边 */
  settle(tilt, yaw, pitch, { r, k, t, w, amp, dt, breathe }) {
    const soft = (x, m) => m * Math.tanh(x / m);
    tilt = soft(tilt, .092); yaw = soft(yaw, .85); pitch = pitch > 0 ? soft(pitch, 1.05) : soft(pitch, .7);
    const lean = this.to("lean", tilt * .22 + yaw * .004, 4.6, .82, dt), shift = this.to("shift", r.shift * k - tilt * .030, 3.2, .92, dt), twist = this.to("twist", yaw * .34, 4.2, .86, dt);
    const chest = this.air(t, w) * amp * breathe, late = this.air(t - .17, w) * amp * breathe, head = this.air(t - .26, w) * amp * .45 * breathe;
    return { tilt, yaw, pitch, lean, shift, twist, chest, late, head };
  }
}

/** 会晃的零件。三节弹簧一节带一节，梢总是慢半拍。
    pts 从根到梢；amp 没风的时候自己晃几弧度，w 晃多快，ph 错开多少；k 弹簧多硬，soft 停得多快；hang 头歪了它往下垂几成（1 是一直垂直）；
    drag 根动得快的时候拖在后面多少；grow 梢比根多晃几成；stiff 不弯，整块绕着根转；max 最多歪几弧度；tie 最多比扎根的地方多歪几弧度；give 用手一拨动得多厉害，1 是一般的头发 */
class Strand {
  constructor({ pts, amp = .012, w = 1.1, ph = 0, k = 7, soft = .42, hang = .75, drag = .55, grow = 1.22, stiff = false, max = .16, give = 1, tie = 9 }) {
    Object.assign(this, { amp, w, ph, k, soft, hang, drag, grow, stiff, max, give, tie });
    const long = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), all = long.reduce((a, b) => a + b, 0) || 1, N = this.N = stiff ? 1 : 12;
    this.c = Array.from({ length: N + 1 }, (_, n) => { let d = n / N * all, i = 0; while (i < long.length - 1 && d > long[i]) d -= long[i++]; const f = long[i] ? d / long[i] : 0; return [lerp(pts[i][0], pts[i + 1]?.[0] ?? pts[i][0], f), lerp(pts[i][1], pts[i + 1]?.[1] ?? pts[i][1], f)]; });
    this.q = this.c.map(p => [...p]); this.f = new Float32Array(N + 1);
    this.a = [0, 0, 0]; this.v = [0, 0, 0]; this.last = null; this.rest = 0;
  }

  /** 每个顶点归骨头的哪一段管。抹匀几遍，弯的内侧才没有急转 */
  bind(dots, cols) {
    if (this.stiff) return dots.map(([x, y]) => [x, y, 0]);
    const { c, N } = this;
    let u = dots.map(([x, y]) => { let best = 9, at = 0; for (let i = 0; i < N; i++) { const [ax, ay] = c[i], bx = c[i + 1][0] - ax, by = c[i + 1][1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1), 0, 1), d = Math.hypot(x - ax - bx * t, y - ay - by * t); if (d < best) { best = d; at = i + t; } } return at; });
    for (let k = 0; k < 6; k++) { const o = u.slice(); u = o.map((v, i) => { const x = i % cols, near = [o[i - cols] ?? v, o[i + cols] ?? v, x ? o[i - 1] : v, x < cols - 1 ? o[i + 1] : v]; return (v * 2 + near[0] + near[1] + near[2] + near[3]) / 6; }); }
    return dots.map(([x, y], i) => [x, y, u[i]]);
  }

  /** J 是根接着的那块。live 是 0 的时候一动不动 */
  step(t, dt, J, live) {
    const { a, v, k, soft } = this, A = angle(J), [x] = at(J, ...this.c[0]), vx = this.last === null || !dt ? 0 : clamp((x - this.last) / dt, -.5, .5);
    this.last = x; this.root = A;
    if (!live) { a.fill(A); v.fill(0); return; }
    const pull = A * (1 - this.hang) + clamp(vx * this.drag, -.09, .09) + this.amp * (Math.sin(t * this.w + this.ph) + .35 * Math.sin(t * this.w * 2.3 + this.ph * 1.7));
    for (let left = Math.min(dt, .1); left > 1e-6; left -= STEP) {
      const h = Math.min(left, STEP);
      for (let i = 0; i < 3; i++) { const w = k * (1 - i * .13), to = i ? a[i - 1] * this.grow : pull; v[i] += (w * w * (to - a[i]) - 2 * soft * w * v[i]) * h; const n = a[i] + v[i] * h; a[i] = clamp(n, Math.max(-this.max, A - this.tie), Math.min(this.max, A + this.tie)); if (a[i] !== n) v[i] *= -.3; }
    }
  }

  /** 手从旁边划过去，带它一把。x、y 是手在哪儿，vx、vy 划得多快（图高每秒），r 手有多宽。返回带动了几成 */
  brush(x, y, vx, vy, r, dt) {
    const { q, v, N, stiff, give } = this, [ex, ey] = stiff ? [this.c[1][0] - this.c[0][0], this.c[1][1] - this.c[0][1]] : [0, 0];
    let best = r, at = -1, dx = 0, dy = 0;
    for (let i = 0; i < N; i++) {
      const [ax, ay] = q[i], bx = stiff ? ex : q[i + 1][0] - ax, by = stiff ? ey : q[i + 1][1] - ay, l = bx * bx + by * by || 1e-9, t = clamp(((x - ax) * bx + (y - ay) * by) / l, 0, 1), d = Math.hypot(x - ax - bx * t, y - ay - by * t);
      if (d < best) { best = d; at = (i + t) / N; const m = Math.sqrt(l); dx = bx / m; dy = by / m; }
    }
    if (at < .06) return 0;                      // 没碰着，或者碰在根上，拨不动
    const near = 1 - best / r, k = near * near * give, push = clamp((dx * vy - dy * vx) * 30, -9, 9) * k;
    for (let i = 0; i < 3; i++) v[i] += push * smoothstep(at * 3 + .6, i, i + 1) * (.6 + .4 * i) * dt * 9.6;
    return k;
  }

  /** 骨头现在弯成什么样 */
  bend(J) {
    const { c, q, f, a, N } = this, nodes = [this.root, a[0], a[1], a[2]];
    if (this.stiff) { f.fill(a[0]); q[0] = at(J, ...c[0]); q[1] = q[0]; return; }
    for (let i = 0; i <= N; i++) { const s = i / N * 3, n = Math.min(2, Math.floor(s)), e = s - n; f[i] = lerp(nodes[n], nodes[n + 1], e * e * (3 - 2 * e)); }
    q[0] = at(J, ...c[0]);
    for (let i = 0; i < N; i++) { const m = (f[i] + f[i + 1]) / 2, x = c[i + 1][0] - c[i][0], y = c[i + 1][1] - c[i][1], C = Math.cos(m), S = Math.sin(m); q[i + 1] = [q[i][0] + C * x - S * y, q[i][1] + S * x + C * y]; }
  }

  /** 骨头上 u 那一点带着的一块纸板：别的零件可以接在这儿 */
  frame(u) {
    const { c, q, f, N } = this, i = Math.min(N - 1, Math.floor(u)), e = this.stiff ? 0 : u - i, F = lerp(f[i], f[i + 1], e), C = Math.cos(F), S = Math.sin(F), X = lerp(c[i][0], c[i + 1][0], e), Y = lerp(c[i][1], c[i + 1][1], e);
    return [C, S, lerp(q[i][0], q[i + 1][0], e) - C * X + S * Y, lerp(q[i][1], q[i + 1][1], e) - S * X - C * Y];
  }
}

const VERT = /* glsl */ `
precision highp float;
uniform vec4 uView;
in vec2 position; in vec4 uv; in float a;
out vec4 vUv; out float vA;
void main() { vUv = uv; vA = a; vec2 p = (position - uView.xy) / uView.zw; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const FRAG = COMMON + /* glsl */ `
uniform sampler2D tMap, tFace;
in vec4 vUv; in float vA; out vec4 o;
vec4 four(sampler2D t, vec2 uv, vec2 a, vec2 b) { return .25 * (textureGrad(t, uv + a * .125 + b * .375, a * .5, b * .5) + textureGrad(t, uv - a * .125 - b * .375, a * .5, b * .5) + textureGrad(t, uv + a * .375 - b * .125, a * .5, b * .5) + textureGrad(t, uv - a * .375 + b * .125, a * .5, b * .5)); }
void main() {
  vec2 a = dFdx(vUv.xy), b = dFdy(vUv.xy);
  if (vA > 1.5) o = four(tFace, vUv.xy, a, b);      // 五官：拼好的一小张
  else o = four(tMap, vUv.xy, a, b) * vA;
}`;

/** 画布比立绘宽一圈，头发甩出去才不会被切掉：[左, 上, 右, 下] 各留多少（图高为 1） */
const PAD = [.07, .05, .07, .012];

export class Doll {
  /** data：neko-art.json 里的那一条；sheet：零件拼成的小图；rig：neko-spots.js 里的 doll；face：表情盖在哪儿；head：头在哪儿、多大 */
  constructor(data, sheet, rig, face, head) {
    const [W, H] = data.sheet, tall = data.size[1], wide = data.size[0] / tall, pos = [], uv = [], alpha = [], index = [];
    this.rig = rig; this.data = data; this.head = head;
    const pad = PAD.map((v, i) => Math.max(v, rig.pad?.[i] ?? 0));      // 手伸得远的，那一边多留
    this.view = [-pad[0], -pad[1], wide + pad[0] + pad[2], 1 + pad[1] + pad[3]];
    const add = (nx, ny, f) => {      // 铺一块网格，f(横, 竖) 给出 [x, y, 小图里的 u, v, 蒙版的 u, v, 透明度]
      const from = pos.length / 2, dots = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const [x, y, u, v, mu = -1, mv = -1, a = 1] = f(i / nx, j / ny), n = from + j * (nx + 1) + i;
        pos.push(x, y); uv.push(u, v, mu, mv); alpha.push(a); dots.push([x, y]);
        if (i < nx && j < ny) index.push(n, n + nx + 1, n + 1, n + 1, n + nx + 1, n + nx + 2);
      }
      return { from, dots };
    };
    const put = ([full, sx, sy, w, h, x, y], n) => {
      const [set, name] = full.includes(":") ? full.split(":") : [null, full];
      const [, on, dx, dy, rx = dx, ry = dy] = KIND.find(([k]) => k.test(name)), own = rig.parts?.[full], swing = SWING.find(([k]) => k.test(name))?.[1], r = { on, ...swing, ph: n * 1.7, ...(Array.isArray(own) ? { pts: own } : own) };
      if (swing?.w && !own?.w) r.w = swing.w * (1 + .10 * Math.sin(n * 2.4));       // 快慢错开一点，才不会一起晃
      const joint = rig.joints[name], arm = set ? own?.raise?.a : joint && Object.values(rig.sets ?? {}).some(q => q.hide?.includes(name));      // 换着用的手臂；平时的手臂，写了肩膀在哪儿的
      if (/^(side|bang)/.test(name) && r.pts) { r.tie = .0105 / r.pts.slice(1).reduce((l, p, i) => l + Math.hypot(p[0] - r.pts[i][0], p[1] - r.pts[i][1]), .02); r.give = .55; }      // 贴着脸的头发：底下只垫了一点点皮肤，梢上最多甩开这么远，再多就露馅了
      const soft = r.pts ? new Strand(r) : null, [nx, ny] = soft && !soft.stiff ? [clamp(Math.ceil(w / 26), 2, 12), clamp(Math.ceil(h / 20), 4, 30)] : arm ? [12, 20] : HAIR.test(name) ? [10, 10] : [1, 1];
      const inner = /^ear/.test(name) && r.pts ? r.corner ?? this.inner(name, r.pts[0], r.pts.at(-1)) : null;
      const { from, dots } = add(nx, ny, (i, j) => [(x + w * i) / tall, (y + h * j) / tall, (sx + w * i) / W, (sy + h * j) / H, -1, -1, set ? 0 : 1]);
      const flow = HAIR.test(name) ? dots.map(([X, Y]) => this.field(X, Y)) : null, hold = STUCK.test(name) ? this.field(...(name === "pin" ? [(x + w / 2) / tall, (y + h / 2) / tall] : r.pts?.[0] ?? [x / tall, y / tall])) : null;      // 每一点挪多少；钉在头发上的跟着那一点
      const far = arm && !set ? dots.map(([, Y]) => (Y - joint[1]) / ((y + h) / tall - joint[1])) : null;      // 平时那条袖子：每一点从肩到袖口走了几成
      return { name, full, set, far, inner, linked: !!joint, front: !!rig.front?.includes(name), raise: r.raise, on: r.on, flow, gear: name === "phones" || name === "puff" ? name : null, depth: hold ?? (r.on === on ? [rx, ry] : [0, 0]), more: r.on === on && soft && !soft.stiff ? [dx - rx, dy - ry] : null, soft, from, dots: soft ? soft.bind(dots, nx + 1) : dots, box: [x / tall, y / tall, w / tall, h / tall], src: [sx, sy, w, h] };
    };
    this.parts = [];
    const last = data.parts.map(p => p[0]).filter(k => /^(skin|head|top|side|bang)/.test(k)).at(-1), host = data.parts.find(p => /^(skin|head)/.test(p[0]));      // 五官画在刘海上面，只在脸和头发上看得见
    for (const [n, p] of data.parts.entries()) {
      this.parts.push(put(p, n));
      if (face && p[0] === last) { const [, sx, sy, w, h, x, y] = host, [fx, fy, fw, fh] = face.box; this.parts.push({ name: "face", on: "head", depth: KIND[0].slice(2), ...add(1, 1, (i, j) => [fx + fw * i, fy + fh * j, i, j, (sx + (fx + fw * i) * tall - x) / W, (sy + (fy + fh * j) * tall - y) / H, 2]) }); }
    }
    this.by = Object.fromEntries(this.parts.map(p => [p.full ?? p.name, p]));
    if (this.by.puff && this.by.tail) { this.by.puff.soft = this.by.tail.soft; this.by.puff.twin = true; }      // 炸毛的尾巴和平时那条共用一根骨头，甩得一模一样
    for (const p of this.parts) { p.host = JOINTS.includes(p.on) ? null : this.by[p.set ? `${p.set}:${p.on}` : p.on] ?? this.by[p.on]; p.a = p.set || p.gear ? 0 : 1; }      // 接在关节上，还是接在别的零件上
    this.gear = {};                              // 戴着的东西戴到几成了：phones 耳机，puff 尾巴炸毛（受惊那一下会冲过 1）
    this.set = null; this.was = null; this.q = 1;            // 现在用哪一套手臂，刚才是哪一套，换到几成了
    const lead = this.parts.findIndex(p => p.front);
    this.lead = lead < 0 ? null : index.findIndex(n => n >= this.parts[lead].from);      // 从这儿往后画的，都要搭在家具前面
    this.count = index.length;
    for (const p of this.parts) if (p.host?.soft) { const s = p.host.soft, [x, y] = p.soft ? p.soft.c[0] : p.dots[0]; p.hook = s.bind([[x, y]], 1)[0][2]; }      // 接在另一缕头发上：先记住接在哪一段
    const deep = p => (p.host ? 1 + deep(p.host) : 0);
    this.turns = this.parts.slice().sort((a, b) => deep(a) - deep(b));      // 先算别人要接着的
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 4)); g.setAttribute("a", new THREE.Float32BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(index);
    g.boundingSphere = new THREE.Sphere();
    this.u = { tMap: { value: sheet }, tFace: { value: null }, uView: { value: new THREE.Vector4(...this.view) } };
    const mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, ...MIX, depthTest: false, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    this.scene = new THREE.Scene().add(mesh); this.cam = new THREE.Camera();
    this.shape = this.outline(sheet.image, W, H);
    for (const [i, p] of this.parts.entries()) if (p.set && p.dots.length > 4) p.stub = this.stub(p, i);
    this.J = null;
  }

  /** 整片前发共用的位移：头顶挪得少，越往发梢、越靠脸中间挪得越多。按在头上的位置算，不按是哪一缕算：相邻两缕在交界处挪得一样多，一条发丝分在两块里也不会断开 */
  field(x, y) {
    const { c, r, neck } = this.head, l = Math.hypot(neck[0] - c[0], neck[1] - c[1]), ax = (neck[0] - c[0]) / l, ay = (neck[1] - c[1]) / l, X = x - c[0], Y = y - c[1];
    const down = smoothstep((X * ax + Y * ay) / r[1], -.75, .55), out = smoothstep(Math.abs(X * ay - Y * ax) / r[0], .25, .95);
    return [lerp(.0026, lerp(.0084, .0048, out), down), lerp(.0022, lerp(.0058, .0036, out), down)];
  }

  /** 耳朵绕哪一点转：根上靠头顶的那个角（拆图的工具量好写在 corner 里，没写就按根估一个）。绕根的中间转，那个角会从头发里翘出来，露出一道缺口 */
  inner(name, [x, y], [X, Y]) { const o = this.rig.parts[name === "earL" ? "earR" : "earL"], [ox, oy] = (o?.pts ?? o)?.[0] ?? this.head.c, dx = X - x, dy = Y - y, k = Math.sign(dx * (oy - y) - dy * (ox - x)) * .56; return [x - dy * k, y + dx * k]; }

  /** 手划过去，碰着的头发、尾巴、挂坠都带一把。只认看得见的。返回带动得最厉害的是谁 */
  brush(x, y, vx, vy, dt, r = .034) {
    let who = null, most = .12;
    for (const p of this.parts) if (p.soft && p.a > .5 && !p.twin && !/^(ear|wave)/.test(p.name)) { const k = p.soft.brush(x, y, vx, vy, r, dt); if (k > most) { most = k; who = p.name; } }
    return who;
  }

  /** 弹一下：呆毛、挂坠、尾巴。a 往哪边、多用力 */
  flick(name, a) { for (const p of this.parts) if (p.name === name && p.soft) for (let i = 0; i < 3; i++) p.soft.v[i] += a * (.5 + .5 * i); }

  /** 戴上、摘下，尾巴炸毛：k 是 0 到 1 */
  wear(name, k) {
    if (this.gear[name] === k) return;
    this.gear[name] = k;
    const A = this.geo.attributes.a, a = smoothstep(k, 0, name === "puff" ? .18 : .35);
    for (const p of this.parts) if (p.gear === name) { p.a = a; for (let i = 0; i < p.dots.length; i++) A.setX(p.from + i, a); }
    A.needsUpdate = true;
  }

  /** 换上来的手臂，哪些地方一转就不该看见（0 到 1）：绕手肘转的，是上臂，在肩到肘这条线背着小臂的一侧，由平时那条袖子的上半截顶上；绕肩膀转的整条都是自己的。
      还有平时藏在斗篷、蝴蝶结底下的，那儿没有画，露出来是一块断茬 */
  stub(p, i) {
    const { p: E } = p.raise, S = this.rig.joints[p.name], mid = p.dots.reduce((m, d) => [m[0] + d[0] / p.dots.length, m[1] + d[1] / p.dots.length], [0, 0]), above = this.parts.slice(i + 1).filter(q => q.src && !q.set);
    const [ux, uy] = S ? [E[0] - S[0], E[1] - S[1]] : [0, 0], l = Math.hypot(ux, uy), side = v => ((v[0] - E[0]) * uy - (v[1] - E[1]) * ux) / l, way = -Math.sign(side(mid));
    const under = ([x, y]) => above.some(q => { const [bx, by, bw, bh] = q.box, u = (x - bx) / bw, v = (y - by) / bh; return u > 0 && u < 1 && v > 0 && v < 1 && this.shape(q.src[0] + u * q.src[2], q.src[1] + v * q.src[3]) > .5; }) ? 1 : 0;
    return p.dots.map(d => { const u = l > .01 ? ((d[0] - S[0]) * ux + (d[1] - S[1]) * uy) / l / l : 9; return Math.max(under(d), u > 1 ? 0 : smoothstep(side(d) * way, -.004, .010) * smoothstep(u, -.3, .05) * (1 - smoothstep(u, .70, .95))); });      // 肘尖就在转轴上，转了也还在原地，不用淡
  }

  /** 每个零件的轮廓，缩到八分之一：点到哪儿就知道是哪个零件 */
  outline(image, W, H) {
    const w = W >> 3, h = H >> 3, x = Object.assign(document.createElement("canvas"), { width: w, height: h }).getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high"; x.drawImage(image, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    return (X, Y) => d[(clamp(Y >> 3, 0, h - 1) * w + clamp(X >> 3, 0, w - 1)) * 4 + 3] / 255;
  }

  /** 图上的一点落在哪个零件上，从最前面往后找。still：按摆好没动的样子算 */
  hit(x, y, still) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      if (!p.src || p.a < .5) continue;
      const [X, Y] = still || !p.m ? [x, y] : undo(p.m, x, y), [bx, by, bw, bh] = p.box, u = (X - bx) / bw, v = (Y - by) / bh;
      if (u > 0 && u < 1 && v > 0 && v < 1 && this.shape(p.src[0] + u * p.src[2], p.src[1] + v * p.src[3]) > .5) return p;
    }
    return null;
  }

  /** 画面上看到的一点，摆正以后在哪儿：头歪着、转着，点鼻子也认得准。name 是跟着哪个零件算 */
  level(name, x, y) { const m = this.by[name]?.m; return m ? undo(m, x, y) : [x, y]; }

  /** 换一套手臂：null 是平时那套。同一个身子，只有手臂换，头发、裙子接着晃 */
  dress(set, now) { if (set === this.set) return; this.was = this.set; this.set = set; this.q = now || this.rig.sets?.[set]?.palm && this.rig.sets[this.was]?.palm ? 1 : 0; this.calm = false; }      // 伸出去的手抓一把，只换手型，手臂不用重新抬

  /** 换手臂，不到半秒。上臂一直是平时那条袖子的上半截，连着肩膀不动；换的只是小臂，绕着手肘起落，靠肩的那一头一转就淡掉，不露断茬。
      举手：小臂从身侧抬上来，稍微过头一点再停稳，平时的下半截这时候收走；放下：小臂先垂下去，快到底了平时的下半截再露出来，盖实了小臂才淡掉。两边不会同时是半透明的 */
  swap(dt) {
    if (this.q === 1 && this.calm) return;
    this.q = Math.min(1, this.q + dt / .46);
    this.calm = this.q === 1;
    const { q } = this, { sets = {} } = this.rig, e = (a, b, v = q) => smoothstep(v, a, b), A = this.geo.attributes.a, wait = this.was ? .24 : 0;
    const rise = k => { const x = clamp(k, 0, 1) - 1; return 1 + 1.9 * x ** 3 + .9 * x ** 2; };
    for (const p of this.parts) {
      if (p.name === "face" || p.gear) continue;
      const on = p.set ? p.set === this.set : !sets[this.set]?.hide?.includes(p.name), had = p.set ? p.set === this.was : !sets[this.was]?.hide?.includes(p.name), stay = on && had;
      p.lift = !p.set || stay ? 0 : on ? 1 - rise((q - wait) / (1 - wait)) : had ? e(0, .52) : 0;         // 离抬到位还差几成
      let a = stay ? 1 : on ? (p.set ? e(wait, wait + .10) : e(.25, .33)) : had ? (p.set ? 1 - (p.linked ? e(.32, .43) : e(.29, .37)) : 1 - e(.05, .14)) : 0, at = null;      // 没写肩膀的，新旧两双手离得远，交接三四帧就完，不然像多出一双手
      if (p.far && !stay) {             // 平时的袖子：上半截一直在，下半截收走、露出来
        const cut = on ? lerp(.55, 1.3, e(.21, .33)) : had ? lerp(1.3, .55, e(.02, .15)) : .55;
        a = on ? e(0, .10) : (had ? 1 : e(0, .10)) * (1 - e(.80, 1));
        at = i => a * (1 - smoothstep(p.far[i], cut - .12, cut + .12));
      } else if (p.stub && p.lift > 0) { const k = e(0, .22, p.lift); at = i => a * (1 - k * p.stub[i]); }      // 换上来的手臂：断茬淡掉
      if (a === p.a && !at && !p.mixed) continue;
      p.a = a; p.mixed = !!at;
      for (let i = 0; i < p.dots.length; i++) A.setX(p.from + i, at ? at(i) : a);
      A.needsUpdate = true;
    }
  }

  /** 摆成这一刻的样子。m 里的角度是弧度，长度以图高为 1：tilt 头歪多少，yaw、pitch 脸朝旁边、朝下转几成；lean 上身歪多少，twist 上身转几成，shift 重心往旁边挪多少；
      chest、late、head 胸口、手臂、头被呼吸抬高多少；x、y 整个人挪多少（y 往上），dip 膝盖弯下去多少；ears 耳朵转多少，earL、earR 左右各自再转多少；live 是 0 就不自己晃；wag 尾巴甩几倍；fast 尾巴的钟；aim 伸出去的手绕着手肘再转多少 */
  pose(t, dt, m) {
    const { foot, waist, nape, chin } = this.rig.joints, P = this.geo.attributes.position, J = this.J = {}, tall = foot[1] - waist[1], go = (y, x = 0) => [1, 0, x, y];
    // 一节接一节：脚踩着不动，腿带着胯往旁边让，腰上面往回找平；头接在脖子上，只绕下巴转，从不单独平移
    const root = go(-m.y, m.x);
    J.ground = root;
    J.leg = join(root, turn(foot, m.shift / tall));
    J.hip = join(join(J.leg, turn(waist, -m.shift / tall * .8)), go(m.dip));
    J.chest = join(J.hip, turn(waist, m.lean, 0, -m.chest));
    J.cape = join(J.chest, go(-m.chest * .28));
    J.arm = join(J.hip, turn(waist, m.lean, 0, -m.late * 1.16));
    J.neck = join(J.chest, turn(nape, m.tilt * .30));
    J.head = join(J.chest, turn(chin, m.tilt, 0, m.chest - m.head));
    this.swap(dt);
    for (const p of this.turns) {
      if (!p.a) continue;
      const { host } = p, up = p.on === "head", [dx, dy] = p.depth; let base = host ? host.soft ? host.soft.frame(p.hook) : host.m : join(J[p.on], [1, 0, (up ? m.yaw : m.twist) * dx, up ? m.pitch * dy : 0]);
      const s = p.soft;
      const out = p.set && (p.set === this.set || p.set === this.was) ? (m.aim ?? 0) * (1 - Math.abs(p.lift)) : 0;      // 正往下放的那只手也还歪着，边放边正过来
      if (p.raise && (p.lift || out)) base = join(base, turn(p.raise.p, p.raise.a * p.lift + out));
      let j = p.from;
      if (s) {
        const tail = p.name === "tail", fat = p.twin ? .84 + .40 * this.gear.puff : 1;      // 炸毛：顺着骨头往两边鼓，刚冒出来时和平时一样粗
        if (p.twin) p.m = s.frame(0);
        else if (/^ear/.test(p.name)) { const k = /L$/.test(p.name) ? -1 : 1; base = join(base, turn(p.inner, (m.ears + ((k < 0 ? m.earL : m.earR) ?? 0)) * k)); s.last = null; s.root = angle(base); s.a.fill(s.root); }      // 耳朵听话，不归弹簧管
        else if (/^wave/.test(p.name)) { s.last = null; s.root = angle(base); s.a.fill(angle(base) + m.wave); }      // 举起来招手：弯在袖口里头那一截，手和手腕是一整块
        else if (tail) { s.amp0 ??= s.amp; s.amp = s.amp0 * m.wag; s.step(m.fast, dt, base, m.live); }
        else s.step(t, dt, base, m.live);
        if (!p.twin) { s.bend(base); p.m = s.frame(0); }
        const { c, q, f, N } = s, [mx, my] = p.more ? [m.yaw * p.more[0], m.pitch * p.more[1]] : [0, 0];
        let n = 0;
        for (const [x, y, u] of p.dots) {
          const i = Math.min(N - 1, Math.floor(u)), e = u - i, w = u / N, k = w * w * (3 - 2 * w), F = lerp(f[i], f[i + 1], e), C = Math.cos(F), S = Math.sin(F), dx = (x - lerp(c[i][0], c[i + 1][0], s.stiff ? 0 : e)) * fat, dy = (y - lerp(c[i][1], c[i + 1][1], s.stiff ? 0 : e)) * fat;
          const o = p.flow?.[n++], ox = o ? m.yaw * o[0] : mx * k, oy = o ? m.pitch * o[1] : my * k;
          P.setXY(j++, lerp(q[i][0], q[i + 1][0], e) + C * dx - S * dy + ox, lerp(q[i][1], q[i + 1][1], e) + S * dx + C * dy + oy);
        }
      } else {
        p.m = base;
        const swell = p.on === "ground" ? m.chest / tall : 0;           // 被子：下沿贴着床，越往上跟着呼吸起伏得越多
        const drop = p.gear === "phones" ? (1 - this.gear[p.gear]) ** 2 * -.07 : 0;      // 耳机从上面戴下来
        p.dots.forEach(([x, y], i) => { const [X, Y] = at(base, x, y), o = p.flow?.[i]; P.setXY(j++, X + (o ? m.yaw * o[0] : 0), Y - Math.max(0, foot[1] - y) * swell + (o ? m.pitch * o[1] : 0) + drop); });
      }
    }
    P.needsUpdate = true;
  }

  /** 叠成一张图 */
  paint(renderer, rt, face, front) {
    const old = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
    this.u.tFace.value = face;
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear();
    renderer.render(this.scene, this.cam);
    if (front) { this.geo.setDrawRange(this.lead, this.count - this.lead); renderer.setRenderTarget(front); renderer.clear(); renderer.render(this.scene, this.cam); this.geo.setDrawRange(0, Infinity); }      // 搭在前面的手臂再单独画一张
    renderer.setClearColor(old, oldA); renderer.setRenderTarget(null);
  }

  dispose() { this.geo.dispose(); this.scene.children[0].material.dispose(); }
}

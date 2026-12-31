// 泡面杯上现做的东西：能掀开的盖子、汤、筷子挑起来的面、溢出来的汤。杯子和筷子是底图里原来那两样，筷子借来自己动。
// 面有多软由一个数决定：泡了几成（1 是正好）。生的卷得硬、整块提起来，正好的一根根垂下去，坨了的又粗又断，把杯子胀满
import * as THREE from "three";
import { canvas, LIT, MIX, texOf, world } from "../../gl.js";
import spots from "../../spots.json";

const { clamp, lerp, smoothstep } = THREE.MathUtils, TAU = Math.PI * 2, V3 = (...a) => new THREE.Vector3(...a);
const [X, , Z] = spots.boxes.ramen, DESK = .7506, RIM = .8553, R = .0672;  // 杯子站在哪儿，桌面、杯口多高，盖子多大（米）
const FACE = .64;                          // 杯子朝镜头的那一面转过了多少；下面的坐标都按它来：x 向右，y 向上，z 朝镜头
const STICK = V3(.967, 0, .254), HOLD = .121; // 筷子朝哪边，挑起来以后离杯口多高
const STAND = RIM + .0055;                 // 筷子搁在杯口上的时候有多高
const CHOPS = 10;                          // 桌面那层 uMove 里没人用的一格：原来的筷子放进去收起来
const ease = u => u * u * (3 - 2 * u), part = (t, a, b) => ease(clamp((t - a) / (b - a), 0, 1));

/** 转一圈的形状都用这一种：首屏那份代码里本来就有它，不会因为多用一种而变大 */
const turned = (points, n) => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), n);

/** 固定的随机数：每次挑起来的面都长一个样 */
const dice = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---- 光：台灯在杯子正上方偏后，显示器在右边，霓虹在左后
const GLOW = LIT + /* glsl */ `
uniform vec3 cameraPosition; uniform float uLamp;
vec3 glow(vec3 a, vec3 n, float wet) {
  vec3 v = normalize(cameraPosition - vW), up = normalize(vec3(.05, .84, -.30)), tv = normalize(vec3(.86, .34, .10));
  vec3 base = vec3(.20, .17, .27) + vec3(1.05, .66, .40) * uLamp * (.18 + 1.05 * max(dot(n, up), 0.)) + vec3(.30, .27, .36) * max(dot(n, v), 0.) * .5;
  vec3 c = dimmed(a * base + vec3(1., .74, .46) * uLamp * wet * pow(max(dot(n, normalize(up + v)), 0.), 40.) * .9, vec3(uRoom));
  c += uTv * (a * max(dot(n, tv), 0.) * .22 + wet * pow(max(dot(n, normalize(tv + v)), 0.), 30.) * .22) + a * neonAt(vW) * uNeon * .05;
  return (c + a * window(n)) * uDim;
}
`;

// ---- 盖子：一张圆纸，背面是锡箔。捏着左前方的小舌头往右后方卷，uPeel 是卷开了几成
const TAB = .95;                           // 小舌头在哪个方向：正对镜头是 0，往左是正
const LID = GLOW + /* glsl */ `
uniform sampler2D tArt;
vec3 foil(vec2 p, float r) { // 锡箔：细细的拉丝，靠边一圈粘过的印子，最外面露一线红边
  float line = vnoise(vec2(dot(p, vec2(.8, .6)) * 14., dot(p, vec2(-.6, .8)) * 150.)), glue = smoothstep(.025, .0, abs(r - .90));
  return mix(vec3(.40, .40, .44) * (.72 + .5 * line) * (1. - .35 * glue), vec3(.42, .02, .025), smoothstep(.965, .975, r));
}
void main() {
  vec3 n = normalize(vN); bool top = dot(n, cameraPosition - vW) > 0.;
  float r = length(vUv - .5) * 2.5;
  vec3 a = top ? toLinear(texture(tArt, vUv).rgb) * .46 : foil(vUv, r);
  o = vec4(glow(a, top ? n : -n, top ? .10 : .5) * (1. - .22 * smoothstep(.93, 1., r) * step(r, 1.02)), 1.);
}`;
const lidMaterial = u => {
  const m = world(LID, u, { side: THREE.DoubleSide });
  m.vertexShader = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uPeel;
in vec3 position; in vec2 uv;
out vec3 vW, vN; out vec2 vUv;
void main() {
  float R = ${R.toFixed(4)}, r = length(position.xz); mat2 turn = mat2(${[Math.cos(TAB), Math.sin(TAB), -Math.sin(TAB), Math.cos(TAB)].map(v => v.toFixed(5))}); vec2 q = position.xz * turn;
  float s = q.y + R, k = max(uPeel, 1e-3) * 2.3 / (2. * R), a = k * s, drop = smoothstep(.955, 1., r / R) * (1. - uPeel);
  vec3 p = vec3(q.x, (1. - cos(a)) / k - drop * .0034, sin(a) / k - R), n = normalize(vec3(q.x / R * drop * 1.4, cos(a), -sin(a) + q.y / R * drop * 1.4));
  p.xz = turn * p.xz; n.xz = turn * n.xz;
  vec4 w = modelMatrix * vec4(p, 1.);
  vW = w.xyz; vN = mat3(modelMatrix) * n; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  return m;
};
/** 盖子上印的：和杯身一样的红圈回纹，中间一只爪印 */
function lidArt() {
  const S = 1024, c = canvas(S, S), x = c.getContext("2d"), m = S / 2, k = S / 2.5, RED = "#c9202b", GOLD = "#f0b23e", CREAM = "#fbf3e2"; // k：半径 1 是多少像素
  const disc = (r, f) => { x.fillStyle = f; x.beginPath(); x.arc(m, m, r * k, 0, TAU); x.fill(); };
  x.fillStyle = RED; x.fillRect(0, 0, S, S);           // 小舌头也是红的
  disc(.985, CREAM); disc(.93, RED); disc(.66, GOLD); disc(.645, CREAM);
  x.strokeStyle = GOLD; x.lineWidth = .026 * k; x.lineJoin = "miter";
  for (let i = 0; i < 18; i++) {                        // 回纹
    x.save(); x.translate(m, m); x.rotate(i * TAU / 18); x.translate(0, -.795 * k); x.scale(k, k); x.lineWidth = .026;
    x.beginPath(); for (const [j, [a, b]] of [[-.115, .085], [-.115, -.085], [.095, -.085], [.095, .055], [-.055, .055], [-.055, -.030], [.035, -.030], [.035, .005]].entries()) x[j ? "lineTo" : "moveTo"](a, b);
    x.stroke(); x.restore();
  }
  x.fillStyle = RED;
  const pad = (a, b, w, h, t = 0) => { x.beginPath(); x.ellipse(m + a * k, m + b * k, w * k, h * k, t, 0, TAU); x.fill(); };
  pad(0, .17, .25, .20); for (const [a, b, t] of [[-.33, -.05, -.45], [-.125, -.25, -.12], [.125, -.25, .12], [.33, -.05, .45]]) pad(a, b, .095, .135, t);
  return texOf(c, true);
}
function lidShape() {
  const g = turned(Array.from({ length: 15 }, (_, i) => [R * (1 - i / 14) + 1e-4, 0]), 84), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i); const r = Math.hypot(x, z), off = Math.abs(Math.atan2(-x, z) - TAB), k = r > R * .99 ? 1 + .15 * smoothstep(.17 - off, 0, .07) : 1; // 留一片小舌头，好捏着揭
    x *= k; z *= k; p.setXYZ(i, x, 0, z); uv.setXY(i, .5 + x / R / 2.5, .5 - z / R / 2.5);
  }
  return g;
}

// ---- 汤：平着的一层，和杯口内壁。原来汤面上印着筷子，筷子拿走以后要盖住
const SOUP = GLOW + /* glsl */ `
void main() {
  vec2 p = vUv - .5; float r = length(p) * 2., t = uTime * .12;
  vec3 a = mix(vec3(.22, .055, .010), vec3(.34, .10, .016), vnoise(p * 7. + t));
  float drop = 0.;                                      // 漂着的油花
  for (int i = 0; i < 2; i++) { float s = 5. + float(i) * 4.; vec2 q = p * s + float(i) * 3.7 + vec2(t, -t * .6), c = floor(q); float h = hash2(c), d = length(fract(q) - .5 - (hash22(c) - .5) * .4), w = .12 + .24 * h; drop = max(drop, step(.35, h) * smoothstep(w, w * .7, d) * (.25 + .75 * smoothstep(w * .3, w, d))); }
  vec3 n = normalize(vec3((vnoise(p * 11. + t * 3.) - .5) * .16, 1., (vnoise(p * 11. + 9. - t * 3.) - .5) * .16));
  o = vec4(glow(mix(a, vec3(.62, .25, .035), drop * .8), n, .5) * mix(1., .55, smoothstep(.82, 1., r)), 1.);
}`;
const LIP = GLOW + "void main() { vec3 n = normalize(vN); float deep = smoothstep(.0205, .004, vUv.y); o = vec4(glow(vec3(.80, .77, .76) * (1. - .55 * deep), n, .25), 1.); }";
// 溢出来的：顺着杯子外壁往下淌的几道，和桌上的一摊。uSpill 是流到了哪儿
const DRIP = GLOW + /* glsl */ `
uniform float uSpill;
void main() {
  float a = vUv.x * 26., s = 0., d = 1. - vUv.y;
  for (int i = -1; i <= 1; i++) { float c = floor(a) + float(i), h = hash1(mod(c, 26.) + 3.), L = uSpill * (.22 + 1.1 * h * h), x = abs(a - c - .5 - (hash1(c + 9.) - .5) * .4), w = mix(.52, .20 + .12 * h, smoothstep(0., .22, d)); s = max(s, smoothstep(w, w - .16, length(vec2(x, max(0., d - L) * 9.))) * step(.01, L)); }
  if (s < .01) discard;
  vec3 n = normalize(vN); o = vec4(glow(vec3(.46, .125, .018), n, .9) * s, s) * smoothstep(0., .06, uSpill);
}`;
const POOL = GLOW + /* glsl */ `
uniform float uSpill;
void main() {
  vec2 p = (vUv - .5) * 2.; float a = atan(p.y, p.x), e = (.74 + .13 * sin(a * 3. + 1.) + .07 * sin(a * 5. + 4.) + .05 * sin(a * 9.)) * smoothstep(.25, 1., uSpill), d = e - length(p), s = smoothstep(0., .03, d);
  if (s < .01) discard;
  float edge = smoothstep(.10, 0., d); vec2 q = p / max(length(p), 1e-3) * edge;
  o = vec4(glow(vec3(.42, .11, .014), normalize(vec3(q.x, 1.1, -q.y)), .8) * s, s) * .93;
}`;

// ---- 筷子：尺寸、摆法和 room/front.py 里那双一样。原来那双有一截被前面的立牌挡着，底图上没画出来，不能直接拿来动
const WOOD = GLOW + "void main() { o = vec4(glow(vec3(.60, .33, .13) * (.86 + .28 * vnoise(vec2(vUv.x * 9., vUv.y * 5.) * vec2(3., 1.))), normalize(vN), .18), 1.); }";
function chopsticks() {
  const list = [[-.006, 24], [.008, 20]].map(([d, a]) => {
    const c = Math.cos(a / 57.2958), s = Math.sin(a / 57.2958), p = V3(-.095 * c, .8590, -d + .095 * s), q = V3(.130 * c, .8610, -d - .130 * s), l = p.distanceTo(q) / 2, g = turned([[0, -l], [.0036, -l], [.0024, l], [0, l]], 12);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), q.clone().sub(p).normalize())).translate(...p.add(q).multiplyScalar(.5));
  });
  return list.map(g => g.rotateY(-FACE).translate(0, -STAND, 0));
}

// ---- 面
const NOODLE = GLOW + /* glsl */ `
uniform vec3 uDough; uniform float uWet;
void main() { vec3 n = normalize(vN); o = vec4(glow(uDough * (.94 + .12 * vnoise(vec2(vUv.x * 90., vUv.y * 7.))), n, uWet) * mix(.34, 1., vUv.y), 1.); }`;
const DOUGH = { hard: [.90, .66, .30], good: [.93, .56, .17], soft: [.80, .57, .30] };

/** 把一条条曲线扫成圆管。lines：[点, 粗细, 多亮]，点是 [x, y, z] */
function tubes(lines, sides = 7) {
  const pos = [], nor = [], uv = [], idx = [], a = V3(), T = V3(), N = V3(), B = V3(), n = V3();
  for (const [pts, r, shade] of lines) {
    const from = pos.length / 3, last = pts.length - 1;
    pts.forEach((p, i) => {
      T.set(...pts[Math.min(last, i + 1)]).sub(a.set(...pts[Math.max(0, i - 1)])).normalize();
      if (!i) N.set(...(Math.abs(T.y) > .9 ? [1, 0, 0] : [0, 1, 0]));
      N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const k = r * (i === 0 || i === last ? .45 : 1);  // 两头收圆
      for (let j = 0; j <= sides; j++) {
        const q = j / sides * TAU; n.copy(N).multiplyScalar(Math.cos(q)).addScaledVector(B, Math.sin(q));
        pos.push(p[0] + n.x * k, p[1] + n.y * k, p[2] + n.z * k); nor.push(n.x, n.y, n.z); uv.push(i / 24, typeof shade === "number" ? shade : shade[i]);
        if (i && j) { const c = from + i * (sides + 1) + j, d = c - sides - 1; idx.push(d - 1, d, c - 1, d, c, c - 1); }
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** 泡了 q 成的面是什么样：hard 有多生，soft 有多坨，都是 0 到 1 */
const feel = q => ({ hard: 1 - smoothstep(q, .80, .96), soft: smoothstep(q, 1.04, 1.25) });

/** 挂在筷子上的：每根从前面垂下来一半，后面垂下来一半。原点在杯口中间，筷子在 HOLD 那么高 */
function hanging({ hard, soft }) {
  const go = dice(7), lines = [], N = Math.round(lerp(34, 26, soft)), wide = lerp(.023, .041, hard), r = lerp(lerp(.00155, .00135, hard), .0029, soft);
  const wave = lerp(lerp(.0021, .0030, hard), .0009, soft), step = TAU / lerp(.0215, .0125, hard), deep = HOLD + .012;
  for (let i = 0; i < N; i++) for (const side of [1, -1]) {
    const row = go(), u = (i + .5) / N * 2 - 1, x0 = u * wide + (go() - .5) * .004, ph = go() * lerp(1.6, .5, hard) + i * lerp(.15, 0, hard), out = side * (.0045 + row * lerp(.010, .015, hard)), flare = (go() - .5) * lerp(.020, .002, hard);
    const long = lerp(lerp(deep, .066 + (go() - .5) * .005, hard), i % 9 !== 4 || side < 0 ? .020 + go() * go() * .085 : deep, soft), n = 54, pts = [], shade = [];
    for (let j = 0; j <= n; j++) {
      const d = j / n * long, w = Math.sin(d * step + ph), amp = wave * smoothstep(d, 0, .012), sag = smoothstep(d, 0, .10), z = side * .0036 * Math.sin(Math.min(1, d / .006) * Math.PI / 2) + out * smoothstep(d, 0, .03);
      const x = x0 * lerp(1, 1 + .25 * sag, 1 - hard) + flare * sag + amp * (w + hard * .22 * Math.sin(3 * (d * step + ph)));
      pts.push([x * STICK.x + z * -STICK.z, HOLD + .0045 - Math.max(0, d - .003), x * STICK.z + z * STICK.x + amp * .7 * Math.cos(d * step + ph)]);
      shade.push((side > 0 ? .62 + .38 * row : .30) * (1 - .30 * smoothstep(d, long * .6, long)));
    }
    lines.push([pts, r * (.9 + .2 * go()), shade]);
  }
  return tubes(lines);
}
/** 留在杯子里的一窝。坨了的胀起来，高出杯口 */
function nest({ hard, soft }) {
  const go = dice(21), lines = [], N = Math.round(lerp(46, 60, soft)), r = lerp(lerp(.0016, .00135, hard), .0032, soft), wave = lerp(lerp(.0012, .0026, hard), .0005, soft);
  for (let i = 0; i < N; i++) {
    const a = go() * TAU, d = Math.sqrt(go()) * .044, cx = Math.cos(a) * d, cz = Math.sin(a) * d, turn = go() * TAU, bend = lerp((go() - .5) * 120, (go() - .5) * 12, hard), long = .03 + go() * .05, high = go(), pts = [], n = 34;
    let x = cx, z = cz, h = turn;
    for (let j = 0; j <= n; j++) {
      const s = long / n; h += bend * s; x += Math.cos(h) * s; z += Math.sin(h) * s;
      const q = Math.hypot(x, z), k = q > .054 ? .054 / q : 1, w = Math.sin(j * s * TAU / .0125 + i) * wave;   // 别戳到杯子外面
      const px = x * k - Math.sin(h) * w * k, pz = z * k + Math.cos(h) * w * k, dome = 1 - (q * k / .058) ** 2;
      pts.push([px, -.0095 + high * .0035 + soft * dome * (.024 + high * .009), pz]);
    }
    lines.push([pts, r, .55 + .45 * high]);
  }
  return tubes(lines, 6);
}

export class Bowl {
  constructor(stage, sound) {
    Object.assign(this, { stage, sound, spilt: false });
    const u = this.u = { ...stage.shared, uLamp: { value: 1 }, uPeel: { value: 0 }, uSpill: { value: 0 }, tArt: { value: lidArt() }, uDough: { value: V3(...DOUGH.good) }, uWet: { value: .6 } };
    this.group = new THREE.Group();
    this.group.position.set(X, 0, Z); this.group.rotation.y = FACE;
    const add = (g, m, y = 0, to = this.cup) => { const k = new THREE.Mesh(g, m); k.position.y = y; k.frustumCulled = false; to.add(k); return k; };
    this.cup = new THREE.Group();       // 跟着杯子一起蹦的
    this.cup.matrixAutoUpdate = false;
    this.group.add(this.cup);
    this.soup = add(new THREE.CircleGeometry(.0590, 48).rotateX(-Math.PI / 2), world(SOUP, u), .8445);
    const lip = turned([[.0582, .8350], [.0598, .8525], [.0634, .8555], [.0656, .8540], [.0657, .8520]], 72);
    for (let i = 0, { position: p, uv } = lip.attributes; i < p.count; i++) uv.setY(i, p.getY(i) - .8350);
    this.lip = add(lip, world(LIP, u, { side: THREE.DoubleSide }));
    this.drip = add(turned([[.0465, -.050], [.0662, .050]], 72), world(DRIP, u, { ...MIX }), .8045);
    this.pool = add(new THREE.PlaneGeometry(.30, .30).rotateX(-Math.PI / 2), world(POOL, u, { ...MIX }), DESK + .0008, this.group);
    this.drip.renderOrder = this.pool.renderOrder = 1;
    this.lid = add(lidShape(), lidMaterial(u), 0, this.group);
    const dough = world(NOODLE, u);
    this.pull = add(tubes([]), dough, RIM);
    this.nest = add(tubes([]), dough, RIM);
    this.chops = new THREE.Group();
    const wood = world(WOOD, u);
    for (const g of chopsticks()) add(g, wood, 0, this.chops);
    this.cup.add(this.chops);
    this.runs = [];
    this.lidAt = { on: 0, up: 0, tilt: 0, roll: 0, show: 0 };  // on：0 放在桌上，1 盖在杯子上
    this.sticks = { up: 0, tilt: 0 };
    this.rise = 0;                                               // 面挑起来了几成
    this.drip.visible = this.pool.visible = this.pull.visible = this.nest.visible = false;
  }

  /** 原来的筷子从杯子那一件里拆出来，收掉 */
  take() {
    const { toys } = this.stage, m = this.stage.meshes.fg, id = this.id = m.geometry.attributes.id, { root, box } = toys.blocks(m);
    this.old = [];
    for (let i = 0; i < id.count; i++) if (id.getX(i) === 1 && box.get(root(i)).min.y > .853) { this.old.push(i); id.setX(i, CHOPS); }
    id.needsUpdate = true;
    this.moves = toys.moves;
    this.moves[CHOPS].makeScale(0, 0, 0);
    const t = toys.targets.ramen; t.scale.set(1.35, 1.5, 1.35); t.updateMatrixWorld();                    // 手指头粗，好点一点
    this.run(.5, k => { this.lidAt.show = k; });
  }
  /** 都还回去 */
  give() {
    const { stage } = this, t = stage.toys.targets.ramen;
    for (const i of this.old ?? []) this.id.setX(i, 1);
    if (this.id) this.id.needsUpdate = true;
    this.moves?.[CHOPS].identity();
    t.scale.set(1, 1, 1); t.updateMatrixWorld();
    stage.props.steam.scale.setScalar(1);
    stage.scene.remove(this.group);
    this.u.tArt.value.dispose();
    this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  }

  /** 演 sec 秒，每帧给 f 演到了几成。不想看动画的人直接到最后 */
  run(sec, f) { return new Promise(done => { this.runs.push({ t: 0, sec: this.stage.calm ? 1e-3 : sec, f, done }); }); }

  /** 盖上：面沉下去，盖子飞过来，筷子压在上面 */
  async shut() {
    const was = this.rise, up = { ...this.sticks }, wet = this.spilt ? 1 : 0;
    this.spilt = false;
    this.sound.slide();
    await this.run(1.05, k => {
      const t = k * 1.05;
      this.rise = was * (1 - part(t, 0, .34));
      this.sticks.up = lerp(up.up, .075, part(t, 0, .34)) * (1 - part(t, .74, 1.02));
      this.sticks.tilt = up.tilt * (1 - part(t, 0, .5));
      this.lidAt.on = part(t, .12, .68);
      this.lidAt.up = Math.sin(part(t, .12, .68) * Math.PI) * .060;
      this.lidAt.tilt = this.lidAt.roll = 0;
      this.u.uPeel.value = Math.sin(part(t, .12, .68) * Math.PI) * .25;
      this.u.uSpill.value = wet * (1 - part(t, 0, .5));
    });
    this.pull.visible = this.nest.visible = false;
    this.sound.thud();
  }

  /** 揭开：先掀盖子，再伸进去挑一筷子。q 是泡了几成 */
  async lift(q) {
    const { hard, soft } = feel(q), { lidAt: L, sticks: S, u } = this, tilt = L.tilt, roll = L.roll, mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
    const was = { up: S.up, tilt: S.tilt };
    this.soft = { hard, soft };
    this.sound.sweep(1400, 4200, .22, .12);
    for (const [m, make] of [[this.pull, hanging], [this.nest, nest]]) { m.geometry.dispose(); m.geometry = make(this.soft); }
    this.nest.visible = true;
    u.uDough.value.set(...mix(mix(DOUGH.good, DOUGH.hard, hard), DOUGH.soft, soft));
    u.uWet.value = lerp(lerp(.75, .10, hard), .30, soft);
    this.stage.toys.sparks.burst("puff", V3(X, RIM + .01, Z), { n: 12, wait: .05, v: [0, .20, 0], wide: .10, size: .085, life: 1.6, colors: ["#ffe9d6", "#e9dcff"], drag: .8, grow: 1.4, alpha: .36 });
    setTimeout(() => this.sound.slosh(), 620);
    await this.run(1.75, k => {
      const t = k * 1.75;
      u.uPeel.value = part(t, .04, .40) * (1 - .94 * part(t, .52, .95));
      L.on = 1 - part(t, .34, .92);
      L.up = Math.sin(part(t, .30, .92) * Math.PI) * .075;
      L.tilt = tilt * (1 - part(t, .2, .8)); L.roll = roll * (1 - part(t, .2, .8));
      S.up = lerp(lerp(was.up, .135, part(t, 0, .26)), -.004, part(t, .52, .86)) + (HOLD + .001) * part(t, .95, 1.75);
      S.tilt = lerp(was.tilt, .10, part(t, .5, 1.7));
      this.pull.visible = t > .86;
      this.rise = part(t, .95, 1.75);
    });
  }
  cheer() { this.stage.toys.sparks.burst("star", V3(X, RIM + .10, Z), { n: 9, v: [0, .22, .06], wide: .30, size: .022, life: 1.3, colors: ["#ffe07a", "#fff3c4", "#ffb86a"], spin: 2 }); }

  /** 没人管，盖子被顶开，汤漫出来 */
  spill() {
    this.spilt = true;
    this.soft = { hard: 0, soft: 1 };
    this.nest.geometry.dispose(); this.nest.geometry = nest(this.soft); this.nest.visible = true;
    this.u.uDough.value.set(...DOUGH.soft); this.u.uWet.value = .5;
    this.sound.pop(); setTimeout(() => this.sound.rattle(), 160);
    this.run(1.2, k => {
      const t = k * 1.2, b = part(t, 0, .22) * (1 + .5 * Math.sin(t * 16) * Math.exp(-t * 5));
      this.lidAt.tilt = .30 * b; this.lidAt.roll = -.16 * b; this.lidAt.up = .017 * b;
      this.sticks.up = .021 * b; this.sticks.tilt = -.13 * b;
    });
    this.run(4.5, k => { this.u.uSpill.value = k; });
  }

  update(t, dt) {
    const { u, lid, lidAt: L, sticks: S, stage } = this, live = this.runs;
    this.runs = [];
    for (const r of live) { r.t += dt; const k = Math.min(1, r.t / r.sec); r.f(k); if (k < 1) this.runs.push(r); else r.done(); }
    u.uLamp.value = lerp(.05, 1, stage.toys.lamps.lamp.v);
    const hop = this.moves[1], back = new THREE.Matrix4().makeRotationY(-FACE).multiply(new THREE.Matrix4().makeTranslation(-X, 0, -Z)), here = this.group.matrixWorld;
    this.cup.matrix.copy(back).multiply(hop).multiply(here);                                                // 杯子被点得蹦一下，上面的都跟着
    const down = 1 - L.on, from = V3(-.142, DESK + .0006, .012), to = V3(0, RIM + .0002, 0).applyMatrix4(this.cup.matrix), out = new THREE.Vector3().lerpVectors(from, to, L.on);
    lid.position.set(out.x, out.y + L.up, out.z);
    lid.rotation.set(L.tilt, down * .5, L.roll);
    lid.scale.setScalar(Math.max(1e-3, L.show));
    this.chops.position.y = STAND + S.up;
    this.chops.rotation.z = S.tilt;
    this.pull.position.y = RIM - (1 - this.rise) * HOLD;
    this.pull.rotation.z = Math.sin(t * 1.3) * .012 * (1 - (this.soft?.hard ?? 0)) + S.tilt * (this.soft?.hard ?? 0);
    const soft = this.soft?.soft ?? 0;
    this.soup.position.y = lerp(.8445, this.spilt ? .8546 : .8425, Math.max(soft, 0));
    this.drip.visible = this.pool.visible = u.uSpill.value > .01;
    const shut = L.on > .9 && !this.spilt;                                                                   // 盖着的时候没有热气
    stage.props.steam.scale.setScalar(shut ? 1e-3 : 1);
  }
}

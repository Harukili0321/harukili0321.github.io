// 停电解谜里现画的东西：贴在墙上地上的字和印子、纸条、蜡笔画、雪花点。流程在 blackout.js
import * as THREE from "three";
import { ADD, canvas, FONT, LIT, MIX, texOf, world } from "./gl.js";

const TAU = Math.PI * 2, V3 = (...a) => new THREE.Vector3(...a);
export const PAPER = '"MiSans", "PingFang SC", "Microsoft YaHei UI", sans-serif';

/** 固定的随机数：同一个种子每次都一样 */
export const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---- 几种颜料。白：什么灯照着都看得见。粉笔：只有手电直直照着才看得见。紫：只有紫外线照着才发光。夜光：被手电照过，等手电关了才发光
const INKS = {
  white: ["o = vec4(blackout(toLinear(t.rgb / max(t.a, .004)), vW, 0.) * t.a, t.a);", MIX],
  chalk: ["o = vec4(toLinear(t.rgb / max(t.a, .004)) * uTint * beam(vW) * t.a * uDim * uCut, t.a * min(1., beam(vW) * 4.) * uCut);", MIX],
  violet: ["o = vec4(toLinear(t.rgb / max(t.a, .004)) * t.a * beam(vW) * uViolet * 2.6, 0.);", ADD],
  glow: ["o = vec4(vec3(.30, 1., .56) * t.a * uCharge * uDark * .95, 0.);", ADD],
};
/** 一张贴在屋里的画。at 是中心，face 是朝哪边 */
export function ink(kind, lamp, c, w, at, face, { turn = 0, depth = true } = {}) {
  const tMap = texOf(c, true);
  tMap.premultiplyAlpha = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * c.height / c.width), world(LIT + `uniform sampler2D tMap; uniform float uViolet, uDark, uCharge; void main() { vec4 t = texture(tMap, vUv); ${INKS[kind][0]} }`, { ...lamp, tMap: { value: tMap }, uCharge: { value: 0 } }, { ...INKS[kind][1], depthTest: depth }));
  m.position.copy(at);
  if (face.y > .9) m.rotation.set(-Math.PI / 2, 0, turn); else { m.lookAt(at.clone().add(face)); m.rotateZ(turn); }
  m.renderOrder = 5;
  return m;
}

const sheet = (w, h, f) => { const c = canvas(w, h), x = c.getContext("2d"); x.lineCap = x.lineJoin = "round"; f(x, w, h); return c; };

/** 猫爪：r 是掌心多大 */
export function paw(x, cx, cy, r, turn = 0) {
  x.save(); x.translate(cx, cy); x.rotate(turn); x.scale(r / 13, r / 13);
  x.beginPath(); x.ellipse(0, 3, 13, 10, 0, 0, TAU); x.fill();
  for (const [a, b, p, q] of [[-15, -11, 4.8, 6.2], [-6, -19, 5, 6.6], [6, -19, 5, 6.6], [15, -11, 4.8, 6.2]]) { x.beginPath(); x.ellipse(a, b, p, q, 0, 0, TAU); x.fill(); }
  x.restore();
}
export const print = () => sheet(128, 128, x => { x.fillStyle = "#fff"; x.shadowColor = "#fff"; x.shadowBlur = 10; paw(x, 64, 70, 24); });

// ---- 电子表那种七段数字
const SEGS = { a: [.16, 0, .84, 0], b: [1, .05, 1, .45], c: [1, .55, 1, .95], d: [.16, 1, .84, 1], e: [0, .55, 0, .95], f: [0, .05, 0, .45], g: [.16, .5, .84, .5] };
const DIGITS = [[60, 0], [190, 0], [320, 0]];
/** 门上那三个框。part 是每一位画哪几段；dots 是每个框六个角的定位点 */
export const strokes = (part, color, { dots, thin = 9, zero } = {}) => sheet(500, 230, x => {
  const w = 84, h = 168, top = 31;
  x.strokeStyle = x.fillStyle = color;
  x.translate(80, 0);
  DIGITS.forEach(([dx], i) => {
    for (const s of part[i]) { const [a, b, c, d] = SEGS[s]; x.lineWidth = thin; x.beginPath(); x.moveTo(dx + a * w, top + b * h); x.lineTo(dx + c * w, top + d * h); x.stroke(); }
    if (dots) for (const a of [0, 1]) for (const b of [0, .5, 1]) { x.beginPath(); x.arc(dx + a * w, top + b * h, 4.5, 0, TAU); x.fill(); }
  });
  if (zero) { x.font = `120px ${FONT}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("0x", -12, 124); }
});

// ---- 纸
/** 五个圈，亮着的是实心。n 是几，圈从左到右是 16、8、4、2、1 */
export function rings(x, n, cx, cy, r, step, line, on, off = on) {
  for (let i = 0; i < 5; i++) {
    const lit = n >> 4 - i & 1;
    x.lineWidth = line; x.strokeStyle = lit ? on : off; x.beginPath(); x.arc(cx + i * step, cy, r, 0, TAU); x.stroke();
    if (lit) { x.fillStyle = on; x.beginPath(); x.arc(cx + i * step, cy, r * .60, 0, TAU); x.fill(); }
  }
}
/** 机柜上贴的登记条：几家邻居的备用电源拨成什么样。自己家那行被猫抓花了 */
export const sticker = () => sheet(640, 430, (x, w, h) => {
  x.fillStyle = "#a79dc2"; x.fillRect(8, 8, w - 16, h - 16);
  x.fillStyle = "rgb(120 100 170 / .6)"; x.fillRect(w / 2 - 80, 0, 160, 32);
  x.textAlign = "right"; x.textBaseline = "middle"; x.font = `64px ${PAPER}`;
  [5, 17, 20, 21].forEach((n, i) => { const y = 88 + i * 88; x.fillStyle = "#2a2048"; x.fillText(n + "F", 186, y + 3); rings(x, n === 21 ? 0 : n, 262, y, 27, 77, 7, "#2a2048"); });
  x.fillStyle = "rgb(42 32 72 / .34)"; for (const y of [132, 220, 308]) x.fillRect(40, y - 1.5, w - 80, 3);          // 斜着看也不会串行
  for (let i = 0; i < 4; i++) { // 爪痕：四道一起扫过去，中间宽两头尖，露出底下的机柜
    const a = 618 - i * 9, b = 312 + i * 25, c = 214 + i * 15, d = 330 + i * 26, k = [13, 17, 16, 11][i];
    for (const [q, color] of [[1.35, "#e6e0f4"], [1, "#1d1730"]]) { x.fillStyle = color; x.beginPath(); x.moveTo(a, b); x.bezierCurveTo(a - 120, b - k * q - 6, c + 130, d - k * q - 4, c, d); x.bezierCurveTo(c + 130, d + k * q - 4, a - 120, b + k * q - 6, a, b); x.fill(); }
  }
});
/** 书脊上的夜光漆：整条描一圈，和便签上画的框一样。t、h 是书脊的宽和高（米），外面留一圈给光晕 */
export const HALO = .014;
export const spineGlow = (t, h) => { const k = 2400, W = t + HALO * 2, H = h + HALO * 2; return sheet(Math.round(W * k), Math.round(H * k), x => { x.scale(k, k); x.translate(HALO, HALO); x.strokeStyle = x.fillStyle = "#fff"; x.shadowColor = "#fff"; x.shadowBlur = 26; x.lineWidth = .0026; for (const _ of [0, 1]) x.strokeRect(.0016, .0016, t - .0032, h - .0032); }); };

// ---- 雪花点：一幅黑白画拆成两张，单看哪张都是乱的，叠在一起才出来
export const SNOW = { W: 64, H: 27 };
const picture = () => { // 1 是黑
  const { W, H } = SNOW, c = canvas(W, H), x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.fillStyle = "#000";
  const dot = (a, b, p, q) => { x.beginPath(); x.ellipse(a, b, p, q, 0, 0, TAU); x.fill(); }, tri = (...p) => { x.beginPath(); p.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a, b)); x.fill(); };
  dot(24, 9, 4.6, 5.2); x.beginPath(); x.roundRect(15.5, 15.5, 17, 14, 5); x.fill();               // 一个人
  dot(41, 19.5, 7.2, 6); tri([34, 18], [35, 9.5], [40, 14.5]); tri([48, 18], [47, 9.5], [42, 14.5]); // 一只猫
  x.fillRect(51, 19.5, 11, 6.5); x.fillRect(54.5, 17.5, 4, 3);                                       // 一台相机
  x.fillStyle = "#fff"; dot(56.5, 22.8, 1.9, 1.9);
  const d = x.getImageData(0, 0, W, H).data;
  return (i, j) => d[(j * W + i) * 4] < 128;
};
/** 三个角上的方块，用来看纸有没有放正 */
const corner = (i, j) => { const { W, H } = SNOW; for (const [a, b] of [[0, 0], [W - 7, 0], [0, H - 7]]) { const p = i - a, q = j - b; if (p >= 0 && q >= 0 && p < 7 && q < 7) { const m = Math.max(Math.abs(p - 3), Math.abs(q - 3)); return m === 3 || m < 2 ? 1 : 0; } } return -1; };
export function snows() {
  const { W, H } = SNOW, r = seeded(2107), pic = picture(), draw = second => sheet(W * 20, H * 20, x => {
    x.fillStyle = "#000";
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = corner(i, j), p = bits[j * W + i] !== (second && pic(i, j));
      if (k >= 0) { if (k) x.fillRect(i * 20, j * 20, 20, 20); }
      else { x.fillRect(i * 20 + (p ? 0 : 10), j * 20, 10, 10); x.fillRect(i * 20 + (p ? 10 : 0), j * 20 + 10, 10, 10); }
    }
  }), bits = [...Array(W * H)].map(() => r() < .5);
  return [draw(false), draw(true)];
}

// ---- 蜡笔画。只有紫外线照得出来
const CRAYON = ["#ff8ad0", "#7fe9ff", "#ffe27a", "#b69bff", "#8dffb4"];
export const crayons = () => sheet(1760, 660, x => {
  const r = seeded(77), [PINK, CYAN, GOLD, LILAC, MINT] = CRAYON;
  const line = (color, w, ...p) => { for (let k = 0; k < 3; k++) { x.strokeStyle = color; x.globalAlpha = .55; x.lineWidth = w * (.6 + r() * .5); x.beginPath(); p.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a + (r() - .5) * 5, b + (r() - .5) * 5)); x.stroke(); } x.globalAlpha = 1; };
  const ring = (color, w, cx, cy, a, b = a) => line(color, w, ...[...Array(25)].map((_, i) => [cx + Math.cos(i / 24 * TAU) * a, cy + Math.sin(i / 24 * TAU) * b]));
  const box = (color, w, a, b, c, d) => line(color, w, [a, b], [a + c, b], [a + c, b + d], [a, b + d], [a, b]);
  const hatch = (color, a, b, c, d, n) => { for (let i = 0; i < n; i++) line(color, 5, [a + r() * c, b + r() * d], [a + r() * c, b + r() * d]); };
  const cat = (cx, cy, s, up = 0) => { // 小猫：圆脑袋、两只耳朵、两点眼睛
    ring(LILAC, 8, cx, cy, 46 * s, 40 * s);
    for (const k of [-1, 1]) line(LILAC, 8, [cx + k * 40 * s, cy - 18 * s], [cx + k * 34 * s, cy - 66 * s], [cx + k * 10 * s, cy - 40 * s]);
    for (const k of [-1, 1]) { x.fillStyle = MINT; x.beginPath(); x.arc(cx + k * 17 * s, cy - 4 * s - up * 12 * s, 6 * s, 0, TAU); x.fill(); }
    line(PINK, 5, [cx - 8 * s, cy + 12 * s], [cx, cy + 17 * s], [cx + 8 * s, cy + 12 * s]);
  };
  const man = (cx, cy, s, back) => { ring(CYAN, 8, cx, cy, 34 * s); line(CYAN, 8, [cx - 52 * s, cy + 116 * s], [cx - 44 * s, cy + 54 * s], [cx, cy + 40 * s], [cx + 44 * s, cy + 54 * s], [cx + 52 * s, cy + 116 * s]); if (back) hatch(CYAN, cx - 22 * s, cy - 24 * s, 44 * s, 40 * s, 9); };
  const heart = (cx, cy, s) => line(PINK, 7, [cx, cy + 16 * s], [cx - 18 * s, cy - 4 * s], [cx - 10 * s, cy - 16 * s], [cx, cy - 6 * s], [cx + 10 * s, cy - 16 * s], [cx + 18 * s, cy - 4 * s], [cx, cy + 16 * s]);
  [0, 1, 2, 3].forEach(i => box("#6f5cc0", 6, 24 + i * 436, 40, 404, 580));

  // 一：灯串上四张照片，没有它
  line(GOLD, 5, [50, 130], [140, 176], [230, 150], [320, 180], [404, 134]);
  [[78, 158], [160, 178], [244, 160], [324, 178]].forEach(([a, b], i) => { box(CYAN, 6, a, b, 58, 76); ring(i % 2 ? PINK : GOLD, 5, a + 29, b + 32, 13); line(i % 2 ? PINK : GOLD, 5, [a + 14, b + 62], [a + 29, b + 48], [a + 44, b + 62]); });
  cat(226, 476, 1.25, 1);
  // 二：人只看着屏幕，它抱走了内存条，以为里面装的是回忆
  box(CYAN, 7, 500, 120, 190, 108); man(596, 290, .9, true);
  cat(760, 506, 1);
  box(GOLD, 7, 706, 548, 108, 32); for (let i = 0; i < 7; i++) line(GOLD, 4, [714 + i * 15, 580], [714 + i * 15, 592]);
  for (const [a, b, c] of [[742, 418, 7], [758, 390, 10]]) ring(MINT, 5, a, b, c);
  ring(MINT, 6, 764, 306, 78, 58); man(736, 288, .34); cat(792, 314, .42); heart(764, 270, .5);
  // 三：骑着机器人撞上备用电源，黑了
  ring(LILAC, 8, 1016, 540, 74, 20); cat(1016, 470, 1);
  box(CYAN, 7, 1180, 420, 96, 150); for (let i = 0; i < 5; i++) ring(CYAN, 4, 1194 + i * 17, 452, 6);
  line(GOLD, 11, [1150, 330], [1116, 400], [1156, 398], [1120, 474]);
  hatch("#4a3a90", 920, 70, 370, 230, 46);
  // 四：它在门上写字，三支笔
  box(CYAN, 7, 1370, 90, 170, 500); line(CYAN, 6, [1396, 120], [1396, 470]);
  for (const a of [0, 1, 2]) box(PINK, 6, 1424 + a * 34, 300, 24, 50);
  cat(1606, 476, 1.05); line(LILAC, 8, [1566, 440], [1536, 372]);
  [[1580, "sun"], [1636, "star"], [1692, "moon"]].forEach(([a, k], i) => { line([GOLD, LILAC, MINT][i], 10, [a, 262], [a, 330], [a + 1, 344]); sign(x, k, a, 218, 20, [GOLD, LILAC, MINT][i]); });
});

/** 太阳、星星、月亮：三种光的记号，蜡笔画和门锁上都用 */
export function sign(x, k, cx, cy, r, color) {
  x.save(); x.translate(cx, cy); x.fillStyle = x.strokeStyle = color; x.lineCap = "round";
  if (k === "sun") { x.beginPath(); x.arc(0, 0, r * .5, 0, TAU); x.fill(); x.lineWidth = r * .18; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; x.beginPath(); x.moveTo(Math.cos(a) * r * .74, Math.sin(a) * r * .74); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); x.stroke(); } }
  if (k === "star") { x.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU - Math.PI / 2, d = i % 2 ? r * .40 : r * 1.05; x[i ? "lineTo" : "moveTo"](Math.cos(a) * d, Math.sin(a) * d); } x.fill(); }
  if (k === "moon") { x.beginPath(); x.arc(0, 0, r * .9, .45, Math.PI * 2 - .75); x.arc(r * .42, -r * .12, r * .74, Math.PI * 2 - .95, .75, true); x.fill(); }
  x.restore();
}

/** 彩虹：手电照着水晶星星时投在墙上。紫色那头再往外，什么都没有的地方，荧光的爪子亮了 */
export const rainbow = lamp => {
  const c = print(), tMap = texOf(c, true);
  tMap.premultiplyAlpha = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(.20, .62), world(LIT + /* glsl */ `uniform sampler2D tMap; uniform float uOn;
void main() {
  float y = (vUv.y - .30) / .66, x = abs(vUv.x - .5 + (vUv.y - .5) * .12);
  vec3 h = clamp(abs(mod(y * 4.6 + vec3(.2, 4.2, 2.2), 6.) - 3.) - 1., 0., 1.);   // 上红下紫
  vec3 c = h * smoothstep(0., .10, y) * smoothstep(1., .92, y) * smoothstep(.42, .16, x) * .30;
  vec2 q = (vUv - vec2(.5, .14)) * vec2(1.7, 5.27) + .5;
  if (max(abs(q.x - .5), abs(q.y - .5)) < .5) c += vec3(.42, .20, 1.) * texture(tMap, q).a * 1.5;
  o = vec4(c * uOn * uCut, 0.);
}`, { ...lamp, tMap: { value: tMap }, uOn: { value: 0 } }, { ...ADD }));
  m.position.copy(V3(-1.552, 1.60, .50)); m.lookAt(V3(0, 1.60, .50)); m.renderOrder = 5;
  return m;
};

/** 从星星射到墙上的那一束，淡淡的，散开成彩色 */
export const ray = (lamp, from) => {
  const g = new THREE.BufferGeometry(), to = [V3(-1.550, 1.86, .50), V3(-1.550, 1.44, .50)];
  g.setAttribute("position", new THREE.Float32BufferAttribute([...from.toArray(), ...to[0].toArray(), ...from.toArray(), ...to[1].toArray()], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(12).fill(0), 3));
  g.setIndex([0, 1, 3, 0, 3, 2]);
  const m = new THREE.Mesh(g, world(LIT + `uniform float uOn;
void main() { vec3 h = clamp(abs(mod(vUv.y * 4.6 + vec3(.2, 4.2, 2.2), 6.) - 3.) - 1., 0., 1.); o = vec4(mix(vec3(1.), h, smoothstep(.05, .5, vUv.x)) * (.050 + .05 * (1. - vUv.x)) * uOn * uCut, 0.); }`, { ...lamp, uOn: { value: 0 } }, { ...ADD, depthTest: false, side: THREE.DoubleSide }));
  m.frustumCulled = false; m.renderOrder = 5;
  return m;
};

/** 灯串右边多出来的那个空夹子 */
export const clip = () => sheet(64, 128, x => { x.fillStyle = "#8a6a44"; x.beginPath(); x.roundRect(22, 10, 20, 60, 5); x.fill(); x.fillStyle = "#5d452b"; x.fillRect(22, 34, 20, 5); x.fillStyle = "#cbb6ff"; paw(x, 32, 104, 9); });
/** 拍立得：图四周一圈白边 */
export const polaroid = c => sheet(300, 340, (x, w) => { x.fillStyle = "#f7f2ea"; x.fillRect(0, 0, w, 340); x.drawImage(c, c.width * .12, 0, c.width * .76, c.height, 18, 18, w - 36, 262); });

/** 黑屏里的人影：对着镜子的自己，只有个轮廓 */
export function shade(x, W, H) {
  const g = x.createLinearGradient(0, H * .2, 0, H);
  g.addColorStop(0, "#0b0913"); g.addColorStop(1, "#040308");
  x.fillStyle = g; x.strokeStyle = "rgb(150 120 255 / .34)"; x.lineWidth = H * .008;
  x.beginPath(); x.ellipse(W * .37, H * .46, H * .125, H * .155, 0, 0, TAU); x.fill(); x.stroke();
  x.beginPath(); x.moveTo(W * .37 - H * .42, H * 1.02); x.bezierCurveTo(W * .37 - H * .40, H * .70, W * .37 - H * .16, H * .70, W * .37 - H * .06, H * .60); x.lineTo(W * .37 + H * .06, H * .60); x.bezierCurveTo(W * .37 + H * .16, H * .70, W * .37 + H * .40, H * .70, W * .37 + H * .42, H * 1.02); x.closePath(); x.fill(); x.stroke();
}

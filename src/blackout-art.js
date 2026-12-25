// 停电解谜里现画的东西：贴在墙上地上的字和印子、纸条、蜡笔画、雪花点。流程在 blackout.js
import * as THREE from "three";
import { LETTER, LINES, PROOF } from "./blackout-lines.js";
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
/** 只有右半截的那张，纸从左数第几个像素开始 */
export const RAG = 560;
/** 两把钥匙，右边那把是猫头的：这间屋子登记了两位住户。k 是一格多大 */
export function pair(x, k = 1) {
  x.save(); x.scale(k, k);
  const tri = (...p) => { x.beginPath(); p.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a, b)); x.fill(); }, stem = a => { for (const [p, q, w, h] of [[-1.5, 12, 3, 14], [1.5, 17, 4.4, 2.6], [1.5, 22, 3.4, 2.6]]) x.fillRect(a + p, q, w, h); };
  x.beginPath(); x.arc(20, 7.5, 6, 0, TAU); x.moveTo(22.7, 7.5); x.arc(20, 7.5, 2.7, 0, TAU); x.fill("evenodd"); stem(20);
  x.beginPath(); x.ellipse(45, 9, 7.4, 5.8, 0, 0, TAU); for (const a of [42.2, 47.8]) { x.moveTo(a + 1.3, 9); x.arc(a, 9, 1.3, 0, TAU); } x.fill("evenodd"); tri([37.7, 8], [38.4, .4], [44, 4.4]); tri([52.3, 8], [51.6, .4], [46, 4.4]); stem(45);
  x.restore();
}
const picture = () => { // 1 是黑
  const { W, H } = SNOW, c = canvas(W, H), x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.fillStyle = "#000";
  pair(x);
  const d = x.getImageData(0, 0, W, H).data;
  return (i, j) => d[(j * W + i) * 4] < 128;
};
/** 三个角上的方块，用来看纸有没有放正 */
const corner = (i, j) => { const { W, H } = SNOW; for (const [a, b] of [[0, 0], [W - 7, 0], [0, H - 7]]) { const p = i - a, q = j - b; if (p >= 0 && q >= 0 && p < 7 && q < 7) { const m = Math.max(Math.abs(p - 3), Math.abs(q - 3)); return m === 3 || m < 2 ? 1 : 0; } } return -1; };
/** 三张：屏幕上那张、整封信背面、只有右半截的背面。没有纸的地方是透明的 */
export function snows() {
  const { W, H } = SNOW, r = seeded(2107), pic = picture(), bits = [...Array(W * H)].map(() => r() < .5), rag = [...Array(H)].map((_, j) => Math.round(32 + 1.6 * Math.sin(j * .9) + 1.2 * Math.sin(j * 2.3)));
  return [0, 1, 2].map(n => sheet(W * 20, H * 20, x => {
    if (n) { x.fillStyle = "#e9e2f2"; for (let j = 0; j < H; j++) { const a = n === 2 ? rag[j] * 20 : 0; x.fillRect(a, j * 20, W * 20 - a, 20); } }
    x.fillStyle = "#000";
    for (let j = 0; j < H; j++) for (let i = n === 2 ? rag[j] : 0; i < W; i++) {
      const k = corner(i, j), p = bits[j * W + i] !== (n > 0 && pic(i, j));
      if (k >= 0) { if (k) x.fillRect(i * 20, j * 20, 20, 20); }
      else { x.fillRect(i * 20 + (p ? 0 : 10), j * 20, 10, 10); x.fillRect(i * 20 + (p ? 10 : 0), j * 20 + 10, 10, 10); }
    }
  }));
}

// ---- 撕成两半的信
const PAGE = { w: 1000, h: 780, x: 96, y: 118, step: 82, size: 46 };
/** 从左数第 a 到第 b 像素，裁下一条 */
export const crop = (c, a, b = c.width) => sheet(b - a, c.height, x => x.drawImage(c, -a, 0));
/** 撕口：每一行都正好从左右两截中间穿过去。返回从上到下的一串点 */
function tear(x) {
  const r = seeded(31), pts = [], at = LETTER.map(([a]) => { x.font = `${PAGE.size}px ${PAPER}`; return a ? PAGE.x + x.measureText(a).width : null; });
  x.font = `34px ${PAPER}`; at.push(PAGE.x + x.measureText(PROOF[0]).width);
  at.forEach((v, i) => { at[i] = v ?? (at[i - 1] + at[i + 1]) / 2; });                      // 左边没有字的那一行，走上下两行的中间
  for (let y = 0; y <= PAGE.h; y += 9) { // 每一行字的高度里是直的，到两行中间才拐过去
    const n = Math.max(0, Math.min(at.length - 1, (y - PAGE.y) / PAGE.step)), i = Math.floor(n), k = Math.max(0, Math.min(1, (n - i - .34) / .32)), e = k * k * (3 - 2 * k);
    pts.push([at[i] + ((at[i + 1] ?? at[i]) - at[i]) * e + 4 + (r() - .5) * 9, y]);
  }
  return pts;
}
/** part：left 她手里那半，right 门缝底下那半，both 拼起来。半张纸只留有纸的那一截，不带空白 */
export const letter = part => {
  let rip;
  const page = sheet(PAGE.w, PAGE.h, (x, w, h) => { rip = tear(x); write(x, w, h, rip, part); });
  if (part === "both") return page;
  const edge = rip.map(p => p[0]);
  return part === "left" ? crop(page, 0, Math.ceil(Math.max(...edge)) + 8) : crop(page, Math.floor(Math.min(...edge)) - 8);
};
function write(x, w, h, rip, part) {
  const clip = side => { x.beginPath(); rip.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a, b)); x.lineTo(side === "left" ? 0 : w, h); x.lineTo(side === "left" ? 0 : w, 0); x.closePath(); };
  for (const side of part === "both" ? ["left", "right"] : [part]) {
    x.save(); clip(side); x.fillStyle = "#efe9f6"; x.fill(); x.clip();
    x.textBaseline = "middle"; x.fillStyle = "#2a2048"; x.font = `${PAGE.size}px ${PAPER}`;
    LETTER.forEach(([a, b], i) => {
      const y = PAGE.y + i * PAGE.step;
      if (!a) { x.textAlign = "right"; x.fillText(b, w - 110, y); x.textAlign = "left"; return; }
      x.fillText(a, PAGE.x, y); x.fillText(b, PAGE.x + x.measureText(a).width, y);
    });
    x.font = `34px ${PAPER}`; x.fillStyle = "rgb(42 32 72 / .72)"; { const y = PAGE.y + 6 * PAGE.step + 20; x.fillText(PROOF[0], PAGE.x, y); x.fillText(PROOF[1], PAGE.x + x.measureText(PROOF[0]).width, y); }
    x.restore();
    x.strokeStyle = "#fff"; x.lineWidth = part === "both" ? 3 : 7; x.beginPath(); rip.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a, b)); x.stroke();   // 撕开的毛边
    if (part === "both") { x.strokeStyle = "rgb(60 40 100 / .45)"; x.lineWidth = 1.5; x.stroke(); }
  }
  if (part === "both") for (const y of [70, 400, 690]) { const [a] = rip[Math.round(y / 9)]; x.save(); x.translate(a, y); x.rotate(.05); x.fillStyle = "rgb(255 214 238 / .72)"; x.fillRect(-62, -19, 124, 38); x.restore(); }   // 粉胶带
}
/** 物品栏里的样子：斜着放的一张纸 */
export const icon = c => { const o = canvas(256, 256), x = o.getContext("2d"), k = 232 / Math.max(c.width, c.height); x.translate(128, 128); x.rotate(-.16); x.shadowColor = "rgb(0 0 0 / .5)"; x.shadowBlur = 12; x.shadowOffsetY = 5; x.imageSmoothingQuality = "high"; x.drawImage(c, -c.width * k / 2, -c.height * k / 2, c.width * k, c.height * k); return o.toDataURL(); };

// ---- 蜡笔画。只有紫外线照得出来
const CRAYON = ["#ff8ad0", "#7fe9ff", "#ffe27a", "#b69bff", "#8dffb4"];
export const crayons = () => sheet(1760, 660, x => {
  const r = seeded(77), [PINK, CYAN, GOLD, LILAC, MINT] = CRAYON;
  const line = (color, w, ...p) => { for (let k = 0; k < 3; k++) { x.strokeStyle = color; x.globalAlpha = .55; x.lineWidth = w * (.6 + r() * .5); x.beginPath(); p.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a + (r() - .5) * 5, b + (r() - .5) * 5)); x.stroke(); } x.globalAlpha = 1; };
  const ring = (color, w, cx, cy, a, b = a) => line(color, w, ...[...Array(25)].map((_, i) => [cx + Math.cos(i / 24 * TAU) * a, cy + Math.sin(i / 24 * TAU) * b]));
  const box = (color, w, a, b, c, d) => line(color, w, [a, b], [a + c, b], [a + c, b + d], [a, b + d], [a, b]);
  const cat = (cx, cy, s, up = 0) => { // 小猫：圆脑袋、两只耳朵、两点眼睛
    ring(LILAC, 8, cx, cy, 46 * s, 40 * s);
    for (const k of [-1, 1]) line(LILAC, 8, [cx + k * 40 * s, cy - 18 * s], [cx + k * 34 * s, cy - 66 * s], [cx + k * 10 * s, cy - 40 * s]);
    for (const k of [-1, 1]) { x.fillStyle = MINT; x.beginPath(); x.arc(cx + k * 17 * s, cy - 4 * s - up * 12 * s, 6 * s, 0, TAU); x.fill(); }
    line(PINK, 5, [cx - 8 * s, cy + 12 * s], [cx, cy + 17 * s], [cx + 8 * s, cy + 12 * s]);
  };
  const chair = (cx, y, s) => { // 背对着的高背椅
    line(CYAN, 8, [cx - 50 * s, y + 150 * s], [cx - 56 * s, y + 34 * s], [cx - 34 * s, y], [cx + 34 * s, y], [cx + 56 * s, y + 34 * s], [cx + 50 * s, y + 150 * s], [cx - 50 * s, y + 150 * s]);
    line(CYAN, 7, [cx, y + 150 * s], [cx, y + 204 * s]); line(CYAN, 7, [cx - 48 * s, y + 222 * s], [cx, y + 200 * s], [cx + 48 * s, y + 222 * s]);
  };
  const heart = (cx, cy, s) => line(PINK, 7, [cx, cy + 16 * s], [cx - 18 * s, cy - 4 * s], [cx - 10 * s, cy - 16 * s], [cx, cy - 6 * s], [cx + 10 * s, cy - 16 * s], [cx + 18 * s, cy - 4 * s], [cx, cy + 16 * s]);
  [0, 1, 2, 3].forEach(i => box("#6f5cc0", 6, 24 + i * 436, 40, 404, 580));

  // 一：它躲在椅子背后偷拍，照片掉了一地
  box(CYAN, 7, 76, 110, 190, 108); chair(172, 246, .78);
  cat(330, 470, .92); box(GOLD, 7, 236, 500, 74, 48); ring(GOLD, 6, 273, 525, 14); for (const [a, b] of [[214, 470], [204, 502], [216, 536]]) line(GOLD, 5, [a + 14, b + (520 - b) * .3], [a - 12, b]);
  for (const [a, b, q] of [[62, 520, 8], [122, 556, -6], [58, 456, -4]]) { box(PINK, 5, a, b, 46, 50); ring(CYAN, 4, a + 23 + q * .2, b + 20, 8); }
  // 二：拿红绳把椅子一圈圈缠起来，挂上一张纸牌
  chair(662, 262, 1.32);
  for (const [y, q] of [[318, 5], [342, -5], [366, 4]]) line("#ff5a6e", 8, [584, y - q], [662, y + 5], [742, y + q]);
  line("#ff5a6e", 6, [662, 370], [654, 382], [662, 392]); box(GOLD, 6, 634, 390, 56, 58); line(GOLD, 5, [648, 410], [676, 410]); line(GOLD, 5, [648, 428], [668, 428]);
  line("#ff5a6e", 7, [742, 368], [782, 420], [800, 470]);
  cat(818, 476, .66); heart(790, 330, 1.05);
  // 三：它在门上写字，三支笔，一支一种光
  box(CYAN, 7, 934, 90, 170, 500); line(CYAN, 6, [960, 120], [960, 470]);
  for (const a of [0, 1, 2]) box(PINK, 6, 988 + a * 34, 300, 24, 50);
  cat(1170, 476, 1.05); line(LILAC, 8, [1130, 440], [1100, 372]);
  [[1144, "sun"], [1200, "star"], [1256, "moon"]].forEach(([a, k], i) => { line([GOLD, LILAC, MINT][i], 10, [a, 262], [a, 330], [a + 1, 344]); sign(x, k, a, 218, 20, [GOLD, LILAC, MINT][i]); });
  // 四：盆栽和大门中间，墙后面还有一间屋子
  for (const [a, b] of [[-26, -110], [-8, -150], [12, -138], [30, -96]]) line(MINT, 9, [1398, 500], [1398 + a * .6, 500 + b * .55], [1398 + a * 1.5, 500 + b * 1.35]);
  line(CYAN, 8, [1366, 500], [1376, 580], [1420, 580], [1430, 500], [1366, 500]);
  box(CYAN, 7, 1628, 130, 96, 450); line(CYAN, 6, [1700, 350], [1700, 400]);
  for (let y = 130; y < 570; y += 46) for (const a of [1468, 1600]) line("#ff5a6e", 7, [a, y], [a, y + 24]);
  for (let a = 1468; a < 1590; a += 44) line("#ff5a6e", 7, [a, 130], [a + 24, 130]);
  cat(1534, 500, .82); line("#ff5a6e", 5, [1534, 134], [1534, 176]); ring("#ff5a6e", 8, 1534, 196, 17); for (const a of [0, 1, 2]) box(PINK, 5, 1482 + a * 38, 268 + a % 2 * 14, 28, 34);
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

/** 床头那个大相框。没照片的时候，里面是铅笔描的两个位置：左边一团光，右边一只猫 */
export const frame = photo => sheet(690, 490, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, "#c98a4e"); g.addColorStop(.5, "#a86a36"); g.addColorStop(1, "#8a5228");
  x.fillStyle = g; x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, 18); x.fill();
  x.strokeStyle = "#e8b478"; x.lineWidth = 5; x.beginPath(); x.roundRect(18, 18, w - 36, h - 36, 10); x.stroke();
  x.fillStyle = "#f6f0e8"; x.fillRect(44, 44, w - 88, h - 88);
  const W = w - 124, H = h - 124;
  if (photo) { const k = Math.max(W / photo.width, H / photo.height); x.save(); x.beginPath(); x.rect(62, 62, W, H); x.clip(); x.drawImage(photo, 62 + (W - photo.width * k) * .5, 62 + (H - photo.height * k) * .4, photo.width * k, photo.height * k); x.restore(); return; }
  x.fillStyle = "#e6dccf"; x.fillRect(62, 62, W, H);
  x.strokeStyle = "#8d7f96"; x.lineWidth = 6; x.setLineDash([17, 13]);
  x.beginPath(); for (let i = 0; i <= 8; i++) { const a = i / 8 * TAU - TAU / 4, r = i % 2 ? 30 : 104; x[i ? "lineTo" : "moveTo"](206 + Math.cos(a) * r, 236 + Math.sin(a) * r); } x.stroke();
  x.beginPath(); x.ellipse(446, 278, 92, 78, 0, 0, TAU); x.stroke(); x.beginPath(); x.moveTo(368, 236); x.lineTo(376, 136); x.lineTo(434, 198); x.moveTo(458, 198); x.lineTo(516, 136); x.lineTo(524, 236); x.stroke(); x.setLineDash([]);
});
/** 礼物盒上的吊牌 */
export const tag = () => sheet(420, 170, (x, w, h) => { x.fillStyle = "#a98f9e"; x.beginPath(); x.moveTo(52, 8); x.lineTo(w - 8, 8); x.lineTo(w - 8, h - 8); x.lineTo(52, h - 8); x.lineTo(8, h / 2 + 32); x.lineTo(8, h / 2 - 32); x.closePath(); x.fill(); x.strokeStyle = "#ff8fc0"; x.lineWidth = 6; x.stroke(); x.fillStyle = "#ff8fc0"; x.beginPath(); x.arc(44, h / 2, 11, 0, TAU); x.fill(); x.fillStyle = "#2c0a1c"; x.font = `54px ${FONT}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(LINES.tag, w / 2 + 26, h / 2 + 3, w - 110); });

// ---- 键盘
const CAP = 64;                                  // 一个键宽画多少像素
/** 通了电，键帽上的字透着光 */
export const legends = keys => sheet(CAP * 15, CAP * 5, x => { x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `34px ${FONT}`; for (const k of keys) { const t = /^(Key|Digit)(.)$/.exec(k.code)?.[2]; if (t) x.fillText(t, (k.x / .0178 + 7.5) * CAP, (k.z / .0178 + 2.5) * CAP + 3); } });
/** 沾了一回墨，一个键一个键按过去：越按越干，肉垫一次少一个 */
export const pawed = (keys, word) => sheet(CAP * 15, CAP * 5, x => {
  x.fillStyle = "#fff"; x.shadowColor = "#fff"; x.shadowBlur = 7;
  [...word].forEach((c, n) => {
    const k = keys.find(q => q.code === "Key" + c), X = (k.x / .0178 + 7.5) * CAP, Y = (k.z / .0178 + 2.5) * CAP, e = CAP / 46;
    x.save(); x.translate(X, Y + 5); x.scale(e, e);
    if (n === 5) { x.beginPath(); x.rect(-20, -20, 40, 22); x.clip(); x.globalAlpha = .55; }
    x.beginPath(); x.ellipse(0, 3, 13, 10, 0, 0, TAU); x.fill();
    [[-15, -11, 4.8, 6.2], [15, -11, 4.8, 6.2], [-6, -19, 5, 6.6], [6, -19, 5, 6.6]].slice(Math.min(4, n)).forEach(([a, b, p, q]) => { x.beginPath(); x.ellipse(a, b, p, q, 0, 0, TAU); x.fill(); });
    x.restore();
    x.save(); x.globalCompositeOperation = "destination-out"; x.shadowBlur = 0; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `34px ${FONT}`; x.lineWidth = 7; x.lineJoin = "round"; x.strokeText(c, X, Y + 3); x.fillText(c, X, Y + 3); x.restore();   // 字的地方空出来，认得出是哪个键
  });
});

/** 她以前用手指写在玻璃上的：两下，停一停，三下。(u, v) 是中心在玻璃的哪儿 */
export const breath = (u, v) => sheet(1024, 868, (x, w, h) => {
  const r = seeded(9); x.translate(u * w, v * h); x.fillStyle = x.strokeStyle = "#fff";
  const say = (n, X) => { for (let i = 0; i < n; i++) { x.save(); x.translate(X + i * 78, (r() - .5) * 14); x.rotate((r() - .5) * .16); x.font = `98px ${FONT}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("咚", 0, 0); x.restore(); } };
  say(2, -204); say(3, 42);
  x.lineWidth = 5; for (const [a, b, l] of [[-226, 50, 74], [-118, 50, 38], [66, 50, 96], [130, 50, 50], [212, 50, 64]]) { x.beginPath(); x.moveTo(a, b); x.lineTo(a + 2, b + l); x.stroke(); x.beginPath(); x.arc(a + 2, b + l, 6, 0, TAU); x.fill(); }
  paw(x, 286, 30, 14, .2);
});

// ---- 暗室里的纸片
/** 三步的记号：显出来（眼睛）、停住（手）、留住（锁） */
export function step(x, k, cx, cy, r, color, line = r * .13) {
  x.save(); x.translate(cx, cy); x.strokeStyle = x.fillStyle = color; x.lineWidth = line; x.lineCap = x.lineJoin = "round";
  if (k === 0) { x.beginPath(); x.moveTo(-r, 0); x.quadraticCurveTo(0, -r * 1.05, r, 0); x.quadraticCurveTo(0, r * 1.05, -r, 0); x.closePath(); x.stroke(); x.beginPath(); x.arc(0, 0, r * .30, 0, TAU); x.fill(); }
  if (k === 1) { x.beginPath(); x.roundRect(-r * .52, -r * .12, r * 1.04, r * .98, r * .34); x.stroke(); for (const [a, l] of [[-.39, .62], [-.13, .82], [.13, .78], [.39, .56]]) { x.beginPath(); x.moveTo(a * r, -r * .12); x.lineTo(a * r, -r * l); x.stroke(); } x.beginPath(); x.moveTo(-r * .52, r * .40); x.lineTo(-r * .90, r * .02); x.stroke(); }
  if (k === 2) { x.beginPath(); x.arc(0, -r * .22, r * .42, Math.PI, TAU); x.stroke(); x.beginPath(); x.roundRect(-r * .66, -r * .20, r * 1.32, r * 1.04, r * .18); x.fill(); x.globalCompositeOperation = "destination-out"; x.beginPath(); x.arc(0, r * .22, r * .15, 0, TAU); x.fill(); x.fillRect(-r * .06, r * .22, r * .12, r * .30); }
  x.restore();
}
/** 墙上的海报：她画给自己看的冲照片步骤 */
export const poster = () => sheet(1200, 680, (x, w, h) => {
  x.fillStyle = "#f4ecee"; x.fillRect(0, 0, w, h); x.strokeStyle = "#3a2a4a"; x.lineWidth = 8; x.strokeRect(22, 22, w - 44, h - 44);
  const INK = "#33244a", RED = "#d0243c", arrow = (a, b, c) => { x.strokeStyle = INK; x.lineWidth = 9; x.beginPath(); x.moveTo(a, b); x.lineTo(c, b); x.moveTo(c - 22, b - 18); x.lineTo(c, b); x.lineTo(c - 22, b + 18); x.stroke(); };
  // 底片 → 放大机 → 相纸
  x.save(); x.translate(130, 180); x.rotate(-.14); x.fillStyle = INK; x.fillRect(-34, -104, 68, 208); x.fillStyle = "#f4ecee"; for (let i = 0; i < 3; i++) x.fillRect(-20, -92 + i * 64, 40, 52); x.restore();
  arrow(196, 180, 262);
  x.fillStyle = INK; x.beginPath(); x.roundRect(296, 146, 120, 78, 14); x.fill(); x.fillRect(416, 166, 26, 38); x.beginPath(); x.arc(328, 185, 17, 0, TAU); x.fillStyle = "#f4ecee"; x.fill();
  x.fillStyle = "rgb(255 190 90 / .55)"; x.beginPath(); x.moveTo(444, 178); x.lineTo(560, 112); x.lineTo(560, 258); x.lineTo(444, 192); x.fill();
  x.strokeStyle = INK; x.lineWidth = 8; x.fillStyle = "#fff"; x.fillRect(562, 104, 34, 162); x.strokeRect(562, 104, 34, 162);
  // 只许开红灯
  x.fillStyle = RED; x.beginPath(); x.arc(760, 170, 46, 0, TAU); x.fill(); x.strokeStyle = RED; x.lineWidth = 9; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; x.beginPath(); x.moveTo(760 + Math.cos(a) * 62, 170 + Math.sin(a) * 62); x.lineTo(760 + Math.cos(a) * 82, 170 + Math.sin(a) * 82); x.stroke(); }
  x.save(); x.translate(1010, 176); x.rotate(-.42); x.fillStyle = INK; x.beginPath(); x.roundRect(-92, -21, 116, 42, 9); x.fill(); x.beginPath(); x.moveTo(24, -21); x.lineTo(60, -38); x.lineTo(60, 38); x.lineTo(24, 21); x.fill(); x.fillStyle = "rgb(255 190 90 / .7)"; x.beginPath(); x.moveTo(66, -36); x.lineTo(122, -62); x.lineTo(122, 62); x.lineTo(66, 36); x.fill(); x.restore();
  x.strokeStyle = RED; x.lineWidth = 17; x.beginPath(); x.moveTo(906, 82); x.lineTo(1112, 270); x.moveTo(1112, 82); x.lineTo(906, 270); x.stroke();
  // 三个盘子的先后
  x.strokeStyle = "rgb(51 36 74 / .3)"; x.lineWidth = 5; x.setLineDash([18, 14]); x.beginPath(); x.moveTo(60, 322); x.lineTo(w - 60, 322); x.stroke(); x.setLineDash([]);
  [0, 1, 2].forEach(k => { const cx = 230 + k * 370; x.fillStyle = "#fff"; x.strokeStyle = INK; x.lineWidth = 9; x.beginPath(); x.roundRect(cx - 128, 376, 256, 196, 16); x.fill(); x.stroke(); const o = canvas(256, 196); step(o.getContext("2d"), k, 128, 98, 64, INK); x.drawImage(o, cx - 128, 376); for (let i = 0; i <= k; i++) { x.fillStyle = "#e2578c"; paw(x, cx + (i - k / 2) * 40, 614, 11); } if (k < 2) arrow(cx + 146, 474, cx + 222); });
});
export const label = k => sheet(180, 180, x => step(x, k, 90, 90, 62, "#c79bff", 10));
/** 罐子上的标签 */
export const jar = (day, name) => sheet(432, 208, (x, w, h) => { x.fillStyle = "#f2ebe2"; x.fillRect(0, 0, w, h); x.fillStyle = "#33244a"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `104px ${FONT}`; x.fillText(day, w / 2, 76); x.font = `62px ${FONT}`; x.fillText(name, w / 2, 162); });
/** 钉在墙上的照片。day 是角上印的日期，抓花了就看不清 */
export const print3 = (im, { day, seed = 1, k: big = 1 } = {}) => sheet(720 * big, 600 * big, x => {      // big：点开看的那张画得细一点
  const w = 720, h = 600; x.scale(big, big);
  x.fillStyle = "#f3ede4"; x.fillRect(0, 0, w, h); const W = w - 52, H = 452, k = Math.max(W / im.width, H / im.height); x.save(); x.beginPath(); x.rect(26, 26, W, H); x.clip(); x.drawImage(im, 26 + (W - im.width * k) / 2, 26 + (H - im.height * k) / 2, im.width * k, im.height * k); x.restore();
  x.font = `46px ${FONT}`; x.textAlign = "right"; x.textBaseline = "alphabetic"; x.fillStyle = "#ff9a3c"; x.shadowColor = "rgb(255 90 20 / .8)"; x.shadowBlur = 9;
  if (day) x.fillText(day, w - 48, 458); x.shadowBlur = 0;
  if (!day && seed) { const r = seeded(seed); x.fillText("88.88", w - 48, 458); x.lineCap = "round"; for (let i = 0; i < 15; i++) { const a = w - 178 + i * 9 + (r() - .5) * 10; x.strokeStyle = i % 3 ? "#efe6da" : "#2a2036"; x.lineWidth = 3 + r() * 5; x.beginPath(); x.moveTo(a + 20 + r() * 10, 406 + r() * 12); x.lineTo(a - 14 + r() * 8, 470 + r() * 6); x.stroke(); } }
});
/** 门上贴着的单子：别的全被抓花了 */
export const likes = () => sheet(480, 680, (x, w, h) => {
  x.fillStyle = "#f2ebe2"; x.fillRect(0, 0, w, h); x.fillStyle = "#33244a"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `60px ${FONT}`; x.fillText("主人喜欢的", w / 2, 66);
  const r = seeded(4); x.font = `64px ${FONT}`;
  ["拼图", "看书", "电脑", "夜宵"].forEach((s, i) => { const y = 168 + i * 96; x.fillStyle = "rgb(51 36 74 / .75)"; x.fillText(s, w / 2, y); for (let k = 0; k < 4; k++) { const a = 118 + k * 9, b = y - 26 + k * 17 + r() * 6; x.strokeStyle = "#1d1428"; x.lineWidth = 6 + r() * 4; x.beginPath(); x.moveTo(a, b + 10); x.quadraticCurveTo(w / 2, b - 12, w - 112 - k * 7, b + 4); x.stroke(); } });
  x.strokeStyle = "#e2578c"; x.lineWidth = 6; x.beginPath(); x.moveTo(98, 604); x.lineTo(w - 98, 604); x.stroke(); x.fillStyle = "#e2578c"; paw(x, w / 2, 566, 17);
});
/** 夹着晾的那条底片：四格，明暗是反的 */
export const strip = im => sheet(150, 840, (x, w, h) => {
  x.fillStyle = "#2a0f0a"; x.fillRect(0, 0, w, h); x.fillStyle = "#e6d6c6"; for (let i = 0; i < 30; i++) for (const a of [8, w - 22]) x.fillRect(a, 8 + i * 28, 14, 12);
  const t = canvas(98, 180), c = t.getContext("2d"); for (let i = 0; i < 4; i++) { c.globalCompositeOperation = "source-over"; c.drawImage(im, im.width * (.30 + i * .03), 0, im.height * .55, im.height, 0, 0, 98, 180); c.globalCompositeOperation = "difference"; c.fillStyle = "#fff"; c.fillRect(0, 0, 98, 180); c.globalCompositeOperation = "multiply"; c.fillStyle = "#e8854a"; c.fillRect(0, 0, 98, 180); x.drawImage(t, 26, 22 + i * 202); }
});
/** 底片投在白板上：明暗反着，看得出轮廓，看不清是什么 */
export const negative = im => sheet(900, 600, (x, w, h) => { x.drawImage(im, 0, 0, w, h); x.globalCompositeOperation = "difference"; x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.globalCompositeOperation = "multiply"; const t = canvas(w, h); t.getContext("2d").drawImage(x.canvas, 0, 0); for (let i = 0; i < 3; i++) x.drawImage(t, 0, 0); x.globalCompositeOperation = "source-over"; });   // 自己乘自己几遍，反差拉大
/** 蝴蝶结吊牌上的字。图摆在 (x0, y0)，宽 w */
export function dayTag(c, x0, y0, w, day) {
  const q = w / 1536; c.save(); c.translate(x0 + 768 * q, y0 + 706 * q); c.scale(q, q); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#b01838";
  c.font = `23px ${FONT}`; c.fillText("第", -31, -10); c.fillText("天", 32, -10); c.font = `32px ${FONT}`; c.fillText(day, 0, -10); paw(c, 0, 34, 9); c.restore();
}

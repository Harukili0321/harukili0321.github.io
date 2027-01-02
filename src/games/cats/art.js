// 窗外那块搁板上的一切，都是现画的：雨棚、小灯、罐头、纸箱、猫、爪印。一格是一毫米，(0, 0) 是搁板正中，往上是负的
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = t => t * t * (3 - 2 * t);
/** 纸箱的半宽、高 */
export const BOX = { w: 78, h: 86 };
/** 东西和猫各在搁板的哪儿：罐头、纸箱、蹲在罐头旁边的、蹲在纸箱旁边的。靠右一点的地方，手机上会被趴在显示器上的猫娘挡住 */
export const PLACE = { can: -104, box: -88, cat: 24, beside: 50, peek: 42 };
export const BOARD = { w: 480, h: 540, x: 260, y: 455 };   // 画布多大，搁板正中在画布的哪儿

/** 四只猫。换几个数就是另一只：w 身子多宽，h 肩多高，head 头多宽，round 脸多圆，ear 耳朵多高，gap 两耳隔多开，eye 眼睛颜色，lid 眼睛多大，slit 瞳孔多宽 */
export const LOOKS = {
  coal: { w: 96, h: 92, head: 56, round: .86, ear: 30, gap: .62, eye: "#ffc23d", lid: 1.12, slit: .62, tail: "wrap" },
  cube: { w: 70, h: 110, head: 49, round: .84, ear: 40, gap: .60, eye: "#6fd8ff", lid: 1.10, slit: .55, tail: "none" },
  dusk: { w: 56, h: 158, head: 42, round: .88, ear: 47, gap: .54, eye: "#8dffae", lid: .92, slit: .22, tail: "tall", nick: true },
  disc: { w: 80, h: 134, head: 50, round: .84, ear: 36, gap: .66, eye: "#ff93dc", lid: 1.0, slit: .40, tail: "plume", fluff: true },
};
const INK = "#06060d", EDGE = "#ffcf9a", COOL = "#7fb4d8";

const oval = (c, x, y, a, b, r = 0) => { c.beginPath(); c.ellipse(x, y, a, b, r, 0, TAU); };
/** 照着 path 填黑，再沿着里侧描一道光：上面是小灯照的暖色，下面是街上的冷色 */
function solid(c, path, top, low, rim = 1) {
  c.fillStyle = INK;
  c.fill(path);
  if (!rim) return;
  c.save();
  c.clip(path);
  const g = c.createLinearGradient(0, top, 0, low);
  g.addColorStop(0, EDGE); g.addColorStop(.55, COOL); g.addColorStop(1, "#2b4058");
  c.strokeStyle = g;
  for (const [w, a] of [[13, .10], [7, .16], [2.6, .50]]) { c.lineWidth = w; c.globalAlpha = a * rim; c.stroke(path); }
  c.restore();
}

/** 毛茸茸的边：沿着一圈点，每一段往外翘一撮，尖朝下 */
function tufts(p, pts) { p.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [x, y] = pts[i], dx = x - a, dy = y - b, L = Math.hypot(dx, dy) || 1, k = Math.min(.30, 7 / L), f = dy > 0 ? .78 : .22, tx = a + dx * f + dy * k, ty = b + dy * f - dx * k + 3; p.quadraticCurveTo(a + dx * f * .5 + dy * k * .9, b + dy * f * .5 - dx * k * .9, tx, ty); p.quadraticCurveTo(a + dx * (f + 1) * .5 + dy * k * .5, b + dy * (f + 1) * .5 - dx * k * .5, x, y); } p.closePath(); }

function tail(c, k, t, L, rim) {
  const s = Math.sin(t * 1.15), q = Math.sin(t * 1.15 - .9), p = new Path2D();
  const line = (w, pts) => { // 从根到梢，慢慢变细的一条
    const n = 40, at = u => { const m = 1 - u, [a, b, d, e] = pts; return [0, 1].map(i => m ** 3 * a[i] + 3 * m * m * u * b[i] + 3 * m * u * u * d[i] + u ** 3 * e[i]); }, left = [], right = [];
    for (let i = 0; i <= n; i++) { const u = i / n, [x, y] = at(u), [x1, y1] = at(Math.min(1, u + .01)), [x0, y0] = at(Math.max(0, u - .01)), l = Math.hypot(x1 - x0, y1 - y0) || 1, r = w(u) * Math.sqrt(1 - Math.max(0, (u - .88) / .12) ** 2); left.push([x - (y1 - y0) / l * r, y + (x1 - x0) / l * r]); right.unshift([x + (y1 - y0) / l * r, y - (x1 - x0) / l * r]); }
    [...left, ...right].forEach((v, i) => (i ? p.lineTo(...v) : p.moveTo(...v))); p.closePath();
  };
  if (k === "wrap") line(u => 11 - 3 * u, [[L.w * .7, -10], [L.w * 1.12, -4], [L.w * .7, 5 - 4 * Math.max(0, s)], [L.w * .10, -8 - 7 * Math.max(0, s)]]);
  if (k === "tall") line(u => 8.5 - 2.5 * u, [[L.w * .55, -14], [L.w * 1.9 + 8 * s, -8], [L.w * 1.05 + 12 * q, -120], [L.w * 1.75 + 26 * q, -168 - 6 * s]]);
  if (k === "plume") line(u => 10 + 19 * Math.sin(Math.min(1, u * 1.06) * Math.PI * .86) ** 1.3, [[L.w * .5, -14], [L.w * 1.45, -8], [L.w * 1.28 + 8 * s, -70], [L.w * 1.10 + 20 * q, -112]]);
  solid(c, p, -170, 0, rim);
}

/** 一双眼睛和看得见的一点点脸。look 往哪边看（-1 到 1），open 睁多开 */
function face(c, L, { look = [0, 0], open = 1, happy = 0, lit = 1 }) {
  const r = L.head, ex = r * .43, ey = r * .02, a = r * .235 * L.lid, b = r * .225 * L.lid;
  for (const s of [-1, 1]) {
    c.save();
    c.translate(s * ex + look[0] * 2.4, ey + look[1] * 2);
    c.rotate(s * -.16);
    if (happy > .5 || open < .12) { // 眯成一条缝
      c.strokeStyle = L.eye; c.globalAlpha = .9 * lit; c.lineWidth = 3.4; c.lineCap = "round";
      c.beginPath(); c.arc(0, happy > .5 ? 5 : -5, a * .92, happy > .5 ? Math.PI * 1.18 : Math.PI * .18, happy > .5 ? Math.PI * 1.82 : Math.PI * .82); c.stroke();
    } else {
      c.scale(1, Math.min(1, open));
      c.beginPath(); c.moveTo(-a, 0); c.quadraticCurveTo(-a * .5, -b * 1.35, a * .15, -b); c.quadraticCurveTo(a * .9, -b * .7, a, 0); c.quadraticCurveTo(a * .4, b * 1.3, -a * .25, b * .95); c.quadraticCurveTo(-a * .8, b * .6, -a, 0);
      c.fillStyle = L.eye; c.globalAlpha = lit; c.shadowColor = L.eye; c.shadowBlur = 16 * lit; c.fill(); c.shadowBlur = 0;
      c.clip();
      c.fillStyle = "#07060c"; c.globalAlpha = 1; oval(c, look[0] * a * .34, look[1] * b * .25, a * L.slit * .62, b * .90); c.fill();
      c.fillStyle = "#fff"; oval(c, look[0] * a * .34 - a * .30, -b * .42, a * .17, a * .17); c.fill();
    }
    c.restore();
  }
  c.save(); // 鼻头和胡子，要凑近才看得到
  c.globalAlpha = .55; c.fillStyle = "#c98a94"; c.beginPath(); c.moveTo(-4, r * .30); c.lineTo(4, r * .30); c.lineTo(0, r * .30 + 4.5); c.fill();
  c.strokeStyle = COOL; c.globalAlpha = .34; c.lineWidth = 1.1; c.beginPath();
  for (const s of [-1, 1]) for (const i of [-1, 0, 1]) { c.moveTo(s * r * .42, r * .36 + i * 4); c.quadraticCurveTo(s * r * .85, r * .30 + i * 8, s * r * 1.28, r * .34 + i * 13); }
  c.stroke(); c.restore();
}

function head(c, L, { tilt = 0, ears = 0, ...o }, rim) {
  const r = L.head, k = L.round, p = new Path2D();
  c.save();
  c.rotate(tilt);
  for (const s of [-1, 1]) { // 耳朵：根在头上，尖朝外；ears 抖一下
    const f = s > 0 ? ears : 0, x0 = s * r * (L.gap - .40), x1 = s * r * .93, top = [s * r * (L.gap + .16 + f * .16), -r * k * .62 - L.ear * (1 - f * .16)];
    p.moveTo(x0, -r * k * .80);
    p.quadraticCurveTo(s * r * (L.gap - .16), -r * k * .86 - L.ear * .52, ...top);
    if (L.nick && s > 0) { p.lineTo(top[0] + 1.5, top[1] + L.ear * .30); p.lineTo(top[0] - 7, top[1] + L.ear * .36); p.lineTo(top[0] + 5, top[1] + L.ear * .50); }   // 缺了一个小口
    p.quadraticCurveTo(s * r * .98, -r * k * .72, x1, -r * k * .18);
    p.lineTo(0, 0); p.closePath();
  }
  const f = new Path2D();
  if (L.fluff) { const pts = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU - Math.PI / 2, low = Math.max(0, Math.sin(a)); pts.push([Math.cos(a) * r * (1 + .10 * low), Math.sin(a) * r * k * (1 + .06 * low)]); } pts.push(pts[0]); tufts(f, pts); } else {
    f.moveTo(0, -r * k * .92); f.bezierCurveTo(r * .62, -r * k * 1.02, r * 1.02, -r * k * .42, r, r * k * .10); f.bezierCurveTo(r * .98, r * k * .66, r * .50, r * k * .98, 0, r * k * .98);
    f.bezierCurveTo(-r * .50, r * k * .98, -r * .98, r * k * .66, -r, r * k * .10); f.bezierCurveTo(-r * 1.02, -r * k * .42, -r * .62, -r * k * 1.02, 0, -r * k * .92); f.closePath();
  }
  solid(c, p, -r * 1.7, 0, rim);
  c.save(); c.globalAlpha = .20 * rim; c.fillStyle = "#ff9fb4"; // 耳朵里透一点光
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * r * (L.gap - .10), -r * k * .80); c.lineTo(s * r * (L.gap + .13), -r * k * .60 - L.ear * .74); c.lineTo(s * r * .80, -r * k * .50); c.fill(); }
  c.restore();
  solid(c, f, -r * 1.2, r, rim);
  c.fillStyle = INK; oval(c, 0, -r * k * .30, r * .70, r * k * .52); c.fill();
  face(c, L, o);
  c.restore();
}

/** 画一只猫，脚踩在 (0, 0)。o：t 第几秒，look 看哪边，open 眼睛睁多开，happy 眯眼笑，tilt 歪头，ears 抖耳朵，down 低头吃东西，box 蹲在箱子里（只露出头和爪子），sunk 缩进去多少，rim 描边多亮 */
export function cat(c, id, o = {}) {
  const L = LOOKS[id], { t = 0, down = 0, box, sunk = 0, rim = 1 } = o, breath = Math.sin(t * 1.9) * 1.4;
  if (box) {
    c.save(); c.translate(0, -box - L.head * .44 + sunk * L.head * 1.1 + breath * .6); head(c, L, o, rim); c.restore();
    return;
  }
  tail(c, L.tail === "wrap" ? null : L.tail, t, L, rim);
  const { w, h } = L, H = h + breath, p = new Path2D();
  if (L.fluff) tufts(p, [[-w * .62, 0], [-w * .86, -H * .16], [-w * .90, -H * .34], [-w * .78, -H * .54], [-w * .66, -H * .74], [-w * .48, -H * .98], [w * .48, -H * .98], [w * .66, -H * .74], [w * .78, -H * .54], [w * .90, -H * .34], [w * .86, -H * .16], [w * .62, 0]]);
  else {
    p.moveTo(-w * .74, 0); p.bezierCurveTo(-w * 1.12, -H * .06, -w * 1.02, -H * .50, -w * .70, -H * .74); p.bezierCurveTo(-w * .56, -H * .90, -w * .50, -H * .98, -w * .40, -H * 1.12);
    p.lineTo(w * .40, -H * 1.12); p.bezierCurveTo(w * .50, -H * .98, w * .56, -H * .90, w * .70, -H * .74); p.bezierCurveTo(w * 1.02, -H * .50, w * 1.12, -H * .06, w * .74, 0); p.closePath();
  }
  solid(c, p, -H * 1.3, 0, rim);
  c.save(); c.strokeStyle = COOL; c.globalAlpha = .20 * rim; c.lineWidth = 2; c.lineCap = "round"; c.beginPath();   // 前腿中间的缝、脚趾
  c.moveTo(0, -H * .44); c.lineTo(0, -5); for (const s of [-1, 1]) { c.moveTo(s * w * .40, -H * .30); c.quadraticCurveTo(s * w * .44, -14, s * w * .46, -5); for (const i of [.16, .28]) { c.moveTo(s * w * i, -7); c.lineTo(s * w * i, -1); } }
  c.stroke(); c.restore();
  if (L.tail === "wrap") tail(c, "wrap", t, L, rim);
  c.save(); c.translate(down * -14, -H * 1.0 - L.head * .42 + down * L.head * .62); head(c, L, { ...o, tilt: (o.tilt ?? 0) - down * .16 }, rim); c.restore();
}
/** 搭在箱子边上的两只爪子，要画在箱子前面 */
export function paws(c, box, sunk = 0, rim = 1) {
  if (sunk > .7) return;
  for (const s of [-1, 1]) { const p = new Path2D(); p.roundRect(s * 34 - 13, -box - 9 + sunk * 12, 26, 25, 11); solid(c, p, -box - 10, -box + 16, rim); c.save(); c.strokeStyle = COOL; c.globalAlpha = .35 * rim; c.lineWidth = 1.6; c.beginPath(); for (const i of [-4, 4]) { c.moveTo(s * 34 + i, -box + 7); c.lineTo(s * 34 + i, -box + 14); } c.stroke(); c.restore(); }
}

// ---- 放在搁板上的东西
export const THINGS = {
  can(c) { // 打开的鱼罐头，盖子还翘着
    const w = 33, h = 27, g = c.createLinearGradient(-w, 0, w, 0);
    for (const [k, v] of [[0, "#7d5a34"], [.25, "#ecca8c"], [.5, "#c8904a"], [.8, "#8a5f34"], [1, "#4d3521"]]) g.addColorStop(k, v);
    c.fillStyle = "#b9a28a"; c.save(); c.translate(w * .72, -h - 4); c.rotate(-1.08); oval(c, 20, 0, 24, 7.5); c.fill(); c.strokeStyle = "#ecd6b0"; c.lineWidth = 1.6; c.stroke(); c.restore();
    c.fillStyle = g; c.beginPath(); c.ellipse(0, -4, w, 7, 0, 0, Math.PI); c.lineTo(-w, -h); c.ellipse(0, -h, w, 7, 0, Math.PI, 0, true); c.lineTo(w, -4); c.fill();
    c.fillStyle = "#c33d5c"; c.beginPath(); c.moveTo(-w, -h + 6); c.quadraticCurveTo(0, -h + 20, w, -h + 6); c.lineTo(w, -8); c.quadraticCurveTo(0, 6, -w, -8); c.fill();
    c.fillStyle = "#ecd9b8"; oval(c, -3, -8, 11, 4.6); c.fill(); c.beginPath(); c.moveTo(6, -8); c.lineTo(15, -13); c.lineTo(15, -3); c.fill(); c.fillStyle = "#7a2338"; oval(c, -9, -9, 1.3, 1.3); c.fill();
    c.fillStyle = "#e8cfa8"; oval(c, 0, -h, w, 7); c.fill(); c.fillStyle = "#9a5a3c"; oval(c, 0, -h + .5, w - 4, 5); c.fill(); c.fillStyle = "#e2a277"; for (const [x, y, a] of [[-12, -1, 8], [3, 1, 9], [15, -1, 6]]) { oval(c, x, -h + y, a, 2.4, -.1); c.fill(); }
  },
  box(c, h = BOX.h) { // 纸箱，敞着口。back 是后面那片，先画
    const { w } = BOX;
    c.fillStyle = "#b98650"; c.fillRect(-w, -h, w * 2, h);
    const g = c.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, "rgb(255 226 170 / .35)"); g.addColorStop(1, "rgb(40 20 20 / .45)"); c.fillStyle = g; c.fillRect(-w, -h, w * 2, h);
    for (const s of [-1, 1]) { c.fillStyle = s < 0 ? "#cf9c62" : "#a87642"; c.beginPath(); c.moveTo(s * w, -h); c.lineTo(s * (w + 25), -h + 25); c.lineTo(s * (w + 23), -h + 31); c.lineTo(s * w, -h + 8); c.fill(); }
    c.fillStyle = "rgb(255 236 200 / .55)"; c.fillRect(-w, -h, w * 2, 3); c.fillStyle = "rgb(255 240 210 / .32)"; c.fillRect(-15, -h + 3, 30, h - 3);
    c.fillStyle = "#7a4c28"; print(c, 45, -33, 14, .1);
  },
  back(c, h = BOX.h) { const { w } = BOX; c.fillStyle = "#5d3f28"; c.beginPath(); c.moveTo(-w, -h); c.lineTo(12 - w, -h - 15); c.lineTo(w - 12, -h - 15); c.lineTo(w, -h); c.fill(); },
};
/** 一个爪印，填上现在的颜色 */
export function print(c, x, y, r, a = 0) {
  c.save(); c.translate(x, y); c.rotate(a);
  c.beginPath(); c.moveTo(0, -r * .10); c.bezierCurveTo(r * .42, -r * .10, r * .80, r * .52, r * .52, r * .78); c.bezierCurveTo(r * .30, r * .96, r * .16, r * .74, 0, r * .74); c.bezierCurveTo(-r * .16, r * .74, -r * .30, r * .96, -r * .52, r * .78); c.bezierCurveTo(-r * .80, r * .52, -r * .42, -r * .10, 0, -r * .10); c.fill();
  for (const [i, j, t] of [[-.70, -.18, -.35], [-.27, -.62, -.12], [.27, -.62, .12], [.70, -.18, .35]]) { oval(c, i * r, j * r, r * .20, r * .29, t); c.fill(); }
  c.restore();
}

/** 玻璃上的湿爪印：一串四个。爪子抹掉了雾，中间是深的，边上挤出一圈亮水。四只猫各走各的路，躲开纸箱、小灯，和手机上右边的猫娘 */
const PATHS = [[[-152, -118, .10], [-112, -164, .24], [-148, -212, .06], [-106, -256, .22]], [[-52, -262, 1.15], [-4, -288, 1.35], [46, -266, 1.5], [94, -290, 1.4]], [[86, -52, -.12], [122, -98, -.24], [88, -146, -.06], [124, -194, -.18]], [[-46, -34, .12], [-4, -78, .26], [-44, -126, .06], [-2, -172, .22]]];
const FEET = { coal: 23, cube: 17, dusk: 19, disc: 25 };
export function prints(c, list) {
  for (const { id, spot, k } of list) for (const [i, [x, y, a]] of PATHS[spot].entries()) {
    const r = FEET[id], q = k * (1 - i * .10);
    c.save();
    c.globalAlpha = q * .55; c.fillStyle = "#dff2fb"; print(c, x - .8, y - 1, r * 1.07, a);
    c.globalAlpha = q * .88; c.fillStyle = "#16283a"; print(c, x, y + .4, r, a);
    c.globalAlpha = q * .8; c.fillStyle = "#f2fbff"; oval(c, x - r * .20, y + r * .22, r * .15, r * .07, -.5); c.fill();
    if (i === 1) { c.globalAlpha = q * .75; c.fillStyle = "#dff1fa"; c.beginPath(); c.roundRect(x + r * .2, y + r * .8, 2.6, 26, 1.3); c.fill(); oval(c, x + r * .2 + 1.3, y + r * .8 + 26, 3.2, 4.4); c.fill(); }   // 有一个往下淌
    c.restore();
  }
}

/** 搁板、雨棚、小灯。drip 0 到 1：棚沿上的水滴落到哪儿了；wet 雨下得多大；lamp 灯多亮 */
export function ledge(c, { drip = 0, wet = 1, lamp = 1 }) {
  c.fillStyle = "#1a1c28"; c.fillRect(-190, 2, 380, 15); c.fillStyle = "#0b0c14"; c.fillRect(-190, 13, 380, 9);   // 搁板
  c.fillStyle = "#5b6076"; c.fillRect(-190, 0, 380, 3); c.fillStyle = "#ff7fc4"; c.fillRect(-190, 13, 380, 2.4);
  c.fillStyle = "#171924"; for (const x of [-184, 180]) c.fillRect(x, -380, 4, 382);                                                            // 两边吊着的杆子
  const top = -432, low = -372, n = 8, w = 380 / n;                                                               // 雨棚
  for (let i = 0; i < n; i++) {
    const x = -190 + i * w, g = c.createLinearGradient(0, top, 0, low + 14), on = i % 2; g.addColorStop(0, on ? "#4a4358" : "#371433"); g.addColorStop(1, on ? "#d8c6cf" : "#a8386f");
    c.fillStyle = g; c.beginPath(); c.moveTo(x * .93, top); c.lineTo((x + w) * .93, top); c.lineTo(x + w, low); c.arc(x + w / 2, low, w / 2, 0, Math.PI); c.closePath(); c.fill();
  }
  if (wet > .05) for (let i = 0; i < n; i++) { const u = (drip * (1 + i % 3 * .22) + i * .37) % 1, x = -190 + (i + .5) * w, y = low + w / 2 + 330 * u * u; c.globalAlpha = wet * .55 * (1 - u * .4); c.fillStyle = "#bfe4f4"; oval(c, x, y, 1.5, 3 + 7 * u); c.fill(); }
  c.globalAlpha = 1;
  c.strokeStyle = "#0c0d15"; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-6, low + 10); c.lineTo(-6, -346); c.stroke();                                // 小灯
  c.fillStyle = "#0e0f18"; c.beginPath(); c.moveTo(-14, -346); c.lineTo(2, -346); c.lineTo(17, -330); c.lineTo(-29, -330); c.fill();
  c.save(); c.fillStyle = lamp > .3 ? "#fff0c4" : "#9d8f78"; c.shadowColor = "#ffc06a"; c.shadowBlur = 26 * lamp; oval(c, -6, -327, 10, 8); c.fill(); c.restore();
}

/** 从搁板后面探出头，两只爪子扒着边。k 探出来几成。先画这个，再画搁板，再画 grip */
export function peek(c, id, k, o) { c.save(); c.beginPath(); c.rect(-240, -300, 480, 302); c.clip(); c.translate(PLACE.peek, (1 - ease(k)) * 118); cat(c, id, { ...o, box: .01, sunk: 0 }); c.restore(); }
export function grip(c, k) { if (k < .5) return; c.save(); c.translate(PLACE.peek, (1 - ease(k)) * 60); paws(c, 0); c.restore(); }

/** 猫和东西怎么摆。o.jump 跳上来到第几成（0 还在下面，1 站稳了） */
export function scene(c, { thing, id, jump = 1, ...o }) {
  const inBox = thing === "box" && id === "cube", H = BOX.h, at = PLACE[thing];
  if (thing === "box") { c.save(); c.translate(at, 0); THINGS.back(c, H); if (inBox) cat(c, id, { ...o, box: H, sunk: Math.max(o.sunk ?? 0, 1 - ease(jump)) }); if (inBox && jump < 1) c.rotate(Math.sin(jump * 40) * .02 * (1 - jump)); THINGS.box(c, H); if (inBox) paws(c, H, Math.max(o.sunk ?? 0, 1 - ease(jump)), o.rim); c.restore(); }
  if (thing === "can") { c.save(); c.translate(at, 0); THINGS.can(c); c.restore(); }
  if (id && !inBox) {
    const u = clamp(jump, 0, 1), y = u < .72 ? 300 * (1 - Math.sin(u / .72 * Math.PI * .5) ** .9) - 34 * Math.sin(u / .72 * Math.PI) : 0, q = u >= .72 && u < 1 ? Math.sin((u - .72) / .28 * Math.PI) * .10 : 0;
    c.save(); c.translate(thing === "box" ? PLACE.beside : PLACE.cat, y); if (thing === "box") c.scale(.86, .86); c.scale(1 + q * .7, 1 - q); cat(c, id, { ...o, down: thing === "can" ? o.down : 0 }); c.restore();
  }
}

const HINTS = { // 四样东西的小图：按钮上、猫头上冒出来的、相册里还没拍到的，都是同一个，好对得上
  can(c) { c.translate(0, 13); THINGS.can(c); }, box(c) { c.translate(0, 18); c.scale(.40, .40); THINGS.back(c); THINGS.box(c); },
  dim(c) { // 吊灯，灭着的，划了一道
    c.fillStyle = "#8f86c4"; c.fillRect(-1.6, -27, 3.2, 14); c.beginPath(); c.moveTo(-9, -14); c.lineTo(9, -14); c.lineTo(24, 7); c.lineTo(-24, 7); c.fill(); c.fillStyle = "#ffd98a"; c.beginPath(); c.arc(0, 8, 9, 0, Math.PI); c.fill();
    c.lineCap = "round"; c.lineWidth = 9; c.strokeStyle = "#1c1440"; c.beginPath(); c.moveTo(-22, 20); c.lineTo(22, -24); c.stroke(); c.lineWidth = 4.6; c.strokeStyle = "#ff7fb8"; c.stroke();
  },
  song(c) { c.fillStyle = "#ff9fd0"; for (const x of [-13, 13]) { oval(c, x - 5, 14, 8, 6, -.35); c.fill(); c.fillRect(x, -16, 3.6, 30); } c.beginPath(); c.moveTo(-13, -20); c.lineTo(16.6, -26); c.lineTo(16.6, -16); c.lineTo(-13, -10); c.fill(); },
};

/** 画一个小图，占满整张画布 */
export function icon(canvas, name) { const c = canvas.getContext("2d"), k = canvas.width / 64; c.clearRect(0, 0, canvas.width, canvas.height); c.save(); c.translate(canvas.width / 2, canvas.height / 2); c.scale(k, k); HINTS[name](c); c.restore(); return canvas; }

/** 天色：夜里、傍晚、白天，从上到下三种颜色 */
const AIR = { night: ["#0a2030", "#12404c", "#1b5a60"], dusk: ["#5a4a94", "#d9728a", "#ffb072"], day: ["#6fb0ea", "#a8d0f0", "#e2eef6"] };
const rand = n => { let s = n * 9301 + 49297; return () => (s = (s * 9301 + 49297) % 233280) / 233280; };
/** 一张照片，宽 w 高 h。rec 是拍的时候记下的：air 天色，rain 下没下雨，thing 放着什么；没有 rec 就画它喜欢什么 */
export function photo(canvas, { id, want }, rec) {
  const { width: w, height: h } = canvas, c = canvas.getContext("2d"), k = w / 400, r = rand(id.charCodeAt(0) + id.charCodeAt(2));
  c.save();
  if (!rec) {
    c.fillStyle = "#171033"; c.fillRect(0, 0, w, h); c.fillStyle = "#231a4c"; print(c, w / 2, h * .47, h * .40, -.12);
    c.translate(w / 2, h * .52); c.scale(k * 1.5, k * 1.5); HINTS[want](c);
    c.restore(); return canvas;
  }
  const g = c.createLinearGradient(0, 0, 0, h), night = rec.air === "night", lamp = rec.dim ? 0 : night ? 1 : rec.air === "dusk" ? .7 : 0;
  AIR[rec.air].forEach((v, i) => g.addColorStop(i / 2, v)); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.save(); c.globalCompositeOperation = day(rec) ? "soft-light" : "lighter"; // 远处的灯，虚成一个个圆
  for (let i = 0; i < 26; i++) { const a = [ "#2ff0ff", "#ff4fa8", "#ffc25a", "#8a6bff" ][i % 4]; c.globalAlpha = .07 + r() * .16; c.fillStyle = a; oval(c, r() * w, r() * h, (8 + r() * 24) * k, (8 + r() * 24) * k); c.fill(); }
  c.restore();
  c.translate(w / 2, h * .90); c.scale(k, k); c.translate(-(rec.thing === "box" ? (id === "cube" ? PLACE.box : -14) : -20), 0);
  if (lamp) { const q = c.createRadialGradient(-6, -190, 10, -6, -170, 230); q.addColorStop(0, `rgb(255 178 96 / ${.62 * lamp})`); q.addColorStop(1, "rgb(255 140 80 / 0)"); c.fillStyle = q; c.fillRect(-400, -500, 800, 700); }
  ledge(c, { drip: r(), wet: rec.rain ? 1 : 0, lamp }); scene(c, { thing: rec.thing, id, t: r() * 6, look: [0, .1], tilt: (r() - .5) * .10 });
  c.restore(); c.save();
  if (rec.rain) for (let i = 0; i < 90; i++) { // 玻璃上的水珠
    const x = r() * w, y = r() * h, a = (.8 + r() * r() * 4.2) * k, q = c.createRadialGradient(x, y + a * .5, a * .1, x, y, a);
    q.addColorStop(0, "rgb(225 245 255 / .34)"); q.addColorStop(.75, "rgb(120 170 190 / .16)"); q.addColorStop(1, "rgb(10 20 30 / .30)"); c.fillStyle = q; oval(c, x, y, a * .86, a); c.fill(); c.fillStyle = "rgb(255 255 255 / .7)"; oval(c, x - a * .28, y - a * .36, a * .16, a * .16); c.fill();
  }
  const v = c.createRadialGradient(w / 2, h / 2, h * .35, w / 2, h / 2, w * .68); v.addColorStop(0, "rgb(6 4 16 / 0)"); v.addColorStop(1, "rgb(6 4 16 / .5)"); c.fillStyle = v; c.fillRect(0, 0, w, h);
  c.restore();
  return canvas;
}
const day = rec => rec.air === "day";

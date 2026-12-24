// 书的样子：书脊、封面、封底都是现场画的，没有图片。图案按书的内容配，在 books.json 里用 art 指定
import { canvas } from "./gl.js";

const TAU = Math.PI * 2;
const CLEAN = '"HK Display", "MiSans", "PingFang SC", "Microsoft YaHei UI", sans-serif', SONG = '"HK Song", "Songti SC", "STSong", "Noto Serif SC", "SimSun", serif';
export const FACES = { song: SONG, brush: `"HK Brush", "Kaiti SC", "KaiTi", ${SONG}`, slim: `"HK Slim", ${SONG}`, clean: CLEAN };

// 底色由书架上那本书定（渲染时就是这个颜色），每种底色配两套字色和点缀色
const INKS = {
  "#26203a": ["#eee6d6", "#e8a856", "#c3b6f7", "#f0b4ce"], "#4a3a8c": ["#f3edff", "#f2b85c", "#ffd0e2", "#8fd0e0"], "#7660cc": ["#fff6e6", "#ffd27a", "#221a44", "#ffd0e2"], "#b0a0f0": ["#2a1f58", "#d8406c", "#3a2a78", "#fff2c8"],
  "#e8e2f6": ["#3a2f7a", "#e0567c", "#1e5c6c", "#e8953a"], "#f0b4ce": ["#5a1f3c", "#ffffff", "#3a2a78", "#fff0a8"], "#ce5c7a": ["#fff3e4", "#2b1e40", "#2a1630", "#ffd8a0"], "#7a223a": ["#f4dfc2", "#e8a856", "#f7c9d6", "#e8705a"],
  "#e8a856": ["#3b2140", "#b8323f", "#1f3a4c", "#fff4dc"], "#c4703c": ["#fff1dc", "#2b1c3a", "#2b1830", "#ffe0a0"], "#eee4ce": ["#3d2a4a", "#c2483e", "#23485a", "#e08a3a"], "#344670": ["#f2ead8", "#e8a856", "#cfe0f5", "#f08a8a"],
  "#1e5c6c": ["#f4ead2", "#f0a050", "#d4f0ea", "#f0b4ce"], "#2c4e3e": ["#efe6c8", "#d9a24a", "#cfe6c4", "#f0a8a0"], "#8e9e6e": ["#26301f", "#f7efd2", "#2f2440", "#fff3c0"], "#16161c": ["#f0ead8", "#e0524a", "#e8a856", "#8a9af4"],
  "#9692a0": ["#211d2c", "#f5efdc", "#2a2350", "#f7d0a0"], "#583c30": ["#f2dfc0", "#e89a50", "#ffd9c0", "#9fc0a0"],
};
// 四套丛书各自的样子：底色、字色、点缀，书脊连起来是一整幅画
const SETS = [
  { bg: "#e2def8", ink: "#3a2882", a: "#6c54d6", strip: "cloud" }, { bg: "#1c264e", ink: "#ecf0fa", a: "#ec5c5c", strip: "rain" },
  { bg: "#f6c4da", ink: "#5c3478", a: "#fff6fa", strip: "cat" }, { bg: "#f0e9d6", ink: "#3e543a", a: "#d6606e", strip: "tree" },
];

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return "#" + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
export const hash = s => [...s].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);
/** 固定种子的随机数：同一本书每次画出来都一样 */
function seeded(n) { return () => { n = n + 0x6d2b79f5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** 这本书的配色：底、字、点缀，和两档介于底和字之间的颜色 */
export function colors(book, slot) {
  const s = SETS[slot.set], pair = s ? [s.ink, s.a] : (k => { const i = INKS[slot.bg] ?? INKS["#26203a"]; return k ? i.slice(2) : i.slice(0, 2); })(hash(book.title) >>> 5 & 1), bg = s?.bg ?? slot.bg;
  return { bg, ink: pair[0], a: pair[1], b: mix(bg, pair[0], .16), c: mix(bg, pair[0], .40) };
}

// ---- 画图的小工具。坐标系：图案宽 100，高 H
function pen(c) {
  const path = p => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); };
  const g = {
    c,
    disc(x, y, r, col, ry = r, turn = 0) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, ry, turn, 0, TAU); c.fill(); },
    ring(x, y, r, w, col, from = 0, to = TAU, ry = r, turn = 0) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.ellipse(x, y, r, ry, turn, from, to); c.stroke(); },
    rect(x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); },
    poly(p, col) { c.fillStyle = col; path(p); c.closePath(); c.fill(); },
    line(p, w, col) { c.strokeStyle = col; c.lineWidth = w; path(p); c.stroke(); },
    /** 平滑曲线：path 语法写形状，省事 */
    shape(d, col, w) { const p = new Path2D(d); if (w) { c.strokeStyle = col; c.lineWidth = w; c.stroke(p); } else { c.fillStyle = col; c.fill(p); } },
    /** 波浪起伏的一片，从 y 一直填到底 */
    wave(y, amp, freq, phase, col, H) {
      const p = [[-2, H + 2]];
      for (let x = -2; x <= 102; x += 2) p.push([x, y + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.3 + phase * 1.7) * amp * .3]);
      g.poly([...p, [102, H + 2]], col);
    },
    star(x, y, r, col, k = .26) {
      c.fillStyle = col; c.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4, b = a + TAU / 4;
        if (!i) c.moveTo(x + r, y);
        c.quadraticCurveTo(x + (Math.cos(a) + Math.cos(b)) * k * r / 2, y + (Math.sin(a) + Math.sin(b)) * k * r / 2, x + Math.cos(b) * r, y + Math.sin(b) * r);
      }
      c.fill();
    },
    at(x, y, turn, k, f) { c.save(); c.translate(x, y); c.rotate(turn); c.scale(k, k); f(); c.restore(); },
  };
  return g;
}

const range = n => [...Array(n).keys()];

/** 图案。g 画笔，H 高，p 配色，r 随机数 */
const ART = {
  moon(g, H, p, r) { g.disc(62, H * .38, 24, p.a); g.disc(54, H * .34, 20, mix(p.a, p.bg, .16)); for (const i of range(3)) g.wave(H * (.70 + i * .10), 2.6, .06 + i * .02, i * 2 + r() * 4, [p.b, p.c, mix(p.c, p.ink, .5)][i], H); },
  moons(g, H, p) {
    g.disc(38, H * .34, 20, p.a); g.disc(74, H * .22, 8, mix(p.a, "#8fd6a0", .75));
    for (const i of range(9)) g.rect(4 + i * 11, H * (.72 + (i * 37 % 11) * .012), 9.4, H, i % 3 ? p.c : p.ink);
    g.line([[0, H * .70], [100, H * .64]], 1.6, p.ink);
  },
  suns(g, H, p) { g.disc(64, H * .30, 22, p.a); g.disc(27, H * .44, 12, mix(p.a, p.bg, .25)); g.disc(48, H * .60, 6, mix(p.a, p.bg, .45)); g.wave(H * .78, 3, .05, 1, p.c, H); g.wave(H * .88, 2, .08, 3, p.ink, H); },
  sun(g, H, p) {
    const y = H * .56; g.disc(50, y, 30, p.a);
    for (const i of range(6)) g.rect(0, y + 4 + i * 5.2, 100, 1 + i * .75, p.bg);
    g.line([[0, y + 1.6], [100, y + 1.6]], .9, p.ink);
    for (const i of range(4)) g.line([[8 + i * 7, y + 40 + i * 4], [92 - i * 9, y + 40 + i * 4]], .7, p.c);
  },
  wind(g, H, p, r) {
    const k = r() * 6; g.disc(74, H * .22, 9, p.a);
    for (const i of range(13)) g.line(range(56).map(j => [j * 2 - 5, H * (.34 + i * .045) + Math.sin(j * .11 + i * .42 + k) * (9 - i * .4)]), i % 4 === 1 ? 1.7 : .8, i % 4 === 1 ? p.ink : p.c);
  },
  trees(g, H, p, r) {
    g.disc(62, H * .34, 17, p.a);
    for (const k of range(3)) {
      const n = [9, 7, 5][k];
      for (const i of range(n)) {
        const w = [2.2, 3.8, 6.4][k] * (.8 + r() * .4), x = (i + .15 + r() * .6) * 100 / n;
        g.poly([[x + w * .12, -2], [x + w * .88, -2], [x + w, H + 2], [x, H + 2]], [mix(p.b, p.c, .4), p.c, p.ink][k]);
        if (k) g.poly([[x + w * .5, H * (.18 + r() * .3)], [x + w * (r() < .5 ? 3.4 : -2.4), H * (.06 + r() * .1)], [x + w * .5, H * (.24 + r() * .3)]], [0, p.c, p.ink][k]);
      }
    }
    g.wave(H * .92, 1.6, .09, 2, p.ink, H);
  },
  tree(g, H, p, r) {
    const y = H * .40; g.shape(`M46 ${H * .86} Q49 ${H * .62} 44 ${H * .46} L52 ${H * .54} L60 ${H * .42} Q55 ${H * .62} 57 ${H * .86}Z`, p.ink);
    for (const i of range(20)) { const a = r() * TAU, d = Math.sqrt(r()) * 27; g.disc(50 + Math.cos(a) * d, y + Math.sin(a) * d * .74, 6 + r() * 5, i % 5 ? (i % 2 ? p.c : mix(p.c, p.ink, .4)) : p.a); }
    g.line([[12, H * .86], [88, H * .86]], 1, p.ink);
  },
  wall(g, H, p) {
    const y0 = H * .40; g.disc(70, H * .19, 9, p.a);
    for (const j of range(Math.ceil((H - y0) / 7))) for (const i of range(9)) g.rect(i * 14 - (j % 2 ? 7 : 0), y0 + j * 7, 13.1, 6.1, (i * 7 + j * 3) % 5 === 0 ? p.c : mix(p.bg, p.ink, .27));
    g.shape(`M39 ${H + 2} V${H * .72} A11 11 0 0 1 61 ${H * .72} V${H + 2}Z`, p.ink); g.shape(`M43 ${H + 2} V${H * .73} A7 7 0 0 1 57 ${H * .73} V${H + 2}Z`, p.a);
  },
  spin(g, H, p) { const y = H * .5; for (const i of range(9)) g.ring(50, y, 6 + i * 4.6, 2.3, i % 3 === 2 ? p.a : i % 2 ? p.ink : p.c, i * .9, i * .9 + 4.3); g.disc(50, y, 2.6, p.a); },
  well(g, H, p) {
    const y = H * .52;
    for (const i of range(7)) g.disc(50, y + i * 1.1, 42 - i * 5.6, i === 6 ? p.a : mix(p.b, p.ink, i / 6.5));
    for (const i of range(22)) { const a = i / 22 * TAU; g.line([[50 + Math.cos(a) * 37.5, y + Math.sin(a) * 37.5], [50 + Math.cos(a) * 42, y + Math.sin(a) * 42]], .7, p.bg); }
  },
  sea(g, H, p, r) { const k = r() * 6; g.disc(30, H * .30, 13, p.a); for (const i of range(7)) g.wave(H * (.46 + i * .082), 3.4 - i * .2, .10 - i * .006, k + i * 1.9, mix(p.b, p.ink, i / 6.6), H); },
  boat(g, H, p) {
    const y = H * .60; g.disc(74, H * .24, 10, p.a); g.shape(`M22 ${y} L72 ${y} Q66 ${y + 11} 56 ${y + 11} L36 ${y + 11} Q27 ${y + 11} 22 ${y}Z`, p.ink);
    g.poly([[46, y - 3], [46, y - 38], [68, y - 3]], p.a); g.poly([[43.5, y - 3], [43.5, y - 30], [28, y - 3]], p.c);
    for (const i of range(7)) g.line([[6 + i * 5 % 17, y + 16 + i * 5.6], [94 - i * 7 % 23, y + 16 + i * 5.6]], .9, i % 2 ? p.c : p.ink);
  },
  city(g, H, p, r) {
    g.disc(76, H * .20, 8, p.a);
    for (const k of [0, 1]) for (let x = -2; x < 100;) {
      const w = 8 + r() * 11, h = H * (k ? .20 + r() * .30 : .36 + r() * .30); g.rect(x, H - h, w, h + 2, k ? p.ink : p.c);
      if (k) for (let y = H - h + 4; y < H - 3; y += 5) for (let u = x + 2; u < x + w - 2.4; u += 3.6) if (r() < .34) g.rect(u, y, 1.7, 2.2, r() < .75 ? p.a : p.bg);
      x += w + 1;
    }
  },
  bird(g, H, p) {
    g.disc(30, H * .28, 14, p.a);
    g.at(54, H * .50, -.12, 1, () => g.shape("M-40 -6 Q-22 -26 -4 -3 Q12 -30 42 -20 Q22 -12 9 7 Q20 11 26 19 Q8 17 -2 10 Q-14 9 -21 14 Q-19 6 -12 3 Q-24 -10 -40 -6Z", p.ink));
    for (const [x, y, s] of [[22, .72, .22], [38, .80, .16], [70, .76, .19]]) g.at(x, H * y, 0, s, () => g.shape("M-40 -6 Q-22 -26 0 0 Q20 -28 42 -12 Q20 -14 2 10 Q-20 -12 -40 -6Z", p.c));
  },
  cat(g, H, p) {
    const y = H * .86; g.disc(68, H * .27, 14, p.a);
    g.shape(`M30 ${y} Q26 ${y - 34} 40 ${y - 44} L36.5 ${y - 63} L46 ${y - 56} Q51 ${y - 58} 56 ${y - 56} L65 ${y - 63} L62.5 ${y - 44} Q76 ${y - 33} 72 ${y}Z`, p.ink);
    g.shape(`M71 ${y - 3} Q92 ${y - 4} 88 ${y - 24} Q86 ${y - 32} 80 ${y - 28}`, p.ink, 5); g.disc(45.5, y - 49, 1.7, p.a); g.disc(56, y - 49, 1.7, p.a);
    g.line([[8, y], [96, y]], 1, p.ink);
  },
  sheep(g, H, p) {
    const y = H * .54, w = mix("#ffffff", p.bg, .06), k = mix(p.ink, "#16101f", .5); g.disc(76, H * .20, 9, p.a);
    for (const x of [36, 43, 58, 65]) g.line([[x, y + 14], [x, y + 31]], 3, k);
    for (const [a, b, s] of [[34, 0, 12], [44, -9, 13], [57, -10, 13], [67, -1, 12], [60, 9, 13], [47, 10, 13], [38, 8, 11], [50, 0, 15]]) g.disc(a, y + b, s, w);
    g.disc(25, y - 5, 7, k, 10, .35); g.disc(32, y - 11, 5, k, 2.4, -.5); g.star(57, y - 1, 9, p.a, .4); g.wave(H * .80, 1.6, .07, 1, p.c, H);
  },
  pinball(g, H, p) {
    for (const [x, y, s, k] of [[28, .22, 13, 0], [70, .30, 9, 1], [44, .47, 10, 1], [74, .58, 13, 0], [24, .63, 8, 1]]) { g.ring(x, H * y, s, 1.6, k ? p.c : p.ink); g.disc(x, H * y, s * .55, k ? p.ink : p.a); }
    g.line([[91, H], [89, H * .12], [52, H * .10], [41, H * .30], [60, H * .39], [57, H * .66], [38, H * .72], [47, H * .83]], .8, p.ink); g.disc(47, H * .83, 3.4, p.a);
    g.line([[26, H * .90], [42, H * .945]], 3.4, p.ink); g.line([[74, H * .90], [58, H * .945]], 3.4, p.ink);
  },
  planet(g, H, p, r) {
    const y = H * .46;
    for (const _ of range(34)) g.disc(r() * 100, r() * H, .3 + r() * .7, p.c);
    g.at(50, y, -.36, 1, () => {
      g.ring(0, 0, 43, 2.4, p.c, Math.PI, TAU, 10); g.disc(0, 0, 25, p.ink); g.c.save(); g.c.beginPath(); g.c.arc(0, 0, 25, 0, TAU); g.c.clip();
      g.rect(-30, -9, 60, 6, mix(p.ink, p.bg, .28)); g.rect(-30, 4, 60, 3.4, mix(p.ink, p.bg, .16)); g.disc(12, 16, 26, mix(p.ink, p.bg, .10)); g.c.restore();
      g.ring(0, 0, 43, 2.4, p.a, 0, Math.PI, 10);
    });
    g.disc(80, y - 34, 3.6, p.a);
  },
  stars(g, H, p, r) {
    const s = range(9).map(i => [12 + (i * 9.6) + r() * 5, H * (.22 + r() * .50)]); g.line(s, .6, p.c);
    for (const _ of range(46)) g.disc(r() * 100, r() * H, .25 + r() * .6, p.c);
    s.forEach(([x, y], i) => (i % 3 === 1 ? g.star(x, y, 7 + r() * 5, p.a) : g.disc(x, y, 1.5, p.ink))); g.wave(H * .86, 3, .05, r() * 6, p.ink, H);
  },
  train(g, H, p, r) {
    const y = H * .56;
    for (const _ of range(60)) g.disc(r() * 100, r() * H * .5, .3 + r() * .6, p.c);
    g.wave(H * .46, 5, .045, 2, p.b, H); g.wave(H * .54, 3, .07, 4, p.c, H); g.rect(-2, y, 104, 13, p.ink);
    for (const i of range(9)) g.rect(3 + i * 11.4, y + 3, 7.4, 5, p.a);
    g.rect(-2, y + 14.4, 104, 1, p.ink);
    for (const i of range(9)) g.rect(4 + i * 11.4, y + 22 + i % 2, 6, 3, mix(p.a, p.c, .72));
  },
  snow(g, H, p, r) {
    const w = mix("#ffffff", p.bg, .12); g.disc(74, H * .22, 9, p.a); g.wave(H * .58, 6, .05, 1, p.c, H); g.wave(H * .68, 5, .045, 3.4, mix(w, p.c, .35), H);
    g.shape(`M56 ${H * .705} v-11 l9 -7 l9 7 v11Z`, p.ink); g.rect(62.6, H * .705 - 8, 4.4, 5, p.a); g.wave(H * .72, 3, .05, 5, w, H);
    for (const _ of range(60)) g.disc(r() * 100, r() * H, .5 + r() * .8, w);
  },
  record(g, H, p) {
    const y = H * .48; g.disc(47, y, 40, p.ink);
    for (const i of range(9)) g.ring(47, y, 38 - i * 2.5, .5, mix(p.ink, p.bg, .3));
    g.disc(47, y, 13, p.a); g.disc(47, y, 1.6, p.bg); g.line([[91, y - 42], [90, y - 4], [73, y + 14]], 2, p.c); g.disc(91, y - 42, 4, p.c);
  },
  track(g, H, p) {
    for (const i of range(6)) g.ring(-8, H * .98, 34 + i * 13, 1, i === 3 ? p.a : p.c, -Math.PI / 2, 0, 34 + i * 13);
    g.c.lineCap = "round";
    g.at(56, H * .40, 0, .9, () => {
      g.disc(5, -22, 5.4, p.ink); g.line([[3, -14], [-3, 3]], 7, p.ink); g.line([[-3, 3], [8, 12], [4, 27]], 5, p.ink); g.line([[-3, 3], [-9, 15], [-23, 18]], 5, p.ink);
      g.line([[3, -13], [13, -5], [21, -11]], 4, p.ink); g.line([[2, -13], [-10, -8], [-12, 3]], 4, p.ink);
    });
    g.c.lineCap = "butt";
  },
  clock(g, H, p) {
    const y = H * .46; g.disc(50, y, 37, p.ink); g.disc(50, y, 33, p.bg);
    for (const i of range(12)) { const a = i / 12 * TAU, k = i % 3 ? 28.5 : 26; g.line([[50 + Math.cos(a) * k, y + Math.sin(a) * k], [50 + Math.cos(a) * 31, y + Math.sin(a) * 31]], i % 3 ? 1 : 2, p.ink); }
    g.line([[50, y], [50 - 13, y - 13]], 3, p.ink); g.line([[50, y], [50 + 8, y - 25]], 2, p.a); g.disc(50, y, 2.6, p.a); g.disc(50, y - 41.5, 3, p.ink);
  },
  door(g, H, p) {
    const y = H * .74; g.rect(0, y, 100, H, p.b); g.rect(33, y - 64, 34, 64, p.a); g.poly([[33, y], [67, y], [88, H + 2], [36, H + 2]], mix(p.a, p.b, .45));
    g.poly([[33, y - 64], [33, y], [15, y + 9], [15, y - 74]], p.ink); g.disc(18.4, y - 30, 1.5, p.a); g.line([[33, y - 64], [67, y - 64], [67, y]], 1.4, p.ink);
  },
  blossom(g, H, p, r) {
    const f = mix(p.a, "#ffffff", .1); g.shape(`M-3 ${H * .86} Q30 ${H * .74} 52 ${H * .54} T104 ${H * .20}`, p.ink, 3.4);
    for (const [x, y, u, v] of [[26, .755, 10, .56], [50, .555, 34, .34], [66, .42, 84, .54], [80, .33, 72, .15]]) {
      g.line([[x, H * y], [u, H * v]], 1.6, p.ink);
      for (const _ of range(11)) { const a = r() * TAU, d = r() * 10; g.disc(u + Math.cos(a) * d, H * v + Math.sin(a) * d * .8, 1.7 + r() * 2.2, r() < .6 ? f : mix(f, p.bg, .4)); }
    }
    for (const _ of range(9)) g.disc(r() * 100, H * (.5 + r() * .45), 1.3, f, .8, r() * 3);
  },
  peaks(g, H, p, r) {
    g.disc(68, H * .27, 12, p.a);
    for (const k of range(4)) {
      const q = [[-2, H + 2]], y = H * (.44 + k * .13);
      for (const i of range(7)) q.push([i * 17 - 2, y + (i % 2 ? -1 : 1) * (5 + r() * 9) * (1 - k * .12)]);
      g.poly([...q, [102, H + 2]], mix(p.b, p.ink, k / 3.2));
    }
  },
  eye(g, H, p) {
    const y = H * .48;
    for (const i of range(16)) { const a = -Math.PI * (i + .5) / 16; g.line([[50 + Math.cos(a) * 36, y + Math.sin(a) * 27], [50 + Math.cos(a) * 45, y + Math.sin(a) * 36]], 1.2, p.c); }
    g.shape(`M6 ${y} Q50 ${y - 42} 94 ${y} Q50 ${y + 42} 6 ${y}Z`, p.ink); g.shape(`M12 ${y} Q50 ${y - 34} 88 ${y} Q50 ${y + 34} 12 ${y}Z`, mix("#ffffff", p.bg, .1));
    g.disc(50, y, 16.5, p.a); g.disc(50, y, 8, p.ink); g.disc(55, y - 6, 3, "#ffffff");
  },
  circuit(g, H, p, r) {
    for (const i of range(13)) {
      const x = 6 + i * 7.4, up = i % 2, y = H * (.20 + r() * .24), k = (r() < .5 ? -1 : 1) * (4 + r() * 9), on = i % 4 === 1;
      g.line(up ? [[x, -2], [x, y], [x + k, y + Math.abs(k)], [x + k, H * .5 + r() * 8]] : [[x, H + 2], [x, H - y], [x + k, H - y - Math.abs(k)], [x + k, H * .5 - r() * 8]], on ? 1.5 : .8, on ? p.a : p.c);
      g.disc(x + k, H * .5 + (up ? 6 : -6), on ? 2.4 : 1.6, on ? p.a : p.ink);
    }
    g.rect(33, H * .5 - 17, 34, 34, p.ink); g.rect(37, H * .5 - 13, 26, 26, mix(p.ink, p.bg, .16)); g.star(50, H * .5, 9, p.a);
  },
  maze(g, H, p, r) {
    const n = 11, m = Math.floor(H / 100 * n), s = 100 / n, seen = new Set(["0,0"]), open = new Set(), st = [[0, 0]];
    while (st.length) {
      const [x, y] = st.at(-1), go = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < m && !seen.has(a + "," + b));
      if (!go.length) { st.pop(); continue; }
      const q = go[Math.floor(r() * go.length)]; open.add(`${x},${y},${q}`).add(`${q},${x},${y}`); seen.add(q + ""); st.push(q);
    }
    for (const x of range(n)) for (const y of range(m)) {
      if (!open.has(`${x},${y},${x + 1},${y}`) && x < n - 1) g.line([[(x + 1) * s, y * s], [(x + 1) * s, (y + 1) * s]], 1.5, p.ink);
      if (!open.has(`${x},${y},${x},${y + 1}`) && y < m - 1) g.line([[x * s - .7, (y + 1) * s], [(x + 1) * s + .7, (y + 1) * s]], 1.5, p.ink);
    }
    g.disc(s * 5.5, s * (Math.floor(m / 2) + .5), 3, p.a);
  },
  rain(g, H, p, r) {
    for (const i of range(80)) { const x = r() * 112, y = r() * H, l = 6 + r() * 10; g.line([[x, y], [x - l * .22, y + l]], .6, i % 5 ? p.c : p.ink); }
    const y = H * .52; g.shape(`M22 ${y} A28 26 0 0 1 78 ${y} Q71 ${y - 6} 64 ${y} Q57 ${y - 6} 50 ${y} Q43 ${y - 6} 36 ${y} Q29 ${y - 6} 22 ${y}Z`, p.a);
    g.line([[50, y - 29], [50, y + 27]], 1.6, p.ink); g.ring(46, y + 27, 4, 1.6, p.ink, 0, Math.PI);
    for (const [x, v] of [[26, .88], [62, .93]]) g.ring(x, H * v, 11, .8, p.c, 0, TAU, 2.6);
  },
  lighthouse(g, H, p) {
    const y = H * .30; g.poly([[46, y], [-4, y - 24], [-4, y + 12]], mix(p.a, p.bg, .35)); g.poly([[54, y], [104, y - 14], [104, y + 22]], mix(p.a, p.bg, .55));
    g.poly([[44, y + 7], [56, y + 7], [61, H * .80], [39, H * .80]], p.ink);
    for (const i of [0, 1]) g.poly([[43 - i * 2.2, y + 17 + i * 21], [57 + i * 2.2, y + 17 + i * 21], [58 + i * 2.2, y + 27 + i * 21], [42 - i * 2.2, y + 27 + i * 21]], p.bg);
    g.rect(43.5, y - 6, 13, 12, p.a); g.poly([[42, y - 6], [58, y - 6], [50, y - 15]], p.ink); g.wave(H * .78, 2.6, .09, 1, p.c, H);
    g.wave(H * .86, 2.4, .08, 3, p.ink, H);
  },
  stairs(g, H, p) {
    const s = 9.6, y0 = H * .94;
    for (const i of range(9)) { g.rect(8 + i * s, y0 - (i + 1) * s * .92, 100, s * .92 + 1, i % 2 ? p.c : mix(p.bg, p.ink, .28)); g.rect(8 + i * s, y0 - (i + 1) * s * .92, 100, 1.2, p.ink); }
    g.rect(76, y0 - 9 * s * .92 - 27, 15, 27, p.a); g.disc(37, y0 - 4 * s * .92 - 13, 3, p.ink);
    g.poly([[34.4, y0 - 3 * s * .92 - 9], [39.6, y0 - 3 * s * .92 - 9], [38.6, y0 - 4 * s * .92 - 9], [35.4, y0 - 4 * s * .92 - 9]], p.ink);
  },
  mask(g, H, p) {
    const y = H * .47; g.disc(50, y, 32, p.ink, 40); g.c.save(); g.c.beginPath(); g.c.rect(50, 0, 60, H); g.c.clip(); g.disc(50, y, 32, p.a, 40); g.c.restore();
    g.ring(37, y - 6, 6.4, 1.8, p.bg, .15, Math.PI - .15); g.disc(63, y - 5, 6.4, p.bg, 4.2); g.disc(63, y - 5, 2.6, p.ink);
    g.shape(`M50 ${y - 8} L46 ${y + 9} L50 ${y + 10}`, p.bg, 1.2); g.shape(`M37 ${y + 22} Q44 ${y + 17} 50 ${y + 20}`, p.bg, 1.6);
    g.shape(`M50 ${y + 20} Q58 ${y + 26} 64 ${y + 18}`, p.ink, 1.6);
  },
  leaf(g, H, p) {
    g.at(50, H * .47, -.5, 1, () => {
      g.shape("M0 -46 Q34 -18 0 46 Q-34 -18 0 -46Z", p.ink); g.shape("M0 -46 Q34 -18 0 46Z", mix(p.ink, p.bg, .2)); g.line([[0, -40], [0, 58]], 1.4, p.a);
      for (const i of range(6)) { const y = -26 + i * 11, w = 13 - Math.abs(i - 1.6) * 2.4; g.line([[0, y + 7], [w, y - 2]], .9, p.a); g.line([[0, y + 7], [-w, y - 2]], .9, p.a); }
    });
    g.disc(78, H * .80, 4, p.a);
  },
  house(g, H, p, r) {
    const y = H * .76; g.disc(24, H * .24, 10, p.a);
    for (const _ of range(18)) g.disc(r() * 100, r() * H * .4, .5, p.c);
    g.poly([[30, y], [30, y - 27], [54, y - 47], [78, y - 27], [78, y]], p.ink); g.rect(65, y - 47, 6, 14, p.ink);
    for (const [x, v] of [[38, 22], [60, 22]]) { g.rect(x, y - v, 9, 9, x > 50 ? p.a : mix(p.ink, p.bg, .25)); g.line([[x + 4.5, y - v], [x + 4.5, y - v + 9]], .8, p.ink); }
    g.rect(49.5, y - 13, 7.4, 13, mix(p.ink, p.bg, .25)); g.shape(`M14 ${y} Q8 ${y - 20} 17 ${y - 33} Q27 ${y - 20} 20 ${y}Z`, p.c); g.rect(0, y, 100, H, p.c);
  },
  rose(g, H, p) {
    const y = H * .36; g.shape(`M50 ${y + 20} Q46 ${H * .7} 53 ${H * .96}`, p.ink, 2.4);
    g.shape(`M50 ${H * .74} Q30 ${H * .70} 26 ${H * .58} Q44 ${H * .58} 50 ${H * .74}Z`, p.ink);
    g.shape(`M51 ${H * .82} Q70 ${H * .80} 76 ${H * .68} Q58 ${H * .67} 51 ${H * .82}Z`, p.c);
    for (const i of range(6)) { const a = i / 6 * TAU; g.disc(50 + Math.cos(a) * 12, y + Math.sin(a) * 11, 14, i % 2 ? p.a : mix(p.a, p.ink, .16)); }
    for (const i of range(4)) g.ring(50, y, 15 - i * 3.6, 1.4, mix(p.a, p.ink, .5), i * 1.4, i * 1.4 + 4.2);
    g.disc(50, y, 3, mix(p.a, p.ink, .5));
  },
  bug(g, H, p) {
    const y = H * .50;
    for (const [a, b, c1, d] of [[-18, -40, -30, -46], [-6, -42, -2, -48], [10, -40, 22, -44]]) for (const s of [-1, 1]) g.line([[50 + s * 12, y + a], [50 + s * (b + 66), y + a - 5 + c1 * .2], [50 + s * (d + 86), y + c1 + 8]], 2, p.ink);
    g.disc(50, y + 5, 20, p.ink, 29); g.disc(50, y - 25, 11, p.ink, 8);
    for (const s of [-1, 1]) g.shape(`M${50 + s * 5} ${y - 32} Q${50 + s * 12} ${y - 47} ${50 + s * 20} ${y - 48}`, p.ink, 1.4);
    g.line([[50, y - 16], [50, y + 33]], 1.4, p.bg);
    for (const [x, v] of [[41, -4], [59, -4], [40, 12], [60, 12]]) g.disc(x, y + v, 3.6, p.a);
  },
  dunes(g, H, p) {
    g.disc(66, H * .24, 13, p.a);
    [[.46, .05, 0], [.58, .042, 2.4], [.72, .05, 4.4], [.86, .046, .9]].forEach(([y, f, k], i) => {
      g.wave(H * y, 7 - i, f, k, mix(p.b, p.ink, i / 3.6), H); g.wave(H * (y + .035), 6 - i, f * .92, k + .5, mix(mix(p.b, p.ink, i / 3.6), p.a, .16), H);
    });
  },
  fire(g, H, p) {
    const f = (k, y, col) => g.at(50, y, 0, k, () => g.shape("M0 -46 Q9 -28 21 -16 Q33 0 25 19 Q17 36 0 36 Q-17 36 -25 19 Q-32 1 -16 -13 Q-14 -2 -7 -1 Q-12 -24 0 -46Z", col));
    f(1.12, H * .46, p.a); f(.72, H * .555, mix(p.a, "#fff3c4", .45)); f(.38, H * .625, mix(p.a, "#fffbe8", .8)); g.wave(H * .88, 1.4, .1, 1, p.ink, H);
  },
  cup(g, H, p) {
    const y = H * .56;
    for (const i of [0, 1, 2]) g.shape(`M${40 + i * 10} ${y - 8} q-6 -8 0 -16 t0 -16`, i === 1 ? p.a : p.c, 1.8);
    g.shape(`M22 ${y} L78 ${y} Q76 ${y + 31} 58 ${y + 33} L42 ${y + 33} Q24 ${y + 31} 22 ${y}Z`, p.ink); g.ring(79, y + 12, 9, 3.4, p.ink, -1.4, 1.7);
    g.disc(50, y, 28, mix(p.ink, p.bg, .22), 4); g.disc(50, y + .8, 25, p.a, 3); g.disc(50, y + 37, 37, p.c, 3.4);
  },
  sword(g, H, p) {
    g.disc(50, H * .44, 30, p.a); g.disc(50, H * .44, 26, mix(p.a, p.bg, .16));
    g.at(50, H * .48, .62, 1, () => {
      g.poly([[-2.6, 34], [-2.6, -46], [0, -56], [2.6, -46], [2.6, 34]], p.ink); g.line([[0, -50], [0, 32]], .7, p.bg); g.rect(-11, 33, 22, 3.4, p.ink);
      g.rect(-2, 36, 4, 17, p.c); g.disc(0, 55, 3, p.ink);
    });
  },
  butterfly(g, H, p) {
    g.at(50, H * .47, .16, 1, () => {
      for (const s of [-1, 1]) {
        g.c.save(); g.c.scale(s, 1); g.shape("M2 -4 Q12 -40 40 -36 Q50 -16 30 0 Q14 6 2 2Z", p.ink); g.shape("M2 3 Q26 4 30 22 Q24 38 12 32 Q4 22 2 3Z", p.a);
        g.disc(30, -24, 5, p.a); g.disc(18, -14, 3, mix(p.ink, p.bg, .3)); g.disc(18, 20, 3.4, p.ink); g.shape("M1 -14 Q6 -26 13 -30", p.ink, .9); g.c.restore();
      }
      g.disc(0, 4, 2.4, p.ink, 18);
    });
  },
  rocket(g, H, p, r) {
    for (const _ of range(40)) g.disc(r() * 100, r() * H, .3 + r() * .8, p.c);
    g.ring(14, H * .96, 40, 1, p.c, -1.9, .2); g.disc(14, H * .96, 32, mix(p.bg, p.ink, .24));
    g.at(56, H * .44, .42, 1, () => {
      g.shape("M0 -44 Q13 -26 11 12 L-11 12 Q-13 -26 0 -44Z", p.ink); g.poly([[-10, -4], [-20, 18], [-10, 13]], p.a); g.poly([[10, -4], [20, 18], [10, 13]], p.a);
      g.disc(0, -16, 5, p.a); g.shape("M-7 14 Q0 44 7 14Z", mix(p.a, "#fff3c4", .4));
    });
  },
  robot(g, H, p) {
    const y = H * .46; g.line([[50, y - 34], [50, y - 24]], 2, p.ink); g.disc(50, y - 36, 3.6, p.a); g.c.fillStyle = p.ink; g.c.beginPath();
    g.c.roundRect(22, y - 24, 56, 46, 9); g.c.fill(); g.rect(16, y - 8, 6, 14, p.c); g.rect(78, y - 8, 6, 14, p.c);
    for (const x of [38, 62]) { g.disc(x, y - 5, 7.4, p.bg); g.disc(x, y - 5, 4, p.a); }
    for (const i of range(5)) g.rect(37 + i * 5.6, y + 11, 3.6, 4.6, p.bg);
    g.rect(43, y + 22, 14, 7, p.c); g.shape(`M14 ${H + 2} Q16 ${y + 30} 34 ${y + 29} L66 ${y + 29} Q84 ${y + 30} 86 ${H + 2}Z`, p.ink);
  },
  pixel(g, H, p) {
    const s = 6.6, y = H * .32;
    ["00100000100", "00010001000", "00111111100", "01101110110", "11111111111", "10111111101", "10100000101", "00011011000"].forEach((l, j) => [...l].forEach((b, i) => { if (+b) g.rect(50 + (i - 5.5) * s, y + j * s, s - .5, s - .5, j === 3 ? p.a : p.ink); }));
    for (const i of range(5)) g.rect(14 + i * 16, H * .84, 9, 5, i === 2 ? p.a : p.c);
    g.rect(48.4, H * .72, 3.2, 8, p.a);
  },
  fish(g, H, p) {
    const y = H * .46; g.line([[78, -2], [78, y - 14]], .7, p.c);
    g.at(48, y, -.25, 1, () => {
      g.shape("M-36 0 Q-12 -24 20 -4 L38 -17 Q34 0 38 17 L20 4 Q-12 24 -36 0Z", p.ink); g.disc(-22, -3, 2.6, p.a); g.shape("M-12 -13 Q-6 0 -12 13", p.bg, 1.2);
      for (const i of range(4)) g.disc(-2 + i * 6, i % 2 ? 3 : -3, 1.3, p.a);
    });
    for (const i of range(5)) g.line([[8 + i * 9 % 20, H * .72 + i * 6], [90 - i * 11 % 26, H * .72 + i * 6]], .9, p.c);
  },
  whale(g, H, p) {
    const y = H * .56; g.shape(`M50 ${y - 22} q-1 -12 -10 -15 M50 ${y - 22} q1 -12 10 -15`, p.a, 1.8);
    g.shape(`M10 ${y} Q14 ${y - 24} 46 ${y - 23} Q76 ${y - 22} 82 ${y - 4} Q90 ${y - 6} 96 ${y - 20} Q100 ${y + 6} 82 ${y + 9} Q60 ${y + 22} 34 ${y + 17} Q12 ${y + 14} 10 ${y}Z`, p.ink);
    g.shape(`M12 ${y + 3} Q36 ${y + 12} 52 ${y + 5} Q42 ${y + 19} 30 ${y + 16} Q15 ${y + 13} 12 ${y + 3}Z`, p.c); g.disc(27, y - 4, 1.8, p.a);
    g.wave(H * .80, 2.6, .09, 1, p.c, H); g.wave(H * .88, 2.4, .08, 4, p.ink, H);
  },
  feather(g, H, p) {
    g.at(50, H * .47, .5, 1, () => {
      g.shape("M0 -50 Q18 -26 11 14 Q8 26 0 30 Q-8 26 -11 14 Q-18 -26 0 -50Z", p.ink); g.shape("M0 -50 Q18 -26 11 14 Q8 26 0 30Z", mix(p.ink, p.bg, .22));
      g.line([[0, -44], [0, 54]], 1.3, p.a);
      for (const [y, s] of [[-8, 1], [10, -1], [20, 1]]) g.poly([[0, y + 5], [s * 15, y - 5], [s * 14, y - 1]], p.bg);
    });
  },
  books(g, H, p, r) {
    let y = H * .82; g.rect(8, y, 84, 1.4, p.ink);
    for (const i of range(6)) {
      const h = 7 + r() * 5, w = 50 + r() * 16, x = 50 - w / 2 + (r() - .5) * 12; y -= h; g.rect(x, y, w, h - .8, [p.ink, p.a, p.c, p.ink, p.b, p.a][i]);
      g.rect(x + w * .12, y, 2, h - .8, i % 2 ? p.ink : p.bg);
    }
    g.disc(74, H * .18, 7, p.a);
  },
  columns(g, H, p) {
    const y = H * .34; g.poly([[8, y], [50, y - 21], [92, y]], p.ink); g.rect(8, y + 1.6, 84, 5, p.ink); g.disc(50, y - 8, 4, p.a);
    for (const i of range(5)) {
      const x = 13 + i * 16.4; g.rect(x - 1.6, y + 8, 11.6, 3, p.ink); g.rect(x, y + 11, 8.4, H * .40, i === 2 ? p.a : p.c); g.rect(x + 2.4, y + 11, .9, H * .40, p.bg);
      g.rect(x + 5.2, y + 11, .9, H * .40, p.bg); g.rect(x - 1.6, y + 11 + H * .40, 11.6, 3, p.ink);
    }
    g.rect(4, y + 15 + H * .40, 92, 3.4, p.ink); g.rect(0, y + 19.4 + H * .40, 100, 3.4, p.c);
  },
  road(g, H, p) {
    const y = H * .46; g.disc(50, y, 17, p.a); g.rect(0, y, 100, H, p.c); g.poly([[-2, y + 1], [24, y - 9], [44, y + 1]], p.c);
    g.poly([[60, y + 1], [82, y - 12], [102, y + 1]], p.c); g.poly([[48.4, y], [51.6, y], [92, H + 2], [8, H + 2]], p.ink);
    for (const i of range(5)) { const a = (i / 5) ** 1.7, b = ((i + .5) / 5) ** 1.7, v = t => y + (H - y) * t, w = t => .3 + t * 2.4; g.poly([[50 - w(a), v(a)], [50 + w(a), v(a)], [50 + w(b), v(b)], [50 - w(b), v(b)]], p.a); }
  },
  grid(g, H, p, r) {
    const n = 7, s = 11, y0 = H * .5 - 3 * s, k = [1 + Math.floor(r() * 5), 1 + Math.floor(r() * 5)], q = [k[1], (k[0] + 3) % 7];
    g.line([[50 + (k[0] - 3) * s, y0 + k[1] * s], [50 + (q[0] - 3) * s, y0 + k[1] * s], [50 + (q[0] - 3) * s, y0 + q[1] * s]], 1.4, p.a);
    for (const i of range(n)) for (const j of range(n)) {
      const on = i === k[0] && j === k[1] || i === q[0] && j === q[1];
      g.disc(50 + (i - 3) * s, y0 + j * s, on ? 5 : (i * 5 + j * 3) % 7 === 0 ? 3.6 : 2, on ? p.a : (i * 5 + j * 3) % 7 === 0 ? p.ink : p.c);
    }
  },
  grass(g, H, p, r) {
    g.disc(66, H * .28, 14, p.a);
    for (const i of range(46)) {
      const x = r() * 104 - 2, h = H * (.24 + r() * .34), b = (r() - .4) * 16, col = i % 3 ? (i % 2 ? p.c : mix(p.c, p.ink, .5)) : p.ink;
      g.shape(`M${x} ${H + 2} Q${x + b * .2} ${H - h * .6} ${x + b} ${H - h}`, col, 1 + r() * .8);
      if (i % 3 === 0) for (const j of range(6)) g.disc(x + b * (1 - j * .045), H - h + j * 3, 1.5, i % 2 ? p.a : col, 2.6, (j % 2 ? 1 : -1) * .5);
    }
  },
  windmill(g, H, p) {
    const y = H * .40; g.poly([[42, y], [58, y], [66, H * .84], [34, H * .84]], p.ink); g.poly([[40, y + 1], [60, y + 1], [50, y - 12]], p.c);
    g.rect(46, H * .74, 8, H * .10, p.a);
    g.at(50, y, .35, 1, () => {
      for (const i of range(4)) { g.c.rotate(TAU / 4); g.line([[0, 0], [0, -42]], 1.4, p.ink); g.rect(1, -41, 9, 31, p.a); for (const j of range(5)) g.line([[0, -41 + j * 7.7], [10, -41 + j * 7.7]], .8, p.ink); }
      g.disc(0, 0, 3.4, p.ink);
    });
    g.wave(H * .84, 2, .06, 1, p.c, H);
  },
  lantern(g, H, p) {
    const y = H * .46; g.line([[50, -2], [50, y - 30]], 1, p.ink); g.disc(50, y, 40, mix(p.bg, p.a, .16)); g.disc(50, y, 33, mix(p.bg, p.a, .26));
    g.disc(50, y, 23, p.a, 27);
    for (const i of range(7)) g.ring(50, y - 21 + i * 7, Math.sqrt(1 - ((i - 3) / 4) ** 2) * 23, .8, mix(p.a, p.ink, .55), .2, Math.PI - .2, 3);
    g.rect(39, y - 31, 22, 5, p.ink); g.rect(39, y + 26, 22, 5, p.ink); g.line([[50, y + 31], [50, y + 45]], 1.6, p.ink);
  },
  gear(g, H, p) {
    const f = (x, y, R, n, col, k) => {
      const q = [];
      for (const i of range(n * 4)) { const a = (i + k) / (n * 4) * TAU, d = i % 4 < 2 ? R : R * .82; q.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
      g.poly(q, col); g.disc(x, y, R * .50, p.bg); g.disc(x, y, R * .20, col);
    };
    f(37, H * .40, 30, 12, p.ink, 0); f(72, H * .64, 19, 8, p.a, 1.4); f(32, H * .78, 12, 7, p.c, .5);
  },
  web(g, H, p) {
    const y = H * .40, n = 10;
    for (const i of range(n)) { const a = i / n * TAU; g.line([[50, y], [50 + Math.cos(a) * 80, y + Math.sin(a) * 80]], .7, p.c); }
    for (const k of range(6)) g.line(range(n + 1).map(i => { const a = i / n * TAU, d = 7 + k * 7.4; return [50 + Math.cos(a) * d, y + Math.sin(a) * d]; }), .9, p.ink);
    g.line([[50, y], [50, H * .80]], .7, p.ink); g.disc(50, H * .80, 5, p.a, 6.4);
    for (const i of range(4)) for (const s of [-1, 1]) g.shape(`M${50 + s * 4} ${H * .79 + i * 1.6} q${s * 8} ${-7 + i * 3} ${s * 11} ${2 + i * 3}`, p.ink, 1);
  },
  bamboo(g, H, p, r) {
    g.disc(72, H * .24, 11, p.a);
    for (const [x, w, col] of [[18, 6, p.c], [38, 8, p.ink], [60, 5, p.c], [78, 7, p.ink]]) for (let y = -8 + r() * 12; y < H; y += 27) { g.rect(x, y, w, 25.6, col); g.rect(x - .8, y + 24.4, w + 1.6, 2, col); }
    for (const _ of range(15)) g.at(r() * 100, r() * H, r() * 2 - 1 + (r() < .5 ? 0 : Math.PI), .8 + r() * .6, () => g.shape("M0 0 Q9 -4 21 0 Q9 4 0 0Z", r() < .6 ? p.ink : p.c));
  },
  dice(g, H, p) {
    const f = (x, y, s, t, dots, a, b) => g.at(x, y, t, 1, () => {
      g.c.fillStyle = a; g.c.beginPath(); g.c.roundRect(-s, -s, s * 2, s * 2, s * .28); g.c.fill();
      for (const [u, v] of dots) g.disc(u * s * .5, v * s * .5, s * .17, b);
    });
    f(40, H * .38, 24, -.28, [[-1, -1], [1, 1], [0, 0], [1, -1], [-1, 1]], p.ink, p.bg); f(66, H * .68, 17, .36, [[0, 0]], p.a, p.ink);
  },
  ring(g, H, p) {
    const y = H * .47;
    for (const i of range(5)) g.ring(50, y, 30 + i * 4.5, .6, mix(p.bg, p.a, .5 - i * .09));
    g.ring(50, y, 24, 7, p.a); g.ring(50, y, 21.4, 1, mix(p.a, "#fff6d8", .6), 3.4, 5.6); g.ring(50, y, 27, 1.2, mix(p.a, p.ink, .4), .2, 2.6);
    g.wave(H * .86, 5, .09, 1, p.ink, H);
  },
  kite(g, H, p) {
    g.at(58, H * .32, .42, 1, () => { g.poly([[0, -27], [19, 0], [0, 30], [-19, 0]], p.a); g.poly([[0, -27], [19, 0], [0, 0]], mix(p.a, p.ink, .35)); g.poly([[0, 30], [-19, 0], [0, 0]], mix(p.a, p.ink, .35)); });
    g.shape(`M46 ${H * .53} Q56 ${H * .66} 40 ${H * .74} T30 ${H * .96}`, p.ink, 1.1);
    for (const [x, y] of [[49, .60], [47, .70], [35, .78]]) g.at(x, H * y, .6, 1, () => g.poly([[-5, -3], [0, 0], [5, -3], [5, 3], [0, 0], [-5, 3]], p.c));
    g.wave(H * .92, 2, .07, 1, p.ink, H);
  },
  balloon(g, H, p) {
    const y = H * .34; g.disc(50, y, 25, p.a, 29); g.disc(41, y - 10, 5, mix(p.a, "#ffffff", .5), 8, .5); g.poly([[46, y + 32], [54, y + 32], [50, y + 27]], p.a);
    g.shape(`M50 ${y + 32} Q42 ${H * .66} 50 ${H * .74}`, p.ink, 1);
    g.at(50, H * .84, 0, 1, () => { g.disc(-9, -13, 4.4, p.ink); g.disc(9, -13, 4.4, p.ink); g.disc(0, -5, 13, p.ink, 12); g.disc(0, 0, 5, p.c, 4); g.disc(0, -1.6, 1.8, p.ink); });
  },
  frame(g, H, p) {
    const w = 64, h = Math.min(H * .62, 80), x = 18, y = H * .46 - h / 2; g.rect(x - 7, y - 7, w + 14, h + 14, p.ink); g.rect(x - 3, y - 3, w + 6, h + 6, p.a);
    g.rect(x, y, w, h, p.bg); g.c.save(); g.c.beginPath(); g.c.rect(x, y, w, h); g.c.clip(); g.disc(64, y + h * .30, 8, p.a); g.wave(y + h * .58, 5, .08, 1, p.c, y + h);
    g.wave(y + h * .74, 4, .07, 3, p.ink, y + h); g.c.restore();
  },
  bars(g, H, p) {
    [p.a, p.ink, mix(p.bg, "#ffffff", .7), p.c, null].forEach((col, i) => {
      const x = 10 + i * 16.6, y = H * (.24 + (i * 3 % 5) * .035);
      if (col) g.rect(x, y, 13, H, col); else { g.c.setLineDash([3, 2.4]); g.c.strokeStyle = p.ink; g.c.lineWidth = 1; g.c.strokeRect(x + .5, y, 12, H); g.c.setLineDash([]); }
    });
  },
};

/** 丛书书脊连起来的那幅长图：k 是第几册，一册宽 w、高 h */
const STRIPS = {
  cloud(g, w, h, L, r) {
    for (const [k, col] of ["#9688ec", "#7a68dc", "#f6b2d6"].entries()) {
      for (const _ of range(26)) g.disc(r() * L, h * (.655 + k * .072), h * (.034 + r() * .062), col, h * (.022 + r() * .036));
      g.rect(0, h * (.655 + k * .072), L, h, col);
    }
    for (const _ of range(16)) g.star(r() * L, h * (.52 + r() * .09), h * (.009 + r() * .014), "#ffd678");
  },
  rain(g, w, h, L, r) {
    for (let x = 0; x < L;) {
      const bw = h * (.026 + r() * .058), bh = h * (.10 + r() * .27); g.rect(x, h * .87 - bh, bw, h, "#10162e");
      for (const _ of range(Math.round(bh / h * 80))) g.rect(x + r() * Math.max(1, bw - h * .009), h * .87 - r() * bh + h * .02, h * .006, h * .008, ["#ffc46e", "#78dceb", "#ff7896"][Math.floor(r() * 3)]);
      x += bw + h * .003;
    }
    for (const _ of range(170)) { const x = r() * L, y = h * (.5 + r() * .5); g.line([[x, y], [x - h * .007, y + h * .036]], h * .0022, "#5478b0"); }
  },
  cat(g, w, h, L) {
    const v = "#7858be"; g.rect(0, h * .72, L, h, v);
    for (const i of range(Math.round(L / w))) {
      const x = w * (i + .5);
      if (i % 2) paw(g, x, h * (.655 + .036 * Math.sin(i * 1.9)), w * .42, "#fff0f6");
      g.poly([[x - w * .5, h * .735], [x - w * .36, h * .65], [x - w * .08, h * .712], [x + w * .08, h * .712], [x + w * .36, h * .65], [x + w * .5, h * .735]], v);
    }
  },
  tree(g, w, h, L, r) {
    const y = x => h * (.885 - .11 * x / L); g.line([[-w, y(-w)], [L + w, y(L + w)]], h * .021, "#6c4e3e");
    for (const i of range(10)) {
      const x = L * (i + .4) / 10, k = h * .125; g.line([[x, y(x)], [x + k * .36, y(x) - k]], h * .0095, "#6c4e3e");
      for (const _ of range(17)) {
        const a = r() * TAU, d = r() * h * .072;
        g.disc(x + k * .38 + Math.cos(a) * d, y(x) - k * 1.05 + Math.sin(a) * d * .7, h * (.009 + r() * .009), ["#fabcd0", "#f496b6", "#ffdee6"][Math.floor(r() * 3)]);
      }
    }
  },
};
function paw(g, x, y, s, col) { g.disc(x, y + s * .25, s * .50, col, s * .37); for (const [a, b] of [[-.62, -.16], [-.23, -.54], [.23, -.54], [.62, -.16]]) g.disc(x + a * s, y + b * s, s * .17, col, s * .23); }

// ---- 排字
const tokens = s => s.match(/[0-9A-Za-z]{1,4}(?![0-9A-Za-z])|[\s\S]/gu) ?? [];
const font = (face, px, w = "") => `${w}${px}px ${FACES[face] ?? SONG}`;

/** 竖排一列，返回实际高度。标点占半格，数字和短的英文横着放在一格里 */
function column(c, s, x, y, px, face, col, room = Infinity) {
  const t = tokens(s), size = k => (/[，、：；·\s]/.test(k) ? .52 : 1.06), tall = t.reduce((n, k) => n + size(k), 0);
  if (tall * px > room) px = room / tall;
  c.fillStyle = col; c.textAlign = "center"; c.textBaseline = "alphabetic";
  let at = y;
  for (const k of t) {
    const h = size(k) * px;
    c.font = font(face, px);
    if (k === "：") { c.fillRect(x - px * .16, at + h / 2 - px * .05, px * .1, px * .1); c.fillRect(x + px * .06, at + h / 2 - px * .05, px * .1, px * .1); }
    else if (k === "·") { c.beginPath(); c.arc(x, at + h / 2, px * .07, 0, TAU); c.fill(); }
    else if (k === "，" || k === "、") { c.beginPath(); c.arc(x + px * .30, at + h * .32, px * .07, 0, TAU); c.fill(); }
    else {
      const w = c.measureText(k).width, f = w > px * 1.02 ? px * 1.02 / w : 1, m = c.measureText("国"); c.save(); c.translate(x, at + h / 2); c.scale(f, 1);
      c.fillText(k, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); c.restore();
    }
    at += h;
  }
  return at - y;
}

/** 长书名分两行：先在标点处断，再找“的”“和”，都没有就从中间断 */
function split(s, max) {
  const t = [...s];
  if (t.length <= max) return [s];
  const mark = s.search(/[，：、]/);
  if (mark > 0) { const a = s.slice(0, mark + (s[mark] === "：" ? 0 : 1)), b = s.slice(mark + 1); return [a, ...split(b, max)]; }
  let best = Math.ceil(t.length / 2), d = 9;
  t.forEach((k, i) => { if ("的和与".includes(k)) { const at = k === "的" ? i + 1 : i, e = Math.abs(at - t.length / 2); if (e < d && at > 1 && at < t.length - 1) { d = e; best = at; } } });
  return d > t.length * .3 && d < 9 ? [t.slice(0, Math.ceil(t.length / 2)).join(""), t.slice(Math.ceil(t.length / 2)).join("")] : [t.slice(0, best).join(""), t.slice(best).join("")];
}

/** 横排，按宽度折行。返回行 */
function wrap(c, s, w) {
  const out = [];
  let line = "";
  for (const k of s.match(/[0-9A-Za-z,'.]+\s?|[\s\S]/gu) ?? []) {
    if (c.measureText(line + k).width > w && !/[，。、：；？！”’》]/.test(k)) { out.push(line); line = k; } else line += k;
  }
  return [...out, line];
}

// ---- 书脊
/** 在 (x, y, w, h) 里画一条书脊 */
export function spine(c, book, slot, x, y, w, h) {
  const p = colors(book, slot), s = SETS[slot.set], n = hash(book.title), g = pen(c), face = book.face;
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.translate(x, y);
  g.rect(0, 0, w, h, p.bg);
  if (s) {
    c.save(); c.translate(-w * slot.vol, 0); STRIPS[s.strip](g, w, h, w * 12, seeded(slot.set * 7 + 3)); c.restore();
    column(c, book.title, w / 2, h * .075, w * (s.strip === "cat" ? .60 : .66), face, p.ink, h * (s.strip === "cat" ? .40 : .52));
    g.disc(w / 2, h * .915, w * .36, p.a);
    c.fillStyle = s.strip === "cat" ? p.ink : s.bg; c.textAlign = "center"; c.textBaseline = "middle"; c.font = font("clean", w * .50);
    c.fillText(slot.vol + 1, w * .49, h * .918);
    g.rect(0, 0, Math.max(1, w * .02), h, "rgb(0 0 0 / .16)");
  } else {
    const k = n % 6, two = w / h > .115 && [...book.title].length > 8, by = Math.min(w * .30, h * .034), mm = w / slot.t;
    let ink = p.ink, top = h * .065, room = h * .56;
    if (k === 0) { for (const v of [.030, .042, .956, .968]) g.rect(0, h * v, w, Math.max(1, .55 * mm), p.a); top = h * .085; }
    else if (k === 1) {
      g.rect(0, h * .05, w, h * .60, p.a); ink = lum(p.a) > .5 === lum(p.ink) > .5 ? p.bg : p.ink;
      if (Math.abs(lum(ink) - lum(p.a)) < .3) ink = lum(p.a) > .5 ? "#241a36" : "#fff6e8";
      top = h * .085; room = h * .53;
    }
    else if (k === 2) { g.rect(0, h * .70, w, h * .30, mix(p.bg, p.ink, .86)); room = h * .58; }
    else if (k === 3) g.star(w / 2, h * .925, Math.min(w * .34, h * .05), p.a);
    else if (k === 4) { for (const i of range(3)) g.rect(0, h * (.012 + i * .010), w, h * .005, p.a); g.disc(w / 2, h * .925, Math.min(w * .27, h * .04), p.a); top = h * .075; }
    else {
      c.save(); c.beginPath(); c.rect(0, h * .74, w, h * .26); c.clip(); c.translate(0, h * .74); g.rect(0, 0, w, h, p.b); c.translate(w / 2, 0); const z = h * .26 / 118;
      c.scale(z, z); c.translate(-50, 0); ART[book.art]?.(g, 118, p, seeded(n)); c.restore(); g.rect(0, h * .74, w, Math.max(1, .5 * mm), p.ink);
    }
    if (two) { const [a, b] = split(book.title, 7), z = Math.min(w * .40, 14 * mm); column(c, a, w * .725, top, z, face, ink, room); column(c, b, w * .275, top + z * .6, z, face, ink, room); }
    else column(c, book.title, w / 2, top, Math.min(w * .74, 21 * mm), face, ink, room);
    if (k !== 5) column(c, book.author, w / 2, h * (k === 2 ? .735 : k === 1 ? .69 : .67), by, "song", k === 2 ? p.bg : p.ink, h * (k === 2 ? .22 : .18));
  }
  // 书脊微微鼓起来：中间亮，两边暗
  const e = c.createLinearGradient(0, 0, w, 0);
  for (const [t, a] of [[0, .30], [.10, .10], [.32, 0], [.70, .02], [.92, .12], [1, .34]]) e.addColorStop(t, `rgb(8 4 20 / ${a})`);
  c.fillStyle = e;
  c.fillRect(0, 0, w, h);
  c.restore();
}
const lum = h => { const [r, g, b] = rgb(h); return (.3 * r + .59 * g + .11 * b) / 255; };

// ---- 封面和封底
function art(c, book, p, x, y, w, h, seed = "") {
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.translate(x, y);
  c.scale(w / 100, w / 100);
  c.lineJoin = "round";
  (ART[book.art] ?? ART.spin)(pen(c), h / w * 100, p, seeded(hash(book.title + seed)));
  c.restore();
}

/** 横排书名，自动分行、自动缩放，返回最下沿 */
function heading(c, book, x, y, w, px, col, align = "left", max = 6) {
  const lines = split(book.title, max);
  c.fillStyle = col; c.textAlign = align; c.textBaseline = "alphabetic";
  c.font = font(book.face, px);
  px *= Math.min(1, w / Math.max(...lines.map(l => c.measureText(l).width)));
  c.font = font(book.face, px);
  for (const l of lines) { y += px * 1.14; c.fillText(l, x, y); }
  return y;
}

function front(c, book, slot, w, h) {
  const p = colors(book, slot), g = pen(c), n = hash(book.title), s = SETS[slot.set], m = w * .09, by = w * .056;
  const author = (x, y, col = p.ink, al = "left") => { c.fillStyle = col; c.textAlign = al; c.textBaseline = "alphabetic"; c.font = font("song", by); c.fillText(book.author, x, y); };
  g.rect(0, 0, w, h, p.bg);
  if (s) { // 丛书：统一的版式，下面接着书脊上的那幅长图
    c.save(); c.translate(-w * .35, 0); STRIPS[s.strip](g, w * .135, h, w * 1.62, seeded(slot.set * 7 + 3)); c.restore();
    if (s.strip === "cloud") { // 武侠：竖排大字
      g.disc(w * .36, h * .40, w * .27, mix(p.bg, p.a, .16)); art(c, book, { ...p, bg: mix(p.bg, p.a, .16) }, w * .16, h * .40 - w * .20, w * .40, w * .42);
      const z = Math.min(w * .19, h * .56 / [...book.title].length); column(c, book.title, w * .81, h * .08, z, book.face, p.ink, h * .62);
      column(c, book.author, w * .81 - z * .86, h * .09, by, "song", p.a);
    } else {
      const y = heading(c, book, m, h * .045, w - m * 2, w * .155, p.ink, "left", 6); author(m, y + by * 1.9, s.strip === "rain" ? "#f0b8b0" : s.strip === "cat" ? mix(p.bg, p.ink, .7) : p.a);
      const top = y + by * 3, r = Math.min(w * .27, (h * (s.strip === "cat" ? .70 : .66) - top) / 2);
      if (r > w * .1) { c.save(); c.beginPath(); c.arc(w * .5, top + r, r, 0, TAU); c.clip(); g.rect(0, 0, w, h, p.b); art(c, book, { ...p, bg: p.b, b: mix(p.b, p.ink, .16) }, w * .5 - r, top, r * 2, r * 2.02); c.restore(); }
    }
    if (book.volumes) { g.disc(w - m * 1.35, h * .10, w * .075, p.a); c.fillStyle = p.ink; c.textAlign = "center"; c.textBaseline = "middle"; c.font = font("clean", w * .10); c.fillText(slot.vol + 1, w - m * 1.38, h * .103); }
  } else if (n % 4 === 0) { // 图铺满，书名压在上面
    g.rect(0, h * .27, w, h, p.bg); art(c, book, p, 0, h * .26, w, h * .74); const y = heading(c, book, m, h * .035, w - m * 2, w * .17, p.ink); author(m, y + by * 1.9);
  } else if (n % 4 === 1) { // 上下两块
    g.rect(0, 0, w, h * .60, p.b); art(c, book, { ...p, bg: p.b, b: mix(p.b, p.ink, .16) }, 0, 0, w, h * .60); g.rect(0, h * .60, w, h * .008, p.ink); const y = heading(c, book, m, h * .625, w - m * 2, w * .15, p.ink); author(m, Math.max(y + by * 2, h * .93));
  } else if (n % 4 === 2) { // 中间开一扇窗，字居中
    const a = w * .16, k = w - a * 2; g.rect(m * .55, m * .55, w - m * 1.1, h - m * 1.1, mix(p.bg, p.ink, .30)); g.rect(m * .55 + 2, m * .55 + 2, w - m * 1.1 - 4, h - m * 1.1 - 4, p.bg);
    g.rect(a, h * .10, k, h * .46, p.b); art(c, book, { ...p, bg: p.b, b: mix(p.b, p.ink, .16) }, a, h * .10, k, h * .46); const y = heading(c, book, w / 2, h * .575, k * 1.08, w * .13, p.ink, "center", 7); author(w / 2, Math.max(y + by * 2, h * .87), p.ink, "center");
  } else { // 右边竖排书名，左边是图
    const k = w * .66, z = Math.min(w * .165, h * .60 / Math.min(9, [...book.title].length)), t = split(book.title, 9); g.rect(0, 0, k, h, p.b); art(c, book, { ...p, bg: p.b, b: mix(p.b, p.ink, .16) }, 0, 0, k, h);
    if (t.length > 1) {
      column(c, t[0], w * .915, h * .07, w * .115, book.face, p.ink, h * .64); column(c, t.slice(1).join(""), w * .765, h * .11, w * .115, book.face, p.ink, h * .60);
    } else column(c, book.title, w * .83, h * .07, z, book.face, p.ink, h * .62);
    column(c, book.author, w * .83, h * .74, by * .94, "song", p.ink, h * .22);
  }
}

function back(c, book, slot, w, h) {
  const p = colors(book, slot), g = pen(c), m = w * .13, s = SETS[slot.set], z = w * .066;
  g.rect(0, 0, w, h, p.bg);
  if (s) { c.save(); c.translate(-w * .8, 0); STRIPS[s.strip](g, w * .135, h, w * 1.9, seeded(slot.set * 7 + 5)); c.restore(); }
  else { g.rect(m, h * .12, w * .10, h * .006, p.a); }
  c.fillStyle = p.ink; c.textAlign = "left"; c.textBaseline = "alphabetic"; c.font = font("song", z);
  let y = h * .19, lines = wrap(c, book.note ?? "", w - m * 2);
  for (let k = 1; k < 4 && lines.length > 1 && lines.at(-1).length < 4; k++) lines = wrap(c, book.note, w - m * 2 - z * k); // 最后一行别只剩一两个字
  for (const l of lines) { c.fillText(l, m, y); y += z * 1.72; }
  c.font = font("song", z * .72);
  c.fillStyle = mix(p.bg, p.ink, .72);
  c.fillText([book.author, book.year ? (typeof book.year === "number" ? `${book.year} 年首次出版` : `${book.year} 年`) : ""].filter(Boolean).join("　"), m, y + z * .5);
  // 条码
  const r = seeded(hash(book.title)), bw = w * .28, bh = h * .075, bx = w - m - bw, b0 = h * .885 - bh;
  g.rect(bx - w * .02, b0 - w * .02, bw + w * .04, bh + w * .04, "#f7f3ea");
  for (let x = 0; x < bw;) { const k = w * (.003 + r() * .007); g.rect(bx + x, b0, Math.min(k, bw - x), bh, "#1b1524"); x += k + w * (.003 + r() * .006); }
}

/** 整张书衣：封底、书脊、封面连成一片。返回画布，和三段各自的横向位置 */
export function jacket(book, slot, ppm) {
  const t = Math.round(slot.t * ppm), d = Math.round(slot.d * ppm), h = Math.round(slot.h * ppm), W = d * 2 + t, c = canvas(W, h), x = c.getContext("2d");
  x.save(); x.beginPath(); x.rect(0, 0, d, h); x.clip(); back(x, book, slot, d, h); x.restore();
  spine(x, book, slot, d, 0, t, h);
  x.save(); x.translate(d + t, 0); x.beginPath(); x.rect(0, 0, d, h); x.clip(); front(x, book, slot, d, h); x.restore();
  // 封面靠书脊处的压槽
  for (const [a, k] of [[d + t, 1], [d, -1]]) {
    const g = x.createLinearGradient(a, 0, a + k * d * .07, 0);
    for (const [q, v] of [[0, .28], [.35, .04], [.55, .20], [1, 0]]) g.addColorStop(q, `rgb(8 4 20 / ${v})`);
    x.fillStyle = g; x.fillRect(k > 0 ? a : a - d * .07, 0, d * .07, h);
  }
  return { c, u: [d / W, (d + t) / W] };
}

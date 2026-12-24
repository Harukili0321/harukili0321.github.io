// 一天里的天色。每一行是太阳在这个高度时的样子，中间按高度过渡
import { now, solar } from "./sun.js";

const lin = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
/** 高度；天边的颜色和亮度；头顶的；雾里透出来的太阳；照进屋里多少；斜射进窗的太阳；城里的灯还亮几成 */
const row = ([high, lo, a, hi, b, sun, glow, room, beam, lamps]) => {
  const mul = (c, k) => lin(c).map(v => v * k), L = mul(lo, a), H = mul(hi, b);
  return [high, L, H, mul(sun, glow), L.map((v, i) => (v * .42 + H[i] * .58) * room), mul(sun, beam), [lamps]];
};
const DUSK = [
  [-13, "#3a3f86", 0, "#1c2350", 0, "#ff5a30", 0, 0, 0, 1],
  [-7, "#c2587e", .13, "#34398a", .08, "#ff5a30", .02, 1.1, 0, 1],
  [-2, "#ff7d66", .52, "#5a55b0", .26, "#ff6a34", .30, 1.0, 0, .95],
  [1.5, "#ff9a62", .88, "#8a70c4", .50, "#ff7c38", .95, .85, .42, .85],
  [7, "#ffc48e", 1.02, "#9aa4dc", .76, "#ffa860", 1.0, .78, .62, .65],
  [13, "#ece8e8", 1.38, "#7cb2ee", 1.32, "#ffe0b4", .42, .54, .24, .40],
  [20, "#cce6ff", 1.70, "#5aa4f4", 1.62, "#fff2dc", 0, .46, 0, .26],
].map(row);
const DAWN = [ // 窗朝西，早上看不到太阳，也没有光斜射进来
  [-13, "#3a3f86", 0, "#1c2350", 0, "#ffd0c0", 0, 0, 0, 1],
  [-7, "#8a6aa8", .12, "#2f3f8c", .09, "#ffd0c0", 0, 1.1, 0, 1],
  [-2, "#f09aa8", .46, "#5f6cc0", .32, "#ffd0c0", .06, 1.0, 0, .92],
  [3, "#ffc2b4", .84, "#8fa2de", .60, "#ffe0d0", .14, .90, 0, .72],
  [10, "#eee4e6", 1.30, "#7eb0ee", 1.24, "#fff0e4", .08, .58, 0, .44],
  [20, "#cce6ff", 1.70, "#5aa4f4", 1.62, "#fff2dc", 0, .46, 0, .26],
].map(row);

const ramp = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 现在的天。颜色都是线性的；night、dusk、dawn、day 是四种天色各占几成，加起来是 1 */
export function sky({ high, pm, lit, slant } = solar(now())) {
  const T = pm ? DUSK : DAWN, k = Math.min(T.length - 2, Math.max(0, T.findIndex(r => r[0] > high) - 1 + (high >= T.at(-1)[0] ? T.length : 0)));
  const a = T[k], b = T[k + 1], t = Math.min(1, Math.max(0, (high - a[0]) / (b[0] - a[0]))), [lo, hi, glow, room, beam, [lamps]] = a.slice(1).map((c, i) => c.map((v, j) => v + (b[i + 1][j] - v) * t));
  const night = 1 - ramp(high, -9, -1), day = ramp(high, 4, 15), low = Math.max(0, 1 - night - day);
  return { high, pm, lo, hi, glow, room, beam, lamps, night, day, dusk: pm ? low : 0, dawn: pm ? 0 : low, lit, slant };
}

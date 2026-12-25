// 墙上那块霓虹灯牌的颜色。图案和颜色都在 sign.json，一行一根灯管：[SVG 路径, 颜色]，100 格宽、456 格高，small 是贴着底板装的小件。
// 灯光照到哪儿、有多亮是渲染好的，颜色在这里给：只改颜色，刷新就能看到；改了图案要重新渲染（见 README）
import sign from "./sign.json";

const W = 150, H = 484, X = 25, Y = 22; // 整块牌子多大（格），图案的左上角在它里面的哪儿
const linear = c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4), gamma = c => (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055);
/** 颜色 → 线性光。黄和青看着比红亮得多，压到差不多 */
const even = hex => {
  const c = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255)), top = Math.max(...c), l = (c[0] * .2126 + c[1] * .7152 + c[2] * .0722) / top;
  return c.map(v => v / top * Math.min(1, (.30 / l) ** .55));
};
const TUBES = [...sign.tubes, ...sign.small].map(([d, hex]) => {
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", d);
  const len = p.getTotalLength() || 1;
  return { d, color: even(hex), len, y: [.1, .3, .5, .7, .9].reduce((a, k) => a + p.getPointAtLength(len * k).y / 5, 0) / 456 };
});
const mean = k => { const all = TUBES.reduce((a, t) => a + t.len * k(t.y), 0); return [0, 1, 2].map(i => TUBES.reduce((a, t) => a + t.color[i] * t.len * k(t.y), 0) / all); };

/** 照到屋里别处是什么颜色：高处多是上半截灯管的光，低处多是下半截的 */
export const HI = mean(y => 1.05 - y), LO = mean(y => .05 + y), MID = mean(() => 1);
export const glsl = c => `vec3(${c.map(v => v.toFixed(4)).join(", ")})`;

/** 牌子上每一处离哪根灯管最近，就涂成那根的颜色 */
export function map() {
  const draw = (k, widths) => { // 从粗到细一遍遍描，留在最上面的就是离得最近的。k 是一格几个像素
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(W * k), height: Math.round(H * k) }), x = c.getContext("2d");
    x.scale(c.width / W, c.height / H); x.translate(X, Y);
    x.lineCap = x.lineJoin = "round";
    for (const [w, a] of widths) for (const t of TUBES) {
      x.lineWidth = w;
      x.globalAlpha = a;
      x.strokeStyle = `rgb(${t.color.map(v => Math.round(gamma(v) * 255)).join(" ")})`;
      x.stroke(new Path2D(t.d));
    }
    return c;
  };
  const far = draw(.10, [220, 150, 100, 72, 52, 38, 28].map(w => [w, 1])), near = draw(2, [[30, .2], [25, .3], [20, .5], [16, 1], [11, 1], [7, 1]]), c = Object.assign(document.createElement("canvas"), { width: W * 2, height: H * 2 }), x = c.getContext("2d");
  x.imageSmoothingQuality = "high";
  x.drawImage(far, 0, 0, c.width, c.height); // 离灯管远的地方画得很小再放大，几种颜色慢慢过渡，底板上看不出分界
  x.drawImage(near, 0, 0);
  return c;
}

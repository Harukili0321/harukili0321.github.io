// 抠白底：边缘按颜色定，发丝、星星、感叹线都能留住；哪些白是背景、哪些是白衣服白头发，看颜色，再让两个专认动漫角色的模型来分。
// 模型和运行库只装在本机的 tools/.cutout（不进仓库），没有的话只按颜色来，保守一些。
//   node tools/cutout.js --install           装模型（共 670 MB：ToonOut，MIT；anime-seg，Apache-2.0）
//   node tools/cutout.js 图片... [--out 目录]  抠出来看看；--also 0.19,0.77 --keep 0.5,0.4 指定某一点那块白要抠掉、要留着
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import sharp from "sharp";

const HOME = path.join(path.dirname(fileURLToPath(import.meta.url)), ".cutout"), MAX = 1600;
const MODELS = [ // 前一个认得出头发、手臂之间的小缝，可有时把白花边当成背景；后一个反过来
  ["toonout-fp16.onnx", "https://huggingface.co/sprited/birefnet-toonout-onnx/resolve/2ded6fe6063fe146b7b30d8b4cfc5636df322525/birefnet-toonout-fp16.onnx", "213a8a98ee426ef8f02d247eb5a5a9889359e37c2e1e7e31e282d61034d08a83"],
  ["isnetis.onnx", "https://huggingface.co/skytnt/anime-seg/resolve/main/isnetis.onnx", "f15622d853e8260172812b657053460e20806f04b9e05147d49af7bed31a6e99"],
];

const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]];

let models;
/** 两个模型各自认为每个像素是人物的可能性，0 到 255；没装模型返回 null */
async function person(img, w, h) {
  if (models === undefined) try {
    const ort = createRequire(path.join(HOME, "x.js"))("onnxruntime-node"), open = (file, ep, level) => ort.InferenceSession.create(path.join(HOME, file), { executionProviders: ep, graphOptimizationLevel: level, logSeverityLevel: 3 });
    // 显卡上关掉图优化才快：一张不到半秒，开着要好几秒
    models = { ort, run: [] };
    for (const [file] of MODELS) models.run.push(await (process.platform === "win32" ? open(file, ["dml"], "disabled").catch(() => open(file, ["cpu"], "basic")) : open(file, ["cpu"], "basic")));
  } catch { models = null; }
  if (!models) return null;
  const S = 1024, n = S * S, { ort, run: [a, b] } = models, page = sharp(img, { raw: { width: w, height: h, channels: 4 } }).removeAlpha(), x = new Float32Array(3 * n);
  const grey = v => Buffer.from(v.map(k => Math.max(0, Math.min(255, k * 255)))), back = (buf, box) => { const m = sharp(buf, { raw: { width: S, height: S, channels: 1 } }); return (box ? m.extract(box) : m).toBuffer({ resolveWithObject: true }).then(({ data, info }) => sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).resize(w, h, { fit: "fill" }).extractChannel(0).raw().toBuffer()); };
  // 前一个要拉成正方形；后一个保持比例，四周补黑
  try {
    const full = await page.clone().resize(S, S, { fit: "fill" }).raw().toBuffer();
    for (const [c, mean, std] of [[0, .485, .229], [1, .456, .224], [2, .406, .225]]) for (let i = 0; i < n; i++) x[c * n + i] = (full[i * 3 + c] / 255 - mean) / std;
    const one = await back(grey((await a.run({ image: new ort.Tensor("float32", x, [1, 3, S, S]) })).mask.data));
    const k = S / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k), left = (S - W) >> 1, top = (S - H) >> 1, fit = await page.clone().resize(W, H, { fit: "fill" }).raw().toBuffer();
    x.fill(0);
    for (let c = 0; c < 3; c++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) x[c * n + (j + top) * S + i + left] = fit[(j * W + i) * 3 + c] / 255;
    return [one, await back(grey((await b.run({ img: new ort.Tensor("float32", x, [1, 3, S, S]) })).mask.data), { left, top, width: W, height: H })];
  } catch (e) { console.log("抠图的模型出错了，这次只按颜色抠：" + e.message); models = null; return null; }
}

/** 连成一片的分成一块一块，返回每个像素的编号和每块的情况 */
function pieces(on, w, h) {
  const n = w * h, lab = new Int32Array(n), list = [null], q = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (lab[s] || !on[s]) continue;
    const id = list.length, p = { id, from: s, n: 0, top: 0, left: 0, right: 0, bottom: 0 };
    let head = 0, tail = 0;
    q[tail++] = s;
    lab[s] = id;
    while (head < tail) {
      const i = q[head++], x = i % w;
      p.n++;
      if (i < w) p.top++;
      if (i >= n - w) p.bottom++;
      if (!x) p.left++; else if (on[i - 1] && !lab[i - 1]) { lab[i - 1] = id; q[tail++] = i - 1; }
      if (x === w - 1) p.right++; else if (on[i + 1] && !lab[i + 1]) { lab[i + 1] = id; q[tail++] = i + 1; }
      if (i >= w && on[i - w] && !lab[i - w]) { lab[i - w] = id; q[tail++] = i - w; }
      if (i < n - w && on[i + w] && !lab[i + w]) { lab[i + w] = id; q[tail++] = i + w; }
    }
    list.push(p);
  }
  return { lab, list };
}

/** 每个像素离 on 以外最近有多远（横竖走几步） */
function depth(on, w, h) {
  const n = w * h, d = new Uint16Array(n);
  for (let i = 0; i < n; i++) if (on[i]) d[i] = 1 + Math.min(i % w ? d[i - 1] : 60000, i >= w ? d[i - w] : 60000);
  for (let i = n - 1; i >= 0; i--) if (on[i]) d[i] = Math.min(d[i], 1 + Math.min(i % w < w - 1 ? d[i + 1] : 60000, i < n - w ? d[i + w] : 60000));
  return d;
}

/**
 * 把白色分成一片一片。和 pieces 不同的是，只隔着窄缺口（不到 2r 宽）连着的算两片：
 * 描边常有断口，白底不能从断口漏进衣服和装饰物里。
 */
function areas(on, deep, w, h, r) {
  const n = w * h, core = pieces(deep.map(d => (d > r ? 1 : 0)), w, h), lab = core.lab, q = new Int32Array(n), left = new Uint8Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (lab[i]) { q[tail++] = i; left[i] = Math.ceil(r * 1.6) + 1; }
  const grow = (i, j) => { if (on[j] && !lab[j]) { lab[j] = lab[i]; left[j] = left[i] - 1; q[tail++] = j; } };
  while (head < tail) { // 每片从宽敞的地方往外长回去，长到描边为止，但不往窄缝深处钻
    const i = q[head++], x = i % w;
    if (left[i] < 2) continue;
    if (x) grow(i, i - 1);
    if (x < w - 1) grow(i, i + 1);
    if (i >= w) grow(i, i - w);
    if (i + w < n) grow(i, i + w);
  }
  const rest = pieces(on.map((v, i) => (v && !lab[i] ? 1 : 0)), w, h), base = core.list.length - 1, list = [null];
  for (let i = 0; i < n; i++) {
    if (rest.lab[i]) lab[i] = rest.lab[i] + base;
    if (lab[i]) (list[lab[i]] ??= { id: lab[i], from: i, n: 0 }).n++;
  }
  return { lab, list: Array.from(list, p => p ?? null) };
}

/** 照模型画的界线分：每个白色像素是不是背景。界线在描边附近会差一两个像素，所以贴着描边的那几个像素跟着这块白的中间走 */
function split(white, deep, mask, w, h, unit) {
  const n = w * h, near = Math.round(4 * unit), out = new Uint8Array(n), v = Float32Array.from(mask), u = new Float32Array(n);
  for (let k = 0; k < 6; k++) { // 先把界线抹平
    for (let i = 0; i < n; i++) {
      if (!white[i]) continue;
      const x = i % w;
      let s = v[i], c = 1;
      if (x && white[i - 1]) { s += v[i - 1]; c++; }
      if (x < w - 1 && white[i + 1]) { s += v[i + 1]; c++; }
      if (i >= w && white[i - w]) { s += v[i - w]; c++; }
      if (i + w < n && white[i + w]) { s += v[i + w]; c++; }
      u[i] = s / c;
    }
    v.set(u);
  }
  for (let i = 0; i < n; i++) {
    if (!white[i]) continue;
    let j = i;
    for (let k = 0; k < near && deep[j] <= near; k++) { // 往这块白的中间走
      const x = j % w;
      let best = j;
      if (x && deep[j - 1] > deep[best]) best = j - 1;
      if (x < w - 1 && deep[j + 1] > deep[best]) best = j + 1;
      if (j >= w && deep[j - w] > deep[best]) best = j - w;
      if (j + w < n && deep[j + w] > deep[best]) best = j + w;
      if (best === j) break;
      j = best;
    }
    out[i] = v[j] < 128 ? 1 : 0;
  }
  return out;
}

/**
 * 返回 { cut, white, sure }：cut 是抠好的 WebP（透明底），不是白底图、或者抠了反而不好看时是 null；
 * white 表示上沿有一片白，算是白底图；sure 表示有模型帮着判断过。
 * also、keep 是手工纠正：[[x, y], ...]，0 到 1，这几点所在的那块白一定抠掉、一定留着。
 */
export async function cutout(buf, { also, keep } = {}) {
  if ((await sharp(buf).metadata()).pages > 1) return { cut: null, white: true, sure: true }; // 会动的图，抠了就不动了
  const { data, info } = await sharp(buf).rotate().resize({ width: MAX, height: MAX, fit: "inside", withoutEnlargement: true }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, n = w * h, unit = Math.max(w, h) / 1000; // 各种宽度按长边一千像素算
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 250) return { cut: null, sure: true }; // 本来就有透明的地方，不用抠

  const white = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const lo = Math.min(data[p], data[p + 1], data[p + 2]), hi = Math.max(data[p], data[p + 1], data[p + 2]);
    white[i] = lo >= 236 && hi - lo < 14 ? 1 : 0;
  }
  // 画面最外面两圈的描边常常发虚，白底会从那儿漏进衣服和翅膀里：分块时先不算，最后跟着里面一格走
  const pure = white.slice(), E = 2, inside = i => { const x = i % w, y = (i - x) / w; return x >= E && y >= E && x < w - E && y < h - E; };
  const deep = depth(white.map((v, i) => (inside(i) ? v : 1)), w, h); // 量宽窄时画面外面照旧当成空着的，贴边的白才不会显得窄
  for (let i = 0; i < n; i++) if (!inside(i)) white[i] = deep[i] = 0;
  const { lab, list } = areas(white, deep, w, h, 7 * unit);
  for (const p of list) if (p) Object.assign(p, { top: 0, side: 0, edge: 0, wide: 0, m: 0, c: [0, 0, 0], who: 0, alt: 0, rim: 0, held: 0, touch: new Map() });
  for (let i = 0; i < n; i++) if (lab[i]) {
    const p = list[lab[i]], x = i % w, y = (i - x) / w, top = y === E, side = x === E || x === w - 1 - E;
    if (top) p.top++;
    if (side) p.side++;
    if (top || side || y === h - 1 - E) p.edge++;
    p.wide = Math.max(p.wide, deep[i]);
  }
  const main = list.filter(p => p && p.top > w * .1).sort((a, b) => b.n - a.n)[0];
  if (!main) return { cut: null, sure: true };
  const [mask, other] = await person(data, w, h) ?? [], no = { cut: null, white: true, sure: !!mask }, step = Math.round(4 * unit);

  // 每片白看几样：正中间的颜色（离描边远，没被压缩弄脏）、两个模型各觉得有多大比例是人物、四周是不是人物、和旁边那片的接口多宽
  for (let i = 0; i < n; i++) {
    const p = list[lab[i]];
    if (!p) continue;
    const x = i % w, y = (i - x) / w;
    if (mask) { p.who += mask[i] / 255; p.alt += other[i] / 255; }
    if (deep[i] >= Math.max(2, p.wide * .55)) { p.m++; for (let c = 0; c < 3; c++) p.c[c] += data[i * 4 + c]; }
    for (const [a, b] of SIDES) {
      const X = x + a, Y = y + b, j = Y * w + X;
      if (X < 0 || Y < 0 || X >= w || Y >= h || lab[j] === p.id) continue;
      if (lab[j]) { p.touch.set(lab[j], (p.touch.get(lab[j]) ?? 0) + 1); continue; }
      p.rim++;
      if (mask?.[Math.min(h - 1, Math.max(0, y + b * step)) * w + Math.min(w - 1, Math.max(0, x + a * step))] > 127) p.held++;
    }
  }
  for (const p of list) if (p) { p.c = p.c.map(v => v / Math.max(1, p.m)); p.who /= p.n; p.alt /= p.n; p.held /= Math.max(1, p.rim); p.wide /= unit; }
  const tones = [main, ...list.filter(p => p && mask && p.who < .03 && p.alt < .05 && p.wide >= 14)].map(p => p.c); // 肯定是背景的那几片是什么颜色
  for (const p of list) if (p) p.off = Math.min(...tones.map(t => Math.max(...t.map((v, c) => Math.abs(v - p.c[c])))));
  // 这张画里的白衣服是不是和白底一模一样。多数画的衣服会带一点点色，一比就知道；一模一样的，颜色就帮不上忙
  const cloth = list.filter(p => p && p.who > .9 && p.alt > .9 && p.wide >= 8), sum = ps => ps.reduce((s, p) => s + p.n, 0), plain = sum(cloth.filter(p => p.off <= .6)) >= Math.max(1, sum(cloth)) * .75 || sum(cloth) < 2000 * unit * unit;
  const at = ps => new Set((ps ?? []).map(([x, y]) => { // 点在描边上也没关系，找离得最近的那片白
    const X = Math.floor(x * w), Y = Math.floor(y * h);
    for (let r = 0; r < 12 * unit; r++) for (let b = Math.max(0, Y - r); b <= Math.min(h - 1, Y + r); b++) for (let a = Math.max(0, X - r); a <= Math.min(w - 1, X + r); a++) if (lab[b * w + a]) return lab[b * w + a];
    return 0;
  })), more = at(also), less = at(keep);
  const back = list.map(p => {
    if (!p || less.has(p.id)) return false;
    if (p === main || more.has(p.id)) return true;
    if (mask && p.edge && p.n < 250 * unit * unit && p.off < 2 && p.alt < .5) return true; // 头发之间的空当被画面边切出来的一小角，模型在边上看不准
    if (!mask) return (p.top && p.off < 1.5) || (p.side && p.off < .7); // 没有模型：只认从上面和两侧连进来、颜色又和白底一样的
    // 圈在里面的：四周得是人物，才是头发或身体之间的缝；装饰物里的白留着
    if (!p.edge && !(p.n > 14 * unit * unit && p.held > .5)) return false;
    const agree = p.alt < .5, size = p.wide >= 14 ? 0 : p.wide >= 9.5 ? 1 : p.wide >= 8 ? 2 : 3; // 越窄的地方颜色越容易被描边弄脏，放宽一些
    if (p.off > (agree ? [2.5, 4, 4, 6] : [.7, .85, 1.6, 4.5])[size]) return false;   // 带颜色的是头发、衣服
    if (p.alt >= .97 && (plain || p.n > 11 * (p.wide * unit) ** 2)) return false; // 又长又窄的一条多半是翅膀的骨架、绳子
    return p.who < (agree ? .5 : .15);
  });
  const mouth = p => { let m = 0; for (const [id, c] of p.touch) if (back[id]) m += c; return m / Math.max(1, p.rim + m); }; // 四周有多大比例直接敞向背景
  if (mask) { // 小装饰（爱心、气泡、光环、鱼）里面的白要留着：它们只有一圈描边，越过去就是背景；头发和身体之间的缝，对面是人物
    const over = [12, 16, 20].map(v => Math.round(v * unit)); // 描边斜着走的时候要多走几步才越得过去
    for (const p of list) if (p) p.sides = p.across = 0;
    for (let i = 0; i < n; i++) {
      const p = deep[i] === 1 && list[lab[i]];
      if (!p || p === main || p.edge || !back[p.id]) continue;
      const x = i % w, y = (i - x) / w;
      for (const [a, b] of SIDES) {
        const X = x + a, Y = y + b;
        if (X < 0 || Y < 0 || X >= w || Y >= h || white[Y * w + X]) continue;
        const there = over.map(d => { const U = x + a * d, V = y + b * d; return U < 0 || V < 0 || U >= w || V >= h ? main.id : lab[V * w + U]; });
        if (there.includes(p.id)) continue; // 里面画的线，比如鱼的眼睛
        p.sides++;
        if (there.some(t => back[t])) p.across++;
      }
    }
    const kept = list.filter(p => p && p.sides && p.across > p.sides * .7 && mouth(p) < .12 && !more.has(p.id));
    for (const p of kept) { back[p.id] = false; p.kept = true; }
  }
  for (let again = true; again;) { // 向背景敞着大口的也是背景，比如雪花的枝杈之间；只有小断口的不算，比如一个玻璃球
    again = false;
    for (const p of list) {
      if (!p || back[p.id] || p.kept || less.has(p.id) || (mask && (p.who > .5 || (plain && p.alt >= .97)))) continue;
      const m = mouth(p);
      if (m > .1 && (p.off < (p.wide >= 8 ? 3 : 7) || (mask && m > .25 && p.who < .05 && p.alt < .9))) back[p.id] = again = true;
    }
  }
  const bg = lab.map(id => (back[id] ? 1 : 0));

  if (mask) { // 没有描边、和背景连成一大片的白衣服白头发，照模型画的界线切开
    const v = split(white, deep, mask, w, h, unit), odd = pieces(v.map((b, i) => (white[i] && b !== bg[i] ? 1 : 0)), w, h);
    for (const p of odd.list) if (p) Object.assign(p, { core: 0, who: 0, alt: 0 });
    for (let i = 0; i < n; i++) { const p = odd.list[odd.lab[i]]; if (p) { p.who += mask[i] / 255; p.alt += other[i] / 255; if (deep[i] > 8 * unit) p.core++; } }
    for (let i = 0; i < n; i++) {
      const p = odd.list[odd.lab[i]], id = lab[i];
      if (!p || more.has(id) || less.has(id)) continue;
      if (bg[i] && !p.core && p.n > 30 * unit * unit && p.who > p.n * .55 && p.alt > p.n * .5) bg[i] = 0; // 背景从画面边上、描边的断口漏进来的一小截
      if (p.core < 500 * unit * unit) continue;
      if (bg[i] ? p.who > p.n * .85 && p.alt > p.n * .5 : p.who < p.n * .1 && p.alt < p.n * .5 && list[id].off < 1.5) bg[i] ^= 1;
    }
  }
  for (let k = 0; k < 4; k++) { // 切口抹平
    const was = bg.slice();
    for (let i = w * 2; i < n - w * 2; i++) {
      if (!white[i]) continue;
      let a = 0, b = 0;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const j = i + y * w + x; if (white[j]) { b++; a += was[j]; } }
      bg[i] = a * 2 > b ? 1 : a * 2 < b ? 0 : was[i];
    }
  }
  // 缝隙尖角里零星的小白点：和背景只隔着两三个压缩弄脏的浅色像素，也是背景
  const crumbs = pieces(bg.map((b, i) => (white[i] && !b ? 1 : 0)), w, h), q = new Int32Array(n), left = new Uint8Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (bg[i]) { q[tail++] = i; left[i] = 4; }
  while (head < tail) {
    const i = q[head++], x = i % w;
    for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= n || left[j]) continue;
      const p = crumbs.list[crumbs.lab[j]];
      if (less.has(lab[j])) continue;
      if (p ? p.n < 40 * unit * unit : left[i] > 1 && Math.min(data[j * 4], data[j * 4 + 1], data[j * 4 + 2]) > 200) { left[j] = p ? 4 : left[i] - 1; q[tail++] = j; if (p) bg[j] = 1; }
    }
  }
  if (process.env.CUT_DEBUG > 1) for (const p of list) if (p && p.n > 60 * unit * unit && p !== main && (back[p.id] || p.who < .97)) console.log(`  ${back[p.id] ? "抠" : "留"} ${(p.from % w / w * 100).toFixed(0)}%,${(Math.floor(p.from / w) / h * 100).toFixed(0)}% 大小 ${p.n} 半宽 ${p.wide.toFixed(0)} 人物 ${p.who.toFixed(2)} / ${p.alt.toFixed(2)} 四周人物 ${p.held.toFixed(2)} 色差 ${p.off.toFixed(1)} ${p.edge ? "边" : ""}${p.sides ? ` 对面是背景 ${(p.across / p.sides).toFixed(2)}` : ""}${p.kept ? " 装饰" : ""}`);
  if (process.env.CUT_DEBUG) console.log({ 白衣服和白底同色: plain });

  const beside = i => { // 贴着画面边的一点，跟离它最近的那片白走：旁边是背景就是背景，旁边是衣服就是衣服
    const x = i % w, y = (i - x) / w, X = Math.min(w - 1 - E, Math.max(E, x)), Y = Math.min(h - 1 - E, Math.max(E, y)), flat = Math.min(y, h - 1 - y) < Math.min(x, w - 1 - x);
    for (let d = 0; d < 90 * unit; d++) for (const s of [d, -d]) {
      const u = flat ? X + s : X, v = flat ? Y : Y + s, j = v * w + u;
      if (u >= E && v >= E && u < w - E && v < h - E && white[j]) return bg[j];
    }
    return mask && (mask[i] > 127 || other[i] > 127) ? 0 : 1;
  };
  for (let i = 0; i < n; i++) if (pure[i] && !inside(i)) bg[i] = beside(i); // 最外面两圈

  let area = 0, open = 0;
  for (let i = 0; i < n; i++) if (bg[i]) { area++; if (deep[i] > 40 * unit) open++; }
  if (area < n * .06 || area > n * .92 || open < area * .05) return no; // 只有一圈白框、几条白线的不是白底图

  // 贴纸的上沿和两侧上半截多半是白的，人物以外也几乎全是白的。整幅的插画、有色块和对话框的设定稿不是，保持原样
  let brow = 0, sides = 0, outside = 0, blank = 0;
  for (let x = 0; x < w; x++) brow += bg[x];
  for (let y = 0; y < h * .4; y++) sides += bg[y * w] + bg[y * w + w - 1];
  if (mask) for (let i = 0; i < n; i++) if (mask[i] < 128 && other[i] < 128) { outside++; blank += bg[i]; }
  if (process.env.CUT_DEBUG) console.log({ 上沿: +(brow / w).toFixed(2), 两侧: +(sides / (h * .8)).toFixed(2), 人物外的白: +(blank / Math.max(1, outside)).toFixed(2) });
  if (brow < w * .4 || sides < h * .4 || blank < outside * .8) return no;
  // 背景和人物之间没有描边、只能在一片白里硬切的地方有多长。好几幅拼在一起、下面淡出去的设定稿切口很长，抠出来不好看
  let seam = 0;
  for (let i = 0; i < n; i++) if (bg[i]) for (const j of [i % w < w - 1 ? i + 1 : -1, i + w, i % w ? i - 1 : -1, i - w]) if (j >= 0 && j < n && white[j] && !bg[j]) seam++;
  if (process.env.CUT_DEBUG) console.log({ 切口: Math.round(seam / unit) });
  if (seam > 100 * unit) return no;

  // 离开人物单独待着的黑字：衬着暗处就看不见了，这种图保持原样
  const fg = bg.map(v => 1 - v), loose = pieces(fg, w, h);
  for (const p of loose.list) if (p) Object.assign(p, { who: 0, dark: 0, light: 0, grey: 0 });
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    const p = loose.list[loose.lab[i]], lo = Math.min(data[k], data[k + 1], data[k + 2]), hi = Math.max(data[k], data[k + 1], data[k + 2]);
    if (!p) continue;
    if (mask) p.who += mask[i] / 255;
    if (hi < 90) p.dark++;
    if (lo > 150) p.light++;
    if (lo > 200 && hi - lo < 14) p.grey++;
  }
  const ink = loose.list.reduce((s, p) => s + (p && p.n < n * .02 && p.dark > p.n * .45 ? p.n : 0), 0);
  if (process.env.CUT_DEBUG) console.log({ 黑字: +(ink / n * 100).toFixed(2) });
  if (ink > n * .015) return no;

  // 压缩留下的零星浅点、一抹浅灰不要（水印的小字比这大也比这深，会留住）
  for (let i = 0; i < n; i++) {
    const p = loose.list[loose.lab[i]];
    if (p && ((p.n < 12 * unit * unit && p.light > p.n * .5) || (p.n < 400 * unit * unit && p.grey > p.n * .9 && p.who < p.n * .2))) { fg[i] = 0; bg[i] = 1; }
  }

  // 边上几个像素是画和白底混出来的：从附近最深的颜色反推它有多透明，换回画本来的颜色，不留白边。
  // 从外往里一路越来越深的才算混出来的，过了描边又变浅的是画自己的颜色
  const near = depth(fg, w, h), out = Buffer.from(data), R = Math.max(3, Math.round(3 * unit)), dark = i => (255 - data[i * 4]) ** 2 + (255 - data[i * 4 + 1]) ** 2 + (255 - data[i * 4 + 2]) ** 2, mixed = new Uint8Array(n);
  for (let i = 0; i < n; i++) { // 描边贴着画面边的地方，外面那点发虚的浅色也算混出来的
    const x = i % w, y = (i - x) / w, out = Math.min(x, y, w - 1 - x, h - 1 - y);
    const lo = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]), hi = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (out >= R || !fg[i] || near[i] <= out + 1 || lo < 120 || hi - lo > 40) continue;
    const j = (Math.min(h - 1 - R, Math.max(R, y)) * w + Math.min(w - 1 - R, Math.max(R, x))) * 4; // 往里几步就是深色的描边，才算发虚；浅色的头发不算
    if (Math.min(data[j], data[j + 1], data[j + 2]) < 90 && beside(i)) near[i] = out + 1;
  }
  for (let d = 1; d <= R; d++) for (let i = 0; i < n; i++) {
    if (near[i] !== d) continue;
    const x = i % w, k = dark(i) * 1.2 + 300;
    if (d === 1 || (x && mixed[i - 1] && dark(i - 1) < k) || (x < w - 1 && mixed[i + 1] && dark(i + 1) < k) || (i >= w && mixed[i - w] && dark(i - w) < k) || (i + w < n && mixed[i + w] && dark(i + w) < k)) mixed[i] = d;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = i * 4;
    const outer = bg[i] && ((x && fg[i - 1]) || (x < w - 1 && fg[i + 1]) || (y && fg[i - w]) || (y < h - 1 && fg[i + w])); // 紧贴着画面的那圈白，其实也混了一点描边的颜色
    if (bg[i] && !outer) { out[p] = out[p + 1] = out[p + 2] = out[p + 3] = 0; continue; }
    if (!outer && !mixed[i]) continue;
    let best = -1, most = 0;
    for (let v = Math.max(0, y - R); v <= Math.min(h - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(w - 1, x + R); u++) {
      const j = v * w + u, s = bg[j] ? 0 : dark(j);
      if (s > most) { most = s; best = j * 4; }
    }
    if (best < 0 || most < 900) { if (outer) out[p + 3] = 0; continue; }
    const a = ((255 - data[p]) * (255 - data[best]) + (255 - data[p + 1]) * (255 - data[best + 1]) + (255 - data[p + 2]) * (255 - data[best + 2])) / most;
    if (!outer && a >= .97) continue;
    out[p] = data[best]; out[p + 1] = data[best + 1]; out[p + 2] = data[best + 2];
    out[p + 3] = Math.round(255 * Math.max(0, Math.min(1, a)));
  }
  return { cut: await sharp(out, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 88, alphaQuality: 92, effort: 5 }).toBuffer(), white: true, sure: !!mask };
}

/** 放到另一个线程里抠：装模型要十几秒，这期间不卡住别的事。返回的函数和 cutout 一样用 */
export function helper() {
  const w = new Worker(new URL(import.meta.url)), wait = new Map();
  let n = 0;
  w.unref();
  w.on("message", ({ id, r, e }) => { const [ok, no] = wait.get(id); wait.delete(id); if (e) no(new Error(e)); else ok({ ...r, cut: r.cut && Buffer.from(r.cut) }); });
  w.on("error", e => { for (const [, no] of wait.values()) no(e); wait.clear(); });
  return buf => new Promise((ok, no) => { wait.set(++n, [ok, no]); w.postMessage({ id: n, buf }); });
}
if (!isMainThread) parentPort.on("message", ({ id, buf }) => cutout(Buffer.from(buf)).then(r => parentPort.postMessage({ id, r }), e => parentPort.postMessage({ id, e: e.message })));

async function install() {
  fs.mkdirSync(HOME, { recursive: true });
  if (!fs.existsSync(path.join(HOME, "package.json"))) fs.writeFileSync(path.join(HOME, "package.json"), '{ "private": true }\n');
  if (!fs.existsSync(path.join(HOME, "node_modules/onnxruntime-node"))) spawnSync("npm", ["i", "onnxruntime-node", "--no-audit", "--no-fund"], { cwd: HOME, stdio: "inherit", shell: true });
  let proxy = "";
  try { proxy = execFileSync("git", ["config", "--get", "http.proxy"], { encoding: "utf8" }).trim(); } catch { /* 没设代理 */ }
  for (const [file, url, sum] of MODELS) {
    const to = path.join(HOME, file), ok = () => fs.existsSync(to) && crypto.createHash("sha256").update(fs.readFileSync(to)).digest("hex") === sum;
    if (!ok()) spawnSync("curl", ["-L", "-C", "-", "--retry", "8", ...(proxy ? ["-x", proxy] : []), "-o", to, url], { stdio: "inherit" });
    if (!ok()) { console.log("没下完整，再运行一次会接着下。"); process.exit(1); }
  }
  console.log("装好了。");
}

if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), files = [], opt = { also: [], keep: [] };
  let dir = ".";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--out") dir = args[++i];
    else if (args[i] === "--also" || args[i] === "--keep") opt[args[i].slice(2)].push(args[++i].split(",").map(Number));
    else if (!args[i].startsWith("--")) files.push(args[i]);
  }
  if (args.includes("--install")) await install();
  else for (const f of files) {
    const t = Date.now(), r = await cutout(fs.readFileSync(f), opt), name = path.parse(f).name;
    let to = path.join(dir, name + ".webp");
    if (path.resolve(to) === path.resolve(f)) to = path.join(dir, name + "-抠好.webp"); // 别盖掉原图
    if (r.cut) fs.writeFileSync(to, r.cut);
    const root = path.join(HOME, "../.."), list = path.join(root, "src/plain.json"); // 直接抠进网站里的：以前选过用原图的，现在不算数了
    if (r.cut && path.resolve(dir) === path.join(root, "public/holo") && fs.existsSync(list)) {
      const all = JSON.parse(fs.readFileSync(list, "utf8"));
      if (all.includes(path.basename(f))) { fs.writeFileSync(list, JSON.stringify(all.filter(x => x !== path.basename(f)), null, 2) + "\n"); console.log(`${path.basename(f)} 原来记着用原图，已经从 src/plain.json 去掉`); }
    }
    console.log(`${path.basename(f)}: ${r.cut ? `${(r.cut.length / 1024).toFixed(0)} KB` : "保持原样"}${r.sure ? "" : "（没用模型）"} ${Date.now() - t}ms`);
  }
}

// 抠白底：边缘按颜色定，发丝、星星、感叹线都能留住；每一块白色是背景还是白衣服，让专认动漫角色的模型来判断。
// 模型和运行库只装在本机的 tools/.cutout（不进仓库），没有的话只按颜色来，保守一些。
//   node tools/cutout.js --install           装模型（176 MB，anime-seg，Apache-2.0）
//   node tools/cutout.js 图片... [--out 目录]  抠出来看看
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HOME = path.join(path.dirname(fileURLToPath(import.meta.url)), ".cutout"), MODEL = path.join(HOME, "isnetis.onnx"), MAX = 1600;
const SOURCE = "https://huggingface.co/skytnt/anime-seg/resolve/main/isnetis.onnx", SUM = "f15622d853e8260172812b657053460e20806f04b9e05147d49af7bed31a6e99";

let session;
/** 模型认为每个像素是人物的可能性，0 到 1；没装模型返回 null */
async function person(img, w, h) {
  if (session === undefined) try {
    const ort = createRequire(path.join(HOME, "x.js"))("onnxruntime-node"), open = ep => ort.InferenceSession.create(MODEL, { executionProviders: ep, logSeverityLevel: 3 });
    session = { ort, run: await (process.platform === "win32" ? open(["dml", "cpu"]).catch(() => open(["cpu"])) : open(["cpu"])) };
  } catch { session = null; }
  if (!session) return null;
  const S = 1024, k = S / Math.max(w, h), a = Math.round(w * k), b = Math.round(h * k), x0 = (S - a) >> 1, y0 = (S - b) >> 1;
  const small = await sharp(img, { raw: { width: w, height: h, channels: 4 } }).flatten({ background: "#fff" }).resize(a, b, { fit: "fill" }).raw().toBuffer(), x = new Float32Array(3 * S * S);
  for (let y = 0; y < b; y++) for (let i = 0; i < a; i++) for (let c = 0; c < 3; c++) x[c * S * S + (y + y0) * S + i + x0] = small[(y * a + i) * 3 + c] / 255;
  const { mask } = await session.run.run({ img: new session.ort.Tensor("float32", x, [1, 3, S, S]) }), m = mask.data, out = Buffer.alloc(a * b);
  for (let y = 0; y < b; y++) for (let i = 0; i < a; i++) out[y * a + i] = Math.max(0, Math.min(255, m[(y + y0) * S + i + x0] * 255));
  return sharp(out, { raw: { width: a, height: b, channels: 1 } }).resize(w, h, { fit: "fill" }).extractChannel(0).raw().toBuffer();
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
 * 返回 { cut, white, sure }：cut 是抠好的 WebP（透明底），不是白底图、或者抠了反而不好看时是 null；
 * white 表示上沿有一片白，算是白底图；sure 表示有模型帮着判断过。
 */
export async function cutout(buf) {
  const { data, info } = await sharp(buf).rotate().resize({ width: MAX, height: MAX, fit: "inside", withoutEnlargement: true }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, n = w * h, unit = Math.max(w, h) / 1000; // 各种宽度按长边一千像素算
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 250) return { cut: null, sure: true }; // 本来就有透明的地方，不用抠

  const white = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const lo = Math.min(data[p], data[p + 1], data[p + 2]), hi = Math.max(data[p], data[p + 1], data[p + 2]);
    white[i] = lo >= 236 && hi - lo < 14 ? 1 : 0;
  }
  const { lab, list } = pieces(white, w, h), deep = depth(white, w, h);

  // 每块只看内部的颜色，避开描边和压缩噪点
  for (const p of list) if (p) Object.assign(p, { m: 0, r: 0, g: 0, b: 0, who: 0, open: 0 });
  const mask = list.some(p => p && p.top > w * .12) ? await person(data, w, h) : null;
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    const p = list[lab[i]];
    if (!p) continue;
    if (mask) p.who += mask[i] / 255;
    if (deep[i] > 40 * unit) p.open++;
    if (deep[i] > 4) { p.m++; p.r += data[k]; p.g += data[k + 1]; p.b += data[k + 2]; }
  }
  const tops = list.filter(p => p && p.top && p.m > n * .002), main = tops.sort((a, b) => b.n - a.n)[0];
  if (!main) return { cut: null, sure: true };
  const no = { cut: null, white: true, sure: !!mask };
  const tone = [main.r / main.m, main.g / main.m, main.b / main.m], same = (p, t) => p.m > 0 && Math.abs(p.r / p.m - tone[0]) < t && Math.abs(p.g / p.m - tone[1]) < t && Math.abs(p.b / p.m - tone[2]) < t;
  const back = list.map(p => {
    if (!p) return false;
    const edge = p.top || p.left || p.right;
    if (mask) return p === main || (p.who / p.n < .5 && (edge || p.bottom || p.m === 0 || same(p, 2.2)));
    return p === main || (p.top && same(p, 1.5)) || ((p.left || p.right) && same(p, .7));
  });

  const bg = new Uint8Array(n);
  let area = 0, open = 0;
  for (let i = 0; i < n; i++) if (back[lab[i]]) { bg[i] = 1; area++; }
  for (const p of list) if (p && back[p.id]) open += p.open;
  if (area < n * .06 || area > n * .92 || open < area * .05) return no; // 只有一圈白框、几条白线的不是白底图

  // 离开人物单独待着的黑字：衬着暗处就看不见了，这种图保持原样
  const fg = bg.map(v => 1 - v), loose = pieces(fg, w, h);
  for (const p of loose.list) if (p) Object.assign(p, { who: 0, dark: 0 });
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    const p = loose.list[loose.lab[i]];
    if (!p) continue;
    if (mask) p.who += mask[i] / 255;
    if (Math.max(data[k], data[k + 1], data[k + 2]) < 90) p.dark++;
  }
  const ink = loose.list.reduce((s, p) => s + (p && p.n < n * .02 && p.dark > p.n * .45 && (!mask || p.who < p.n * .5) ? p.n : 0), 0);
  if (ink > n * .006) return no;

  // 压缩留下的零星浅点不要
  const dust = 45 * unit * unit;
  for (const p of loose.list) if (p) p.light = 0;
  for (let i = 0; i < n; i++) if (fg[i] && Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) > 150) loose.list[loose.lab[i]].light++;
  for (let i = 0; i < n; i++) { const p = loose.list[loose.lab[i]]; if (p && p.n < dust && p.light > p.n * .5) { fg[i] = 0; bg[i] = 1; } }

  // 边上那一两个像素是描边和白底混出来的：从附近最深的颜色反推它有多透明，换回描边本来的颜色，不留白边
  const near = depth(fg, w, h), out = Buffer.from(data), R = Math.max(3, Math.round(3 * unit));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = i * 4;
    if (bg[i]) { out[p] = out[p + 1] = out[p + 2] = out[p + 3] = 0; continue; }
    if (near[i] > R) continue;
    let best = -1, far = 0;
    for (let v = Math.max(0, y - R); v <= Math.min(h - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(w - 1, x + R); u++) {
      const j = v * w + u, q = j * 4;
      if (bg[j]) continue;
      const s = (255 - data[q]) ** 2 + (255 - data[q + 1]) ** 2 + (255 - data[q + 2]) ** 2;
      if (s > far) { far = s; best = q; }
    }
    if (best < 0 || far < 900) continue;
    const a = ((255 - data[p]) * (255 - data[best]) + (255 - data[p + 1]) * (255 - data[best + 1]) + (255 - data[p + 2]) * (255 - data[best + 2])) / far;
    if (a >= .97 || near[i] > Math.max(2, 2 * unit)) continue;
    out[p] = data[best]; out[p + 1] = data[best + 1]; out[p + 2] = data[best + 2];
    out[p + 3] = Math.round(255 * Math.max(0, Math.min(1, a)));
  }
  return { cut: await sharp(out, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 88, alphaQuality: 92, effort: 5 }).toBuffer(), white: true, sure: !!mask };
}

async function install() {
  fs.mkdirSync(HOME, { recursive: true });
  if (!fs.existsSync(path.join(HOME, "package.json"))) fs.writeFileSync(path.join(HOME, "package.json"), '{ "private": true }\n');
  if (!fs.existsSync(path.join(HOME, "node_modules/onnxruntime-node"))) spawnSync("npm", ["i", "onnxruntime-node", "--no-audit", "--no-fund"], { cwd: HOME, stdio: "inherit", shell: true });
  const ok = () => fs.existsSync(MODEL) && crypto.createHash("sha256").update(fs.readFileSync(MODEL)).digest("hex") === SUM;
  if (ok()) { console.log("模型已经装好。"); return; }
  let proxy = "";
  try { proxy = execFileSync("git", ["config", "--get", "http.proxy"], { encoding: "utf8" }).trim(); } catch { /* 没设代理 */ }
  spawnSync("curl", ["-L", "-C", "-", "--retry", "8", ...(proxy ? ["-x", proxy] : []), "-o", MODEL, SOURCE], { stdio: "inherit" });
  if (!ok()) { console.log("没下完整，再运行一次会接着下。"); process.exit(1); }
  console.log("装好了。");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), o = args.indexOf("--out"), dir = o >= 0 ? args[o + 1] : ".";
  if (args.includes("--install")) await install();
  else for (const f of args.filter((a, i) => o < 0 || (i !== o && i !== o + 1))) {
    const t = Date.now(), r = await cutout(fs.readFileSync(f)), to = path.join(dir, path.parse(f).name + ".webp");
    if (r.cut) fs.writeFileSync(to, r.cut);
    console.log(`${path.basename(f)}: ${r.cut ? `${(r.cut.length / 1024).toFixed(0)} KB` : "保持原样"}${r.sure ? "" : "（没用模型）"} ${Date.now() - t}ms`);
  }
}

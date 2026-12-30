// 给“敲键盘”排谱面：听一遍歌，算出节拍和重音，写成和歌同名的 .json，和歌一起放进仓库。网页只读，不现场分析。
// 用法: node tools/chart.mjs sakura-tears       名字就是 public/music 里的文件名，不带后缀。要用到 ffmpeg
//       node tools/chart.mjs sakura-tears --click /tmp/a.wav    再合一份带“嗒”的歌，用耳朵核对落点准不准
// 只会排节奏从头稳到尾的歌；中途忽快忽慢的对不上格子，会停下来说明，不写文件。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 22050, HOP = 128, N = 1024, WIDE = 4096, DIR = fileURLToPath(new URL("../public/music/", import.meta.url));
/** 各档怎么留：rate 平均每秒几下，gap 两下至少隔几拍，pairs 每多少下里有一次两个键一起 */
const LEVELS = { easy: { rate: 1.35, gap: 1, pairs: 18 } };
const LEAD = 2.4, TAIL = 1.2;                    // 开头这么多秒先不落，让人看清音符从哪儿来；结尾留一点

const [id, flag, out] = process.argv.slice(2);
const stop = why => { console.error(why); process.exit(1); };
const file = fs.readdirSync(DIR).find(f => /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i.test(f) && f.replace(/\.\w+$/, "") === id) ?? stop(`public/music 里没有“${id ?? ""}”。`);
const raw = execFileSync("ffmpeg", ["-v", "error", "-i", path.join(DIR, file), "-ac", "1", "-ar", RATE, "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
const wave = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), long = wave.length / RATE;

/** 一段声音里每个频率有多响。at 是正中间的第几个采样 */
function spectrum(at, n) {
  const re = new Float64Array(n), im = new Float64Array(n), bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); re[r] = (wave[at - n / 2 + i] ?? 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / n)); }
  for (let s = 2; s <= n; s *= 2) for (let k = 0; k < s / 2; k++) {
    const c = Math.cos(-2 * Math.PI * k / s), d = Math.sin(-2 * Math.PI * k / s);
    for (let i = k; i < n; i += s) { const j = i + s / 2, x = re[j] * c - im[j] * d, y = re[j] * d + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
  }
  return Float64Array.from({ length: n / 2 }, (_, i) => Math.hypot(re[i], im[i]));
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };

// ---- 每一刻冒出来多少新声音：分成 40 段频率，各自比一小会儿之前响了多少
const BANDS = Array.from({ length: 41 }, (_, i) => Math.max(1, Math.round(40 * 200 ** (i / 40) / (RATE / N)) + (i < 12 ? i >> 1 : 6))), frames = Math.floor(wave.length / HOP), BACK = 3;
const loud = Array.from({ length: frames }, (_, f) => { const s = spectrum(f * HOP, N); return BANDS.slice(1).map((b, i) => { let m = 0; for (let k = BANDS[i]; k < Math.max(b, BANDS[i] + 1); k++) m = Math.max(m, s[k] ?? 0); return Math.log1p(m * 2); }); });
const rise = loud.map((v, f) => (f < BACK ? 0 : v.reduce((n, x, i) => n + Math.max(0, x - loud[f - BACK][i]), 0)));
const second = f => (f * HOP - BACK * HOP / 2) / RATE;

// ---- 一拍多长、第一拍在哪儿：看新声音按哪个频率一下一下地来
const pulse = hz => { let a = 0, b = 0, sum = 0; rise.forEach((v, f) => { const q = 2 * Math.PI * hz * second(f); a += v * Math.cos(q); b += v * Math.sin(q); sum += v; }); return { hz, k: Math.hypot(a, b) / sum, at: Math.atan2(b, a) / (2 * Math.PI * hz) }; };
const sweep = (from, to, step) => { let best = { k: 0 }; for (let hz = from; hz <= to; hz += step) { const p = pulse(hz); if (p.k > best.k) best = p; } return best; };
const rough = sweep(2.2, 5.4, .5 / long), fine = sweep(rough.hz - 1 / long, rough.hz + 1 / long, .02 / long), cell = 1 / fine.hz; // cell：一格，半拍
const cells = Math.floor((long - fine.at) / cell);
/** 第 n 格附近最响的那一下：多响，离格子差多少秒 */
const near = n => { const t = fine.at + n * cell, a = Math.max(0, Math.round((t - .045) * RATE / HOP + BACK / 2)), b = Math.min(frames - 1, Math.round((t + .045) * RATE / HOP + BACK / 2)); let v = 0, at = t; for (let f = a; f <= b; f++) if (rise[f] > v) { v = rise[f]; at = second(f); } return { n, t, v, off: at - t }; };
const grid = Array.from({ length: cells + 1 }, (_, n) => near(n));
for (const g of grid) g.k = g.v / (median(grid.slice(Math.max(0, g.n - 16), g.n + 17).map(x => x.v)) + 1e-6);    // 和前后几秒比，算不算重音
const hits = grid.filter(g => g.k > .8), drift = [0, 1, 2, 3, 4, 5].map(i => median(hits.slice(Math.floor(i * hits.length / 6), Math.floor((i + 1) * hits.length / 6)).map(g => g.off)));
const parts = Array.from({ length: 8 }, (_, i) => { const all = grid.filter(g => g.n % 8 === i); return all.reduce((n, g) => n + g.k, 0) / all.length; });   // 八格一小节，每个位置平均多重
console.log(`${file}：一格 ${(cell * 1000).toFixed(2)} 毫秒（每分钟 ${(30 / cell).toFixed(2)} 拍），第一格 ${(fine.at * 1000).toFixed(0)} 毫秒，齐不齐 ${fine.k.toFixed(3)}`);
console.log("各段离格子（毫秒）", drift.map(v => Math.round(v * 1000)).join(" "), "  小节里八个位置的轻重", parts.map(v => v.toFixed(2)).join(" "));
if (Math.max(...drift.map(Math.abs)) > .03) stop("这首歌的节奏不是从头稳到尾，格子对不上，没有写谱面。");
const at = fine.at + median(drift), when = n => at + n * cell;

// ---- 挑哪几下：每两小节一段，照重音从大到小挑，拍子上的优先；再按旋律的高低排到四个键上，往上走就往右
const WEIGHT = [1.25, .55, 1.05, .55, 1.2, .55, 1.05, .55], NOTE = Array.from({ length: 37 }, (_, i) => 440 * 2 ** ((i + 52 - 69) / 12));
const energy = grid.map(g => g.v), usual = median(energy);
/** 这一下的旋律是哪个音：基音加三个泛音最响的那个 */
const pitch = t => { const s = spectrum(Math.round((t + .07) * RATE), WIDE), v = NOTE.map(hz => [1, .6, .4, .25].reduce((n, w, h) => { const k = hz * (h + 1) * WIDE / RATE; return n + w * Math.max(s[Math.floor(k)] ?? 0, s[Math.ceil(k)] ?? 0); }, 0)); return v.indexOf(Math.max(...v)); };

function pick({ rate, gap, pairs }) {
  const got = [];
  for (let a = 0; a < grid.length; a += 16) {
    const part = grid.slice(a, a + 16).filter(g => when(g.n) > LEAD && when(g.n) < long - TAIL && g.v > usual * .35), full = Math.min(1.25, Math.max(.6, part.reduce((n, g) => n + g.v, 0) / 16 / usual)), most = Math.round(rate * 16 * cell * full);
    let n = 0;
    for (const g of part.map(g => ({ ...g, s: g.k * WEIGHT[g.n % 8] })).sort((x, y) => y.s - x.s)) if (n < most && got.every(o => Math.abs(o.n - g.n) >= gap * 2)) { got.push(g); n++; }
  }
  got.sort((a, b) => a.n - b.n);
  const tone = got.map(g => pitch(when(g.n)));
  let last = -1, run = 0;
  const keys = tone.map((p, i) => {
    const near = tone.slice(Math.max(0, i - 6), i + 7), rank = near.reduce((n, q) => n + (q < p ? 1 : q === p ? .5 : 0), 0) / near.length, way = Math.sign(p - (tone[i - 1] ?? p));
    let k = Math.min(3, Math.floor(rank * 4));
    if (k === last && (way || run > 0)) { k = last + (way || (rank < .5 ? 1 : -1)); if (k < 0 || k > 3) k = last === 0 ? 1 : 2; }   // 音变了就换一个键；同一个键最多连着两下
    run = k === last ? run + 1 : 0;
    return (last = k);
  });
  const two = new Set();
  for (const i of got.map((_, i) => i).filter(i => got[i].n % 8 === 0).sort((a, b) => got[b].s - got[a].s)) if (two.size < got.length / pairs && [...two].every(o => Math.abs(o - i) > pairs / 2)) two.add(i);
  return got.map((g, i) => [Math.round(when(g.n) * 1000), ...(two.has(i) ? [keys[i], 3 - keys[i]].sort() : [keys[i]])]);
}
const chart = { beat: +(cell * 2000).toFixed(3), ...Object.fromEntries(Object.entries(LEVELS).map(([k, v]) => [k, pick(v)])) };
for (const k of Object.keys(LEVELS)) { const all = chart[k], count = [0, 0, 0, 0]; for (const [, ...ks] of all) for (const x of ks) count[x]++; console.log(`${k}：${all.length} 下，每秒 ${(all.length / long).toFixed(2)}，两个一起 ${all.filter(n => n.length > 2).length}，四个键各 ${count.join(" ")}`); }
fs.writeFileSync(path.join(DIR, id + ".json"), JSON.stringify(chart) + "\n");

if (flag === "--click") {                        // 每个落点叠一声“嗒”
  for (const [ms] of chart.easy) for (let i = 0; i < RATE * .03; i++) { const p = Math.round(ms / 1000 * RATE) + i; if (p < wave.length) wave[p] = wave[p] * .8 + .5 * Math.sin(i * 2 * Math.PI * 1800 / RATE) * Math.exp(-i / 90); }
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ar", RATE, "-ac", "1", "-i", "-", out], { input: Buffer.from(wave.buffer) });
}

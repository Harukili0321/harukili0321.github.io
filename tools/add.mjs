// 把图片、歌、网页放上网站：清掉隐私信息、起名、找封面、录预告、提交、推送，直链放进剪贴板。
//
//   node tools/add.mjs 文件...      弹出一个小页面，看着缩略图起名字，点发布。传完页面自己关掉，网站更新好了弹一条系统通知
//   --yes      不弹页面，直接发布    --names "名字1|名字2"  按顺序起名，歌写成“歌名/歌手”，空着就用默认的
//   --no-push  只放进仓库，不提交也不发布
//   --menu on  在资源管理器右键“发送到”里加一项（--menu off 去掉）
import { execFile, execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { find } from "./covers.js";
import { helper } from "./cutout.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SITE = "https://harukili0321.github.io";
const args = process.argv.slice(2), flag = n => args.includes(n), windows = process.platform === "win32", quiet = flag("--yes") || flag("--no-push");
const IMAGE = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]), AUDIO = new Set([".mp3", ".m4a", ".aac", ".flac", ".wav", ".ogg", ".opus", ".wma", ".aif", ".aiff"]);
class Stop extends Error {}
const stop = m => { throw new Stop(m); }, rest = ms => new Promise(r => setTimeout(r, ms));
const run = (cmd, a, opt = {}) => new Promise((ok, no) => execFile(cmd, a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26, windowsHide: true, ...opt }, (e, out, err) => (e ? no(Object.assign(e, { out: String(err || out) })) : ok(out))));
const git = (...a) => run("git", [...(windows ? ["-c", "http.sslBackend=openssl"] : []), ...a]);
const at = (...p) => path.join(ROOT, ...p), json = (f, d) => { try { return JSON.parse(fs.readFileSync(at(f), "utf8")); } catch { return d; } };
const save = (f, v) => fs.writeFileSync(at(f), JSON.stringify(v, null, 2) + "\n");
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const taken = new Set();

/** 链接里用英文和数字；中文名留作标题 */
function naming(base, prefix) {
  const slug = base.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60), cjk = /[\u3400-\u9fff\u3040-\u30ff]/.test(base);
  const auto = /^(微信图片|微信截图|屏幕截图|截图|截屏|QQ图片|QQ截图|图片|新建)/.test(base);
  return { slug: cjk || slug.length < 2 ? `${prefix}-${stamp()}` : slug, title: cjk && !auto ? base.replace(/[_\s]+/g, " ").trim().slice(0, 40) : "" };
}
/** 找一个没人用的名字。不同后缀也算重名，因为封面、预告都跟着主名走 */
function vacant(dir, slug, ext) {
  const names = d => (fs.existsSync(at(d)) ? fs.readdirSync(at(d)) : []).map(f => (ext ? path.parse(f).name : f)), used = new Set([...names(dir), ...(dir === "public/img" ? names("public/holo") : [])]); // 图片和抠好的图同名
  let base = slug;
  for (let n = 2; taken.has(dir + base) || used.has(base); n++) base = `${slug}-${n}`;
  taken.add(dir + base);
  return base + ext;
}

// ---- 图片：去掉拍摄地点、设备、修图软件之类的附加信息，像素原样不动
async function clean(buf, ext) {
  const { default: sharp } = await import("sharp");
  if (ext === ".jpg") {
    const m = await sharp(buf).metadata();
    if ((m.orientation || 1) > 1) return sharp(buf).rotate().keepIccProfile().jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer(); // 方向记在附加信息里，先转正
    const out = [buf.subarray(0, 2)];
    let i = 2;
    for (;;) {
      if (buf[i] !== 0xff) throw new Error("文件好像坏了");
      while (buf[i + 1] === 0xff) i++;
      const k = buf[i + 1];
      if (k === 0xd9) { out.push(buf.subarray(i, i + 2)); break; }
      const n = buf.readUInt16BE(i + 2), seg = buf.subarray(i, i + 2 + n);
      const drop = k === 0xe1 || k === 0xed || k === 0xfe || (k === 0xe2 && seg.toString("latin1", 4, 8) === "MPF\0");
      if (!drop) out.push(seg);
      i += 2 + n;
      if (k === 0xda) { // 图像数据，一直到下一个标记
        const from = i;
        while (!(buf[i] === 0xff && buf[i + 1] !== 0 && !(buf[i + 1] >= 0xd0 && buf[i + 1] <= 0xd7) && buf[i + 1] !== 0xff)) { if (++i >= buf.length - 1) { out.push(buf.subarray(from), Buffer.from([0xff, 0xd9])); return Buffer.concat(out); } }
        out.push(buf.subarray(from, i));
      }
    }
    return Buffer.concat(out);
  }
  if (ext === ".png") {
    const out = [buf.subarray(0, 8)];
    for (let i = 8; i < buf.length;) {
      const n = buf.readUInt32BE(i) + 12, type = buf.toString("latin1", i + 4, i + 8);
      if (!["eXIf", "tEXt", "zTXt", "iTXt", "tIME"].includes(type)) out.push(buf.subarray(i, i + n));
      i += n;
      if (type === "IEND") break;
    }
    return Buffer.concat(out);
  }
  if (ext === ".webp") {
    const out = [];
    for (let i = 12; i + 8 <= buf.length;) {
      const n = buf.readUInt32LE(i + 4), len = 8 + n + (n & 1), type = buf.toString("latin1", i, i + 4), seg = Buffer.from(buf.subarray(i, i + len));
      if (type === "VP8X") seg[8] &= ~0x0c;
      if (type !== "EXIF" && type !== "XMP ") out.push(seg);
      i += len;
    }
    const body = Buffer.concat(out), head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
    head.writeUInt32LE(body.length + 4, 4);
    return Buffer.concat([head, body]);
  }
  return buf;
}

// ---- 缩略图和封面：每张一个代号，小页面按代号来取
const art = new Map();
async function keep(buf, full = async () => buf) {
  const { default: sharp } = await import("sharp"), small = await sharp(buf).rotate().resize(520, 520, { fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(); // 打得开才算数
  const key = crypto.createHash("sha1").update(small).digest("hex").slice(0, 12);
  if (!art.has(key)) art.set(key, { small, full });
  return key;
}

async function planImage(file) {
  const raw = path.extname(file).toLowerCase(), ext = raw === ".jpeg" ? ".jpg" : raw, buf = await clean(fs.readFileSync(file), ext), dir = at("public/img"), cover = await keep(buf);
  if (buf.length > 90e6) stop(`${path.basename(file)} 太大了（${(buf.length / 1e6).toFixed(0)} MB），GitHub 单个文件最多 100 MB。`);
  const twin = fs.existsSync(dir) && fs.readdirSync(dir).find(f => { const s = fs.statSync(path.join(dir, f)); return s.isFile() && s.size === buf.length && fs.readFileSync(path.join(dir, f)).equals(buf); });
  if (twin) return { kind: "image", same: true, name: twin, title: json("src/captions.json", {})[twin] ?? "", buf, whole: cover, cover, url: `${SITE}/img/${encodeURIComponent(twin)}` }; // 传过的图不重复传，但可以改名、重新选要不要抠
  const { slug, title } = naming(path.basename(file, path.extname(file)), "pic"), name = vacant("public/img", slug, ext);
  return { kind: "image", name, title, buf, whole: cover, cover, url: `${SITE}/img/${name}` };
}

// ---- 白底图抠成透明底，投影时人物直接浮在空中。抠好的存进 public/holo；选了用原图的记在 src/plain.json
const holo = p => `public/holo/${path.parse(p.name).name}.webp`;
let line = Promise.resolve(), cutter;
/** 一张张来，算过的不重算。返回几种选择，第一种是推荐的 */
function trim(p) {
  if (p.trimmed) return p.trimmed;
  p.trimmed = line.then(async () => {
    const r = await (cutter ??= helper())(p.buf).catch(() => ({ cut: null })), whole = { key: p.whole, label: "用原图" }, list = [], old = p.same && fs.existsSync(at(holo(p))) ? fs.readFileSync(at(holo(p))) : null;
    p.white = r.white || !!old;
    if (old) try { list.push({ key: await keep(old), label: "现在用的" }); } catch { /* 那张坏了 */ }
    if (r.cut && !old?.equals(r.cut)) list.push({ key: await keep(r.cut), label: "抠掉白底" });
    return list.length ? (p.same && json("src/plain.json", []).includes(p.name) ? [whole, ...list] : [...list, whole]) : [whole];
  }).catch(() => [{ key: p.whole, label: "用原图" }]);
  return line = p.trimmed;
}

// ---- 歌：清掉附加信息，过大的或浏览器放不了的转成 AAC，封面单独存
async function planSong(file) {
  const from = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 12);
  let info;
  try { info = JSON.parse(await run("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", file])); } catch (e) { stop(e.code === "ENOENT" ? "加歌要用到 ffmpeg，先装上：winget install Gyan.FFmpeg" : `${path.basename(file)} 打不开，可能不是音频，或者是加密过的格式。`); }
  const a = info.streams.find(s => s.codec_type === "audio"), tag = Object.fromEntries(Object.entries({ ...a?.tags, ...info.format.tags }).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  if (!a) stop(`${path.basename(file)} 里没有声音。`);
  const base = path.basename(file, path.extname(file)), [, by, name] = base.match(/^(.+?)\s+-\s+(.+)$/) ?? [, "", base], mid = base.match(/^[A-Z][A-Z\d]{3}(\w{14})$/)?.[1]; // QQ 音乐的文件名是歌的编号
  const code = mid || (/^\S+$/.test(base) && !/[\u3040-\u9fff]/.test(base) && base.replace(/\D/g, "").length > 5); // 一串乱码不当歌名
  const p = { kind: "song", file, from, mid, seconds: +(a.duration || info.format.duration), album: tag.album ?? "", title: (tag.title || (code ? "" : name.trim())).slice(0, 60), artist: (tag.artist || (code ? "" : by.trim())).slice(0, 60) };
  const old = json("src/songs.json", []).find(s => s.from === from);
  if (old && fs.existsSync(at("public/music", old.file))) { // 传过的歌不重复传，但可以改名、换封面
    const id = path.parse(old.file).name, pic = at("public/music", id + ".webp"), had = fs.existsSync(pic) ? await keep(fs.readFileSync(pic)) : "";
    return { ...p, same: true, id, name: old.file, title: old.title, artist: old.artist, cover: had || await ownCover(file, info), had, url: `${SITE}/#music/${id}` };
  }
  const rate = +(a.bit_rate || info.format.bit_rate || 0), copy = a.codec_name === "mp3" ? rate <= 262000 : a.codec_name === "aac" && rate <= 262000;
  return { ...p, copy, ext: a.codec_name === "mp3" && copy ? ".mp3" : ".m4a", cover: await ownCover(file, info), had: "" };
}

/** 歌自己带的封面：先看文件里面，再看旁边有没有同名的图或 cover.jpg */
async function ownCover(file, info) {
  const pics = info.streams.filter(s => s.codec_type === "video"), pic = pics.find(s => /front/i.test(s.tags?.comment ?? "")) ?? pics[0];
  if (pic) try { return await keep(await run("ffmpeg", ["-v", "error", "-i", file, "-map", `0:${pic.index}`, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], { encoding: "buffer" })); } catch { /* 封面是坏的 */ }
  const dir = path.dirname(file), title = path.parse(file).name.toLowerCase(), near = fs.readdirSync(dir).filter(f => IMAGE.has(path.extname(f).toLowerCase())).map(f => [path.parse(f).name.toLowerCase(), f]);
  const f = (near.find(([n]) => n === title) ?? near.find(([n]) => /^(cover|folder|front|albumart)$/.test(n)))?.[1];
  try { return f ? await keep(fs.readFileSync(path.join(dir, f))) : ""; } catch { return ""; }
}

/** 去公开曲库里找封面 */
async function lookup(p, title, artist) {
  const r = await find({ title, artist, album: p.album, seconds: p.seconds, mid: p.mid }), list = [];
  for (const c of r.list) list.push({ key: await keep(c.small, c.full), artist: c.artist, label: [c.album, c.artist].filter(Boolean).join("，"), sure: c.sure });
  return { title: r.title, artist: r.artist, down: r.down, list };
}

/** 存成网站用的封面：正方形，最大 1000 像素 */
async function sleeve(key) {
  const { default: sharp } = await import("sharp"), { small, full } = art.get(key), buf = await full().catch(() => small), { width, height } = await sharp(buf).metadata(), n = Math.min(1000, width, height);
  return sharp(buf).rotate().resize(n, n, { fit: "cover" }).webp({ quality: 86 }).toBuffer();
}

async function addSong(p) {
  const songs = json("src/songs.json", []), paths = [];
  fs.mkdirSync(at("public/music"), { recursive: true });
  if (!p.same) {
    p.id = path.parse(vacant("public/music", naming(p.title, "song").slug, p.ext)).name;
    Object.assign(p, { name: p.id + p.ext, url: `${SITE}/#music/${p.id}` });
    const out = at("public/music", p.name), mp3 = p.ext === ".mp3";
    await run("ffmpeg", ["-y", "-v", "error", "-i", p.file, "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1", ...(p.copy ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"]), ...(mp3 ? ["-id3v2_version", "3"] : ["-movflags", "+faststart"]), "-metadata", `title=${p.title}`, "-metadata", `artist=${p.artist}`, out]);
    if (fs.statSync(out).size > 95e6) { fs.rmSync(out); stop(`${p.title} 转完还是超过 95 MB，太长了，得先剪短。`); }
    paths.push(`public/music/${p.name}`);
  }
  if (p.cover !== p.had) { // 选了新封面，或者不要原来的了
    const pic = at("public/music", p.id + ".webp");
    if (p.cover) fs.writeFileSync(pic, await sleeve(p.cover)); else fs.rmSync(pic, { force: true });
    paths.push(`public/music/${p.id}.webp`);
  }
  const old = songs.find(s => s.file === p.name);
  p.renamed = p.same && (old.title !== p.title || old.artist !== p.artist);
  if (p.renamed) Object.assign(old, { title: p.title, artist: p.artist });
  if (!p.same) songs.push({ file: p.name, title: p.title, artist: p.artist, from: p.from });
  if (p.renamed || !p.same) save("src/songs.json", songs);
  return [...new Set([...paths, "src/songs.json", ...[p.name, p.id + ".webp"].map(f => `public/music/${f}`).filter(f => fs.existsSync(at(f)))])]; // 上次没传成功的也带上，没改动的 git 自己会略过
}

// ---- 网页：整个放进 works，录一段预告，加一个频道
const SECRET = /\b(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AIza[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16}|xox[abp]-[A-Za-z0-9-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", ".DS_Store", "Thumbs.db"].includes(e.name) || e.name.startsWith(".env")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out); else if (e.isFile()) out.push(path.relative(base, p));
  }
  return out;
}

async function planPage(input) {
  const dir = fs.statSync(input).isDirectory(), from = dir ? input : path.dirname(input), files = dir ? walk(input) : [path.basename(input)];
  const index = dir ? "index.html" : path.basename(input), html = fs.readFileSync(path.join(from, index), "utf8");
  for (const f of files) {
    const size = fs.statSync(path.join(from, f)).size;
    if (size > 95e6) stop(`${f} 有 ${(size / 1e6).toFixed(0)} MB，GitHub 单个文件最多 100 MB，得先拆小。`);
    if (/\.(html?|m?js|css|json|txt|md|ya?ml|toml)$/i.test(f) && SECRET.test(fs.readFileSync(path.join(from, f), "utf8"))) stop(`${f} 里像是写着密钥或私钥。网站是公开的，先把它拿掉再发。`);
  }
  const warn = !dir && /(?:src|href)\s*=\s*["'](?!https?:|data:|#|\/\/|mailto:|javascript:|blob:)[^"']+\.(?:js|css|png|jpe?g|webp|mp4|json)/i.test(html) ? "这个网页还引用了旁边的文件，只发它一个可能打不开，最好发整个文件夹。" : "";
  const full = (html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim() || path.basename(input, dir ? "" : path.extname(input));
  const { slug } = naming(path.basename(input, dir ? "" : path.extname(input)), "page"), left = at("public/works", slug, "index.html"); // 上次放进来却没提交的同一个网页，接着用那个名字
  const id = fs.existsSync(left) && fs.readFileSync(left, "utf8") === html && !(await git("ls-files", "--", `public/works/${slug}`)).trim() ? slug : vacant("public/works", slug, "");
  return { kind: "page", from, files, index, id, warn, title: full.split(/\s*[|｜·–—:：_]\s*|\s+-\s+/)[0].slice(0, 16), url: `${SITE}/works/${id}/` };
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".wasm": "application/wasm" };

/** 打开网页，慢慢滚到下面再回来，录成 21:9 的预告；没有 Chrome 时返回 false，没有 ffmpeg 就只有封面 */
async function record(id) {
  const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find(f => fs.existsSync(f));
  if (!chrome) return false;
  const pub = at("public"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clip-"));
  const server = http.createServer((q, s) => {
    let f = path.join(pub, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(pub)) { s.writeHead(403).end(); return; }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) { s.writeHead(404).end(); return; }
    s.writeHead(200, { "content-type": TYPES[path.extname(f).toLowerCase()] ?? "application/octet-stream" });
    fs.createReadStream(f).pipe(s);
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const child = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", "--ignore-gpu-blocklist", ...(windows ? ["--use-angle=d3d11"] : []), "--window-size=1280,540", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  let ws;
  try {
    const port = await new Promise((ok, no) => { let s = ""; child.stderr.on("data", d => { s += d; const m = s.match(/127\.0\.0\.1:(\d+)\//); if (m) ok(m[1]); }); setTimeout(() => no(new Error("浏览器没有启动")), 15000); });
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page");
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(r => { ws.onopen = r; });
    let n = 0;
    const pending = new Map(), frames = [];
    const send = (method, params = {}) => new Promise(r => { pending.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id) { pending.get(m.id)?.(m.result); pending.delete(m.id); return; }
      if (m.method !== "Page.screencastFrame") return;
      const f = path.join(tmp, `${frames.length}.jpg`);
      fs.writeFileSync(f, Buffer.from(m.params.data, "base64"));
      frames.push([f, m.params.metadata.timestamp]);
      send("Page.screencastFrameAck", { sessionId: m.params.sessionId });
    };
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 540, deviceScaleFactor: 1.5, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/works/${id}/` });
    await rest(3500);
    await send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 810 });
    await send("Runtime.evaluate", { awaitPromise: true, expression: `new Promise(done => {
      const el = document.scrollingElement, far = Math.min(1500, el.scrollHeight - innerHeight), T = 9000, t0 = performance.now();
      const step = () => { const k = Math.min(1, (performance.now() - t0) / T), s = (1 - Math.cos(k * 2 * Math.PI)) / 2; if (far > 40) el.scrollTo(0, far * s); k < 1 ? requestAnimationFrame(step) : done(); };
      step(); })` });
    await send("Page.stopScreencast");
    if (!frames.length) return false;
    const { default: sharp } = await import("sharp"), out = at("public/clips", id);
    await sharp(frames[Math.floor(frames.length * .3)][0]).resize(1280, 540, { fit: "cover" }).webp({ quality: 80 }).toFile(out + ".webp");
    const end = frames[0][1] + 9, name = f => `file '${f.replace(/\\/g, "/")}'\n`;
    fs.writeFileSync(path.join(tmp, "list.txt"), frames.map(([f, t], i) => `${name(f)}duration ${Math.max(.001, (frames[i + 1]?.[1] ?? Math.max(end, t + .04)) - t).toFixed(4)}\n`).join("") + name(frames.at(-1)[0]));
    for (const crf of [24, 29, 34]) {
      try { await run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"), "-vf", "fps=30,scale=1280:540:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", String(crf), "-movflags", "+faststart", "-an", out + ".mp4"]); } catch { return true; }
      if (fs.statSync(out + ".mp4").size < 1.8e6) break;
    }
    return true;
  } catch (e) { console.log("预告没录成：" + e.message); return false; } finally {
    ws?.close();
    child.kill();
    server.close();
    await rest(400);
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function addPage(p) {
  for (const f of p.files) {
    const t = at("public/works", p.id, f === p.index ? "index.html" : f);
    fs.mkdirSync(path.dirname(t), { recursive: true });
    fs.copyFileSync(path.join(p.from, f), t);
  }
  await record(p.id);
  const channels = json("src/channels.json", []).filter(c => c.id !== p.id), k = channels.findIndex(c => c.screen === "idle");
  channels.splice(k < 0 ? channels.length : k, 0, { id: p.id, title: p.title, href: `works/${p.id}/`, action: `打开${p.title}`, screen: "clip", clip: `clips/${p.id}`, holo: `clips/${p.id}` });
  save("src/channels.json", channels);
  return [`public/works/${p.id}`, "src/channels.json", ...["mp4", "webp"].map(x => `public/clips/${p.id}.${x}`).filter(f => fs.existsSync(at(f)))];
}

// ---- 放进仓库、发布
async function publish(plans, tell) {
  const paths = new Set(), pics = plans.filter(p => p.kind === "image"), fresh = pics.filter(p => !p.same), one = async (p, say, f) => {
    tell(say);
    try { for (const x of await f(p)) paths.add(x); } catch (e) { p.bad = e instanceof Stop ? e.message : (e.out || e.message).trim().split("\n").at(-1); }
  };
  for (const p of plans) if (p.kind === "song") await one(p, `正在处理《${p.title}》`, addSong); else if (p.kind === "page") await one(p, `正在给《${p.title}》录预告`, addPage); // 哪个出错就跳过哪个，不连累别的
  const songs = plans.filter(p => p.kind === "song" && !p.bad), pages = plans.filter(p => p.kind === "page" && !p.bad);
  if (pics.length) {
    tell("正在整理图片");
    fs.mkdirSync(at("public/img"), { recursive: true });
    for (const p of fresh) fs.writeFileSync(at("public/img", p.name), p.buf);
    for (const p of pics) paths.add(`public/img/${p.name}`);
    const old = json("src/captions.json", {}), now = { ...old };
    for (const p of pics) p.renamed = p.same && p.title !== (old[p.name] ?? "");
    for (const p of pics) if (p.title) now[p.name] = p.title; else delete now[p.name];
    if (JSON.stringify(old) !== JSON.stringify(now)) { save("src/captions.json", now); }
    const was = json("src/plain.json", []), plain = new Set(was);
    for (const p of pics) {
      const f = holo(p), cut = p.cover === p.whole ? null : await art.get(p.cover).full();
      if (cut) plain.delete(p.name); else if (p.white) plain.add(p.name);
      if (!cut) continue;
      paths.add(f);
      if (fs.existsSync(at(f)) && fs.readFileSync(at(f)).equals(cut)) continue;
      fs.mkdirSync(at("public/holo"), { recursive: true });
      fs.writeFileSync(at(f), cut);
      p.recut = p.same;
    }
    if (JSON.stringify(was) !== JSON.stringify([...plain])) {
      for (const p of pics) if (p.same && was.includes(p.name) !== plain.has(p.name)) p.recut = true;
      save("src/plain.json", [...plain]);
    }
    for (const f of ["src/captions.json", "src/plain.json"]) if (fs.existsSync(at(f))) paths.add(f); // 没改动的 git 自己会略过；上次放进来却没传成功的，这次一起传
  }
  if (!paths.size) return false;
  if (flag("--no-push")) return true;
  tell("正在上传");
  if (!(await git("status", "--porcelain", "--", ...paths)).trim()) return +await git("rev-list", "--count", "@{u}..HEAD") ? await upload() : false; // 没有新东西；上次提交了没传上去的补传
  await git("add", "--", ...paths);
  const added = songs.filter(p => !p.same), renamed = [...pics, ...songs].filter(p => p.renamed), dressed = songs.filter(p => p.same && p.cover !== p.had), recut = pics.filter(p => p.recut);
  const what = [fresh.length && `图库加 ${fresh.length} 张图`, added.length && `加 ${added.length} 首歌`, renamed.length && `改 ${renamed.length} 个名字`, dressed.length && `换 ${dressed.length} 张封面`, recut.length && `重新抠 ${recut.length} 张图`, ...pages.map(p => `加网页《${p.title}》`)].filter(Boolean).join("，");
  await git("commit", "-m", `feat: ${what || "补传上次没传完的"}`, "--", ...paths);
  return upload();
}
async function upload() {
  for (let i = 0; ; i++) {
    try {
      await git("fetch", "--quiet");
      if (+await git("rev-list", "--count", "HEAD..@{u}")) await git("pull", "--rebase", "--autostash", "--quiet"); // 在别处传过东西才需要合并
      await git("push", "--quiet");
      return true;
    } catch (e) {
      if (i === 2) stop(`没传上去：${(e.out || e.message).trim().split("\n").at(-1)}。东西已经提交在本地，网络好了在 ${ROOT} 里运行 git push 就行。`);
      await rest(2500);
    }
  }
}

// ---- 等网站更新好
const REPO = "Harukili0321/harukili0321.github.io", quickly = { timeout: 20000 };
/** GitHub 这次发布走到哪了；查不到返回空 */
async function deployment(sha, env) {
  const api = `repos/${REPO}/actions/runs?head_sha=${sha}&per_page=1`;
  for (const [cmd, ...a] of [["gh", "api", api], ["curl", "-sf", "-m", "10", ...(env.HTTPS_PROXY ? ["-x", env.HTTPS_PROXY] : []), `https://api.github.com/${api}`]]) try { return JSON.parse(await run(cmd, a, { env, ...quickly })).workflow_runs[0]; } catch { /* 换一种问法 */ }
}
/** 网站上写着自己是哪次提交发布的（build.txt），等到它是这一次或者更新的。GitHub 忙的时候要排几分钟队 */
async function online(sha, tell = () => {}) {
  let proxy = "", said;
  try { proxy = (await git("config", "--get", "http.proxy")).trim(); } catch { /* 没设代理 */ }
  const env = { ...process.env, ...(proxy && { HTTPS_PROXY: proxy }) };
  for (let k = 0, t = Date.now(); Date.now() - t < 2700000; k++, await rest(5000)) {
    try {
      const v = (await run("curl", ["-sf", "-m", "10", ...(proxy ? ["-x", proxy] : []), `${SITE}/build.txt?${Date.now()}`], quickly)).trim();
      if (v === sha || (/^[0-9a-f]{40}$/.test(v) && await git("merge-base", "--is-ancestor", sha, v).then(() => true, () => false))) return "ok";
    } catch { /* 再等等 */ }
    if (k % 6 !== 1) continue;
    const d = await deployment(sha, env), now = d?.status === "completed" ? "" : d?.status === "in_progress" ? "正在更新网站" : d ? "GitHub 在排队" : "";
    if (d?.conclusion === "failure") return "failed";
    if (now && now !== said) tell(said = now);
  }
  return "slow";
}

/** 小页面关掉以后，留一个看不见的进程等网站更新好，弹一条系统通知就退出 */
function watch(sha, what, url) { spawn(process.execPath, [fileURLToPath(import.meta.url), "--watch", sha, what, url], { cwd: ROOT, detached: true, stdio: "ignore", windowsHide: true }).unref(); }
async function notify(sha, what, url) {
  const r = await online(sha), ok = r === "ok", text = ok ? `${what}上线了` : r === "failed" ? `${what}没发布成功，点开看原因` : `${what}还没更新好，GitHub 可能卡住了`, to = ok ? url : `https://github.com/${REPO}/actions`;
  if (!windows) { if (process.platform === "darwin") await run("osascript", ["-e", `display notification ${JSON.stringify(text)} with title "个人网站"`]); return; }
  const x = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), q = s => `'${s.replace(/'/g, "''")}'`, key = "HKCU:\\Software\\Classes\\AppUserModelId\\Harukili.Site";
  const script = `if(!(Test-Path ${q(key)})){[void](New-Item ${q(key)} -Force)};Set-ItemProperty ${q(key)} DisplayName '个人网站';Set-ItemProperty ${q(key)} IconUri ${q(at("public", "favicon.ico"))}
[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime];[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime]
$x=New-Object Windows.Data.Xml.Dom.XmlDocument;$x.LoadXml(${q(`<toast activationType="protocol" launch="${x(to)}"><visual><binding template="ToastGeneric"><text>${x(text)}</text></binding></visual></toast>`)})
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Harukili.Site').Show((New-Object Windows.UI.Notifications.ToastNotification $x))`;
  await run("powershell", ["-NoProfile", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")]);
}

// ---- 右键“发送到”
function menu(on) {
  const link = path.join(process.env.APPDATA, "Microsoft/Windows/SendTo/放到个人网站.lnk"), plain = path.join(os.tmpdir(), "add-to-site.lnk"); // 建快捷方式的接口认不全中文，先用英文名建好再改名
  if (!on) {
    fs.rmSync(link, { force: true });
    try { execFileSync("reg", ["delete", "HKCU\\Software\\Classes\\AppUserModelId\\Harukili.Site", "/f"], { stdio: "ignore", windowsHide: true }); } catch { /* 没登记过通知 */ }
    console.log("已从“发送到”里去掉。");
    return;
  }
  const q = s => `'${s.replace(/'/g, "''")}'`, script = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${q(plain)});$s.TargetPath=${q(path.join(process.env.SystemRoot, "System32", "conhost.exe"))};$s.Arguments=${q(`--headless "${process.execPath}" "${at("tools", "add.mjs")}"`)};$s.WorkingDirectory=${q(ROOT)};$s.IconLocation=${q(at("public", "favicon.ico"))};$s.Save()`; // 用 conhost 垫一层，就不会弹出黑窗口
  execFileSync("powershell", ["-NoProfile", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { stdio: "ignore" });
  fs.copyFileSync(plain, link);
  fs.rmSync(plain, { force: true });
  console.log("好了：选中图片、歌、html 文件或网页文件夹，右键，发送到，放到个人网站。");
}

// ---- 起名的小页面：只在本机打开，地址里带一次性的口令
const PAGE = /* html */ `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>放到个人网站</title><link rel="icon" href="icon"><style>
@font-face { font-family: "HK Display"; src: url("font") format("woff2"); }
* { box-sizing: border-box; margin: 0; }
::selection { background: #ff9fd0; color: #120b2e; }
body { min-height: 100vh; padding: clamp(24px, 5vw, 64px) clamp(18px, 5vw, 72px) 130px; color: #f6f1ff; color-scheme: dark; font: 18px/1.5 "MiSans", "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif;
  background: #0b0717 repeating-linear-gradient(90deg, rgb(185 168 255 / .05) 0 14px, transparent 14px 24px); }
h1, button { font-family: "HK Display", "MiSans", "Microsoft YaHei UI", sans-serif; font-weight: 400; }
h1 { font-size: clamp(40px, 6vw, 72px); line-height: 1.05; margin-bottom: clamp(24px, 4vw, 48px); }
main { display: grid; gap: 34px; max-width: 980px; }
.item { display: grid; grid-template-columns: 220px 1fr 44px; gap: 26px; align-items: center; transition: opacity .2s; }
.art { height: 165px; display: grid; place-items: center start; }
.art img { max-width: 100%; max-height: 165px; display: block; }
.art b { width: 165px; height: 165px; display: grid; place-items: center; background: linear-gradient(135deg, #2a1c5e, #8d6cf0); font: 84px/1 "HK Display", sans-serif; }
.seek > * { animation: seek .8s ease-in-out infinite alternate; }
@keyframes seek { to { opacity: .4; } }
.strip { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 18px; }
.pick { width: 60px; height: 60px; padding: 0; border: 0; display: grid; grid-template: 100% / 100%; place-items: center; background: #221a4a; color: #b9a8ff; cursor: pointer; opacity: .6; transition: opacity .15s; }
.pick img, .pick b { width: 100%; height: 100%; object-fit: cover; display: grid; place-items: center; }
.pick b { background: linear-gradient(135deg, #2a1c5e, #8d6cf0); color: #f6f1ff; font: 32px/1 "HK Display", sans-serif; }
.pick svg { width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: square; }
.pick:hover, .pick:focus-visible { opacity: 1; }
.pick[aria-pressed="true"] { opacity: 1; outline: 3px solid #ff9fd0; outline-offset: 2px; }
.busy .strip, .done .strip { display: none; }
.item input { display: block; width: 100%; padding: 8px 0 9px; border: 0; border-bottom: 2px solid #4b3d8f; border-radius: 0; background: none; color: inherit; font: 26px/1.3 "HK Display", "MiSans", "Microsoft YaHei UI", sans-serif; }
.item input + input { margin-top: 10px; font-size: 21px; }
.item input:focus { outline: 0; border-color: #ff9fd0; }
.item input::placeholder { color: #8f82c4; }
.warn { margin-top: 10px; color: #ffc4a8; }
.x { width: 44px; height: 44px; border: 0; background: none; color: #b9a8ff; cursor: pointer; }
.x svg, .go svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: square; }
.x:hover { color: #ff9fd0; }
footer { position: fixed; inset: auto 0 0; display: flex; align-items: center; gap: 24px; padding: 22px clamp(18px, 5vw, 72px); background: linear-gradient(to top, #0b0717 62%, rgb(11 7 23 / 0)); }
#go { height: 60px; padding: 0 42px; border: 0; background: #b9a8ff; color: #120b2e; font-size: 29px; line-height: 1; cursor: pointer; clip-path: polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%); transition: background .15s; }
#go:hover { background: #ff9fd0; }
#say { font: 24px/1.3 "HK Display", "MiSans", "Microsoft YaHei UI", sans-serif; }
.busy #go, .done #go, .busy .x, .done .x, .failed #go { display: none; }
.busy .item input, .done .item input { border-color: transparent; }
.busy #say::after { content: "…"; }
.failed #say { color: #ffb3a0; }
:focus-visible { outline: 3px solid #ff9fd0; outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { .seek > * { animation: none; } }
@media (max-width: 640px) { .item { grid-template-columns: 110px 1fr 36px; gap: 14px; } .art, .art b { height: 110px; } .art b { width: 110px; } .art img { max-height: 110px; } }
</style><h1>放到个人网站</h1><main></main><footer><button id="go" type="button">公开发布</button><p id="say" role="status"></p></footer><script>
const items = __ITEMS__, main = document.querySelector("main"), say = document.getElementById("say"), go = document.getElementById("go"), root = document.documentElement;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const svg = d => { const e = document.createElementNS("http://www.w3.org/2000/svg", "svg"); e.setAttribute("viewBox", "0 0 24 24"); e.innerHTML = '<path d="' + d + '"/>'; return e; };
let line = Promise.resolve(), sent = false;
const rows = items.map((p, i) => {
  const song = p.kind === "song", name = el("input", { value: p.title, placeholder: { image: "名字，可以留空", song: "歌名", page: "频道名" }[p.kind], required: song, maxLength: 60, autocomplete: "off" }), by = song && el("input", { value: p.artist, placeholder: "歌手", maxLength: 60, autocomplete: "off" });
  const x = el("button", { className: "x", type: "button", ariaLabel: "这个不发" }, svg("m6 6 12 12M18 6 6 18")), warn = el("p", { className: "warn", textContent: p.warn, hidden: !p.warn });
  const me = { name, by, cover: p.cover }, art = el("div", { className: "art" }), strip = el("div", { className: "strip" });
  const face = key => key ? el("img", { src: "pic/" + key, alt: "" }) : el("b", { textContent: [...(name.value.trim() || "♪")][0] });
  const paint = () => { art.replaceChildren(face(me.cover)); for (const b of strip.children) if (b.dataset.key !== undefined) b.setAttribute("aria-pressed", b.dataset.key === me.cover); };
  me.row = el("div", { className: "item" }, art, el("div", {}, name, ...(song ? [by] : []), strip, warn), x);
  x.onclick = () => { me.row.remove(); me.gone = true; if (rows.every(r => r.gone)) window.close(); };
  main.append(me.row);
  if (p.kind === "image") { // 白底图：抠好的和原图，点哪张用哪张。一张张来；没抠完就点了发布的，发布时接着抠
    paint();
    art.classList.add("seek");
    line = line.then(() => sent || me.gone ? [] : fetch("trim/" + i, { method: "POST" }).then(r => r.json())).then(list => {
      art.classList.remove("seek");
      if (list.length < 2) return;
      me.cover = list[0].key;
      strip.replaceChildren(...list.map(c => { const b = el("button", { type: "button", className: "pick", title: c.label, ariaLabel: c.label, onclick() { me.cover = c.key; me.chosen = true; paint(); } }, face(c.key)); b.dataset.key = c.key; return b; }));
      paint();
    }).catch(() => { art.classList.remove("seek"); });
  }
  if (!song) { paint(); return me; }

  // 封面：歌里带的、曲库里找到的、按歌名画的、自己选的，点哪张用哪张
  let chosen = false, found = "", blank = !p.artist, turn = 0, timer, list = [];
  const own = el("input", { type: "file", accept: "image/*", hidden: true }), mine = p.cover ? [{ key: p.cover, label: "现在的封面" }] : [];
  const lay = () => {
    const seen = new Set(), tile = (key, label, artist) => { const b = el("button", { type: "button", className: "pick", title: label, ariaLabel: label, onclick() { me.cover = key; chosen = true; if (blank && artist) by.value = artist; paint(); } }, face(key)); b.dataset.key = key; return b; };
    strip.replaceChildren(...[...mine, ...list].filter(c => !seen.has(c.key) && seen.add(c.key)).map(c => tile(c.key, c.label, c.artist)), tile("", "不用图片"), el("button", { type: "button", className: "pick", title: "自己选一张", ariaLabel: "自己选一张", onclick: () => own.click() }, svg("M12 4v16M4 12h16")));
    paint();
  };
  const search = () => {
    const t = ++turn;
    clearTimeout(timer);
    timer = 0;
    art.classList.add("seek");
    return me.busy = fetch("find/" + i, { method: "POST", body: JSON.stringify({ title: name.value.trim(), artist: blank ? "" : by.value.trim() }) }).then(r => r.json()).then(r => {
      if (t !== turn) return;
      const top = r.list[0]?.sure ? r.list[0] : null;
      list = r.list;
      if (!name.value.trim() && r.title) name.value = r.title;
      if (blank) by.value = top ? top.artist : r.artist || "";
      if (!chosen && (!me.cover || me.cover === found)) me.cover = found = top ? top.key : "";
      warn.hidden = !r.down;
      warn.textContent = r.down ? "没连上曲库，封面要自己选" : "";
      lay();
    }).catch(() => {}).finally(() => { if (t === turn) { art.classList.remove("seek"); me.busy = null; } });
  };
  me.settle = () => timer ? search() : me.busy;
  own.onchange = async () => {
    const f = own.files[0];
    own.value = "";
    if (!f) return;
    const r = await fetch("own", { method: "POST", body: f });
    warn.hidden = r.ok;
    if (!r.ok) { warn.textContent = "这张图打不开，换成 JPG 或 PNG"; return; }
    me.cover = await r.text();
    chosen = true;
    mine.unshift({ key: me.cover, label: "自己选的" });
    lay();
  };
  const typed = e => { if (e.isComposing) return; if (e.target === by) blank = !by.value.trim(); paint(); clearTimeout(timer); timer = setTimeout(search, 700); };
  for (const b of [name, by]) { b.addEventListener("input", typed); b.addEventListener("compositionend", typed); }
  lay();
  if (!p.cover && (p.title || p.known)) search();
  return me;
});
const boxes = () => [...document.querySelectorAll(".item input:not([type=file])")];
main.addEventListener("keydown", e => { if (e.key !== "Enter" || e.isComposing || !e.target.matches("input")) return; const b = boxes(), n = b[b.indexOf(e.target) + 1]; if (n && !e.ctrlKey) { n.focus(); n.select(); } else go.click(); });
go.onclick = async () => {
  if (!boxes().every(b => b.reportValidity())) return;
  sent = true;
  const waiting = rows.filter(r => !r.gone && r.settle).map(r => r.settle()).filter(Boolean);
  if (waiting.length) { // 封面还没找完就点了发布，等它一下
    root.className = "busy";
    say.textContent = "正在找封面";
    await Promise.race([Promise.all(waiting), new Promise(r => setTimeout(r, 9000 + 2500 * waiting.length))]);
  }
  fetch("go", { method: "POST", body: JSON.stringify(rows.map((r, i) => r.gone ? null : { i, title: r.name.value.trim(), artist: r.by ? r.by.value.trim() : "", cover: r.cover, chosen: !!r.chosen }).filter(Boolean)) });
};
(boxes().find(b => b.required && !b.value) ?? boxes()[0])?.focus();
document.activeElement.select?.();
const feed = new EventSource("feed");
feed.onmessage = e => {
  const s = JSON.parse(e.data);
  root.className = s.phase;
  say.textContent = s.text;
  for (const b of boxes()) b.readOnly = s.phase !== "form";
  if (s.phase !== "done") return;
  feed.close(); // 传完了：这一页自己关掉
  setTimeout(() => { window.close(); setTimeout(() => { say.textContent = "已上传，这一页可以关了"; }, 400); }, 1400);
};
</script></html>`;

/** 收下网页发来的内容，最多 60 MB */
const body = q => new Promise((ok, no) => { const all = []; let n = 0; q.on("data", d => { n += d.length; if (n > 6e7) { q.destroy(); no(new Error("太大了")); } else all.push(d); }).on("end", () => ok(Buffer.concat(all))).on("error", no); });

async function form(plans, trouble) {
  const key = crypto.randomBytes(12).toString("hex"), feeds = new Set();
  let state = { phase: plans.length ? "form" : "failed", text: trouble }, bye;
  const tell = (phase, text) => { state = { phase, text }; for (const f of feeds) f.write(`data: ${JSON.stringify(state)}\n\n`); };
  let decided;
  const choice = new Promise(r => { decided = r; });
  const server = http.createServer((q, s) => {
    const [, k, what, i] = q.url.split("?")[0].split("/");
    if (k !== key || !/^127\.0\.0\.1:\d+$/.test(q.headers.host ?? "")) { s.writeHead(404).end(); return; }
    const give = (type, body) => { s.writeHead(200, { "content-type": type, "cache-control": "no-store" }); s.end(body); };
    if (what === "feed") {
      s.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      s.write(`data: ${JSON.stringify(state)}\n\n`);
      feeds.add(s);
      clearTimeout(bye);
      q.on("close", () => { feeds.delete(s); if (!feeds.size && state.phase !== "busy") bye = setTimeout(() => decided(null), 2500); }); // 页面关掉就当取消
    } else if (what === "go" && q.method === "POST") {
      body(q).then(b => { s.writeHead(204).end(); if (state.phase === "form") decided(JSON.parse(b)); });
    } else if (what === "find" && q.method === "POST" && plans[+i]?.kind === "song") {
      body(q).then(b => { const { title, artist } = JSON.parse(b); return lookup(plans[+i], title, artist); }).then(r => give("application/json", JSON.stringify(r)), () => s.writeHead(500).end());
    } else if (what === "trim" && q.method === "POST" && plans[+i]?.kind === "image") {
      trim(plans[+i]).then(r => give("application/json", JSON.stringify(r)), () => s.writeHead(500).end());
    } else if (what === "own" && q.method === "POST") {
      body(q).then(keep).then(k => give("text/plain", k), () => s.writeHead(415).end());
    } else if (what === "pic") { const a = art.get(i); if (a) give("image/webp", a.small); else s.writeHead(404).end(); }
    else if (what === "font") give("font/woff2", fs.readFileSync(at("public/fonts/display-full.woff2")));
    else if (what === "icon") give("image/svg+xml", fs.readFileSync(at("public/favicon.svg")));
    else give("text/html; charset=utf-8", PAGE.replace("__ITEMS__", () => JSON.stringify(plans.map(p => ({ kind: p.kind, title: p.title, artist: p.artist ?? "", warn: p.warn ?? "", cover: p.cover ?? "", known: !!p.mid }))).replace(/</g, "\\u003c")));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/${key}/`;
  console.log("在浏览器里起名字，然后点发布：" + url);
  if (!process.env.ADD_NO_OPEN) spawn(windows ? "rundll32" : process.platform === "darwin" ? "open" : "xdg-open", [...(windows ? ["url.dll,FileProtocolHandler"] : []), url], { stdio: "ignore", detached: true }).unref();
  const picked = await choice;
  const closed = () => new Promise(r => { const t = setInterval(() => { if (!feeds.size) { clearInterval(t); r(); } }, 500); });
  return { picked, tell, close: async wait => { if (wait) await Promise.race([closed(), rest(600000)]); server.closeAllConnections(); server.close(); } };
}

async function main() {
  const k = args.indexOf("--menu"), w = args.indexOf("--watch");
  if (k >= 0) { menu(args[k + 1] !== "off"); return; }
  if (w >= 0) { await notify(...args.slice(w + 1)); return; }
  const n = args.indexOf("--names"), names = n >= 0 ? args[n + 1].split("|") : [], inputs = args.filter((a, i) => !a.startsWith("--") && i !== (n >= 0 ? n + 1 : -1)).map(a => path.resolve(a));
  if (!inputs.length) stop("把图片、歌、html 文件或网页文件夹的路径写在后面，比如：node tools/add.mjs 照片.jpg");
  let plans = [];
  const skipped = [], add = p => {
    if (p.kind === "image" && plans.some(q => q.kind === "image" && q.buf.equals(p.buf))) return skipped.push(`${path.basename(p.file)} 和前面一张一样`);
    const [a, b] = (names[inputs.indexOf(p.file)] ?? "").split("/");
    if (a.trim()) p.title = a.trim();
    if (b?.trim()) p.artist = b.trim();
    plans.push(p);
  };
  for (const f of inputs) {
    const ext = path.extname(f).toLowerCase(), name = path.basename(f);
    try {
      if (!fs.existsSync(f)) skipped.push(`找不到 ${name}`);
      else if (fs.statSync(f).isDirectory()) { if (fs.existsSync(path.join(f, "index.html"))) add({ ...await planPage(f), file: f }); else skipped.push(`${name} 里没有 index.html`); }
      else if (IMAGE.has(ext)) add({ ...await planImage(f), file: f });
      else if (AUDIO.has(ext)) add(await planSong(f));
      else if ([".html", ".htm"].includes(ext)) add({ ...await planPage(f), file: f });
      else skipped.push([".heic", ".heif"].includes(ext) ? `${name} 先转成 JPG 或 PNG` : [".ncm", ".qmc", ".kgm", ".mflac"].includes(ext) ? `${name} 是加密格式，放不了` : `${name} 不是图片、歌或网页`);
    } catch (e) { skipped.push(e instanceof Stop ? e.message : `${name}：${e.message}`); }
  }
  if (skipped.length) console.log("跳过：\n" + skipped.join("\n"));
  if (!plans.length) { // 黑窗口是收起来的，出错也要在页面上看得到
    if (quiet) stop(skipped.join("\n"));
    await (await form([], "没有能发的：" + skipped.join("；"))).close();
    return;
  }

  let ui = null;
  const tell = t => { console.log(t); ui?.tell("busy", t); };
  if (!quiet) {
    ui = await form(plans, skipped.length ? "跳过：" + skipped.join("；") : "");
    if (!ui.picked?.length) { console.log("没有发布。"); await ui.close(); return; }
    plans = ui.picked.map(({ i, title, artist, cover, chosen }) => Object.assign(plans[i], { title: title || (plans[i].kind === "image" ? "" : plans[i].title), chosen }, plans[i].kind === "song" ? { artist } : {}, plans[i].kind === "page" ? {} : { cover: art.has(cover) ? cover : plans[i].whole ?? "" }));
  } else for (const p of plans) if (p.kind === "song" && !p.cover) { // 没人看着的时候，有把握才用
    const r = await lookup(p, p.title, p.artist), top = r.list[0];
    p.title ||= r.title;
    p.artist ||= (top?.sure && top.artist) || r.artist || "";
    if (top?.sure) p.cover = top.key;
    console.log(`《${p.title}》的封面：${top?.sure ? top.label : r.down ? "没连上曲库" : "没找到"}`);
    if (!p.title) stop(`${path.basename(p.file)} 里没写歌名，用 --names "歌名/歌手" 写上。`);
  }
  try {
    const left = plans.filter(p => p.kind === "image" && !p.chosen); // 没自己挑过的，用推荐的那种
    for (const [k, p] of left.entries()) { tell(left.length > 1 ? `正在抠图 ${k + 1}/${left.length}` : "正在抠图"); p.cover = (await trim(p))[0].key; }
    const changed = await publish(plans, tell), bad = plans.filter(p => p.bad).map(p => `《${p.title}》没放成：${p.bad}`).join("；"), trial = process.env.ADD_NO_OPEN;
    plans = plans.filter(p => !p.bad);
    if (!plans.length) stop(bad);
    if (bad) console.log(bad);
    const links = plans.map(p => p.url);
    console.log(links.join("\n"));
    if (flag("--no-push")) { console.log("已放进仓库，还没提交。"); return; }
    const sha = (await git("rev-parse", "HEAD")).trim(), [p] = plans, unit = { image: "张图", song: "首歌", page: "个网页" }[p.kind];
    if (ui) { // 传完就收工：链接放进剪贴板，小页面自己关掉，上线了再弹通知
      if (windows && !trial) { const c = spawn("clip", { windowsHide: true }); c.stdin.end(links.join("\r\n")); await new Promise(r => c.on("close", r)); }
      if (bad) ui.tell("failed", `${changed ? "别的已上传，上线后会弹通知。" : ""}${bad}`); else ui.tell("done", changed ? "已上传，上线后会弹通知" : "和网站上的一样，没有要改的");
      if (changed && !trial) watch(sha, plans.length === 1 ? (p.title ? `《${p.title}》` : `1 ${unit}`) : plans.every(q => q.kind === p.kind) ? `${plans.length} ${unit}` : `${plans.length} 样东西`, p.url);
      await rest(600);
      await ui.close(!!bad); // 有没放成的，页面留着给人看
      return;
    }
    const r = changed ? await online(sha, t => console.log(t)) : "ok";
    console.log({ ok: "已经上线。", failed: `GitHub 那边发布失败了，原因在 https://github.com/${REPO}/actions`, slow: "还没更新好，过一会儿再打开看看。" }[r]);
  } catch (e) {
    if (!ui) throw e;
    console.log(e.out || e.message);
    ui.tell("failed", e instanceof Stop ? e.message : "出错了：" + (e.out || e.message).trim().split("\n").at(-1));
  }
  await ui?.close(true);
}

let code = 0;
try { await main(); } catch (e) {
  code = 1;
  const m = e instanceof Stop ? e.message : "出错了：" + (e.out || e.stack);
  console.log("\n" + m);
}
process.exit(code);

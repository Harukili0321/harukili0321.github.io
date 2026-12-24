// 把图片、歌、网页放上网站：清掉隐私信息、起名、录预告、提交、推送，直链放进剪贴板。
//
//   node tools/add.mjs 文件...      弹出一个小页面，看着缩略图起名字，点发布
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
  const used = new Set((fs.existsSync(at(dir)) ? fs.readdirSync(at(dir)) : []).map(f => (ext ? path.parse(f).name : f)));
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

async function planImage(file) {
  const raw = path.extname(file).toLowerCase(), ext = raw === ".jpeg" ? ".jpg" : raw, buf = await clean(fs.readFileSync(file), ext), dir = at("public/img");
  const { default: sharp } = await import("sharp"), small = await sharp(buf).resize(520, 520, { fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(); // 打得开才算数
  if (buf.length > 90e6) stop(`${path.basename(file)} 太大了（${(buf.length / 1e6).toFixed(0)} MB），GitHub 单个文件最多 100 MB。`);
  const twin = fs.existsSync(dir) && fs.readdirSync(dir).find(f => { const s = fs.statSync(path.join(dir, f)); return s.isFile() && s.size === buf.length && fs.readFileSync(path.join(dir, f)).equals(buf); });
  if (twin) return { kind: "image", same: true, name: twin, title: json("src/captions.json", {})[twin] ?? "", small, url: `${SITE}/img/${encodeURIComponent(twin)}` }; // 传过的图不重复传，但可以改名
  const { slug, title } = naming(path.basename(file, path.extname(file)), "pic"), name = vacant("public/img", slug, ext);
  return { kind: "image", name, title, buf, small, url: `${SITE}/img/${name}` };
}

// ---- 歌：清掉附加信息，过大的或浏览器放不了的转成 AAC，封面单独存
async function planSong(file) {
  const from = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 12), old = json("src/songs.json", []).find(s => s.from === from);
  if (old && fs.existsSync(at("public/music", old.file))) { // 传过的歌不重复传，但可以改名
    const id = path.parse(old.file).name, cover = at("public/music", id + ".webp");
    return { kind: "song", same: true, id, name: old.file, title: old.title, artist: old.artist, small: fs.existsSync(cover) ? fs.readFileSync(cover) : undefined, url: `${SITE}/#music/${id}` };
  }
  let info;
  try { info = JSON.parse(await run("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", file])); } catch (e) { stop(e.code === "ENOENT" ? "加歌要用到 ffmpeg，先装上：winget install Gyan.FFmpeg" : `${path.basename(file)} 打不开，可能不是音频，或者是加密过的格式。`); }
  const a = info.streams.find(s => s.codec_type === "audio"), pic = info.streams.find(s => s.codec_type === "video"), tag = Object.fromEntries(Object.entries({ ...a?.tags, ...info.format.tags }).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  if (!a) stop(`${path.basename(file)} 里没有声音。`);
  const base = path.basename(file, path.extname(file)), [, by, name] = base.match(/^(.+?)\s+-\s+(.+)$/) ?? [, "", base], title = tag.title || name.trim(), artist = tag.artist || by.trim();
  const rate = +(a.bit_rate || info.format.bit_rate || 0), copy = a.codec_name === "mp3" ? rate <= 262000 : a.codec_name === "aac" && rate <= 262000, ext = a.codec_name === "mp3" && copy ? ".mp3" : ".m4a";
  let cover, small;
  if (pic) try {
    const { default: sharp } = await import("sharp"), png = await run("ffmpeg", ["-v", "error", "-i", file, "-map", `0:${pic.index}`, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], { encoding: "buffer" });
    cover = await sharp(png).resize(800, 800, { fit: "cover" }).webp({ quality: 84 }).toBuffer();
    small = await sharp(cover).resize(360).webp().toBuffer();
  } catch { /* 没有能用的封面 */ }
  const id = path.parse(vacant("public/music", naming(title, "song").slug, ext)).name;
  return { kind: "song", file, from, id, name: id + ext, copy, cover, small, title: title.slice(0, 60), artist: artist.slice(0, 60), url: `${SITE}/#music/${id}` };
}

async function addSong(p) {
  const songs = json("src/songs.json", []);
  if (p.same) {
    const s = songs.find(s => s.file === p.name);
    if (s.title === p.title && s.artist === p.artist) return [];
    Object.assign(s, { title: p.title, artist: p.artist });
    save("src/songs.json", songs);
    return ["src/songs.json"];
  }
  fs.mkdirSync(at("public/music"), { recursive: true });
  const out = at("public/music", p.name), mp3 = p.name.endsWith(".mp3");
  await run("ffmpeg", ["-y", "-v", "error", "-i", p.file, "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1", ...(p.copy ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"]), ...(mp3 ? ["-id3v2_version", "3"] : ["-movflags", "+faststart"]), "-metadata", `title=${p.title}`, "-metadata", `artist=${p.artist}`, out]);
  if (fs.statSync(out).size > 95e6) { fs.rmSync(out); stop(`${p.title} 转完还是超过 95 MB，太长了，得先剪短。`); }
  const paths = [`public/music/${p.name}`];
  if (p.cover) { fs.writeFileSync(at("public/music", p.id + ".webp"), p.cover); paths.push(`public/music/${p.id}.webp`); }
  save("src/songs.json", [...songs, { file: p.name, title: p.title, artist: p.artist, from: p.from }]);
  return [...paths, "src/songs.json"];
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
  const id = vacant("public/works", naming(path.basename(input, dir ? "" : path.extname(input)), "page").slug, "");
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
  const channels = json("src/channels.json", []), k = channels.findIndex(c => c.screen === "idle");
  channels.splice(k < 0 ? channels.length : k, 0, { id: p.id, title: p.title, href: `works/${p.id}/`, action: `打开${p.title}`, screen: "clip", clip: `clips/${p.id}`, holo: `clips/${p.id}` });
  save("src/channels.json", channels);
  return [`public/works/${p.id}`, "src/channels.json", ...["mp4", "webp"].map(x => `public/clips/${p.id}.${x}`).filter(f => fs.existsSync(at(f)))];
}

// ---- 放进仓库、发布
async function publish(plans, tell) {
  const paths = new Set(), pics = plans.filter(p => p.kind === "image"), songs = plans.filter(p => p.kind === "song"), pages = plans.filter(p => p.kind === "page"), fresh = pics.filter(p => !p.same);
  if (pics.length) {
    tell("正在整理图片");
    fs.mkdirSync(at("public/img"), { recursive: true });
    for (const p of fresh) { fs.writeFileSync(at("public/img", p.name), p.buf); paths.add(`public/img/${p.name}`); }
    const old = json("src/captions.json", {}), now = { ...old };
    for (const p of pics) if (p.title) now[p.name] = p.title; else delete now[p.name];
    if (JSON.stringify(old) !== JSON.stringify(now)) { save("src/captions.json", now); paths.add("src/captions.json"); }
  }
  for (const p of songs) { tell(`正在处理《${p.title}》`); for (const f of await addSong(p)) paths.add(f); }
  for (const p of pages) { tell(`正在给《${p.title}》录预告`); for (const f of await addPage(p)) paths.add(f); }
  if (!paths.size) return false;
  if (flag("--no-push")) return true;
  tell("正在上传");
  await git("add", "--", ...paths);
  const added = songs.filter(p => !p.same), renamed = pics.length - fresh.length + songs.length - added.length, what = [fresh.length && `图库加 ${fresh.length} 张图`, added.length && `加 ${added.length} 首歌`, renamed && `改 ${renamed} 个名字`, ...pages.map(p => `加网页《${p.title}》`)].filter(Boolean).join("，");
  await git("commit", "-m", `feat: ${what}`, "--", ...paths);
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

/** 等到新内容真的能打开：看网站上的文件，歌看音频本身 */
async function online(p) {
  const url = p.kind === "song" ? `${SITE}/music/${p.name}` : p.url;
  let proxy = "";
  try { proxy = (await git("config", "--get", "http.proxy")).trim(); } catch { /* 没设代理 */ }
  for (const t = Date.now(); Date.now() - t < 300000; await rest(4000)) {
    try { if (await run("curl", ["-sI", "-m", "10", "-o", os.devNull, "-w", "%{http_code}", ...(proxy ? ["-x", proxy] : []), `${url}?${Date.now()}`]) === "200") return true; } catch { /* 再等等 */ }
  }
  return false;
}

// ---- 右键“发送到”
function menu(on) {
  const link = path.join(process.env.APPDATA, "Microsoft/Windows/SendTo/放到个人网站.lnk"), plain = path.join(os.tmpdir(), "add-to-site.lnk"); // 建快捷方式的接口认不全中文，先用英文名建好再改名
  if (!on) { fs.rmSync(link, { force: true }); console.log("已从“发送到”里去掉。"); return; }
  const q = s => `'${s.replace(/'/g, "''")}'`, script = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${q(plain)});$s.TargetPath=${q(process.execPath)};$s.Arguments=${q(`"${at("tools", "add.mjs")}"`)};$s.WorkingDirectory=${q(ROOT)};$s.IconLocation=${q(at("public", "favicon.ico"))};$s.WindowStyle=7;$s.Save()`;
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
h1, button, .link a { font-family: "HK Display", "MiSans", "Microsoft YaHei UI", sans-serif; font-weight: 400; }
h1 { font-size: clamp(40px, 6vw, 72px); line-height: 1.05; margin-bottom: clamp(24px, 4vw, 48px); }
main { display: grid; gap: 34px; max-width: 980px; }
.item { display: grid; grid-template-columns: 220px 1fr 44px; gap: 26px; align-items: center; transition: opacity .2s; }
.art { height: 165px; display: grid; place-items: center; }
.art img { max-width: 100%; max-height: 165px; display: block; }
.art b { width: 165px; height: 165px; display: grid; place-items: center; background: linear-gradient(135deg, #2a1c5e, #8d6cf0); font: 84px/1 "HK Display", sans-serif; }
.item input { display: block; width: 100%; padding: 8px 0 9px; border: 0; border-bottom: 2px solid #4b3d8f; border-radius: 0; background: none; color: inherit; font: 26px/1.3 "HK Display", "MiSans", "Microsoft YaHei UI", sans-serif; }
.item input + input { margin-top: 10px; font-size: 21px; }
.item input:focus { outline: 0; border-color: #ff9fd0; }
.item input::placeholder { color: #8f82c4; }
.warn { margin-top: 10px; color: #ffc4a8; }
.x { width: 44px; height: 44px; border: 0; background: none; color: #b9a8ff; cursor: pointer; }
.x svg, .go svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: square; }
.x:hover { color: #ff9fd0; }
.link { display: none; margin-top: 14px; gap: 6px; }
.done .link { display: flex; }
.link button, .link a { height: 42px; padding: 0 20px; border: 0; display: grid; place-items: center; background: #221a4a; color: #f6f1ff; font-size: 20px; line-height: 1; text-decoration: none; cursor: pointer; clip-path: polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%); }
.link button:hover, .link a:hover { background: #3a2d7c; }
footer { position: fixed; inset: auto 0 0; display: flex; align-items: center; gap: 24px; padding: 22px clamp(18px, 5vw, 72px); background: linear-gradient(to top, #0b0717 62%, rgb(11 7 23 / 0)); }
#go { height: 60px; padding: 0 42px; border: 0; background: #b9a8ff; color: #120b2e; font-size: 29px; line-height: 1; cursor: pointer; clip-path: polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%); transition: background .15s; }
#go:hover { background: #ff9fd0; }
#say { font: 24px/1.3 "HK Display", "MiSans", "Microsoft YaHei UI", sans-serif; }
.busy #go, .done #go, .busy .x, .done .x, .failed #go { display: none; }
.busy .item input, .done .item input { border-color: transparent; }
.busy #say::after { content: "…"; }
.failed #say { color: #ffb3a0; }
:focus-visible { outline: 3px solid #ff9fd0; outline-offset: 3px; }
@media (max-width: 640px) { .item { grid-template-columns: 110px 1fr 36px; gap: 14px; } .art, .art b { height: 110px; } .art b { width: 110px; } .art img { max-height: 110px; } }
</style><h1>放到个人网站</h1><main></main><footer><button id="go" type="button">公开发布</button><p id="say" role="status"></p></footer><script>
const items = __ITEMS__, main = document.querySelector("main"), say = document.getElementById("say"), go = document.getElementById("go"), root = document.documentElement;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const rows = items.map((p, i) => {
  const name = el("input", { value: p.title, placeholder: { image: "名字，可以留空", song: "歌名", page: "频道名" }[p.kind], maxLength: 60, autocomplete: "off" }), by = p.kind === "song" && el("input", { value: p.artist, placeholder: "歌手", maxLength: 60, autocomplete: "off" });
  const x = el("button", { className: "x", type: "button", ariaLabel: "这个不发" }); x.innerHTML = '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const copy = el("button", { type: "button", textContent: "复制链接", onclick() { navigator.clipboard.writeText(p.url).then(() => { copy.textContent = "已复制"; setTimeout(() => { copy.textContent = "复制链接"; }, 1500); }); } });
  const row = el("div", { className: "item" }, el("div", { className: "art" }, p.art ? el("img", { src: "art/" + i, alt: "" }) : el("b", { textContent: [...(p.title || "?")][0] })), el("div", {}, name, ...(by ? [by] : []), ...(p.warn ? [el("p", { className: "warn", textContent: p.warn })] : []), el("div", { className: "link" }, copy, el("a", { href: p.url, target: "_blank", rel: "noopener", textContent: "打开" }))), x);
  x.onclick = () => { row.remove(); row.gone = true; if (rows.every(r => r.row.gone)) window.close(); };
  main.append(row);
  return { row, name, by };
});
const boxes = () => [...document.querySelectorAll(".item input")];
main.addEventListener("keydown", e => { if (e.key !== "Enter" || e.isComposing) return; const b = boxes(), n = b[b.indexOf(e.target) + 1]; if (n && !e.ctrlKey) { n.focus(); n.select(); } else go.click(); });
go.onclick = () => fetch("go", { method: "POST", body: JSON.stringify(rows.map((r, i) => r.row.gone ? null : { i, title: r.name.value.trim(), artist: r.by ? r.by.value.trim() : "" }).filter(Boolean)) });
boxes()[0]?.focus();
boxes()[0]?.select();
const feed = new EventSource("feed");
feed.onmessage = e => { const s = JSON.parse(e.data); root.className = s.phase; say.textContent = s.text; for (const b of boxes()) b.readOnly = s.phase !== "form"; if (s.phase === "done") feed.close(); };
</script></html>`;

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
      let b = "";
      q.on("data", d => { b += d; }).on("end", () => { s.writeHead(204).end(); if (state.phase === "form") decided(JSON.parse(b)); });
    } else if (what === "art") give("image/webp", plans[+i]?.small ?? "");
    else if (what === "font") give("font/woff2", fs.readFileSync(at("public/fonts/display-full.woff2")));
    else if (what === "icon") give("image/svg+xml", fs.readFileSync(at("public/favicon.svg")));
    else give("text/html; charset=utf-8", PAGE.replace("__ITEMS__", () => JSON.stringify(plans.map(p => ({ kind: p.kind, title: p.title, artist: p.artist ?? "", url: p.url, warn: p.warn ?? "", art: !!p.small }))).replace(/</g, "\\u003c")));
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
  const k = args.indexOf("--menu");
  if (k >= 0) { menu(args[k + 1] !== "off"); return; }
  const n = args.indexOf("--names"), names = n >= 0 ? args[n + 1].split("|") : [], inputs = args.filter((a, i) => !a.startsWith("--") && i !== (n >= 0 ? n + 1 : -1)).map(a => path.resolve(a));
  if (!inputs.length) stop("把图片、歌、html 文件或网页文件夹的路径写在后面，比如：node tools/add.mjs 照片.jpg");
  let plans = [];
  const skipped = [];
  for (const f of inputs) {
    const ext = path.extname(f).toLowerCase(), name = path.basename(f);
    try {
      if (!fs.existsSync(f)) skipped.push(`找不到 ${name}`);
      else if (fs.statSync(f).isDirectory()) { if (fs.existsSync(path.join(f, "index.html"))) plans.push(await planPage(f)); else skipped.push(`${name} 里没有 index.html`); }
      else if (IMAGE.has(ext)) plans.push(await planImage(f));
      else if (AUDIO.has(ext)) plans.push(await planSong(f));
      else if ([".html", ".htm"].includes(ext)) plans.push(await planPage(f));
      else skipped.push([".heic", ".heif"].includes(ext) ? `${name} 先转成 JPG 或 PNG` : [".ncm", ".qmc", ".kgm", ".mflac"].includes(ext) ? `${name} 是加密格式，放不了` : `${name} 不是图片、歌或网页`);
    } catch (e) { skipped.push(e instanceof Stop ? e.message : `${name}：${e.message}`); }
  }
  if (skipped.length) console.log("跳过：\n" + skipped.join("\n"));
  if (!plans.length) { // 黑窗口是收起来的，出错也要在页面上看得到
    if (quiet) stop(skipped.join("\n"));
    await (await form([], "没有能发的：" + skipped.join("；"))).close();
    return;
  }
  names.forEach((s, i) => { const [a, b] = s.split("/"), p = plans[i]; if (p && a.trim()) p.title = a.trim(); if (p && b?.trim()) p.artist = b.trim(); });

  let ui = null;
  if (!quiet) {
    ui = await form(plans, skipped.length ? "跳过：" + skipped.join("；") : "");
    if (!ui.picked?.length) { console.log("没有发布。"); await ui.close(); return; }
    plans = ui.picked.map(({ i, title, artist }) => Object.assign(plans[i], { title: title || (plans[i].kind === "image" ? "" : plans[i].title) }, plans[i].kind === "song" ? { artist } : {}));
  }
  const tell = t => { console.log(t); ui?.tell("busy", t); };
  try {
    const changed = await publish(plans, tell), links = plans.map(p => p.url);
    if (ui && windows && !process.env.ADD_NO_OPEN) { const c = spawn("clip"); c.stdin.end(links.join("\r\n")); } // 弹页面的时候才动剪贴板
    console.log(links.join("\n"));
    if (flag("--no-push")) { console.log("已放进仓库，还没提交。"); return; }
    if (changed) tell("已上传，等网站更新");
    const ok = !changed || await online(plans.find(p => !p.same) ?? plans[0]);
    console.log(ok ? "已经上线。" : "还没更新好，过几分钟再打开看看。");
    ui?.tell("done", ok ? "已经上线，链接在剪贴板里" : "传好了，网站过几分钟更新");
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

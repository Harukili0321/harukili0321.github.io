// 一步把图片或网页放上网站：清掉隐私信息、起好文件名、给网页录预告、提交、推送，直链放进剪贴板。
//
//   node tools/add.mjs 图片... 网页.html 网页文件夹...
//   --yes      不问，直接发布          --no-push  只放进仓库，不提交也不发布
//   --menu on  在资源管理器右键“发送到”里加一项（--menu off 去掉）
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SITE = "https://harukili0321.github.io";
const args = process.argv.slice(2), flag = n => args.includes(n), windows = process.platform === "win32";
const IMAGE = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);
const say = (...a) => console.log(...a), stop = m => { say("\n" + m); throw new Error("stop"); };
const tty = process.stdin.isTTY && !flag("--yes"), rl = tty ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
const ask = async (q, d = "") => (rl ? (await rl.question(q)).trim() || d : d);
const git = (...a) => execFileSync("git", [...(windows ? ["-c", "http.sslBackend=openssl"] : []), ...a], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const save = (f, v) => fs.writeFileSync(path.join(ROOT, f), JSON.stringify(v, null, 2) + "\n");
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** 链接里用英文和数字；中文名留作标题 */
function naming(base, prefix) {
  const slug = base.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60), cjk = /[\u3400-\u9fff\u3040-\u30ff]/.test(base);
  const auto = /^(微信图片|微信截图|屏幕截图|截图|截屏|QQ图片|QQ截图|图片|新建)/.test(base);
  return { slug: cjk || slug.length < 2 ? `${prefix}-${stamp()}` : slug, title: cjk && !auto ? base.replace(/[_\s]+/g, " ").trim().slice(0, 24) : "" };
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
  const raw = path.extname(file).toLowerCase(), ext = raw === ".jpeg" ? ".jpg" : raw, buf = await clean(fs.readFileSync(file), ext);
  const { default: sharp } = await import("sharp");
  const m = await sharp(buf).metadata();                              // 打得开才算数
  if (buf.length > 90e6) stop(`${path.basename(file)} 太大了（${(buf.length / 1e6).toFixed(0)} MB），GitHub 单个文件最多 100 MB。`);
  const { slug, title } = naming(path.basename(file, path.extname(file)), "pic"), dir = path.join(ROOT, "public/img");
  const twin = fs.existsSync(dir) && fs.readdirSync(dir).find(f => { const s = fs.statSync(path.join(dir, f)); return s.isFile() && s.size === buf.length && fs.readFileSync(path.join(dir, f)).equals(buf); });
  if (twin) return { kind: "same", name: twin, file };                // 同一张图传过了，直接给原来的链接
  let name = slug + ext;
  for (let n = 2; taken.has(name) || fs.existsSync(path.join(dir, name)); n++) name = `${slug}-${n}${ext}`;
  taken.add(name);
  return { kind: "image", file, name, title, buf, note: `${m.width}x${m.height}，${(buf.length / 1024).toFixed(0)} KB` };
}
const taken = new Set();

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
  if (!dir && /(?:src|href)\s*=\s*["'](?!https?:|data:|#|\/\/|mailto:|javascript:|blob:)[^"']+\.(?:js|css|png|jpe?g|webp|mp4|json)/i.test(html)) say(`提醒：${index} 还引用了旁边的文件，只发这一个可能打不开。这种情况请直接发送整个文件夹。`);
  const pick = r => (html.match(r)?.[1] ?? "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
  const base = path.basename(input, dir ? "" : path.extname(input)), { slug } = naming(base, "page"), full = pick(/<title[^>]*>([^<]*)/i) || base;
  let title = full.split(/\s*[|｜·–—:：_]\s*|\s+-\s+/)[0].slice(0, 12), text = pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i).slice(0, 48);
  say(`\n网页：${full}`);
  title = await ask(`频道叫什么名字？越短越好，直接回车用“${title}”：`, title);
  text = await ask(`一句话介绍${text ? `，直接回车用“${text}”` : "，可以直接回车跳过"}：`, text);
  const channels = json("src/channels.json");
  let id = slug;
  for (let n = 2; channels.some(c => c.id === id) || fs.existsSync(path.join(ROOT, "public/works", id)); n++) id = `${slug}-${n}`;
  return { kind: "page", from, files, index, id, title, text, note: `${files.length} 个文件，${(files.reduce((s, f) => s + fs.statSync(path.join(from, f)).size, 0) / 1e6).toFixed(1)} MB` };
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".wasm": "application/wasm" };

/** 打开网页，慢慢滚到下面再回来，录成 21:9 的预告；没有 Chrome 或 ffmpeg 时返回 false */
async function record(id) {
  const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find(f => fs.existsSync(f));
  if (!chrome) return false;
  const pub = path.join(ROOT, "public"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clip-")), wait = ms => new Promise(r => setTimeout(r, ms));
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
    await wait(3500);
    await send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 810 });
    await send("Runtime.evaluate", { awaitPromise: true, expression: `new Promise(done => {
      const el = document.scrollingElement, far = Math.min(1500, el.scrollHeight - innerHeight), T = 9000, t0 = performance.now();
      const step = () => { const k = Math.min(1, (performance.now() - t0) / T), s = (1 - Math.cos(k * 2 * Math.PI)) / 2; if (far > 40) el.scrollTo(0, far * s); k < 1 ? requestAnimationFrame(step) : done(); };
      step(); })` });
    await send("Page.stopScreencast");
    if (!frames.length) return false;
    const { default: sharp } = await import("sharp"), out = path.join(ROOT, "public/clips", id);
    await sharp(frames[Math.floor(frames.length * .3)][0]).resize(1280, 540, { fit: "cover" }).webp({ quality: 80 }).toFile(out + ".webp");
    const end = frames[0][1] + 9, list = frames.map(([f, t], i) => `file '${f.replace(/\\/g, "/")}'\nduration ${Math.max(.001, (frames[i + 1]?.[1] ?? Math.max(end, t + .04)) - t).toFixed(4)}`).join("\n") + `\nfile '${frames.at(-1)[0].replace(/\\/g, "/")}'\n`;
    fs.writeFileSync(path.join(tmp, "list.txt"), list);
    for (const crf of [24, 29, 34]) {
      const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"), "-vf", "fps=30,scale=1280:540:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", String(crf), "-movflags", "+faststart", "-an", out + ".mp4"]);
      if (r.error || r.status) return "cover";                          // 没有 ffmpeg 就只用封面
      if (fs.statSync(out + ".mp4").size < 1.8e6) break;
    }
    return true;
  } catch (e) { say("预告没录成：" + e.message); return false; } finally {
    ws?.close();
    child.kill();
    server.close();
    await wait(400);
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function addPage(p) {
  const to = path.join(ROOT, "public/works", p.id);
  for (const f of p.files) {
    const t = path.join(to, f === p.index ? "index.html" : f);
    fs.mkdirSync(path.dirname(t), { recursive: true });
    fs.copyFileSync(path.join(p.from, f), t);
  }
  say(`正在给“${p.title}”录预告……`);
  const clip = await record(p.id), channels = json("src/channels.json"), at = channels.findIndex(c => c.screen === "idle");
  const c = { id: p.id, title: p.title, text: p.text, href: `works/${p.id}/`, action: `打开${p.title}`, screen: "clip", clip: `clips/${p.id}`, holo: `clips/${p.id}` };
  channels.splice(at < 0 ? channels.length : at, 0, c);
  save("src/channels.json", channels);
  if (!clip) say(`没有预告画面。可以自己放 public/clips/${p.id}.webp（1280x540），有视频再放同名 .mp4。`);
  return [`public/works/${p.id}`, "src/channels.json", ...["mp4", "webp"].map(x => `public/clips/${p.id}.${x}`).filter(f => fs.existsSync(path.join(ROOT, f)))];
}

// ---- 右键“发送到”
function menu(on) {
  const link = path.join(process.env.APPDATA, "Microsoft/Windows/SendTo/放到个人网站.lnk"), plain = path.join(os.tmpdir(), "add-to-site.lnk"); // 建快捷方式的接口认不全中文，先用英文名建好再改名
  if (!on) { fs.rmSync(link, { force: true }); say("已从“发送到”里去掉。"); return; }
  const q = s => `'${s.replace(/'/g, "''")}'`, script = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${q(plain)});$s.TargetPath=${q(process.execPath)};$s.Arguments=${q(`"${path.join(ROOT, "tools", "add.mjs")}"`)};$s.WorkingDirectory=${q(ROOT)};$s.IconLocation=${q(path.join(ROOT, "public", "favicon.ico"))};$s.Save()`;
  execFileSync("powershell", ["-NoProfile", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { stdio: "ignore" });
  fs.copyFileSync(plain, link);
  fs.rmSync(plain, { force: true });
  say("好了：选中图片、html 文件或网页文件夹，右键，发送到，放到个人网站。");
}

async function publish(paths, message) {
  git("add", "--", ...paths);
  git("commit", "-m", message, "--", ...paths);
  say("正在上传……");
  for (let i = 0; ; i++) {
    try { git("pull", "--rebase", "--autostash", "--quiet"); git("push", "--quiet"); return; } catch (e) {
      if (i === 2) stop(`没传上去：${String(e.stderr || e.message).trim().split("\n").at(-1)}\n东西已经提交在本地，网络好了在 ${ROOT} 里运行 git push 就行。`);
      await new Promise(r => setTimeout(r, 2500));
    }
  }
}

async function online(url) {
  let proxy = "";
  try { proxy = git("config", "--get", "http.proxy").trim(); } catch { /* 没设代理 */ }
  process.stdout.write("等网站更新");
  for (const t = Date.now(); Date.now() - t < 240000;) {
    const code = spawnSync("curl", ["-sI", "-m", "10", "-o", os.devNull, "-w", "%{http_code}", ...(proxy ? ["-x", proxy] : []), `${url}?${Date.now()}`], { encoding: "utf8" }).stdout;
    if (code === "200") { say("\n已经上线。"); return; }
    process.stdout.write(".");
    await new Promise(r => setTimeout(r, 5000));
  }
  say("\n还没更新好，过几分钟再打开看看。");
}

async function main() {
  const k = args.indexOf("--menu");
  if (k >= 0) { menu(args[k + 1] !== "off"); return; }
  const inputs = args.filter(a => !a.startsWith("--")).map(a => path.resolve(a));
  if (!inputs.length) stop("把图片、html 文件或网页文件夹的路径写在后面，比如：node tools/add.mjs 照片.jpg");
  const plans = [];
  for (const f of inputs) {
    const ext = path.extname(f).toLowerCase();
    if (!fs.existsSync(f)) say(`找不到 ${f}`);
    else if (fs.statSync(f).isDirectory()) { if (fs.existsSync(path.join(f, "index.html"))) plans.push(await planPage(f)); else say(`跳过 ${path.basename(f)}：文件夹里没有 index.html`); }
    else if (IMAGE.has(ext)) { try { plans.push(await planImage(f)); } catch (e) { if (e.message === "stop") throw e; say(`跳过 ${path.basename(f)}：${e.message}`); } }
    else if ([".html", ".htm"].includes(ext)) plans.push(await planPage(f));
    else say(`跳过 ${path.basename(f)}：${[".heic", ".heif"].includes(ext) ? "先转成 JPG 或 PNG" : "不是图片也不是网页"}`);
  }
  const link = p => (p.kind === "page" ? `${SITE}/works/${p.id}/` : `${SITE}/img/${p.name}`), fresh = plans.filter(p => p.kind !== "same");
  say("");
  for (const p of plans) say(p.kind === "same" ? `已经有了  ${link(p)}` : `${p.kind === "page" ? "网页" : "图片"}  ${p.title || p.name}（${p.note}）\n      ${link(p)}`);
  if (fresh.length) {
    if (!flag("--no-push") && tty) await ask("\n发布后谁都能看到；以后就算删掉，仓库历史里也翻得到。\n按回车发布，不发就直接关掉窗口。");
    const paths = [], pics = fresh.filter(p => p.kind === "image"), pages = fresh.filter(p => p.kind === "page");
    if (pics.length) {
      fs.mkdirSync(path.join(ROOT, "public/img"), { recursive: true });
      for (const p of pics) { fs.writeFileSync(path.join(ROOT, "public/img", p.name), p.buf); paths.push(`public/img/${p.name}`); }
      const named = pics.filter(p => p.title);
      if (named.length) { save("src/captions.json", { ...json("src/captions.json"), ...Object.fromEntries(named.map(p => [p.name, p.title])) }); paths.push("src/captions.json"); }
    }
    for (const p of pages) paths.push(...await addPage(p));
    if (flag("--no-push")) say("\n已放进仓库，还没提交。");
    else await publish([...new Set(paths)], `feat: ${[pics.length && `图库加 ${pics.length} 张图`, ...pages.map(p => `加网页《${p.title}》`)].filter(Boolean).join("，")}`);
  }
  if (!plans.length) return;
  const links = plans.map(link).join("\r\n");
  if (windows && tty) { spawnSync("clip", { input: links }); say("\n链接已复制到剪贴板。"); }   // 脚本里自动跑的时候不去动剪贴板
  if (fresh.length && !flag("--no-push")) await online(link(fresh[0]));
}

let code = 0;
try { await main(); } catch (e) { code = 1; if (e.message !== "stop") say("\n出错了：" + (e.stderr || e.message)); }
if (rl) { if (!flag("--menu")) await rl.question("\n按回车关闭。"); rl.close(); }
process.exit(code);

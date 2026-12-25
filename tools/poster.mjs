// 拍开场海报和没有 3D 时用的静态画面：夜里、清晨、白天、傍晚各一套，横的竖的都要。房间重新渲染以后跑一次
// node tools/poster.mjs [夜里|清晨|白天|傍晚 ...]    要有 Chrome 和能跑 3D 的显卡
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createServer } from "vite";

const TIMES = { 夜里: ["", -40, true], 清晨: ["-dawn", 2, false], 白天: ["-day", 35, true], 傍晚: ["-dusk", 3, true] }; // 文件名后缀、太阳多高、过了中午没有
const SHAPES = { wide: [1920, 1080, 1], tall: [500, 1082, 2] };
const wanted = process.argv.slice(2).filter(k => TIMES[k]), list = wanted.length ? wanted : Object.keys(TIMES), sleep = t => new Promise(r => setTimeout(r, t));
const chrome = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find(p => p && fs.existsSync(p));
const server = await (await createServer({ server: { port: 0, strictPort: false }, logLevel: "error" })).listen(), url = `http://127.0.0.1:${server.httpServer.address().port}/`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "poster-"));

/** 开一个浏览器，拍一种画幅。on 为假时锁在没通电的样子（海报），为真时等它亮起来（静态画面） */
async function shoot(shape, on) {
  const [w, h, dpr] = SHAPES[shape], dir = path.join(tmp, shape + on);
  const child = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--hide-scrollbars", "--mute-audio", "--ignore-gpu-blocklist", `--window-size=${w},${h}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const port = await new Promise(r => { let s = ""; child.stderr.on("data", d => { s += d; const k = s.match(/127\.0\.0\.1:(\d+)\//); if (k) r(k[1]); }); });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page"), ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
  await new Promise(r => { ws.onopen = r; });
  ws.onmessage = e => { const d = JSON.parse(e.data); waiting.get(d.id)?.(d.result ?? {}); waiting.delete(d.id); };
  let id = 0;
  const send = (method, params = {}) => new Promise(ok => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async expression => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const until = async (x, ms = 60000) => { for (const t = Date.now(); !(await run(x));) { if (Date.now() - t > ms) throw new Error(`没等到 ${x}`); await sleep(100); } };
  try {
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("been", 1); ${on ? "" : `const t = setInterval(() => { if (window.__stage) { clearInterval(t); Object.defineProperty(__stage, "started", { get: () => false, set() {} }); } }, 5);`}` });
    await send("Page.navigate", { url });
    await until("document.documentElement.classList.contains('live') && ['right', 'back', 'left', 'up', 'down'].every(k => __stage.meshes?.[k]?.userData.ready)"); // 竖着拍看得到天花板和地面，哪一面还没下好，天色就照不上去
    await run("document.head.append(Object.assign(document.createElement('style'), { textContent: 'header, #tools, main, #scrim, #tag, #meow, #poster { display: none !important } #stage { opacity: 1 !important; transition: none !important }' }))");
    for (const k of list) {
      const [suffix, high, pm] = TIMES[k], name = `${on ? "flat" : "poster"}-${shape}${suffix}`;
      await run(`Promise.all([import("/src/sky.js"), import("/src/sun.js")]).then(([a, b]) => { __stage.skyAt = 1e9; __stage.sky = a.sky(b.at(${high}, ${pm})); __stage.daylight(); })`);
      await until("!__stage.lighting && Object.keys(__stage.meshes).every(k => !__stage.sky.lit || __stage.lights[k]?.day)");
      await sleep(on ? 6500 : 4000);
      await until("(t => [1, 2, 3].every(i => (t + i * .37) % 1 > .02 && (t + i * .37) % 1 < .72) && Math.floor(t + .37) % __stage.monitor.tiles[0].art.length === 0)(__stage.time / 3.6)"); // 主页上的图几秒换一张，避开两张叠着的时候；项目那条要停在第一张
      const { data } = await send("Page.captureScreenshot", { format: "png" }), im = sharp(Buffer.from(data, "base64")).removeAlpha(), to = `public/room/${name}`;
      await Promise.all([im.clone().avif({ quality: 58, effort: 6 }).toFile(to + ".avif"), im.clone().webp({ quality: 84, effort: 6 }).toFile(to + ".webp")]);
      console.log(name, Math.round(fs.statSync(to + ".avif").size / 1024), "KB");
    }
  } finally { await Promise.race([send("Browser.close"), sleep(1500)]); child.kill(); }
}

try { for (const shape of Object.keys(SHAPES)) await Promise.all([shoot(shape, false), shoot(shape, true)]); } finally {
  await server.close();
  await sleep(500);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(0);

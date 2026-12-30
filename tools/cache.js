// 本地缓存的打包这一半：给每个文件算好指纹，写成清单，再把 src/sw.js 放到网站最外层。怎么存、怎么取都在 src/sw.js。
// 出了问题要停用：把 ON 改成 false 再发布，来过的人下次打开时，浏览器会把存的东西和它自己都清掉。别直接删 sw.js，那样来过的人还会一直用旧的。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ON = true;
const PAGES = ["/", "/gallery/"], DIRS = ["assets", "room", "neko", "fonts", "clips", "holo", "img", "music", "blackout"];
const SKIP = /\.(m4a|mp3|aac|ogg|opus|wav|flac|mp4|webm|txt)$|(^|[\\/])\./i; // 歌和视频是分段取的，浏览器自己会存
const SLOT = "files-to-be-filled";
const print = buf => crypto.createHash("sha256").update(buf).digest("hex").slice(0, 12);

// 等网页自己下完再装，不抢带宽。第一次来时，把已经下过的东西报给它；二十秒后再报一次，补上后来下完的
const JOIN = `navigator.serviceWorker&&addEventListener("load",()=>setTimeout(async()=>{try{const s=navigator.serviceWorker,first=!s.controller;await s.register("/sw.js");if(!first)return;const tell=async()=>(await s.ready).active.postMessage({list:document.querySelector("meta[name=files]").content,page:location.pathname,urls:performance.getEntriesByType("resource").map(r=>r.name)});await tell();setTimeout(tell,2e4)}catch{}},2e3))`;

const OFF = `addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(Promise.all([caches.delete("site-files"), caches.delete("site-pages"), registration.unregister()])));
`;

export default function cache() {
  let root, out, stamp;
  return {
    name: "local-cache",
    apply: "build",
    configResolved(c) { root = c.root; out = path.resolve(c.root, c.build.outDir); stamp = JSON.parse(c.define.__ROOM__); }, // room 下的网址带着 tools/fresh.js 加的指纹
    transformIndexHtml: () => (ON ? [{ tag: "meta", attrs: { name: "files", content: SLOT }, injectTo: "head" }, { tag: "script", children: JOIN, injectTo: "body" }] : []),
    // 等别的插件都写完，照着真正要发布的那份算
    closeBundle: {
      order: "post",
      sequential: true,
      handler() {
        if (!fs.existsSync(out)) return;
        if (!ON) { fs.writeFileSync(path.join(out, "sw.js"), OFF); return; }
        const list = {}, projects = JSON.parse(fs.readFileSync(path.join(root, "src/projects.json"), "utf8")).flatMap(g => g.items);
        const more = projects.map(p => `/${p.holo}.webp`).filter(f => f.startsWith("/works/") && fs.existsSync(path.join(out, f))); // 投在房间里的全息图，有的放在 works 里
        for (const f of more) list[f] = print(fs.readFileSync(path.join(out, f)));
        for (const dir of DIRS.filter(d => fs.existsSync(path.join(out, d)))) for (const f of fs.readdirSync(path.join(out, dir), { recursive: true }).sort()) {
          const file = path.join(out, dir, f);
          if (!SKIP.test(f) && fs.statSync(file).isFile()) list[`/${dir}/${f.replaceAll("\\", "/")}${dir === "room" ? stamp : ""}`] = print(fs.readFileSync(file));
        }
        const text = JSON.stringify(list), name = `/assets/files-${print(text)}.json`;
        fs.writeFileSync(path.join(out, name), text);
        for (const p of PAGES) { const f = path.join(out, p, "index.html"); fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(SLOT, name)); }
        fs.writeFileSync(path.join(out, "sw.js"), `const PAGES = ${JSON.stringify(PAGES)}, DIRS = ${JSON.stringify(DIRS)}, MORE = ${JSON.stringify(more)};\n${fs.readFileSync(path.join(root, "src/sw.js"), "utf8")}`);
      },
    },
  };
}

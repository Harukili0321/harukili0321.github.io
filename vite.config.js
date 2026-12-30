import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import back from "./tools/back.js";
import cache from "./tools/cache.js";
import fresh, { stamp } from "./tools/fresh.js";
import gallery, { imgSrc, mediaCdn } from "./tools/gallery.js";
import me from "./tools/me.js";
import music from "./tools/music.js";

// 把项目和图库写进 HTML：列表视图用它，搜索引擎和没有脚本的浏览器也读得到。写了 play 的要在屋里玩，没有 3D 的设备上不显示（style.css 的 .indoor）。封面在 /holo/ 下的（图库那一栏），配了 CDN 时打包成 CDN 地址
let cdn = "";
const works = {
  name: "works-list",
  configResolved(cfg) { cdn = cfg.command === "build" ? mediaCdn(cfg.root, cfg.env) : ""; },
  transformIndexHtml(html) {
    const read = f => JSON.parse(fs.readFileSync(`src/${f}.json`, "utf8")), text = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const row = ({ id, play, href = `#projects/${id}`, clip, title }) => `<li${play ? ' class="indoor"' : ""}><a ${/^https?:/.test(href) ? `href="${text(href)}" target="_blank" rel="noopener"` : `href="/${text(href)}"`}><img ${imgSrc(`/${clip}.webp`, cdn)} alt="" loading="lazy" width="640" height="270"><strong>${text(title)}</strong></a></li>`;
    return html.replace("<!--works-->", () => [...read("projects").filter(g => g.items.length).map(g => `<h2>${text(g.title)}</h2><ul>${g.items.map(row).join("")}</ul>`), `<ul>${read("channels").filter(c => c.href).map(row).join("")}</ul>`].join("\n  "));
  },
};

// 开场的脚本不等模块，它也要知道东京现在是白天还是晚上，所以把 src/sun.js 直接写进 HTML
const sun = {
  name: "sun-inline",
  transformIndexHtml: { order: "pre", handler: html => html.replace("/*sun*/", () => `const { high, pm, lit, slant } = (() => { ${fs.readFileSync("src/sun.js", "utf8").replace(/^export /gm, "").replace(/^\/[/*].*$/gm, "").replace(/ +\/\/ .*$/gm, "").replace(/\s*\n\s*/g, " ")} return solar(now()); })();`) },
};

// 3D 主程序是用到才加载的，在 HTML 里先打个招呼，省一次来回
const preload = {
  name: "preload-stage",
  transformIndexHtml: {
    order: "post",
    handler(_, ctx) {
      const stage = ctx.path === "/index.html" && Object.values(ctx.bundle ?? {}).find(f => f.type === "chunk" && f.name === "stage");
      return stage ? [{ tag: "link", attrs: { rel: "modulepreload", crossorigin: true, href: "/" + stage.fileName }, injectTo: "head" }] : [];
    },
  },
};

// IP 测评在另一个仓库里，线上和这里同一个域名；本地预览时去线上取
const proxy = { "/egress-observatory": { target: "https://harukili0321.github.io", changeOrigin: true } };

export default defineConfig({
  plugins: [works, sun, gallery(), music(), back(), me(), preload, fresh(), stamp(), cache()],
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
        gallery: fileURLToPath(new URL("gallery/index.html", import.meta.url)),
      },
    },
  },
  server: { host: "127.0.0.1", port: 5188, strictPort: true, proxy },
  preview: { host: "127.0.0.1", port: 5189, strictPort: true, proxy },
});

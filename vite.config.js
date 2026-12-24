import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import back from "./tools/back.js";
import fresh, { stamp } from "./tools/fresh.js";
import gallery from "./tools/gallery.js";
import music from "./tools/music.js";

// 把频道表里的网页写进 HTML：列表视图用它，搜索引擎和没有脚本的浏览器也读得到
const works = {
  name: "works-list",
  transformIndexHtml(html) {
    const items = JSON.parse(fs.readFileSync("src/channels.json", "utf8")).filter(c => c.href);
    return html.replace("<!--works-->", items.map(c =>
      `<li><a href="/${c.href}"><img src="/${c.clip}.webp" alt="" loading="lazy" width="512" height="384"><strong>${c.title}</strong></a></li>`).join(""));
  },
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

export default defineConfig({
  plugins: [works, gallery(), music(), back(), preload, fresh(), stamp()],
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
  server: { host: "127.0.0.1", port: 5188, strictPort: true },
  preview: { host: "127.0.0.1", port: 5189, strictPort: true },
});

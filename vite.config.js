import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import gallery from "./tools/gallery.js";

// 把频道表里的网页写进 HTML：列表视图用它，搜索引擎和没有脚本的浏览器也读得到
const works = {
  name: "works-list",
  transformIndexHtml(html) {
    const items = JSON.parse(fs.readFileSync("src/channels.json", "utf8")).filter(c => c.href);
    return html.replace("<!--works-->", items.map(c =>
      `<li><a href="/${c.href}"><img src="/${c.clip}.webp" alt="" loading="lazy" width="512" height="384"><div><strong>${c.title}</strong><span>${c.text}</span></div></a></li>`).join(""));
  },
};

export default defineConfig({
  plugins: [works, gallery()],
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

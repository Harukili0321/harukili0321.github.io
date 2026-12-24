// 给 works 里的每个网页加上“回到房间”：只在发布的那份里加，原文件不动
import fs from "node:fs";
import path from "node:path";

export default function back() {
  let root = process.cwd(), out = "dist";
  const inject = (html, url) => {
    const c = JSON.parse(fs.readFileSync(path.join(root, "src/channels.json"), "utf8")).find(c => c.href?.startsWith("works/") && url.startsWith("/" + c.href));
    // channels.json 里写了 back（选择器）的，只在页面处于那个状态时显示，比如只在首页、不在游戏中途
    // 脚本直接写在网页里，不用再等一个文件，网慢时按钮也马上就有
    const tag = `<script data-home="${c ? "/#" + c.id : "/"}"${c?.back ? ` data-when="${c.back.replace(/"/g, "&quot;")}"` : ""}>${fs.readFileSync(path.join(root, "public/back.js"), "utf8")}</script>`, at = html.lastIndexOf("</body>");
    return at < 0 ? html + tag : html.slice(0, at) + tag + html.slice(at);
  };
  return {
    name: "back-button",
    configResolved(c) { root = c.root; out = path.resolve(c.root, c.build.outDir); },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        let url = decodeURIComponent((req.url || "").split("?")[0]);
        if (!url.startsWith("/works/")) return next();
        if (url.endsWith("/")) url += "index.html";
        const file = path.join(root, "public", url);
        if (!url.endsWith(".html") || !file.startsWith(path.join(root, "public")) || !fs.existsSync(file)) return next();
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(inject(fs.readFileSync(file, "utf8"), url));
      });
    },
    closeBundle() {
      const dir = path.join(out, "works");
      if (!fs.existsSync(dir)) return;
      for (const f of fs.readdirSync(dir, { recursive: true })) {
        const file = path.join(dir, f);
        if (/\.html?$/i.test(f) && fs.statSync(file).isFile()) fs.writeFileSync(file, inject(fs.readFileSync(file, "utf8"), "/works/" + f.replaceAll("\\", "/")));
      }
    },
  };
}

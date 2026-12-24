// 本地预览主人看到的样子：npm run dev 以后打开 /me。钥匙从旁边的私密仓库里读，只有开发服务器有这条路，发布的网站里没有
import fs from "node:fs";
import path from "node:path";

export default function me() {
  return {
    name: "me",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = req.url === "/me" && ["..", "../.."].map(d => path.resolve(server.config.root, d, "personal-site-backend/key")).find(f => fs.existsSync(f));
        if (!file) return next();
        res.writeHead(302, { Location: "/#me=" + fs.readFileSync(file, "utf8").trim(), "Cache-Control": "no-store" });
        res.end();
      });
    },
  };
}

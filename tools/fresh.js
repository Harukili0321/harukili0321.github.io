// GitHub 让浏览器把网页存 10 分钟，刚发布的东西会看不到。网站上放一个 build.txt 写着是哪次提交，
// 网页一打开就去对一下，自己是旧的就重新取一次；发布工具也靠它判断上线没有。
// 自己是哪一版记在 window.build：网页开久了，后来才取的文件（停电解谜、在屋里玩的小游戏）可能已经被新版换掉，main.js 靠它认出来
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export default function fresh() {
  const v = process.env.GITHUB_SHA || Date.now().toString(36);
  return {
    name: "fresh",
    apply: "build",
    generateBundle() { this.emitFile({ type: "asset", fileName: "build.txt", source: v }); },
    transformIndexHtml: () => [{
      tag: "script", injectTo: "head",
      children: `window.build="${v}";fetch("/build.txt?"+Date.now(),{cache:"no-store"}).then(r=>r.ok?r.text():"").then(v=>{if(v&&v!==build&&sessionStorage.fresh!==v&&!document.documentElement.classList.contains("live")){sessionStorage.fresh=v;location.reload()}}).catch(()=>{})`,
    }],
  };
}

/** public/room 里的文件名不变，重新渲染以后浏览器可能拿旧图去配新模型。网址后面带上内容的指纹，内容一变就重新取 */
export function stamp() {
  let v = "";
  return {
    name: "room-stamp",
    config({ root = process.cwd() }, { command }) {
      if (command === "build") {
        const dir = path.join(root, "public/room"), sum = crypto.createHash("sha1");
        for (const f of fs.readdirSync(dir, { recursive: true }).sort()) if (fs.statSync(path.join(dir, f)).isFile()) sum.update(fs.readFileSync(path.join(dir, f)));
        v = "?" + sum.digest("hex").slice(0, 8);
      }
      return { define: { __ROOM__: JSON.stringify(v) } };
    },
    transformIndexHtml: { order: "pre", handler: html => html.replaceAll("__ROOM__", v) },
  };
}

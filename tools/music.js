// 歌单：public/music 里的音频文件，加上 src/songs.json 里的歌名、歌手和顺序。封面是同名的 .webp
import fs from "node:fs";
import path from "node:path";

const ID = "virtual:music", AUDIO = /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i;

export default function music() {
  let root = process.cwd();
  const list = () => {
    const dir = path.join(root, "public/music"), files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    let known = [];
    try { known = JSON.parse(fs.readFileSync(path.join(root, "src/songs.json"), "utf8")); } catch { /* 还没有歌单 */ }
    return files.filter(f => AUDIO.test(f)).map(file => {
      const id = file.replace(AUDIO, ""), at = known.findIndex(s => s.file === file), [, a, b] = id.match(/^(.+?)\s+-\s+(.+)$/) ?? [, "", id]; // 没登记的按“歌手 - 歌名”猜
      return { id, at, title: known[at]?.title || b, artist: known[at]?.artist ?? a, url: "/music/" + encodeURIComponent(file), cover: files.includes(id + ".webp") ? `/music/${encodeURIComponent(id)}.webp` : null };
    }).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id, "zh-CN")).map(({ at, ...s }) => s);
  };
  return {
    name: "music",
    configResolved(c) { root = c.root; },
    resolveId(id) { if (id === ID) return "\0" + ID; },
    load(id) { if (id === "\0" + ID) return `export default ${JSON.stringify(list())};`; },
    configureServer(server) {
      const change = f => {
        if (!f.includes(`public${path.sep}music`) && !f.endsWith("songs.json")) return;
        const m = server.moduleGraph.getModuleById("\0" + ID);
        if (m) server.moduleGraph.invalidateModule(m);
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.add([path.join(root, "public/music"), path.join(root, "src/songs.json")]);
      for (const e of ["add", "change", "unlink"]) server.watcher.on(e, change);
    },
  };
}

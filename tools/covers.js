// 找封面：拿歌名、歌手和时长去几个公开曲库里对。三样都对得上才算有把握，只对上歌名的留给人挑
import { execFile, execFileSync } from "node:child_process";

const AGENT = "Mozilla/5.0", BLANK = "UeTuwE7pvjBpypWLudqukA"; // 后面这个是网易云没有封面时用的灰唱片

let proxy;
/** 先直连，不通再走 git 里设的代理 */
async function get(url, { body, referer } = {}) {
  try {
    const r = await fetch(url, { method: body ? "POST" : "GET", body, headers: { "user-agent": AGENT, ...(referer && { referer }), ...(body && { "content-type": "application/json" }) }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) throw new Error(`${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  } catch (e) {
    if (proxy === undefined) try { proxy = execFileSync("git", ["config", "--get", "http.proxy"], { encoding: "utf8", windowsHide: true }).trim(); } catch { proxy = ""; }
    if (!proxy) throw e;
    return new Promise((ok, no) => execFile("curl", ["-sSfL", "-m", "9", "-x", proxy, "-A", AGENT, ...(referer ? ["-e", referer] : []), ...(body ? ["-H", "content-type: application/json", "--data", body] : []), url], { encoding: "buffer", maxBuffer: 1 << 26, windowsHide: true }, (err, out) => (err ? no(err) : ok(out))));
  }
}
const ask = async (...a) => JSON.parse(await get(...a));

// ---- 曲库。art(n) 给出大约 n 像素的封面地址，big 是它最大能给多少
const QQ = "https://y.qq.com/";
const fromQQ = s => ({ title: s.title || s.name, artists: s.singer.map(x => x.name), album: s.album.name, seconds: s.interval, big: 800, art: s.album.mid && (n => `https://y.gtimg.cn/music/photo_new/T002R${n}x${n}M000${s.album.mid}.jpg`) });
const store = s => (/[\u3040-\u30ff]/.test(s) ? "jp" : /[\uac00-\ud7af]/.test(s) ? "kr" : /[\u3400-\u9fff]/.test(s) ? "tw" : "us");
const SITES = [
  async words => (await ask("https://itunes.apple.com/search?" + new URLSearchParams({ term: words, media: "music", entity: "song", limit: 10, country: store(words) }))).results
    .map(s => ({ title: s.trackName, artists: [s.artistName], album: s.collectionName ?? "", seconds: s.trackTimeMillis / 1000, big: 1200, art: s.artworkUrl100 && (n => s.artworkUrl100.replace("100x100bb", `${n}x${n}bb`)) })),
  async words => (await ask("https://music.163.com/api/cloudsearch/pc?" + new URLSearchParams({ s: words, type: 1, limit: 20 }), { referer: "https://music.163.com/" })).result.songs
    .map(s => ({ title: s.name, artists: s.ar.map(a => a.name), album: s.al.name ?? "", seconds: s.dt / 1000, big: 1200, art: s.al.picUrl && !s.al.picUrl.includes(BLANK) && (n => `${s.al.picUrl.replace("http:", "https:")}?param=${n}y${n}`) })),
  async words => (await ask("https://u.y.qq.com/cgi-bin/musicu.fcg", { referer: QQ, body: JSON.stringify({ comm: { ct: 19, cv: 1859, uin: "0" }, req: { method: "DoSearchForQQMusicDesktop", module: "music.search.SearchCgiService", param: { grp: 1, num_per_page: 15, page_num: 1, query: words, search_type: 0 } } }) })).req.data.body.song.list.map(fromQQ),
];
/** QQ 音乐下载的文件名就是歌的编号，能直接查到是哪一首 */
async function byMid(mid) {
  const s = (await ask(`https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=${mid}&tpl=yqq_song_detail&format=json`, { referer: QQ })).data?.[0];
  return s && fromQQ(s);
}

// ---- 对得上吗
const squash = s => s.replace(/[\p{P}\p{S}\s]+/gu, "");
/** 去掉括号里的版本说明、合唱者和标点，只比名字本身 */
const bare = s => { const n = s.normalize("NFKC").toLowerCase(); return squash(n.replace(/[([【].*?[)\]】]/g, " ").replace(/\b(feat|ft)\b.*$/, "")) || squash(n); };
/** 两个名字有多像，0 到 1 */
function like(a, b) {
  a = bare(a); b = bare(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const [s, l] = a.length < b.length ? [a, b] : [b, a], pairs = x => Array.from({ length: x.length - 1 }, (_, i) => x.slice(i, i + 2));
  if (l.includes(s)) return .6 + .4 * s.length / l.length;
  const left = pairs(l);
  let n = 0;
  for (const p of pairs(s)) { const k = left.indexOf(p); if (k >= 0) { n++; left.splice(k, 1); } }
  return 2 * n / Math.max(1, a.length + b.length - 2);
}
const people = s => s.split(/\s*(?:[/&,、，;；+×]|\b(?:feat|ft|vs|with)\b\.?)\s*/i).filter(Boolean);

function judge(q, c, rank) {
  const t = like(q.title, c.title), d = q.seconds && c.seconds ? Math.abs(q.seconds - c.seconds) : null;
  const a = q.artist ? Math.max(0, ...people(q.artist).flatMap(x => c.artists.flatMap(people).map(y => like(x, y)))) : .5;
  const time = d === null ? .5 : d <= .4 ? 1 : d <= 1.6 ? .92 : d <= 4 ? .6 : d <= 12 ? .2 : 0, sum = t * 4 + a * 3 + time * 3;
  return { ...c, t, points: sum + (q.album ? like(q.album, c.album) * .8 : 0) - rank * .03, sure: (t >= .6 && sum >= 7.5) || (t >= .9 && a >= .9) };
}

/** 图缩到 9x8 比明暗，同一张封面在不同曲库里只留一份 */
async function print(sharp, buf) {
  const p = await sharp(buf).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  return Array.from({ length: 64 }, (_, i) => +(p[i + (i >> 3)] > p[i + (i >> 3) + 1]));
}

/** 找封面。返回候选（最像的在前）、第一个有没有把握、是不是一个曲库都没连上 */
export async function find(q) {
  const { default: sharp } = await import("sharp");
  let down = false, found = [];
  const known = q.mid ? await byMid(q.mid).catch(() => null) : null;
  if (known && !q.title) q = { ...q, title: known.title, artist: known.artists.join(" / ") };
  if (q.title) {
    const words = `${q.title.normalize("NFKC").replace(/[([【].*?[)\]】]/g, " ").trim() || q.title} ${people(q.artist ?? "")[0] ?? ""}`.trim(), got = await Promise.allSettled(SITES.map(f => f(words)));
    down = !known && got.every(r => r.status === "rejected");
    found = got.flatMap(r => (r.status === "fulfilled" ? r.value.map((c, i) => judge(q, c, i)) : []));
  }
  if (known) found.push({ ...judge(q, known, 0), t: 1, points: 12, sure: true });
  found = found.filter(c => c.art && c.t >= .5).sort((a, b) => b.points - a.points).slice(0, 14);
  const pics = await Promise.all(found.map(async c => { try { const buf = await get(c.art(300)); return { ...c, small: await sharp(buf).resize(360, 360, { fit: "cover" }).webp({ quality: 84 }).toBuffer(), print: await print(sharp, buf) }; } catch { return null; } }));
  const list = [];
  for (const c of pics.filter(Boolean)) {
    const twin = list.find(o => o.print.reduce((n, v, i) => n + (v !== c.print[i]), 0) <= 7);
    if (twin) { twin.from.push(c); twin.sure ||= c.sure; } else list.push({ title: c.title, artist: c.artists.join(" / "), album: c.album, sure: c.sure, small: c.small, print: c.print, from: [c] });
  }
  return { title: q.title, artist: q.artist, down, list: list.slice(0, 6).map(({ print, from, ...c }) => ({ ...c, full: () => large(from) })) };
}

/** 同一张封面从能给最大的那家取，取不到换下一家 */
async function large(from) {
  for (const c of [...from].sort((a, b) => b.big - a.big)) try { return await get(c.art(c.big)); } catch { /* 换一家 */ }
  throw new Error("封面没下载下来");
}

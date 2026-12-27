// 图库里的图，新的在前。公开的打包时就写好了；主人另外还有仅自己可见的，认出来以后按时间插进来。
// 那些图连名字都锁在 /mine/ 里（tools/mine.js），和 me.bin 用同一把钥匙。来客的浏览器不会去取，取了也打不开
import shared, { mine } from "virtual:gallery";
import { drawer, me } from "./me.js";

export const pictures = [...shared];

/** 名单。浏览器里留着一份，网站上的没换过就不用等网 */
async function list(who) {
  const kept = await drawer("readonly", s => s.get("mine")).catch(() => null);
  let box = kept?.box;
  if (kept?.v !== mine) {
    const fresh = fetch(`/mine/list.bin?${mine}`).then(async r => {
      if (!r.ok) throw new Error(`/mine/list.bin ${r.status}`);
      const box = await r.arrayBuffer();
      drawer("readwrite", s => s.put({ v: mine, box }, "mine")).catch(() => {}); // 不让存，那就下次再取
      return box;
    });
    const slow = new Promise((_, no) => setTimeout(no, box ? 2500 : 6000, new Error("/mine/list.bin 还没取来，这次先不等了"))); // 图挂好了才进屋，不能一直等。后台接着取，下次来就有了
    try { box = await Promise.race([fresh, slow]); } catch (e) { if (!box) throw e; console.warn(e); } // 有上次的就先用上次的
  }
  return JSON.parse(new TextDecoder().decode(await who.open(box)));
}

/** 等它好了，pictures 里就齐了。来客马上就好 */
export const ready = me.then(async who => {
  if (!who.owner || !mine) return;
  for (const p of (await list(who)).reverse()) {
    const i = pictures.findIndex(q => q.at <= p.at);
    pictures.splice(i < 0 ? pictures.length : i, 0, { ...p, mine: true });
  }
}).catch(e => console.warn(e));

/** 是不是锁着的文件 */
export const locked = path => typeof path === "string" && path.startsWith("/mine/");

/** 取来一个锁着的文件，开了锁还给你 */
export async function unlock(path, init) {
  const [{ open }, r] = await Promise.all([me, fetch(path, init)]), kind = path.split(".").at(-2);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return new Blob([await open(await r.arrayBuffer())], { type: `image/${kind === "jpg" ? "jpeg" : kind}` });
}

const got = new Map();
/** 开了锁的图片地址，只在这一页里有效，给 <img> 用。同一个文件只取一次 */
export function address(path) {
  if (!got.has(path)) {
    const url = unlock(path).then(b => URL.createObjectURL(b));
    got.set(path, url);
    url.catch(() => got.delete(path)); // 没取成的，下回再试
  }
  return got.get(path);
}

/** 下载仅自己可见的原图：先开锁再存 */
export async function save(p) { Object.assign(document.createElement("a"), { href: await address(p.url), download: p.file }).click(); }

// 网站外面的两样东西：图片和歌走的 CDN（CloudFront），访客数、点赞和留言的接口（Lambda Function URL）。
// 填上下面两个地址就接上了，空着就和以前一样：图和歌从本站取，留言板不出现，也不发任何请求。
// 也可以用环境变量 VITE_MEDIA_CDN、VITE_API_BASE 覆盖（比如 .env.local）。
import { address, locked, unlock } from "./pictures.js";

// 这两行的写法别改：tools/gallery.js 打包时会照着读 CDN 那一行，把图库页的缩略图直接写成 CDN 地址
const CDN = "";   // 例如 "https://dxxxxxxxxxxxxx.cloudfront.net"
const API = "https://3jy5j74ddzn4ujzb7qiq2zpoqi0etgwb.lambda-url.ap-southeast-2.on.aws";

const env = import.meta.env;
export const MEDIA_CDN = (env.VITE_MEDIA_CDN || CDN).replace(/\/+$/, "");
/** 在本机看（开发版、打包后的预览）时不连真的后端，不然自己每开一次网页都会算进访客数；要连就设 VITE_API_BASE */
const HERE = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const API_BASE = (env.VITE_API_BASE || (HERE ? "" : API)).replace(/\/+$/, "");

/** 本地开发时照旧从本站取，免得改了图还要等 CDN；VITE_MEDIA_CDN_DEV=1 时开发版也走 CDN */
const ON = !!MEDIA_CDN && (!env.DEV || env.VITE_MEDIA_CDN_DEV === "1");
const MEDIA = /^\/(img|holo|music)\//;

// CDN 连着失败几次就当它今天不行，后面的直接从本站取，不再每张图先等一次失败
let missed = 0;
const down = () => missed >= 3 || !!globalThis.mediaDown;
const miss = () => { missed++; };

/** 图片、抠图、歌和封面的地址：配了 CDN 就换成 CDN 上的同一个路径，别的原样返回 */
export const mediaUrl = path => (ON && !down() && typeof path === "string" && MEDIA.test(path) ? MEDIA_CDN + path : path);
/** 是不是 CDN 上的地址 */
export const fromCdn = url => ON && typeof url === "string" && url.startsWith(MEDIA_CDN + "/");
/** CDN 地址换回本站的路径 */
export const local = url => (fromCdn(url) ? url.slice(MEDIA_CDN.length) : url);

/**
 * 给 <img> 设上图，CDN 没取到就换回本站再取一次。返回的元素多一个 ready：图到了就 resolve，两边都没取到才 reject。
 * cors：要画进画布、传给显卡的图，走 CDN 时得带上 crossOrigin，不然画布会被“污染”。只是摆在网页上看的不用带，
 * 带不带要和同一张图别处的 <img> 一致，浏览器才会用缓存里的那份，不会再下一遍。
 * 仅自己可见的图（/mine/）先开锁，不走 CDN
 */
export function media(el, path, cors = true) {
  const url = mediaUrl(path);
  el.ready = new Promise((ok, no) => {
    el.addEventListener("load", () => ok(el));
    el.addEventListener("error", () => {
      if (fromCdn(el.src)) { miss(); el.src = path; return; }
      no(new Error(`${path} 没取到`));
    });
    if (locked(path)) address(path).then(u => { el.src = u; }, no);
  });
  el.ready.catch(() => {}); // 没人等的时候也别在控制台报红字
  if (locked(path)) return el;
  if (url !== path && cors) el.crossOrigin = "anonymous";
  el.src = url;
  return el;
}

/** 反复换图的 <img>（图库页的大图）：每次换都重新挂上回退。锁着的要等一下才换上，返回的 Promise 到那时才好 */
export async function swap(el, path) {
  const url = mediaUrl(path);
  el.want = path;
  if (locked(path)) {
    el.onerror = null;
    const u = await address(path).catch(e => console.warn(e));
    if (el.want !== path) return;                          // 等的时候又翻到别的图了
    if (u) el.src = u; else el.removeAttribute("src");
    return;
  }
  el.onerror = url === path ? null : () => { el.onerror = null; miss(); el.src = path; };
  el.src = url;
}

/** fetch 一个媒体文件：先 CDN，不行再本站 */
export async function fetchMedia(path, init) {
  if (locked(path)) return new Response(await unlock(path, init));
  const url = mediaUrl(path), bad = r => !r.ok || r.headers.get("content-type")?.startsWith("text/html");
  if (url !== path) {
    try { const r = await fetch(url, { ...init, mode: "cors" }); if (!bad(r)) return r; } catch { /* 下面换本站 */ }
    miss();
  }
  const r = await fetch(path, init);
  if (bad(r)) throw new Error(`${path}: ${r.status}`);
  return r;
}

/** CDN 上的歌放不出来时调用：记一次失败，返回本站的地址 */
export const fallback = url => { miss(); return local(url); };

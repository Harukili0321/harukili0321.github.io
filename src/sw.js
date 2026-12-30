// 本地缓存：来过的人再打开网站，图、字体和脚本直接从浏览器里取，不用再等 GitHub。
// tools/cache.js 把它打包成 /sw.js，并在最前面写上归它管的网页（PAGES）、文件夹（DIRS）和另外几张图（MORE）。
//
// 网页本身每次都先问 GitHub 有没有新的，所以发布了马上就能看到。网页里写着它配哪份清单（assets/files-*.json），
// 清单里是每个文件内容的指纹：存的时候指纹对不上就不存，取的时候按指纹取。所以发布了新版，没变的接着用，变了的一定重新下。
// 歌、视频、works 和别的仓库的网页、仅自己可见的图一概不管，和没有它时一样。
const ASK = { cache: "no-cache" }; // GitHub 让浏览器把所有东西存 10 分钟，刚发布时那份是旧的，所以都先问一声
const SLOW = 3000, RELOAD = 12000; // 网上的等这么久还没来，就先用上次存的。刷新是想看新的（tools/fresh.js 发现自己旧了也是刷新），多等一会儿
const LIST = /<meta name="files" content="([^"]+)"/;
const files = caches.open("site-files"), pages = caches.open("site-pages");
const at = print => "/~/" + print, rest = ms => new Promise(r => setTimeout(r, ms));
const short = path => path.replace(/index\.html$/, ""), key = url => { try { return decodeURIComponent(url.pathname) + url.search; } catch { return ""; } };

/** 内容的指纹，和 tools/cache.js 算得一样 */
const print = async buf => [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].slice(0, 6).map(b => b.toString(16).padStart(2, "0")).join("");

/** 取一份清单：网址 → 指纹。它的名字里带着自己的指纹，存过就不用再问。取不到是 null，那些文件照常从网上取 */
async function load(name) {
  const c = await pages, old = await c.match(name);
  if (old) return old.json();
  try {
    const buf = await (await fetch(name)).arrayBuffer();
    if (!name.includes(await print(buf))) return null;
    await c.put(name, new Response(buf));
    return JSON.parse(new TextDecoder().decode(buf));
  } catch { return null; }
}

/** 现在用哪份清单。浏览器会随时把这个脚本停掉再叫醒，所以名字也存着 */
let now = pages.then(c => c.match("/~/now")).then(r => r?.text()).then(name => name && { name, files: load(name) }).catch(() => null);

async function use(name, e) {
  const was = await now;
  if (name === was?.name && (!was || await was.files)) return;
  now = Promise.resolve(name && { name, files: load(name) });
  const c = await pages;
  if (!name) { await c.delete("/~/now"); return; }
  await c.put("/~/now", new Response(name)).catch(() => {});
  e.waitUntil(sweep([name, was?.name]));
}

/** 换了清单：这份和上一份都没提到的删掉。上一份先留着，刚发布的时候旧网页可能还开着 */
async function sweep(names) {
  await (await now)?.files; // 等新的这份存好，下面就不用再下一遍
  const lists = await Promise.all(names.filter(Boolean).map(load));
  if (lists.includes(null)) return;
  const f = await files, p = await pages, used = new Set(lists.flatMap(Object.values).map(at));
  for (const k of await f.keys()) if (!used.has(new URL(k.url).pathname)) await f.delete(k);
  for (const k of await p.keys()) {
    const path = new URL(k.url).pathname, list = PAGES.includes(path) ? LIST.exec(await (await p.match(k)).text())[1] : path;
    if (path !== "/~/now" && !names.includes(list)) await p.delete(k);
  }
}

/** 存一个文件。内容和清单对不上（GitHub 那边还没换成新的）就不存 */
async function keep(mark, r) {
  const buf = await r.arrayBuffer();
  if (await print(buf) !== mark) return;
  await (await files).put(at(mark), new Response(buf, { headers: { "content-type": r.headers.get("content-type") ?? "", "content-length": buf.byteLength } })); // 开机进度要看大小
}

/** 只管房间和图库这两页要的。works 里的网页也用这边的字体，可它们不写配哪份清单，存着的那份旧没旧就说不准 */
const ours = async id => { const who = await clients.get(id); return who && PAGES.includes(short(new URL(who.url).pathname)); };

async function file(e, name) {
  const list = await ours(e.clientId) && await Promise.race([now.then(n => n?.files), rest(SLOW)]), mark = list && list[name];
  if (!mark) return fetch(e.request);
  const hit = await (await files).match(at(mark));
  if (hit) return hit;
  const r = await fetch(e.request, ASK);
  if (r.ok) e.waitUntil(keep(mark, r.clone()).catch(() => {})); // 存不下就算了
  return r;
}

/** 记下这一页，网断了、太慢了就用它。返回它配的清单 */
async function remember(path, r) {
  const html = await r.clone().text(), list = LIST.exec(html)?.[1];
  if (r.ok && list) await (await pages).put(path, new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } })).catch(() => {});
  return list;
}

async function page(e, path) {
  const old = await (await pages).match(path), net = fetch(e.request, ASK).then(async r => [r, await remember(path, r)]);
  e.waitUntil(net.catch(() => {})); // 来晚了也存下，下次打开就是它
  let got = old ? await Promise.race([net.catch(() => null), rest(e.request.cache === "default" ? SLOW : RELOAD)]) : await net;
  if (!got || old && got[0].status >= 500) got = [old, LIST.exec(await old.clone().text())[1]];
  await use(got[1], e);
  return got[0];
}

addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(clients.claim()));

addEventListener("fetch", e => {
  const r = e.request, url = new URL(r.url), path = short(url.pathname);
  const back = () => fetch(r); // 存东西的地方坏了、满了，也不能连累网页：照常从网上取
  if (r.method !== "GET" || url.origin !== location.origin || r.headers.has("range") || r.cache === "no-store") return;
  if (r.mode === "navigate") { if (PAGES.includes(path)) e.respondWith(page(e, path).catch(back)); }
  else if (DIRS.includes(path.split("/")[1]) || MORE.includes(path)) e.respondWith(file(e, key(url)).catch(back));
});

// 第一次来的时候网页比这里先开。它把下过的东西报过来，从浏览器自己的缓存里抄一份，不再下载
addEventListener("message", e => e.waitUntil((async () => {
  const { list: name, page: path, urls } = e.data;
  if (!await now) await use(name, e);
  const list = await (await now)?.files, f = await files;
  if (!list) return;
  await fetch(path, { cache: "force-cache" }).then(r => remember(short(path), r)).catch(() => {});
  for (const u of urls) {
    const url = new URL(u), mark = url.origin === location.origin && list[key(url)];
    if (!mark || await f.match(at(mark))) continue;
    await fetch(u, { cache: "only-if-cached", mode: "same-origin" }).then(r => r.ok && keep(mark, r)).catch(() => {});
  }
})()));

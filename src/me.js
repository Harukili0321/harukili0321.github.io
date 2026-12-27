// 来的是不是主人。GitHub Pages 只能放文件，跑不了登录程序，所以靠一把钥匙：
// /me.bin 是上了锁的盒子，里面是猫娘只对主人说的话。浏览器里有钥匙、打得开，来的就是主人；来客没有钥匙，连盒子都不下载。
// 钥匙、台词原文和上锁的工具在私密仓库 personal-site-backend，这里一样也没有。
//   /#me=钥匙   这台设备从此认得主人
//   /#me=off    忘掉
//   /?guest     主人想看看来客看到的样子

/** 主人的浏览器里存三样：钥匙（存成拿不出来的那种，网页能用它开锁，读不到它本身），上次的盒子，仅自己可见的图的名单（pictures.js） */
export const drawer = (mode, use) => new Promise((ok, no) => {
  const q = indexedDB.open("me", 1);
  q.onupgradeneeded = () => q.result.createObjectStore("key");
  q.onerror = () => no(q.error);
  q.onsuccess = () => {
    const db = q.result, t = db.transaction("key", mode), r = use(t.objectStore("key"));
    t.oncomplete = () => { db.close(); ok(r?.result); };
    t.onabort = () => { db.close(); no(t.error); };
  };
});

/** 开锁，钥匙不对就报错 */
const decrypt = (key, box) => crypto.subtle.decrypt({ name: "AES-GCM", iv: box.slice(0, 12) }, key, box.slice(12));

/** 打开盒子：台词，和台词用到的字 */
async function unlock(key, box) {
  const { words, font, range } = JSON.parse(new TextDecoder().decode(await decrypt(key, box)));
  document.fonts.add(new FontFace("HK Display", Uint8Array.from(atob(font), c => c.charCodeAt(0)), { unicodeRange: range }));
  return words;
}

/** 取网站上现在的盒子，打得开就连钥匙一起存好。和手上那个一样就不用动（每次上锁，开头 12 字节都不同） */
async function latest(key, old) {
  const r = await fetch("/me.bin", { cache: "no-cache" });
  if (!r.ok) throw new Error(`/me.bin ${r.status}`);
  const box = await r.arrayBuffer(), mark = b => String(new Uint8Array(b, 0, 12));
  if (old && mark(old) === mark(box)) return null;
  const words = await unlock(key, box);
  try { await drawer("readwrite", s => { s.put(key, "me"); s.put(box, "box"); }); localStorage.setItem("me", 1); } catch { /* 不让存，那就只认这一次 */ }
  return words;
}

async function ask(code) {
  if (code === "off") { for (const k of ["me", "neko"]) localStorage.removeItem(k); indexedDB.deleteDatabase("me"); return { owner: false }; }
  if (/[?&]guest\b/.test(location.search) || !code && !localStorage.getItem("me")) return { owner: false }; // 来客到这里就完了，什么也不下载、不存
  const key = code ? await crypto.subtle.importKey("raw", Uint8Array.from(code.match(/../g) ?? [], h => parseInt(h, 16)), "AES-GCM", false, ["decrypt"]) : await drawer("readonly", s => s.get("me"));
  if (!key) return { owner: false };
  const open = box => decrypt(key, box), old = !code && await drawer("readonly", s => s.get("box"));
  if (!old) return { owner: true, words: await latest(key), open };
  // 认得的设备先用上次留下的，不等网：房间一两秒就开了，等网的话她会先把主人当成来客。新台词到了再换上；钥匙换过就把旧盒子扔掉，下次来得重新认
  const words = await unlock(key, old);
  latest(key, old).then(now => Object.assign(words, now), e => { if (e.name === "OperationError") drawer("readwrite", s => s.delete("box")); });
  return { owner: true, words, open };
}

/** 主人是 { owner: true, words, open }，open 能打开用同一把钥匙锁的文件；来客是 { owner: false }；带着钥匙却打不开，另有 wrong: true（钥匙换过了，或者链接抄错了） */
export const me = ask(/^#me=(\w+)$/.exec(location.hash)?.[1])
  .catch(e => { console.warn(e); return { owner: false, wrong: e.name === "OperationError" || e.name === "DataError" }; })
  .finally(() => { if (location.hash.startsWith("#me=")) history.replaceState(null, "", location.pathname + location.search); }); // 别把钥匙留在地址栏里。要等存好了再抹：网站刚更新过的话，页面会自己刷新一次（tools/fresh.js）

// 网站已经开着，又在同一个标签页里打开了认主人的链接：只有 # 后面变了，浏览器不会重新加载，得自己来
for (const type of ["popstate", "hashchange"]) addEventListener(type, e => { if (location.hash.startsWith("#me=")) { e.stopImmediatePropagation(); location.reload(); } });

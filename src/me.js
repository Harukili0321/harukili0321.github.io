// 来的是不是主人。GitHub Pages 只能放文件，跑不了登录程序，所以靠一把钥匙：
// /me.bin 是上了锁的盒子，里面是猫娘只对主人说的话。浏览器里有钥匙、打得开，来的就是主人；来客没有钥匙，连盒子都不下载。
// 钥匙、台词原文和上锁的工具在私密仓库 personal-site-backend，这里一样也没有。
//   /#me=钥匙   这台设备从此认得主人
//   /#me=off    忘掉
//   /?guest     主人想看看来客看到的样子

/** 钥匙存成浏览器里拿不出来的那种：网页能用它开锁，读不到它本身 */
const drawer = (mode, use) => new Promise((ok, no) => {
  const q = indexedDB.open("me", 1);
  q.onupgradeneeded = () => q.result.createObjectStore("key");
  q.onerror = () => no(q.error);
  q.onsuccess = () => {
    const db = q.result, t = db.transaction("key", mode), r = use(t.objectStore("key"));
    t.oncomplete = () => { db.close(); ok(r.result); };
    t.onabort = () => { db.close(); no(t.error); };
  };
});

async function ask(code) {
  if (code === "off") { for (const k of ["me", "neko"]) localStorage.removeItem(k); indexedDB.deleteDatabase("me"); return { owner: false }; }
  if (/[?&]guest\b/.test(location.search) || !code && !localStorage.getItem("me")) return { owner: false }; // 来客到这里就完了，什么也不下载、不存
  const key = code ? await crypto.subtle.importKey("raw", Uint8Array.from(code.match(/../g) ?? [], h => parseInt(h, 16)), "AES-GCM", false, ["decrypt"]) : await drawer("readonly", s => s.get("me"));
  if (!key) return { owner: false };
  const r = await fetch("/me.bin", { cache: "no-cache" });
  if (!r.ok) throw new Error(`/me.bin ${r.status}`);
  const box = await r.arrayBuffer(), { words, font, range } = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.slice(0, 12) }, key, box.slice(12))));
  if (code) try { await drawer("readwrite", s => s.put(key, "me")); localStorage.setItem("me", 1); } catch { /* 不让存，那就只认这一次 */ }
  document.fonts.add(new FontFace("HK Display", Uint8Array.from(atob(font), c => c.charCodeAt(0)), { unicodeRange: range })); // 台词用到的字
  return { owner: true, words };
}

/** 主人是 { owner: true, words }，来客是 { owner: false }；带着钥匙却打不开，另有 wrong: true（钥匙换过了，或者链接抄错了） */
export const me = ask(/^#me=(\w+)$/.exec(location.hash)?.[1])
  .catch(e => { console.warn(e); return { owner: false, wrong: e.name === "OperationError" || e.name === "DataError" }; })
  .finally(() => { if (location.hash.startsWith("#me=")) history.replaceState(null, "", location.pathname + location.search); }); // 别把钥匙留在地址栏里。要等存好了再抹：网站刚更新过的话，页面会自己刷新一次（tools/fresh.js）

// 网站已经开着，又在同一个标签页里打开了认主人的链接：只有 # 后面变了，浏览器不会重新加载，得自己来
for (const type of ["popstate", "hashchange"]) addEventListener(type, e => { if (location.hash.startsWith("#me=")) { e.stopImmediatePropagation(); location.reload(); } });

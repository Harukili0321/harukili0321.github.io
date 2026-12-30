// 留言板：访客数、点赞和留言，后端是 AWS Lambda（Function URL）+ DynamoDB，地址在 src/aws.js。
// 进屋以后在后台先取好（main.js），点右上角“留言”时马上就能摊开。留言的名字和正文一律用 textContent 写进页面
import "./guestbook.css";
import { API_BASE } from "./aws.js";

const PAGE = 30, WAIT = 15;   // 一次取几条；两条留言之间要隔几秒（和后端一致）
const memo = (kind, k, v) => { try { const s = kind === "session" ? sessionStorage : localStorage; return v === undefined ? s.getItem(k) : s.setItem(k, v); } catch { return null; } }; // 不让存就只记到关掉网页

// ---- 接口
/** 后端回的错误：status 是 HTTP 状态码，0 是没连上 */
class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }

async function call(method, path, body) {
  let r;
  try {
    r = await fetch(API_BASE + path, {
      method,
      // 写成 text/plain 是“简单请求”，浏览器不用先发一次 OPTIONS 预检，走代理时省一个来回。Lambda 不看 content-type，照样按 JSON 读
      ...(body ? { headers: { "content-type": "text/plain;charset=UTF-8" }, body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    });
  } catch { throw new Fail(0, "没连上"); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(r.status, data.error || String(r.status));
  return data;
}

/** 预览用的假后端：网址加 ?demo-guestbook，或者本地开发还没填接口地址时。数据只在内存里，刷新就没了 */
function mock() {
  const now = Date.now(), H = 3600e3;
  const said = [["路过的猫", "房间好好看，雨声好治愈"], ["小雨", "第一次来，原地转了一整圈"], ["访客", "书架上的书居然都能抽出来"], ["Neko", "猫娘好可爱！摸了好几下头"], ["夜猫子", "半夜来听歌"], ["访客", "礼物盒抽到了大吉"]];
  const list = [...Array(36)].map((_, i) => { const [name, text] = said[i % said.length]; return { id: String(now - i * 7 * H), name, text, at: now - (i * 7 + 1) * H }; });
  const s = { visits: 2333, likes: 128, last: 0 }, nap = () => new Promise(r => setTimeout(r, 260 + Math.random() * 300));
  return async (method, path, body) => {
    await nap();
    const [where, query] = path.split("?"), q = new URLSearchParams(query), stats = () => ({ visits: s.visits, likes: s.likes, messages: list.length });
    if (where === "/stats") return stats();
    if (where === "/visit") { s.visits++; return { ...stats(), counted: true }; }
    if (where === "/like") return { ok: true, target: "site", likes: ++s.likes };
    if (method === "GET") { const from = +q.get("cursor") || 0, to = from + (+q.get("limit") || PAGE); return { items: list.slice(from, to), nextCursor: to < list.length ? String(to) : null }; }
    if (Date.now() - s.last < WAIT * 1000) throw new Fail(429, "发言太快了");
    s.last = Date.now();
    const item = { id: String(s.last), name: body.name.trim().slice(0, 20) || "访客", text: body.text.trim().slice(0, 200), at: s.last };
    list.unshift(item);
    return { ok: true, item };
  };
}

let api = call;
const stats = { visits: null, likes: null, messages: null };
let liked = memo("local", "liked") === "1";
const feed = { items: [], next: null, got: null, done: false };   // got：取第一页的那个 Promise；done：第一页到了

const fill = s => { for (const k of Object.keys(stats)) if (Number.isFinite(s?.[k])) stats[k] = s[k]; ui?.count(); };
const first = () => (feed.got ??= api("GET", `/messages?limit=${PAGE}`).then(r => { feed.items = r.items || []; feed.next = r.nextCursor || null; feed.done = true; ui?.list(); }, e => { feed.got = null; throw e; }));

/** 进屋以后叫一次：同一个会话只报一次到访，顺便把数字和第一页留言取好 */
export function start({ demo = false } = {}) {
  if (demo) api = mock();
  if (!API_BASE && !demo) return;
  const seen = memo("session", "visited") === "1";
  (seen ? api("GET", "/stats") : api("POST", "/visit").then(r => { memo("session", "visited", "1"); return r; })).then(fill, () => {});
  first().catch(() => {});
}

// ---- 界面
const HEART = "M12 20.5 4.2 12.8A4.9 4.9 0 0 1 11.1 5.9L12 6.8l.9-.9a4.9 4.9 0 0 1 6.9 6.9z";
const X = "M5 5l14 14M19 5 5 19";
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const svg = d => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = `<path d="${d}"/>`; return s; };
const num = n => (Number.isFinite(n) ? n.toLocaleString("en-US") : "--");

/** 留言的时间，按东京时间（和屋里的钟一样）：今天只写几点，昨天写“昨天”，今年写月日，往年写年月日 */
function when(at) {
  const t = d => { const x = new Date(d + 9 * 3600e3); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), hm: [x.getUTCHours(), x.getUTCMinutes()].map(v => String(v).padStart(2, "0")).join(":") }; };
  const a = t(at), n = t(Date.now()), y = t(Date.now() - 864e5), same = (p, q) => p.y === q.y && p.m === q.m && p.d === q.d;
  if (same(a, n)) return a.hm;
  if (same(a, y)) return `昨天 ${a.hm}`;
  return a.y === n.y ? `${a.m}月${a.d}日 ${a.hm}` : `${a.y}年${a.m}月${a.d}日`;
}

let ui = null;
function build(done) {
  const shade = el("div", { className: "shade" });
  const close = el("button", { className: "x step", type: "button", ariaLabel: "关闭" }, svg(X));
  const visits = el("b"), likes = el("b"), messages = el("b");
  const like = el("button", { className: "like", type: "button" }, svg(HEART), el("span", { textContent: "点赞" }), likes);
  const name = el("input", { name: "name", maxLength: 20, placeholder: "昵称", autocomplete: "nickname", value: memo("local", "guest-name") || "" });
  const trap = el("input", { name: "website", className: "trap", tabIndex: -1, autocomplete: "off", ariaHidden: "true" }); // 蜜罐：人看不见，机器人会填
  const text = el("textarea", { name: "text", maxLength: 200, rows: 3, placeholder: "说点什么" });
  const send = el("button", { className: "go", type: "submit" }, el("span", { textContent: "发送" }));
  const form = el("form", { className: "write", autocomplete: "off", noValidate: true }, text, el("div", { className: "line" }, name, send), trap);
  const items = el("ol", { className: "msgs" }), more = el("button", { className: "go quiet more", type: "button", textContent: "更多", hidden: true });
  const state = el("p", { className: "state" }), retry = el("button", { className: "go quiet", type: "button", textContent: "重试", hidden: true });
  const scroll = el("div", { className: "feed" }, items, el("div", { className: "foot" }, state, retry, more));
  const card = el("article", {},
    el("div", { className: "top" }, el("h2", { id: "board-title", textContent: "留言板" }), close),
    el("div", { className: "stats" }, el("p", { className: "visits" }, el("span", { textContent: "访客" }), visits), like, el("p", { className: "count" }, el("span", { textContent: "留言" }), messages)),
    form, scroll);
  const box = el("div", { id: "board", role: "dialog", inert: true }, shade, card);
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "board-title");
  document.body.append(box);

  const row = (m, fresh) => {
    const li = el("li", { className: fresh ? "new" : "" },
      el("p", { className: "who" }, el("b", { textContent: m.name || "访客" }), el("time", { dateTime: new Date(m.at).toISOString(), textContent: when(m.at) })),
      el("p", { className: "text", textContent: m.text }));
    return li;
  };
  const u = {
    box,
    count() {
      visits.textContent = num(stats.visits);
      likes.textContent = num(stats.likes);
      messages.textContent = num(stats.messages);
      like.setAttribute("aria-pressed", liked);
      like.ariaLabel = `点赞 ${num(stats.likes)}`;
    },
    list() {
      items.replaceChildren(...feed.items.map(m => row(m)));
      more.hidden = !feed.next;
      state.textContent = feed.items.length || !feed.done ? "" : "还没有留言";
      retry.hidden = true;
    },
    oops() { state.textContent = "没连上"; retry.hidden = false; more.hidden = true; },
  };

  shade.addEventListener("click", () => done());
  close.addEventListener("click", () => done());
  retry.addEventListener("click", () => { state.textContent = ""; retry.hidden = true; first().catch(() => u.oops()); });

  let paging = false;
  more.addEventListener("click", async () => {
    if (paging || !feed.next) return;
    paging = true;
    more.disabled = true;
    try {
      const r = await api("GET", `/messages?limit=${PAGE}&cursor=${encodeURIComponent(feed.next)}`), known = new Set(feed.items.map(m => m.id));
      const add = (r.items || []).filter(m => !known.has(m.id));
      feed.items.push(...add);
      feed.next = r.nextCursor || null;
      items.append(...add.map(m => row(m)));
      more.hidden = !feed.next;
    } catch { more.textContent = "重试"; setTimeout(() => { more.textContent = "更多"; }, 1600); }
    more.disabled = false;
    paging = false;
  });

  let liking = false;
  like.addEventListener("click", async () => {
    like.classList.remove("pop");
    void like.offsetWidth;
    like.classList.add("pop");
    if (liked || liking) return;   // 一台设备点一次；点过的再点只是跳一下
    liking = liked = true;
    if (Number.isFinite(stats.likes)) stats.likes++;
    u.count();
    try {
      const r = await api("POST", "/like", { target: "site" });
      memo("local", "liked", "1");
      fill({ likes: r.likes });
      dispatchEvent(new CustomEvent("neko", { detail: "like" }));
    } catch {
      liked = false;
      if (Number.isFinite(stats.likes)) stats.likes--;
      u.count();
    }
    liking = false;
  });

  // 发送按钮上的字：平时“发送”，发完或太快了的时候倒数几秒
  const label = send.firstElementChild;
  let wait = 0;
  const hold = (s, said) => {
    clearInterval(wait);
    let left = s;
    send.disabled = true;
    label.textContent = said;
    wait = setInterval(() => {
      left--;
      if (left <= 0) { clearInterval(wait); send.disabled = false; label.textContent = "发送"; } else label.textContent = `${left} 秒`;
    }, 1000);
  };
  const flash = t => { label.textContent = t; send.disabled = true; setTimeout(() => { if (label.textContent === t) { label.textContent = "发送"; send.disabled = false; } }, 1600); };

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const body = { name: name.value.trim(), text: text.value.trim(), website: trap.value };
    if (!body.text) { text.focus(); return; }
    if (send.disabled) return;
    send.disabled = true;
    memo("local", "guest-name", body.name);
    try {
      const { item } = await api("POST", "/messages", body);
      text.value = "";
      feed.items.unshift(item);
      items.prepend(row(item, true));
      state.textContent = "";
      fill({ messages: (stats.messages ?? feed.items.length - 1) + 1 });
      scroll.scrollTop = 0;
      dispatchEvent(new CustomEvent("neko", { detail: "sent" }));
      hold(WAIT, "已发送");
    } catch (err) {
      if (err.status === 429) hold(WAIT, "太快了"); else flash("发送失败");
    }
  });

  u.count();
  if (feed.done) u.list();
  return u;
}

/** 摊开留言板，返回收起来的函数。done：点了关闭或旁边空白处 */
export function open(done) {
  ui ??= build(done);
  const { box } = ui;
  ui.count();
  first().then(() => ui.list(), () => ui.oops());   // 进屋时多半已经取好了
  api("GET", "/stats").then(fill, () => {});      // 摊开的时候把数字刷新一下
  clearTimeout(box.timer);
  box.hidden = false;
  box.inert = false;
  void box.offsetWidth;
  box.classList.add("on");
  box.querySelector(".x").focus({ preventScroll: true, focusVisible: false });
  return () => {
    box.classList.remove("on");
    box.inert = true;
    box.timer = setTimeout(() => { box.hidden = true; }, 420);
  };
}

import "./fonts.css";
import "./style.css";
import pictures from "virtual:gallery";
import channels from "./channels.json";
import { Sound } from "./sound.js";

const $ = id => document.getElementById(id);
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const lite = matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 8) <= 4;
const sound = new Sound();
const GALLERY = channels.findIndex(c => c.id === "gallery"), ORIGIN = "https://harukili0321.github.io";

/** 地址栏：#频道，或者 #gallery/图片 表示投影图库正停在这张 */
function where() {
  const [id, pic] = decodeURIComponent(location.hash.slice(1)).split(/\/(.*)/s);
  return { channel: Math.max(0, channels.findIndex(c => c.id === id)), pic: id === "gallery" && pic ? pictures.findIndex(p => p.id === pic) : -1 };
}
let stage, now = where().channel;

// ---- 换台
function paint() {
  const c = channels[now], first = channels.findIndex(x => x.href);
  $("now-title").textContent = c.title;
  $("now-title").hidden = now === 0; // 主页的名字显示器上已经够大了
  $("now-text").textContent = c.text;
  const go = $("go");
  if (c.href) { go.textContent = c.action; go.href = "/" + c.href; }
  else if (now === 0 && root.classList.contains("flat")) { go.textContent = "看全部网页"; $("now-text").textContent = "这台设备开不了 3D 房间，网页照样能看。"; }
  else if (now === 0) { go.textContent = `换到${channels[first].title}`; go.href = "#" + channels[first].id; }
  else { go.textContent = "回主页"; go.href = "#home"; }
}

let painting;
function tune(to, quick) {
  const step = to - now, i = (to + channels.length) % channels.length;
  if (i === now && !quick) { stage?.look.face(0); return; }
  now = i;
  const c = channels[i];
  stage?.tune(i, quick, step);
  if (!quick) sound.tune(i);
  history.replaceState(null, "", i ? "#" + c.id : location.pathname);
  root.classList.add("tuning");
  clearTimeout(painting);
  painting = setTimeout(() => { paint(); root.classList.remove("tuning"); }, quick ? 0 : 190);
  if (c.href && !document.querySelector(`link[href="/${c.href}"]`)) {
    document.head.append(Object.assign(document.createElement("link"), { rel: "prefetch", href: "/" + c.href }));
  }
}

function open(href) {
  if (!stage || calm) { location.href = href; return; }
  sound.enter();
  root.classList.add("diving");
  stage.enter().then(() => { location.href = href; });
}

const plain = e => !(e.ctrlKey || e.metaKey || e.shiftKey);
$("go").addEventListener("click", e => {
  if (!plain(e) || (now === GALLERY && !stage)) return;
  e.preventDefault();
  const c = channels[now];
  if (now === GALLERY) show(0);
  else if (c.href) open("/" + c.href);
  else if (!stage && now === 0) list(true);
  else tune(now === 0 ? channels.findIndex(x => x.href) : 0);
});
$("prev").addEventListener("click", () => tune(now - 1));
$("next").addEventListener("click", () => tune(now + 1));
$("wall-go").addEventListener("click", e => { if (stage && plain(e)) { e.preventDefault(); show(stage.facing()); } });
$("return").addEventListener("click", () => stage.look.face(0));
$("wall-text").textContent = `一共 ${pictures.length} 张。点一张，它会飞到你面前。`;

// ---- 投影图库：在房间里直接看，不跳页面
let shown = false, pushed = false, shot = -1;
const spot = i => "#gallery/" + encodeURIComponent(pictures[i].id), link = p => ORIGIN + p.url;

function label(i) {
  const p = pictures[shot = i];
  $("show-title").textContent = p.title || p.file;
  $("show-count").textContent = `第 ${i + 1} 张，共 ${pictures.length} 张`;
  $("show-down").href = p.url;
  $("show-down").download = p.file;
  for (const b of document.querySelectorAll(".copied")) b.classList.remove("copied");
  if (shown) history.replaceState(history.state, "", spot(i));
  measure(); // 图名长短不同，操作条高度会变
}

function show(i, push = true) {
  if (!stage || !pictures.length) { location.href = "/gallery/"; return; }
  if (shown) { stage.gallery.go(i); return; }
  shown = true;
  pushed = push;
  if (push) history.pushState({ show: true }, "", spot(i));
  sound.enter();
  root.classList.add("showing");
  $("show").inert = false;
  $("front").inert = $("aside").inert = true;
  stage.gallery.onchange = label;
  label(i);
  stage.showGallery(i);
  $("show-close").focus({ preventScroll: true, focusVisible: false });
}

function hide(sync = true) {
  if (!shown) return;
  shown = false;
  root.classList.remove("showing");
  $("show").inert = true;
  zone(stage.zone);
  stage.hideGallery();
  if (!sync) return;
  if (pushed) history.back(); else history.replaceState(null, "", now ? "#" + channels[now].id : location.pathname);
}

const step = d => { if (pictures.length > 1) { stage.gallery.step(d); sound.click(); } };
$("show-prev").addEventListener("click", () => step(-1));
$("show-next").addEventListener("click", () => step(1));
$("show-close").addEventListener("click", () => hide());

async function copy(text, button) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { // 没有权限或老浏览器：退回老办法
    const t = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    t.style.cssText = "position:fixed;top:-99px";
    document.body.append(t);
    t.select();
    try { ok = document.execCommand("copy"); } catch { /* 下面会把地址直接显示出来 */ }
    t.remove();
    button.focus({ preventScroll: true });
  }
  if (!ok) { prompt("复制下面这行", text); return; }
  button.classList.add("copied");
  $("say").textContent = "已复制";
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { button.classList.remove("copied"); $("say").textContent = ""; }, 1600);
}
$("copy-link").addEventListener("click", e => copy(link(pictures[shot]), e.currentTarget));
$("copy-md").addEventListener("click", e => copy(`![${pictures[shot].title}](${link(pictures[shot])})`, e.currentTarget));

/** 操作条占了画面多高，投影要让开 */
function measure() {
  if (stage) stage.gallery.bar = (innerHeight - $("show").getBoundingClientRect().top) / innerHeight;
}
addEventListener("resize", () => { if (shown) measure(); });

function route() { // 前进、后退、手改地址
  const w = where();
  if (w.pic >= 0) { if (w.pic !== shot || !shown) show(w.pic, false); return; }
  if (shown) hide(false);
  if (w.channel !== now) tune(w.channel);
}

const TURN = { a: ["kx", -1], d: ["kx", 1], w: ["ky", 1], s: ["ky", -1] };
addEventListener("keydown", e => {
  if (root.classList.contains("listing")) { if (e.key === "Escape") list(false); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (shown) {
    if (e.key === "Escape") hide();
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    return;
  }
  const t = TURN[e.key.toLowerCase()];
  if (t && stage) { stage.look[t[0]] = t[1]; return; }
  if (e.key === "Escape") stage?.look.face(0);
  else if (["ArrowRight", "ArrowDown"].includes(e.key)) tune(now + 1);
  else if (["ArrowLeft", "ArrowUp"].includes(e.key)) tune(now - 1);
  else if (/^\d$/.test(e.key) && channels[+e.key]) tune(+e.key);
  else if (e.key === "Enter" && document.activeElement === document.body) $("go").click();
});
const release = e => { const t = TURN[e.key?.toLowerCase()]; if (t && stage) { stage.look[t[0]] = 0; stage.look.settle(); } };
addEventListener("keyup", release);
addEventListener("blur", () => { if (stage) stage.look.kx = stage.look.ky = 0; });

// ---- 列表与声音
let back;
function list(on) {
  root.classList.toggle("listing", on);
  $("list-open").setAttribute("aria-expanded", on);
  for (const e of document.querySelectorAll("header, #tools, main")) e.inert = on;
  if (on) { back = document.activeElement; $("list-close").focus(); } else back?.focus();
}
$("list-open").addEventListener("click", () => list(true));
$("list-close").addEventListener("click", () => list(false));
$("list").addEventListener("click", e => { // 图库在房间里看就好，不用跳页面
  if (stage && plain(e) && e.target.closest('a[href="/gallery/"]')) { e.preventDefault(); list(false); show(0); }
});
$("sound").addEventListener("click", () => {
  sound.toggle();
  $("sound").setAttribute("aria-pressed", sound.on);
  $("sound").textContent = sound.on ? "关声音" : "开声音";
});

// ---- 直接操作画面：拖动转身，点屏幕、玻璃屏、墙上的投影，拧旋钮，滚轮换台；图库打开时拖动和滚轮改成换图
function wire(canvas) {
  const NOTCH = 46;                     // 拧旋钮时每拖这么多像素换一个台
  let hold = null, wheel = 0, rest = 0, settle;
  const act = hit => {
    if (!hit) return;
    if (hit.name === "screen") {
      if (channels[now].screen === "home") { if (hit.channel >= 0) tune(hit.channel); }
      else if (now === GALLERY) show(stage.monitor.pictureAt(hit.uv));
      else if (channels[now].href) $("go").click();
    } else if (hit.name === "dial") tune(now + 1);
    else if (hit.name === "guide" && hit.row >= 0) tune(hit.row);
    else if (hit.name === "card") show(hit.i);
    else if (hit.name === "pc") { stage.recolor(); sound.click(); }
    else if (hit.name === "neon") { stage.neonOn = !stage.neonOn; sound.click(); }
  };
  const point = e => {
    const can = stage.hover(stage.pick(e.clientX, e.clientY));
    canvas.style.cursor = can ? "pointer" : "";
  };

  addEventListener("pointermove", e => {
    if (e.pointerType !== "touch") stage.look.mouse(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    if (hold && e.pointerId === hold.id) {
      const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
      if (!hold.moved && Math.hypot(dx, dy) > 5) {
        hold.moved = true;
        if (hold.mode === "look") stage.look.hold();
        stage.hover(null);
        canvas.style.cursor = "grabbing";
      }
      if (hold.moved && hold.mode === "show") { // 拖过大约半张图的宽度换一张
        const wide = Math.min(innerWidth * .5, innerHeight * .8), d = (e.clientX - hold.px) / wide, t = performance.now();
        stage.gallery.drag(d);
        hold.speed = hold.speed * .6 + d / Math.max(4, t - hold.at) * 1000 * .4;
        hold.at = t;
      } else if (hold.moved && hold.mode === "look") stage.look.drag(e.clientX - hold.px, e.clientY - hold.py, stage.angle * (e.pointerType === "touch" ? 1.2 : 1), performance.now());
      else if (hold.moved && hold.mode === "dial") {
        const d = (dx - dy) / NOTCH, n = Math.round(d);
        if (n !== hold.n) { tune(now + Math.sign(n - hold.n)); hold.n += Math.sign(n - hold.n); }
        stage.twist = (d - hold.n) * Math.PI / 6;
      }
      hold.px = e.clientX; hold.py = e.clientY;
      return;
    }
    if (e.pointerType === "touch") return;
    if (e.target === canvas) point(e); else { canvas.style.cursor = ""; stage.hover(null); }
  });
  canvas.addEventListener("pointerdown", e => {
    if (e.button || hold) return;
    const hit = stage.pick(e.clientX, e.clientY), touch = e.pointerType === "touch";
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, n: 0, moved: false, speed: 0, at: performance.now(), mode: shown ? "show" : hit?.name === "dial" ? "dial" : touch && hit?.name === "screen" ? "swipe" : "look" };
    canvas.setPointerCapture(e.pointerId);
  });
  const end = (e, click) => {
    if (!hold || e.pointerId !== hold.id) return;
    const h = hold, dx = e.clientX - h.x, dy = e.clientY - h.y;
    hold = null;
    stage.twist = 0;
    const hit = stage.pick(e.clientX, e.clientY);
    if (shown) {
      if (h.moved) { if (h.mode === "show") stage.gallery.release(performance.now() - h.at < 90 ? h.speed : 0); }
      else if (click && !hit) hide();
      else if (click && hit.i !== stage.gallery.picked) { stage.gallery.go(hit.i); sound.click(); }
    } else if (!h.moved) { if (click) act(hit); }
    else if (h.mode === "look") stage.look.release(performance.now());
    else if (h.mode === "swipe" && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) tune(now + (dx < 0 ? 1 : -1));
    if (e.pointerType !== "touch") point(e);
  };
  canvas.addEventListener("pointerup", e => end(e, true));
  canvas.addEventListener("pointercancel", e => end(e, false));
  addEventListener("wheel", e => {
    if (root.classList.contains("listing") || e.ctrlKey) return;
    if (shown) {
      if (performance.now() < rest) return;
      wheel += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(wheel) > 50) { step(Math.sign(wheel)); wheel = 0; rest = performance.now() + 300; }
      return;
    }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { // 触控板左右划：转身
      stage.look.push(e.deltaX * .0018);
      clearTimeout(settle);
      settle = setTimeout(() => stage.look.settle(), 180);
      return;
    }
    if (stage.zone !== "front" || performance.now() < rest) return;
    wheel += e.deltaY;
    if (Math.abs(wheel) > 50) { tune(now + Math.sign(wheel)); wheel = 0; rest = performance.now() + 420; }
  }, { passive: true });
}

function zone(z) {
  root.classList.toggle("away", z !== "front");
  root.classList.toggle("wall", z === "wall");
  if (shown) return;
  $("front").inert = z !== "front";
  $("aside").inert = z === "front";
}

function flat() {
  stage = null;
  $("stage").remove();
  root.classList.remove("live");
  root.classList.add("flat");
  $("load").textContent = "";
  for (const e of document.querySelectorAll("#poster source, #poster img")) { // 换成显示器亮着的那张
    const k = e.srcset ? "srcset" : "src";
    e[k] = e[k].replace("poster-", "flat-");
  }
  paint();
}

// ---- 开机
paint();
(async () => {
  try {
    const { Stage } = await import("./stage.js");
    stage = new Stage($("stage"), channels, { calm, lite });
    if (import.meta.env.DEV) window.__stage = stage; // 本地截封面图用，正式构建里没有
    await stage.load(p => { $("load").textContent = `正在开机 ${Math.round(p * 100)}%`; });
    stage.tune(now, true);
    const ms = stage.probe();
    if (ms > 160) throw new Error(`3D 太慢（每帧 ${Math.round(ms)} 毫秒），改用静态画面`);
    stage.onzone = zone;
    stage.run();
    wire($("stage"));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      root.classList.add("live");
      setTimeout(() => {
        stage.started = true;
        stage.loadRest();
        const { pic } = where();
        if (pic >= 0) show(pic, false);
      }, calm ? 0 : 700);
    }));
    addEventListener("popstate", route);
    addEventListener("hashchange", route);
    addEventListener("pageshow", e => { if (e.persisted) { stage.leave(); root.classList.remove("diving"); } });
  } catch (err) { // 没有 WebGL 或加载失败：退回静态画面，网页照样都能打开
    console.warn(err);
    flat();
  }
})();

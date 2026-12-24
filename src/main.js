import "./fonts.css";
import "./style.css";
import pictures from "virtual:gallery";
import all from "./channels.json";
import { Player } from "./player.js";
import { Sound } from "./sound.js";

const $ = id => document.getElementById(id);
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const { lite } = window;
const sound = new Sound(), player = new Player(lite);
const channels = all.filter(c => c.screen !== "music" || player.songs.length), MUSIC = channels.findIndex(c => c.screen === "music"); // 一首歌都没有时不显示音乐频道
const GALLERY = channels.findIndex(c => c.id === "gallery"), ORIGIN = "https://harukili0321.github.io";

/** 地址栏：#频道；#gallery/图片 表示投影图库正停在这张，#music/歌 表示选中这首 */
function where() {
  const [id, pic] = decodeURIComponent(location.hash.slice(1)).split(/\/(.*)/s);
  return { channel: Math.max(0, channels.findIndex(c => c.id === id)), pic: id === "gallery" && pic ? pictures.findIndex(p => p.id === pic) : -1, song: id === "music" && pic ? player.songs.findIndex(s => s.id === pic) : -1 };
}
let stage, now = where().channel;
if (where().song >= 0) player.i = where().song;

// ---- 换台
function paint() {
  const c = channels[now], first = channels.findIndex(x => x.href);
  $("now-title").textContent = now === MUSIC ? player.song.title : c.title;
  $("skip").hidden = now !== MUSIC || player.songs.length < 2;
  $("now-title").hidden = now === 0; // 主页的名字显示器上已经够大了
  root.classList.toggle("titled", now !== 0);
  const go = $("go");
  if (now === MUSIC) { go.textContent = player.playing ? "暂停" : "播放"; go.href = "#music"; }
  else if (c.href) { go.textContent = c.action; go.href = "/" + c.href; }
  else if (now === 0 && root.classList.contains("flat")) go.textContent = "看全部网页";
  else if (now === 0) { go.textContent = `换到${channels[first].title}`; go.href = "#" + channels[first].id; }
  else { go.textContent = "回主页"; go.href = "#home"; }
}

const address = () => (now === MUSIC && player.started ? "#music/" + encodeURIComponent(player.song.id) : now ? "#" + channels[now].id : location.pathname);

let painting;
function tune(to, quick) {
  const step = to - now, i = (to + channels.length) % channels.length;
  if (i === now && !quick) { stage?.look.face(0); return; }
  now = i;
  const c = channels[i];
  stage?.tune(i, quick, step);
  if (!quick) sound.tune(i);
  history.replaceState(null, "", address());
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
  if (now === MUSIC) player.toggle();
  else if (now === GALLERY) show(0);
  else if (c.href) open("/" + c.href);
  else if (!stage && now === 0) list(true);
  else tune(now === 0 ? channels.findIndex(x => x.href) : 0);
});
$("prev").addEventListener("click", () => tune(now - 1));
$("next").addEventListener("click", () => tune(now + 1));
$("wall-go").addEventListener("click", e => { if (stage && plain(e)) { e.preventDefault(); show(stage.facing()); } });
$("return").addEventListener("click", () => { stage.look.face(0); stage.unzoom(); });

// ---- 音乐：换了频道、转了身也接着放，右上角随时能暂停
player.onchange = () => {
  const b = $("song");
  b.hidden = !player.started;
  if (player.started) {
    b.classList.toggle("paused", !player.playing);
    b.setAttribute("aria-label", player.playing ? "暂停" : "播放");
    b.lastElementChild.textContent = player.song.title;
  }
  if (now === MUSIC && !root.classList.contains("tuning")) { paint(); if (!shown) history.replaceState(null, "", address()); }
  if (stage) stage.monitor.dirty = true;
};
$("song").addEventListener("click", () => player.toggle());
$("song-prev").addEventListener("click", () => player.skip(-1));
$("song-next").addEventListener("click", () => player.skip(1));

// ---- 投影图库：在房间里直接看，不跳页面
let shown = false, pushed = false, shot = -1;
const spot = i => "#gallery/" + encodeURIComponent(pictures[i].id), link = p => ORIGIN + p.url;

function label(i) {
  const p = pictures[shot = i];
  $("show-title").textContent = p.title || p.file;
  $("show-down").href = p.url;
  $("show-down").download = p.file;
  for (const b of document.querySelectorAll(".copied")) b.classList.remove("copied");
  if (shown) history.replaceState(history.state, "", spot(i));
  measure(); // 图名长短不同，操作条高度会变
}

function show(i, push = true) {
  if (!stage || !pictures.length) { location.href = "/gallery/"; return; }
  if (shown) { stage.unzoom(); stage.gallery.go(i); return; }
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
  if (pushed) history.back(); else history.replaceState(null, "", address());
}

const step = d => { if (pictures.length > 1) { stage.unzoom(); stage.gallery.step(d); sound.click(); } };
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
  if (w.song >= 0 && w.song !== player.i) player.pick(w.song, player.playing);
  if (w.channel !== now) tune(w.channel);
}

const TURN = { a: ["kx", -1], d: ["kx", 1], w: ["ky", 1], s: ["ky", -1] };
addEventListener("keydown", e => {
  if (root.classList.contains("listing")) { if (e.key === "Escape") list(false); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (shown) {
    if (e.key === "Escape") { if (stage.zoomed) stage.unzoom(); else hide(); }
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    return;
  }
  const t = TURN[e.key.toLowerCase()];
  if (t && stage) { stage.look[t[0]] = t[1]; return; }
  if (e.key === " " && document.activeElement === document.body && (now === MUSIC || player.started)) { player.toggle(); return; }
  if (e.key === "Escape") { stage?.look.face(0); stage?.unzoom(); }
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
  $("sound").textContent = sound.on ? "关雨声" : "开雨声";
});

// ---- 直接操作画面：拖动转身，滚轮和双指缩放，点屏幕、玻璃屏、墙上的投影，拧旋钮；图库打开时拖动改成换图，放大后拖动是挪着看
function wire(canvas) {
  const NOTCH = 46;                     // 拧旋钮时每拖这么多像素换一个台
  let hold = null, pinch = null, settle;
  const fingers = new Map();
  const act = hit => {
    if (!hit) return;
    if (hit.name === "screen") {
      if (channels[now].screen === "home") { if (hit.channel >= 0) tune(hit.channel); }
      else if (now === GALLERY) show(stage.monitor.pictureAt(hit.uv));
      else if (now === MUSIC) {
        const m = stage.monitor.musicAt(hit.uv);
        if (m?.toggle) player.toggle(); else if (m?.seek !== undefined) player.seek(m.seek); else if (m) { if (m.song === player.i && player.started) player.toggle(); else player.pick(m.song); }
      }
      else if (channels[now].href) $("go").click();
    } else if (hit.name === "dial") tune(now + 1);
    else if (hit.name === "guide" && hit.row >= 0) tune(hit.row);
    else if (hit.name === "card") show(hit.i);
    else if (hit.name === "speaker") { stage.look.face(0); if (now !== MUSIC) tune(MUSIC); player.toggle(); }
    else if (hit.name === "pc") { stage.recolor(); sound.click(); }
    else if (hit.name === "neon") { stage.neonOn = !stage.neonOn; sound.click(); }
  };
  const point = e => {
    const can = stage.hover(stage.pick(e.clientX, e.clientY));
    canvas.style.cursor = can ? "pointer" : "";
  };

  const spread = () => { const [[a, b], [c, d]] = [...fingers.values()]; return { d: Math.max(20, Math.hypot(a - c, b - d)), x: (a + c) / 2, y: (b + d) / 2 }; };
  addEventListener("pointermove", e => {
    if (e.pointerType !== "touch") stage.look.mouse(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) {
      const p = spread();
      stage.zoomBy(p.d / pinch.d, p.x, p.y, true);
      if (shown) stage.panBy(p.x - pinch.x, p.y - pinch.y); else stage.look.drag(p.x - pinch.x, p.y - pinch.y, stage.angle, performance.now());
      pinch = p;
      return;
    }
    if (hold && e.pointerId === hold.id) {
      const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
      if (!hold.moved && Math.hypot(dx, dy) > 5) {
        hold.moved = true;
        if (hold.mode === "look") stage.look.hold();
        stage.hover(null);
        canvas.style.cursor = "grabbing";
      }
      if (hold.moved && hold.mode === "show" && stage.zoomed) stage.panBy(e.clientX - hold.px, e.clientY - hold.py);
      else if (hold.moved && hold.mode === "show") { // 拖过大约半张图的宽度换一张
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
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 2) { // 第二根手指放下来：改成双指缩放
        if (!shown) stage.look.hold();
        hold = null;
        pinch = spread();
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (fingers.size > 2) return;
    }
    if (e.button || hold) return;
    const hit = stage.pick(e.clientX, e.clientY), touch = e.pointerType === "touch";
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, n: 0, moved: false, speed: 0, at: performance.now(), mode: shown ? "show" : hit?.name === "dial" ? "dial" : touch && hit?.name === "screen" ? "swipe" : "look" };
    canvas.setPointerCapture(e.pointerId);
  });
  const end = (e, click) => {
    fingers.delete(e.pointerId);
    if (pinch) { if (fingers.size < 2) { pinch = null; if (!shown) stage.look.release(performance.now()); } return; }
    if (!hold || e.pointerId !== hold.id) return;
    const h = hold, dx = e.clientX - h.x, dy = e.clientY - h.y;
    hold = null;
    stage.twist = 0;
    const hit = stage.pick(e.clientX, e.clientY);
    if (shown) {
      if (h.moved) { if (h.mode === "show" && stage.gallery.dragging) stage.gallery.release(performance.now() - h.at < 90 ? h.speed : 0); }
      else if (click && !hit) hide();
      else if (click && hit.i !== stage.gallery.picked) { stage.gallery.go(hit.i); sound.click(); }
    } else if (!h.moved) { if (click) act(hit); }
    else if (h.mode === "look") stage.look.release(performance.now());
    else if (h.mode === "swipe" && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) tune(now + (dx < 0 ? 1 : -1));
    if (e.pointerType !== "touch") point(e);
  };
  canvas.addEventListener("pointerup", e => end(e, true));
  canvas.addEventListener("pointercancel", e => end(e, false));
  canvas.addEventListener("wheel", e => {
    e.preventDefault();                 // 触控板捏合时别把整个网页放大
    const k = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1;
    if (!shown && !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { // 触控板左右划：转身
      stage.look.push(e.deltaX * k * .0018 / stage.zoom);
      clearTimeout(settle);
      settle = setTimeout(() => stage.look.settle(), 180);
    } else stage.zoomBy(Math.exp(-e.deltaY * k * (e.ctrlKey ? .01 : .0017)), e.clientX, e.clientY);
  }, { passive: false });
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
    stage = new Stage($("stage"), channels, { calm, lite, player });
    if (import.meta.env.DEV) Object.assign(window, { __stage: stage, __player: player }); // 本地截封面图用，正式构建里没有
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

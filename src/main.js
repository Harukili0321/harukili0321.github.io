import "./style.css";
import channels from "./channels.json";
import { Sound } from "./sound.js";

const $ = id => document.getElementById(id);
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const lite = matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 8) <= 4;
const sound = new Sound();
let stage, now = Math.max(0, channels.findIndex(c => c.id === location.hash.slice(1)));

// ---- 换台
function paint() {
  const c = channels[now];
  $("now-title").textContent = c.title;
  $("now-text").textContent = c.text;
  const go = $("go");
  if (c.href) { go.textContent = c.action; go.href = "/" + c.href; }
  else if (now === 0) { go.textContent = `换到${channels[1].title}`; go.href = "#" + channels[1].id; }
  else { go.textContent = "回主页"; go.href = "#home"; }
}

let painting;
function tune(i, quick) {
  i = (i + channels.length) % channels.length;
  if (i === now && !quick) return;
  now = i;
  const c = channels[i];
  stage?.tune(i, quick);
  sound.tune(c.holo === "lost");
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

$("go").addEventListener("click", e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const c = channels[now];
  if (c.href) open("/" + c.href); else tune(now === 0 ? 1 : 0);
});
$("prev").addEventListener("click", () => tune(now - 1));
$("next").addEventListener("click", () => tune(now + 1));

addEventListener("keydown", e => {
  if (root.classList.contains("listing")) { if (e.key === "Escape") list(false); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (["ArrowRight", "ArrowDown"].includes(e.key)) tune(now + 1);
  else if (["ArrowLeft", "ArrowUp"].includes(e.key)) tune(now - 1);
  else if (/^\d$/.test(e.key) && channels[+e.key]) tune(+e.key);
  else if (e.key === "Enter" && document.activeElement === document.body) $("go").click();
});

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
$("sound").addEventListener("click", () => {
  sound.toggle();
  $("sound").setAttribute("aria-pressed", sound.on);
  $("sound").textContent = sound.on ? "关声音" : "开声音";
});

// ---- 直接操作画面：点屏幕、拧旋钮、点玻璃屏、滚轮、滑动
function wire(canvas) {
  let down = null, wheel = 0, rest = 0;
  const act = hit => {
    if (!hit) return;
    if (hit.name === "screen") $("go").click();
    else if (hit.name === "knob") tune(now + 1);
    else if (hit.name === "guide" && hit.row >= 0) tune(hit.row);
  };
  addEventListener("pointermove", e => {
    if (!stage) return;
    if (e.pointerType !== "touch") stage.lookAt.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    if (down?.knob) {
      const d = (e.clientX - down.x) - (e.clientY - down.y), n = Math.trunc(d / 46);
      if (n !== down.n) { tune(now + Math.sign(n - down.n)); down.n = n; down.moved = true; }
      return;
    }
    if (down && e.pointerType === "touch") {
      stage.lookAt.set(THREEclamp(down.lx - (e.clientX - down.x) / innerWidth * 2.2), THREEclamp(down.ly + (e.clientY - down.y) / innerHeight * 2.2));
      return;
    }
    if (e.target !== canvas) { canvas.style.cursor = ""; return; }
    const hit = stage.pick(e.clientX, e.clientY), row = hit?.name === "guide" ? hit.row : -1;
    canvas.style.cursor = hit && (hit.name !== "guide" || row >= 0) ? "pointer" : "";
    if (row !== stage.guide.hover) { stage.guide.hover = row; stage.guide.draw(); }
  });
  canvas.addEventListener("pointerdown", e => {
    const hit = stage.pick(e.clientX, e.clientY);
    down = { x: e.clientX, y: e.clientY, t: performance.now(), lx: stage.lookAt.x, ly: stage.lookAt.y, knob: hit?.name === "knob", n: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointerup", e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y, quick = performance.now() - down.t < 420;
    if (!down.moved && Math.hypot(dx, dy) < 9) act(stage.pick(e.clientX, e.clientY));
    else if (!down.knob && e.pointerType === "touch" && quick && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) tune(now + (dx < 0 ? 1 : -1));
    if (e.pointerType === "touch") stage.lookAt.set(0, 0);
    down = null;
  });
  canvas.addEventListener("pointercancel", () => { down = null; });
  addEventListener("wheel", e => {
    if (!stage || root.classList.contains("listing") || performance.now() < rest) return;
    wheel += e.deltaY + e.deltaX;
    if (Math.abs(wheel) > 50) { tune(now + Math.sign(wheel)); wheel = 0; rest = performance.now() + 420; }
  }, { passive: true });
}
const THREEclamp = v => Math.max(-1, Math.min(1, v));

function flat() {
  stage = null;
  $("stage").remove();
  root.classList.remove("live");
  root.classList.add("flat");
  $("load").textContent = "";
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
    stage.run();
    wire($("stage"));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      root.classList.add("live");
      setTimeout(() => { stage.started = true; }, calm ? 0 : 700);
    }));
    addEventListener("hashchange", () => { const i = channels.findIndex(c => c.id === location.hash.slice(1)); if (i >= 0) tune(i); });
    addEventListener("pageshow", e => { if (e.persisted) { stage.leave(); root.classList.remove("diving"); } });
  } catch (err) { // 没有 WebGL 或加载失败：退回静态画面，网页照样都能打开
    console.warn(err);
    flat();
  }
})();

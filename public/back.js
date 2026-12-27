// 每个网页里的“回到房间”。放在影子节点里，和网页自己的样式互不影响
(() => {
  const { home = "/", when } = document.currentScript.dataset, host = document.createElement("div"), root = host.attachShadow({ mode: "open" });
  let room = null; // 从房间里打开的，外面就是那间房
  try { room = window.parent !== window && window.parent.room; } catch { /* 嵌在别的网站里 */ }
  if (window.parent !== window && !room) return;
  host.style.cssText = "all:initial;position:fixed;z-index:2147483647";
  root.innerHTML = `<style>
nav { display: flex; gap: 2px; }
a, button { display: flex; align-items: center; gap: 8px; height: 42px; padding: 0 22px 0 16px; color: #f6f1ff; background: rgb(66 51 142 / .95); font: 21px/1 "HK Display", "MiSans", "PingFang SC", "Microsoft YaHei UI", sans-serif;
  border: 0; cursor: pointer; text-decoration: none; white-space: nowrap; clip-path: polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%); transition: background .15s, color .15s; -webkit-tap-highlight-color: transparent; }
button { width: 50px; padding: 0; justify-content: center; }
[hidden] { display: none; }
a:hover, a:focus-visible, button:hover, button:focus-visible { background: #b9a8ff; color: #120b2e; outline: 0; }
svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.8; stroke-linecap: square; }
@media (max-width: 560px) { a { padding: 0 17px 0 15px; } span { display: none; } }
@media print { nav { display: none; } }
</style><nav><a href="${home}" aria-label="回到房间"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg><span>回到房间</span></a><button type="button" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg></button></nav>`;
  new FontFace("HK Display", "url(/fonts/display.woff2)").load().then(f => document.fonts.add(f)).catch(() => {});

  // 从房间过来的就后退，房间还是离开时的样子；直接打开的就去房间里对应的频道
  const depth = history.length;
  let from = "";
  try { const u = new URL(document.referrer); if (u.origin === location.origin) from = u.pathname; } catch { /* 没有来源 */ }
  root.querySelector("a").addEventListener("click", e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (room) { e.preventDefault(); room.leave(); return; }
    if (from !== "/" || depth < 2 || history.length !== depth) return;
    e.preventDefault();
    history.back();
  });

  // 房间里在放歌：给一个暂停
  if (room) {
    const b = root.querySelector("button"), outside = window.parent, show = () => {
      const { started, playing } = room.player;
      b.hidden = !started;
      b.ariaLabel = playing ? "暂停" : "播放";
      b.querySelector("path").setAttribute("d", playing ? "M8 5v14M16 5v14" : "m8 5 10 7-10 7z");
    };
    b.addEventListener("click", () => room.player.toggle());
    outside.addEventListener("music", show);
    addEventListener("pagehide", () => outside.removeEventListener("music", show));
    show();
  }

  // 左上角要是被网页自己的按钮或文字占着，就换一个角
  const CORNERS = ["top left", "bottom left", "top right", "bottom right"], gap = side => `max(14px, env(safe-area-inset-${side}))`;
  let corner = 0;
  const put = i => { corner = i; for (const s of ["top", "bottom", "left", "right"]) host.style[s] = CORNERS[i].includes(s) ? gap(s) : "auto"; };
  const stays = el => { for (let e = el; e; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true; return false; };
  const busy = () => {
    const r = host.getBoundingClientRect(), passing = corner % 2 && document.documentElement.scrollHeight > innerHeight + 80; // 网页还能往下滚，下面两个角压着的内容一滚就过去了，不算
    host.style.visibility = "hidden";
    let hit = false;
    for (const x of [.08, .5, .92]) for (const y of [.15, .5, .85]) {
      const el = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
      if (!el || el === document.body || el === document.documentElement || passing && !stays(el)) continue;
      if (el.closest("a, button, input, select, textarea, summary, label, [role=button], [onclick]") || (el.getBoundingClientRect().height < 220 && [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()))) hit = true;
    }
    host.style.visibility = "";
    return hit;
  };
  const settle = () => {
    const show = !when || !!document.querySelector(when);
    host.style.display = show ? "" : "none";
    if (!show || !busy()) return;
    const was = corner;
    for (let i = 0; i < CORNERS.length; i++) { put(i); if (!busy()) return; }
    put(was);
  };
  let timer = 0, since = 0;
  const later = () => { // 等网页停下来再量；小游戏每一帧都在动，等不到停，最多拖 320 毫秒
    const now = performance.now();
    if (!timer) since = now;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; settle(); }, Math.max(0, Math.min(160, since + 320 - now)));
  };
  const start = () => {
    document.body.append(host);
    put(0);
    settle();
    new MutationObserver(m => { if (m.some(x => x.target !== host)) later(); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "open", "data-view", "style"] });
    addEventListener("resize", later);
    addEventListener("load", later);
    addEventListener("shown", later); // 从房间里打开的，露面以前量不出角上有没有东西
    new ResizeObserver(later).observe(document.documentElement); // 样式晚到，东西的位置会变
  };
  if (document.body) start(); else addEventListener("DOMContentLoaded", start);
})();

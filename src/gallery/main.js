import "../fonts.css";
import "./style.css";
import { media, swap } from "../aws.js";
import { pictures as items, ready, save } from "../pictures.js";
import { card, hexToRgbTriplet } from "./item.js";

const ORIGIN = "https://harukili0321.github.io";
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA="; // 图还没开锁时先占着位置
const $ = id => document.getElementById(id);

const grid = $("grid");
const back = $("back");
const viewer = $("viewer");
const stage = $("v-stage");
const vProj = $("v-proj");
const vThumb = $("v-thumb");
const vFull = $("v-full");
const vTitle = $("v-title");
const vMine = $("v-mine");
const vName = $("v-name");
const vCopyUrl = $("v-copy-url");
const vCopyMd = $("v-copy-md");
const vDown = $("v-down");
const vPrev = $("v-prev");
const vNext = $("v-next");
const vClose = $("v-close");
const live = $("live");

let indexById = new Map(items.map((item, i) => [item.id, i]));
const decodedUrls = new Map(); // 路径 → 真正取到它的地址（CDN 或本站）
const preloadedUrls = new Set();
const copyTimers = new WeakMap();

let current = -1;
let loadToken = 0;
let viewerOpened = false;
let pushedHistory = false;

// 每回访问只播放一次开机动效
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!calm && !location.hash) {
  let seen = false;
  try { seen = Boolean(sessionStorage.getItem("gallery-lit")); } catch {}
  if (!seen) {
    try { sessionStorage.setItem("gallery-lit", "1"); } catch {}
    document.documentElement.classList.add("boot");
    setTimeout(() => { document.documentElement.classList.remove("boot"); }, 950);
  }
}

function directUrl(item) {
  return ORIGIN + item.url;
}

function markdownText(item) {
  return `![${item.title}](${directUrl(item)})`;
}

function hashFor(item) {
  return "#" + encodeURIComponent(item.id);
}

function idFromHash() {
  const raw = location.hash.slice(1);
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function announce(msg) {
  live.textContent = "";
  requestAnimationFrame(() => { live.textContent = msg; });
}

function flashCopied(btn, msg) {
  clearTimeout(copyTimers.get(btn));
  btn.classList.add("copied");
  announce(msg);
  copyTimers.set(btn, setTimeout(() => { btn.classList.remove("copied"); }, 1600));
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 回退到旧接口
    }
  }
  const prev = document.activeElement;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:-9999px;opacity:0";
  // modal dialog 打开时 body 处于 inert，插到 dialog 内部才能正常选中
  (viewer.open ? viewer : document.body).append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch {}
  ta.remove();
  if (prev instanceof HTMLElement && document.contains(prev)) prev.focus({ preventScroll: true });
  if (ok) return true;
  window.prompt("复制下面的内容", text);
  return false;
}

async function handleCopy(btn, text, label) {
  const ok = await copyText(text);
  if (ok) flashCopied(btn, label);
}

function viewerSrc(item) {
  return item.full || item.url;
}

function preload(index) {
  if (!items.length) return;
  const item = items[(index + items.length) % items.length];
  const src = viewerSrc(item);
  if (preloadedUrls.has(src)) return;
  preloadedUrls.add(src);
  const img = media(new Image(), src, false); // 配了 CDN 先从 CDN 取，不行换本站
  img.ready.then(() => img.decode()).then(() => { decodedUrls.set(src, img.currentSrc || img.src); }).catch(() => {});
}

function resetCopyButton(btn) {
  clearTimeout(copyTimers.get(btn));
  btn.classList.remove("copied");
}

function setViewerBounds(w, h) {
  vProj.style.setProperty("--vr", String(w / h));
  vProj.style.setProperty("--vmax-w", `${Math.round(w * 1.15)}px`);
  vProj.style.setProperty("--vmax-h", `${Math.round(h * 1.15)}px`);
}

function showItem(index) {
  if (!items.length) return;
  current = (index + items.length) % items.length;
  const item = items[current];
  const alt = item.title || "图片";
  const token = ++loadToken;
  const isCut = Boolean(item.cut);

  viewer.style.setProperty("--v-glow", hexToRgbTriplet(item.color));
  vProj.classList.toggle("is-cut", isCut);

  // 抠图优先取网格里已载入的像素尺寸，避免放大超过 1.15x 且不跳动
  let maxW = item.w;
  let maxH = item.h;
  if (isCut) {
    const gridImg = grid.querySelector(`[data-open="${CSS.escape(item.id)}"] img`);
    if (gridImg && gridImg.naturalWidth > 1 && gridImg.naturalHeight) { // 1 像素的是 BLANK，还没开锁
      maxW = gridImg.naturalWidth;
      maxH = gridImg.naturalHeight;
    }
  }
  setViewerBounds(maxW, maxH);

  vTitle.textContent = item.title;
  vMine.toggleAttribute("hidden", !item.mine);
  vName.hidden = !item.title && !item.mine;
  vCopyUrl.hidden = vCopyMd.hidden = Boolean(item.mine); // 仅自己可见的没有直链
  vDown.href = item.mine ? hashFor(item) : item.url;
  if (item.mine) vDown.removeAttribute("download");
  else vDown.download = item.file;
  resetCopyButton(vCopyUrl);
  resetCopyButton(vCopyMd);

  if (isCut) {
    const swapped = swap(vThumb, item.full);
    vThumb.alt = alt;
    vFull.hidden = true;
    vFull.removeAttribute("src");
    const syncCutSize = () => {
      if (token !== loadToken) return;
      if (vThumb.naturalWidth && vThumb.naturalHeight) {
        setViewerBounds(vThumb.naturalWidth, vThumb.naturalHeight);
      }
    };
    swapped.then(() => { // 锁着的要等开了锁才换上，早了量到的是上一张
      if (vThumb.complete) syncCutSize();
      else vThumb.addEventListener("load", syncCutSize, { once: true });
    });
  } else {
    swap(vThumb, item.thumb);
    vThumb.alt = alt;

    if (decodedUrls.has(item.url)) {
      vFull.src = decodedUrls.get(item.url);
      vFull.alt = alt;
      vFull.hidden = false;
      vThumb.alt = "";
    } else {
      vFull.hidden = true;
      const loader = media(new Image(), item.url, false);
      const finish = () => {
        if (token !== loadToken) return;
        decodedUrls.set(item.url, loader.currentSrc || loader.src);
        vFull.src = decodedUrls.get(item.url);
        vFull.alt = alt;
        vFull.hidden = false;
        vThumb.alt = "";
      };
      loader.ready.then(() => loader.decode?.()).then(finish).catch(() => {
        if (loader.complete && loader.naturalWidth) finish();
      });
    }
  }

  if (items.length > 1) {
    preload(current - 1);
    preload(current + 1);
  }
}

function openViewer(index, { push = false } = {}) {
  if (!items.length || index < 0 || index >= items.length) return;
  viewerOpened = true;
  showItem(index);

  const item = items[current];
  if (push) {
    history.scrollRestoration = "manual"; // 退出时停在哪儿由 reveal 决定，浏览器别再滚回点开时的位置
    history.pushState({ viewer: item.id }, "", hashFor(item));
    pushedHistory = true;
  }

  if (!viewer.open) {
    document.documentElement.classList.add("viewing");
    viewer.showModal();
    requestAnimationFrame(() => { viewer.classList.add("open"); });
  }
  vClose.focus({ preventScroll: true });
}

function stepViewer(delta) {
  if (!viewer.open || items.length < 2) return;
  showItem(current + delta);
  const item = items[current];
  history.replaceState(
    pushedHistory ? { viewer: item.id } : null,
    "",
    hashFor(item),
  );
}

function closeViewer({ syncHistory = true } = {}) {
  if (!viewer.open) return;
  const closedItem = items[current];
  const wasPushed = pushedHistory;
  pushedHistory = false;
  loadToken++;

  viewer.classList.remove("open");
  viewer.close();
  document.documentElement.classList.remove("viewing");

  if (syncHistory) {
    if (wasPushed) {
      history.back();
    } else if (location.hash) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  reveal(closedItem);
}

/** 网格停到最后看的那张；它露着一半以上就不动 */
function reveal(item) {
  const link = item && grid.querySelector(`[data-open="${CSS.escape(item.id)}"]`);
  if (!link) return;
  link.focus({ preventScroll: true });
  const { top, bottom } = link.getBoundingClientRect();
  if (top + bottom < 0 || top + bottom > innerHeight * 2) link.scrollIntoView({ block: "center" });
}

// ---- 网格点击与复制
grid.addEventListener("click", e => {
  const copyBtn = e.target.closest("button[data-copy]");
  if (copyBtn) {
    const idx = indexById.get(copyBtn.dataset.copy);
    if (idx === undefined) return;
    const item = items[idx];
    handleCopy(copyBtn, directUrl(item), `已复制${item.title ? `“${item.title}”的` : ""}直链`);
    return;
  }

  const link = e.target.closest("a[data-open]");
  if (!link) return;
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
  const idx = indexById.get(link.dataset.open);
  if (idx === undefined) return;
  e.preventDefault();
  openViewer(idx, { push: true });
});

// ---- 查看器按钮与键盘
vCopyUrl.addEventListener("click", () => {
  const item = items[current];
  if (item) handleCopy(vCopyUrl, directUrl(item), `已复制${item.title ? `“${item.title}”的` : ""}直链`);
});

vCopyMd.addEventListener("click", () => {
  const item = items[current];
  if (item) handleCopy(vCopyMd, markdownText(item), `已复制${item.title ? `“${item.title}”的` : ""} Markdown`);
});

vDown.addEventListener("click", e => {
  const item = items[current];
  if (!item?.mine || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  save(item).catch(err => console.warn(err));
});

vPrev.addEventListener("click", () => stepViewer(-1));
vNext.addEventListener("click", () => stepViewer(1));
vClose.addEventListener("click", () => closeViewer());

viewer.addEventListener("cancel", e => {
  e.preventDefault();
  closeViewer();
});

addEventListener("keydown", e => {
  if (!viewer.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "ArrowLeft") { e.preventDefault(); stepViewer(-1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); stepViewer(1); }
});

// ---- 移动端横滑切换
let swipeX = 0;
let swipeY = 0;
let swiping = false;

stage.addEventListener("touchstart", e => {
  if (e.touches.length !== 1) { swiping = false; return; }
  swipeX = e.touches[0].clientX;
  swipeY = e.touches[0].clientY;
  swiping = true;
}, { passive: true });

stage.addEventListener("touchend", e => {
  if (!swiping || e.changedTouches.length !== 1) return;
  swiping = false;
  const dx = e.changedTouches[0].clientX - swipeX;
  const dy = e.changedTouches[0].clientY - swipeY;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
    stepViewer(dx < 0 ? 1 : -1);
  }
}, { passive: true });

// ---- 浏览器历史与初始 hash
function syncFromHash() {
  const id = idFromHash();
  if (id && indexById.has(id)) {
    const idx = indexById.get(id);
    if (viewer.open) {
      showItem(idx);
    } else {
      pushedHistory = Boolean(history.state && history.state.viewer);
      openViewer(idx, { push: false });
    }
  } else if (viewer.open) {
    closeViewer({ syncHistory: false });
  }
}

addEventListener("popstate", syncFromHash);
addEventListener("pagehide", () => { history.scrollRestoration = "auto"; }); // 刷新、从别的页面回来，照旧回到原处
addEventListener("hashchange", syncFromHash);

// ---- 回到房间：从房间直达且未打开过大图时优先 history.back()
back.addEventListener("click", e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
  if (viewerOpened || history.length <= 1 || !document.referrer) return;
  try {
    const ref = new URL(document.referrer);
    if (ref.origin === location.origin && (ref.pathname === "/" || ref.pathname === "/index.html")) {
      e.preventDefault();
      history.back();
    }
  } catch {}
});

syncFromHash();

// ---- 仅自己可见的图：认出主人以后，照着顺序补进网格
ready.then(() => {
  if (!items.some(item => item.mine)) return;
  const shown = viewer.open && [...indexById].find(([, i]) => i === current)?.[0];
  indexById = new Map(items.map((item, i) => [item.id, i]));
  if (shown) current = indexById.get(shown);
  const near = new IntersectionObserver(list => { // 快滚到了才去取
    for (const { isIntersecting, target } of list) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      media(target, target.dataset.mine, false);
    }
  }, { rootMargin: "900px" });
  items.forEach((item, i) => {
    if (!item.mine) return;
    grid.insertBefore(document.createRange().createContextualFragment(card(item, i, `src="${BLANK}"`)), grid.children[i] ?? null);
    const img = grid.children[i].querySelector("img");
    img.dataset.mine = item.cut || item.thumb;
    near.observe(img);
  });
  if (!viewer.open) syncFromHash(); // 地址里写的是其中一张
});

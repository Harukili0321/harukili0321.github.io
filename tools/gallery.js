import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { cutout } from "./cutout.js";

const VIRTUAL_ID = "virtual:gallery";
const RESOLVED_ID = "\0" + VIRTUAL_ID;
const IMG_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);
const ANIM_EXT = new Set([".gif", ".webp"]);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toSlug(name) {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "img";
}

// 一次 git log 取回所有图片首次加入仓库的时间戳，拿不到则退回空表
function readGitAddedTimes(root) {
  const times = new Map();
  try {
    const out = execFileSync(
      "git",
      ["-c", "core.quotepath=false", "log", "--no-renames", "--diff-filter=A", "--format=%x1e%at", "--name-only", "-z", "--", "public/img"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    for (const block of out.split("\x1e")) {
      if (!block) continue;
      const parts = block.split("\0");
      const ts = Number(parts[0].trim());
      if (!Number.isFinite(ts)) continue;
      for (let i = 1; i < parts.length; i++) {
        const rel = parts[i].replace(/^\n+/, "");
        if (!rel.startsWith("public/img/")) continue;
        const name = rel.slice("public/img/".length);
        if (!name || name.includes("/")) continue;
        // log 按提交从新到旧输出，持续覆盖即可保留首次加入时间
        times.set(name, ts);
      }
    }
  } catch {
    return times;
  }
  return times;
}

function readCaptions(captionsPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(captionsPath, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

async function analyzeAndEncode(buf, ext) {
  const hash8 = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);
  const maybeAnim = ANIM_EXT.has(ext);
  const meta = await sharp(buf, maybeAnim ? { animated: true } : undefined).metadata();
  const animated = maybeAnim && (meta.pages || 1) > 1;
  const swap = !animated && (meta.orientation || 1) >= 5;
  const frameH = animated ? (meta.pageHeight || meta.height) : meta.height;
  const w = swap ? frameH : meta.width;
  const h = swap ? meta.width : frameH;

  let thumbPipe = sharp(buf, animated ? { animated: true } : undefined);
  if (!animated) thumbPipe = thumbPipe.rotate();
  const thumbBuf = await thumbPipe
    .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  // 取首帧计算平均色与外圈 1% 是否近白（贴纸型白底图）
  const grid = await sharp(buf).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").resize(100, 100, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const mean = [0, 0, 0];
  for (let i = 0; i < grid.length; i++) mean[i % 3] += grid[i] / 10000;
  const color = "#" + mean.map(v => Math.min(255, Math.round(v)).toString(16).padStart(2, "0")).join("");

  let nearWhite = 0;
  let edgeCount = 0;
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      if (x === 0 || x === 99 || y === 0 || y === 99) {
        const i = (y * 100 + x) * 3;
        edgeCount++;
        if (grid[i] >= 240 && grid[i + 1] >= 240 && grid[i + 2] >= 240) nearWhite++;
      }
    }
  }
  const white = nearWhite / edgeCount >= 0.5;

  return { hash8, w, h, bytes: buf.length, color, white, thumbBuf };
}

function hexToRgbTriplet(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

// ---- 图片和歌走 CDN（地址在 src/aws.js）：写进 HTML 的图片打包时直接写成 CDN 地址，原路径留在 data-src，
// CDN 没取到就由 FALLBACK 换回本站的同一张；连着错三张，剩下的都直接从本站取（src/aws.js 也认 window.mediaDown）
const FALLBACK = `window.mediaMissed=0;addEventListener("error",e=>{const back=i=>{const s=i.dataset.src;delete i.dataset.src;i.src=s},t=e.target;if(t.tagName!=="IMG"||!t.dataset||!t.dataset.src)return;back(t);if(++window.mediaMissed>=3&&!window.mediaDown){window.mediaDown=true;document.querySelectorAll("img[data-src]").forEach(back)}},true);`;

/** CDN 地址：环境变量 VITE_MEDIA_CDN，没有就读 src/aws.js 里 const CDN 那一行。只在打包时用，本地开发照旧从本站取 */
export function mediaCdn(root, env) {
  let cdn = env.VITE_MEDIA_CDN || "";
  if (!cdn) try { cdn = fs.readFileSync(path.join(root, "src", "aws.js"), "utf8").match(/^const CDN = "([^"]*)"/m)?.[1] || ""; } catch { /* 没有这个文件 */ }
  return cdn.replace(/\/+$/, "");
}

/** <img> 的 src：配了 CDN 而且是 /img/、/holo/、/music/ 下的图，就写 CDN 地址，再把原路径留给 FALLBACK */
export const imgSrc = (src, cdn) => (cdn && /^\/(img|holo|music)\//.test(src) ? `src="${escapeHtml(cdn + src)}" data-src="${escapeHtml(src)}"` : `src="${escapeHtml(src)}"`);

function renderStaticList(items, cdn = "") {
  return items.map((item, idx) => {
    const ratio = Number((item.w / item.h).toFixed(6));
    const glow = hexToRgbTriplet(item.color);
    const alt = escapeHtml(item.title || "图片");
    const lazy = idx >= 3 ? ` loading="lazy"` : "";
    const isCut = Boolean(item.cut);
    const srcAttr = imgSrc(item.cut || item.thumb, cdn);
    const bgStyle = isCut ? "" : `;background:rgb(${glow} / .18)`;
    const titleHtml = item.title ? `<span class="name">${escapeHtml(item.title)}</span>` : "";
    const idAttr = escapeHtml(item.id);
    const cls = isCut ? "item is-cut" : "item";
    return (
      `<li class="${cls}" style="--r:${ratio};--glow:${glow};--i:${idx}" data-id="${idAttr}">` +
        `<a class="frame" href="${escapeHtml(item.url)}" data-open="${idAttr}">` +
          `<span class="curtain" aria-hidden="true"></span>` +
          `<span class="proj">` +
            `<img ${srcAttr} alt="${alt}" width="${item.w}" height="${item.h}"${lazy} decoding="async" style="aspect-ratio:${item.w}/${item.h}${bgStyle}">` +
          `</span>` +
        `</a>` +
        `<span class="rail" aria-hidden="true"></span>` +
        `<div class="meta">` +
          titleHtml +
          `<button class="copy" type="button" data-copy="${idAttr}">` +
            `<span class="lbl">复制链接</span>` +
            `<span class="ok" aria-hidden="true">已复制</span>` +
          `</button>` +
        `</div>` +
      `</li>`
    );
  }).join("");
}

export default function gallery() {
  let root = process.cwd(), cdn = "";
  // 按内容哈希缓存转码结果，进程生命周期内每张图只编码一次
  const encodedByDigest = new Map(), smallByDigest = new Map();
  let cachePromise = null;

  function dropCache() {
    cachePromise = null;
  }

  async function buildManifest() {
    const imgDir = path.join(root, "public", "img");
    const holoDir = path.join(root, "public", "holo");
    const captionsPath = path.join(root, "src", "captions.json");
    const captions = readCaptions(captionsPath);
    let plain = new Set(); // 发布时选了用原图的
    try { plain = new Set(JSON.parse(fs.readFileSync(path.join(root, "src", "plain.json"), "utf8"))); } catch { /* 还没有 */ }
    const captionOrder = new Map(Object.keys(captions).map((k, i) => [k, i]));
    const gitTimes = readGitAddedTimes(root);

    let entries = [];
    try {
      entries = fs.readdirSync(imgDir, { withFileTypes: true })
        .filter(d => d.isFile() && IMG_EXT.has(path.extname(d.name).toLowerCase()))
        .map(d => d.name);
    } catch {
      entries = [];
    }

    entries.sort((a, b) => {
      const ta = gitTimes.has(a) ? gitTimes.get(a) : Infinity;
      const tb = gitTimes.has(b) ? gitTimes.get(b) : Infinity;
      if (ta !== tb) return tb - ta;
      const ca = captionOrder.has(a) ? captionOrder.get(a) : Infinity;
      const cb = captionOrder.has(b) ? captionOrder.get(b) : Infinity;
      if (ca !== cb) return ca - cb;
      return a.localeCompare(b, "zh-CN");
    });

    // 同名不同后缀的，先来的用不带后缀的名字，新传的不会抢走它的链接和抠好的图
    const ids = new Map(), used = new Set();
    for (const file of [...entries].reverse()) {
      const { name } = path.parse(file);
      ids.set(file, used.has(name) ? file : name);
      used.add(name);
    }

    const thumbs = new Map();
    const items = [];

    for (const file of entries) {
      const fullPath = path.join(imgDir, file);
      const buf = fs.readFileSync(fullPath);
      const digest = crypto.createHash("sha256").update(buf).digest("hex");
      const ext = path.extname(file).toLowerCase();

      let info = encodedByDigest.get(digest);
      if (!info) {
        info = await analyzeAndEncode(buf, ext);
        encodedByDigest.set(digest, info);
      }

      const id = ids.get(file);
      const slug = toSlug(path.parse(file).name);
      const thumb = `/img/t/${slug}-${info.hash8}.webp`;
      thumbs.set(thumb, info.thumbBuf);

      const item = {
        id,
        file,
        title: typeof captions[file] === "string" ? captions[file] : "",
        url: "/img/" + encodeURIComponent(file),
        thumb,
        w: info.w,
        h: info.h,
        bytes: info.bytes,
        color: info.color,
        white: info.white,
      };

      // 投影用的透明底：发布时抠好的在 public/holo；没经过发布工具的（比如直接在 GitHub 上传）现在按颜色抠
      if (!plain.has(file)) {
        const hand = path.join(holoDir, `${id}.webp`);
        let cut = null;
        if (fs.existsSync(hand)) { cut = fs.readFileSync(hand); item.full = "/holo/" + encodeURIComponent(`${id}.webp`); }
        else if (info.white) {
          if (info.auto === undefined) info.auto = (await cutout(buf)).cut;
          cut = info.auto;
        }
        if (cut) { // 墙上挂小图，点开才换大的
          const sum = crypto.createHash("sha256").update(cut).digest("hex").slice(0, 8);
          if (!item.full) thumbs.set(item.full = `/img/t/${slug}-${sum}-full.webp`, cut);
          if (!smallByDigest.has(sum)) smallByDigest.set(sum, await sharp(cut).resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer());
          item.cut = `/img/t/${slug}-${sum}-cut.webp`;
          thumbs.set(item.cut, smallByDigest.get(sum));
        }
      }

      items.push(item);
    }

    return { items, thumbs };
  }

  function getManifest() {
    if (!cachePromise) cachePromise = buildManifest();
    return cachePromise;
  }

  return {
    name: "gallery",
    configResolved(cfg) {
      root = cfg.root;
      cdn = cfg.command === "build" ? mediaCdn(root, cfg.env) : "";
    },
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return;
      const { items } = await getManifest();
      return `export default ${JSON.stringify(items)};`;
    },
    async transformIndexHtml(html) {
      if (html.includes("<!--gallery-->")) html = html.replace("<!--gallery-->", renderStaticList((await getManifest()).items, cdn));
      return { html, tags: cdn ? [{ tag: "script", injectTo: "head", children: FALLBACK }] : [] }; // 没配 CDN 时什么也不加
    },
    configureServer(server) {
      const imgDir = path.resolve(root, "public", "img");
      const holoDir = path.resolve(root, "public", "holo");
      const captionsPath = path.resolve(root, "src", "captions.json");

      const plainPath = path.resolve(root, "src", "plain.json");
      server.watcher.add([imgDir, holoDir, captionsPath, plainPath]);

      const onWatchChange = changed => {
        const resolved = path.resolve(changed);
        const inImg = resolved === imgDir || resolved.startsWith(imgDir + path.sep);
        const inHolo = resolved === holoDir || resolved.startsWith(holoDir + path.sep);
        if (!inImg && !inHolo && resolved !== captionsPath && resolved !== plainPath) return;
        dropCache();
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      };

      server.watcher.on("add", onWatchChange);
      server.watcher.on("change", onWatchChange);
      server.watcher.on("unlink", onWatchChange);

      server.middlewares.use(async (req, res, next) => {
        const reqPath = (req.url || "").split("?")[0];
        if (!reqPath.startsWith("/img/t/")) return next();
        try {
          const { thumbs } = await getManifest();
          const buf = thumbs.get(reqPath);
          if (!buf) return next();
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/webp");
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          res.end(buf);
        } catch (err) {
          next(err);
        }
      });
    },
    async generateBundle() {
      const { thumbs } = await getManifest();
      for (const [thumbPath, source] of thumbs) {
        this.emitFile({
          type: "asset",
          fileName: thumbPath.slice(1),
          source,
        });
      }
    },
  };
}

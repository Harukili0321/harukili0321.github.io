import "./fonts.css";
import "./style.css";
import { API_BASE } from "./aws.js";
import all from "./channels.json";
import { ICON } from "./icons.js";
import { me } from "./me.js";
import { pictures, ready, save } from "./pictures.js";
import { MODES, Player } from "./player.js";
import { projects } from "./projects.js";
import { Sound } from "./sound.js";
import { tokyo } from "./tokyo.js";

const $ = id => document.getElementById(id);
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const { lite } = window;
const sound = new Sound(), player = new Player(lite);
const channels = all.filter(c => c.screen !== "music" || player.songs.length), MUSIC = channels.findIndex(c => c.screen === "music"); // 一首歌都没有时不显示音乐频道
const GALLERY = channels.findIndex(c => c.id === "gallery"), PROJECTS = channels.findIndex(c => c.screen === "projects"), ORIGIN = "https://harukili0321.github.io";

/** 地址栏：#频道；#projects/项目 表示选中这个项目，#gallery/图片 表示投影图库正停在这张，#music/歌 表示选中这首，#shelf/书名 表示正拿着这本书 */
function where() {
  let [id, pic] = decodeURIComponent(location.hash.slice(1)).split(/\/(.*)/s);
  if (projects.some(p => p.id === id)) [id, pic] = ["projects", id]; // 拼图以前自己有一个频道，#puzzle 这种旧地址还认
  return { book: id === "shelf" && pic, channel: Math.max(0, channels.findIndex(c => c.id === id)), project: id === "projects" && pic ? projects.findIndex(p => p.id === pic) : -1, pic: id === "gallery" && pic ? pictures.findIndex(p => p.id === pic) : -1, song: id === "music" && pic ? player.songs.findIndex(s => s.id === pic) : -1 };
}
let stage, now = where().channel, chosen = Math.max(0, where().project); // chosen：项目频道里选中了第几个
let game = null; // 正在停电（blackout.js），或者在屋里玩小游戏（下面的 play）：画面、点击和键盘先归它
let indoor = null; // 正在玩的是哪个屋里的小游戏：{ n 第几个项目, run 游戏本身, roam 屋里照常能逛, over 正在退出 }
let redo = null, leaving = false; // redo：这一页是旧的，要用的文件没了，为它刷新过一次，进屋以后接着开的是什么：屋里小游戏的名字，或者 blackout（停电）；leaving：正要这样刷新
try { redo = sessionStorage.getItem("play"); sessionStorage.removeItem("play"); } catch { /* 不让存就算了 */ }
let held = null; // 在网页里按过刷新再回来的，或者停电玩到一半刷新的，接着放刚才那首
try { const last = JSON.parse(sessionStorage.getItem("music")), from = !last.dark && new URL(document.referrer); if (last.dark || from.origin === location.origin && from.pathname !== "/") held = last; } catch { /* 直接进来的 */ }
const again = held ? player.songs.findIndex(s => s.id === held.id) : -1;
if (again < 0) held = null; else player.i = again;
if (where().song >= 0) player.i = where().song;
addEventListener("pagehide", () => { try { sessionStorage.setItem("music", JSON.stringify({ id: player.song?.id, at: player.audio.currentTime, on: player.playing || !!game?.before?.song, dark: !!game && !indoor || leaving })); } catch { /* 不让存就算了 */ } });

// ---- 换台
function paint() {
  const c = channels[now], p = now === PROJECTS && projects[chosen];
  if (!flashing) $("now-title").textContent = now === MUSIC ? player.song.title : p ? p.title : c.title;
  $("skip").hidden = now !== MUSIC;
  $("song-prev").hidden = $("song-next").hidden = player.songs.length < 2;
  $("mode").querySelector("path").setAttribute("d", ICON[player.mode]);
  $("mode").title = $("mode").ariaLabel = MODES[player.mode];
  $("now-title").hidden = now === 0; // 主页的名字显示器上已经够大了
  root.classList.toggle("titled", now !== 0);
  const go = $("go");
  go.target = p?.out ? "_blank" : "";
  go.rel = p?.out ? "noopener" : "";
  go.classList.toggle("out", !!p?.out);
  go.classList.toggle("wait", !!p && chosen === opening);
  if (p) go.ariaLabel = `打开 ${p.title}${p.out ? "，新标签页" : ""}`; else go.removeAttribute("aria-label");
  if (now === MUSIC) { go.textContent = player.playing ? "暂停" : "播放"; go.href = "#music"; }
  else if (p) { go.textContent = "打开"; go.href = p.url; }
  else if (c.href) { go.textContent = c.action; go.href = "/" + c.href; }
  else if (now === 0 && root.classList.contains("flat")) go.textContent = "看全部项目";
  else if (now === 0) { go.textContent = `换到${channels[PROJECTS].title}`; go.href = "#projects"; }
  else { go.textContent = "回主页"; go.href = "#home"; }
  measure();
}

/** 标题那里闪一下别的字，比如刚换成了哪种播放方式 */
let flashing = 0;
function flash(text) {
  $("now-title").textContent = text;
  root.classList.add("flash");
  clearTimeout(flashing);
  flashing = setTimeout(() => { flashing = 0; root.classList.remove("flash"); paint(); }, 1100);
}

const address = () => "/" + (now === MUSIC && player.started ? "#music/" + encodeURIComponent(player.song.id) : now === PROJECTS ? "#projects/" + projects[chosen].id : now ? "#" + channels[now].id : "");
/** 多半接下来就要打开的网页，先取来 */
const warm = url => { if (!document.querySelector(`link[href="${url}"]`)) document.head.append(Object.assign(document.createElement("link"), { rel: "prefetch", href: url })); };

let painting;
function tune(to, quick) {
  const step = to - now, i = (to + channels.length) % channels.length;
  stage?.toys?.forget();
  if (i === now && !quick) { stage?.look.face(0); return; }
  now = i;
  clearTimeout(flashing);
  flashing = 0;
  root.classList.remove("flash");
  const c = channels[i];
  stage?.tune(i, quick, step);
  if (!quick) sound.tune(i);
  history.replaceState(null, "", address());
  root.classList.add("tuning");
  clearTimeout(painting);
  painting = setTimeout(() => { paint(); root.classList.remove("tuning"); }, quick ? 0 : 190);
  if (now === PROJECTS) picked(chosen); else if (c.href) warm("/" + c.href);
}

// ---- 项目频道里选一个：鼠标指到、手指点到、按方向键都算
let settled;
function picked(n) {
  chosen = !stage && projects[n].play ? projects.findIndex(p => !p.play) : n; // 要在屋里玩的，没有 3D 就玩不了
  if (now !== PROJECTS) return;
  if (!root.classList.contains("tuning")) paint();
  clearTimeout(settled);
  settled = setTimeout(() => { // 鼠标一路划过去的不算，停住了才记进地址栏
    if (now !== PROJECTS || page || shown || reading || game) return;
    history.replaceState(history.state, "", address());
    if (projects[n].play) code(n).catch(() => {}); else if (!projects[n].out) warm(projects[n].url); // 在屋里玩的，代码也先取来，点开时不用等
  }, 300);
}
const choose = n => { if (stage) stage.monitor.choose(n); else picked(n); };

// ---- 打开网页：盖在房间上面，房间和音乐都还在，回来也不用重新加载
let page = null;
/** 网页读得出内容就算来了，不等里面的图片。old 是还没换走的上一页 */
const arrive = (frame, old) => new Promise(done => {
  const t = setInterval(() => { const d = frame.contentDocument; if (!frame.isConnected) clearInterval(t); else if (d && d !== old && d.URL !== "about:blank" && d.readyState !== "loading") { clearInterval(t); done(); } }, 40);
  frame.addEventListener("load", () => { clearInterval(t); done(); }, { once: true });
});
const shell = on => { for (const e of document.querySelectorAll("header, #tools, main")) e.inert = on; if (stage) stage.neko.mind.hold = on; };   // 上面盖着东西的时候，猫娘先别开口
function open(href, push = true) {
  if (page) return;
  const frame = Object.assign(document.createElement("iframe"), { id: "page", src: href, allow: "autoplay; fullscreen; clipboard-read; clipboard-write; gamepad; screen-wake-lock" }), me = page = { frame, title: document.title };
  const here = arrive(frame), dive = stage && !calm, ours = /^\/(works|gallery)\//.test(href); // ours：自己带着“回到房间”的，地址栏写它的网址。别的仓库里的（比如 IP 测评）没带，地址栏还写房间，刷新了是回到屋里
  if (push) {
    if (now === PROJECTS) history.replaceState(history.state, "", address()); // 刚选中就打开的，这时还没记进地址栏，退回来会选错
    history.pushState({ page: ours || href }, "", ours ? href : address());
  }
  me.depth = history.length;
  document.body.append(frame);
  const name = () => { if (page !== me || !frame.contentDocument) return; const { pathname, search, hash } = frame.contentWindow.location; document.title = frame.contentDocument.title || me.title; if (ours) history.replaceState(history.state, "", pathname + search + hash); };
  const dress = () => { // 没带“回到房间”的替它加上；在里面换了页，新的一页也加
    const d = frame.contentDocument;
    if (!d) return;
    if (!ours && !d.querySelector("script[data-home]")) {
      const s = Object.assign(d.createElement("script"), { src: "/back.js" });
      s.dataset.home = address();
      d.body.append(s);
    }
    d.defaultView.addEventListener("pagehide", () => arrive(frame, d).then(() => { if (page === me) { dress(); name(); } }), { once: true });
  };
  here.then(dress);
  shell(true);
  sound.enter();
  root.classList.add("diving");
  if (!dive) root.classList.add("inside");
  (dive ? stage.enter(here) : here).then(() => {
    if (page !== me) return;
    if (!frame.contentDocument) { location.href = href; return; } // 盖不上去就老老实实跳过去
    name();
    frame.addEventListener("load", name);
    root.classList.add("inside");
    frame.contentWindow.dispatchEvent(new Event("shown")); // 露面了，“回到房间”这时才量得出哪个角空着
    frame.focus();
    me.timer = setTimeout(() => stage?.sleep(true), 400);
  });
}

function leave(sync = true) {
  if (!page) return;
  const { frame, title, depth, timer } = page;
  page = null;
  clearTimeout(timer);
  stage?.sleep(false);
  stage?.leave();
  root.classList.remove("diving", "inside");
  document.title = title;
  shell(false);
  setTimeout(() => frame.remove(), 400);
  stage?.neko.tell("pageback");
  if (sync) { if (history.length === depth) history.back(); else history.replaceState(null, "", address()); }
  $("go").focus({ preventScroll: true, focusVisible: false });
}
window.room = { player, me, leave: () => leave() }; // 网页里的“回到房间”用；me 让网页也能认出主人

const plain = e => !(e.ctrlKey || e.metaKey || e.shiftKey);
$("go").addEventListener("click", e => {
  const p = now === PROJECTS && projects[chosen];
  if (!plain(e)) return;
  if (p?.out) { paint(); return; } // 别的网站照链接开新标签页，房间和歌都留着。刚换过来的时候链接可能还没写上，先写好
  e.preventDefault();
  if (now === MUSIC) player.toggle();
  else if (now === GALLERY) show(0);
  else if (p?.play) play(chosen);
  else if (p) open(p.url);
  else if (!stage && now === 0) list(true);
  else tune(now === 0 ? PROJECTS : 0);
});
$("prev").addEventListener("click", () => tune(now - 1));
$("next").addEventListener("click", () => tune(now + 1));
$("wall-go").addEventListener("click", e => { if (stage && plain(e)) { e.preventDefault(); show(stage.facing()); } });
const home = () => { stage?.toys?.forget(); stage?.look.face(0); stage?.unzoom(); };
$("return").addEventListener("click", home);

// ---- 音乐：换了频道、转了身也接着放，右上角随时能暂停
player.onchange = () => {
  const b = $("song");
  b.hidden = !player.started;
  $("volume").hidden = !player.adjustable || !(player.started || sound.on);
  if (player.started) {
    b.classList.toggle("paused", !player.playing);
    b.setAttribute("aria-label", player.playing ? "暂停" : "播放");
    b.lastElementChild.textContent = player.song.title;
  }
  if (now === MUSIC && !root.classList.contains("tuning")) { paint(); if (!shown && !reading && !page && !slip) history.replaceState(null, "", address()); }
  if (stage) stage.monitor.dirty = true;
  dispatchEvent(new Event("music"));
};
$("song").addEventListener("click", () => player.toggle());
$("song-prev").addEventListener("click", () => player.skip(-1));
$("song-next").addEventListener("click", () => player.skip(1));
const mode = () => flash(player.nextMode());
$("mode").addEventListener("click", mode);

// ---- 音量：歌和雨声一起调。右上角的滑杆、显示器上那条、键盘的 - 和 = 都行，M 静音
player.onvolume = () => {
  const v = player.volume, [horn, wave] = $("mute").querySelectorAll("path");
  sound.volume = player.adjustable ? v ** 2 / .36 : 1;
  $("level").value = Math.round(v * 100);
  $("level").style.setProperty("--n", v);
  horn.setAttribute("d", ICON.horn);
  wave.setAttribute("d", v ? ICON.near + (v > .5 ? ICON.far : "") : ICON.mute);
  $("mute").setAttribute("aria-pressed", !v);
  if (stage) stage.monitor.dirty = true;
};
player.onvolume();
$("level").addEventListener("input", () => { player.volume = $("level").value / 100; });
$("level").addEventListener("pointerup", () => $("level").blur()); // 拖完把方向键还给换台
$("mute").addEventListener("click", () => player.mute());
$("volume").addEventListener("wheel", e => { e.preventDefault(); player.volume -= Math.sign(e.deltaY) * .05; }, { passive: false });

/** 进来就随机放一首。浏览器不许网页自己出声的话，等第一次点击或按键 */
async function greet() {
  if (!player.songs.length || player.touched) return;
  if (held) { player.cue(); player.audio.currentTime = held.at; }
  if (held?.on === false) { player.changed(); return; }
  if (await player.auto()) return;
  const kinds = ["pointerup", "touchend", "click", "keydown"];
  let busy = false;
  const go = e => {
    if (busy || e.key === "Escape" || e.target.closest?.("[target=_blank]")) return;
    busy = true;
    setTimeout(async () => { // 点的要是播放按钮，让它自己来
      if (player.touched || await player.auto()) for (const k of kinds) removeEventListener(k, go, true);
      busy = false;
    }, 60);
  };
  for (const k of kinds) addEventListener(k, go, true);
}

// ---- 投影图库：在房间里直接看，不跳页面
let shown = false, pushed = false, shot = -1, winding;
const seen = new Set();                // 这一趟看了哪几张
const spot = i => "#gallery/" + encodeURIComponent(pictures[i].id), link = p => ORIGIN + p.url;

function label(i) {
  const p = pictures[shot = i];
  seen.add(i);
  $("show-title").textContent = p.title; // 没起名就留空
  $("show-mine").toggleAttribute("hidden", !p.mine);
  $("copy-link").hidden = $("copy-md").hidden = !!p.mine; // 仅自己可见的没有直链
  $("show-down").href = p.mine ? spot(i) : p.url;
  if (p.mine) $("show-down").removeAttribute("download"); else $("show-down").download = p.file;
  for (const b of document.querySelectorAll(".copied")) b.classList.remove("copied");
  if (shown) history.replaceState(history.state, "", spot(i));
  clearTimeout(winding);
  winding = setTimeout(() => stage.monitor.seek(i), stage.gallery.e < 1 ? 900 : 300); // 等人转过去、翻页停下来再换胶片，这时看不到显示器
  measure(); // 图名长短不同，操作条高度会变
}

function show(i, push = true) {
  if (!stage || !pictures.length) { open("/gallery/"); return; }
  if (shown) { stage.unzoom(); stage.gallery.go(i); return; }
  shown = true;
  pushed = push;
  seen.clear();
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
  clearTimeout(winding);
  root.classList.remove("showing");
  $("show").inert = true;
  zone(stage.zone);
  stage.hideGallery();
  if (seen.size > 1) stage.neko.tell("gclose", { n: seen.size });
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
$("show-down").addEventListener("click", e => { const p = pictures[shot]; if (p.mine && plain(e)) { e.preventDefault(); save(p).catch(e => console.warn(e)); } });
$("copy-link").addEventListener("click", e => copy(link(pictures[shot]), e.currentTarget));
$("copy-md").addEventListener("click", e => copy(`![${pictures[shot].title}](${link(pictures[shot])})`, e.currentTarget));

/** 操作条占了画面多高，显示器、投影和书要让开 */
function measure() {
  const deck = $("deck").getBoundingClientRect(), skip = $("skip").hidden ? deck : $("skip").getBoundingClientRect();
  if (stage && deck.width) stage.deck = { left: Math.min(deck.left, skip.left) / innerWidth, low: (innerHeight - deck.top) / innerHeight };
  if (stage) stage.gallery.bar = (innerHeight - $("show").getBoundingClientRect().top) / innerHeight;
  if (stage?.shelf) stage.shelf.bar = (innerHeight - $("read").getBoundingClientRect().top) / innerHeight;
}
addEventListener("resize", measure);

// ---- 书架：抽一本出来看，后退键也能放回去
let reading = false, pulled = false, which = -1; // which：手里是第几本。pulled：抽书的时候加了一条历史

function read(i, push = true) {
  if (!stage?.shelf || i < 0) return;
  const { book, vol } = stage.shelf.book(which = i), spot = "#shelf/" + encodeURIComponent(book.title);
  if (reading) history.replaceState(history.state, "", spot);
  else {
    reading = true;
    pulled = push;
    if (push) history.pushState({ read: true }, "", spot);
    root.classList.add("reading");
    $("read").inert = false;
    $("front").inert = $("aside").inert = true;
    $("read-close").focus({ preventScroll: true, focusVisible: false });
  }
  $("read-title").textContent = book.title + (book.volumes ? ` ${vol + 1}` : "");
  measure();
  sound.slide();
  stage.takeBook(i);
}

function shut(sync = true) {
  if (!reading) return;
  reading = false;
  root.classList.remove("reading");
  $("read").inert = true;
  zone(stage.zone);
  stage.putBook();
  if (!game) stage.neko.tell("bookback");
  if (!sync) return;
  if (pulled) history.back(); else history.replaceState(null, "", address());
}

const flip = () => { stage.shelf.now?.flip(); sound.page(); };
const turn = d => read((which + d + stage.shelf.count) % stage.shelf.count);
$("pull").addEventListener("click", () => read(stage.anyBook()));
$("read-prev").addEventListener("click", () => turn(-1));
$("read-next").addEventListener("click", () => turn(1));
$("read-flip").addEventListener("click", flip);
$("read-close").addEventListener("click", () => shut());

// ---- 在屋里玩的小游戏：projects.json 里写了 play 的，代码在 src/games/，选中了才下。每个文件默认导出一个类：
// start() 开始，stop() 把屋里恢复原样。下面这些用得上哪个写哪个：
//   pick(x, y) 点到了什么，不写就用屋里原来的；hover(hit) 返回能不能点；tap(hit) 点了一下；drag() 开始拖着转身；key(e) 返回 true 就不往下传，比 WASD 转头先问
//   press(hit, x, y) 刚按下，返回 true 这一下就归游戏：不转身、不缩放、也没有 tap，接着是 move(x, y) 和 lift(x, y)
//   wheel(e) 返回 true 就不缩放
//   still = true 镜头不动：拖动、滚轮、双指、WASD、鼠标都不转头
//   static roam = true 屋里照常能逛，网页的按钮也都在：tap、hover、key 返回 true 才归游戏，别的不管
// 按 Esc、点“回到房间”、后退都是退出，自己要退就叫 quit()
let toysIn, opening = -1; // opening：点了“打开”、东西还没到的是第几个，这时按钮一明一暗
const toys = new Promise(ok => { toysIn = ok; }); // 摆设加载好了
const code = n => toys.then(() => stage.toys.game(projects[n].play)).then(m => m.default);
/** again：刚为它刷新过一次 */
async function play(n, again) {
  if (opening === n || indoor?.n === n || !free()) return;
  opening = n;
  paint();
  const wanted = () => opening === n && free() && now === PROJECTS && chosen === n; // 等的时候没去看别的
  let Game;
  try { Game = await insist(() => code(n)); } catch (e) { console.warn(e); if (e.lost && !again && wanted()) { renew(projects[n].play); return; } } // 一直闪到刷新为止
  if (opening !== n) return; // 等的时候又点了别的
  const go = wanted(), roam = !!Game?.roam;
  opening = -1;
  paint();
  if (!go) return;
  if (!Game) { sound.buzz(); $("go").animate([0, -7, 7, -4, 4, 0].map(x => ({ transform: `translateX(${x}px)` })), 320); return; } // 取不到：按钮晃一下，再点会重新取
  quit();                                // 开着一个能逛的，又点了别的
  let run;
  try {
    run = new Game({ stage, sound, player, quit, free, read: i => read(i) });
    if (import.meta.env.DEV) window.__game = run;
    indoor = { n, run, roam };
    root.classList.add(roam ? "roaming" : "gaming");
    if (!roam) {
      history.replaceState(history.state, "", address());
      history.pushState({ play: true }, "", address());
      game = run;
      document.activeElement?.blur();
      shell(true);
      Object.assign(stage.look, { kx: 0, ky: 0 });
      if (run.still) stage.look.mouse(0, 0);
      stage.look.stop();
      stage.unzoom();
      stage.hover(null);
    }
    await run.start();
  } catch (e) { console.warn(e); if (run && indoor?.run === run) quit(); }
}
/** 窗外的猫（games/cats.js）：没点开“雨夜来客”的时候也会来 */
const cats = (what, arg) => stage.toys.game("cats").then(m => m[what](arg));
/** then：退干净以后再做的事 */
function quit(then) {
  if (!indoor || indoor.over) return;
  Object.assign(indoor, { over: true, then });
  if (indoor.roam) quitted(); else history.back(); // 和按后退键走同一条路，真正退出在 route 里
}
function quitted() {
  const { run, roam, then } = indoor;
  game = indoor = null;
  root.classList.remove("gaming", "roaming");
  try { run.stop(); } catch (e) { console.warn(e); }
  if (!roam) { shell(false); home(); $("go").focus({ preventScroll: true, focusVisible: false }); }
  paint();
  zone(stage.zone);
  if (then) setTimeout(then);
}
$("quit").addEventListener("click", () => quit());

// ---- 今日运势：礼物盒里拆出来的一张签（luck.js）。点哪儿都能收起，后退键也行
let slip = null, folding = false, luck; // slip：摊开着的时候，是把它收走的函数；luck：签好不好
function unfold({ bad, mood, open }, at) {
  luck = mood;
  slip = open(at, fold);
  history.pushState({ luck: true }, "", location.href);
  root.classList.add("lucky");
  shell(true);
  sound.slide();
  setTimeout(() => (bad ? sound.buzz() : sound.chime(1.2)), calm ? 0 : 340);
}
const slips = () => import("./luck.js").then(m => m.draw(pictures));
function fold() { if (slip && !folding) { folding = true; history.back(); } } // 和按后退键走同一条路，真正收走在 route 里
function folded() {
  slip();
  slip = null;
  folding = false;
  root.classList.remove("lucky");
  shell(false);
  sound.click();
  if (now === MUSIC) history.replaceState(null, "", address()); // 摊开的时候可能换过歌
  stage?.neko.tell("luck." + luck);
}

// ---- 留言板（guestbook.js）：右上角的“留言”。接口地址没填（src/aws.js）就不出现，也不发请求；网址加 ?demo-guestbook 用假数据预览
const demo = new URLSearchParams(location.search).has("demo-guestbook") || (import.meta.env.DEV && !API_BASE);
let board = null, closing = false; // board：摊开着的时候，是把它收走的函数
const guestbook = () => import("./guestbook.js");
$("board-open").hidden = !API_BASE && !demo;
/** 进屋以后：报一次到访，数字和第一页留言先取好，点开时马上就有 */
const guests = () => { if (!$("board-open").hidden) guestbook().then(m => m.start({ demo })).catch(e => console.warn(e)); };
function pin() {
  if (board || !free()) return;
  guestbook().then(m => {
    if (board || !free()) return;
    board = m.open(unpin);
    history.pushState({ board: true }, "", location.href);
    root.classList.add("boarding");
    $("board-open").setAttribute("aria-expanded", "true");
    shell(true);
    sound.slide();
    stage?.neko.tell("board");
  }).catch(e => console.warn(e));
}
function unpin() { if (board && !closing) { closing = true; history.back(); } } // 和按后退键走同一条路，真正收走在 route 里
function unpinned() {
  board();
  board = null;
  closing = false;
  root.classList.remove("boarding");
  $("board-open").setAttribute("aria-expanded", "false");
  shell(false);
  sound.click();
  $("board-open").focus({ preventScroll: true, focusVisible: false });
}
$("board-open").addEventListener("click", pin);
addEventListener("neko", e => stage?.neko.tell(e.detail)); // 点了赞、留了言（guestbook.js），猫娘会来道谢

function route() { // 前进、后退、手改地址
  if (slip) { folded(); return; }
  if (board) { unpinned(); return; }
  if (indoor && !indoor.roam) quitted();
  if (!/^\/(index\.html)?$/.test(location.pathname)) { open(location.pathname + location.search, false); return; }
  if (typeof history.state?.page === "string") { open(history.state.page, false); return; }
  if (game && !reading) { game.fold(); history.replaceState(history.state, "", address()); return; }   // 停电的时候：后退只会收起展开的纸，哪儿也不去
  leave(false);
  const w = where();
  if (w.book) { if (shown) hide(false); if (!reading || stage.shelf?.book(which).book.title !== w.book) read(stage.shelf?.find(w.book) ?? -1, false); return; }
  if (reading) shut(false);
  if (game) return;
  if (stage && w.pic >= 0) { if (w.pic !== shot || !shown) show(w.pic, false); return; }
  if (shown) hide(false);
  if (w.song >= 0 && w.song !== player.i) player.pick(w.song, player.playing);
  if (w.project >= 0) choose(w.project);
  if (w.channel !== now) tune(w.channel);
}

const TURN = { a: ["kx", -1], d: ["kx", 1], w: ["ky", 1], s: ["ky", -1] };
addEventListener("keydown", e => {
  if (page || (e.target.matches?.("input, textarea") && e.key !== "Escape")) return; // 打字的时候 WASD、空格、M、方向键都归输入框
  if (root.classList.contains("listing")) { if (e.key === "Escape") list(false); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!game || game.powered) stage?.toys?.key(e.code);
  if (game && indoor && e.key === "Escape") { quit(); return; }
  if (game && !reading) {
    if (game.key?.(e)) { e.preventDefault(); return; }
    if ((game.still || !TURN[e.key.toLowerCase()]) && !/^[-_=+m]$/i.test(e.key)) return; // 转头和音量照旧，别的键（F5、Tab）留给浏览器
  }
  if (shown) {
    if (e.key === "Escape") { if (stage.zoomed) stage.unzoom(); else hide(); }
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    return;
  }
  if (slip) {
    if (e.key === "Escape") fold();
    if (!/^[-_=+m]$/i.test(e.key)) return; // 音量照旧
  }
  if (board) {
    if (e.key === "Escape") unpin();
    if (!/^[-_=+m]$/i.test(e.key)) return;
  }
  if (reading) {
    if (e.key === "Escape") { if (stage.zoomed) stage.unzoom(); else shut(); }
    else if (e.key === "ArrowRight") turn(1);
    else if (e.key === "ArrowLeft") turn(-1);
    else if (["ArrowUp", "ArrowDown"].includes(e.key) || (e.key === " " && !document.activeElement?.closest("button"))) flip();
    return;
  }
  if (indoor?.roam && indoor.run.key?.(e)) { e.preventDefault(); return; }
  const t = TURN[e.key.toLowerCase()];
  if (t && stage) { stage.look[t[0]] = t[1]; return; }
  if (player.adjustable && /^[-_=+]$/.test(e.key)) { player.volume += /[-_]/.test(e.key) ? -.05 : .05; return; }
  if (player.adjustable && e.key.toLowerCase() === "m") { player.mute(); return; }
  if (e.key === " " && document.activeElement === document.body && (now === MUSIC || player.started)) { player.toggle(); return; }
  if (now === PROJECTS && stage && /^Arrow/.test(e.key)) { // 左右一个个选，上下换栏；到头了再换台
    const back = /Left|Up/.test(e.key), n = /Left|Right/.test(e.key) ? chosen + (back ? -1 : 1) : projects.findIndex(p => p.group === projects[chosen].group + (back ? -1 : 1));
    if (projects[n]) { sound.click(); choose(n); return; }
  }
  if (e.key === "Escape") { if (indoor) quit(); else home(); }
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
  if (stage) stage.neko.mind.hold = on;
  $("list-open").setAttribute("aria-expanded", on);
  for (const e of document.querySelectorAll("header, #tools, main")) e.inert = on;
  if (on) { back = document.activeElement; $("list-close").focus(); } else back?.focus();
}
$("list-open").addEventListener("click", () => list(true));
$("list-close").addEventListener("click", () => list(false));
$("list").addEventListener("click", e => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || !plain(e)) return;
  e.preventDefault();
  list(false);
  const to = a.getAttribute("href"), n = projects.findIndex(p => p.url === to), i = n >= 0 ? PROJECTS : GALLERY;
  if (n >= 0) choose(n);
  if (i !== now) tune(i, true);
  if (stage && i === GALLERY) show(0); else if (projects[n]?.play) play(n); else open(to); // 图库在房间里看就好
});
$("sound").addEventListener("click", () => {
  sound.toggle();
  $("sound").setAttribute("aria-pressed", sound.on);
  $("sound").textContent = sound.on ? "关雨声" : "开雨声";
  player.onchange();
  if (sound.on) stage?.neko.tell("rainsound");
});

// ---- 直接操作画面：拖动转身，滚轮和双指缩放（指着显示器上的歌单时，滚轮和上下拖都是翻歌单），点屏幕、玻璃屏、墙上的投影、书架上的书，拧旋钮；图库打开时拖动改成换图，放大后拖动是挪着看；拿着书时拖动是转书
function wire(canvas) {
  const NOTCH = 46;                     // 拧旋钮时每拖这么多像素换一个台
  let hold = null, pinch = null, settle;
  const fingers = new Map();
  const pick = (x, y) => (game?.pick && !reading ? game.pick(x, y) : stage.pick(x, y));
  const act = hit => {
    if (game) { game.tap?.(hit); return; }
    if (indoor?.run.tap?.(hit)) return;
    if (!hit) return;
    if (hit.name === "screen") {
      if (channels[now].screen === "home") { if (hit.channel >= 0) tune(hit.channel); }
      else if (now === PROJECTS) { // 选中的再点就打开。鼠标指到就算选中了，手指要先点一下
        const m = stage.monitor.projectAt(hit.uv), n = m?.item ?? (m && m.group !== projects[chosen].group ? projects.findIndex(p => p.group === m.group) : -1);
        if (m?.item === chosen) $("go").click(); else if (n >= 0) { sound.click(); choose(n); }
      }
      else if (now === GALLERY) show(stage.monitor.pictureAt(hit.uv));
      else if (now === MUSIC) {
        const m = stage.monitor.musicAt(hit.uv);
        if (m?.toggle) player.toggle(); else if (m?.mode) mode(); else if (m?.mute) player.mute(); else if (m?.seek !== undefined) player.play(); else if (m?.song >= 0) { if (m.song === player.i && player.started) player.toggle(); else player.pick(m.song); }
      }
    } else if (hit.name === "dial") tune(now + 1);
    else if (hit.name === "guide" && hit.row >= 0) tune(hit.row);
    else if (hit.name === "card") show(hit.i);
    else if (hit.name === "book") read(hit.i);
    else if (hit.name === "toy") { if (hit.k !== "floor" || !stage.blocked(hit.far)) stage.toys?.tap(hit); }
    else if (hit.name === "speaker") deeds.music();
    else if (hit.name === "pc") { stage.recolor(); sound.click(); }
    else if (hit.name === "neon") { stage.neonOn = !stage.neonOn; sound.click(); }
    else if (hit.name === "guest") cats("tap");
    else if (hit.name === "neko") { stage.neko.poke(); sound.click(); }
  };
  let from = null; // 鼠标在她头上来回蹭，不用按着
  const point = e => {
    const hit = pick(e.clientX, e.clientY), can = game && !reading ? game.hover?.(hit) : free() && indoor?.run.hover?.(hit) || stage.hover(hit);
    if (hit?.part === "head" && from) stage.neko.stroke(Math.hypot(e.clientX - from[0], e.clientY - from[1]) * .6);
    from = hit?.part === "head" ? [e.clientX, e.clientY] : null;
    canvas.style.cursor = reading ? (hit ? "grab" : "default") : can ? "pointer" : "";
  };

  /** 按在进度条或音量条上，返回是哪一条 */
  const bar = hit => {
    const m = !shown && !game && now === MUSIC && hit?.name === "screen" && stage.monitor.musicAt(hit.uv);
    return m && (m.volume !== undefined ? "volume" : m.seek !== undefined && player.audio.duration ? "seek" : null);
  };
  const slide = (what, hit) => {
    if (hit?.name !== "screen") return;
    const v = stage.monitor.slide(what, hit.uv);
    if (what === "volume") player.volume = v; else player.scrub = v;
    stage.monitor.dirty = true;
  };
  /** 指着显示器上的歌单，而且歌多得要滚 */
  const songs = hit => !shown && !reading && !game && hit?.name === "screen" && stage.monitor.onList(hit.uv);

  const scene = () => (reading ? "book" : shown ? "show" : "room"); // 拖到一半打开了图库或书，这一下拖动就作废
  const spread = () => { const [[a, b], [c, d]] = [...fingers.values()]; return { d: Math.max(20, Math.hypot(a - c, b - d)), x: (a + c) / 2, y: (b + d) / 2 }; };
  addEventListener("pointermove", e => {
    if (e.pointerType === "touch") { if (stage.neko.hands.finger && e.pointerId === hold?.id) stage.neko.hands.finger = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2]; }      // 手指按在她身上，跟着手指动
    else { stage.neko.hands.mouse = true; if (!game?.still) stage.look.mouse(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); }
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) {
      const p = spread();
      stage.zoomBy(p.d / pinch.d, p.x, p.y, true);
      if (shown || reading) stage.panBy(p.x - pinch.x, p.y - pinch.y); else stage.look.drag(p.x - pinch.x, p.y - pinch.y, stage.angle, performance.now());
      pinch = p;
      return;
    }
    if (hold?.mode === "game") { if (e.pointerId === hold.id) game?.move?.(e.clientX, e.clientY); return; }
    if (hold?.bar && e.pointerId === hold.id) { slide(hold.bar, stage.pick(e.clientX, e.clientY)); return; }
    if (hold && e.pointerId === hold.id) {
      if (hold.scene !== scene()) return;
      const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
      if (!hold.moved && Math.hypot(dx, dy) > (game?.close || game?.still ? 12 : 5)) {   // 凑近按键的时候，手滑一点不算拖
        hold.moved = true;
        if (hold.songs && Math.abs(dy) > Math.abs(dx)) hold.mode = "songs"; // 按住歌单上下拖是翻歌单，左右拖还是换台、转身
        if (hold.mode === "look") { stage.look.hold(); game?.drag?.(); }
        stage.hover(null);
        canvas.style.cursor = "grabbing";
      }
      if (hold.mode === "pet") { // 手还在她头上就是摸头；一直划到头外面，是想转身
        const far = Math.hypot(dx, dy);
        hold.far = Math.max(hold.far ?? 0, far);
        if (hold.far - far > 12) hold.rub = true;
        if (hold.rub || far < (e.pointerType === "touch" ? 56 : 120) || stage.pick(e.clientX, e.clientY)?.part === "head") {
          if (hold.moved) stage.neko.stroke(Math.hypot(e.clientX - hold.px, e.clientY - hold.py));
          hold.px = e.clientX; hold.py = e.clientY;
          return;
        }
        hold.mode = "look";
        stage.look.hold();
      }
      if (hold.moved && hold.mode === "book") stage.shelf.drag(e.clientX - hold.px, e.clientY - hold.py);
      else if (hold.moved && hold.mode === "show" && stage.zoomed) stage.panBy(e.clientX - hold.px, e.clientY - hold.py);
      else if (hold.moved && hold.mode === "show") { // 拖过大约半张图的宽度换一张
        const wide = Math.min(innerWidth * .5, innerHeight * .8), d = (e.clientX - hold.px) / wide, t = performance.now();
        stage.gallery.drag(d);
        hold.speed = hold.speed * .6 + d / Math.max(4, t - hold.at) * 1000 * .4;
        hold.at = t;
      } else if (hold.moved && hold.mode === "songs") {
        const d = (hold.py - e.clientY) * stage.grain, t = performance.now();
        stage.monitor.scroll(d, 200);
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
    if (hold?.mode === "game") return;  // 按着的这一下归游戏，别的手指先不理
    if (!e.button && !fingers.size && game?.press?.(pick(e.clientX, e.clientY), e.clientX, e.clientY)) {
      hold = { id: e.pointerId, mode: "game" };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 2 && game?.still) { hold = null; return; }
      if (fingers.size === 2) { // 第二根手指放下来：改成双指缩放
        if (reading) stage.shelf.release(); else if (!shown) stage.look.hold();
        if (hold?.songs) stage.monitor.drop();
        hold = stage.neko.hands.finger = null;
        pinch = spread();
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (fingers.size > 2) return;
    }
    if (e.button || hold) return;
    const hit = pick(e.clientX, e.clientY), touch = e.pointerType === "touch";
    if (touch && hit?.name === "neko") stage.neko.hands.finger = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, n: 0, moved: false, speed: 0, at: performance.now(), scene: scene(), mode: reading ? "book" : shown ? "show" : game?.still ? "still" : game ? "look" : hit?.name === "dial" ? "dial" : hit?.part === "head" ? "pet" : touch && hit?.name === "screen" ? "swipe" : "look" };
    canvas.setPointerCapture(e.pointerId);
    hold.bar = bar(hit);
    if (hold.bar) slide(hold.bar, hit);
    hold.songs = songs(hit);
    if (hold.songs) hold.caught = stage.monitor.grab() && touch; // 歌单还在滑的时候点一下，只是让它停住
  });
  const end = (e, click) => {
    fingers.delete(e.pointerId);
    stage.neko.hands.finger = null;
    if (pinch) { if (fingers.size < 2) { pinch = null; if (stage.look.held) stage.look.release(performance.now()); } return; }
    if (!hold || e.pointerId !== hold.id) return;
    const h = hold, dx = e.clientX - h.x, dy = e.clientY - h.y;
    hold = null;
    if (h.mode === "game") { game?.lift?.(e.clientX, e.clientY); return; }
    if (h.songs) stage.monitor.drop(h.mode === "songs" && performance.now() - h.at < 90 ? h.speed : 0);
    if (h.bar) { if (h.bar === "seek") { if (click) player.seek(player.scrub ?? 0); player.scrub = undefined; } return; }
    stage.twist = 0;
    const hit = pick(e.clientX, e.clientY);
    if (h.scene !== scene()) { /* 作废 */ }
    else if (reading) { if (h.moved) stage.shelf.release(); else if (click) { if (hit) flip(); else shut(); } }
    else if (shown) {
      if (h.moved) { if (h.mode === "show" && stage.gallery.dragging) stage.gallery.release(performance.now() - h.at < 90 ? h.speed : 0); }
      else if (click && !hit) hide();
      else if (click && hit.name === "card" && hit.i !== stage.gallery.picked) { stage.gallery.go(hit.i); sound.click(); }
    } else if (!h.moved) { if (click && !h.caught) act(hit); }
    else if (h.mode === "look") stage.look.release(performance.now());
    else if (h.mode === "swipe" && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) tune(now + (dx < 0 ? 1 : -1));
    if (e.pointerType !== "touch") point(e);
  };
  canvas.addEventListener("pointerup", e => end(e, true));
  canvas.addEventListener("pointercancel", e => end(e, false));
  let wheeled = -999, rolling = false;  // 滚轮上次什么时候转的，这一下滚的是不是歌单。一口气滚下来中途指到了别处，也接着滚原来的
  canvas.addEventListener("wheel", e => {
    e.preventDefault();                 // 触控板捏合时别把整个网页放大
    if (game?.wheel?.(e) || game?.still) return;
    if (game?.close && !reading) { if (Math.abs(e.deltaY) * (e.deltaMode ? 33 : 1) > 24) game.away(); return; }
    const k = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1;
    if (e.timeStamp - wheeled > 250) rolling = Math.abs(e.deltaY) >= Math.abs(e.deltaX) && songs(stage.pick(e.clientX, e.clientY));
    wheeled = e.timeStamp;
    if (rolling && !e.ctrlKey) stage.monitor.scroll(e.deltaY * k * 1.32); // 滚轮转一格，歌单走两行
    else if (!shown && !reading && !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { // 触控板左右划：转身
      stage.look.push(e.deltaX * k * .0018 / stage.zoom);
      clearTimeout(settle);
      settle = setTimeout(() => stage.look.settle(), 180);
    } else stage.zoomBy(Math.exp(-e.deltaY * k * (e.ctrlKey ? .01 : .0017)), e.clientX, e.clientY);
  }, { passive: false });
}

// ---- 摆设点了以后要网页做的事。有的要等动作演完，轮到时要是已经在看别的，就算了
const free = () => !game && !shown && !reading && !page && !slip && !board && !root.classList.contains("listing");
let fading;
/** 网站现在是哪一版，见 tools/fresh.js。连不上就是空的 */
const latest = async () => { try { const r = window.build && await fetch("/build.txt?" + Date.now(), { cache: "no-store" }); return r?.ok ? await r.text() : ""; } catch { return ""; } };
/** 取不到就隔一会儿再取，一共三回。网站更新过就不等了：这一页要的旧文件已经没了。最后抛出来的错上写着 lost：网站连得上，是东西没了，刷新一次多半就有 */
async function insist(get, left = 2) {
  try { return await get(); } catch (e) {
    const live = await latest();
    if (!left || live && live !== window.build) throw Object.assign(e, { lost: !!live });
    await new Promise(r => setTimeout(r, 1500));
    return insist(get, left - 1);
  }
}
/** 东西没了：刷新一次，进屋以后接着开 what（见开头的 redo） */
function renew(what) {
  leaving = true;
  try { sessionStorage.setItem("play", what); } catch { /* 不让存，就得自己再来一次 */ }
  history.replaceState(history.state, "", address()); // 刚选中就点的，这时还没记进地址栏，刷新完会选错
  location.reload();
}
const deeds = {
  /** 点音箱、耳机只会开始放歌，不会把正在放的停掉；平板上画着暂停键，点了才停 */
  music(pause) { if (!player.songs.length) return; if (pause) player.toggle(); else if (!player.playing) player.play(); },
  project(id) { const n = projects.findIndex(p => p.id === id); if (n >= 0 && free()) { choose(n); tune(PROJECTS); } },
  gallery() { if (free()) show(stage.facing()); },
  /** 礼物盒里的今日运势。叫的时候就去取，返回的函数过会儿再叫，才真的摊开：at 去问礼物盒这会儿在屏幕上的哪儿，要是已经在点别的了就说不用 */
  luck() {
    const load = slips();
    return at => load.then(s => { const p = free() && at(); if (p) unfold(s, p); }).catch(e => console.warn(e));
  },
  /** 门锁连着按了五下：锁马上变红，等代码、图和书架都好了就停电。get 去取 blackout.js；go 是 false 时只先取，不停电 */
  async blackout(get, go) {
    const again = go && redo === "blackout"; // 刚为它刷新过一次
    if (go) redo = null;
    if (game || go && (!free() || indoor)) return;
    const load = insist(() => get().then(m => m.prepare().then(() => m)));
    if (!go) { load.catch(() => {}); return; }
    const { lock } = stage.toys;
    lock.alarm = true; lock.draw();
    let dark;
    try {
      const slow = new Promise((_, no) => setTimeout(no, 9e4, new Error("等了一分半还没取完"))), [{ Blackout }] = await Promise.race([Promise.all([load, stage.books]), slow]); // 刚进屋就来按的，书架还没下完。没齐之前屋里照常，锁一直红着
      if (!free() || indoor) return;
      game = dark = new Blackout({ stage, sound, player, ask: { read: i => read(i), reading: () => reading, shut: () => shut(), photo: deeds.photo, paper(on) { if (!on) { if (history.state?.paper) history.back(); } else if (!history.state?.paper) history.pushState({ paper: 1 }, "", location.href); }, over() { game = null; paint(); zone(stage.zone); setTimeout(() => stage?.toys?.arm(), 4000); } } });
      if (import.meta.env.DEV) window.__game = game;
      lock.alarm = false;                 // 往后锁上画什么归它管
      await game.start();
    } catch (e) {
      console.warn(e);
      if (dark) { dark.stop(); game = null; }
      if (e.lost && !again && free() && !indoor) renew("blackout"); else sound.buzz(); // 等的时候玩别的去了，就别刷新
    } finally { if (lock.alarm && !leaving) { lock.alarm = false; lock.draw(); } }   // 没停成电，锁变回原样
  },
  photo(shot, title) { // 书架上的相机拍的：一张拍立得从下面滑上来，过一会儿自己收走
    const { year, month, day, hour, minute } = tokyo();
    shot.toBlob(b => {
      URL.revokeObjectURL($("photo-img").src);
      $("photo-img").src = $("photo").href = URL.createObjectURL(b);
      $("photo").download = `harukili-${year}${month}${day}-${hour}${minute}.jpg`;
      $("photo-day").textContent = title ?? `${year}.${month}.${day}`;
      $("photo").classList.add("on");
      clearTimeout(fading);
      fading = setTimeout(() => $("photo").classList.remove("on"), 9000);
    }, "image/jpeg", .92);
  },
};
$("photo").addEventListener("click", () => setTimeout(() => $("photo").classList.remove("on"), 400));

/** 第一次来：镜头往右带一眼，露出墙上的图库再回来。有人先动手了就不带；网慢、右墙还没下完就先等着 */
function welcome() {
  const memo = v => { try { return v ? localStorage.setItem("been", v) : localStorage.getItem("been"); } catch { return null; } };
  if (memo()) return;
  const kinds = ["pointerdown", "keydown", "wheel"], quit = () => { clearInterval(wait); stage?.look.stop(); for (const k of kinds) removeEventListener(k, quit, true); };
  const wait = setInterval(() => {
    if (document.hidden || !stage?.shown("right")) return;
    clearInterval(wait);
    if (free() && now === 0) { stage.look.glance(); memo(1); }
  }, 900);
  for (const k of kinds) addEventListener(k, quit, true);
}

function zone(z) {
  root.classList.toggle("away", z !== "front");
  if (z !== "front") for (const k of ["wall", "shelf"]) root.classList.toggle(k, z === k); // 转回桌前时先留着，等那一栏淡出去
  if (shown || reading) return;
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
  picked(chosen);
  paint();
}

// ---- 开机
if (history.state?.page) history.replaceState(null, ""); // 上面盖着网页的时候刷新的：网页没了，记的也清掉
paint();
addEventListener("popstate", route);
addEventListener("hashchange", route);
(async () => {
  try {
    const [{ Stage }] = await Promise.all([import("./stage.js"), ready]); // 墙上挂几张，进屋前就要定下来
    stage = new Stage($("stage"), channels, { calm, lite, player, tag: matchMedia("(hover: hover)").matches ? $("tag") : null });
    if (import.meta.env.DEV) Object.assign(window, { __stage: stage, __player: player }); // 本地截封面图用，正式构建里没有
    await stage.load(p => { $("load").textContent = `正在开机 ${Math.round(p * 100)}%`; });
    stage.onproject = picked;
    stage.monitor.chosen = chosen;
    stage.tune(now, true);
    if (player.songs.length) player.wire(); // 接声卡要几十毫秒，趁还没进屋先接好
    const ms = stage.probe();
    if (ms > 160) throw new Error(`3D 太慢（每帧 ${Math.round(ms)} 毫秒），改用静态画面`);
    stage.onzone = zone;
    measure();
    stage.onshelf = () => {
      $("pull").disabled = false;
      stage.shelf.onback = () => sound.thud();
      if (where().book) read(stage.shelf.find(where().book), false);
    };
    // 猫娘说话：气泡跟着她的头走
    const meow = $("meow"), { neko } = stage;
    let quiet = 0;
    /** 断成两行时第二行从哪儿起：靠中间的标点后面。没有标点就从正中间 */
    const half = list => {
      const wide = list.map(c => (c.length > 1 ? 3 : 1)), all = wide.reduce((a, b) => a + b); let run = 0, best = Math.ceil(list.length / 2), far = Infinity;
      for (let i = 1; i < list.length; i++) { run += wide[i - 1]; const d = Math.abs(run - all / 2); if (/[，！？…～♪☆♥]/.test(list[i - 1]) && !/[，！？…～♪☆♥]/.test(list[i][0]) && d < far && d < all * .3) { far = d; best = i; } }
      const word = i => /^[A-Za-z]$/.test(list[i - 1] ?? "") && /^[A-Za-z]$/.test(list[i] ?? ""); let end = best;   // 别把英文名字从中间断开
      while (word(end)) end++;
      if (end < list.length) return end;
      while (word(best)) best--;
      return best;
    };
    neko.onsay = (text, sec) => { // 一个字一个字冒出来，和嘴对得上；颜文字整个一起冒。窄的屏幕一行放不下，就断成两行
      const list = text.match(/Σ?\([^()\u4e00-\u9fff]{2,}\)(?:zzZ|[ノ♪☆])?|[^]/gu), put = cut => {
        meow.classList.toggle("two", !!cut);
        meow.firstElementChild.replaceChildren(...list.flatMap((c, i) => { const b = document.createElement("b"); b.textContent = c; b.style.animationDelay = `${i * 55}ms`; return i && i === cut ? [document.createElement("br"), b] : [b]; }));
      };
      put(); if (meow.offsetWidth > innerWidth - 20) put(half(list));
      meow.classList.add("on");
      quiet = performance.now() + sec * 1000;
    };
    neko.onpurr = on => sound.rumble(on);
    neko.onsfx = (k, v) => ({ tinkle: () => sound.tinkle(v), swish: () => sound.swish(), catch: () => sound.grab(), clap: () => sound.clap() })[k]?.();      // 碰到挂坠、挥爪、击掌
    me.then(async who => {
      if (!who.owner) import("./neko-lines.js").then(m => { neko.temper.book = m.LINES; }, e => console.warn(e)); // 对来客说的话。主人的在他自己的盒子里
      neko.temper.know(who, { pics: pictures.length, songs: player.songs.length }, () => player.playing);
    });
    document.documentElement.addEventListener("mouseleave", e => { if (e.clientY < 4 && performance.now() > 45000) neko.tell("leave"); }); // 鼠标往标签页那边去了，像是要走
    const follow = () => {
      requestAnimationFrame(follow);
      if (!quiet) return;
      const p = neko.mesh.visible && !shown && neko.above(stage.camera);
      if (!p || performance.now() > quiet) { quiet = 0; meow.classList.remove("on"); return; }
      const w = meow.offsetWidth / 2 + 10, top = $("tools").getBoundingClientRect().bottom + meow.firstElementChild.offsetHeight + 6; // 别盖住右上角的歌名和按钮
      const x = Math.min(innerWidth - w, Math.max(w, p[0])), end = Math.max(0, w - 36);
      meow.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(top, p[1]))}px)`;
      meow.style.setProperty("--tip", `${Math.round(Math.min(end, Math.max(-end, p[0] - x)))}px`); // 贴着屏幕边、气泡挪不过去的时候，尖角还指着她
    };
    follow();
    stage.run();
    wire($("stage"));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      root.classList.add("live");
      setTimeout(() => {
        stage.started = true;
        stage.loadRest();
        toysIn(stage.loadToys(sound, deeds));
        if (redo === "blackout") toys.then(() => stage.toys?.raid()).catch(e => console.warn(e)); // 刚为它刷新过的，接着停电、接着开
        else if (now === PROJECTS && projects[chosen].play) { if (redo === projects[chosen].play) play(chosen, true); else code(chosen).catch(() => {}); } // 从链接直接进来的，代码先取来
        Promise.all([toys, stage.books]).then(() => stage.toys?.arm()).catch(e => console.warn(e));
        toys.then(() => localStorage.getItem("cats") && cats("wake", { stage, sound, player })).catch(e => console.warn(e)); // 窗台上放过东西的，看看猫来了没有
        toys.then(slips).catch(e => console.warn(e)); // 今天的签先备好。等点了礼物盒再取的话，网慢时彩纸喷完了卡还没来
        guests();
        const { pic, book } = where();
        if (pic >= 0) show(pic, false);
        greet();
        if (now === 0 && pic < 0 && !book && !page && !redo) welcome();
      }, calm ? 0 : 700);
    }));
    addEventListener("pageshow", e => { if (e.persisted) { stage.leave(); root.classList.remove("diving"); } });
  } catch (err) { // 没有 WebGL 或加载失败：退回静态画面，网页照样都能打开
    console.warn(err);
    flat();
    greet();
    guests();
  }
})();

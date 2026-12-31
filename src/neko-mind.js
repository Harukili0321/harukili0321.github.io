// 猫娘在想什么：屋里有事她有反应，没事的时候自己找点事做，困了会打瞌睡，被戳烦了会不理人。
// 什么事配什么表情、动作、姿势、小符号、哪一组话，都在 REACT 里；闲着时做什么在 ACTS 里。表情见 neko-face.js，动作见 neko-moves.js，姿势见 neko-spots.js 的 alt，话见 neko-lines.js
import { tokyo } from "./tokyo.js";
import { now as clock } from "./sun.js";

const any = a => (Array.isArray(a) ? a[Math.floor(Math.random() * a.length)] : a), between = (a, b) => a + Math.random() * (b - a), span = v => (Array.isArray(v) ? between(...v) : v);

/** 有事的时候。face 表情（写几个就挑一个），secs 留几秒，now 马上变脸不等眨眼；then 接着换成哪个；move 动作；fx 旁边冒出来的小符号；
    puff 尾巴炸毛，炸几成；pose 换哪个姿势（那一处有才换），stay 换几秒；say 开口的可能有几成，line 说哪一组（不写就和这件事同名）；gap 隔几秒才再有反应；rank 多要紧，大的打断小的；look 看一眼那边；wait 人回来了、看得见她了再反应 */
const REACT = {
  // 见面
  back: { face: "star", then: "happy", move: "bounce", fx: "spark", say: 1, gap: 90, rank: 3, wait: 9 },
  pageback: { face: ["happy", "wonder"], move: "tilt", say: 1, gap: 20, rank: 2, wait: 9 },
  leave: { face: "teary", secs: 3.4, move: "tilt", fx: "sweat", say: 1, gap: 900, rank: 3 },
  // 碰她
  tail: { face: "wow", secs: .9, now: true, then: ["pout", "shy"], move: "startle", puff: 1, fx: "bang", pose: "cover", stay: 3.2, say: 1, gap: 0, rank: 4 },
  ear: { face: ["blush", "shy"], move: "shiver", say: 1, gap: 0, rank: 4 },
  nose: { face: "peep", secs: .75, now: true, then: ["shy", "happy", "pout"], say: .9, line: "near", gap: 0, rank: 4 },
  // 脸颊：键是看的人的左右，她自己说的左右正好反过来
  cheekl: { face: "pokel", secs: 1.3, now: true, then: ["pout", "happy", "shy"], move: "leanr", say: .85, line: "cheekr", gap: 0, rank: 4 },
  cheekr: { face: "poker", secs: 1.3, now: true, then: ["pout", "happy", "shy"], move: "leanl", say: .85, line: "cheekl", gap: 0, rank: 4 },
  ahoge: { face: "lookup", secs: 1.7, now: true, then: ["pout", "happy"], say: .9, gap: 0, rank: 4 },
  pin: { face: "proud", secs: 2.4, now: true, fx: "spark", say: .85, gap: 0, rank: 4 },
  hand: { face: "laugh", secs: 2.2, now: true, then: "smile", move: "bounce", fx: "paw", say: .9, gap: 0, rank: 4 },
  sneeze: { face: "yawn", secs: .62, now: true, then: "wow", move: "sneeze", say: 1, gap: 40, rank: 4 },
  // 手划来划去，没点
  "felt.tail": { face: ["wonder", "pout"], secs: 2.2, move: "tilt", fx: "what", say: .8, gap: 18, rank: 2 },
  "felt.ahoge": { face: "lookup", secs: 1.8, say: .7, gap: 18, rank: 2 },
  // 逗猫
  caught: { face: "laugh", secs: 2.4, now: true, then: "smile", fx: "paw", say: .85, gap: 0, rank: 4 },
  missed: { face: "huh", secs: 1.6, now: true, fx: "swipe", say: .55, gap: 0, rank: 4 },
  weary: { face: "pout", secs: 3, then: "happy", move: "sigh", fx: "sweat", say: 1, gap: 0, rank: 4 },
  // 听歌：戴上耳机
  phones: { face: "sing", secs: 4.6, move: "swing", fx: "note", say: .5, gap: 90, rank: 1 },
  annoy1: { face: "pout", secs: 3.6, now: true, move: "shake", fx: "puff", pose: "hips", stay: 3.8, say: 1, gap: 0, rank: 5 },
  annoy2: { face: "hmph", secs: 4.6, move: "hmph", fx: "anger", pose: "hips", stay: 4.8, say: 1, gap: 0, rank: 5 },
  annoy3: { face: "teary", secs: 5, move: "sigh", fx: "sweat", pose: "cover", stay: 5, say: 1, gap: 0, rank: 5 },
  forgive: { face: ["blush", "happy"], move: "nod", fx: "flower", say: 1, gap: 8, rank: 3 },
  near: { face: "wonder", secs: 2.6, move: "tilt", fx: "what", pose: "peek", stay: 3, say: .45, gap: 38, rank: 1 },
  zoom: { face: "shy", secs: 3.2, now: true, move: "back", pose: "cover", stay: 3.2, say: 1, gap: 40, rank: 3 },
  dizzy: { face: "dizzy", secs: 3.4, now: true, move: "dizzy", say: 1, gap: 22, rank: 3, wait: 5 },
  // 窗外和灯
  thunder: { face: "wow", secs: 1.5, now: true, then: "shy", move: "startle", puff: 1, fx: "bang", pose: "cover", stay: 3, say: .7, gap: 34, rank: 4 },
  rainoff: { face: "wonder", move: "tilt", say: .9, gap: 16, rank: 2 },
  rainon: { face: "calm", say: .7, gap: 16, rank: 1 },
  rainsound: { face: "happy", fx: "note", say: .8, gap: 60, rank: 1 },
  sunset: { face: "happy", secs: 4, fx: "flower", say: 1, gap: 7200, rank: 1 },
  lightoff: { face: "wow", secs: 1.1, now: true, then: "huh", move: "startle", puff: .7, say: 1, gap: 14, rank: 3 },
  lighton: { face: "happy", say: .8, gap: 14, rank: 2 },
  neon: { face: "huh", fx: "what", say: .9, gap: 24, rank: 2, look: true },
  recolor: { face: "star", move: "bounce", fx: "spark", say: .55, gap: 9, rank: 2 },
  cat: { face: ["star", "wonder"], secs: 3.2, pose: "watch", stay: 3, fx: "paw", gap: 20, rank: 2 },   // 窗外来了流浪猫（games/cats.js），她还没有台词，只用表情
  catsnap: { face: "love", secs: 3, move: "bounce", fx: "heart", gap: 4, rank: 2 },
  hour: { face: "calm", move: "nod", say: 1, gap: 1800, rank: 1 },
  // 摆设
  keyboard: { face: ["wonder", "calm"], say: .4, gap: 24, rank: 1, look: true },
  mouse: { face: "star", secs: 2.8, now: true, move: "bounce", fx: "bang", say: .9, gap: 16, rank: 2, look: true },
  ramen: { face: "love", secs: 3, fx: "heart", say: .9, gap: 14, rank: 2, look: true },
  bonsai: { face: "star", fx: "flower", say: .8, gap: 14, rank: 2, look: true },
  plant: { face: ["pout", "huh"], say: .7, gap: 18, rank: 1, look: true },
  robot: { face: "wonder", secs: 3, say: .8, gap: 20, rank: 2, look: true },
  globe: { face: "wonder", say: .7, gap: 20, rank: 1, look: true },
  cube: { face: "wonder", say: .7, gap: 20, rank: 1, look: true },
  camera: { face: "wink", secs: 3, fx: "spark", pose: ["hug", "peace"], stay: 4, say: .9, gap: 12, rank: 3 },
  paw: { face: "nya", secs: 2.6, move: "tilt", fx: "prints", gap: 6, rank: 2, look: true },
  gift: { face: "star", secs: 3, move: "bounce", fx: "spark", gap: 6, rank: 2, look: true },
  figure: { face: ["wow", "wonder"], fx: "what", say: .9, gap: 16, rank: 2, look: true },
  cold: { face: "wow", secs: 2.6, move: "shiver", fx: "puff", say: .9, gap: 14, rank: 2 },
  plush: { face: "pout", secs: 3, say: .9, gap: 8, rank: 2 },
  pillow: { face: "pout", secs: 3, move: "shiver", say: .9, gap: 8, rank: 2 },
  gameover: { face: "teary", fx: "sweat", say: 1, gap: 10, rank: 2, wait: 6 },
  record: { face: "star", move: "bounce", fx: "spark", say: 1, gap: 10, rank: 3, wait: 6 },
  glance: { face: ["wonder", "calm", "peep"], secs: 1.8, gap: 5, rank: 0, look: true },       // 别的东西：看一眼
  // 换台、看画、看书、听歌
  "ch.home": { face: "calm", pose: "watch", stay: 3, say: .3, gap: 12, rank: 1 },
  "ch.projects": { face: ["star", "wonder"], pose: "watch", stay: 3.4, say: .5, gap: 12, rank: 1 },
  "ch.gallery": { face: ["happy", "wonder"], pose: "watch", stay: 3.4, say: .5, gap: 12, rank: 1 },
  "ch.music": { face: "happy", pose: "watch", stay: 3.4, fx: "note", say: .5, gap: 12, rank: 1 },
  "ch.next": { face: "huh", pose: "watch", stay: 3, fx: "what", say: .5, gap: 12, rank: 1 },
  look: { face: ["wonder", "happy", "calm"], pose: ["look", "look", "pick"], stay: 3.8, say: .28, gap: 1.2, rank: 1 },
  gclose: { face: "happy", move: "tilt", fx: "flower", say: 1, gap: 20, rank: 2, wait: 9 },
  book: { face: "amused", say: .3, gap: 40, rank: 0 },
  bookback: { face: "wonder", then: "happy", pose: "hug", stay: 5, say: 1, gap: 12, rank: 2, wait: 9 },
  play: { face: "happy", fx: "note", move: "nod", say: .6, gap: 20, rank: 1 },
  pause: { face: "huh", fx: "what", say: .6, gap: 20, rank: 1 },
  next: { face: ["happy", "star"], fx: "note", say: .45, gap: 16, rank: 1 },
  loud: { face: "pout", secs: 2.6, now: true, move: "back", puff: .7, fx: "sweat", say: 1, gap: 26, rank: 3 },
  mute: { face: "huh", say: .8, gap: 20, rank: 1 },
  // 运势和留言板
  "luck.good": { face: "star", secs: 3.6, move: "bounce", fx: "spark", pose: ["cheer", "peace"], stay: 4, say: 1, gap: 4, rank: 3, wait: 9 },
  "luck.fine": { face: "happy", secs: 3.2, move: "nod", fx: "flower", say: 1, gap: 4, rank: 3, wait: 9 },
  "luck.bad": { face: "teary", secs: 1.8, then: "smile", fx: "sweat", pose: "cheer", stay: 4.4, say: 1, gap: 4, rank: 3, wait: 9 },
  board: { face: "wonder", say: .7, gap: 60, rank: 1, wait: 6 },
  like: { face: "love", secs: 3.4, move: "bounce", fx: "heart", pose: "peace", stay: 3.6, say: 1, gap: 4, rank: 4, wait: 9 },
  sent: { face: "star", secs: 3.6, then: "happy", move: "bounce", fx: "heart", pose: "cheer", stay: 3.8, say: 1, gap: 4, rank: 4, wait: 9 },
};
/** 点了哪样摆设算哪件事。没写的就看一眼；写 null 的不理 */
const TOYS = { keyboard: "keyboard", mouse: "mouse", ramen: "ramen", bonsai: "bonsai", succulent: "plant", vine: "plant", plant: "plant", planter: "plant", vacuum: "robot", globe: "globe", cube: "cube", camera: "camera", paw: "paw", gift: "gift", figure: "figure", aircon: "cold", plush: "plush", pillow: "pillow", cushion: "pillow", starcushion: "pillow", duvet: "pillow",
  switch: null, loop: null, umbrella: null, stand: null, doormat: null, speaker: null, headphones: null, tablet: null, hexes: null, window: null, floor: null, pad: null, piece: null, sign: null, door: null, lock: null, exit: null };
/** 睡着的时候只理会这几样，别的顶多动动耳朵 */
const STIR = ["plush", "pillow", "cold", "poke.bed"];

/** 闲着的时候。w 多常挑到（可以看情况），pose、stay、face、secs、move、fx、say、line 同上 */
const ACT = {
  chin: { w: 3, pose: "chin", stay: [8, 14], face: ["calm", "calm", "happy", "think"], secs: 3 },
  watch: { w: 2, pose: "watch", stay: [3.2, 5.2], face: ["calm", "wonder", "happy"], secs: 3 },
  nya: { w: .5, face: ["nya", "meow"], secs: 2.3, move: "tilt", fx: "prints" },
  wink: { w: .5, face: "wink", secs: 1.8, fx: "spark" },
  think: { w: 1.2, face: "think", secs: 3 },
  tilt: { w: 1.4, face: ["calm", "wonder"], secs: 2.4, move: "tilt" },
  hum: { w: m => (m.playing ? 4 : 0), face: "sing", secs: 5.6, move: "swing", fx: "note", say: .3 },
  yawn: { w: m => m.tired * 5, face: "yawn", secs: 2.2, move: "stretch", say: .45 },
  look: { w: 2.4, pose: "look", stay: [3, 5], face: ["wonder", "calm", "happy"], secs: 3 },
  pick: { w: 1.8, pose: "pick", stay: [4, 6.5], face: ["think", "wonder", "calm"], secs: 3.4 },
  nuzzle: { w: 2.2, face: ["happy", "blush"], secs: 2.8, move: "nuzzle" },
  show: { w: 1.2, pose: "show", stay: [2.8, 4], face: ["smile", "happy"], secs: 3 },
  peace: { w: .7, pose: "peace", stay: [2.2, 3.2], face: ["wink", "smile", "nya"], secs: 2.6, fx: "spark" },
  cheer: { w: .5, pose: "cheer", stay: [2.2, 3], face: ["smile", "nya"], secs: 2.6, move: "bounce" },
  hips: { w: .7, pose: "hips", stay: [2.8, 4], face: "proud", secs: 3 },
  peek: { w: 1, pose: "peek", stay: [2, 3], face: ["wonder", "calm"], secs: 2.4 },
  page: { w: 7, pose: "turn", stay: .46 },
  amused: { w: 1.6, face: "amused", secs: 2.8, move: "giggle" },
  gasp: { w: .9, face: "gasp", secs: 2.2, fx: "bang" },
  moved: { w: .7, face: "moved", secs: 3.4, move: "sigh" },
  racy: { w: .5, face: "racy", secs: 3.2, fx: "puff" },
  dream: { w: 2, face: "dream", secs: 3 },
};
const ACTS = {
  pc: ["chin", "watch", "nya", "wink", "think", "tilt", "hum", "yawn"], top: ["chin", "watch", "nya", "wink", "think", "tilt", "hum", "yawn"],
  corner: ["look", "pick", "nuzzle", "nuzzle", "tilt", "hum", "yawn", "wink"], backr: ["look", "show", "peace", "cheer", "hips", "tilt", "hum", "yawn", "think"],
  shelf: ["page", "amused", "gasp", "moved", "racy", "peek", "yawn"], bed: ["dream"],
};
/** 被点了一下，没烦的时候 */
const HELLO = [["smile", "nod"], ["wink", null, "spark"], ["happy", "giggle"], ["wonder", "tilt", "what"], ["nya", "tilt", "prints"], ["laugh", "bounce"], ["star", "bounce", "spark"], ["meow", null, "paw"]];

export class Mind {
  constructor(neko) {
    this.neko = neko;
    this.t = 0; this.again = {}; this.rank = 0; this.until = 0;    // 手上这件事多要紧、到什么时候
    this.after = null;                                              // 接着换的表情
    this.later = [];                                                // 等看得见她了再反应的
    this.next = 8; this.last = [];                                  // 多久以后自己找点事做；刚做过的
    this.mute = 0;                                                  // 这会儿先别自己开口
    this.pokes = 0; this.cross = 0; this.calmed = 0;                // 被戳了几下；烦到第几级；还要多久消气
    this.nap = 0; this.still = 0; this.nod = 0;                     // 0 醒着，1 打瞌睡，2 睡着了；多久没人动了
    this.spin = 0; this.petted = 0;                                 // 转了多少圈；一口气摸了多久
    this.hold = false;                                              // 上面盖着留言板、运势之类的东西
    this.was = null;                                                // 上一帧屋里的样子
  }

  /** 这会儿归不归她自己做主：停电的时候由剧情说了算 */
  get free() { const n = this.neko; return !!n.a?.face && !n.stay && !n.mute && !n.out && !document.documentElement.classList.contains("dark"); }
  get where() { return this.neko.name === "backr" ? "backr" : this.neko.by; }

  /** 屋里出了件事。d：point 在屋里哪儿，n、h、t 填进话里的数 */
  tell(k, d = {}) {
    if (k === "toy") { const to = TOYS[d.k]; if (to === null || to === "robot" && !d.on) return; k = to ?? "glance"; }
    const r = REACT[k];
    if (!r) return;
    this.still = 0;
    const seen = this.free && this.neko.mesh.visible && this.neko.k === 1 && !this.hold && !this.gone;
    if (!seen) { if (r.wait) { this.later = this.later.filter(q => q.k !== k); this.later.push({ k, d, end: performance.now() + r.wait * 1000 }); } return; }
    this.react(k, d);
  }

  react(k, d = {}) {
    const { neko } = this, r = REACT[k], t = this.t, asleep = neko.spot.asleep;
    if (t < (this.again[k] ?? 0) || (this.rank > r.rank && t < this.until)) return false;
    if (asleep && !this.up && !STIR.includes(k)) { if (r.rank > 1) neko.ears = 1; return false; }
    if (this.nap && !asleep) this.wake(r.rank > 1);
    this.again[k] = t + (r.gap ?? 6);
    this.rank = r.rank; this.until = t + Math.max(1.2, span(r.secs ?? 2.4));
    const read = neko.a.name === "read" && !r.pose && !["amused", "gasp", "moved", "racy"].includes(r.face);
    if (read && r.rank > 0) neko.act("peek", 2.8);                 // 看着书的时候，有动静就从书后面探出眼睛来
    if (r.pose) neko.act(any(Array.isArray(r.pose) ? r.pose.filter(p => neko.spot.alt?.[p]) : r.pose), r.stay ?? 3);
    if (r.look && d.point) neko.attend(d.point, 1.6);
    this.wear(asleep && !this.up ? { ...r, face: "sleep", then: null } : r, r.now);
    this.next = Math.max(this.next, 5 + Math.random() * 4);
    if (Math.random() < (r.say ?? 0)) this.speak(r.line ?? k, d, r.rank);
    return true;
  }

  /** 换上表情、做动作、冒小符号 */
  wear({ face, secs = 2.4, then, move, fx, puff }, now) {
    const { neko } = this, s = span(secs);
    if (face) neko.face.show(any(face), s, now);
    this.after = then ? [this.t + s, any(then)] : null;
    if (move) neko.play(move);
    if (puff) neko.hands.startle(puff);
    if (fx) neko.pop(fx);
  }

  /** 说哪一组里的一句。刚说过话就先不说，要紧的除外 */
  speak(line, d = {}, rank = 1) {
    const { neko } = this;
    if (rank < 2 && this.t < this.mute) return;
    let text = neko.temper.line(line);
    if (!text || /\{(\w)\}/.test(text) && d[/\{(\w)\}/.exec(text)[1]] === undefined) return;
    neko.say(text.replace(/\{(\w)\}/g, (_, k) => d[k]));
    this.mute = this.t + 7 + Math.random() * 5;
  }

  /** 刚走到一处、你看见她了。first 是今天头一回见面 */
  arrive(first) {
    const { neko } = this, s = neko.spot;
    this.next = between(4, 8); this.rank = 0; this.up = false; this.after = null;
    neko.face.reset(neko.baseFace());
    this.nap = neko.sink = 0;
    if (s.asleep || neko.calm) return;
    if (first) { neko.face.show("smile", 3); neko.pop("spark"); return; }
    if (s.art === "read") { if (Math.random() < .6) this.next = 1.3; return; }                 // 你一来，她多半从书后面看你一眼
    if (Math.random() < .3 && s.alt?.look) { neko.waving = 0; neko.act("look", between(1.6, 2.6)); neko.face.show("calm", 1); this.next = 2.8; this.caught = true; return; }   // 有时候她正看着画，过一会儿才发现你
    neko.face.show(any(["smile", "nya", "happy"]), 2.8);
  }

  /** 主人回来了。sulk：太久没来，先闹一下别扭再高兴 */
  glad(sulk) { const { neko } = this; if (neko.spot.asleep) return; this.rank = 3; this.until = this.t + 3; neko.face.show(sulk ?? "star", sulk ? 1.8 : 2.6, true); this.after = [this.t + (sulk ? 1.8 : 2.6), "happy"]; neko.play(sulk ? "hmph" : "bounce"); neko.pop(sulk ? "puff" : "heart"); }

  /** 被点了一下。part 是点到哪儿 */
  poke(part) {
    const { neko } = this, t = this.t, bed = neko.spot.asleep;
    this.still = 0; this.pokes++;
    this.next = Math.max(this.next, 6);
    if (this.nap && !bed) { this.wake(true); return; }
    if (bed) { this.stir(); return; }
    const level = this.pokes >= 8 ? 3 : this.pokes >= 5.4 ? 2 : this.pokes >= 3.4 ? 1 : 0;      // 停一停会慢慢往下掉，所以连着快点四下才算烦
    if (level > this.cross) { this.cross = level; this.rank = 0; this.react("annoy" + level); this.calmed = 5.5 + level; return; }
    if (this.cross) { this.calmed = Math.max(this.calmed, 4); neko.ears = 1; if (this.cross === 2) neko.play("hmph"); return; }          // 正生着气，不搭理
    const own = part?.toLowerCase();
    if (own !== "head" && own !== "body" && REACT[own]) {                                       // 点在鼻子、脸颊、耳朵、尾巴、呆毛、发夹、举着的手上，各有各的反应
      this.rank = 0;
      if (own === "nose" && Math.random() < .22 && this.react("sneeze")) return;
      this.react(own);
      if (own === "hand") neko.onsfx?.("clap");
      if (own === "pin") neko.onsfx?.("tinkle", 1.2);
      return;
    }
    if (neko.temper.words && !neko.calm) neko.float("heart", { size: .062, life: 1.5, colors: ["#ff9fd0"] });
    const [face, move, fx] = any(HELLO.filter(h => h[0] !== this.hi));
    this.hi = face; this.rank = 2; this.until = t + 2.4; this.after = null;
    neko.act(null); neko.waving = this.where === "corner" && Math.random() < .6 ? 0 : 2.4;
    if (neko.a.name === "read") neko.act("hug", 5.5);                                          // 看着书被点，合上书抱在胸前和你说话
    neko.face.show(face, 2.8, true);
    if (move) neko.play(move);
    if (fx) neko.pop(fx);
    neko.say(neko.temper.chat());
    this.mute = t + 8;
  }

  /** 尾巴、呆毛被划来划去，没点 */
  felt(who) { this.react("felt." + who); }

  // ---- 逗猫（neko-touch.js 说走到哪一步，这里管表情和话）
  /** 盯上了 */
  stalk() { const { neko } = this; this.rank = 2; this.after = null; neko.act(null); neko.waving = 0; neko.move = null; neko.face.show("stalk", 6, true); }
  /** 正忙着扑，别的闲事先放一放 */
  busy(secs) { this.still = 0; this.rank = Math.max(this.rank, 2); this.until = Math.max(this.until, this.t + secs); this.next = Math.max(this.next, 3); }
  /** 扑上去。way：reach 伸手，paw 举着猫爪，lunge 够不着的那边，只有身子扑过去 */
  strike(way) { const { neko } = this; neko.face.show("pounce", 1.1, true); if (way !== "lunge") neko.act(way === "reach" ? "reach" : "cheer", way === "reach" ? 1.5 : 1.7); neko.hop = 1; }
  /** 抓着没有。n 是第几下 */
  pounce(got, n) {
    const { neko } = this;
    if (neko.spot.alt?.grab && neko.doing === "reach") neko.act("grab", 1.1);
    this.rank = 0; this.mute = 0;
    this.react(got ? "caught" : "missed");
    neko.onsfx?.(got ? "catch" : "swish");
    if (!got && n < 3) this.after = [this.t + 1.1, "stalk"];
  }
  /** 玩累了 */
  weary() { this.rank = 0; this.mute = 0; this.neko.act(null); this.react("weary"); }
  /** 没得玩了，回到平常 */
  calmdown() { const { neko } = this; if (neko.face.name === "stalk" || neko.face.want === "stalk") neko.face.show(neko.face.rest, 0); this.rank = 0; }

  /** 睡着时被点：先嘟囔，再睁一只眼，还点就醒了，过一会儿又睡着 */
  stir() {
    const { neko } = this;
    neko.ears = 1;
    if (this.up) { this.upFor = 7; neko.face.show(any(["pout", "wonder", "shy"]), 3); neko.say(neko.temper.line(this.pokes > 4 ? "annoy1" : "wake")); return; }
    if (this.pokes < 1.4) { neko.face.show("sleep", 2.6); neko.say(neko.temper.line("poke.bed")); }
    else if (this.pokes < 2.5) { neko.face.show("oneeye", 2.4); neko.say(neko.temper.line("poke.bed")); }
    else { this.up = true; this.upFor = 8; neko.face.rest = neko.baseFace(); neko.face.show("huh", 1.4, true); this.after = [this.t + 1.4, "pout"]; neko.play("startle"); neko.pop("what"); neko.say(neko.temper.line("wake")); }
  }

  /** 头被摸着。fond：是主人 */
  pet(dt, fond) {
    const { neko } = this;
    this.still = 0; this.petted += dt; this.next = Math.max(this.next, 3);
    if (this.nap) this.wake(false);
    if (this.cross) { this.cross = 0; this.pokes = 0; this.calmed = 0; this.rank = 0; this.react("forgive"); return; }
    if (this.t < this.until && this.rank > 3) return;
    const f = neko.spot.asleep && !this.up ? "dream" : this.petted > 5 && fond ? "love" : this.petted > 2.6 ? "blush" : "happy";
    if (neko.face.name !== f && neko.face.want !== f) neko.face.show(f, 1.4); else neko.face.left = Math.max(neko.face.left, .7);
    this.rank = 2; this.until = this.t + .5;
    if (this.petted > 7.5) { this.petted = 3; this.speak("petlong", {}, 2); if (fond) neko.pop("heart"); }
  }

  /** 头被摸，还不熟，躲开 */
  dodge() { this.rank = 3; this.until = this.t + 1.4; this.neko.face.show("shy", 1.8, true); this.neko.pop("sweat"); }

  /** 从瞌睡里醒过来 */
  wake(loud) {
    const { neko } = this;
    if (!this.nap) return;
    const deep = this.nap > 1;
    this.nap = 0; this.nod = 0; neko.sink = 0; neko.face.rest = neko.baseFace();
    neko.face.show(deep ? "huh" : "wow", .9, true); this.after = [this.t + .9, deep ? any(["shy", "yawn", "calm"]) : "calm"];
    if (deep) { neko.play(loud ? "startle" : "stretch"); if (loud) neko.hands.startle(.8); }
    if (deep || Math.random() < .5) this.speak(deep ? "wake" : "doze", {}, 2);
    this.rank = 2; this.until = this.t + 2; this.next = 9;
  }

  /** 每帧来一次。seen：这会儿看得见她 */
  update(t, dt, env, seen) {
    const { neko } = this, first = !this.was, gap = performance.now() - (this.tick ?? performance.now());
    this.t = t; this.tick = performance.now();
    this.gone = env.hide > .05;
    this.watch(dt, env);
    if (this.hold) for (const q of this.later) q.end += gap;                   // 留言板之类的盖在上面，等收起来再说，先不算过期
    if (!seen || !this.free || this.gone || neko.k < 1 || first) return;
    if (gap > 12e4 && !(neko.temper.words && gap > 9e5)) this.later.push({ k: "back", d: {}, end: performance.now() + 9000 });      // 去忙别的，隔了两分钟以上才回来
    this.playing = !!env.playing;
    if (this.after && t > this.after[0]) { const [, f] = this.after; this.after = null; neko.face.show(f, 2.6); }
    if (t > this.until) this.rank = 0;
    this.pokes = Math.max(0, this.pokes - dt * .42);
    if (neko.joy <= 0) this.petted = Math.max(0, this.petted - dt * 1.5);
    if (this.cross && (this.calmed -= dt) < 0) { this.cross = 0; this.pokes = 0; this.react("forgive"); }
    if (this.up && (this.upFor -= dt) < 0) { this.up = false; neko.face.rest = "sleep"; neko.face.show("yawn", 1.8); }      // 在床上被吵醒，过一会儿又睡着
    this.later = this.later.filter(q => q.end > performance.now());
    if (this.later.length && !this.hold && this.steady > .35 && (this.ready = (this.ready ?? 0) + dt) > .5) { this.later.sort((a, b) => REACT[b.k].rank - REACT[a.k].rank); const q = this.later.shift(); this.ready = 0; this.rank = 0; this.react(q.k, q.d); this.later = []; } else if (!this.later.length) this.ready = 0;
    if (this.hold) return;
    this.doze(dt);
    if (!this.nap && !this.rank && !this.cross && (this.next -= dt) < 0) this.idle();
  }

  /** 屋里变了什么，自己看：天、灯、歌、换台、凑近、转身 */
  watch(dt, env) {
    const { neko } = this, w = this.was, { hour, minute } = tokyo(), h = +hour;
    this.tired = h >= 23 || h < 5 ? 1 : h < 7 ? .5 : h >= 13 && h < 15 ? .35 : .12;
    const now = { rain: env.rain, dark: env.dark, neon: env.neonOn, tint: env.scheme, song: env.song, playing: !!env.playing, loud: env.volume, sound: env.sound, ch: env.channel, slant: !!env.sky?.slant && env.sky.dusk > .4 && neko.spot?.sun !== 0, close: env.zoom > 1.9, hour: h, heading: env.heading, zoom: env.zoom };
    this.was = now;
    if (!w) return;
    const turn = Math.abs(((now.heading - w.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    this.spin = Math.max(0, this.spin + turn - dt * 1.5);
    this.still = turn > .002 || now.zoom !== w.zoom || neko.idle < .2 ? 0 : this.still + dt;
    if (!this.free) { this.spin = 0; return; }
    this.steady = turn > .36 * dt ? 0 : (this.steady ?? 0) + dt;      // 一秒转过二十来度才算在转身；按帧算的话，慢的电脑上晃晃鼠标就算
    if (this.spin > 9.5) { this.spin = 0; this.later.push({ k: "dizzy", d: {}, end: performance.now() + 6000 }); }
    if (env.flash > .55 && !this.flash) { this.flash = true; this.tell("thunder"); } else if (env.flash < .1) this.flash = false;
    if (now.rain !== w.rain) this.tell(now.rain ? "rainon" : "rainoff");
    if (now.dark !== w.dark) this.tell(now.dark ? "lightoff" : "lighton");
    if (now.neon !== w.neon && !now.neon) this.tell("neon");
    if (now.tint !== w.tint) this.tell("recolor");
    if (now.sound && !w.sound) this.tell("rainsound");
    if (now.ch !== w.ch) this.tell("ch." + now.ch);
    if (now.slant && !w.slant) this.tell("sunset");
    if (now.hour !== w.hour && minute === "00") this.tell("hour", { h: now.hour });
    // 歌：换了歌、停了、又放起来，等半秒再说，点得快的时候只算最后一下
    if (now.playing !== w.playing || now.song !== w.song) this.tune = { t: .6, k: !now.playing ? "pause" : now.song !== w.song && w.playing ? "next" : "play" };
    if (this.tune && (this.tune.t -= dt) < 0) { const { k } = this.tune; this.tune = null; if (this.t > 16) this.tell(k); }
    if (now.loud !== w.loud) this.vol = { t: .7, from: this.vol?.from ?? w.loud };
    if (this.vol && (this.vol.t -= dt) < 0) { const { from } = this.vol; this.vol = null; if (now.playing) { if (!now.loud && from) this.tell("mute"); else if (now.loud > .88 && from <= .88) this.tell("loud"); } }
    if (now.close && !w.close) this.near = 0;
    if (now.close && this.near !== null && neko.spot && neko.mesh.visible) { const p = neko.spotAt(...neko.spot.head.c).project(env.cam); if (Math.hypot(p.x, p.y) < .6) { this.near = null; this.tell("zoom"); } }
  }

  /** 困了：一分多钟没人动，趴着的她先点几下头，再睡着；夜里更快 */
  doze(dt) {
    const { neko } = this, lying = neko.spot.front;
    if (this.nap && this.still < .5) { this.wake(false); return; }
    if (!lying || neko.calm) return;
    const limit = this.tired > .8 ? 40 : 85;
    if (!this.nap && this.still > limit && !this.rank) { this.nap = 1; this.nod = 0; neko.act(null); }
    if (this.nap === 1 && (this.nod -= dt) < 0) {
      this.nods = (this.nods ?? 0) + 1;
      if (this.nods > 2) { this.nap = 2; this.nods = 0; this.nod = between(9, 16); neko.sink = 1; neko.face.rest = "sleep"; neko.face.show("sleep", 0); return; }
      neko.face.show("sleep", 3.7); neko.play("doze"); this.after = [this.t + 3.75, "huh"]; this.nod = 4.6 + Math.random() * 2;
      if (this.nods === 2 && Math.random() < .7) setTimeout(() => this.nap === 1 && this.speak("doze", {}, 2), 3900);
    }
    if (this.nap === 2 && (this.nod -= dt) < 0) { this.nod = between(16, 34); neko.face.show("dream", 3.4); if (Math.random() < .7) this.speak("dream", {}, 2); }
  }

  /** 没事做，自己找点事。看着书的多半翻一页 */
  idle() {
    const { neko } = this;
    if (this.caught) { this.caught = false; neko.act(null); neko.waving = 2.6; neko.face.show("smile", 2.6); neko.pop("bang"); this.next = 7; return; }      // 发现你了
    if (neko.calm) { this.next = 20; return; }
    const list = (ACTS[this.where] ?? []).filter(k => !this.last.includes(k) || k === "page"), w = list.map(k => (typeof ACT[k].w === "function" ? ACT[k].w(this) : ACT[k].w)), sum = w.reduce((a, b) => a + b, 0);
    this.next = this.where === "shelf" ? between(4, 8) : neko.spot.asleep ? between(8, 16) : between(5, 11);
    if (!sum) return;
    let n = Math.random() * sum;
    const k = list[Math.max(0, w.findIndex(v => (n -= v) < 0))], a = ACT[k];
    this.last = [...this.last, k].slice(-2);
    const stay = span(a.stay ?? 0);
    if (a.pose) neko.act(a.pose, stay);
    this.wear({ ...a, secs: a.secs ?? 2 });
    if (!a.face) this.after = null;
    this.next += stay;
    if (Math.random() < (a.say ?? 0)) this.speak(a.line ?? k);
  }
}

/** 东京现在几点，见面时说哪一组 */
export const part = () => { const h = new Date(clock() + 9 * 36e5).getUTCHours(); return h < 5 || h >= 23 ? "late" : h < 10 ? "morning" : h >= 11 && h < 14 ? "noon" : h < 17 ? "day" : h < 19 ? "dusk" : "evening"; };

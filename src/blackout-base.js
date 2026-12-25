// 停电以后的黑屋子：断电和复原、手电、小灯、墨迹、凑近看、物品栏，和躲在黑里的她。谜题在 blackout.js，暗室在 blackout-den.js
import "./blackout.css";
import * as THREE from "three";
import room from "./room.json";
import { icon, letter, sign } from "./blackout-art.js";
import { LINES } from "./blackout-lines.js";
import { ADD, canvas, FONT, GLOWS, picture, world } from "./gl.js";
import { ARTS, SPOTS } from "./neko-spots.js";
import { wrap } from "./look.js";
import { W } from "./screen.js";
import { sky } from "./sky.js";
import { at } from "./sun.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
export const V3 = (...a) => new THREE.Vector3(...a), EYE = V3(...room.eye), rest = ms => new Promise(r => setTimeout(r, ms)), art = k => `/blackout/${k}.webp`;
export const NAMES = { torch: "手电筒", cells: "电池", letter: "半封信", note: "便签", cable: "网线", fish: "小鱼干", ram: "内存条", key: "小钥匙", star: "星星发夹", diary: "日记", film: "底片", paper: "相纸", print: "刚洗出来的照片", thread: "红线", half: "另外半封信", whole: "拼好的信", camera: "照相机", photo: "合照" };
const MADE = { letter: "right", half: "left", whole: "both" }, SHOT = { print: "day6", photo: "duo" };   // 信是现画的，照片直接用照片
const DRAWN = Object.keys(NAMES).filter(k => !MADE[k] && !SHOT[k]);
const CARDS = ["fish", "ram", "plush-open", "plush-happy", "torch", "paw", "film", "thread"];
const TREMBLE = [[0, 1], [.10, .2], [.22, .85], [.34, .08], [.62, .55], [.74, .04], [1.05, .30], [1.2, 0]];  // 断电那一下灯怎么抖：[第几秒, 多亮]
const WHITE = [1, .93, .82], VIOLET = [.115, .035, .50];
const SAVE = "blackout", VERSION = 3;               // 流程改了就加一，旧进度作废
const SEEN = "blackout-seen";                       // 看过开场没有。单独记，通关清存档的时候留着

// 她：拿着钥匙和红丝带的那张（眼睛里没有光），和最后眼睛亮起来的那张。身子还是 neko.js 在画，会呼吸、头发和丝带会晃。进了这里才登记，平时谁也不会去下
const YAN = {
  foot: .985, mid: .265, breath: [.0030, 1.3], head: { c: [.255, .150], r: [.130, .120], neck: [.276, .252] },
  bones: [
    { pts: [[.425, .372], [.468, .300], [.503, .232], [.480, .180], [.430, .184], [.405, .206]], curl: .66, pow: 2, r: .046, dir: [1, .10], amp: .012, w: .9, lag: 2.2 },
    { pts: [[.100, .350], [.045, .455], [.035, .590]], r: .055, dir: [1, .06], amp: .006, w: .8, lag: 1.8 }, { pts: [[.440, .350], [.492, .455], [.485, .590]], r: .050, dir: [1, .06], amp: .006, w: .85, lag: 1.8, ph: 1.2 },
    { thin: 1, pts: [[.215, .072], [.185, .045], [.196, .012], [.226, .004], [.246, .018]], r: .026, dir: [1, 0], amp: .004, w: 1.4, lag: 1.2 },
    { thin: 1, pts: [[.176, .480], [.166, .640], [.166, .770]], r: .018, dir: [1, 0], amp: .007, w: 1.0, lag: 1.6 }, { thin: 1, pts: [[.356, .480], [.366, .640], [.364, .770]], r: .018, dir: [1, 0], amp: .007, w: 1.1, lag: 1.6, ph: .8 },
    { ear: 1, pts: [[.160, .106], [.121, .066]], r: .036, dir: [-.55, 1], amp: 0 }, { ear: 1, pts: [[.306, .070], [.323, .011]], r: .036, dir: [.75, .9], amp: 0 },
  ],
};
export const EYES = [[.2352, .1933], [.2996, .1758]];          // 眼睛在画上的位置，黑里会发光
export const HERS = [[1, .07, .42], [1, .62, .06]];     // 粉的在左，金的在右。她借玩偶看人的时候，玩偶的眼睛也是这两种颜色
/** 停电的时候照着她的灯：手电跟着人走，红灯、门锁、灯串各有各的位置 */
const DUSK = { turn: [9, 9], open: true, sun: 0, key: 1, lines: [], amb: [.20, .16, .26], lights: [
  { p: [0, 1.45, 1.5], c: "torch", k: 1, r: 1.4, rim: 0 }, { p: [.71, 1.24, 3.92], c: "lockled", k: 1, r: .55, rim: 1.1 }, { p: [-.45, 1.40, 4.5], c: "warm", k: 1, r: 1.1, rim: 1 }, { p: [.33, 1.98, .74], c: "safe", k: 1, r: 1.5, rim: .5 }, { p: [0, 2.12, 2.75], c: "safe", k: .7, r: .7, rim: 1.4 },
] };
const HAUNT = { yandoor: ["yan", [1.02, 0, 3.36], 1.46], yanden: ["yan", [0, 0, 2.40], 1.44], yanside: ["yan", [.62, 0, 2.36], 1.44], yanbed: ["yanlit", [.86, 0, 3.10], 1.44] };   // 站在哪儿：大门前、暗室门口、暗室门边、床边

let kit = null;
/** 先把图和字取来，第五下按完马上就能黑 */
export const prepare = () => kit ??= Promise.all([
  Promise.race([document.fonts.load(`40px ${FONT}`, Object.values(NAMES).join("") + "封锁户号停电时间解码无信" + LINES.leave + LINES.tag), rest(2500)]).catch(() => {}),
  ...DRAWN.map(k => { const i = new Image(); i.src = art(k); return i.decode().then(() => [k, i]).catch(() => [k, null]); }),
  ...CARDS.map(k => picture(art(k)).then(t => [k, t])),
]).then(([, ...all]) => ({ images: Object.fromEntries(all.slice(0, DRAWN.length)), cards: Object.fromEntries(all.slice(DRAWN.length)) })).catch(e => { kit = null; throw e; });   // 没取到，下次再按时重来

/** 手电三档的记号：关、白、紫。蜡笔画和门锁上也是这三个 */
const MARKS = ["moon", "sun", "star"].map((k, i) => { const c = canvas(48, 48); sign(c.getContext("2d"), k, 24, 24, 20, ["#8d86b8", "#ffe7a8", "#b69bff"][i]); return c.toDataURL(); });

/** root 里的东西都用着哪些贴图 */
const maps = root => { const all = new Set(); root.traverse(o => { for (const u of Object.values(o.material?.uniforms ?? {})) if (u?.value?.isTexture) all.add(u.value); }); return all; };

export class Dark {
  /** ask：要网页做的事，由 main.js 给。read(第几本) 抽一本书，reading() 正拿着书没有，shut() 把书放回去，paper(展开还是收起) 让手机的返回键能收起纸，photo(画布, 标题) 滑出一张拍立得，over() 结束 */
  constructor({ stage, sound, player, ask }) {
    Object.assign(this, { stage, sound, player, ask, toys: stage.toys, calm: stage.calm });
    let old = null;
    try { old = JSON.parse(localStorage.getItem(SAVE)); } catch { /* 读不出就从头来 */ }
    if (old?.v !== VERSION) old = null;            // 谜题改过，以前的进度对不上了
    this.bag = old?.bag ?? [];                     // 物品栏，按拿到的先后
    this.got = old?.got ?? {};                     // 拿到过的
    this.on = old?.on ?? {};                       // 走到哪一步了
    this.spent = old?.spent ?? 0;                  // 之前几次一共停电多久
    this.clock = old?.clock ?? null;               // 几点停的电
    this.held = null;                              // 手里拿着哪件
    this.level = { room: 1, pc: 1, net: 1 };       // 三层灯各亮几成，往 want 走。显示器自己管
    this.want = { room: 0, pc: 0, net: 0 };
    this.close = null;                             // 正凑近看着哪儿
    this.lamp = 0; this.short = 0; this.beam = 0;  // 手电：0 关，1 白，2 紫；short 是接触不良，还要灭几秒
    this.lampU = { ...stage.shared, uViolet: { value: 0 }, uDark: { value: 1 } };
    this.glowing = [];                             // 夜光的印子：{ mesh, p, charge }
    this.x = innerWidth / 2; this.y = innerHeight / 2; this.mouse = true; this.touched = 0;
    this.flash = 0; this.t = 0;
    this.jobs = new Set();
    this.icons = {};                               // 现画的几样东西在物品栏里的图
    this.here = null;                              // 她现在站在哪儿（HAUNT 里的名字），null 是看不见
    this.inside = false;                           // 人在暗室里
    this.heat = 0;                                 // 玻璃上的雾
    this.extra = new Set();                        // 不在 group 里的几张自己的贴图，退出时一起放掉
  }
  picture(k) { return MADE[k] ? this.icons[k] ??= icon(letter(MADE[k])) : art(SHOT[k] ?? k); }

  /** 记下走到哪儿了，离开或刷新以后还能接着来 */
  save() { try { localStorage.setItem(SAVE, JSON.stringify({ v: VERSION, bag: this.bag, got: this.got, on: this.on, clock: this.clock, spent: this.spent + (performance.now() - this.began) / 1000 })); } catch { /* 不让存就算了 */ } }
  forget() { try { localStorage.removeItem(SAVE); } catch { /* 同上 */ } }
  get seen() { try { return !!localStorage.getItem(SEEN); } catch { return false; } }
  see() { try { localStorage.setItem(SEEN, 1); } catch { /* 同上 */ } }
  /** 走过了一步 */
  pass(k) { this.on[k] = true; this.save(); }

  // ---- 开始和结束
  async start() {
    const { stage, toys, sound, player } = this, { monitor, city, props } = stage, kit = await prepare();
    const fresh = !this.bag.length && !this.on.torch;
    Object.assign(ARTS, { yan: YAN, yanlit: YAN });
    for (const [k, [art, at, h]] of Object.entries(HAUNT)) SPOTS[k] = { ...DUSK, art, at, h };
    stage.neko.art("yan");
    // 一进门就来按锁的，歌还没来得及响，也算本来要放
    this.before = {
      sound: sound.on, song: player.playing || !player.touched && !player.audio.currentTime,
      neon: stage.neonOn, focus: stage.wantFocus, deck: stage.deck, channel: stage.guide.index, dial: stage.dial.to,
      rain: city.wantRain, board: city.pass.u.tScreen.value, mode: props.mode, pump: props.pump.material.uniforms.tMap.value,
      open: toys.lock.open, air: toys.air.group.visible, dark: toys.wantDark, bulbs: toys.bulbs.mode, flow: toys.bulbs.u.uMode.value, robot: toys.robot.on,
    };
    this.cards = kit.cards;
    this.began = performance.now();
    player.touched = true;                             // 还没来得及自动放的歌也别放了
    this.group = new THREE.Group();
    this.group.visible = false;                        // 灯灭了东西才摆出来，亮着的时候不露馅
    this.build(kit);
    stage.scene.add(this.group);
    this.group.updateMatrixWorld(true);
    this.dress();
    document.documentElement.classList.add("dark");
    if (!sound.on) sound.toggle(true);

    toys.quiet = true; toys.matOn = 0; toys.wantDark = 0; toys.awake = 0;
    toys.lock.guest = (c, w, h) => this.paintLock(c, w, h);
    toys.lock.draw();
    sound.buzz();
    stage.unzoom();
    stage.look.stop();
    this.dying(player);
    await rest(this.calm ? 200 : 520);
    if (this.gone) return;

    stage.fixed = sky(at(-40, true)); stage.skyAt = 0;   // 白天按的也一样：灯灭的同时，天也黑了
    stage.neonOn = false; stage.wantFocus = 0;
    city.wantRain = 1;
    monitor.rest(true); monitor.guest = this.desk; monitor.cut = true;
    this.row(0);
    props.mode = 0; props.says = "--:--"; props.tick();
    stage.most = innerWidth < innerHeight ? 7 : 5;       // 找书要看得清书脊
    this.spark = this.calm ? null : 0;                   // 灯抖着灭掉
    sound.sweep(1500, 60, 1.7, .30, .7, "lowpass");
    sound.thud();
    this.resume();                                       // 上次走过的步子，直接摆成走过的样子
    stage.rule = (t, dt) => this.rule(t, dt);
    if (fresh && !this.seen) await this.intro(); else { await rest(1100); if (fresh && !this.gone) this.begin(); }   // 看过开场的，灯灭了就能动
    if (this.gone) return;
    this.see();
    this.ui.classList.remove("away");
  }

  // ---- 她
  /** 让她站到那儿去。画没下好就等一会儿，等不来就算了 */
  async show(k) {
    const { neko } = this.stage;
    await Promise.race([neko.art(SPOTS[k].art), rest(6000)]);
    if (this.gone || !neko.ready[SPOTS[k].art]) return false;
    Object.assign(neko, { stay: k, mute: true, out: false });
    neko.go(k);
    Object.assign(neko, { k: 1, fresh: false, waving: 0, smile: 0 });
    this.here = k;
    return true;
  }
  /** 全都恢复以后，她还是这身打扮站在门边说最后一句；转开再看，就是平时的她了 */
  async part(text) {
    const { neko } = this.stage;
    if (neko.ready.yanlit) { SPOTS.yanend = { ...SPOTS.backr, alt: null, art: "yanlit", h: 1.42, at: [.92, 0, 2.95], turn: [1.95, 3.05] }; neko.go("yanend"); }
    neko.back(text);
  }
  hide() { const { neko } = this.stage; this.here = null; neko.out = true; neko.stay = null; neko.k = 0; }
  /** 她要开口了：竖着的屏幕窄，她多半在画面外面，先转过去看着她的脸 */
  async meet() {
    if (!this.here || innerWidth > innerHeight) return;
    const { at: [x, , z], h, foot, head } = this.stage.neko.spot;
    this.face([x, h * (foot - head.c[1]), z]);
    await rest(700);
  }
  /** 灯一闪，她就不见了，或者换了个地方 */
  async blink(to) {
    this.short = Math.max(this.short, .55); this.dip = .55; this.sound.tick();
    await rest(170);
    if (this.gone) return;
    if (to) await this.show(to); else this.hide();
    await rest(300);
  }
  /** 她说的话：贴着她的头；看不见她的时候，从黑里随便哪一边传过来。from 是从屋里的哪一点传来的，比如墙后面 */
  voice(text, ms = 1500 + text.length * 125, from) {
    const v = this.speech, side = from ? Math.sin(this.bearing(from)) : this.side = -(this.side ?? 1);
    this.from = from; this.until = this.t + ms / 1000;
    v.textContent = text;
    v.classList.remove("on"); void v.offsetWidth;
    v.classList.toggle("far", !this.here && !from);
    if (from) this.heard(from);
    else if (!this.here) { v.style.left = `${50 + side * (innerWidth < 700 ? 0 : 17 + Math.random() * 6)}%`; v.style.top = `${24 + Math.random() * 10}%`; }
    v.style.animationDuration = ms + "ms";
    v.classList.add("on");
    this.sound.whisper(clamp(side, -.8, .8));
    return ms;
  }
  /** 玩偶这会儿在哪儿（头顶的位置）；她自己来了，它就只是个玩偶了，没有。各处的位置在 blackout.js */
  get doll() { return null; }
  /** 床上那只的眼睛：0 是平时的绿光，1 是她在看着，一粉一金，还有竖瞳 */
  gaze(k) { this.toys.pupils?.forEach((m, i) => { const u = m.material.uniforms; u.uHue.value.set(.30, .95, .62).lerp(V3(...HERS[i]).multiplyScalar(2.6), k); u.uSlit.value = k; m.scale.setScalar(1 + .34 * k); }); }
  /** 黑里的一只眼睛 */
  bead(c) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.10, .10), world("uniform vec3 uCol; uniform float uOn; void main() { float d = length(vUv - .5) * 2.; o = vec4(uCol * (exp(-d * d * 60.) * 1.9 + exp(-d * 6.) * .42 * smoothstep(1., .4, d)) * uOn, 0.); }", { uCol: { value: V3(...c) }, uOn: { value: 0 } }, { ...ADD, depthTest: false })); m.renderOrder = 36; m.visible = false; return m; }
  /** 玩偶盯着你看 sec 秒：睁开眼，眼睛变成她的颜色，从它那一边传来一点气声。没有话。after 是先发几秒绿光再变 */
  stare(sec, after = 0) {
    const p = this.doll;
    if (!p) return;
    this.eyed = [this.t + after, this.t + sec];
    this.sound.whisper(clamp(Math.sin(this.bearing(p)), -.8, .8));
  }
  get staring() { return !!this.eyed && this.t >= this.eyed[0] && this.t < this.eyed[1]; }
  /** 等这么久；点一下就不等了 */
  async beat(ms) { await Promise.race([rest(ms), new Promise(ok => { this.next = ok; })]); this.next = null; }
  /** p 在现在看着的方向的哪一边：正的在右边 */
  bearing(p) { return wrap(Math.atan2(p.x - EYE.x, EYE.z - p.z) - this.stage.look.heading); }
  /** 话从 p 那儿传过来：看得见它就写在它头上，看不见就写在那一边的画面边上 */
  heard(p) {
    const v = this.speech, q = this.screen(p), see = !!q && Math.abs(q.nx) < .97 && Math.abs(q.ny) < .97, w = v.offsetWidth / 2 + 14;
    v.classList.toggle("far", !see);
    v.style.left = `${see ? clamp(q.x, w, innerWidth - w) : this.bearing(p) > 0 ? innerWidth - w : w}px`;
    v.style.top = `${see ? clamp(q.y - 46, 84, innerHeight * .70) : innerHeight * .36}px`;
  }
  /** 一句接一句说完。中间点一下就跳到下一句 */
  async speak(lines, from) {
    for (const l of [lines].flat()) {
      if (this.gone) return;
      await this.beat(this.voice(l, undefined, from) + 60);
    }
  }
  /** 解开一步，玩偶在它待着的地方盯你一眼。同一步只有一次 */
  stir(k, wait = 900) { if (this.on["saw-" + k]) return; this.on["saw-" + k] = true; this.later(wait, () => this.stare(2.8)); }
  /** 开场那段戏，和演完以后的样子，在 blackout.js */
  async intro() {}
  begin() {}
  /** 照着她的灯，每帧算一次；两只眼睛在黑里发光 */
  haunt(dt) {
    const { stage } = this, { neko } = stage, on = !!this.here && neko.mesh.visible;
    this.dip = Math.max(0, (this.dip ?? 0) - dt);
    const dark = this.dip > 0 ? .05 : 1, at = this.here ? V3(...SPOTS[this.here].at) : null, k = at ? this.shine(at.clone().setY(1.12)) * 1.05 : 0, T = stage.shared.uTint.value, red = this.inside && !this.black ? 1 : 0;
    stage.glim = { dim: this.black ? .16 : this.dip > 0 ? .35 : 1, torch: [T.x * k, T.y * k, T.z * k], safe: [.62 * red, .018 * red, .012 * red], lockled: this.inside ? [0, 0, 0] : [.42 * dark, .03 * dark, .05 * dark], warm: this.inside ? [0, 0, 0] : [.62 * (this.warm ?? 0) * dark, .40 * (this.warm ?? 0) * dark, .22 * (this.warm ?? 0) * dark] };
    this.gleam.forEach((m, i) => {
      m.visible = on && SPOTS[this.here].art === "yan";
      if (!m.visible) return;
      m.position.copy(neko.spotAt(...EYES[i], .03)); m.lookAt(EYE);
      m.material.uniforms.uOn.value = (this.black ? .80 : Math.max(.03, .13 - k * .25)) * (this.dip > 0 ? 1.4 : 1) * neko.k;      // 全黑的时候才当两点光看，平时只是微微发亮，别盖住她的眼睛
    });
    if (this.from && this.t < this.until) { this.heard(this.from); return; }
    if (!on || !this.speech.classList.contains("on") || this.speech.classList.contains("far")) return;
    const p = neko.above(stage.camera);
    if (p) { const w = this.speech.offsetWidth / 2 + 14; this.speech.style.left = Math.min(innerWidth - w, Math.max(w, p[0])) + "px"; this.speech.style.top = Math.min(innerHeight * .7, Math.max(84, p[1] - 46)) + "px"; }
  }
  /** 玻璃上的频道列表亮哪一行 */
  row(n) { const { guide } = this.stage; guide.index = n; guide.draw(); }
  /** 换到另一间屋里：黑一下，换场景 */
  async cross(inner, yaw, pitch, meanwhile) { // meanwhile：趁黑要做的事
    const { stage } = this;
    this.veil.classList.add("on");
    await rest(430);
    if (this.gone) return;
    if (this.close) this.away();
    await meanwhile?.();
    if (this.gone) return;
    this.inside = !!inner; stage.inner = inner;
    (inner ?? stage.scene).add(stage.neko.group);
    this.gleam.forEach(m => (inner ?? this.group).add(m));
    stage.zoom = stage.wantZoom = 1; stage.panX = stage.panY = 0;
    Object.assign(stage.look, { yaw, pitch, aim: null, vy: 0, vp: 0 });
    this.hold(null);
    await rest(120);
    this.veil.classList.remove("on");
  }

  /** 正放着的歌越转越慢，停下来 */
  async dying({ audio, playing }) {
    if (!playing) return;
    audio.preservesPitch = false;
    for (let i = 0; i < 24 && !this.gone; i++) { audio.playbackRate = lerp(1, .22, i / 23); await rest(55); }
    if (!this.gone) audio.pause();
    audio.playbackRate = 1; audio.preservesPitch = true;
  }
  async revive({ audio }) {
    audio.preservesPitch = false; audio.playbackRate = .4;
    this.player.play();
    for (let i = 0; i < 20; i++) { audio.playbackRate = lerp(.4, 1, i / 19); await rest(55); }
    audio.playbackRate = 1; audio.preservesPitch = true;
  }

  /** 全部恢复原样。中途离开也走这里 */
  stop(closing) {
    if (this.gone) return;
    if (!closing && this.ui) this.fold();
    this.gone = true;
    this.next?.();
    if (!this.before) { this.ask.over(); return; }   // 图没取到，还没开始
    if (!this.on.done) this.save();
    for (const j of this.jobs) clearTimeout(j);
    const { stage, toys, before: b, sound } = this, { monitor, city, props } = stage, s = stage.shared;
    this.hum(false);
    stage.inner = null; stage.glim = null; stage.look.ex = 0; stage.scene.add(stage.neko.group);   // 先把她接出来，再收拾暗室
    for (const m of this.gleam ?? []) this.group.add(m);
    this.den?.free();
    this.gaze(0); this.carve?.(false);
    { // 剧情里的站位收走，她照平时的来
      const { neko } = stage;
      Object.assign(neko, { stay: null, mute: false, k: 0 }); this.here = null;
      for (const k of [...Object.keys(HAUNT), "yanend"]) {
        delete SPOTS[k];
        if (neko.name === k) { neko.name = neko.spot = null; for (const m of [neko.mesh, neko.shade, neko.glass, neko.arms, ...Object.values(neko.parts)]) m.visible = false; }
      }
      neko.drop("yan"); if (!this.on.done) neko.drop("yanlit");      // 走完了的，她还要穿着这身进门，见 part()
    }
    { const u = city.glass.material.uniforms; u.uMist.value = 0; u.tNote.value = city.paneTex; }
    stage.most = 3; stage.rule = null; stage.fixed = null; stage.skyAt = 0; stage.deck = b.deck;
    stage.neonOn = b.neon; stage.wantFocus = b.focus; stage.unzoom();
    s.uCut.value = s.uKeep.value = 0; s.uTorch.value.w = 0;
    for (const v of s.uGlowAt.value) v.w = 0;
    monitor.guest = null; monitor.cut = false; monitor.dirty = true; monitor.rest(false);
    city.pass.u.tScreen.value = b.board; city.pass.u.uBoardOn.value = 1; city.wantRain = b.rain;
    props.mains = 1; props.says = null; props.still = false; props.mode = b.mode; props.tick();
    props.pump.material.uniforms.tMap.value = b.pump;
    toys.lock.guest = null; toys.lock.open = this.on.done || b.open; toys.lock.draw();
    toys.quiet = false; toys.matOn = undefined; toys.wantDark = b.dark; toys.nextIdle = toys.t + 9; toys.awake = 0;
    toys.rack.visible = true; toys.air.group.visible = b.air; toys.bulbs.mode = b.bulbs; toys.bulbs.u.uMode.value = b.flow;
    if (toys.tablet) toys.tablet.mesh.visible = true;
    if (!this.on.done) stage.neko.back();                // 走完了的，她要等一会儿才进门，见 win()
    if (!b.rain) toys.mat.say("雨停了", 230, "#8d7dff");
    toys.acts.forEach((a, k) => { if (a.dur === Infinity) { s.uBendA.value[a.i].w = 0; toys.acts.delete(k); } });
    Object.assign(toys.robot, { on: b.robot, hold: false, pace: undefined, s: 0, v: 0, at: undefined });
    this.row(b.channel); stage.dial.to = b.dial; stage.dial.draw(b.channel);
    stage.guide.mesh.visible = stage.holo.group.visible = stage.gallery.group.visible = true;
    if (stage.shelf) { stage.shelf.wants.fill(0); for (const f of stage.shelf.flying) stage.shelf.wants[f.slot.i] = -1; }
    if (!b.sound) sound.toggle(false);
    stage.scene.remove(this.group);
    // 自己建的贴图从显存里放掉。会滑开的墙板借的是主页墙面的贴图，墙还在用，不能动
    const home = maps(stage.scene);
    for (const t of [...maps(this.group), ...this.extra, ...Object.values(this.cards)]) if (!home.has(t)) t.dispose();
    kit = null;                                          // 物品的图也放掉了，下次进来重新取
    this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    for (const [k, f, o, who = window] of this.ears) who.removeEventListener(k, f, o);
    this.ui.remove();
    const { classList } = document.documentElement;
    classList.replace("dark", "woke"); setTimeout(() => classList.remove("woke"), 600);
    if (b.song && !this.on.done) this.player.play();
    this.ask.over();
  }

  later(ms, f) { const j = setTimeout(() => { this.jobs.delete(j); f(); }, ms); this.jobs.add(j); }

  // ---- 光
  /** 手电现在真的亮着哪一档 */
  get shining() { return this.on.torch && this.short <= 0 ? this.lamp : 0; }
  /** 换档：白 → 紫（装了水晶星星才有）→ 关 */
  flick() {
    this.sound.snap();
    if (!this.on.torch || this.given || this.black) return;
    this.lamp = this.on.star ? [1, 2, 0][this.lamp] : +!this.lamp;
    this.fill();
  }
  /** 手电照到 p 有多亮，和 gl.js 的 beam 一样 */
  shine(p) {
    const T = this.stage.shared.uTorch.value, d = p.clone().sub(EYE), L = d.length(), c = (d.x * T.x + d.y * T.y + d.z * T.z) / L;
    return this.beam * (smoothstep(c, .958, .990) + .30 * smoothstep(c, .985, 1)) * 1.7 / (.35 + .75 * L);
  }
  /** 一盏小灯：位置、照多远（越大越近）、颜色、亮度 */
  glow(p, spread, [r, g, b], k = 1) {
    const s = this.stage.shared, i = this.lights++;
    if (i >= GLOWS) return;
    s.uGlowAt.value[i].set(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2], k > .001 ? spread : 0);
    if (this.dip > 0) k *= .05;                         // 灯一闪：屋里的小灯跟着一起灭
    s.uGlowCol.value[i].set(r * k, g * k, b * k);
  }
  /** 黑里这个地方看不看得见 */
  lit(p) {
    if (this.inside) return !this.black || this.shining && this.beam > .3;
    if (this.shining && this.beam > .3 || this.level.room > .5) return true;
    const { uGlowAt: A, uGlowCol: C } = this.stage.shared;
    let sum = 0;
    A.value.forEach((a, i) => { if (a.w > 0) sum += (C.value[i].x + C.value[i].y * 1.4 + C.value[i].z * .8) / (1 + ((p.x - a.x) ** 2 + (p.y - a.y) ** 2 + (p.z - a.z) ** 2) * a.w); });
    return sum > .10;
  }

  /** 每一帧：哪些亮，哪些灭 */
  rule(t, dt) {
    const { stage, toys, level: v, want } = this, s = stage.shared, { props, guide, dial, holo, gallery } = stage;
    this.t += dt;
    if (this.spark !== null && this.spark !== undefined) {
      this.spark += dt;
      v.room = TREMBLE.findLast(k => k[0] <= this.spark)[1];
      v.pc = v.net = v.room;
      if (this.spark > 1.25) this.spark = null;
    } else for (const k in v) v[k] += clamp(want[k] - v[k], -dt / .25, dt / (k === "room" ? 1.6 : .7));
    if (v.room < .5) this.group.visible = true;
    if (v.room < .1 && !this.here) stage.neko.out = true;   // 灯一闪，猫娘不见了
    if (this.peek && !stage.zoomed) this.peek = false;
    s.uCut.value = 1 - v.room;
    s.uRoom.value *= v.room;
    s.uBeat.value *= v.pc;
    s.uGal.value.multiplyScalar(v.room);
    s.uHolo.value *= v.net;
    holo.group.visible = v.net > .02;
    gallery.group.visible = v.room > .5;
    guide.mesh.material.uniforms.uLevel.value = guide.level * v.net;
    guide.mesh.visible = v.net > .02;
    dial.mesh.material.uniforms.uLevel.value = dial.level * v.pc;
    props.mains = v.pc;
    toys.rack.visible = v.pc > .5;
    if (v.room < .5) toys.air.group.visible = !!this.on.auth;
    stage.deck = { left: 0, low: innerHeight > innerWidth ? .1 : clamp(104 / innerHeight, .1, .2), keys: true };   // 显示器让开底下的物品栏，键盘和旋钮也要露出来

    // 手电照着鼠标；手机上照着画面正中，点哪儿就往哪儿晃一下。凑近看着什么的时候，稳稳照在它上面
    if (this.close === "screen") {
      if (stage.away < .3) this.sat = true; else if (this.sat && stage.away > .75 && !this.busy) this.away();   // 坐着的时候拖着转开了，就算站起来
      if (this.close && innerWidth < innerHeight && this.framed !== this.desk.part?.join()) this.sit();             // 打开了别的程序，换一段看
    } else this.sat = false;
    if (this.deep !== this.wasDeep) { this.wasDeep = this.deep; if (!this.deep) this.backed = performance.now(); this.quit.textContent = this.deep ? "返回" : "离开"; }
    this.edge(dt);
    const near = this.close && !["screen", "wall", "enl", "jars", "trays"].includes(this.close), still = !near && (this.mouse || performance.now() - this.touched < 900), X = still ? this.x : innerWidth / 2, Y = still ? this.y : innerHeight * (near ? .5 : .46);
    const T = s.uTorch.value, d = this.toward(X, Y), k = 1 - Math.exp(-dt * 13), on = this.shining;
    this.short = Math.max(0, this.short - dt);
    if (on !== this.shone) {
      const note = this.paper.querySelector(".sticky");
      if (on) { note?.classList.add("hot"); note?.style.removeProperty("--faded"); }
      else if (this.shone) this.dimmed = performance.now();      // 便签上的夜光从这时候开始褪，合着的时候也一样
      this.shone = on; this.ui.dataset.lamp = on; this.fill();
    }
    this.beam += ((on ? 1 : 0) - this.beam) * (1 - Math.exp(-dt * (on ? 12 : 26)));
    d.lerp(V3(T.x, T.y, T.z), 1 - k).normalize();
    T.set(d.x, d.y, d.z, this.beam * (.97 + .03 * Math.sin(this.t * 41)) * (this.ask.reading() ? .5 : 1));
    if (on) s.uTint.value.lerp(V3(...(on === 2 ? VIOLET : WHITE)), 1 - Math.exp(-dt * 16));
    this.lampU.uViolet.value = s.uTint.value.x < .5 ? 1 : 0;
    this.lampU.uDark.value = 1 - smoothstep(this.beam, 0, .12);

    // 相机的闪光灯
    this.flash = Math.max(0, this.flash - dt / .85);
    const f = this.flash > .82 ? (1 - this.flash) / .18 : smoothstep(this.flash, 0, .82);
    s.uGloom.value.set(.0016 + f * .75, .0026 + f * .78, .0050 + f * .90);

    // 夜光：照着的时候攒，攒满能亮二十多秒
    for (const g of this.glowing) {
      if (!g.mesh.visible && !g.always) continue;
      g.charge = clamp(g.charge + (this.shine(g.p) > .10 ? dt * 3.2 : -dt / 25), 0, 1);
      g.mesh.material.uniforms.uCharge.value = smoothstep(g.charge, 0, .55);
    }
    this.lights = 0;
    this.tell(t, dt, d);
    this.haunt(dt);
    for (let i = this.lights; i < GLOWS; i++) s.uGlowAt.value[i].w = 0;
    toys.nextIdle = Infinity;
  }

  /** 鼠标停在画面左右边上，就慢慢往那边转，不用一直拖 */
  edge(dt) {
    const { look } = this.stage, k = this.mouse && this.free && !this.close && !this.paper.classList.contains("on") && !look.held && !look.aim && performance.now() - this.moved < 9000 ? this.x / innerWidth * 2 - 1 : 0;
    const want = Math.abs(k) > .925 && this.y > innerHeight * .13 ? Math.sign(k) * smoothstep(Math.abs(k), .925, 1) * .62 : 0;
    this.dwell = want ? (this.dwell ?? 0) + dt : 0;
    look.ex = this.dwell > .16 ? want : 0;
  }
  get free() { return !this.busy && !this.carry && !this.ask.reading() && !this.ui.classList.contains("away"); }

  toward(x, y) { const { ray, camera } = this.stage; ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera); return ray.ray.direction.clone(); }
  /** 世界坐标在屏幕上的哪儿；在背后的返回 null */
  screen(p) { const q = V3(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]).project(this.stage.camera); return q.z > 1 ? null : { x: (q.x + 1) / 2 * innerWidth, y: (1 - q.y) / 2 * innerHeight, nx: q.x, ny: q.y }; }
  inView(p, edge = 1) { const q = this.screen(p); return !!q && Math.abs(q.nx) < edge && Math.abs(q.ny) < edge; }
  /** 转过去看一眼 */
  face(p) { const d = V3(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]).sub(EYE); this.stage.look.face(Math.atan2(d.x, -d.z), clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -.85, .6)); }

  // ---- 凑近看
  lean(what) {
    const { stage } = this, a = innerWidth / innerHeight, H = a >= 1 ? Math.min(.97, 2.1 / a) * 1.10 : Math.min(2, .93 / a) * .92;
    if (this.close !== what) this.sound.click();
    this.close = what;
    if (what === "screen") { this.sit(); return; }
    const [p, w, h] = this.view(what, a < 1), far = p.distanceTo(EYE);
    stage.wantFocus = 0;
    stage.lean(p.toArray(), Math.min((a >= 1 ? .60 : .92) * H * a * far / w, (innerHeight < 520 ? .76 : .60) * H * far / h));
  }
  /** 坐到电脑前。竖着的屏幕窄，整块显示器放进来按键就太小了：在用哪一段，就凑近哪一段 */
  sit() {
    const { stage } = this, part = innerWidth < innerHeight ? this.desk.part : null, { c, w, R } = room.screen;
    this.framed = part?.join();
    stage.wantFocus = 1;
    if (!part) { stage.unzoom(); stage.look.face(0); return; }
    const a = ((part[0] + part[1]) / 2 / W - .5) * w / R;      // 屏幕是弧的
    stage.lean([c[0] + R * Math.sin(a), c[1], c[2] + R * (1 - Math.cos(a))], W / (part[1] - part[0]));
  }
  /** 退回来 */
  away() { if (!this.close) return; this.backed = performance.now(); if (this.close === "screen") this.stage.wantFocus = 0; const was = this.close; this.close = null; this.stage.unzoom(); this.left(was); }
  /** 她来了、门还锁着：这时候没有别的地方可回 */
  get trapped() { return !!(this.on.caught || this.got.half) && !this.on.free; }
  /** 正拿着书、展开着纸、凑近看着什么，或者人在暗室里：右上角的按钮是“返回”，平时是“离开” */
  get deep() { return this.ask.reading() || this.paper.classList.contains("on") || !!this.close || !!this.peek || this.inside && !this.trapped; }
  get powered() { return this.level.pc > .5; }
  leave() {
    if (performance.now() - (this.backed ?? -9e9) < 700) return;     // 连点两下别直接离开了
    if (!this.deep) { this.stop(); return; }
    if (this.busy) return;
    this.backed = performance.now();
    if (this.paper.classList.contains("on")) this.fold();
    else if (this.ask.reading()) this.ask.shut();
    else if (this.inside && !this.close) this.leaveRoom();
    else { this.sound.click(); if (this.close) this.away(); else this.stage.unzoom(); }
  }
  /** 开始拖着转身了 */
  drag() { if (this.close && this.close !== "screen") this.away(); }

  // ---- 指着和点
  pick(x, y) {
    if (this.ask.reading()) return null;
    if (this.next) return { name: "hush" };      // 她正说着：点哪儿都是听下一句
    this.toward(x, y);
    const { ray } = this.stage, all = this.targets().filter(t => t[1]?.visible), first = loose => all.filter(t => !!t[2] === loose).flatMap(([name, m, , solid]) => ray.intersectObject(m, false).slice(0, 1).filter(h => !solid || solid(h.uv)).map(h => ({ name, uv: h.uv, far: h.distance, point: h.point, obj: m }))).sort((a, b) => a.far - b.far)[0];
    const own = first(false) ?? first(true) ?? this.almost(all, x, y);     // 为了好点中而放大的范围（第三项是 true）看不见，不能挡住后面真看得见的东西
    const { mesh } = this.stage.neko;
    mesh.raycast = () => {};                     // 她在不在、点没点到，上面已经算过；身上一万多个三角形，每挪一下鼠标别再算一遍
    const h = own ?? (this.inside ? null : this.stage.pick(x, y));
    delete mesh.raycast;
    if (!h || h.name === "card") return null;
    if (h.name === "toy" && this.vanished(h.k)) return { name: "dark", point: h.point };   // 已经不在那儿了
    const p = h.point ?? (h.name === "book" ? this.stage.shelf.book(h.i).p : null);
    return !this.shines(h) && (p && !this.lit(p) || !this.shining && ["letter", "code", "book"].includes(h.name)) ? { name: "dark", point: p } : h;
  }
  /** 点在小东西旁边一点点：手指比鼠标多让一些 */
  almost(all, x, y) {
    let best = null, far = this.mouse ? 8 : 24;
    for (const [name, m] of all) {
      const p = this.tiny.includes(name) && m.getWorldPosition(V3()), q = p && this.screen(p), d = q ? Math.hypot(q.x - x, q.y - y) : far;
      if (d < far) { far = d; best = { name, point: p, obj: m }; }
    }
    return best;
  }
  kind(h) { return h.name === "toy" ? h.k.replace(/\d+$/, "") : h.name; }
  hover(hit) {
    if (hit?.name === "hush") return true;
    const own = !!hit && this.targets().some(([n]) => n === hit.name), can = this.stage.hover(!hit || hit.name === "dark" || own && hit.name !== "lock" ? null : own ? { name: "toy", k: "lock" } : hit);
    this.aimed(hit);
    return !!hit && hit.name !== "dark" && (own || !!can && !["neon", "guide"].includes(hit.name));
  }

  /** 真键盘。用掉了返回 true */
  key(e) {
    const k = e.key;
    if (this.next && (k === " " || k === "Enter" || k === "Escape")) { this.next(); return true; }
    if (k === " " && this.on.torch) { if (!e.repeat) this.flick(); return true; }
    if (this.busy) return false;
    if (k === "Escape") {
      if (this.paper.classList.contains("on")) this.fold();
      else if (this.close === "screen" && this.desk.key(e)) return true;
      else if (this.close) this.away(); else if (this.stage.zoomed) this.stage.unzoom(); else this.hold(null);
      return true;
    }
    if (this.typed(e)) return true;
    if (/^[1-9]$/.test(k) && this.bag[k - 1]) { if (!e.repeat) this.choose(this.bag[k - 1]); return true; }   // 数字键：拿第几样
    return false;
  }

  // ---- 物品栏
  dress() {
    const ui = this.ui = Object.assign(document.createElement("div"), { id: "blackout", className: "away" });
    ui.innerHTML = `<div id="bag-veil"></div><p id="bag-voice" aria-live="polite"></p><button id="bag-quit" type="button">离开</button><div id="bag-paper"></div><p id="bag-name" role="status"></p><div id="bag" role="toolbar" aria-label="物品栏"></div>`;
    document.body.append(ui);
    [this.quit, this.label, this.bar, this.paper, this.speech, this.veil] = ["bag-quit", "bag-name", "bag", "bag-paper", "bag-voice", "bag-veil"].map(id => ui.querySelector("#" + id));
    this.quit.addEventListener("click", () => this.leave());
    this.quit.addEventListener("pointerenter", () => { if (this.here && !this.deep) this.quit.textContent = LINES.leave; });   // 在她面前想走，按钮上的字会偷偷变成她的话。按下去照样能走
    this.quit.addEventListener("pointerleave", () => { this.quit.textContent = this.deep ? "返回" : "离开"; });
    this.gleam = HERS.map(c => { const m = this.bead(c); this.group.add(m); return m; });
    this.paper.addEventListener("click", e => { if (this.busy) return; if (e.target.closest("article") && this.flipPaper) this.flipPaper(e); else this.fold(); });
    this.bar.addEventListener("pointerdown", e => this.grab(e));
    const aim = e => { if (ui.contains(e.target) && !this.carry) return; this.mouse = e.pointerType !== "touch"; this.x = e.clientX; this.y = e.clientY; this.touched = this.moved = performance.now(); };
    this.ears = [["pointermove", aim, { passive: true }], ["pointerdown", aim, { passive: true, capture: true }], ["pagehide", () => this.stop(true)], ["pointerout", e => { if (!e.relatedTarget) { this.moved = -9e9; this.stage.look.ex = 0; } }], ["resize", () => { if (this.close) setTimeout(() => { if (this.close && !this.gone) this.lean(this.close); }, 80); }], ...[this.stage.renderer.domElement, ui].map(o => ["contextmenu", e => { e.preventDefault(); if (this.on.torch) this.flick(); }, undefined, o]), ["wheel", e => e.preventDefault(), { passive: false }, ui]];
    for (const [k, f, o, who = window] of this.ears) who.addEventListener(k, f, o);
    this.fill();
  }

  fill(fresh) {
    const n = Math.max(5, this.bag.length);
    this.bar.replaceChildren(...[...Array(n)].map((_, i) => {
      const k = this.bag[i], b = Object.assign(document.createElement("button"), { type: "button", ariaLabel: k ? NAMES[k] : "空", disabled: !k });
      if (!k) return b;
      b.className = "full" + (k === this.held ? " held" : "") + (k === fresh ? " new" : "");
      b.dataset.k = k;
      b.append(Object.assign(new Image(), { src: this.picture(k), alt: "", draggable: false }));
      if (k === "torch") { b.dataset.lamp = this.on.torch ? this.shining : "none"; b.append(this.on.torch ? Object.assign(new Image(), { className: "mark", src: MARKS[this.shining], alt: "" }) : Object.assign(document.createElement("i"), { className: "empty" })); }
      b.addEventListener("click", () => { if (!this.dragged) this.choose(k); });
      return b;
    }));
    if (this.held === this.named) return;
    this.named = this.held;
    this.label.classList.remove("on");               // 刚拿到手里时亮两秒名字，再久会挡住后面的东西
    if (!this.held || this.held === "torch") return;
    this.caption(NAMES[this.held]);
  }
  /** 物品栏上面亮两秒的一行小字 */
  caption(text) { this.label.classList.remove("on"); this.label.textContent = text; void this.label.offsetWidth; this.label.classList.add("on"); }
  hold(k) { if (this.held === k) return; this.held = k; this.fill(); }

  /** 从物品栏里拖出来，松在哪儿就用在哪儿 */
  grab(e) {
    const k = e.target.closest?.(".full")?.dataset.k;
    this.dragged = false;
    if (!k || this.busy || e.button) return;
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
    let ghost = null;
    const move = m => {
      if (m.pointerId !== id) return;
      if (!ghost && Math.hypot(m.clientX - x0, m.clientY - y0) > 10) { ghost = Object.assign(new Image(), { src: this.picture(k), className: "bag-ghost", alt: "" }); this.ui.append(ghost); this.carry = k; this.dragged = true; }
      if (ghost) ghost.style.transform = `translate(${m.clientX - 34}px, ${m.clientY - 34}px)`;
    }, drop = m => {
      if (m.pointerId !== id) return;
      for (const [n, f] of [["pointermove", move], ["pointerup", drop], ["pointercancel", drop]]) removeEventListener(n, f, true);
      if (!ghost) return;
      ghost.remove(); this.carry = null;
      if (m.type === "pointercancel" || this.busy) return;
      const on = document.elementFromPoint(m.clientX, m.clientY), slot = on?.closest?.("#bag .full")?.dataset.k;
      if (slot && slot !== k) { this.hold(k); this.choose(slot); return; }
      if (on !== this.stage.renderer.domElement) return;
      this.hold(k);
      this.tap(this.pick(m.clientX, m.clientY), true);
    };
    for (const [n, f] of [["pointermove", move], ["pointerup", drop], ["pointercancel", drop]]) addEventListener(n, f, true);
  }

  /** 拿到一样东西：从原来的地方飞进物品栏 */
  take(k, from) {
    if (this.got[k]) return;
    this.got[k] = true;
    const p = from && this.screen(from) || { x: innerWidth / 2, y: innerHeight / 2 }, fly = Object.assign(new Image(), { src: this.picture(k), className: "bag-fly", alt: "" });
    this.ui.append(fly);
    this.bag.push(k);
    this.save();
    this.fill();
    const slot = this.bar.querySelector(`[data-k="${k}"]`), r = slot.getBoundingClientRect(), img = slot.firstElementChild, put = (x, y, s) => `translate(${x - 42}px, ${y - 42}px) scale(${s})`;
    img.style.visibility = "hidden";
    this.sound.pop();
    const go = fly.animate([{ transform: put(p.x, p.y, .3), opacity: 0 }, { transform: put(p.x, p.y - 46, 1.15), opacity: 1, offset: .35 }, { transform: put(p.x, p.y - 46, 1.15), offset: .6 }, { transform: put(r.x + r.width / 2, r.y + r.height / 2, .62) }], { duration: this.calm ? 260 : 640, easing: "ease-in-out" });
    go.finished.catch(() => {}).then(() => { fly.remove(); if (this.gone) return; const now = this.bar.querySelector(`[data-k="${k}"] img`); if (now) now.style.visibility = ""; this.sound.tick(); });
  }
  drop(k) { this.bag = this.bag.filter(b => b !== k); if (this.held === k) this.held = null; this.save(); this.fill(); }
  /** 用不上：晃一下 */
  refuse() { const b = this.bar.querySelector(".held"); this.sound.thud(); if (b) { b.classList.remove("no"); void b.offsetWidth; b.classList.add("no"); } }

  /** 展开一张纸。flip：点纸就翻过来；给的是函数就照它的来（日记一页页翻） */
  unfold(html, flip) {
    this.folded();                                 // 上一张还摊着，先当它收起来了
    this.ask.paper(true);
    this.paper.innerHTML = html;
    this.flipPaper = typeof flip === "function" ? flip : flip ? () => { this.paper.firstElementChild.classList.toggle("over"); this.sound.page(); } : null;
    this.paper.classList.add("on");
    this.sound.page();
  }
  fold() { if (!this.paper.classList.contains("on")) return; this.paper.classList.remove("on"); this.ask.paper(false); this.folded(); }
  /** 有的事要等这张纸收起来再做（after），只做一次 */
  folded() { const f = this.after; this.after = null; f?.(); }

  // ---- 机器人的嗡嗡声：在哪边就从哪边传来
  hum(on) {
    const { ctx, out } = this.sound;
    if (!on) { const h = this.motor; if (h) { h.gain.gain.setTargetAtTime(0, ctx.currentTime, .2); setTimeout(() => { h.a.stop(); h.b.stop(); }, 900); this.motor = null; } return; }
    if (!ctx || this.motor) return;
    const a = ctx.createOscillator(), b = ctx.createBufferSource(), low = ctx.createBiquadFilter(), band = ctx.createBiquadFilter(), g2 = ctx.createGain(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    a.type = "sawtooth"; a.frequency.value = 88; low.type = "lowpass"; low.frequency.value = 260;
    b.buffer = this.sound.noise; b.loop = true; band.type = "bandpass"; band.frequency.value = 780; band.Q.value = 1.4; g2.gain.value = .5;
    gain.gain.value = 0;
    a.connect(low).connect(gain); b.connect(band).connect(g2).connect(gain);
    gain.connect(pan).connect(out);
    a.start(); b.start();
    this.motor = { a, b, gain, pan };
  }
  follow(p) {
    const h = this.motor;
    if (!h) return;
    const d = p.clone().sub(EYE), side = Math.sin(Math.atan2(d.x, -d.z) - this.stage.look.heading), now = this.sound.ctx.currentTime;
    h.pan.pan.setTargetAtTime(clamp(side, -.95, .95), now, .08);
    h.gain.gain.setTargetAtTime(this.toys.robot.hold ? 0 : .055 / (.6 + d.setY(0).length() * .5), now, .15);
  }
}

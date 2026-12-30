// 雨夜来客：窗外吊着一块搁板，放上罐头或者纸箱，过一会儿就有流浪猫来躲雨，点一下拍张照进相册。
// 规矩在 cats/come.js（谁、什么时候来），画在 cats/art.js。猫画进窗外的城市里（city.js 的画布），所以隔着挂水珠的玻璃看过去，水珠、雾、闪电都照旧。
// 放过东西的人，下次进屋以后 main.js 会先把窗外这一块叫起来（wake），不用点开游戏也看得到猫
import "./cats/style.css";
import * as THREE from "three";
import { BOARD, ledge, photo, PLACE, prints, scene } from "./cats/art.js";
import { CATS, dusk, Visits } from "./cats/come.js";
import { canvas, COMMON, MIX, texOf } from "../gl.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils, AT = [.42, 1.505, -1.335], MM = .001;   // AT：搁板正中在屋里的坐标，窗玻璃外面一点。它要比显示器上的灯条高，又要在全息图右边、窗框左边
const BOX = [AT[0] - BOARD.x * MM, AT[1] - (BOARD.h - BOARD.y) * MM, BOARD.w * MM, BOARD.h * MM];
const NAMES = { coal: "煤球", cube: "方糖", dusk: "阿暮", disc: "黑胶" };                              // 要画在界面上的字都写在这个文件里，tools/font.py 只从这儿取
const COME = .95, GO = .7, FRAME = 1 / 22;                                                        // 跳上来、跳下去各几秒；多久重画一次

const SHOW = /* glsl */ `
in vec2 vUv; out vec4 o;
uniform sampler2D tMap; uniform float uShow, uLamp; uniform vec3 uSky;
void main() {
  vec4 k = texture(tMap, vUv); vec3 e = k.a > .002 ? k.rgb / k.a : vec3(0.), c = toLinear(min(e, 1.));
  float own = smoothstep(.955, 1., max(e.r, max(e.g, e.b)));                // 眼睛和灯泡自己会亮，别的靠灯和天光照
  c *= vec3(1.05, .86, .68) * uLamp + uSky * .5 + own * (.6 + 1.5 * uLamp);
  vec2 q = (vUv - vec2(.53, .55)) / vec2(.47, .45);
  vec3 halo = vec3(1., .50, .20) * uLamp * .42 * sq(max(0., 1. - dot(q, q)));  // 灯在雨雾里照出来的一团，猫的影子就衬在它前面
  float a = k.a * uShow;
  o = vec4(c * a + halo * uShow * (1. - a), a);
}`;

/** 窗外的那一块：一直留在屋里，猫来不来都归它管 */
class Sill {
  constructor({ stage, sound, player }) {
    Object.assign(this, { stage, sound, player, visits: new Visits(), calm: stage.calm });
    this.c = canvas(BOARD.w, BOARD.h); this.x = this.c.getContext("2d");
    this.front = canvas(BOARD.w, BOARD.h);                              // 爪印，变了才重画
    this.tex = texOf(this.c, true);
    this.tex.premultiplyAlpha = true;
    const { u } = stage.city.pass, g = stage.city.glass.material.uniforms;
    this.u = { tMap: { value: this.tex }, uShow: { value: 0 }, uLamp: { value: 1 }, uSky: { value: new THREE.Vector3() }, uCam: g.uCam, uRect: g.uRect, uBox: { value: new THREE.Vector4(...BOX) } };
    this.lamps = u.uLamps; this.light = u.uLight;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.u, depthTest: false, ...MIX,
      vertexShader: `precision highp float; in vec3 position; in vec2 uv; uniform vec3 uCam; uniform vec4 uRect, uBox; out vec2 vUv;
void main() { vUv = uv; vec2 t = (uBox.xy + uv * uBox.zw - uCam.xy) / (uCam.z - ${AT[2].toFixed(3)}); gl_Position = vec4((t - uRect.xy) / uRect.zw * 2. - 1., 0., 1.); }`,
      fragmentShader: COMMON + SHOW,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;                                          // 在飞车前面
    this.mesh.onBeforeRender = () => this.frame();                      // 窗外每画一帧，它跟着动一帧
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(1, 1, .02), new THREE.MeshBasicMaterial({ visible: false })); // 点得到的地方
    this.hit.name = "guest";
    this.hit.layers.mask = 0;
    stage.targets.push(this.hit);
    this.t = this.drawn = 0; this.last = performance.now(); this.check = 0;
    this.pose = { look: [0, 0], open: 1, ears: 0, down: 0, tilt: 0, happy: 0, sunk: 0 };
    this.blink = 2; this.twitch = 3; this.meal = 2; this.glad = 0;
    this.here = this.visits.s.now?.id ?? null;                          // 画着哪只。跳下去的时候，规矩里它已经走了
    this.set = this.visits.s.thing;                                     // 画着什么东西
    this.jump = this.here ? 1 : 0;
    this.visits.keep();
    this.stamp();
    addEventListener("pagehide", () => this.visits.keep());
  }

  /** 屋里现在的样子，猫看这个决定来不来 */
  get has() { const now = Date.now(); return { rain: !!this.stage.city.wantRain, song: this.player.playing, dusk: dusk(now) }; }
  /** 天色属于哪一种，记在照片里 */
  get air() { const { night, day } = this.stage.sky; return night > .55 ? "night" : day > .55 ? "day" : "dusk"; }

  stamp() { // 玻璃上的爪印，越早的越淡
    const c = this.front.getContext("2d"), now = Date.now(), list = this.visits.s.prints.filter(p => p.id !== this.here || this.jump < .1);
    c.clearRect(0, 0, BOARD.w, BOARD.h);
    c.save(); c.translate(BOARD.x, BOARD.y);
    prints(c, list.map((p, i) => ({ id: p.id, spot: CATS.findIndex(k => k.id === p.id), k: Math.max(.45, 1 - (now - p.at) / 6e5) * (1 - (list.length - 1 - i) * .16) })));
    c.restore();
    this.stamped = now;
  }

  put(thing) {
    this.visits.put(thing, Date.now());
    this.sound.pad();
    if (!this.here) this.set = this.visits.s.thing;                     // 猫还在的话，等它跳下去再换
    this.dirty = true;
    this.onchange?.();
  }

  /** 给猫拍一张，收进相册。没有猫就什么也不做 */
  snap() {
    const { visits, stage } = this, { now } = visits.s;
    if (!now || this.jump < .8) return;
    const rec = { air: this.air, rain: !!stage.city.wantRain, thing: this.set };
    visits.snap(Date.now(), rec);
    this.sound.shutter();
    if (!this.calm) stage.flash = .8;
    this.glad = 2.6; this.pose.ears = 1;
    setTimeout(() => this.sound.meow(), 420);
    this.nudge("catsnap");
    stage.toys.deeds.photo(photo(canvas(1200, 900), CATS.find(c => c.id === now.id), rec), NAMES[now.id]);
    this.onchange?.();
  }

  /** 猫娘也看见了。玩的时候她本来不理人（mind.hold），这两样她没有台词，直接做 */
  nudge(k) { const { neko } = this.stage; if (neko.mesh.visible && neko.mind.free) neko.mind.react(k); }

  frame() {
    const now = performance.now(), dt = Math.min(.1, (now - this.last) / 1000), { classList: on } = document.documentElement, dark = on.contains("dark") || on.contains("gaming") && !this.open, { u, stage, pose } = this;
    this.last = now; this.t += dt;
    u.uShow.value = dark ? 0 : clamp(u.uShow.value + dt * 1.6, 0, this.open || this.set || this.here || this.visits.s.prints.length ? 1 : 0);
    const sky = stage.sky, day = this.light.value;
    if (dark) return;                                                   // 停电、在玩别的小游戏的时候，窗外什么也没有，猫的时间也停着
    u.uLamp.value = lerp(1, clamp((this.lamps.value - .26) / .6, 0, 1), day);
    u.uSky.value.set(...sky.lo).add({ x: sky.hi[0], y: sky.hi[1], z: sky.hi[2] }).multiplyScalar(day);

    if ((this.check += dt) > .5) {
      this.check = 0;
      const what = this.visits.tick(Date.now(), this.has);
      if (what === "come") { this.sound.rustle(); setTimeout(() => this.sound.meow(), 700); this.nudge("cat"); }
      if (Date.now() - this.stamped > 2e4) { this.stamp(); this.dirty = true; }
      if (what) this.onchange?.();
    }
    const want = this.visits.s.now?.id ?? null;
    if (this.here !== want && this.here) { // 跳下去
      this.jump -= dt / GO;
      if (this.jump <= 0 || this.calm) { this.here = null; this.jump = 0; this.glad = 0; this.stamp(); this.dirty = true; }
    } else if (want) { if (!this.here) { this.here = want; this.jump = this.calm ? 1 : 0; this.dirty = true; } this.jump = Math.min(1, this.jump + dt / COME); }
    if (!this.here) this.set = this.visits.s.thing;
    this.place();
    if (this.set !== this.shown || this.here !== this.who) { this.shown = this.set; this.who = this.here; this.dirty = true; }
    if (!stage.city.glass.visible) return;                              // 背对着窗，不用画
    if (this.here && !this.calm) this.live(dt);
    if (!this.dirty && (this.calm || this.t - this.drawn < FRAME)) return;
    this.drawn = this.t; this.dirty = false;
    this.paint();
  }

  /** 眨眼、抖耳朵、看你、吃东西、跟着歌晃 */
  live(dt) {
    const p = this.pose, { look, player } = this.stage, k = 1 - Math.exp(-dt * 5), id = this.here, near = v => 1 - Math.exp(-dt * v);
    this.blink -= dt; this.twitch -= dt; this.meal -= dt; this.glad = Math.max(0, this.glad - dt);
    if (this.blink < -.16) this.blink = 1.6 + Math.random() * 4.5;
    p.open = this.blink < 0 ? Math.abs(this.blink + .08) / .08 : 1;
    if (this.twitch < 0) { this.twitch = 2.5 + Math.random() * 6; p.ears = 1; }
    p.ears *= Math.exp(-dt * 7);
    if (this.meal < 0) { this.eating = !this.eating; this.meal = this.eating ? 3 + Math.random() * 3 : 4 + Math.random() * 5; }
    const eat = this.set === "can" && this.eating && !this.glad ? 1 : 0, hide = id === "cube" && this.eating && !this.glad ? .52 : 0;
    p.down += (eat * (.86 + .14 * Math.sin(this.t * 9)) - p.down) * near(4);
    p.sunk += (hide - p.sunk) * near(6);
    p.happy = this.glad > 0 ? 1 : 0;
    p.look[0] += (clamp(look.mx * 1.1 - .2, -1, 1) - p.look[0]) * k; p.look[1] += (clamp(-look.my + .1, -1, 1) - p.look[1]) * k;
    const beat = id === "disc" && player.playing ? Math.sin(this.t * 3.4) * (.05 + .10 * player.beat) : Math.sin(this.t * .5) * .035;
    p.tilt += (beat + (this.glad ? .10 : 0) - p.tilt) * near(9);
  }

  paint() {
    const { x, set, here, jump, pose, t } = this;
    x.clearRect(0, 0, BOARD.w, BOARD.h);
    x.save(); x.translate(BOARD.x, BOARD.y);
    ledge(x, { drip: this.calm ? .3 : t * .55 % 1, wet: this.stage.city.rain, lamp: this.u.uLamp.value });
    x.drawImage(this.front, -BOARD.x, -BOARD.y);                        // 爪印让着猫，不压在它脸上
    scene(x, { thing: set, id: here, jump, t: this.calm ? 0 : t, ...pose });
    x.restore();
    this.tex.needsUpdate = true;
  }

  /** 猫在屋里的哪一块，毫米换成米 */
  get spot() { const box = this.set === "box", [x, h] = box ? (this.here === "cube" ? [PLACE.box, 170] : [PLACE.beside, 215]) : [PLACE.cat, 235]; return { x: AT[0] + x * MM, y: AT[1] + h * MM / 2, w: .22, h: h * MM }; }
  place() {
    const on = !!this.here && this.jump > .8;
    this.hit.layers.mask = on ? 1 : 0;
    if (!on) return;
    const s = this.spot;
    this.hit.position.set(s.x, s.y, AT[2] + .09); this.hit.scale.set(s.w, s.h, 1); this.hit.updateMatrixWorld();
  }
}

let sill = null, waking = null;
async function rouse(room) {
  const s = new Sill(room);
  await room.stage.compile(s.mesh);
  room.stage.city.pass.scene.add(s.mesh);
  if (import.meta.env.DEV) window.__sill = s;
  return sill = s;
}
/** 把窗外这一块叫起来。只有一份：刚进屋会叫，点开游戏也会叫，两边撞在一起也只做一个，不然关网页的时候，多出来的那份会拿旧存档盖掉新的 */
export const wake = room => waking ??= rouse(room).catch(e => { waking = null; throw e; });
/** 点了窗外的猫 */
export const tap = () => sill?.snap();

const button = (text, cls = "go quiet") => Object.assign(document.createElement("button"), { type: "button", className: cls, textContent: text });

/** 点开游戏：凑到窗边，底下一排放东西、看相册的按钮 */
export default class Cats {
  constructor({ stage, sound, player }) { Object.assign(this, { stage, sound, player }); }

  async start() {
    const { stage } = this;
    this.sill = await wake(this);
    if (this.over) return;
    this.sill.open = true;
    this.before = { focus: stage.wantFocus, most: stage.most };
    this.ui = Object.assign(document.createElement("div"), { id: "cats" });
    const title = Object.assign(document.createElement("h2"), { textContent: "雨夜来客" }), row = Object.assign(document.createElement("div"), { className: "row" });
    this.things = [["can", "罐头"], ["box", "纸箱"]].map(([k, n]) => { const b = button(n); b.dataset.k = k; b.addEventListener("click", () => this.sill.put(k)); return b; });
    this.book = button("相册");
    this.book.addEventListener("click", () => this.album(true));
    row.append(...this.things, this.book);
    this.sheet = Object.assign(document.createElement("div"), { id: "cats-album", inert: true });
    this.sheet.addEventListener("click", () => this.album(false));
    this.ui.append(title, row, this.sheet);
    document.body.append(this.ui);
    document.documentElement.classList.add("catting");
    this.sill.onchange = () => this.refresh();
    this.refresh();
    this.near();
    addEventListener("resize", this.fit = () => requestAnimationFrame(() => { if (!this.over) this.near(); })); // 等屋里按新的画面量好了再对准，不然转屏以后用的还是旧尺寸
    requestAnimationFrame(() => this.ui.classList.add("on"));
  }

  /** 镜头凑到窗边。横着看留住半边窗，竖着看搁板正好占满屏宽 */
  near() {
    const { stage } = this, a = innerWidth / innerHeight, far = 1.4 - AT[2];
    stage.wantFocus = 0;
    stage.most = 5;
    const h = a >= 1 ? Math.min(.97, 2.1 / a) : stage.base.h, tall = Math.max(.80, .56 / a);   // 画面里要装下多高的一块，米
    stage.lean([AT[0] - .02, AT[1] + (a >= 1 ? .21 : .17), AT[2]], h * far / tall);
  }

  refresh() {
    const { thing, met } = this.sill.visits.s, n = Object.values(met).reduce((a, m) => Math.max(a, m.at), 0);
    for (const b of this.things) { const on = b.dataset.k === thing; b.setAttribute("aria-pressed", on); b.classList.toggle("quiet", !on); }
    if (n > (this.shots ?? n) && !this.showing) this.book.classList.remove("quiet"); // 相册里多了一张，按钮亮着，翻开了才暗
    this.shots = n;
    if (this.showing) this.cards();
  }

  cards() {
    const { met } = this.sill.visits.s;
    this.sheet.replaceChildren(...CATS.map(k => {
      const f = document.createElement("figure"), rec = met[k.id];
      f.className = rec ? "got" : "";
      f.append(photo(canvas(640, 480), k, rec), Object.assign(document.createElement("figcaption"), { textContent: rec ? NAMES[k.id] : "？" }));
      return f;
    }));
  }
  album(on) {
    if (this.showing === on) return;
    this.showing = on;
    if (on) { this.cards(); this.book.classList.add("quiet"); }
    this.sheet.inert = !on;
    this.ui.classList.toggle("open", on);
    if (on) this.sound.slide(); else this.sound.click();
  }

  // ---- 画面、点击、键盘
  pick(x, y) { const h = this.stage.pick(x, y); return h?.name === "guest" ? h : null; }
  hover(hit) { return !!hit; }
  tap(hit) { if (this.showing) this.album(false); else if (hit) this.sill.snap(); }
  key(e) { if (!["Enter", " "].includes(e.key) || document.activeElement !== document.body) return false; this.tap(true); return true; }

  stop() {
    this.over = true;
    if (!this.before) return;
    const { stage, before } = this;
    removeEventListener("resize", this.fit);
    this.sill.open = false; this.sill.onchange = null;
    stage.most = before.most; stage.wantFocus = before.focus;
    stage.unzoom(); stage.look.face(0);
    this.ui.classList.remove("on");
    document.documentElement.classList.remove("catting");
    setTimeout(() => this.ui.remove(), 300);
  }
}

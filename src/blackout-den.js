// 停电解谜里墙后面的暗室：她冲照片的地方。底图是 room/den.py 从镜头这一点往六个方向拍的，贴在一个盒子上；
// 会变的东西（海报、罐子上的字、钉着的照片、红线、放大机照出来的光）现画，位置也由那个脚本算好，在 den.json 里。
// 玩法从上到下：看清三个盘子 → 放大机对焦 → 曝光、过三个盘子 → 照片补进墙上那一圈 → 按先后连红线 → 拿到她那半封信 → 她来了，门锁问话
import * as THREE from "three";
import den from "./den.json";
import room from "./room.json";
import * as Art from "./blackout-art.js";
import { EYE, EYES, HERS, rest, V3 } from "./blackout-base.js";
import { LINES, TAKEN } from "./blackout-lines.js";
import { ADD, canvas, FONT, LIT, MIX, picture, texOf, world } from "./gl.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils, TAU = Math.PI * 2;
const SIDES = { front: [[0, 0, -1], [1, 0, 0], [0, 1, 0]], right: [[1, 0, 0], [0, 0, 1], [0, 1, 0]], back: [[0, 0, 1], [-1, 0, 0], [0, 1, 0]], left: [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], up: [[0, 1, 0], [1, 0, 0], [0, 0, 1]], down: [[0, -1, 0], [1, 0, 0], [0, 0, -1]] };   // 前、右、上，和 room/pack.py 一致
const EDGE = 1.004, LO = den.box.slice(0, 3), HI = den.box.slice(3);
const BATH = [2, 0, 1];                          // 三个盘子从左到右是哪一步：定影、显影、停影
const SHARP = 6;                                 // 旋钮拧到第几格最清楚
const AT = n => n * 3 % 7;                       // 第 n 张照片钉在一圈里的第几个位置：按先后连起来是一颗七角星
const NAME = "GEMINI";
const SAFE = V3(.33, 1.985, .74);                // 安全灯挂在哪儿
const SEAT = { at: V3(-.66, 0, 2.426), up: .72, aim: -.10, fov: 36, eyes: [[.4272, .3515], [.5728, .3515]] };   // 门边的小圆凳：和 room/plush.py 里的数一样，摆出来大小、角度才对。eyes 是玩偶的眼睛在图上的位置
const RISE = 2.3;                                // 那两只眼睛升到她的高度要几秒

/** 屋里的光：红灯、放大机、小屏幕各开几成，由 uLamps 给；手电和别的小灯照旧 */
const SHELL = /* glsl */ `
uniform sampler2D tBase, tLamp; uniform vec3 uLo, uHi, uEye, uLamps;
void main() {
  vec3 d = vW - uEye, t = (mix(uLo, uHi, step(0., d)) - uEye) / (d + step(abs(d), vec3(1e-5)) * 1e-4);
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  vec3 p = uEye + d * min(t.x, min(t.y, t.z)), k = hdr(fine(tLamp, vUv, dx, dy)), e = fine(tBase, vUv, dx, dy);
  o = vec4(vec3(1., .030, .016) * k.r * .80 / (1. + k.r * .62) * uLamps.x + vec3(1., .88, .70) * k.g / (1. + k.g * .9) * .55 * uLamps.y + vec3(.46, .50, 1.) * k.b * uLamps.z + blackout(seen(hdr(e)), p, 0.), 1.);
}`;
/** 现画的纸片：红灯照着是红的，手电照着才看得见本来的颜色 */
const SLIP = /* glsl */ `
uniform sampler2D tMap; uniform vec3 uLamps, uSafe; uniform float uSelf, uGlare, uNear, uPan, uFlip, uRim;   // uFlip：图是从上往下存的。uRim：轮廓描多亮
void main() {
  vec2 uv = vec2(vUv.x, uFlip > .5 ? 1. - vUv.y : vUv.y);
  vec4 t = crisp(tMap, uv); vec3 a = toLinear(t.rgb / max(t.a, .004)), l = uSafe - vW, n = normalize(vN);
  float r = dot(l, l), s = (.30 + .70 * max(dot(normalize(l), n), 0.)) / r;
  vec3 c = vec3(1., .030, .016) * dot(a, mix(vec3(.78, .16, .06), vec3(.42, .40, .18), uPan)) * s * .46 * uNear * uLamps.x + blackout(a * .56, vW, 0.) + a * uSelf;
  if (uGlare > 0.) c += vec3(1., .2, .2) * uGlare * smoothstep(.10, .0, abs(vUv.x + vUv.y * .6 - .9)) * .05 * uLamps.x;
  o = vec4(c * t.a, t.a);
  if (uRim > 0.) { // 四周有多少是它自己：越靠边越少，边上描亮，外面再晕开一点
    float near = 0.;
    for (int i = 0; i < 8; i++) { float q = float(i) * .7854; near += textureLod(tMap, uv + vec2(cos(q), sin(q)) * .030, 1.).a * .125; }
    o.rgb += (vec3(1., .15, .09) * (1. - smoothstep(.5, 1., near)) * t.a + vec3(1., .05, .03) * .30 * near * near * (1. - t.a)) * uRim * uLamps.x;
  }
}`;

export class Den {
  constructor(game) {
    this.g = game;
    this.scene = new THREE.Scene();
    this.lamps = { value: V3(1, 0, .55) };
    this.want = V3(1, 0, .55);
    this.focus = 1;                                // 放大机的旋钮在第几格
    this.sheet = null;                             // 手里那张相纸：{ lit 曝过光没有，sharp 清不清楚，step 过了几个盘子 }
    this.chain = [0];                              // 红线依次绕过了哪几根钉子
    this.word = ""; this.early = [];               // early：正在核对的时候按的，核对完接着填
    this.miss = 0; this.bad = 0;                   // bad：答错了，红到什么时候
    this.big = {};                                 // 放大看的照片
  }

  /** 六面墙和照片。进门之前就下好 */
  load() {
    return this.loading ??= (async () => {
      const { ext } = await window.early, get = k => picture(`/blackout/${k}.webp`), img = async k => { const i = new Image(); i.src = `/blackout/${k}.webp`; await i.decode(); return i; };
      const walls = await Promise.all(Object.keys(SIDES).flatMap(k => ["base", "lamp"].map(l => picture(`/blackout/den/${this.g.stage.lite ? "lo/" : ""}${k}-${l}.${ext}`))));
      const [thread, kit, ...days] = await Promise.all([get("thread"), img("snap/00"), ...[1, 2, 3, 4, 5, 6].map(n => img("day" + n))]);
      { const im = days[5], c = canvas(im.width, im.height), x = c.getContext("2d"); x.drawImage(im, 0, 0); Art.dayTag(x, 0, 0, im.width, this.g.day); days[5] = c; }   // 今晚那张：吊牌上写着第几天
      this.days = [kit, ...days]; this.walls = walls;            // 正面那两张，门洞里看进来的时候也用（blackout.js 的 portal）
      this.build(walls, thread, await Promise.all(["plush-stool", "plush-empty"].map(get)));
    })().catch(e => { this.loading = null; throw e; });
  }

  build(walls, thread, seat) {
    const { g } = this, { shared } = g.stage, add = m => { this.scene.add(m); return m; };
    Object.keys(SIDES).forEach((k, i) => {
      const [F, R, U] = SIDES[k].map(v => V3(...v)), geo = new THREE.BufferGeometry(), pos = [], uv = [];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(...EYE.clone().add(F).addScaledVector(R, a).addScaledVector(U, b).toArray()); uv.push(.5 + a / EDGE / 2, .5 - b / EDGE / 2); }
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(Array(12).fill(0), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new THREE.Mesh(geo, world(LIT + SHELL, { ...shared, tBase: { value: walls[i * 2] }, tLamp: { value: walls[i * 2 + 1] }, uLo: { value: V3(...LO) }, uHi: { value: V3(...HI) }, uLamps: this.lamps }, { side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
      m.renderOrder = -9; m.frustumCulled = false;
      add(m);
    });
    /** 贴一张纸。face 是朝哪边 */
    const slip = this.slip = (c, w, p, face, { turn = 0, order = 2, h, tex } = {}) => {
      const t = tex ?? texOf(c, true); if (!tex) t.premultiplyAlpha = true;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h ?? w * c.height / c.width), world(LIT + SLIP, {
        ...shared, tMap: { value: t }, uLamps: this.lamps, uSafe: { value: SAFE }, uFlip: { value: tex ? 1 : 0 }, uNear: { value: 1 },
        ...Object.fromEntries(["uSelf", "uGlare", "uPan", "uRim"].map(k => [k, { value: 0 }])),
      }, { ...MIX, depthTest: false }));
      m.position.copy(p); m.lookAt(p.clone().add(face)); m.rotateZ(turn); m.renderOrder = order;
      return add(m);
    };
    const hit = (w, h, d, p) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); m.position.copy(p); return add(m); };
    const N = V3(0, 0, 1), W = V3(-1, 0, 0), E = V3(1, 0, 0), S = V3(0, 0, -1), at = k => V3(...den[k].slice(0, 3));   // 前墙、右墙、左墙、后墙上的东西各朝哪边

    // 冲洗台
    this.poster = slip(Art.poster(), .600, at("poster"), N);
    this.labels = den.trays.map(([x], i) => { const m = Art.ink("violet", g.lampU, Art.label(BATH[i]), .118, V3(x, 1.012, .131), N, { depth: false }); return add(m); });
    this.trays = den.trays.map(([x, y, z]) => hit(.32, .09, .25, V3(x, y, z)));
    this.pbox = hit(.29, .10, .24, at("paper"));
    this.film = slip(Art.strip(this.days[6]), .052, at("film"), N, { turn: .03, order: 3 });
    const [ex, ey, ez, ew, eh] = den.easel;
    this.beam = add(new THREE.Mesh(new THREE.PlaneGeometry(ew, eh), world(LIT + "uniform sampler2D tMap; uniform vec3 uLamps; uniform float uBlur; void main() { vec2 q = abs(vUv - .5) * 2.; float b = .02 + uBlur * .035; o = vec4(toLinear(textureLod(tMap, vUv, uBlur).rgb) * vec3(1., .90, .74) * uLamps.y * .62 * smoothstep(1., 1. - b, q.x) * smoothstep(1., 1. - b, q.y), 0.); }", { ...shared, tMap: { value: texOf(Art.negative(this.days[6]), true) }, uLamps: this.lamps, uBlur: { value: 5 } }, { ...ADD, depthTest: false })));
    this.beam.position.set(ex, ey, ez + .002); this.beam.renderOrder = 4;
    const white = canvas(8, 6); { const x = white.getContext("2d"); x.fillStyle = "#fbf7f2"; x.fillRect(0, 0, 8, 6); }
    this.blank = slip(white, ew * .97, V3(ex, ey, ez + .001), N, { order: 3 }); this.blank.visible = false;
    this.easel = hit(ew + .06, eh + .06, .03, V3(ex, ey, ez)); this.machine = hit(.25, .22, .34, V3(ex, .965, .44));
    this.knob = hit(.080, .080, .026, at("knob").add(V3(0, 0, -.013))); this.button = hit(.046, .050, .020, at("button").add(V3(0, 0, -.010)));   // 两个挨得近，各管各的，别伸到对方身上
    const hand = canvas(64, 64); { const x = hand.getContext("2d"); x.fillStyle = "#fff"; x.beginPath(); x.roundRect(28, 5, 8, 26, 4); x.fill(); }
    this.hand = slip(hand, .058, at("knob").add(V3(0, 0, .0155)), N, { order: 3 }); this.hand.material.uniforms.uSelf.value = .10;

    // 罐子、小屏幕
    TAKEN.forEach(([day, name], i) => slip(Art.jar(day, name), .104, V3(...den.tags[i]), E));
    this.jars = hit(.30, .34, 1.90, V3(den.jars[2][0], 1.30, den.jars[2][2]));
    this.tvs = den.screens.map(([x, y, z, turn], i) => { const c = canvas(330, 220), m = add(new THREE.Mesh(new THREE.PlaneGeometry(...den.screen), world("uniform sampler2D tMap; uniform vec3 uLamps; uniform float uTime; void main() { vec3 c = toLinear(texture(tMap, vUv).rgb); c = mix(vec3(dot(c, vec3(.3, .5, .2))), c, .55) * (.86 + .14 * sin(vUv.y * 330.)) * (.96 + .04 * sin(uTime * 23.)); o = vec4(c * vec3(.8, .86, 1.15) * uLamps.z * 1.1, .4); }", { tMap: { value: texOf(c, true) }, uLamps: this.lamps, uTime: shared.uTime }, { depthTest: false }))); m.position.set(x + .002, y, z); m.rotation.y = Math.PI / 2 - turn * Math.PI / 180; m.renderOrder = 1; m.c = c; return m; });

    // 墙上那一圈：七张照片，第一张有日期，中间五张的日期抓花了，最后一张等着补
    this.prints = this.days.map((im, n) => {
      const p = V3(...den.pins[AT(n)]), m = slip(this.face(n), .238, p, W, { turn: (Art.seeded(n + 3)() - .5) * .14, order: 3 });
      m.pin = p.clone().add(V3(-.006, .090, 0)); m.n = n;
      m.material.uniforms.uNear.value = 2.7; m.material.uniforms.uPan.value = 1;         // 不开手电，在红灯底下也认得出画的是什么
      return m;
    });
    this.dots = this.prints.map(m => { const d = add(new THREE.Mesh(new THREE.CircleGeometry(.0062, 20), world(LIT + "uniform vec3 uLamps; void main() { o = vec4(vec3(.85, .02, .02) * .55 * uLamps.x + blackout(vec3(.62, .02, .03), vW, 0.), 1.); }", { ...shared, uLamps: this.lamps }, { depthTest: false }))); d.position.copy(m.pin); d.rotation.y = -Math.PI / 2; d.renderOrder = 7; return d; });
    this.empty = hit(.03, .21, .25, V3(...den.pins[AT(6)]));
    this.spool = slip({ width: 1, height: 1 }, .096, V3(...den.pins[0]).add(V3(-.02, .168, .150)), W, { tex: thread, order: 5 });
    this.spool.material.uniforms.uNear.value = 2; this.spool.material.uniforms.uRim.value = .16;      // 红线在红灯底下看不见，轮廓提亮一点
    this.tip = slip(this.memo(LINES.string), .210, V3(...den.pins[0]).add(V3(-.004, .160, -.150)), W, { turn: -.05, order: 3 });
    this.note = hit(.02, .085, .230, this.tip.position);                                              // 纸条太扁，上下多一点也算点中
    this.yarn = [...Array(8)].map(() => { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, .0068), world(LIT + "uniform vec3 uLamps; uniform float uHot; void main() { float s = .7 + .3 * sin(vUv.x * 260. + vUv.y * 6.); o = vec4((vec3(1., .02, .02) * (.80 * uLamps.x + uHot) + blackout(vec3(.80, .02, .04), vW, 0.)) * s, 1.); }", { ...shared, uLamps: this.lamps, uHot: { value: 0 } }, { depthTest: false, side: THREE.DoubleSide }))); m.renderOrder = 6; m.visible = false; return m; });
    this.loose = V3(...den.pins[0]);
    const [cx, cy, cz, cw, ch] = den.case;
    this.half = slip(this.torn(), cw * .86, V3(cx - .004, cy, cz), W, { order: 2 });
    const glass = canvas(250, 310); { const x = glass.getContext("2d"); x.fillStyle = "rgb(255 235 240 / .07)"; x.fillRect(0, 0, 250, 310); x.fillStyle = "rgb(255 255 255 / .13)"; x.beginPath(); x.moveTo(0, 120); x.lineTo(150, 0); x.lineTo(205, 0); x.lineTo(0, 165); x.fill(); x.fillStyle = "#d8a45c"; x.beginPath(); x.roundRect(214, 138, 30, 38, 7); x.fill(); x.fillStyle = "#3a1c10"; x.beginPath(); x.arc(229, 153, 5, 0, TAU); x.fill(); x.fillRect(227, 154, 4, 13); }
    this.glass = slip(glass, cw, V3(cx - .030, cy, cz), W, { order: 4 });
    this.case = hit(.05, ch + .04, cw + .04, V3(cx - .02, cy, cz));
    this.board = hit(.02, 1.62, 2.50, V3(1.305, 1.36, 1.40));

    // 门边的小圆凳。刚才还在外面的玩偶，坐在上面
    { const a = V3(SEAT.at.x, EYE.y - SEAT.up + SEAT.aim, SEAT.at.z), w = 2 * Math.tan(SEAT.fov / 360 * Math.PI) * a.distanceTo(EYE), out = EYE.clone().sub(a);
      [this.sit, this.stool] = seat.map(tex => slip({ width: 1, height: 1 }, w, a, out, { tex, order: 3 }));
      for (const m of [this.sit, this.stool]) m.material.uniforms.uNear.value = 2.6;         // 紫色的毛在红灯底下几乎是黑的，提亮一点，看得出是它
      this.perch = V3(SEAT.at.x, EYE.y - SEAT.up + .30, SEAT.at.z);                          // 它的头顶
      this.poke = hit(.36, .30, .30, V3(SEAT.at.x, EYE.y - SEAT.up + .13, SEAT.at.z));
      this.sit.updateMatrixWorld();
      this.homes = SEAT.eyes.map(([x, y]) => this.sit.localToWorld(V3((x - .5) * w, (.5 - y) * w, .012)));
      this.peers = HERS.map(c => add(g.bead(c))); }

    // 门
    this.door = hit(.80, 1.96, .05, at("door").setZ(2.785));
    this.list = slip(Art.likes(), .200, at("list"), S, { turn: -.04 });
    this.quiz = { c: canvas(1020, 780) }; this.quiz.tex = texOf(this.quiz.c, true);
    this.lock = add(new THREE.Mesh(new THREE.PlaneGeometry(.360, .275), world("uniform sampler2D tMap; uniform float uOn; void main() { o = vec4(toLinear(texture(tMap, vUv).rgb) * uOn, .5); }", { tMap: { value: this.quiz.tex }, uOn: { value: 0 } }, { depthTest: false })));
    this.lock.position.copy(at("lock")).setY(1.255); this.lock.lookAt(this.lock.position.clone().add(S)); this.lock.renderOrder = 3;
    this.paintLock();
    this.scene.updateMatrixWorld(true);
  }

  face(n, k) { return Art.print3(this.days[n], { k, ...(n === 0 ? { day: "3.12" } : { seed: n === 6 ? 0 : n * 7 }) }); }
  /** 墙上的纸条。k 是画大几倍，点开看的那张画得细一点 */
  memo(s, k = 1) {
    const c = canvas(640 * k, 150 * k), x = c.getContext("2d");
    x.scale(k, k); x.fillStyle = "#f7e3a4"; x.fillRect(0, 0, 640, 150);
    x.fillStyle = "#a0305c"; x.font = `48px ${FONT}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(s, 320, 78, 600);
    return c;
  }
  /** 玻璃框里那半封信：下半截折到后面去了，只看得见最前面几行的开头 */
  torn() {
    const l = Art.letter("left"), c = canvas(430, 560), x = c.getContext("2d");
    x.drawImage(l, 76, 40, 306, 372, 38, 65, 354, 430);
    x.fillStyle = "rgb(60 40 100 / .28)"; x.fillRect(38, 487, 354, 8);
    return c;
  }

  /** 不玩了：几张大图从显存里放掉 */
  free() { this.scene.traverse(o => { const u = o.material?.uniforms; for (const k of ["tBase", "tLamp", "tMap"]) u?.[k]?.value?.dispose?.(); o.geometry?.dispose(); o.material?.dispose(); }); }

  // ---- 进来以后
  /** 上次走到哪一步了，摆成那个样子 */
  settle() {
    const { on, got } = this.g;
    this.film.visible = !got.film; this.prints[6].visible = !!on.pinned; this.dots[6].visible = true;
    this.half.visible = !got.half; this.glass.visible = !on.bound;
    this.spool.visible = !got.thread;
    if (on.bound) this.chain = [0, 1, 2, 3, 4, 5, 6].map(AT);
    if (on.film) this.want.y = 1;
    if (on.film && on.print) { this.focus = SHARP; this.want.y = 0; }
    this.tvs.forEach((m, i) => { const im = this.g.feeds?.[i]; if (im && !m.done) { m.done = true; m.c.getContext("2d").drawImage(im, 0, 0, 330, 220); m.material.uniforms.tMap.value.needsUpdate = true; } });
    this.lay();
  }

  targets() {
    const { on, got, close } = this.g, busy = !!on.caught && !on.free;
    const wall = close === "wall" ? this.prints.filter(m => m.visible).map(m => ["pin", m]) : [];
    return [
      ["film", !got.film && this.film], ["knob", close === "enl" && this.knob], ["button", close === "enl" && this.button], ["enl", this.machine, close === "enl"], ["enl", this.easel],
      ["pbox", this.pbox], ...this.trays.map((m, i) => ["tray" + i, m]), ["poster", this.poster], ["jars", this.jars], ...this.tvs.map(m => ["tv", m]),
      ...wall, ["empty", close === "wall" && !on.pinned && this.empty], ["tip", this.note], ["spool", !got.thread && this.spool], ["case", this.case], ["board", this.board],
      ["quiz", busy && this.lock], ["doll", !on.caught && this.poke], ["exit", this.door],
    ];
  }
  view(what, tall) {
    const [ex, ey] = den.easel;
    const jar = this.jar >= 0 ? den.jars[this.jar][2] : null;
    return {
      poster: [V3(...den.poster), .62, .36], enl: [V3(tall ? ex - .01 : ex, 1.215, .30), tall ? .60 : .62, .66], trays: [V3(-.235, .965, .36), tall ? .95 : 1.20, .42],
      jars: jar === null ? [V3(-1.14, 1.300, 1.40), 1.96, .42] : [V3(-1.14, 1.290, jar), tall ? .46 : .52, .30],
      wall: [V3(1.29, 1.375, 1.40), tall ? 1.18 : 1.40, 1.30], quiz: [this.lock.position, tall ? .37 : .40, .32],
    }[what];
  }
  same(close) { return { poster: ["poster"], enl: ["enl", "knob", "button"], trays: ["tray", "poster"], jars: ["jars"], wall: ["pin", "empty", "spool", "tip", "case", "board"], quiz: ["quiz"] }[close]; }

  // ---- 点
  tap(k, hit) {
    const { g } = this, { on, got, sound, close } = g, n = +hit.name.match(/\d$/)?.[0];
    if (k === "film") { g.take("film", this.film.position); this.film.visible = false; return; }
    if (k === "pbox") { this.sheetOut(); return; }
    if (k === "knob") { this.twist((hit.uv?.x ?? .5) > .5 ? 1 : -1); return; }
    if (k === "button") { sound.snap(); if (on.film) this.want.y = this.want.y ? 0 : 1; return; }
    if (k === "enl") { if (close !== "enl") g.lean("enl"); return; }
    if (k === "tray") { if (close !== "trays") g.lean("trays"); else sound.slosh(); return; }
    if (k === "poster") { if (close !== k) g.lean(k); return; }
    if (k === "jars") { // 先看一整排，再点哪个就凑近哪个；竖着的屏幕放不下一排，直接凑近
      const i = den.jars.reduce((b, q, j) => (Math.abs(q[2] - hit.point.z) < Math.abs(den.jars[b][2] - hit.point.z) ? j : b), 0);
      this.jar = innerWidth < innerHeight || close === "jars" && this.jar !== i ? i : -1; g.lean("jars"); return;
    }
    if (k === "tv") { sound.tick(); return; }
    if (k === "spool") { g.take("thread", this.spool.position); this.spool.visible = false; if (close !== "wall") g.lean("wall"); return; }
    if (k === "pin") { this.leaf(hit.obj.n); return; }
    if (k === "tip") { g.unfold(`<article class="memo"><img src="${this.big.tip ??= this.memo(LINES.string, 2).toDataURL()}" alt=""></article>`); return; }
    if (k === "case") { if (on.bound && !got.half) { this.found(); return; } if (close !== "wall") g.lean("wall"); else sound.rattle(); return; }
    if (k === "board" || k === "empty") { if (close !== "wall") g.lean("wall"); else if (k === "board") this.peek(hit.point); return; }
    if (k === "quiz") { if (close !== "quiz") g.lean("quiz"); else this.key(this.keyAt(hit.uv)); return; }
    if (k === "doll") { sound.creak(); g.stare(2.6); return; }                             // 戳它：凳子吱呀一声，它盯着你
    if (k === "exit") { if (on.caught && !on.free) { if (close !== "quiz") g.lean("quiz"); return; } g.leaveRoom(); }
  }
  /** 拿着东西去点。用上了返回 true */
  use(item, k, hit) {
    const { g } = this, { on } = g, n = +hit?.name.match(/\d$/)?.[0];
    if (k === "tip") { this.tap(k, hit); return true; }                                               // 手里拿着什么都能看纸条
    if (item === "film" && k === "enl") { g.drop("film"); g.pass("film"); g.sound.snap(); this.want.y = 1; if (g.close !== "enl") g.lean("enl"); return true; }
    if (item === "paper" && k === "enl") { if (on.film) this.expose(); else g.refuse(); return true; }
    if (item === "paper" && k === "tray") { this.dip(n); return true; }
    if (item === "print" && ["empty", "board", "pin", "case"].includes(k)) { this.stick(); return true; }
    if (item === "thread" && ["pin", "empty", "board", "case", "spool"].includes(k)) { if (g.close !== "wall") g.lean("wall"); else if (k === "pin") this.link(AT(hit.obj.n)); return true; }
    return false;
  }
  zoom(n) { return this.big[n] ??= this.face(n, 1.7).toDataURL("image/jpeg", .9); }
  /** 圈上的照片点开看大的，再点一下就按圈翻到下一张，好挨个比 */
  leaf(n) {
    const { g } = this, ring = [0, 1, 2, 3, 4, 5, 6].map(p => this.prints.find(m => AT(m.n) === p)).filter(m => m.visible), html = m => `<article class="snap"><img src="${this.zoom(m.n)}" alt=""><footer>${ring.map(q => `<i${q === m ? ' class="on"' : ""}></i>`).join("")}</footer></article>`;
    let i = ring.findIndex(m => m.n === n);
    g.unfold(html(ring[i]), () => { i = (i + 1) % ring.length; g.paper.innerHTML = html(ring[i]); g.sound.page(); });
  }
  /** 墙上别的照片：点到哪一张，就看哪一张 */
  peek(p) {
    const w = den.wall, i = w ? w.reduce((b, q, i) => { const d = Math.hypot(q[0] - p.z, q[1] - p.y); return d < b[1] ? [i, d] : b; }, [-1, .085])[0] : -1;
    if (i < 0) { this.g.sound.pad(); return; }
    const k = w[i][2];
    this.g.sound.click();
    this.g.unfold(`<article class="snap old"><img src="/blackout/snap/${String(k).padStart(2, "0")}.webp" alt=""><p>${LINES.caps[k]}</p></article>`);
  }

  // ---- 冲照片
  /** 从盒子里抽一张相纸。开着手电，抽出来就废了 */
  sheetOut() {
    const { g } = this;
    if (g.bag.includes("paper")) { g.sound.thud(); return; }
    if (g.on.print) { g.sound.rustle(); return; }
    g.got.paper = false;
    this.sheet = { lit: false, sharp: false, step: 0, at: g.t };
    g.take("paper", V3(...den.paper));
  }
  /** 相纸见了光：在格子里一下子全黑，写明白是怎么废的，过一会儿才扔掉 */
  spoil() {
    const { g } = this;
    this.sheet = null; this.fogged = false;
    g.hold(null);
    g.bar.querySelector('[data-k="paper"]')?.classList.add("burnt"); g.sound.sweep(900, 200, .5, .10, .8);
    g.caption("相纸见了光，废了");
    g.later(1900, () => g.drop("paper"));
  }
  twist(d) { const f = clamp(this.focus + d, 0, 9); this.g.sound.tick(); if (f !== this.focus) this.focus = f; }
  async expose() {
    const { g } = this, s = this.sheet;
    if (!s || s.lit) { g.refuse(); return; }
    g.busy = true;
    if (g.close !== "enl") { g.lean("enl"); await rest(520); }
    this.want.y = 0; this.lamps.value.y = 0; g.sound.snap();
    this.blank.visible = true; g.hold(null);
    await rest(520);
    if (g.gone) return;
    this.want.y = 1; g.sound.beep(660, .05); g.sound.sweep(300, 420, 1.3, .05, 2);
    await rest(1450);
    if (g.gone) return;
    this.want.y = 0; g.sound.snap();
    s.lit = true; s.sharp = this.focus === SHARP;
    await rest(420);
    this.blank.visible = false;
    g.bar.querySelector('[data-k="paper"]')?.classList.add("lit");
    g.busy = false;
  }
  /** 泡进第 i 个盘子 */
  async dip(i) {
    const { g } = this, s = this.sheet, k = BATH[i];
    if (!s) { g.refuse(); return; }
    g.busy = true;
    g.hold(null);
    g.sound.slosh();
    if (k === 2 && s.lit && s.step === 2) this.sheet = null;     // 定住了，再也不怕光
    const good = k === s.step, src = this.zoom(6), state = !s.lit ? "white" : good ? ["emerge", "keep", "done"][k] : "ruin", soft = s.sharp ? "" : " soft";
    g.unfold(`<article class="bath ${state}${soft}" data-from="${s.step}"><div class="sheet"><img src="${src}" alt=""></div></article>`);
    if (state === "emerge") { g.sound.drone?.(4.6); await rest(4700); }
    else await rest(state === "ruin" ? 1700 : 1500);
    if (g.gone) return;
    g.busy = false;
    if (state === "ruin" || state === "white") { this.sheet = null; g.fold(); g.drop("paper"); return; }
    s.step++;
    if (s.step < 3) { if (k) g.fold(); return; }
    // 彩色的停在盘子里慢慢看，点一下才收起来。糊的那张留着没用
    if (s.sharp) { g.on.print = true; this.want.y = 0; g.save(); }
    g.after = () => { g.drop("paper"); if (s.sharp) { g.take("print", V3(...den.trays[i])); g.sound.chime(.8); } };
    if (!g.paper.classList.contains("on")) g.folded();          // 手机的返回键早就把它收起来了
  }
  stick() {
    const { g } = this;
    g.drop("print"); g.pass("pinned");
    this.prints[6].visible = true;
    g.sound.rap(); g.sound.snap();
    if (g.close !== "wall") g.lean("wall");
  }

  // ---- 红线
  /** 绕过第 p 根钉子；点最后那根是退一步 */
  link(p) {
    const { g } = this, { chain } = this;
    if (g.on.bound || this.snapping) return;
    if (chain.at(-1) === p) { if (chain.length > 1) { chain.pop(); g.sound.tick(); this.lay(); } return; }
    if (chain.includes(p)) { g.sound.thud(); return; }
    chain.push(p); g.sound.pluck(chain.length); this.lay();
    if (chain.length < 7) return;
    if (!g.on.pinned || chain.some((q, n) => q !== AT(n))) { // 先后不对：绷不紧，滑下来
      this.snapping = true;
      g.later(620, () => { g.sound.sweep(1200, 240, .4, .10, 1.2); this.chain = [0]; this.snapping = false; this.lay(); });
      return;
    }
    g.busy = true;
    g.later(420, () => { this.closed = true; this.lay(); this.tight = 1; g.sound.chime(.75); });
    g.later(1500, () => { g.sound.snap(); g.sound.creak(); g.drop("thread"); g.pass("bound"); this.swing = 1; });
    g.later(2300, () => { g.busy = false; });
  }
  /** 把线摆到钉子之间 */
  lay() {
    const pts = this.chain.map(p => this.prints.find(m => AT(m.n) === p).pin);
    if (this.closed || this.g.on.bound) pts.push(pts[0]);
    this.yarn.forEach((m, i) => { const a = pts[i], b = pts[i + 1]; m.visible = !!(a && b); if (m.visible) this.span(m, a, b); });
    this.tail = pts.length;
  }
  span(m, a, b) { const d = b.clone().sub(a), L = d.length(); m.position.copy(a).addScaledVector(d, .5); m.position.x -= .012; m.rotation.set(0, -Math.PI / 2, 0); m.rotateZ(Math.atan2(d.y, d.z)); m.scale.set(L, 1, 1); m.updateMatrixWorld(); }

  // ---- 她来了
  async found() {
    const { g } = this;
    g.busy = true;
    this.half.visible = false;
    g.take("half", this.half.position);
    await rest(1100);
    if (g.gone) return;
    g.away();
    g.lamp = 0; g.fill(); g.black = true;                     // 全灭了，手电也打不亮
    this.want.set(0, 0, 0); g.sound.sweep(1400, 60, 1.1, .22, .7, "lowpass"); g.sound.snap();
    await rest(700);
    if (g.gone) return;
    g.face(this.perch);                                     // 全黑，凳子那边还有两只眼睛亮着
    await rest(1700);
    if (g.gone || !await g.show("yanden")) { g.black = false; g.busy = false; return; }
    g.stage.neko.k = 0; this.rise = { t: 0 };               // 眼睛慢慢升高，一直升到她的高度
    g.sound.creak();
    if (innerWidth > innerHeight) g.stage.look.face(Math.PI, -.04);      // 竖着的屏幕窄，两头放不下，镜头跟着那双眼睛走，见 tell()
    while (this.rise.t < RISE + .5) { await rest(30); if (g.gone) return; }      // 等它真的走完：画面卡的时候，它走得比钟慢
    this.rise = null; this.stood = true; g.stage.neko.k = 1;
    await rest(300);
    g.black = false; g.lamp = 1; g.fill(); g.sound.snap(); g.short = .12;
    await rest(700);
    await g.speak(LINES.caught);
    if (g.gone) return;
    g.pass("caught");
    await g.blink("yanside");
    g.busy = false;
    g.lean("quiz");
  }
  /** 门锁在问话 */
  keyAt(uv) { if (!uv) return null; const x = uv.x * 1020, y = (1 - uv.y) * 780, i = Math.floor((x - 30) / 107), j = Math.floor((y - 392) / 122); return y < 392 || i < 0 || i > 8 || j < 0 || j > 2 ? null : "ABCDEFGHIJKLMNOPQRSTUVWXYZ删"[j * 9 + i] ?? null; }
  key(k) {
    const { g } = this;
    if (!k || this.right || g.on.free) return;
    g.sound.beep(k === "删" ? 520 : 660 + k.charCodeAt(0) * 3, .04);
    this.put(k);
  }
  put(k) {
    const { g } = this;
    if (this.judging) { this.early.push(k); return; }
    this.word = k === "删" ? this.word.slice(0, -1) : this.word + k;
    this.paintLock();
    if (this.word.length < NAME.length) return;
    this.judging = true;
    g.later(420, () => {
      this.judging = false;
      if (this.word === NAME) { g.sound.chime(1); this.right = true; this.paintLock(); g.busy = true; g.later(700, () => this.freed()); return; }
      this.word = ""; this.bad = performance.now() + 600; this.paintLock(); g.sound.buzz(); this.lamps.value.x = 0; g.short = .3;
      g.voice(LINES.no[Math.min(2, this.miss++)]);
      g.later(620, () => this.paintLock());
      for (const q of this.early.splice(0)) this.put(q);
    });
  }
  async freed() {
    const { g } = this;
    g.away();
    await rest(300);
    await g.meet();
    await g.speak(LINES.yes);
    if (g.gone) return;
    g.pass("free");
    await g.blink(null);
    this.want.set(1, 0, .55); g.sound.snap(); g.sound.creak();
    g.busy = false;
  }
  paintLock() {
    const { c, tex } = this.quiz, x = c.getContext("2d"), hot = this.hover, pink = this.right ? "#ff9fd0" : "#ff4a6a";
    x.fillStyle = performance.now() < this.bad ? "#5c0412" : "#16040c"; x.fillRect(0, 0, 1020, 780);
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = pink; x.font = `76px ${FONT}`; x.fillText(LINES.ask, 510, 96);
    for (let i = 0; i < 6; i++) { const X = 150 + i * 122; x.fillStyle = "#33101e"; x.beginPath(); x.roundRect(X, 184, 108, 140, 14); x.fill(); if (this.word[i]) { x.fillStyle = this.right ? "#ffd3ea" : "#ffe4ea"; x.font = `104px ${FONT}`; x.fillText(this.word[i], X + 54, 259); } else { x.fillStyle = pink; x.fillRect(X + 28, 300, 52, 6); } }
    [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ删"].forEach((k, n) => { const X = 30 + n % 9 * 107 + 4, Y = 392 + Math.floor(n / 9) * 122 + 4; x.fillStyle = hot === k ? "#8a1c3c" : "#43101f"; x.beginPath(); x.roundRect(X, Y, 99, 112, 12); x.fill(); x.fillStyle = "#ffd9e2"; x.font = `${k === "删" ? 46 : 64}px ${FONT}`; x.fillText(k, X + 49, Y + 60); });
    tex.needsUpdate = true;
  }
  aimed(hit) { if (this.g.close !== "quiz") return; const k = hit?.name === "quiz" ? this.keyAt(hit.uv) : null; if (k !== this.hover) { this.hover = k; this.paintLock(); } }

  // ---- 每一帧
  tell(t, dt) {
    const { g } = this, { on } = g, k = this.lamps.value, u = this.beam.material.uniforms;
    for (const a of ["x", "y", "z"]) k[a] += (this.want[a] * (a === "x" ? .97 + .03 * Math.sin(t * 31) * Math.sin(t * 7.3) : 1) - k[a]) * (1 - Math.exp(-dt * (a === "y" ? 26 : 7)));
    this.beam.visible = k.y > .01;
    u.uBlur.value = lerp(u.uBlur.value, .35 + Math.abs(this.focus - SHARP) * .92, 1 - Math.exp(-dt * 10));
    this.hand.rotation.z = lerp(this.hand.rotation.z, -(this.focus - 4.5) * .46, 1 - Math.exp(-dt * 14));
    this.lock.visible = !!on.caught; this.lock.material.uniforms.uOn.value = lerp(this.lock.material.uniforms.uOn.value, on.caught ? 1 : 0, 1 - Math.exp(-dt * 5));
    if (on.caught && !on.free) g.glow(this.lock.position.clone().add(V3(0, 0, -.12)), 14, [.34, .02, .08]);
    if (g.shining && this.sheet && g.bag.includes("paper") && !this.fogged && g.t > this.sheet.at + 1.1) { this.fogged = true; this.spoil(); }        // 相纸只认红灯。刚拿的等它落进格子再说
    this.tight = Math.max(0, (this.tight ?? 0) - dt * .5);
    this.yarn.forEach(m => { m.material.uniforms.uHot.value = this.tight * .8; });
    if (this.swing) { this.swing = Math.max(0, this.swing - dt * 1.4); this.glass.position.y = den.case[1] - (1 - this.swing) ** 2 * .5; if (!this.swing) this.glass.visible = false; }
    // 手里拿着线：线头跟着鼠标走
    const free = this.yarn[7], on1 = g.held === "thread" && g.close === "wall" && !on.bound && !this.snapping && this.chain.length < 7;
    free.visible = on1;
    if (on1) {
      const d = g.toward(g.x, g.y), q = EYE.clone().addScaledVector(d, (1.274 - EYE.x) / Math.max(.2, d.x)), a = this.prints.find(m => AT(m.n) === this.chain.at(-1)).pin;
      this.loose.lerp(q, 1 - Math.exp(-dt * 16));
      this.span(free, a, this.loose);
    }
    // 凳子上那只：眼睛一直亮着，盯着人的时候更亮。她站起来以后，凳子就空了
    const sits = !on.caught && !this.rise && !this.stood;
    this.sit.visible = sits; this.stool.visible = !sits;
    if (this.rise) {
      this.rise.t += dt; g.stage.neko.k = 0;
      if (innerWidth < innerHeight) g.face(this.peers[0].position.clone().lerp(this.peers[1].position, .5));
    }
    this.peers.forEach((m, i) => {
      m.visible = sits || !!this.rise;
      if (!m.visible) return;
      if (this.rise) { const q = Math.min(1, this.rise.t / RISE), e = q * q * q * (q * (q * 6 - 15) + 10); m.position.copy(g.stage.neko.spotAt(...EYES[i], .03)).sub(this.homes[i]).multiplyScalar(e).add(this.homes[i]); } else m.position.copy(this.homes[i]);
      m.lookAt(EYE);
      m.material.uniforms.uOn.value = g.black ? .9 : lerp(.34, 1, this.g.tone);
    });
    g.tone += ((g.staring ? 1 : 0) - g.tone) * (1 - Math.exp(-dt * 8));
    // 八音盒，隔一阵响几个音
    if (g.t > (this.tune ??= g.t + 5) && !g.black) { this.tune = g.t + 9 + Math.random() * 6; const S = [659.3, 784, 880, 1046.5, 987.8, 784, 659.3, 587.3], a = Math.floor(Math.random() * 3); S.slice(a, a + 5).forEach((f, i) => g.sound.music(f / 2, i * .42)); }
  }
}

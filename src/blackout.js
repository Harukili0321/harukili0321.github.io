// 停电：连着按五下门锁，它当成有人在撬门，封锁、断电。这里是谜题，从上到下就是玩的顺序；黑屋子本身（手电、小灯、物品栏）在 blackout-base.js
// 手电的用处一层层加：照亮 → 关掉才看得见的夜光 → 一亮一灭地说话 → 装上水晶星星变成紫外线 → 最后把电池还回去
import * as THREE from "three";
import room from "./room.json";
import spots from "./spots.json";
import * as Art from "./blackout-art.js";
import { Dark, EYE, prepare, rest, V3 } from "./blackout-base.js";
import { CODE, Desk } from "./blackout-pc.js";
import { Panel } from "./gadgets.js";
import { ADD, canvas, FONT, LIT, MIX, texOf, world } from "./gl.js";
import { tokyo } from "./tokyo.js";

export { prepare };

const { boxes } = spots, { clamp, lerp, smoothstep } = THREE.MathUtils, RED = "#ff2438", MINT = "#6ef0c0";
const FLOOR = 21, BITS = [16, 8, 4, 2, 1];
const NEUTRAL = ["torch", "letter", "note"];       // 拿着这些去点别的，和空着手一样
const SMALL = ["torch", "box", "letter", "key4gift", "fish", "note", "clip"];   // 小东西，差一点也算点中
const DEAD = ["moon", "nook", "aircon", "speaker", "tablet", "clock", "switch", "loop", "sign", "hexes", "lamp", "holo", "exit", "neon", "guide", "headphones", "umbrella", "stand", "doormat", "bin"]; // 没电就没反应的，和会改门锁、改天气的
const UPS = { m: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -1.2958, .1925, 3.31, 1], w: .396, h: .112 };   // 机柜最底下那台备用电源的面板
const LED = { m: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, .71, 1.144, 3.9590, 1], w: .062, h: .013 };     // 门锁底下那条灯
const PORT = V3(-1.3080, .7920, 3.2035), DOOR = V3(1.176, 1.088, 4.0), LOCK = V3(.71, 1.25, 3.95), STAR = V3(...boxes.star);
const PUT = { torch: V3(-.36, .752, 4.34), box: V3(.318, 1.418, 4.86), clip: V3(-.985, 1.385, 5.01), hung: V3(-.985, 1.318, 5.0), letter: V3(1.10, .012, 3.925), note: V3(.088, .7580, .428), gift: V3(1.424, .752, 1.706), fish: V3(1.47, .665, 1.725), eye: V3(-1.302, 1.247, 1.062) };
const TRAIL = [[-.66, 3.37], [-.34, 3.31], [-.17, 3.28], [.22, 3.22], [.60, 3.03], [.90, 2.73], [1.02, 2.52], [1.13, 2.16], [1.22, 1.87]];
const FORK = [[-.50, 3.50], [-.36, 3.55], [.02, 3.64], [.17, 3.66], [.52, 3.72]];                             // 岔出去的一串，走到门锁底下，爬上墙
const SPINES = ["一千零一夜", "1973年的弹子球", "一九八四", "2001：太空漫游"];   // 这四本的书脊涂了夜光漆
const STOPS = { stuck: [-.52, 2.36], stuck1: [.62, 3.10], stuck2: [-.20, 3.02], stuck3: [1.06, 2.40], bed: [-.80, 3.14], behind: [.62, 3.10] };   // 机器人会停在哪儿。卡住的地方有几处，就近
const STROKES = { white: ["bc", "deg", "bc"], violet: ["adg", "", ""], glow: ["", "af", "fg"] };               // 门上的三层字
const BEAT = 1.5;                                  // 门锁读光，一拍几秒

/** 立在屋里的一张小图，一直正对着镜头。uSelf 自己发多少光，uShine 两只眼睛的反光 */
const CARD = /* glsl */ `
uniform sampler2D tMap; uniform float uSelf, uShine;
void main() {
  vec4 t = texture(tMap, vec2(vUv.x, 1. - vUv.y));
  vec3 a = toLinear(t.rgb / max(t.a, .004)), c = dimmed(a, vec3(uRoom)) * .5 * (1. - uCut) + blackout(a * .82, vW, 0.) + a * uSelf;
  vec2 p = vUv - vec2(.3108, .4076), q = vUv - vec2(.5777, .3745);
  c += vec3(.40, 1., .66) * (exp(-dot(p, p) * 1900.) + exp(-dot(q, q) * 1900.)) * uShine;
  o = vec4(c * t.a, t.a);
}`;
/** 画亮 k 倍：同一张再叠一层（苹果的浏览器不认画布的 filter） */
const brighter = (x, k, ...a) => { x.drawImage(...a); x.globalCompositeOperation = "lighter"; x.globalAlpha = k - 1; x.drawImage(...a); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; };
/** 一个会亮的小点 */
const spot = (size, color, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), world("uniform vec3 uCol; uniform float uOn; void main() { float d = length(vUv - .5) * 2.; o = vec4(uCol * (exp(-d * d * 46.) * 7. + exp(-d * 5.) * .5 * smoothstep(1., .4, d)) * uOn, 0.); }", { uCol: { value: V3(...color) }, uOn: { value: 1 } }, { ...ADD, depthTest: false })); m.position.copy(p); m.lookAt(EYE); m.renderOrder = 9; return m; };

export class Blackout extends Dark {
  // ---- 屋里多出来的东西
  build({ cards }) {
    const { stage, lampU, on } = this, { shared } = stage, g = this.group, ink = (...a) => { const m = Art.ink(...a); g.add(m); return m; };
    const card = (tex, size) => new THREE.Mesh(new THREE.PlaneGeometry(size, size), world(LIT + CARD, { ...shared, tMap: { value: tex }, uSelf: { value: 0 }, uShine: { value: 0 } }, { ...MIX }));
    const stand = (k, size, p) => { const m = card(cards[k], size); m.position.copy(p); m.material.depthTest = false; m.renderOrder = 6; m.lookAt(EYE); g.add(m); return m; };
    const box = (w, h, d) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
    const spec = (mesh, m) => { new THREE.Matrix4().fromArray(m).decompose(mesh.position, mesh.quaternion, mesh.scale); return mesh; };
    const now = tokyo();
    this.clock ??= `${now.hour}:${now.minute}`;    // 几点停的电。门锁后来会问
    this.hour = +this.clock.slice(0, 2) || 24;
    this.shotBefore = this.evidence();

    // 一、床头的灯串、手电
    this.torch = stand("torch", .17, PUT.torch);
    this.box = ink("white", lampU, this.caseFace(), .098, PUT.box, EYE.clone().sub(PUT.box), { depth: false });
    this.boxLed = spot(.10, [.10, 1, .42], PUT.box.clone().add(V3(.016, -.010, -.02)));
    this.clip = ink("white", lampU, Art.clip(), .046, PUT.clip, V3(0, 0, -1));
    this.hung = new THREE.Mesh(new THREE.PlaneGeometry(.105, .119), world(LIT + "uniform sampler2D tMap; void main() { vec3 a = toLinear(texture(tMap, vUv).rgb); o = vec4(blackout(a, vW, 0.) + dimmed(a, vec3(uRoom)) * .5 * (1. - uCut), 1.); }", { ...shared, tMap: { value: null } }));
    this.hung.position.copy(PUT.hung); this.hung.lookAt(PUT.hung.clone().add(V3(0, 0, -1))); this.hung.rotateZ(.06);
    this.hung.visible = false;

    // 二、门缝下的通知、机柜上的条子、备用电源
    this.letter = ink("chalk", lampU, this.sheet(), .20, PUT.letter, V3(0, 1, 0), { turn: .34 });
    ink("white", lampU, Art.sticker(), .190, V3(-1.2915, .334, 3.386), V3(1, 0, 0), { turn: .03 });
    this.ups = new Panel(UPS, 1188, 336, .9);
    this.ups.mesh.add(this.pad = new THREE.Mesh(new THREE.PlaneGeometry(UPS.w * 1.04, UPS.h * 1.8), new THREE.MeshBasicMaterial({ visible: false }))); // 凑近以后上下多一截也算点中，手指好按
    this.led = spec(new THREE.Mesh(new THREE.PlaneGeometry(LED.w, LED.h), world("uniform vec3 uCol; uniform float uOn; void main() { vec2 p = (vUv - .5) * 2.; o = vec4(uCol * (smoothstep(.34, .20, abs(p.y)) * smoothstep(.86, .80, abs(p.x)) * 2.6 + exp(-abs(p.y) * 3.) * .4) * uOn, .6); }", { uOn: { value: 1 }, uCol: { value: V3(1, .015, .03) } })), LED.m);
    this.led.translateZ(.0016);
    this.gauge = { c: canvas(512, 512) };
    this.gauge.tex = texOf(this.gauge.c, true); this.gauge.tex.flipY = false;
    stage.props.pump.material.uniforms.tMap.value = this.gauge.tex;
    this.bits = on.ups ? [1, 0, 1, 0, 1] : [0, 0, 0, 0, 0];

    // 三、骑着扫地机器人的那位，和它走过的夜光脚印
    this.rider = new THREE.Group();
    this.cat = card(cards["plush-open"], .46);
    this.faces = [cards["plush-open"], cards["plush-happy"]];
    this.loot = card(cards.ram, .15);
    this.hit = box(.60, .60, .60); this.hit.position.y = .28;
    this.rider.add(this.cat, this.loot, this.hit);
    this.rider.visible = false;
    [this.cat, this.loot].forEach((m, i) => { m.renderOrder = 7 + i; });
    const foot = Art.print(), glow = (c, w, p, face, more, always) => { const mesh = ink("glow", lampU, c, w, p, face, more), it = { mesh, p: p.clone(), charge: 0, always }; this.glowing.push(it); return it; };
    this.trail = TRAIL.map(([x, z], i) => { const [a, b] = TRAIL[i + 1] ?? [1.36, 1.76], [c, d] = TRAIL[i - 1] ?? [-.8, 3.5], q = Math.atan2(c - a, d - b), s = i % 2 ? .035 : -.035; return glow(foot, .135, V3(x + Math.cos(q) * s, .019, z - Math.sin(q) * s), V3(0, 1, 0), { turn: q }); });
    [[.16, 1.80, .10], [.34, 1.775, -.10], [.51, 1.745, .06]].forEach(([y, z, turn]) => this.trail.push(glow(foot, .125, V3(1.3625, y, z), V3(-1, 0, 0), { turn })));
    FORK.forEach(([x, z], i) => { const [a, b] = FORK[i + 1] ?? [.70, 3.95], q = Math.atan2(x - a, z - b); this.trail.push(glow(foot, .135, V3(x, .019, z), V3(0, 1, 0), { turn: q })); });
    [[.57, .65, .10], [.77, .73, -.10], [.97, .67, .06]].forEach(([y, x, turn]) => this.trail.push(glow(foot, .115, V3(x, y, 3.9802), V3(0, 0, -1), { turn })));
    this.trail.push(this.key4gift = glow(foot, .105, PUT.gift, EYE.clone().sub(PUT.gift), { depth: false }));
    this.fish = stand("fish", .15, PUT.fish);
    this.stops = Object.fromEntries(Object.entries(STOPS).map(([k, [x, z]]) => { const c = stage.toys.robot.curve, n = 500; let best = 0, far = 9; for (let i = 0; i < n; i++) { const p = c.getPointAt(i / n), d = Math.hypot(p.x - x, p.z - z); if (d < far) { far = d; best = i / n; } } return [k, best * stage.toys.robot.length]; }));

    // 四、机箱里的四根内存：三根暗着，空的那格闪红光；键盘底下的便签；四本书脊上的爪印
    this.slot = new THREE.Mesh(new THREE.PlaneGeometry(.047, .131), world("uniform float uOn, uLit; void main() { float x = (vUv.x - .5) * 4.7 + 1.65, i = floor(x), e = abs(fract(x) - .5); o = vec4((i == 1. ? vec3(1., .008, .02) * smoothstep(.48, .36, e) * uOn : vec3(.030, .020, .062) * smoothstep(.34, .28, e) * step(0., i)) * uLit, 1.); }", { uOn: { value: 0 }, uLit: { value: 0 } }, { side: THREE.DoubleSide, depthTest: false }));  // 镜头不挪位置，前面没有东西会挡它
    this.slot.renderOrder = 3;
    const pc = spec(new THREE.Group(), room.pc.m);
    this.slot.position.set(.0115, .079, -.0868);
    pc.add(this.slot);
    this.sticky = new THREE.Mesh(new THREE.PlaneGeometry(.052, .052).rotateX(-Math.PI / 2), world(LIT + "void main() { vec3 a = vec3(.95, .60, .10) * (.85 + .15 * vUv.y); o = vec4(blackout(a, vW, 0.) + dimmed(a, vec3(uRoom)) * .3 * (1. - uCut), 1.); }", { ...shared }));
    this.sticky.position.copy(PUT.note); this.sticky.rotation.y = .42;
    for (const title of SPINES) {
      const i = stage.shelf.find(title), b = stage.shelf.book(i);
      if (!b) continue;
      const g = glow(Art.spineGlow(b.t / 1000, b.h / 1000), b.t / 1000 + Art.HALO * 2, b.p.clone().addScaledVector(b.up, b.h / 2000).addScaledVector(b.out, .004), b.out);
      g.mesh.quaternion.copy(b.q); g.book = i;
    }

    // 五、卷进机器人的网线，和插进机柜以后的样子
    const skin = (r, g, b, more) => world(LIT + `void main() { vec3 n = normalize(vN), a = vec3(${r}, ${g}, ${b}) * (.45 + .55 * max(n.y * .6 + n.x * .6, 0.)); o = vec4(blackout(a, vW, 0.) + a * .10, 1.); }`, { ...shared }, more);
    const wire = (pts, r = .0032, more) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 8), skin(".03", ".42", ".55", more));
    this.tail = wire([V3(.150, .022, .02), V3(.215, .016, .085), V3(.300, .016, .020), V3(.375, .016, .100), V3(.440, .016, .085)], .0055, { depthTest: false });   // 拖在地毯上，前面没有东西挡它
    const head = new THREE.Mesh(new THREE.BoxGeometry(.046, .014, .024), skin(".80", ".78", ".90", { depthTest: false }));
    head.position.set(.460, .018, .080); head.rotation.y = .25; this.tail.renderOrder = head.renderOrder = 6; this.tail.add(head);
    this.cord = wire([V3(.004, 0, 0), V3(.026, -.001, 0), V3(.041, .012, .002), V3(.041, .034, -.002), V3(.026, .0485, 0), V3(.004, .0475, 0)].map(p => p.add(PORT)));
    for (const y of [0, .0475]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.018, .0095, .0115), skin(".80", ".78", ".90")); b.position.copy(PORT).add(V3(.009, y, 0)); this.cord.add(b); }
    this.portLed = spot(.060, [1, .03, .04], PORT.clone().add(V3(.006, .015, .005)));
    this.portHit = box(.02, .075, .40); this.portHit.position.set(-1.303, .815, 3.31);

    // 六、水晶星星折出来的彩虹
    this.rainbow = Art.rainbow(lampU);
    this.ray = Art.ray(lampU, STAR.clone().add(V3(.03, 0, -.02)));
    // 七、门上三层字、墙上的蜡笔画
    const back = V3(0, 0, -1), at = z => DOOR.clone().setZ(DOOR.z - z);
    ink("chalk", lampU, Art.strokes(["abcdefg", "abcdefg", "abcdefg"], "rgb(120 112 160 / .20)", { thin: 5 }), .36, at(.0010), back);
    ink("chalk", lampU, Art.strokes(STROKES.white, "rgb(240 236 255 / .92)", { zero: true }), .36, at(.0016), back);
    ink("violet", lampU, Art.strokes(STROKES.violet, "#c79bff"), .36, at(.0022), back);
    glow(Art.strokes(STROKES.glow, "#fff", { dots: true }), .36, at(.0028), back, {}, true);
    this.codeHit = box(.40, .24, .02); this.codeHit.position.copy(DOOR);
    ink("violet", lampU, Art.crayons(), 1.62, V3(1.745, 1.42, 2.14), V3(-1, 0, 0));
    const uv = canvas(128, 128); { const x = uv.getContext("2d"); x.fillStyle = "#b69bff"; Art.paw(x, 64, 70, 24); }
    [[1.02, .90, 2.0], [1.10, 1.16, .2], [1.16, 1.44, -.1], [1.18, 1.72, .1], [.30, 2.05, 1.2], [-.10, 2.12, 1.5], [-.52, 1.92, 1.9], [.66, 1.52, .8]].forEach(([x, z, turn]) => ink("violet", lampU, uv, .13, V3(x, .019, z), V3(0, 1, 0), { turn }));
    [[1.3622, .30, 2.02, .2], [1.3622, .47, 2.10, -.2], [1.7455, .82, 2.18, .1]].forEach(([x, y, z, turn]) => ink("violet", lampU, uv, .12, V3(x, y, z), V3(-1, 0, 0), { turn }));

    // 八、相机的小红灯；最后按在锁孔上的那只爪子
    this.eye = spot(.09, [1, .05, .05], PUT.eye);
    this.hand = stand("paw", .135, LOCK.clone().add(V3(0, -.30, -.02)));
    this.hand.visible = false;

    this.desk = new Desk({ on, before: () => this.shotBefore, now: () => this.shot(this.riding && this.toys.robot.at || V3(-.4, 0, 3.4)), glass: (...a) => this.glass(...a), said: (what, more) => this.said(what, more) });
    this.desk.snow = Art.snows();
    stage.city.pass.u.tScreen.value = this.sign();
    g.add(this.boxLed, this.hung, this.ups.mesh, this.led, this.rider, pc, this.sticky, this.tail, this.cord, this.portLed, this.portHit, this.rainbow, this.ray, this.codeHit, this.eye);
    this.code = "";
    this.paintUps();
    this.paintGauge();
  }

  /** 停电前一刻，对着书架上的钟拍的。电脑里留着 */
  evidence() {
    const { props } = this.stage, mode = props.mode;
    props.mode = 0; props.says = String(this.hour).padStart(2, "0") + this.clock.slice(2); props.still = true; props.tick();
    const c = this.stage.snapshot(-1.943, .085, true), near = canvas(800, 600);
    near.getContext("2d").drawImage(c, 330, 250, 540, 405, 0, 0, 800, 600);
    props.mode = mode; props.says = null; props.still = false; props.tick();
    return near;
  }
  caseFace() { const c = canvas(160, 200), x = c.getContext("2d"); x.strokeStyle = "#5a5078"; x.lineWidth = 5; x.beginPath(); x.moveTo(118, 0); x.quadraticCurveTo(130, 50, 96, 92); x.stroke(); x.fillStyle = "#4a4168"; x.beginPath(); x.roundRect(6, 88, 148, 104, 14); x.fill(); x.fillStyle = "#6b5f96"; x.beginPath(); x.roundRect(14, 96, 132, 88, 10); x.fill(); x.fillStyle = "#d9d0f4"; x.font = `34px ${FONT}`; x.textAlign = "center"; x.fillText("AA×2", 92, 152); x.fillStyle = "#2a2340"; x.beginPath(); x.arc(36, 140, 9, 0, 7); x.fill(); return c; }
  sheet() { const c = canvas(400, 280), x = c.getContext("2d"); x.fillStyle = "#e9e2f2"; x.fillRect(0, 0, 400, 280); x.fillStyle = "#3a2f5c"; x.font = `40px ${Art.PAPER}`; x.fillText("21F 住户：", 34, 66); x.fillStyle = "rgb(58 47 92 / .55)"; for (let i = 0; i < 4; i++) x.fillRect(34, 104 + i * 38, [330, 320, 336, 190][i], 12); return c; }
  /** 对面大楼的广告牌：平时播显示器里的画面，现在是一把红锁；密码对了以后是一只爪子 */
  sign() { const c = canvas(1280, 540), x = c.getContext("2d"), ok = this.on.code; x.fillStyle = ok ? "#1a0412" : "#1c0208"; x.fillRect(0, 0, 1280, 540); if (ok) { x.fillStyle = "#ff8fd0"; Art.paw(x, 640, 316, 118); } else this.desk.padlock(x, 640, 262, 2.7, RED); return texOf(c, true); }

  /** 上次走到一半离开的：把走过的步子直接摆出来 */
  resume() {
    const { on, got, stage, toys } = this, gone = k => toys.bend(k, boxes[k], [() => ({ up: 9 }), Infinity, -1, 0]);
    if (on.torch) this.lamp = 1;
    if (on.ups) { this.want.pc = 1; this.leaving = true; }
    if (on.ram) { stage.monitor.cut = false; this.desk.page = on.login ? "desk" : "login"; }
    if (on.auth) { this.want.net = 1; stage.neonOn = true; stage.props.says = null; stage.props.tick(); }
    if (got.star) gone("star");
    if (got.camera) gone("camera");
    if (on.photo) this.frame();
    if (on.lit) this.later(3600, () => this.finale());
    toys.lock.draw();
    this.fill();
  }

  // ---- 每一帧
  tell(t, dt, d) {
    const { on, got, toys, stage } = this, { city } = stage, beat = on.done ? 0 : .72 + .28 * Math.sin(this.t * 2.6), blink = Math.sin(this.t * 6) > 0 ? 1 : .08;
    // 灯串：有自己的电池，停了电也亮着。电池拿走就灭，还回来又亮
    const warm = !got.cells || on.lit;
    this.warm = (this.warm ?? 1) + ((warm ? 1 : 0) - (this.warm ?? 1)) * (1 - Math.exp(-dt * (warm ? 3 : 9)));
    const flick = .93 + .07 * Math.sin(this.t * 9.7) * Math.sin(this.t * 4.1);
    toys.bulbs.points.visible = this.warm > .02;
    toys.bulbs.u.uOn.value = this.warm; toys.bulbs.u.uMode.value = 0;
    this.glow([-.12, 1.24, 4.62], 6.5, [.92, .53, .22], this.warm * flick);
    this.glow([-.82, 1.18, 4.60], 6.5, [.92, .52, .21], this.warm * flick);
    this.boxLed.material.uniforms.uOn.value = warm ? (Math.sin(this.t * 3.4) > .2 ? 1 : .12) : this.boxed > this.t ? blink : 0;

    // 还亮着的小灯
    this.glow(LOCK.clone().add(V3(0, -.05, -.10)), 5.5, on.code ? [.66, .16, .55] : on.cable ? [.80, .30, .04] : [.80, .012, .03], beat);
    this.led.material.uniforms.uOn.value = beat; this.led.material.uniforms.uCol.value.set(...on.code ? [1, .22, .72] : on.cable && !on.auth ? [1, .38, .03] : [1, .015, .03]);
    this.led.visible = !on.done;
    this.glow([1.25, 2.30, 3.80], 7, [.02, .26, .11]);
    this.glow([boxes.pad[0] + .12, boxes.pad[1], boxes.pad[2]], 34, [.30, .13, .36]);
    if (toys.tablet) this.glow([boxes.tablet[0], boxes.tablet[1], boxes.tablet[2] - .10], 30, [.30, .10, .27]);
    this.glow([-1.20, .19, 3.31], 20, [.05, .10, .36], on.ups ? .6 : .8);
    this.glow([0, 1.5, -.75], 1.6, [.010, .024, .034]);            // 窗外的城市漏进来一点
    const s = stage.shared;
    s.uKeep.value = .85; s.uKeepAt.value.set(...boxes.exit); s.uKeepR.value.set(1 / .178, 1 / .070, 1 / .03);
    city.pass.u.uBoardOn.value = on.auth ? 1 : .55 + .25 * Math.sin(this.t * 2.1);

    const book = this.ask.reading();
    this.boxLed.visible = !book;
    this.torch.visible = !got.torch;
    this.letter.visible = !got.letter;
    this.sticky.visible = !!on.ram && !got.note;
    this.fish.visible = !!this.lifted && !got.fish;
    this.fish.material.uniforms.uSelf.value = this.shining ? 0 : .30;
    this.hung.visible = !!on.hung && !!this.hung.material.uniforms.tMap.value;
    this.slot.visible = !!on.ups && !on.ram;
    this.slot.material.uniforms.uOn.value = blink; this.slot.material.uniforms.uLit.value = this.level.pc;
    if (t > (this.nextGauge ?? 0) && on.ups) { this.nextGauge = t + .25; this.paintGauge(); }
    for (const g of this.glowing) if (g.book >= 0) g.mesh.visible = stage.shelf.outs[g.book] >= 0;    // 书抽走了，漆也跟着走
    for (const g of this.trail) g.mesh.visible = !!on.ups && !got.fish && !(this.lifted && g === this.key4gift);

    // 床上那只：灯灭了才睁眼。电源一通、你没看着的时候，它就不见了
    if (!this.riding && got.cells) toys.awake = 1.5;
    if (this.leaving && !this.inView(boxes.plush, 1.15)) this.depart();
    this.ride(dt, d);

    // 机箱一直在叫：没插内存
    if (on.ups && !on.ram && !this.busy && t > (this.nextBeep ?? 0)) { this.nextBeep = t + 3.4; for (const i of [0, 1, 2]) this.later(i * 330, () => this.sound.on && this.sound.note(880, 0, .20, .045)); }

    // 网口
    this.cord.visible = !!on.cable;
    this.portLed.visible = this.level.pc > .5 && !book;
    this.portLed.material.uniforms.uCol.value.set(...on.cable ? [.06, 1, .42] : [1, .03, .04]);
    this.portLed.material.uniforms.uOn.value = on.cable ? .9 : on.login ? blink : 0;
    if (on.login && !on.cable) this.glow(PORT.clone().add(V3(.10, 0, 0)), 60, [.55, .01, .02], blink);
    if (on.cable && !on.auth) this.listen();

    // 星星把白光拆成彩虹
    const hitStar = on.word && !got.star && this.shining === 1 ? smoothstep(this.shine(STAR), .25, .8) : 0;
    this.spread = (this.spread ?? 0) + (hitStar - (this.spread ?? 0)) * (1 - Math.exp(-dt * 7));
    for (const m of [this.rainbow, this.ray]) m.material.uniforms.uOn.value = this.spread;

    // 相机、旋钮、黑屏里的倒影
    this.eye.visible = !!on.snow && !got.camera && !book;
    this.eye.material.uniforms.uOn.value = blink;
    if (this.eye.visible) this.glow(PUT.eye, 60, [.50, .02, .02], blink);
    if (on.login) {
      const want = on.code && !on.snow && this.desk.channel !== 4 ? (blink === 1 ? 4 : -1) : this.desk.channel;
      if (want !== this.dialed) { this.dialed = want; if (want < 0) { const x = stage.dial.c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, 256, 256); stage.dial.tex.needsUpdate = true; } else stage.dial.draw(want); }
    }
    if (on.snow && this.desk.channel === 4 && !this.busy) {
      const now = `${this.shining > 0}${this.parked}`;
      if (now !== this.mirrored) { this.mirrored = now; this.repane = this.t + .35; }
      if (this.repane && this.t > this.repane) { this.repane = 0; this.pane = this.behind(); }
    }
  }

  /** 骑着机器人的那位：在哪儿停，头上冒什么泡 */
  ride(dt, d) {
    const { on, got, toys } = this, { robot } = toys;
    const where = !this.riding ? null : on.lit ? "bed" : on.snow && !got.photo ? "behind" : on.code ? "bed" : on.login && !got.cable ? "stuck" : null;
    this.parked = null;
    if (this.riding) {
      const L = robot.length, ahead = k => ((this.stops[k] - robot.s) % L + L) % L;
      if (where === "stuck") this.jam ??= Object.keys(STOPS).filter(k => k.startsWith("stuck") && ahead(k) > .35).sort((a, b) => ahead(a) - ahead(b))[0];
      const gap = where ? ahead(where === "stuck" ? this.jam : where) : 9;
      if (where && (gap < .06 || gap > L - .10)) { robot.hold = true; robot.v = 0; this.parked = where; }
      else {
        const home = Math.min(robot.s, L - robot.s) < .10 && robot.s > .05 && !where;       // 每转一圈在停靠点歇一下，好抓
        if (home && !this.paused) { this.paused = this.napping = true; this.later(1500, () => { this.napping = false; }); }
        if (!home) this.paused = false;
        if (where && gap < .5) robot.v = Math.min(robot.v, gap * 1.8 + .10);
        robot.hold = !!this.trading || !!this.napping && !where;
        robot.pace = lerp(robot.pace ?? .3, where ? clamp(gap * 1.4, .18, .95) : this.fleeing > this.t ? .85 : .30, 1 - Math.exp(-dt * 3));
      }
    }
    const at = robot.group.visible ? robot.at : null, jam = this.parked === "stuck";
    if (jam) robot.u.uLed.value = 0;
    this.rider.visible = !!at && !!this.riding;
    this.tail.visible = this.rider.visible && jam;
    if (at) this.glow([at.x, .12, at.z], jam ? 12 : 9, jam ? [.75, .03, .04] : [.20, .08, .44], jam ? (Math.sin(this.t * 6) > 0 ? 1 : .15) : 1);
    if (!this.rider.visible) return;
    this.rider.position.copy(at);
    this.tail.position.set(at.x, 0, at.z); this.tail.rotation.y = .35 - Math.atan2(EYE.z - at.z, EYE.x - at.x);
    const n = EYE.clone().sub(at).setY(0).normalize(), top = .0825, glad = this.glad > this.t;
    this.cat.position.y = top + .112 + (this.calm ? 0 : Math.abs(Math.sin(this.t * (glad ? 9 : 5.2))) * (glad ? .030 : robot.hold ? 0 : .003));
    this.loot.position.set(n.x * .13, top + .035, n.z * .13);
    for (const m of [this.cat, this.loot]) { m.material.depthTest = robot.skin.depthTest; m.lookAt(EYE); }
    this.loot.visible = !got.ram;
    this.cat.material.uniforms.tMap.value = this.faces[+glad];
    this.cat.material.uniforms.uShine.value = glad ? 0 : .30 + 1.5 * this.beam * smoothstep(d.dot(at.clone().setY(.2).sub(EYE).normalize()), .955, .99);
    this.follow(at);

    // 手电接触不良，自己灭了几秒：刚照过的脚印在黑里亮着
    if (!on.taught && !got.fish) {
      const seen = this.trail.filter(g => g.charge > .55 && this.inView(g.p, .95)).length;
      if (!this.shining && on.torch && seen > 1) this.pass("taught");
      else if (this.shining && seen > 2 && !this.busy) { this.pass("taught"); this.knock(); this.later(260, () => { this.sound.tick(); this.short = 4.4; }); }
    }
  }

  // ---- 凑近看哪儿：中心、多宽、多高
  view(what, tall) {
    return { ups: [V3(UPS.m[12], UPS.m[13] + .074, UPS.m[14] + (tall ? .02 : 0)), UPS.w * (tall ? .74 : 1), .29], port: [PORT.clone().add(V3(0, .02, tall ? 0 : .06)), tall ? .16 : .34, .19], lock: [this.toys.lock.mesh.position, .105, .20], pc: [tall ? V3(.890, 1.0, -.16) : V3(.955, .985, -.10), .30, .36], door: [DOOR, .40, .24] }[what];
  }
  left(was) { if (was === "screen") this.desk.laid = 0; if (was === "ups") { this.aim = null; this.paintUps(); } }
  targets() {
    const { on, got } = this;
    return [["ups", this.close === "ups" ? this.pad : this.ups.mesh], ["lock", this.toys.lock.mesh], ["rider", this.rider.visible && this.hit], ["torch", !got.torch && this.torch], ["box", this.box], ["letter", !got.letter && this.letter], ["key4gift", on.ups && !got.fish && this.key4gift.mesh], ["fish", this.fish.visible && this.fish], ["note", this.sticky.visible && this.sticky], ["port", on.ups && this.portHit], ["code", this.codeHit], ["clip", !on.hung && this.clip], ["clip", this.hung.visible && this.hung]];
  }
  get tiny() { return SMALL; }
  /** 底图里原来有、现在拿走了或者跑掉了的 */
  vanished(k) { return k === "plush" && !!this.riding || k === "star" && !!this.got.star || k === "camera" && !!this.got.camera; }
  /** 自己会发光的：黑里也看得见、点得到 */
  shines(h) {
    const { on } = this, k = this.kind(h);
    if (k === "key4gift") return !this.shining && this.key4gift.charge > .12;
    if (k === "port") return !!on.login;
    if (["screen", "dial", "keyboard"].includes(k)) return !!on.ram;
    if (k === "pc") return !!on.ups;
    return ["ups", "lock", "rider", "exit", "pad", "tablet", "window", "fish"].includes(k) || k === "camera" && !!on.snow;
  }
  aimed(hit) {
    if (this.close === "ups") { this.aim = hit?.name === "ups" ? this.upsAt(hit.uv) : null; if (this.aim !== this.wasAim) { this.wasAim = this.aim; this.paintUps(); } }
    if (this.close === "lock") { const o = hit?.name === "lock" ? this.lockAt(hit.uv) : null; if (o !== this.overKey) { this.overKey = o; this.toys.lock.draw(); } }
  }

  // ---- 点
  tap(hit, dropped) {
    if (this.busy) return;
    const { stage, toys, sound, on, held } = this, k = hit && this.kind(hit), hide = n => toys.bend(n, boxes[n], [() => ({ up: 9 }), Infinity, -1, 0]);
    let { close } = this;
    if (close) { // 正凑近看着什么：点它就是操作它，点别处退回来。坐在屏幕前不算凑得很近，点桌上别的东西直接算数
      const same = { ups: ["ups"], port: ["port", "rack"], lock: ["lock"], pc: ["pc"], door: ["code", "door"], screen: ["screen", "dial"] }[close];
      if (!same.includes(k)) { this.away(); if (close !== "screen" || !hit || k === "dark") { if (dropped) this.hold(null); return; } close = null; }
    }
    if (held) {
      if (this.use(held, k, hit)) return;
      if (!NEUTRAL.includes(held) && !(held === "camera" && k === "dial")) {
        if (!hit || ["dark", "floor", "window"].includes(k)) this.hold(null);
        else { this.refuse(); if (dropped) this.later(360, () => this.hold(null)); }
        return;
      }
      if (dropped) { this.hold(null); return; }
    }
    if (!hit || k === "dark" || k === "floor") { if (stage.zoomed && !close) stage.unzoom(); this.hold(null); if (hit) sound.pad(); return; }
    const p = hit.point ?? (boxes[hit.k] ? V3(...boxes[hit.k]) : null);

    if (["torch", "letter", "fish"].includes(k)) { this.take(k, p); if (k === "fish") this.lay(); return; }
    if (k === "box") { this.uncell(); return; }
    if (k === "ups") { if (close === "ups") this.tapUps(this.upsAt(hit.uv)); else this.lean("ups"); return; }
    if (k === "rack" || k === "port") { if (!close) this.lean(on.ups && (k === "port" || on.login) ? "port" : "ups"); return; }
    if (k === "pc") { if (!close) this.lean("pc"); return; }
    if (k === "rider" || k === "vacuum" && this.riding) { this.nuzzle(); return; }
    if (k === "key4gift" || k === "gift") { this.lift(); return; }
    if (k === "note" || k === "keyboard" && this.sticky.visible) { sound.page(); this.take("note", PUT.note); return; }
    if (k === "screen") { this.tapScreen(hit); return; }
    if (k === "dial") { this.turn(); return; }
    if (k === "lock") { if (close === "lock") this.tapLock(this.lockAt(hit.uv)); else this.lean("lock"); return; }
    if (k === "code" && !close) { this.lean("door"); return; }
    if (k === "code" || k === "door") { this.answer(); return; }
    if (k === "book") { if (this.shining) this.ask.read(hit.i); else sound.thud(); return; }
    if (k === "star") { if (on.word) { this.take("star", STAR); hide("star"); sound.chime(1); } else { toys.nudge("star"); sound.tick(); } return; }
    if (k === "camera") { if (on.snow) { this.take("camera", V3(...boxes.camera)); hide("camera"); } else { toys.nudge("camera"); sound.tick(); } return; }
    if (k === "clip" || k === "photo") { if (hit.k) toys.nudge(hit.k); sound.click(); return; }
    if (DEAD.includes(k) || hit.name !== "toy") { if (hit.k) toys.nudge(hit.k); if (k === "bin") sound.rattle(); else sound.thud(); return; }
    if (k === "keyboard" && !this.powered) { sound.key(3); return; }
    toys.tap(hit);
    if (k === "pad") this.peek = stage.zoomed;     // 掌机点了会凑近，右上角也得能退回来
  }

  /** 拿着一样东西去点另一样。用上了返回 true */
  use(item, k, hit) {
    const { on, got } = this;
    if (item === "fish" && (k === "rider" || k === "vacuum" && this.riding)) this.trade();
    else if (item === "ram" && k === "pc") this.insert();
    else if (item === "cable" && ["port", "rack", "ups"].includes(k)) this.plug();
    else if (item === "letter" && k === "screen" && this.desk.channel === 4 && on.login && !on.snow) { if (this.close !== "screen") this.lean("screen"); this.desk.lay(); this.sound.page(); }
    else if (item === "camera" && hit && k !== "dial") this.shoot(k);
    else if (item === "photo" && ["clip", "photo", "fairy", "box"].includes(k)) this.hang();
    else if (item === "torch" && k === "box" && got.cells) this.giveBack();
    else return false;
    return true;
  }
  /** 点物品栏里的一样 */
  choose(k) {
    if (this.busy) return;
    const { sound, held } = this, pair = [held, k].sort().join("+");
    if (pair === "cells+torch") { this.drop("cells"); this.held = null; this.lamp = 1; this.pass("torch"); this.fill("torch"); sound.snap(); return; }   // 装电池，谁先谁后都行
    if (pair === "star+torch") { this.drop("star"); this.held = null; this.lamp = 2; this.pass("star"); this.fill("torch"); sound.chime(1.3); return; }
    if (k === "torch") { this.held = "torch"; this.flick(); this.fill(); if (!this.on.torch) this.refuse(); return; }
    sound.click();
    if (k === "letter" || k === "note") { this.held = k; this.fill(); this.unfold(...this.paperOf(k)); return; }
    this.hold(held === k ? null : k);
  }
  typed(e) {
    const k = e.key;
    if (this.close === "screen" && this.desk.key(e)) return true;
    if (this.close === "screen" && this.on.login && /^Arrow(Left|Right)$/.test(k)) { this.turn(k === "ArrowRight" ? 1 : -1); return true; }
    if (this.close === "lock" && this.on.auth && !this.on.code && (/^\d$/.test(k) || k === "Backspace")) { this.tapLock(k === "Backspace" ? "删" : k); return true; }
    if (this.close === "ups" && k === "Enter") { this.tapUps("go"); return true; }
    return false;
  }
  paperOf(k) {
    if (k === "letter") {
      this.backUrl ??= this.desk.snow[1].toDataURL();
      return [`<article class="letter two"><div class="front"><p>21F 住户：</p><p>停电时，请用机柜最底下的备用电源。先按户号拨好，再按电源键。</p><p class="from">物业</p></div><div class="back"><img src="${this.backUrl}" alt=""></div></article>`, true];
    }
    const paw = (x, y) => `<g transform="translate(${x} ${y}) scale(.62)"><ellipse cy="3" rx="13" ry="10"/><ellipse cx="-15" cy="-11" rx="4.8" ry="6.2"/><ellipse cx="-6" cy="-19" rx="5" ry="6.6"/><ellipse cx="6" cy="-19" rx="5" ry="6.6"/><ellipse cx="15" cy="-11" rx="4.8" ry="6.2"/></g>`;
    const book = (x, at) => `<rect x="${x}" y="24" width="38" height="152" rx="3"/>${[1, 2, 3].map(i => `<path d="M${x} ${24 + i * 38}h38"/>`).join("")}${paw(x + 19, 24 + (at - .5) * 38 + 4)}`;
    const less = x => `<path d="M${x + 14} 86l-13 14 13 14"/>`;
    return [`<article class="sticky${this.shining ? " hot" : ""}"><svg class="moon" viewBox="0 0 40 40"><path d="M27 5a16 16 0 1 0 8 22A14 14 0 0 1 27 5z"/></svg><svg class="ghost" viewBox="0 0 300 200">${book(18, 3)}${less(66)}${book(92, 3)}${less(140)}${book(166, 2)}${less(214)}${book(240, 1)}</svg></article>`, false];
  }

  // ---- 一、灯串的电池
  uncell() {
    const { got, sound } = this;
    if (!got.torch || got.cells) { this.boxed = this.t + 1.2; sound.tick(); return; }
    sound.snap();
    this.take("cells", PUT.box);
    this.later(260, () => sound.sweep(700, 90, .9, .10, .8));
  }

  // ---- 二、备用电源：五个圈，拨成户号
  upsAt(uv) { const x = uv.x * 1188, i = Math.floor((x - 300) / 126); return x > 960 ? "go" : i >= 0 && i < 5 ? i : null; }
  tapUps(k) {
    const { sound, on } = this;
    if (k === null || on.ups || this.cooling) return;
    if (k !== "go") { this.bits[k] ^= 1; sound.snap(); this.paintUps(); return; }
    if (this.bits.reduce((s, b, i) => s + b * BITS[i], 0) !== FLOOR) {
      sound.buzz(); this.cooling = true; this.paintUps();
      this.later(1600, () => { this.cooling = false; this.bits = [0, 0, 0, 0, 0]; this.paintUps(); });
      return;
    }
    this.pass("ups");
    this.paintUps();
    sound.thud(); this.later(90, () => sound.snap());
    this.later(420, () => { this.want.pc = 1; sound.sweep(90, 900, 1.5, .16, .8); });
    this.later(2300, () => { if (this.close === "ups") this.away(); this.knock(); this.toys.mat.say("别开门", 230, "#ff5a6e"); this.toys.matOn = 1; this.leaving = true; this.later(14000, () => { if (!this.on.done) this.toys.matOn = 0; }); });
  }
  paintUps() {
    const { bits, on } = this, col = this.cooling ? RED : on.ups ? MINT : "#8fb0ff";
    this.ups.paint((c, w, h) => {
      c.fillStyle = "#04060e"; c.fillRect(0, 0, w, h);
      c.textBaseline = "middle"; c.textAlign = "center";
      c.fillStyle = col; c.font = `92px ${FONT}`; c.fillText("户号", 150, 172);
      bits.forEach((b, i) => {
        const x = 363 + i * 126, hot = this.close === "ups" && this.aim === i && !on.ups;
        c.lineWidth = 9; c.strokeStyle = hot ? "#fff" : b ? col : "#53649c"; c.beginPath(); c.arc(x, 168, 46, 0, 7); c.stroke();
        if (b) { c.fillStyle = col; c.beginPath(); c.arc(x, 168, 31, 0, 7); c.fill(); }
      });
      c.strokeStyle = on.ups ? MINT : this.close === "ups" && this.aim === "go" ? "#fff" : col;
      c.lineWidth = 9; c.beginPath(); c.arc(1070, 168, 82, 0, 7); c.stroke();
      c.lineWidth = 13; c.lineCap = "round"; c.beginPath(); c.arc(1070, 174, 34, -Math.PI / 2 + .62, Math.PI * 1.5 - .62); c.moveTo(1070, 122); c.lineTo(1070, 164); c.stroke();
    });
  }
  paintGauge() { // 水冷头的小圆屏：四根内存，缺了一根
    const c = this.gauge.c.getContext("2d"), blink = Math.sin(this.t * 6) > 0, ok = this.on.ram;
    c.fillStyle = "#080512"; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) {
      const x = 128 + i * 68, miss = i === 1 && !ok;
      c.lineWidth = 9; c.strokeStyle = c.fillStyle = miss ? RED : "#b9a8ff";
      c.setLineDash(miss ? [20, 15] : []);
      c.beginPath(); c.rect(x, 146, 48, 220);
      if (miss) { if (blink) c.stroke(); } else { c.fill(); c.fillStyle = "#080512"; for (const y of [176, 232, 288]) c.fillRect(x + 11, y, 26, 34); }
    }
    c.setLineDash([]);
    this.gauge.tex.needsUpdate = true;
  }

  // ---- 三、骑着机器人的玩偶：跟着夜光脚印找小鱼干，换回内存条
  depart() {
    const { toys } = this;
    if (!this.stage.shared.tHid.value && this.t < (this.waitUntil ??= this.t + 8)) return;   // 它背后的样子还没下完，等一会儿；一直下不来也得让它走，不然就卡在这一步了
    this.leaving = false;
    this.riding = true;
    toys.awake = 0;
    toys.bend("plush", boxes.plush, [() => ({ up: 9 }), Infinity, -1, 0]);
    toys.robot.on = true; toys.robot.pace = .3;
    this.hum(true);
  }
  /** 点它：叫一声，跑开。想要什么它不说 */
  nuzzle() {
    const { on, got, sound } = this;
    if (this.parked === "stuck" && !got.cable) { sound.rattle(); this.take("cable", this.toys.robot.at.clone().setY(.05)); return; }
    sound.meow();
    if (!got.ram) this.fleeing = this.t + 1.6;
    else if (!on.code) this.glad = this.t + 1.6;
  }
  /** 礼物盒系得很紧。黑里那只发光的爪印按得开它 */
  lift() {
    const { toys, sound } = this;
    if (this.got.fish || this.lifted) return;
    if (this.shining || this.key4gift.charge < .12) { toys.nudge("gift"); sound.rattle(); return; }
    this.lifted = true;
    const t0 = toys.t, e = () => smoothstep(toys.t - t0, 0, .34);
    sound.poof(); sound.chime(.8);
    toys.bend("gift", boxes.gift, [() => ({ up: .17 * e(), turn: .30 * e() }), Infinity, -1, 0]);
  }
  lay() {
    const a = this.toys.acts.get("gift");
    if (!a) return;
    const t0 = this.toys.t, e = () => 1 - smoothstep(this.toys.t - t0, 0, .30);
    a.pose = () => ({ up: .17 * e(), turn: .30 * e() });
    this.later(420, () => { a.dur = 0; });
  }
  async trade() {
    const { toys, sound } = this, robot = toys.robot;
    this.busy = this.trading = true;
    this.glad = this.t + 4;
    this.hold(null);
    sound.purr();
    await rest(1300);
    if (this.gone) return;
    this.drop("fish");                             // 两样一起换手：中途离开，鱼还在自己这儿
    this.take("ram", robot.at.clone().setY(.15));
    await rest(900);
    this.busy = this.trading = false;
  }
  async insert() {
    const { on, sound } = this;
    if (!on.ups || on.ram) { this.refuse(); return; }
    this.busy = true;
    this.lean("pc");
    this.want.pc = 0;                              // 先断电再插
    sound.sweep(800, 80, .7, .14, .8);
    await rest(900);
    if (this.gone) return;
    this.drop("ram"); this.pass("ram");
    sound.snap(); await rest(140); sound.click(); await rest(620);
    if (this.gone) return;
    this.want.pc = 1;
    sound.sweep(90, 900, 1.2, .16, .8); sound.beep(880, .05);
    this.desk.mirror = this.behind();
    await rest(650);
    if (this.gone) return;
    this.stage.monitor.cut = false;
    this.desk.boot();
    this.lean("screen");
    this.busy = false;
  }
  /** 黑屏里映出来的身后，左右是反的 */
  behind() {
    const s = this.stage.shared, T = s.uTorch.value.clone(), g = s.uGloom.value.clone();
    s.uTorch.value.w = 0; s.uGloom.value.set(.034, .032, .064);
    const shot = this.stage.snapshot(Math.PI, -.40, true), c = canvas(1280, 540), x = c.getContext("2d");
    s.uTorch.value.copy(T); s.uGloom.value.copy(g);
    x.translate(1280, 0); x.scale(-1, 1);
    brighter(x, 1.35, shot, 0, 300, 1200, 506, 0, 0, 1280, 540);
    return c;
  }

  // ---- 五、网线
  async plug() {
    const { on, sound, stage } = this;
    if (!on.ups || on.cable) { this.refuse(); return; }
    this.busy = true;
    if (this.close !== "port") { this.lean("port"); await rest(800); }
    if (this.gone) return;
    this.drop("cable"); this.cord.position.x = .10; this.pass("cable");
    this.beat0 = this.t + 5;
    sound.snap(); this.toys.busy = stage.props.rush = 1;
    const t0 = this.t;
    for (let i = 0; i < 24; i++) { this.cord.position.x = .10 * (1 - smoothstep(this.t - t0, 0, .28)); await rest(16); }
    this.cord.position.x = 0;
    sound.click(); sound.data();
    await rest(1100);
    if (this.gone) return;
    sound.beep(660, .09); this.later(150, () => sound.beep(990, .09));   // 门锁那边“嘀”了一声
    this.beat0 = this.t + 2.2; this.read = []; this.toys.lock.draw();
    this.away();
    this.face(LOCK.clone().add(V3(-.2, .1, 0)));
    this.busy = false;
  }

  // ---- 六、用光回答门锁：箭头走到哪个圈，手电照着门锁就是实的，没照就是空的
  listen() {
    const n = (this.t - (this.beat0 ??= this.t + 1)) / BEAT, i = Math.floor(n) % 7, near = this.close === "lock";
    if (n < 0) return;
    if (i !== this.step) { if (i === 0) this.read = []; this.step = i; this.toys.lock.draw(); if (near && i < 5) this.sound.tick(); }
    if (i > 4 || (this.read ??= []).length !== i || n % 1 < .55) return;
    const lit = +(this.shine(LOCK) > .10);
    this.read.push(lit);
    if (near || lit) this.sound.beep(lit ? 988 : 494, .05);
    this.toys.lock.draw();
    if (i < 4 || !this.read.includes(1)) return;
    if (this.read.reduce((s, b, j) => s + b * BITS[j], 0) !== this.hour) {
      this.later(500, () => { this.wrong = true; this.sound.buzz(); this.toys.lock.draw(); this.later(600, () => { this.wrong = false; this.read = []; this.toys.lock.draw(); }); });
      return;
    }
    this.busy = true;
    this.later(600, () => { this.pass("auth"); this.sound.chime(1); this.toys.lock.draw(); });
    this.later(1500, () => {
      this.away(); this.stage.look.face(0);
      this.later(700, () => { this.want.net = 1; this.stage.neonOn = true; this.stage.props.says = null; this.stage.props.tick(); this.sound.sweep(120, 1400, 1.4, .14, .8); this.busy = false; });
    });
  }

  // ---- 门锁
  lockAt(uv) {
    const { on } = this, x = uv.x * 270, y = (1 - uv.y) * 450;
    if (!on.auth || on.code || y < 160) return null;
    return ["1", "2", "3", "4", "5", "6", "7", "8", "9", null, "0", "删"][Math.floor((y - 160) / 72) * 3 + Math.min(2, Math.floor(x / 90))] ?? null;
  }
  tapLock(k) {
    const { sound, toys, on } = this;
    if (on.cable && !on.auth) { this.flick(); return; }
    if (!on.auth || on.code) { sound.buzz(); return; }
    if (k === null || this.checking) return;
    if (k === "删") this.code = this.code.slice(0, -1); else this.code += k;
    sound.beep(740 + (+k || 0) * 40, .05);
    toys.lock.draw();
    if (this.code.length < 3) return;
    this.checking = true;
    this.later(420, () => {
      this.checking = false;
      if (this.code === CODE) { this.pass("code"); sound.chime(1); toys.lock.draw(); this.stage.city.pass.u.tScreen.value = this.sign(); this.later(900, () => sound.buzz()); return; }
      this.code = "";
      sound.buzz();
      this.wrong = true; toys.lock.draw();
      this.later(500, () => { this.wrong = false; toys.lock.draw(); });
    });
  }
  paintLock(c, w, h) {
    const { on } = this, ask = on.cable && !on.auth, ink = ask ? "#ffb45a" : on.code ? "#ff8fd0" : "#ff4a5a";
    c.fillStyle = this.wrong ? "#7a0414" : ask ? "#201004" : on.code ? "#200616" : "#24030a"; c.fillRect(0, 0, w, h);
    c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = c.strokeStyle = ink; c.lineCap = "round";
    if (ask) { // 几点停的电？用光回答
      c.lineWidth = 9; c.beginPath(); c.arc(w / 2, 82, 46, 0, 7); c.moveTo(w / 2, 82); c.lineTo(w / 2, 52); c.moveTo(w / 2, 82); c.lineTo(w / 2 + 20, 94); c.stroke();
      c.font = `50px ${FONT}`; c.fillText("几点停电", w / 2, 168);
      for (let i = 0; i < 5; i++) {
        const x = 39 + i * 48;
        c.lineWidth = 5; c.beginPath(); c.arc(x, 250, 17, 0, 7); c.stroke();
        if (this.read?.[i]) { c.beginPath(); c.arc(x, 250, 10, 0, 7); c.fill(); }
        if (this.step === i) { c.beginPath(); c.moveTo(x, 280); c.lineTo(x - 10, 298); c.lineTo(x + 10, 298); c.fill(); }
      }
      c.lineWidth = 7; c.beginPath(); c.arc(w / 2, 360, 27, Math.PI * .80, Math.PI * 2.20); c.lineTo(w / 2 + 12, 398); c.lineTo(w / 2 - 12, 398); c.closePath(); c.stroke();
      c.beginPath(); c.moveTo(w / 2 - 9, 414); c.lineTo(w / 2 + 9, 414); for (const a of [-2.6, -2.1, -1.57, -1.04, -.5]) { c.moveTo(w / 2 + Math.cos(a) * 42, 360 + Math.sin(a) * 42); c.lineTo(w / 2 + Math.cos(a) * 54, 360 + Math.sin(a) * 54); } c.stroke();
      return;
    }
    if (!on.auth) {
      c.font = `46px ${FONT}`; c.fillText("21F", w / 2, 56);
      this.desk.padlock(c, w / 2, 208, 1, RED);
      c.fillStyle = ink; c.font = `58px ${FONT}`; c.fillText("封锁", w / 2, 332);
      c.globalAlpha = .4; for (const i of [-1, 0, 1]) { c.beginPath(); c.arc(w / 2 + i * 32, 398, 7, 0, 7); c.fill(); } c.globalAlpha = 1;
      return;
    }
    ["sun", "star", "moon"].forEach((k, i) => { c.globalAlpha = on.code ? 1 : .38; Art.sign(c, k, w / 2 + (i - 1) * 62, 38, 17, on.code ? "#ffd9f0" : ink); }); c.globalAlpha = 1;
    if (on.code) { // 密码对了，可锁孔是一只猫爪
      c.font = `46px ${FONT}`; c.fillStyle = MINT; c.fillText("密码正确", w / 2, 112);
      c.fillStyle = "#12020c"; c.beginPath(); c.roundRect(28, 158, 214, 234, 34); c.fill();
      c.fillStyle = ink; c.shadowColor = ink; c.shadowBlur = 26; Art.paw(c, w / 2, 292, 52); c.shadowBlur = 0;
      return;
    }
    for (let i = 0; i < 3; i++) {
      const x = w / 2 + (i - 1) * 66;
      if (this.code[i]) { c.fillStyle = "#ffd9dd"; c.font = `72px ${FONT}`; c.fillText(this.code[i], x, 108); } else { c.fillStyle = ink; c.globalAlpha = .7; c.beginPath(); c.arc(x, 108, 9, 0, 7); c.fill(); c.globalAlpha = 1; }
    }
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", null, "0", "删"].forEach((k, i) => {
      if (!k) return;
      const x = i % 3 * 90 + 5, y = 160 + Math.floor(i / 3) * 72 + 3;
      c.fillStyle = this.overKey === k ? "#7d1626" : "#470a16"; c.beginPath(); c.roundRect(x, y, 80, 64, 9); c.fill();
      c.fillStyle = "#ffd9dd"; c.font = `${k === "删" ? 34 : 46}px ${FONT}`; c.fillText(k, x + 40, y + 34);
    });
  }

  // ---- 电脑里出了什么事
  said(what, more) {
    const { sound, on, toys } = this;
    if (what === "click") sound.key(3);
    else if (what === "key") sound.key(Math.floor(Math.random() * 40));
    else if (what === "wrong") sound.buzz();
    else if (what === "login") { this.pass("login"); sound.chime(1); this.later(1400, () => { if (!this.got.cable) sound.rattle(); }); }
    else if (what === "word") { // 书架上那颗星星松开了，转过去看它
      this.pass("word"); sound.chime(1); this.busy = true;
      this.later(700, () => { this.away(); this.face(STAR); });
      this.later(1700, () => { toys.nudge("star"); sound.snap(); toys.sparks.burst("star", STAR.clone().add(V3(.06, 0, 0)), { n: 9, v: [.18, .10, 0], wide: .26, size: .030, life: 1.4, colors: ["#fff3c4", "#ffd98a"], spin: 2 }); this.busy = false; });
    } else if (what === "snow") {
      if (!on.code) return;
      this.busy = true; sound.chime(.7);
      this.later(2600, () => { this.pass("snow"); this.desk.laid = 0; this.hold(null); this.pane = this.behind(); this.mirrored = null; sound.sweep(900, 60, .8, .14, .7, "lowpass"); this.busy = false; });
    } else if (what === "file" && more !== "备忘.txt") sound.glide(120, 96, 60, 1.6, .16, "sine");
  }
  tapScreen(hit) {
    if (!this.on.ram) { this.sound.thud(); return; }
    if (this.close !== "screen") { this.lean("screen"); return; }
    if (this.desk.channel === 4 && this.desk.laid) { this.desk.lay(); this.sound.page(); return; }
    if (!this.desk.channel && hit.uv) this.desk.tap(hit.uv);
  }
  /** 拧旋钮换台 */
  turn(step = 1) {
    if (!this.on.login) { this.sound.tick(); return; }
    this.desk.turn((this.desk.channel + step + 5) % 5);
    this.stage.dial.to += step * Math.PI / 6; this.dialed = null;
    this.stage.monitor.glitch = this.calm ? 0 : .5;
    this.sound.tick(); this.mirrored = null;
  }
  /** 雪花解开以后，黑屏是一面镜子。手电开着就只看得见一团反光 */
  glass(c, W, H) {
    c.fillStyle = "#020106"; c.fillRect(0, 0, W, H);
    if (this.pane) { c.globalAlpha = this.shining ? .22 : 1; c.drawImage(this.pane, 0, 0, W, H); c.globalAlpha = 1; }
    Art.shade(c, W, H);
    if (!this.shining) return;
    const g = c.createRadialGradient(W * .37, H * .62, 0, W * .37, H * .62, H * 1.15), k = this.shining === 2 ? "190 150 255" : "255 246 226";
    for (const [q, a] of [[0, 1], [.18, .92], [.5, .34], [1, 0]]) g.addColorStop(q, `rgb(${k} / ${a})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  // ---- 照相
  shoot(k) {
    const { sound, on } = this, mirror = k === "screen" && this.desk.channel === 4 && on.snow;
    this.busy = true;
    sound.beep(1320, .05); this.later(240, () => sound.beep(1320, .05));
    this.later(520, () => {
      const c = canvas(800, 600), x = c.getContext("2d"), good = mirror && !this.shining && this.parked === "behind";
      if (mirror) {
        brighter(x, 1.5, this.behind(), 330, 0, 720, 540, 0, 0, 800, 600);
        x.save(); x.translate(-330 / .9, 0); x.scale(600 / 540, 600 / 540); Art.shade(x, 1280, 540); x.restore();
        const g = x.createRadialGradient(160, 380, 0, 160, 380, good ? 110 : 760);
        g.addColorStop(0, "#fffdf4"); g.addColorStop(good ? .25 : .55, "rgb(255 250 235 / .75)"); g.addColorStop(1, "rgb(255 250 235 / 0)");
        x.fillStyle = g; x.fillRect(0, 0, 800, 600);
      } else { const L = this.stage.look, u = this.stage.shared.uGloom.value, g = u.clone(); u.set(.55, .56, .64); x.drawImage(this.stage.snapshot(L.heading, L.tilt), 0, 0, 800, 600); u.copy(g); }
      sound.shutter();
      this.flash = 1;
      this.busy = false;
      if (good) { this.keep = c; this.on.photo = this.photoUrl = this.small(c); this.drop("camera"); this.take("photo", V3(0, 1.11, .08)); this.glad = this.t + 3; sound.purr(); return; }
      this.ask.photo(c);
    });
  }
  small(c) { const s = canvas(480, 360); s.getContext("2d").drawImage(c, 0, 0, 480, 360); return s.toDataURL("image/jpeg", .74); }
  /** 上次拍好的合照：从存下来的图里读回来 */
  frame() { this.photoUrl = this.on.photo; const i = new Image(); i.onload = () => { if (this.gone) return; this.keep = canvas(800, 600); this.keep.getContext("2d").drawImage(i, 0, 0, 800, 600); if (this.on.hung) this.pin(); }; i.src = this.on.photo; }
  pin() { this.hung.material.uniforms.tMap.value = texOf(Art.polaroid(this.keep), true); }
  /** 对着某个地方拍一张，亮一点，裁近一点 */
  shot(p) {
    const s = this.stage.shared, d = V3(p.x, .22, p.z).sub(EYE), g = s.uGloom.value.clone(), T = s.uTorch.value.clone();
    s.uGloom.value.set(.16, .17, .24);
    s.uTorch.value.set(...d.clone().normalize().toArray(), .42);
    const c = this.stage.snapshot(Math.atan2(d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)) + .06, true), near = canvas(800, 600);
    s.uGloom.value.copy(g); s.uTorch.value.copy(T);
    near.getContext("2d").drawImage(c, 270, 190, 660, 495, 0, 0, 800, 600);
    return near;
  }

  // ---- 最后：照片夹上去，把光还回去
  hang() {
    this.pin();
    this.drop("photo"); this.pass("hung");
    this.sound.snap();
    this.later(1800, () => { if (!this.on.lit) this.sound.meow(); });
  }
  async giveBack() {
    const { on, sound, toys } = this;
    if (!on.hung) { this.boxed = this.t + 1.2; this.refuse(); return; }
    this.busy = true;
    this.given = true; this.lamp = 0; this.held = null; this.fill();
    sound.snap();
    await rest(1100);
    if (this.gone) return;
    on.torch = false; this.fill();
    this.pass("lit");
    sound.chime(.9); sound.sweep(200, 1300, 1.3, .08, .8);
    this.face([-.45, 1.05, 4.6]);
    await rest(1500);
    this.glad = this.t + 60; sound.purr();
    if (this.rider.visible) toys.sparks.burst("heart", toys.robot.at.clone().setY(.36), { n: 9, wait: .13, v: [0, .24, 0], wide: .14, size: .055, life: 1.8, colors: ["#ff9fd0", "#ffc6e4"], drag: .6 });
    await rest(2700);
    if (this.gone) return;
    this.finale();
  }
  /** 谁锁上的，谁来开 */
  async finale() {
    const { sound } = this, home = LOCK.clone().add(V3(0, -.34, -.02)), to = LOCK.clone().add(V3(0, -.072, -.02));
    const move = async (a, b, ms) => { const t0 = this.t; for (;;) { const k = clamp((this.t - t0) / ms * 1000, 0, 1); this.hand.position.lerpVectors(a, b, k * k * (3 - 2 * k)); if (k === 1 || this.gone) return; await rest(16); } };
    this.busy = true;
    this.lean("lock");
    await rest(1300);
    this.hand.material.uniforms.uSelf.value = .42;
    this.hand.visible = true;
    await move(home, to, 900);
    sound.squeak();
    await rest(420);
    await move(to, to.clone().add(V3(0, .012, .012)), 160);
    sound.beep(1320, .10);
    await rest(260);
    if (this.gone) return;
    this.win();
    await rest(500);
    await move(to, home, 700);
    this.hand.visible = false;
  }
  async win() {
    const { stage, toys, sound, player } = this;
    this.on.done = true; this.forget();
    const s = Math.round(this.spent + (performance.now() - this.began) / 1000), two = n => String(n).padStart(2, "0"), time = s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
    toys.lock.guest = null; toys.lock.open = true; toys.lock.draw();
    sound.chime(1); sound.snap();
    this.ui.classList.add("away");
    await rest(1500);
    if (this.gone) return;
    this.away();
    stage.look.face(2.5, -.10);                    // 看着门口，等人进来
    this.hum(false);
    this.want.room = this.want.pc = this.want.net = 1;
    sound.sweep(80, 1200, 1.8, .20, .7);
    if (this.before.song) this.revive(player);
    await rest(1900);
    if (this.gone) return;
    const { keep } = this;
    this.stop();
    if (keep) this.ask.photo(keep, `停电 ${time}`);
    await rest(3600);                              // 门外那位等了半天了
    if (toys.quiet) return;
    sound.on && sound.knock();
    toys.mat.say("夜宵到了", 210, "#8d7dff"); toys.matOn = 1;
    await rest(900);
    if (toys.quiet) return;
    stage.neko.back("终于开门了！夜宵都凉啦。");      // 停电时敲门的一直是她
    await rest(8100);
    if (toys.quiet) return;
    toys.matOn = undefined;
    if (!stage.city.wantRain) toys.mat.say("雨停了", 230, "#8d7dff");
  }

  knock() { this.sound.knock(); try { navigator.vibrate?.([50, 100, 50, 100, 50]); } catch { /* 不让震就算了 */ } }
  answer() { // 敲敲门。过一会儿，外面也敲了三下
    this.sound.knock();
    if (!this.answered) this.later(1700, () => { this.answered = true; this.knock(); });
  }
}

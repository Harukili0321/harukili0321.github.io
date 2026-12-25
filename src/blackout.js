// 停电：连着按五下门锁，她就不让人走了。灯是她拉的，门是她锁的，每道锁都是她设的。
// 这里是谜题，从上到下就是玩的顺序；黑屋子本身（手电、小灯、物品栏、她）在 blackout-base.js，电脑在 blackout-pc.js，墙后面的暗室在 blackout-den.js
// 手电的用处一层层加：照亮 → 关掉才看得见的夜光 → 一亮一灭地回答门锁 → 装上她的发夹变成紫外线 → 暗室里不许开 → 最后把电池还回去
import * as THREE from "three";
import room from "./room.json";
import spots from "./spots.json";
import * as Art from "./blackout-art.js";
import { art, Dark, EYE, EYES, HERS, prepare, rest, V3 } from "./blackout-base.js";
import { Den } from "./blackout-den.js";
import { FIRST, LINES } from "./blackout-lines.js";
import { CODE, Desk, WORD } from "./blackout-pc.js";
import { Panel } from "./gadgets.js";
import { ADD, canvas, FONT, LIT, MIX, picture, texOf, world } from "./gl.js";
import { tokyo } from "./tokyo.js";

export { prepare };

const { boxes } = spots, { clamp, lerp, smoothstep } = THREE.MathUtils, RED = "#ff2438", MINT = "#6ef0c0";
const FLOOR = 21, BITS = [16, 8, 4, 2, 1];
const NEUTRAL = ["torch", "letter", "note", "diary", "half", "whole"];       // 拿着这些去点别的，和空着手一样
const SMALL = ["torch", "box", "letter", "key4gift", "fish", "note", "film", "knob", "button"];   // 小东西，差一点也算点中
const DEAD = ["moon", "nook", "speaker", "tablet", "clock", "switch", "loop", "sign", "hexes", "lamp", "holo", "exit", "neon", "guide", "headphones", "umbrella", "stand", "doormat", "bin", "fairy"]; // 没电就没反应的，和会改门锁、改天气的
const UPS = { m: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -1.2958, .1925, 3.31, 1], w: .396, h: .112 };   // 机柜最底下那台备用电源的面板
const LED = { m: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, .71, 1.144, 3.9590, 1], w: .062, h: .013 };     // 门锁底下那条灯
const DRAWER = { m: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, .070, .228, 3.9742, 1], w: .270, h: .105 }; // 床底下左边那个抽屉上的密码锁
const NICHE = { x: 1.7705, z0: 2.768, z1: 3.387, top: 1.745, cut: 3.19 }, INTO = Math.atan2(1.7705, -1.6775);          // 右边墙角那块会开的墙板（正好横跨两张底图，cut 是接缝），和走进去的方向
const PORT = V3(-1.3080, .7920, 3.2035), DOOR = V3(1.176, 1.088, 4.0), LOCK = V3(.71, 1.25, 3.95), STAR = V3(...boxes.star);
const PUT = { torch: V3(-.36, .752, 4.34), box: V3(.318, 1.418, 4.86), frame: V3(-.610, 1.112, 5.006), letter: V3(1.135, .012, 3.914), note: V3(.088, .7580, .428), gift: V3(1.424, .742, 1.706), tag: V3(1.420, .826, 1.690), fish: V3(1.47, .665, 1.725), eye: V3(-1.302, 1.247, 1.062) };
const TRAIL = [[-.66, 3.37], [-.34, 3.31], [-.17, 3.28], [.22, 3.22], [.60, 3.03], [.90, 2.73], [1.02, 2.52], [1.13, 2.16], [1.22, 1.87]];
const FORK = [[-.50, 3.50], [-.36, 3.55], [.02, 3.64], [.17, 3.66], [.52, 3.72]];                             // 岔出去的一串，走到门锁底下，爬上墙
const SPINES = ["一千零一夜", "1973年的弹子球", "一九八四", "2001：太空漫游"];   // 这四本的书脊涂了夜光漆
const STOPS = { stuck: [-.52, 2.36], stuck1: [.62, 3.10], stuck2: [-.20, 3.02], stuck3: [1.06, 2.40], bed: [-.80, 3.14], behind: [.62, 3.10], wall: [1.10, 2.86] };   // 机器人会停在哪儿。卡住的地方有几处，就近
const STROKES = { white: ["deg", "bc", "bc"], violet: ["ab", "a", ""], glow: ["", "", "deg"] };               // 门上的三层字：c11，271，27d

const EMBER = 24;                                // 便签上的夜光亮几秒，和 blackout.css 里的 ember 一样
const DOLL = V3(boxes.plush[0], boxes.plush[1] + boxes.plush[4] + .02, boxes.plush[2]);        // 床上那只玩偶的头顶

/** 立在屋里的一张小图，一直正对着镜头。uSelf 自己发多少光，uShine 两只眼睛的反光，各是什么颜色 */
const CARD = /* glsl */ `
uniform sampler2D tMap; uniform float uSelf, uShine; uniform vec3 uHueL, uHueR;
void main() {
  vec4 t = texture(tMap, vec2(vUv.x, 1. - vUv.y));
  vec3 a = toLinear(t.rgb / max(t.a, .004)), c = dimmed(a, vec3(uRoom)) * .5 * (1. - uCut) + blackout(a * .82, vW, 0.) + a * uSelf;
  vec2 p = vUv - vec2(.3160, .3985), q = vUv - vec2(.5685, .3708);
  c += (uHueL * exp(-dot(p, p) * 1700.) + uHueR * exp(-dot(q, q) * 1700.)) * uShine;
  o = vec4(c * t.a, t.a);
}`;
/** 贴到脸前的玩偶：脸和眼睛分开亮。uFace 脸有多亮，uEyes 眼睛有多亮，uLid 睁开几成。眼睛的位置出图时量过（room/plush.py） */
const MASK = /* glsl */ `
uniform sampler2D tMap; uniform float uFace, uEyes, uLid;
void main() {
  vec4 t = texture(tMap, vec2(vUv.x, 1. - vUv.y)); vec3 a = toLinear(t.rgb / max(t.a, .004));
  vec2 p = (vUv - vec2(.2884, .5598)) / vec2(.0640, .0740), q = (vUv - vec2(.6154, .5597)) / vec2(.0640, .0740);
  if (dot(q, q) < dot(p, p)) p = q;
  float e = smoothstep(1.05, .97, length(p)) * smoothstep(uLid + .06, uLid - .02, abs(p.y));
  o = vec4(a * max(uFace, uEyes * (e + .26 * exp(-dot(p, p) * .7) * uLid)) * t.a, t.a);
}`;
/** 会滑开的墙板：整块往左滑进木格栅后面，过了门洞的左边就收掉。颜色还照它关着的时候取；比门洞里的画面靠前几毫米，不然会被它盖住 */
const SLIDE = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uSlide;
in vec3 position; in vec2 uv; out vec3 vW, vN; out vec2 vUv;
void main() { vec3 w = (modelMatrix * vec4(position, 1.)).xyz; float z = max(w.z - uSlide, ${NICHE.z0.toFixed(4)}); vW = vec3(w.xy, z + uSlide); vUv = uv; vN = vec3(-1., 0., 0.); gl_Position = projectionMatrix * viewMatrix * vec4(w.x - .004, w.y, z, 1.); }`;
/** 画亮 k 倍：同一张再叠一层（苹果的浏览器不认画布的 filter） */
const brighter = (x, k, ...a) => { x.drawImage(...a); x.globalCompositeOperation = "lighter"; x.globalAlpha = k - 1; x.drawImage(...a); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; };
/** 合照印成拍立得：一团闪光和她都要在里面 */
const snap = (x, duo) => x.drawImage(duo, -34, 0, 900, 600);
/** 一个会亮的小点 */
const spot = (size, color, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), world("uniform vec3 uCol; uniform float uOn; void main() { float d = length(vUv - .5) * 2.; o = vec4(uCol * (exp(-d * d * 46.) * 7. + exp(-d * 5.) * .5 * smoothstep(1., .4, d)) * uOn, 0.); }", { uCol: { value: V3(...color) }, uOn: { value: 1 } }, { ...ADD, depthTest: false })); m.position.copy(p); m.lookAt(EYE); m.renderOrder = 9; return m; };

export class Blackout extends Dark {
  // ---- 屋里多出来的东西
  build({ cards }) {
    const { stage, lampU, on } = this, { shared } = stage, g = this.group, ink = (...a) => { const m = Art.ink(...a); g.add(m); return m; };
    const card = (tex, size) => new THREE.Mesh(new THREE.PlaneGeometry(size, size), world(LIT + CARD, { ...shared, tMap: { value: tex }, uSelf: { value: 0 }, uShine: { value: 0 }, uHueL: { value: V3(.40, 1, .66) }, uHueR: { value: V3(.40, 1, .66) } }, { ...MIX }));
    const stand = (k, size, p) => { const m = card(cards[k], size); m.position.copy(p); m.material.depthTest = false; m.renderOrder = 6; m.lookAt(EYE); g.add(m); return m; };
    const box = (w, h, d) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
    const spec = (mesh, m) => { new THREE.Matrix4().fromArray(m).decompose(mesh.position, mesh.quaternion, mesh.scale); return mesh; };
    const now = tokyo();
    this.clock ??= `${now.hour}:${now.minute}`;    // 几点停的电。门锁后来会问
    this.hour = +this.clock.slice(0, 2) || 24;
    const today = Math.floor((Date.now() / 6e4 + 540) / 1440), first = Math.floor(Date.UTC(FIRST[0], FIRST[1] - 1, FIRST[2]) / 864e5);
    this.day = clamp(today - first + 1, 1, 999);   // 从第一次见面数起，今天是第几天（东京时间）。抽屉的锁只有三位，数到 999 就不再往上数
    if (!(on.day > 0)) on.day = this.day; else this.day = on.day;                              // 玩过半夜也不变
    this.shotBefore = this.evidence();

    // 一、床头的灯串、手电
    this.torch = stand("torch", .17, PUT.torch);
    this.box = ink("white", lampU, this.caseFace(), .098, PUT.box, EYE.clone().sub(PUT.box), { depth: false });
    this.boxLed = spot(.10, [.10, 1, .42], PUT.box.clone().add(V3(.016, -.010, -.02)));
    this.frame = ink("white", lampU, Art.frame(), .246, PUT.frame, V3(0, 0, -1), { depth: false });      // 四张照片底下空着的那个大相框
    this.frame.renderOrder = 4;

    // 开场时会贴到脸前的玩偶。只有从头开始的时候才用得着
    this.tone = 0;
    this.mask = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), world(MASK, { tMap: { value: null }, uFace: { value: 0 }, uEyes: { value: 0 }, uLid: { value: 1 } }, { ...MIX, depthTest: false }));
    this.mask.renderOrder = 70; this.mask.visible = false; this.mask.frustumCulled = false; g.add(this.mask);
    if (!on.torch) picture(art("plush-face")).then(t => { this.mask.material.uniforms.tMap.value = t; }).catch(() => {});

    // 二、门缝下的半封信、机柜上的条子、备用电源；椅子上拖下来的红丝带
    this.letter = ink("chalk", lampU, Art.letter("right"), .165, PUT.letter, V3(0, 1, 0), { turn: .30 });
    ink("white", lampU, this.ribbon(), .15, V3(-.21, .0185, 1.98), V3(0, 1, 0), { turn: .24 }); ink("white", lampU, this.ribbon(), .13, V3(.26, .0185, 1.90), V3(0, 1, 0), { turn: -.42 });
    ink("white", lampU, Art.sticker(), .190, V3(-1.2915, .334, 3.386), V3(1, 0, 0), { turn: .03 });
    this.ups = new Panel(UPS, 1188, 336, .9);
    this.ups.mesh.add(this.pad = new THREE.Mesh(new THREE.PlaneGeometry(UPS.w * 1.04, UPS.h * 1.8), new THREE.MeshBasicMaterial({ visible: false }))); // 凑近以后上下多一截也算点中，手指好按
    this.led = spec(new THREE.Mesh(new THREE.PlaneGeometry(LED.w, LED.h), world("uniform vec3 uCol; uniform float uOn; void main() { vec2 p = (vUv - .5) * 2.; o = vec4(uCol * (smoothstep(.34, .20, abs(p.y)) * smoothstep(.86, .80, abs(p.x)) * 2.6 + exp(-abs(p.y) * 3.) * .4) * uOn, .6); }", { uOn: { value: 1 }, uCol: { value: V3(1, .015, .03) } })), LED.m);
    this.led.translateZ(.0016);
    this.gauge = { c: canvas(512, 512) };
    this.gauge.tex = texOf(this.gauge.c, true); this.gauge.tex.flipY = false; this.extra.add(this.gauge.tex);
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
    this.tag = ink("white", lampU, Art.tag(), .122, PUT.tag, EYE.clone().sub(PUT.tag), { depth: false, turn: -.05 });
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
    { // 键盘：通了电键帽上的字透光；照过再关灯，看得见她按过哪几个键
      const { mesh, keys } = stage.toys.keys, lie = m => { m.position.copy(mesh.localToWorld(V3(0, .0297, 0))); m.quaternion.copy(mesh.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), -Math.PI / 2)); };
      mesh.updateMatrixWorld();
      const caps = texOf(Art.legends(keys), true); caps.premultiplyAlpha = true;
      this.caps = new THREE.Mesh(new THREE.PlaneGeometry(.267, .089), world("uniform sampler2D tMap; uniform float uOn; void main() { o = vec4(vec3(.50, .40, 1.) * texture(tMap, vUv).a * uOn, 0.); }", { tMap: { value: caps }, uOn: { value: 0 } }, ADD));
      lie(this.caps); this.caps.renderOrder = 6; g.add(this.caps);
      this.typedOn = glow(Art.pawed(keys, WORD), .267, mesh.localToWorld(V3(0, .03, 0)), V3(0, 1, 0), {}, true);
      lie(this.typedOn.mesh); this.typedOn.mesh.renderOrder = 7;
    }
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
    ink("violet", lampU, Art.crayons(), 1.62, V3(1.745, 1.46, 1.90), V3(-1, 0, 0));
    const uv = canvas(128, 128); { const x = uv.getContext("2d"); x.fillStyle = "#b69bff"; Art.paw(x, 64, 70, 24); }
    [[1.02, .90, 2.0], [1.10, 1.16, .2], [1.16, 1.44, -.1], [1.18, 1.72, .1], [.30, 2.05, 1.2], [-.10, 2.12, 1.5], [-.52, 1.92, 1.9], [.66, 1.52, .8]].forEach(([x, z, turn]) => ink("violet", lampU, uv, .13, V3(x, .019, z), V3(0, 1, 0), { turn }));
    [[1.3622, .30, 2.02, .2], [1.3622, .47, 2.10, -.2], [1.7455, .82, 2.18, .1]].forEach(([x, y, z, turn]) => ink("violet", lampU, uv, .12, V3(x, y, z), V3(-1, 0, 0), { turn }));

    // 桌沿底下、抽屉上的锁、会开的墙板、玻璃上的字
    this.edgeHit = box(1.72, .075, .07); this.edgeHit.position.set(0, .728, .605);
    this.safe = new Panel(DRAWER, 810, 315, .62); this.dials = on.drawer ? [...String(this.day).padStart(3, "0")] : [0, 0, 0]; this.paintSafe();
    this.hideout(g);
    {
      const [a, b] = room.glass, breath = texOf(Art.breath((.02 - a[0]) / (b[0] - a[0]), 1 - (1.80 - a[1]) / (b[1] - a[1])));
      stage.city.glass.material.uniforms.tNote.value = breath; this.extra.add(breath);
    }

    // 最后：相机的小红灯，按在锁孔上的那只爪子
    this.eye = spot(.09, [1, .05, .05], PUT.eye);
    this.hand = stand("paw", .135, LOCK.clone().add(V3(0, -.30, -.02)));
    this.hand.visible = false;

    this.desk = new Desk({ on, before: () => this.shotBefore, feed: n => this.feeds?.[n - 1], day: this.day, glass: (...a) => this.glass(...a), said: (what, more) => this.said(what, more) });
    this.desk.snow = Art.snows();
    this.board();
    g.add(this.boxLed, this.ups.mesh, this.led, this.rider, pc, this.sticky, this.tail, this.cord, this.portLed, this.portHit, this.rainbow, this.ray, this.codeHit, this.eye, this.edgeHit, this.safe.mesh);
    this.code = ""; this.early = [];
    this.paintUps();
    this.paintGauge();
    this.den = new Den(this);
    this.fetch();
    if (!on.caught) this.later(900, () => this.pare());          // 趁灯在闪的时候算好，待会儿它一动就不会卡
  }
  /** 后面才用得着的图：边玩边下，先用到的先下 */
  async fetch() {
    const img = async k => { const i = new Image(); i.src = `/blackout/${k}.webp`; await i.decode(); return i; }, again = f => f().catch(() => rest(4000).then(f)).catch(e => console.warn(e));
    const { ext } = await window.early;
    await again(async () => { const i = new Image(); i.src = `/neko/yan.${ext}`; await i.decode(); this.shade = this.silhouette(i); });
    this.feeds = []; for (const n of [1, 2, 3]) await again(async () => { this.feeds[n - 1] = await img("feed" + n); });
    await again(async () => { this.hall = await img("hall"); });
    await again(async () => { this.pairs = await img("pair"); this.duo = await img("duo"); if (this.on.hung) this.pin(); });      // 她在黑屏里的倒影，和拍下来的那张：我只是一团闪光
    await again(() => this.den.load());
    if (this.gone) return;
    this.portal();
    if (this.on.caught && !this.on.free) this.enter(true);
  }
  ribbon() { const c = canvas(150, 560), x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 150, 0); g.addColorStop(0, "#7a0a1c"); g.addColorStop(.45, "#e0304a"); g.addColorStop(1, "#8c0e22"); x.fillStyle = g; x.beginPath(); x.moveTo(40, 0); x.bezierCurveTo(10, 150, 120, 260, 60, 420); x.lineTo(40, 552); x.lineTo(76, 520); x.lineTo(112, 556); x.lineTo(118, 420); x.bezierCurveTo(168, 250, 66, 150, 96, 0); x.closePath(); x.fill(); return c; }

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
  /** 对面大楼的广告牌也归她管：先是一把红锁，然后是她的话，最后是那两位住户 */
  sign() {
    const c = canvas(1280, 540), x = c.getContext("2d"), { on } = this, say = on.snow ? null : on.code ? LINES.board[1] : on.auth ? LINES.board[0] : null;
    x.fillStyle = on.snow ? "#1a0a2c" : "#1c0208"; x.fillRect(0, 0, 1280, 540);
    if (on.snow) { x.fillStyle = "#ffb6dc"; x.save(); x.translate(212, 78); Art.pair(x, 13.4); x.restore(); return texOf(c, true); }
    if (!say) { this.desk.padlock(x, 640, 262, 2.7, RED); return texOf(c, true); }
    x.fillStyle = "#ff5a8a"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `${Math.min(210, 880 / say.length)}px ${FONT}`; x.fillText(say, 640, 250); Art.paw(x, 640, 440, 34);
    return texOf(c, true);
  }
  board() {
    if (this.extra.delete(this.billboard)) this.billboard.dispose();
    this.extra.add(this.billboard = this.stage.city.pass.u.tScreen.value = this.sign());
  }

  /** 右边墙角那扇暗门：平时就是两块墙板；她躲进去以后，缝里漏出红光；敲对了才开 */
  hideout(g) {
    const { stage } = this, { x, z0, z1, top, cut } = NICHE, W = z1 - z0, mid = (z0 + z1) / 2, stand = (m, X, a, b) => { m.rotation.y = -Math.PI / 2; m.position.set(X, top / 2, (a + b) / 2); m.frustumCulled = false; g.add(m); return m; };
    this.slide = { value: 0 };
    this.leaves = [["right", z0, cut + .003], ["back", cut - .003, z1]].map(([k, a, b]) => { const m = stage.patch(k, [b - a, top], { soft: .003 }); m.material.vertexShader = SLIDE; m.material.uniforms.uSlide = this.slide; stand(m, x, a, b); m.renderOrder = 3; m.visible = false; return m; });
    this.seam = stand(new THREE.Mesh(new THREE.PlaneGeometry(W + .30, top + .24), world(`uniform float uOn; void main() { vec2 p = abs(vUv - .5) * vec2(${(W + .30).toFixed(4)}, ${(top + .24).toFixed(4)}) - vec2(${(W / 2).toFixed(4)}, ${(top / 2).toFixed(4)}); float d = abs(length(max(p, 0.)) + min(max(p.x, p.y), 0.)), n = .72 + .28 * vnoise(vUv * vec2(9., 24.)); o = vec4(vec3(1., .022, .018) * (exp(-d * 420.) * 2.4 + exp(-d * 38.) * .30) * n * uOn, 0.); }`, { uOn: { value: 0 } }, ADD)), x - .004, z0, z1);
    this.seam.renderOrder = 4;
    this.wallHit = new THREE.Mesh(new THREE.BoxGeometry(.05, top, W), new THREE.MeshBasicMaterial({ visible: false })); this.wallHit.position.set(x + .01, top / 2, mid); g.add(this.wallHit);
    this.ajar = 0; this.wantAjar = 0;
  }
  /** 门洞里看见的暗室：用的就是暗室正面那两张图，下好了才有。方向和走进去以后一致，进去时画面接得上 */
  portal() {
    if (this.hole || !this.den.walls) return;
    const { x, z0, z1, top } = NICHE, [base, lamp] = this.den.walls;
    const m = this.hole = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, top), world(LIT + `uniform sampler2D tBase, tLamp; uniform float uOpen, uPulse;
void main() {
  vec3 d = vW - vec3(${EYE.toArray().map(v => v.toFixed(4)).join(", ")}); float c = ${Math.cos(INTO).toFixed(6)}, s = ${Math.sin(INTO).toFixed(6)}, X = d.x * c + d.z * s, Z = d.x * s - d.z * c;
  vec2 q = vec2(X, d.y) / Z / 1.004, uv = vec2(.5 + q.x * .5, .5 - q.y * .5);
  o = vec4((vec3(1., .030, .016) * hdr(texture(tLamp, uv).rgb).r * uPulse + blackout(seen(hdr(texture(tBase, uv).rgb)), vW, 0.) * .5) * smoothstep(0., .25, uOpen), 1.);
}`, { ...this.stage.shared, tBase: { value: base }, tLamp: { value: lamp }, uOpen: { value: 0 }, uPulse: { value: 1 } }));
    m.rotation.y = -Math.PI / 2; m.position.set(x - .001, top / 2, (z0 + z1) / 2); m.frustumCulled = false; m.renderOrder = 2; m.visible = false;
    this.group.add(m); m.updateMatrixWorld();
  }
  /** 她在黑屏里的影子：只有轮廓。眼睛单独一张（glint），由电脑那边慢慢显出来：就是她画上的眼睛，很暗，边上只有一点微光，不是两盏灯 */
  silhouette(im) {
    const c = canvas(620, 1180), x = c.getContext("2d"), e = this.glint = canvas(620, 1180), y = e.getContext("2d"), k = 1180 / im.height;
    x.drawImage(im, 0, 0, im.width * k, 1180);
    x.globalCompositeOperation = "source-atop"; const g = x.createLinearGradient(0, 0, 0, 1180); g.addColorStop(0, "rgb(16 10 30 / .90)"); g.addColorStop(1, "rgb(6 4 12 / .97)"); x.fillStyle = g; x.fillRect(0, 0, 620, 1180);
    for (const [a, b, col] of [[...EYES[0], "255 60 170"], [...EYES[1], "255 190 50"]]) {
      const X = a * 1180, Y = b * 1180, soft = (r, stops) => { const g = y.createRadialGradient(X, Y, 0, X, Y, r); for (const [p, q] of stops) g.addColorStop(p, `rgb(${col} / ${q})`); y.fillStyle = g; y.fillRect(X - r, Y - r, r * 2, r * 2); };
      y.save(); y.beginPath(); y.arc(X, Y, 14.6, 0, 7); y.clip(); y.globalAlpha = .58; y.drawImage(im, 0, 0, im.width * k, 1180); y.restore();
      soft(30, [[0, .10], [.45, .07], [1, 0]]);
    }
    return c;
  }

  /** 上次走到一半离开的：把走过的步子直接摆出来 */
  resume() {
    const { on, got, stage, toys } = this, gone = k => toys.bend(k, boxes[k], [() => ({ up: 9 }), Infinity, -1, 0]);
    if (this.bag.includes("paper")) { this.bag = this.bag.filter(k => k !== "paper"); got.paper = false; }     // 没冲完的相纸不留
    if (got.half) on.caught = true;                 // 拿到了她那半封信就离开的：她已经来了
    if (on.print && !got.print) { got.print = true; this.bag.push("print"); }                                  // 照片洗好了，没收起来就离开的
    if (on.torch) this.lamp = 1;
    if (on.ups) { this.want.pc = 1; this.leaving = !on.caught; }
    if (on.ram) { stage.monitor.cut = false; this.desk.page = on.login ? "desk" : "login"; }
    if (on.auth) { this.want.net = 1; stage.neonOn = true; stage.props.says = null; stage.props.tick(); this.warmth(on.warm ?? 16); }
    if (on.den) this.wantAjar = this.ajar = 1;
    if (got.camera) gone("camera");
    if (on.hung) this.pin();
    if (on.free && !on.snow) this.show("yandoor");
    if (on.snow && !on.photo) this.later(2600, () => this.voice(LINES.pose));
    if (on.lit) this.later(1500, () => this.finale());
    this.board();
    toys.lock.draw();
    this.fill();
  }

  // ---- 每一帧
  tell(t, dt, d) {
    if (this.inside) { this.den.tell(t, dt); return; }
    const { on, got, toys, stage } = this, { city } = stage, beat = on.done ? 0 : .72 + .28 * Math.sin(this.t * 2.6), blink = Math.sin(this.t * 6) > 0 ? 1 : .08;
    // 灯串：有自己的电池，停了电也亮着。电池拿走就灭，还回来又亮
    const warm = !got.cells || on.lit;
    this.warm = (this.warm ?? 1) + ((warm ? 1 : 0) - (this.warm ?? 1)) * (1 - Math.exp(-dt * (warm ? 3 : 9)));
    const flick = .93 + .07 * Math.sin(this.t * 9.7) * Math.sin(this.t * 4.1);
    toys.bulbs.points.visible = this.warm > .02;
    toys.bulbs.u.uOn.value = this.warm * (this.dip > 0 ? .03 : 1); toys.bulbs.u.uMode.value = 0;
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
    s.uKeep.value = this.dip > 0 ? .10 : .85; s.uKeepAt.value.set(...boxes.exit); s.uKeepR.value.set(1 / .178, 1 / .070, 1 / .03);
    city.pass.u.uBoardOn.value = on.auth ? 1 : .55 + .25 * Math.sin(this.t * 2.1);

    const book = this.ask.reading();
    this.boxLed.visible = !book;
    this.frame.visible = !book;
    this.torch.visible = !got.torch;
    this.letter.visible = !got.letter;
    this.sticky.visible = !!on.ram && !got.note;
    this.fish.visible = !!this.lifted && !got.fish;
    this.fish.material.uniforms.uSelf.value = this.shining ? 0 : .30;
    this.slot.visible = !!on.ups && !on.ram;
    this.slot.material.uniforms.uOn.value = blink; this.slot.material.uniforms.uLit.value = this.level.pc;
    if (t > (this.nextGauge ?? 0) && on.ups) { this.nextGauge = t + .25; this.paintGauge(); }
    for (const g of this.glowing) if (g.book >= 0) g.mesh.visible = stage.shelf.outs[g.book] >= 0;    // 书抽走了，漆也跟着走
    for (const g of this.trail) g.mesh.visible = !!on.ups && !got.fish && !(this.lifted && g === this.key4gift);
    this.tag.visible = !this.lifted && !book;
    this.caps.visible = this.close === "keys"; this.caps.material.uniforms.uOn.value = .85 * this.level.pc;
    this.typedOn.mesh.visible = !on.watch; this.typedOn.mesh.material.uniforms.uCharge.value *= .55;      // 离得近，亮了会糊
    this.safe.mesh.visible = !book; if (!on.drawer) this.glow([.07, .24, 3.86], 26, [.34, .16, .05], .8);

    // 床上那只：盯着它看，它就装睡；眼睛一挪开，它就睁开。灯串一灭，它干脆睁着，黑里发绿光；她借它盯着你的时候，变成一粉一金。电源一通、你没看着的时候，它就不见了
    this.tone += ((this.staring ? 1 : 0) - this.tone) * (1 - Math.exp(-dt * (this.staring ? 5 : 3)));
    this.gaze(this.tone);
    if (!this.riding && !on.caught) {
      const a = stage.camera.getWorldDirection(V3()).angleTo(DOLL.clone().sub(EYE)), open = !!this.eyed && this.t < this.eyed[1] || got.cells || !this.busy && a > .34 && a < 1;
      if (open) toys.awake = toys.awake > 0 ? Math.max(toys.awake, 1.5) : 2.2; else toys.awake = Math.min(toys.awake, .14);
    }
    if (this.creep) { this.creep.t += dt; stage.wantZoom = lerp(1, this.creep.to, smoothstep(this.creep.t, 0, 9)); }
    if (this.mask.visible) this.loom();
    toys.matOn += ((on.torch ? 0 : this.plea ?? 0) - toys.matOn) * (1 - Math.exp(-dt * 7));
    this.carve(toys.acts.has("plush"));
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
    if (on.cable && !on.auth && this.close === "lock" && Math.abs((this.sensed ?? 0) - this.shine(LOCK)) > .06) { this.sensed = this.shine(LOCK); toys.lock.draw(); }

    // 书架上那颗水晶星星把白光拆成彩虹：紫色外面还有东西
    const hitStar = this.shining === 1 ? smoothstep(this.shine(STAR), .25, .8) : 0;
    this.spread = (this.spread ?? 0) + (hitStar - (this.spread ?? 0)) * (1 - Math.exp(-dt * 7));
    for (const m of [this.rainbow, this.ray]) m.material.uniforms.uOn.value = this.spread;

    // 相机、旋钮、黑屏里的倒影
    this.eye.visible = !!on.snow && !got.camera && !book;
    this.eye.material.uniforms.uOn.value = blink;
    if (this.eye.visible) this.glow(PUT.eye, 60, [.50, .02, .02], blink);
    if (on.login) {
      const want = on.auth && !on.watch && !this.desk.channel ? (blink === 1 ? 1 : -1) : this.bag.includes("whole") && !on.snow && this.desk.channel !== 4 ? (blink === 1 ? 4 : -1) : this.desk.channel;
      if (want !== this.dialed) { this.dialed = want; if (want < 0) { const x = stage.dial.c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, 256, 256); stage.dial.tex.needsUpdate = true; } else stage.dial.draw(want); }
    }
    // 黑屏当镜子：手电关着，她才肯一点点靠过来
    const mirror = on.snow && !on.photo && this.desk.channel === 4 && !this.shining && (this.close === "screen" || this.inView([0, 1.11, .08], .8));
    this.near = clamp((this.near ?? 0) + (mirror ? dt / 3.6 : -dt / .4), 0, 1);
    if (on.snow && !this.pane && !this.busy) this.pane = this.behind();

    // 暖气和玻璃上的雾
    this.heat = clamp(this.heat + ((on.auth && this.degrees >= 26 ? 1 : 0) - this.heat) * (1 - Math.exp(-dt * .9)), 0, 1);
    city.glass.material.uniforms.uMist.value = this.heat < .02 ? 0 : this.heat;
    if (this.heat > .02) stage.holo.group.visible = this.heat < .5;                             // 满屋水汽，投影就散了；不然会挡住玻璃上的字
    if (this.heat > .8 && !on.fog && this.inView([.02, 1.80, -1.25], .9)) this.pass("fog");

    // 密码对了，她就躲进墙里去：隔一会儿钉几下照片。墙角的盆栽跟着抖，墙板的缝里漏出红光
    const inWall = on.code && !on.den;
    if (inWall && !this.busy && !this.next && this.t > (this.nextNail ??= this.t + 2.2)) this.nail();
    this.pulse = Math.max(0, (this.pulse ?? 0) - dt * 3.2);
    this.leak = (this.leak ?? 0) + ((inWall ? (on.heard ? .62 : 0) : on.den && !on.lit ? .30 : 0) - (this.leak ?? 0)) * (1 - Math.exp(-dt * 1.6));
    this.ajar += (this.wantAjar - this.ajar) * (1 - Math.exp(-dt * 2.6));
    if (this.ajar < .002) this.ajar = 0;
    this.seam.visible = this.leak > .01 && !book; this.seam.material.uniforms.uOn.value = this.leak * (.9 + .1 * Math.sin(this.t * 13)) + this.pulse * 1.3;
    for (const m of this.leaves) m.visible = this.ajar > 0 && this.ajar < .98;
    if (this.hole) { this.hole.visible = this.ajar > 0; this.hole.material.uniforms.uOpen.value = this.ajar; }
    this.slide.value = Math.min(1, this.ajar * 1.02) * (NICHE.z1 - NICHE.z0);
    if (this.leak > .02) this.glow([1.58, .95, 3.05], lerp(7, 2.2, this.ajar), [.42, .010, .010], this.leak + this.ajar * .55 + this.pulse * .5);
    if (this.outside > this.t !== !!this.wasOut) { this.wasOut = this.outside > this.t; toys.lock.draw(); }
  }

  /** 骑着机器人的那位：在哪儿停，头上冒什么泡 */
  ride(dt, d) {
    const { on, got, toys } = this, { robot } = toys;
    const where = !this.riding ? null : on.code ? "wall" : on.login && !got.cable ? "stuck" : null;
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
    const u = this.cat.material.uniforms, says = this.tone > .25;
    u.tMap.value = this.faces[+(glad && !says)];
    u.uShine.value = lerp(glad ? 0 : .30 + 1.5 * this.beam * smoothstep(d.dot(at.clone().setY(.2).sub(EYE).normalize()), .955, .99), 2.6, says ? this.tone : 0);
    [u.uHueL, u.uHueR].forEach((h, i) => h.value.set(.40, 1, .66).lerp(V3(...HERS[i]), says ? 1 : 0));
    this.follow(at);

    // 手电接触不良，自己灭了几秒：刚照过的脚印在黑里亮着
    if (!on.taught && !got.fish) {
      const seen = this.trail.filter(g => g.charge > .55 && this.inView(g.p, .95)).length;
      if (!this.shining && on.torch && seen > 1) this.pass("taught");
      else if (this.shining && seen > 2 && !this.busy) { this.pass("taught"); this.later(260, () => { this.sound.tick(); this.short = 4.4; }); }
    }
  }

  // ---- 凑近看哪儿：中心、多宽、多高
  view(what, tall) {
    if (this.inside) return this.den.view(what, tall);
    return {
      ups: [V3(UPS.m[12], UPS.m[13] + .074, UPS.m[14] + (tall ? .02 : 0)), UPS.w * (tall ? .74 : 1), .29], port: [PORT.clone().add(V3(0, .02, tall ? 0 : .06)), tall ? .16 : .34, .19], lock: [this.toys.lock.mesh.position, .105, .20], pc: [tall ? V3(.890, 1.0, -.16) : V3(.955, .985, -.10), .30, .36], door: [DOOR, .40, .24],
      gift: [V3(1.45, .765, 1.70), .34, .30], keys: [V3(tall ? -.079 : -.06, .772, .372), tall ? .200 : .30, .115], drawer: [V3(DRAWER.m[12], DRAWER.m[13] + .01, DRAWER.m[14]), .30, .17], frame: [V3(-.61, 1.19, 5.0), tall ? .46 : .74, .46],
    }[what];
  }
  left(was) { if (was === "screen") this.desk.laid = 0; if (was === "ups") { this.aim = null; this.paintUps(); } if (was === "drawer") { this.aimD = null; this.paintSafe(); } if (was === "quiz") { this.den.hover = null; this.den.paintLock(); } }
  targets() {
    const { on, got, stage } = this, her = this.here && ["neko", stage.neko.mesh, false, uv => stage.neko.a.solid(uv.x, 1 - uv.y) > .4];   // 立绘四周是透明的，点那儿不算点到她
    if (this.inside) return [...this.den.targets(), her].filter(Boolean);
    return [["ups", this.close === "ups" ? this.pad : this.ups.mesh], ["lock", this.toys.lock.mesh], ["rider", this.rider.visible && this.cat], ["rider", this.rider.visible && this.hit, true], ["torch", !got.torch && this.torch], ["box", this.box], ["letter", !got.letter && this.letter], ["key4gift", on.ups && !got.fish && this.key4gift.mesh], ["gift", !this.lifted && !got.fish && this.tag], ["fish", this.fish.visible && this.fish], ["note", this.sticky.visible && this.sticky], ["port", on.ups && this.portHit], ["code", this.codeHit],
      ["frame", this.frame], ["safe", !on.drawer && this.safe.mesh], ["wall", (on.heard || on.den) && this.wallHit], ["edge", !!on.under && !got.key && this.edgeHit], her].filter(Boolean);
  }
  get tiny() { return SMALL; }
  /** 底图里原来有、现在拿走了或者跑掉了的 */
  vanished(k) { return k === "plush" && !!this.riding || k === "camera" && !!this.got.camera; }
  /** 自己会发光的：黑里也看得见、点得到 */
  shines(h) {
    if (this.inside) return !this.black;
    const { on } = this, k = this.kind(h);
    if (k === "key4gift") return !this.shining && this.key4gift.charge > .12;
    if (k === "port") return !!on.login;
    if (["screen", "dial", "keyboard", "edge"].includes(k)) return !!on.ram;
    if (k === "pc") return !!on.ups;
    if (k === "aircon") return !!on.auth;
    if (k === "wall") return this.leak > .1;
    return ["ups", "lock", "rider", "exit", "pad", "tablet", "window", "fish", "neko", "safe"].includes(k) || k === "camera" && !!on.snow;
  }
  aimed(hit) {
    if (this.close === "ups") { this.aim = hit?.name === "ups" ? this.upsAt(hit.uv) : null; if (this.aim !== this.wasAim) { this.wasAim = this.aim; this.paintUps(); } }
    if (this.inside) this.den.aimed(hit);
    if (this.close === "drawer") { const o = hit?.name === "safe" ? this.safeAt(hit.uv) : null; if (o !== this.aimD) { this.aimD = o; this.paintSafe(); } }
    if (this.close === "lock") { const o = hit?.name === "lock" ? this.lockAt(hit.uv) : null; if (o !== this.overKey) { this.overKey = o; this.toys.lock.draw(); } }
  }

  // ---- 点
  tap(hit, dropped) {
    if (this.next) { this.next(); return; }
    if (this.busy) return;
    const { stage, toys, sound, on, got, held, inside } = this, k = hit && (inside ? hit.name.replace(/\d$/, "") : this.kind(hit)), hide = n => toys.bend(n, boxes[n], [() => ({ up: 9 }), Infinity, -1, 0]);
    let { close } = this;
    if (close) { // 正凑近看着什么：点它就是操作它，点别处退回来。坐在屏幕前不算凑得很近，点桌上别的东西直接算数；暗室里挨得近，点别的也直接算数
      const same = inside ? this.den.same(close) : { ups: ["ups"], port: ["port", "rack"], lock: ["lock"], pc: ["pc"], door: ["code", "door"], screen: ["screen", "dial"], gift: ["gift", "key4gift", "fish"], keys: ["keyboard", "note"], drawer: ["safe"], frame: ["frame", "photo", "fairy", "box"] }[close];
      if (!same.includes(k)) { this.away(); if (!inside && close !== "screen" || !hit || k === "dark") { if (dropped) this.hold(null); return; } close = null; }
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
    if (k === "neko") { this.nag(); return; }
    if (inside) { this.den.tap(k, hit); return; }
    const p = hit.point ?? (boxes[hit.k] ? V3(...boxes[hit.k]) : null);

    if (["torch", "letter", "fish"].includes(k)) { this.take(k, p); if (k === "fish") { this.lay(); this.stir("fish"); } return; }
    if (k === "box") { this.uncell(); return; }
    if (k === "ups") { if (close === "ups") this.tapUps(this.upsAt(hit.uv)); else this.lean("ups"); return; }
    if (k === "rack" || k === "port") { if (!close) this.lean(on.ups && (k === "port" || on.login) ? "port" : "ups"); return; }
    if (k === "pc") { if (!close) this.lean("pc"); return; }
    if (k === "rider" || k === "vacuum" && this.riding) { this.nuzzle(); return; }
    if (k === "key4gift" || k === "gift") { if (!this.lifted && !(!this.shining && this.key4gift.charge > .12 && on.ups) && close !== "gift") this.lean("gift"); else this.lift(); return; }
    if (k === "note" || k === "keyboard" && this.sticky.visible) { sound.page(); this.take("note", PUT.note); return; }
    if (k === "screen") { this.tapScreen(hit); return; }
    if (k === "dial") { this.turn(); return; }
    if (k === "lock") { if (close === "lock") this.tapLock(this.lockAt(hit.uv)); else this.lean("lock"); return; }
    if (k === "code" && !close) { this.lean("door"); return; }
    if (k === "code" || k === "door") { sound.knock(); return; }
    if (k === "wall") { if (on.den) this.enter(); else this.rap(); return; }
    if (k === "edge") { sound.snap(); this.take("key", V3(.08, .72, .62)); return; }
    if (k === "safe") { if (close === "drawer") this.tapSafe(this.safeAt(hit.uv)); else this.lean("drawer"); return; }
    if (k === "frame") { if (close !== "frame") this.lean("frame"); else sound.tick(); return; }
    if (k === "aircon") { if (!on.auth) { sound.thud(); return; } this.warmth(this.degrees >= (on.diary ? 30 : 24) ? 16 : this.degrees + 2); sound.beep(1560, .09); toys.breeze = 2.6; sound.sweep(300, 900, 2.2, .05, .4); return; }
    if (k === "plush") { this.pat(); return; }
    if (k === "pillow") { toys.nudge(hit.k); sound.poof(); if (!got.diary && on.peeped) this.take("diary", V3(-1.16, .84, 4.55)); return; }
    if (k === "book") { if (this.shining) this.ask.read(hit.i); else sound.thud(); return; }
    if (k === "star") { toys.nudge("star"); sound.tick(); return; }
    if (k === "camera") { if (on.snow) { this.take("camera", V3(...boxes.camera)); hide("camera"); } else { toys.nudge("camera"); sound.tick(); } return; }
    if (k === "photo") { if (hit.k) toys.nudge(hit.k); sound.click(); if (!close) this.lean("frame"); return; }
    if (DEAD.includes(k) || hit.name !== "toy") { if (hit.k) toys.nudge(hit.k); if (k === "bin") sound.rattle(); else sound.thud(); return; }
    if (k === "keyboard") { if (!this.powered) { sound.key(3); return; } if (close !== "keys" && !on.watch && on.auth) { this.lean("keys"); return; } }
    toys.tap(hit);
    if (k === "pad") this.peek = stage.zoomed;     // 掌机点了会凑近，右上角也得能退回来
  }

  /** 拿着一样东西去点另一样。用上了返回 true */
  use(item, k, hit) {
    const { on, got } = this;
    if (item === "whole" && k === "neko" && !on.snow) { this.doubt(); return true; }
    if (this.inside) return this.den.use(item, k, hit);
    if (item === "fish" && (k === "rider" || k === "vacuum" && this.riding)) this.trade();
    else if (item === "ram" && k === "pc") this.insert();
    else if (item === "cable" && ["port", "rack", "ups"].includes(k)) this.plug();
    else if (["letter", "whole"].includes(item) && k === "screen" && this.desk.channel === 4 && on.login && !on.snow) { if (this.close !== "screen") this.lean("screen"); this.desk.lay(item === "whole" ? 1 : 2); this.sound.page(); }
    else if (item === "camera" && hit && k !== "dial") this.shoot(k);
    else if (item === "photo" && ["frame", "photo", "fairy", "box"].includes(k)) this.hang();
    else if (item === "torch" && k === "box" && got.cells) this.giveBack();
    else return false;
    return true;
  }
  /** 点物品栏里的一样 */
  choose(k) {
    if (this.next) { this.next(); return; }
    if (this.busy) return;
    const { sound, held, on } = this, pair = [held, k].sort().join("+");
    if (pair === "cells+torch") { this.drop("cells"); this.held = null; this.lamp = 1; this.pass("torch"); this.fill("torch"); sound.snap(); this.stir("torch"); return; }   // 装电池，谁先谁后都行
    if (pair === "star+torch") { this.drop("star"); this.held = null; this.lamp = this.inside ? 0 : 2; this.pass("star"); this.fill("torch"); sound.chime(1.3); this.stir("star"); return; }
    if (pair === "diary+key") { this.drop("key"); this.held = "diary"; this.pass("diary"); this.fill("diary"); sound.snap(); this.read(); this.stir("diary", 2600); return; }
    if (pair === "half+letter") { // 两截一起换成一张：中途离开也不会少了哪半
      this.bag = this.bag.filter(b => b !== "half" && b !== "letter"); this.got.whole = true; this.bag.push("whole"); this.held = "whole"; this.save(); this.fill("whole"); sound.page(); sound.chime(.7);
      this.unfold(...this.paperOf("whole")); return;
    }
    if (k === "torch") { this.held = "torch"; this.flick(); this.fill(); if (!on.torch) this.refuse(); return; }
    sound.click();
    if (k === "diary") { this.held = k; this.fill(); if (on.diary) this.read(); else { this.unfold(`<article class="book"><img src="${this.picture("diary")}" alt=""></article>`, () => sound.rattle()); sound.rattle(); } return; }
    if (["letter", "note", "half", "whole"].includes(k)) { this.held = k; this.fill(); this.unfold(...this.paperOf(k)); return; }
    if (k === "print" || k === "photo") { this.held = held === k ? null : k; this.fill(); if (this.held) this.unfold(`<article class="snap"><img src="${k === "print" ? this.den.zoom(6) : this.picture("photo")}" alt=""></article>`); return; }
    this.hold(held === k ? null : k);
  }
  typed(e) {
    const k = e.key;
    if (this.close === "screen" && this.desk.key(e)) return true;
    if (this.close === "screen" && this.on.login && /^Arrow(Left|Right)$/.test(k)) { this.turn(k === "ArrowRight" ? 1 : -1); return true; }
    if (this.close === "lock" && this.on.auth && !this.on.code && (/^\d$/.test(k) || k === "Backspace")) { this.tapLock(k === "Backspace" ? "删" : k); return true; }
    if (this.close === "lock" && this.on.cable && !this.on.auth && k === "Enter") { this.tapLock("rec"); return true; }
    if (this.close === "ups" && k === "Enter") { this.tapUps("go"); return true; }
    if (this.close === "quiz" && (/^[a-z]$/i.test(k) || k === "Backspace")) { this.den.key(k === "Backspace" ? "删" : k.toUpperCase()); return true; }
    if (this.close === "enl" && /^Arrow(Left|Right)$/.test(k)) { this.den.twist(k === "ArrowRight" ? 1 : -1); return true; }
    if (this.paper.classList.contains("on") && this.flipPaper && /^Arrow(Left|Right)$/.test(k)) { this.flipPaper(e); return true; }
    return false;
  }
  paperOf(k) {
    if (k !== "note") {
      const [front, back, ratio] = (this.sheets ??= {})[k] ??= this.printed(k);
      return [`<article class="letter two" style="--ratio: ${ratio}"><div class="front"><img src="${front}" alt=""></div><div class="back">${back ? `<img src="${back}" alt="">` : ""}</div></article>`, !!back];
    }
    const paw = (x, y) => `<g transform="translate(${x} ${y}) scale(.62)"><ellipse cy="3" rx="13" ry="10"/><ellipse cx="-15" cy="-11" rx="4.8" ry="6.2"/><ellipse cx="-6" cy="-19" rx="5" ry="6.6"/><ellipse cx="6" cy="-19" rx="5" ry="6.6"/><ellipse cx="15" cy="-11" rx="4.8" ry="6.2"/></g>`;
    const book = (x, at) => `<rect x="${x}" y="24" width="38" height="152" rx="3"/>${[1, 2, 3].map(i => `<path d="M${x} ${24 + i * 38}h38"/>`).join("")}${paw(x + 19, 24 + (at - .5) * 38 + 4)}`;
    const less = x => `<path d="M${x + 14} 86l-13 14 13 14"/>`;
    const faded = this.shining ? 0 : (performance.now() - (this.dimmed ?? -1e9)) / 1000;              // 合着的时候被照过也算：夜光已经褪了几秒，接着往下褪
    return [`<article class="sticky${faded < EMBER ? " hot" : ""}" style="--faded: ${-faded.toFixed(2)}s"><svg class="moon" viewBox="0 0 40 40"><path d="M27 5a16 16 0 1 0 8 22A14 14 0 0 1 27 5z"/></svg><svg class="ghost" viewBox="0 0 300 200">${book(18, 2)}${less(66)}${book(92, 4)}${less(140)}${book(166, 1)}${less(214)}${book(240, 1)}</svg></article>`, false];
  }
  /** 信的正面、背面，和正面的宽高比。半封信只有半张纸宽；她那半张背面没有东西 */
  printed(k) {
    const front = Art.letter({ letter: "right", half: "left", whole: "both" }[k]), { snow } = this.desk, back = { letter: Art.crop(snow[2], Art.RAG), whole: snow[1] }[k];
    return [front.toDataURL(), back?.toDataURL() ?? "", (front.width / front.height).toFixed(3)];
  }
  /** 翻日记：点右半边往后，点左半边往前，翻完就合上 */
  read(i = 0) {
    const page = n => { const [day, text] = LINES.diary[n]; return `<article class="diary"><h3>${day}</h3><p>${text}</p><footer>${LINES.diary.map((_, j) => `<i${j === n ? ' class="on"' : ""}></i>`).join("")}</footer></article>`; };
    let at = i;
    this.unfold(page(at), e => {
      const a = this.paper.firstElementChild.getBoundingClientRect(), back = e.key ? e.key === "ArrowLeft" : e.clientX < a.left + a.width * .33;
      const to = at + (back ? -1 : 1);
      if (to < 0) return;
      if (to >= LINES.diary.length) { this.fold(); return; }
      at = to; this.paper.innerHTML = page(at); this.sound.page();
    });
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
    this.later(1700, () => { if (this.close === "ups") this.away(); this.leaving = true; this.stir("ups", 200); });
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

  // ---- 玩偶：她还没露面的时候，借它看着人。它从来不说话
  get doll() {
    if (this.on.caught) return null;
    if (this.inside) return this.den.perch;
    if (this.riding) return this.toys.robot.group.visible && this.toys.robot.at ? this.toys.robot.at.clone().setY(.44) : null;
    return DOLL;
  }
  /** 它动了，就把房间模型里属于它的那几块三角形收掉。不然露出来的墙和枕头还照着它原来的位置算亮度，会留一圈影子 */
  carve(on) {
    if (on === !!this.carved) return;
    this.carved = on;
    const g = this.stage.meshes.back.geometry;
    if (on) this.pare();
    g.setIndex(on ? this.hollow : this.solid);
  }
  pare() {
    if (this.hollow) return;
    const g = this.stage.meshes.back.geometry, p = g.attributes.position, ix = g.index.array, m = this.stage.meshes.back.matrixWorld, up = [...Array(p.count).keys()], find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, at = new Map(), size = new Map(), pts = up.map(i => V3().fromBufferAttribute(p, i).applyMatrix4(m));
    pts.forEach((v, i) => { const k = v.toArray().map(n => n.toFixed(4)).join(); if (at.has(k)) up[find(i)] = find(at.get(k)); else at.set(k, i); });          // 连在一起的算一块
    for (let i = 0; i < ix.length; i += 3) { up[find(ix[i])] = find(ix[i + 1]); up[find(ix[i + 2])] = find(ix[i + 1]); }
    pts.forEach((v, i) => { const r = find(i); size.set(r, (size.get(r) ?? new THREE.Box3()).expandByPoint(v)); });
    const [x, y, z, a, b, c] = boxes.plush, room = new THREE.Box3(V3(x - a - .05, y - b - .02, z - c - .02), V3(x + a + .02, y + b + .02, z + c + .02)), own = new Set([...size].filter(([, q]) => room.containsBox(q)).map(([r]) => r));
    this.solid = g.index;
    this.hollow = new THREE.BufferAttribute(ix.filter((_, i) => !own.has(find(ix[i - i % 3]))), 1);
  }
  /** 歪头：一点点歪过去，停在那儿 */
  cock(to, sec = 1.1) {
    if (this.calm) return;
    const from = this.cocked ?? 0;
    this.cocked = to;
    this.toys.bend("plush", boxes.plush, [q => ({ turn: lerp(from, to, smoothstep(q, 0, sec)) }), to ? Infinity : sec + .3, -1, 0]);
  }
  /** 灯一灭，门口的地垫亮起三个字；镜头自己转向床头，玩偶睁开眼，慢慢推过去。从头到尾没人说话。点一下就往下走 */
  async intro() {
    const { stage, sound, toys } = this, tune = [659.3, 784, 880, 1046.5, 987.8, 784, 659.3, 587.3];
    this.busy = true;
    await rest(1300);
    if (this.gone) return;
    stage.lean(boxes.doormat, innerWidth < innerHeight ? 1.7 : 2.5);
    await this.beat(900);
    if (this.gone) return;
    toys.mat.say(LINES.leave, 230, "#ff3a52"); sound.glide(74, 62, 48, 1.8, .20, "sine");
    for (const k of [.9, .1, 1]) { toys.matOn = k; sound.tick(); await rest(90); }
    this.plea = 1;
    await this.beat(1900);
    if (this.gone) return;
    this.plea = 0;
    stage.lean([DOLL.x, DOLL.y - .13, DOLL.z], 1);
    await this.beat(1600);
    if (this.gone) return;
    this.stare(60, 1.3);                                  // 先是绿的，再慢慢变成一粉一金
    if (!this.calm) { this.creep = { t: 0, to: innerWidth < innerHeight ? 2.5 : 3.0 }; tune.forEach((f, i) => this.later(500 + i * 1000, () => this.creep && sound.music(f / 2))); }      // 八音盒，和暗室里那段一样
    this.later(2700, () => this.creep && this.cock(.13));
    this.later(4600, () => this.creep && this.cock(-.15));
    await this.beat(6500);
    this.creep = null;
    if (this.gone) return;
    await this.pounce();
    if (this.gone) return;
    this.begin();
    this.busy = false;
  }
  /** 开场演完是什么样：它又在床上睡着了，像什么都没发生过；地垫上的字留着，等手电亮了再灭。看过开场的人直接从这儿开始 */
  begin() {
    this.toys.mat.say(LINES.leave, 230, "#ff3a52"); this.plea = .7;
    this.stage.unzoom(); this.stage.look.face(3.36, -.09);
  }
  /** 灯一闪，它贴到了脸前，脖子上挂着大门钥匙：先是两只眼睛，再是脸。灯又一闪，人家好好地躺在床上 */
  async pounce() {
    const { sound, stage, mask } = this, u = mask.material.uniforms;
    if (this.calm || !u.tMap.value) { this.eyed = null; this.cock(0); await this.beat(900); return; }
    this.dip = 60; sound.tick();
    await rest(420);
    if (this.gone) return;
    this.eyed = null; this.cock(0, .1);
    stage.zoom = stage.wantZoom = 1;
    mask.visible = true; this.lunge = null;
    u.uFace.value = 0; u.uEyes.value = 1; u.uLid.value = 1;
    await rest(700);
    if (this.gone) return;
    sound.snap(); sound.thud(); sound.glide(74, 62, 48, 1.8, .22, "sine");
    this.lunge = this.t; u.uFace.value = 1;
    this.later(620, () => sound.whisper(0));              // 贴着脸喘了口气
    await this.beat(2400);
    if (this.gone) return;
    sound.tick(); u.uFace.value = 0;
    await rest(420);
    for (let t0 = this.t; this.t - t0 < .16 && !this.gone;) { u.uLid.value = 1 - (this.t - t0) / .16; await rest(16); }
    mask.visible = false;
    await rest(320);
    this.lunge = null; this.dip = 0;
    sound.tick();
    await rest(500);
  }
  /** 贴着镜头：不管镜头朝哪儿、放多大，它都占满大半个画面 */
  loom() {
    const { camera } = this.stage, m = this.mask, P = camera.projectionMatrix.elements, D = .5, q = this.lunge ? this.t - this.lunge : 0, near = this.lunge ? lerp(.80, 1, smoothstep(q, 0, .11)) + Math.min(.10, q * .024) : .74;
    const f = camera.getWorldDirection(V3()), ray = V3(0, 0, .5).unproject(camera).sub(camera.position).normalize(), size = Math.min(2 * D / P[5] * .96, 2 * D / P[0] * 1.16) * near;
    m.position.copy(camera.position).addScaledVector(ray, D / ray.dot(f));
    m.quaternion.copy(camera.quaternion);
    m.scale.setScalar(size);
    m.rotateZ(.10 * smoothstep(q, .2, 2.6) + (q ? .012 * Math.sin(q * 2.1) : 0));
    m.translateX(.048 * size); m.translateY(-.035 * size);
    m.updateMatrixWorld();
  }
  /** 戳床上那只。它不出声，睁开眼，慢慢歪过头来看你 */
  pat() {
    if (this.on.caught) { this.toys.nudge("plush"); this.sound.purr(); return; }       // 她已经自己出来了，这儿只是个玩偶
    const n = this.pats = (this.pats ?? 0) + 1;
    this.sound.pad(); this.stare(2.4);
    this.cock(n % 2 ? .14 : -.14, .7);
    this.later(2400, () => { if (n === this.pats && !this.riding) this.cock(0, .9); });
  }
  /** 她自己出来以后，玩偶回到床上，真的只是个玩偶了 */
  lieDown() {
    const { toys } = this, act = toys.acts.get("plush");
    this.leaving = this.riding = false;
    if (act) act.dur = 0;
    toys.awake = 0;
    Object.assign(toys.robot, { on: false, hold: false, pace: undefined, s: 0, v: 0 });
    this.hum(false);
  }

  // ---- 三、骑着机器人的玩偶：跟着夜光脚印找小鱼干，换回内存条
  depart() {
    const { toys } = this;
    if (!this.stage.shared.tHid.value && this.t < (this.waitUntil ??= this.t + 8)) return;   // 它背后的样子还没下完，等一会儿；一直下不来也得让它走，不然就卡在这一步了
    this.leaving = false;
    this.riding = true; this.cocked = 0;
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
    if (!got.ram) { this.fleeing = this.t + 1.6; return; }
    this.glad = this.t + 1.6;
    this.later(1700, () => this.stare(2.2));                // 笑眯眯的，过一会儿又睁开眼
  }
  /** 礼物盒要关了灯才能拆：吊牌上写着。黑里那只发光的爪印按得开它 */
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
    this.desk.mirror = this.behind(true); this.desk.glint = this.glint;
    await rest(650);
    if (this.gone) return;
    this.stage.monitor.cut = false;
    this.desk.boot();
    this.lean("screen");
    this.busy = false;
    this.stir("ram", 1500);
  }
  /** 黑屏里映出来的身后，左右是反的。her：她就站在那儿 */
  behind(her) {
    const s = this.stage.shared, T = s.uTorch.value.clone(), g = s.uGloom.value.clone();
    s.uTorch.value.w = 0; s.uGloom.value.set(.034, .032, .064);
    const shot = this.stage.snapshot(Math.PI, -.40, true), c = canvas(1280, 540), x = c.getContext("2d");
    s.uTorch.value.copy(T); s.uGloom.value.copy(g);
    x.translate(1280, 0); x.scale(-1, 1);
    brighter(x, 1.35, shot, 0, 300, 1200, 506, 0, 0, 1280, 540);
    if (her && this.shade) { x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this.shade, 640, 66, 372, 708); }     // 她的两只眼睛颜色不同，不能跟着翻过来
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
    sound.snap(); this.toys.busy = stage.props.rush = 1;
    const t0 = this.t;
    for (let i = 0; i < 24; i++) { this.cord.position.x = .10 * (1 - smoothstep(this.t - t0, 0, .28)); await rest(16); }
    this.cord.position.x = 0;
    sound.click(); sound.data();
    await rest(1100);
    if (this.gone) return;
    sound.beep(660, .09); this.later(150, () => sound.beep(990, .09));   // 门锁那边“嘀”了一声
    this.rec = []; this.toys.lock.draw();
    this.stir("cable", 1400);
    this.away();
    this.face(LOCK.clone().add(V3(-.2, .1, 0)));
    this.busy = false;
  }

  // ---- 六、门锁停过电，要先校时：手电照着是实的，没照是空的，按一下记一个
  record() {
    const { sound, toys } = this;
    if ((this.rec ??= []).length > 4 || this.checking) return;
    const lit = +(this.shine(LOCK) > .10);
    this.rec.push(lit); sound.beep(lit ? 988 : 494, .05); toys.lock.draw();
    if (this.rec.length < 5) return;
    this.checking = true;
    if (this.rec.reduce((s, b, j) => s + b * BITS[j], 0) !== this.hour) {
      this.later(420, () => { this.wrong = true; sound.buzz(); toys.lock.draw(); this.later(560, () => { this.wrong = this.checking = false; this.rec = []; toys.lock.draw(); }); });
      return;
    }
    this.busy = true;
    this.later(420, () => { this.checking = false; this.pass("auth"); sound.chime(1); toys.lock.draw(); });
    this.later(1100, () => {
      this.away(); this.stage.look.face(0);
      this.later(500, () => { this.want.net = 1; this.stage.neonOn = true; this.stage.props.says = null; this.stage.props.tick(); this.warmth(16); this.board(); sound.sweep(120, 1400, 1.4, .14, .8); this.busy = false; this.stir("auth", 1100); });
    });
  }

  // ---- 门锁
  lockAt(uv) {
    const { on } = this, x = uv.x * 270, y = (1 - uv.y) * 450;
    if (on.cable && !on.auth) return y > 338 && y < 432 ? "rec" : null;
    if (on.code) return "paw";
    if (!on.auth || y < 160) return null;
    return ["1", "2", "3", "4", "5", "6", "7", "8", "9", null, "0", "删"][Math.floor((y - 160) / 72) * 3 + Math.min(2, Math.floor(x / 90))] ?? null;
  }
  tapLock(k) {
    const { sound, toys, on } = this;
    if (k === "rec") { this.record(); return; }
    if (k === "paw") { this.denied = this.t + 1.7; sound.buzz(); toys.lock.draw(); this.later(1750, () => toys.lock.draw()); return; }
    if (on.cable && !on.auth) return;
    if (!on.auth || on.code) { sound.buzz(); return; }
    if (k === null) return;
    sound.beep(740 + (+k || 0) * 40, .05);
    this.punch(k);
  }
  punch(k) {
    const { sound, toys } = this;
    if (this.checking) { this.early.push(k); return; }      // 正在核对，先记着，核对完接着填
    if (k === "删") this.code = this.code.slice(0, -1); else this.code += k;
    toys.lock.draw();
    if (this.code.length < 3) return;
    this.checking = true;
    this.later(420, () => {
      this.checking = false;
      if (this.code === CODE) { this.pass("code"); sound.chime(1); toys.lock.draw(); this.later(900, () => { sound.buzz(); this.board(); }); this.nextNail = this.t + 3.2; return; }
      this.code = "";
      sound.buzz();
      this.wrong = true; toys.lock.draw();
      this.later(500, () => { this.wrong = false; toys.lock.draw(); });
      for (const q of this.early.splice(0)) this.punch(q);
    });
  }
  paintLock(c, w, h) {
    const { on } = this, ask = on.cable && !on.auth, out = this.outside > this.t && this.hall, ink = ask ? "#ffb45a" : on.code ? "#ff8fd0" : "#ff4a5a";
    c.fillStyle = this.wrong ? "#7a0414" : ask ? "#201004" : on.code ? "#200616" : "#24030a"; c.fillRect(0, 0, w, h);
    c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = c.strokeStyle = ink; c.lineCap = "round";
    if (out) { // 有人敲门：门外的镜头自己打开了。走廊里一个人也没有
      const im = this.hall, k = Math.max(w / im.width, 360 / im.height); c.save(); c.beginPath(); c.rect(0, 0, w, 360); c.clip(); c.drawImage(im, (w - im.width * k) / 2, (360 - im.height * k) / 2, im.width * k, im.height * k); c.restore();
      c.fillStyle = "#04100e"; c.fillRect(0, 360, w, 90); c.fillStyle = "#9fe8d4"; c.font = `46px ${FONT}`; c.fillText("门外没有人", w / 2, 407);
      return;
    }
    if (ask) { // 几点停的电？
      c.font = `46px ${FONT}`; c.fillText("校时", w / 2, 46); c.font = `44px ${FONT}`; c.fillStyle = "#ffe0b0"; c.fillText("停电时是几点", w / 2, 110);
      for (let i = 0; i < 5; i++) {
        const x = 39 + i * 48, b = this.rec?.[i], now = (this.rec?.length ?? 0) === i;
        c.strokeStyle = c.fillStyle = b === undefined && !now ? "#7a5220" : ink; c.lineWidth = 5; c.beginPath(); c.arc(x, 186, 17, 0, 7); c.stroke();
        if (b) { c.beginPath(); c.arc(x, 186, 10, 0, 7); c.fill(); }
        if (now) { c.beginPath(); c.moveTo(x, 214); c.lineTo(x - 10, 231); c.lineTo(x + 10, 231); c.fill(); }
      }
      const lit = (this.sensed ?? 0) > .10;                                                      // 感光的小窗：照着它就亮
      c.strokeStyle = ink; c.lineWidth = 6; c.beginPath(); c.arc(w / 2, 286, 27, 0, 7); c.stroke();
      if (lit) { c.fillStyle = "#fff0c8"; c.beginPath(); c.arc(w / 2, 286, 18, 0, 7); c.fill(); c.strokeStyle = "#ffe0a0"; c.lineWidth = 5; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * 37, 286 + Math.sin(a) * 37); c.lineTo(w / 2 + Math.cos(a) * 47, 286 + Math.sin(a) * 47); c.stroke(); } }
      c.fillStyle = this.overKey === "rec" ? "#b56a18" : "#6a3c0c"; c.beginPath(); c.roundRect(35, 346, 200, 78, 14); c.fill(); c.fillStyle = "#ffe9c8"; c.font = `50px ${FONT}`; c.fillText("记下", w / 2, 387);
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
      const no = this.denied > this.t;
      c.font = `${no ? 34 : 46}px ${FONT}`; c.fillStyle = no ? "#ff5a6e" : MINT; c.fillText(no ? LINES.paw : "密码正确", w / 2, 112);
      c.fillStyle = "#12020c"; c.beginPath(); c.roundRect(28, 158, 214, 234, 34); c.fill();
      c.fillStyle = no ? "#ff3b4e" : ink; c.shadowColor = c.fillStyle; c.shadowBlur = 26; Art.paw(c, w / 2, 292, 52); c.shadowBlur = 0;
      c.fillStyle = ink; c.font = `38px ${FONT}`; c.fillText("请按爪印", w / 2, 424);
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

  // ---- 床底下的抽屉：第几天
  safeAt(uv) { const x = uv.x * 810, i = Math.floor((x - 172) / 156); return i >= 0 && i < 3 ? i + (uv.y > .5 ? 0 : 3) : null; }
  tapSafe(k) {
    if (k === null || this.on.drawer || this.busy) return;
    const i = k % 3; this.dials[i] = (this.dials[i] + (k < 3 ? 1 : 9)) % 10;
    this.sound.tick(); this.paintSafe();
    if (this.dials.join("") !== String(this.day).padStart(3, "0")) return;
    this.busy = true;
    this.later(420, () => { this.sound.snap(); this.sound.slide(); });
    this.later(900, () => {
      this.busy = false; this.on.drawer = true;
      this.away();
      this.take("star", V3(...DRAWER.m.slice(12, 15)));
      this.unfold(`<article class="card"><img src="${this.picture("star")}" alt=""><p>${LINES.card[0]}</p><p>${LINES.card[1]}</p></article>`);
      this.stir("drawer", 3200);
    });
  }
  paintSafe() {
    this.safe.paint((c, w, h) => {
      c.fillStyle = "#1a0f08"; c.fillRect(0, 0, w, h); c.strokeStyle = "#8a5a24"; c.lineWidth = 9; c.strokeRect(8, 8, w - 16, h - 16);
      c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#ffbf70"; c.font = `104px ${FONT}`; c.fillText("第", 96, h / 2 + 4); c.fillText("天", w - 96, h / 2 + 4);
      this.dials.forEach((d, i) => {
        const x = 172 + i * 156, up = this.aimD === i, down = this.aimD === i + 3;
        c.fillStyle = "#3a2210"; c.beginPath(); c.roundRect(x + 8, 34, 140, h - 68, 16); c.fill();
        c.fillStyle = "#ffe6c0"; c.font = `132px ${FONT}`; c.fillText(d, x + 78, h / 2 + 5);
        for (const [on, y, s] of [[up, 58, -1], [down, h - 58, 1]]) { c.fillStyle = on ? "#fff" : "#b87a38"; c.beginPath(); c.moveTo(x + 78, y + 13 * s); c.lineTo(x + 56, y - 9 * s); c.lineTo(x + 100, y - 9 * s); c.fill(); }
      });
    });
  }

  // ---- 暖气：空调上的度数。够热了，玻璃就起雾
  warmth(n) { this.degrees = n; this.on.warm = n; this.toys.air.say(n, 128, n >= 26 ? "#ffa860" : n >= 20 ? "#ffd9a0" : "#9fd8ff"); this.toys.air.fade(1); }

  // ---- 墙里的敲门声
  /** 她在墙里钉照片：三下。门锁以为有人敲门，把门外的镜头打开了 */
  nail() {
    this.nextNail = this.t + (this.on.heard ? 7 + Math.random() * 3 : 5.2);
    if ((this.nails = (this.nails ?? 0) + 1) < 3) this.later(260, () => { this.outside = this.t + 5; });
    if (!this.on.heard && this.nails > 1 && (!this.close || ["lock", "door"].includes(this.close)) && !this.paper.classList.contains("on") && !this.ask.reading() && !this.stage.look.held) { this.listen(); return; }
    for (const i of [0, 1, 2]) this.later(i * 430, () => { if (this.on.den) return; this.sound.rap(); this.pulse = 1; this.toys.nudge("plant"); });
  }
  /** 走廊里没人，敲的是屋里的墙：镜头自己转过去，敲一下，墙上就亮出一回，三下亮出一整道门 */
  async listen() {
    this.busy = true;
    if (this.close) this.away();
    this.hold(null);
    this.face([NICHE.x, 1.02, 2.94]);
    await rest(1100);
    if (this.gone) return;
    this.pass("heard");
    for (const k of [.30, .60, 1]) {
      this.sound.rap(); this.leak = k; this.pulse = .5 + k * .8; this.toys.nudge("plant");
      await rest(620);
      if (this.gone) return;
    }
    this.busy = false;
  }
  /** 敲墙板：两下，停一停，三下 */
  rap() {
    const now = performance.now(), list = this.raps ??= [];
    this.sound.rap(); this.pulse = .8; this.nextNail = this.t + 5;
    try { navigator.vibrate?.(30); } catch { /* 不让震就算了 */ }
    list.push(now);
    clearTimeout(this.listening);
    this.jobs.add(this.listening = setTimeout(() => {
      this.raps = [];
      const gap = list.slice(1).map((v, i) => v - list[i]), rest = gap.filter((_, i) => i !== 1);
      if (list.length === 5 && gap[1] > Math.max(...rest) * 1.45 && this.on.fog) this.welcome();          // 没在玻璃上看见过这个节奏，敲对了也是碰巧
    }, 1150));
  }
  async welcome() {
    const { sound } = this;
    this.busy = true;
    this.leak = 1;
    const wall = V3(NICHE.x, 1.40, 3.08);                // 她在墙后面
    await this.speak(LINES.knock[0], wall);
    if (this.gone) return;
    sound.snap(); sound.creak();
    this.pass("den"); this.wantAjar = 1;
    this.face([NICHE.x, 1.05, 3.08]);
    await rest(1300);
    await this.speak(LINES.knock[1], wall);
    this.busy = false;
  }
  /** 走进暗室 */
  async enter(back) {
    if (this.entering) return;
    this.entering = this.busy = true;
    try { await this.den.load(); } catch { this.entering = this.busy = false; this.refuse(); return; }
    if (this.gone) return;
    this.portal();
    if (!back) { this.stage.lean([NICHE.x, 1.05, 3.08], 3.4); this.sound.sweep(200, 700, .7, .08, .8); await rest(380); }
    this.den.settle();
    await this.cross(this.den.scene, 0, -.10, () => { if (this.here) this.hide(); });
    this.ui.dataset.room = "den";
    this.entering = this.busy = false;
    if (this.on.caught && !this.on.free) { this.den.want.set(0, 0, 0); this.den.lamps.value.set(0, 0, 0); await this.show("yanside"); this.stage.look.face(Math.PI, -.04); return; }
    this.sound.thud(); this.later(260, () => this.sound.click());
    this.stir("enter", 1300);                               // 门边的凳子上，有人在看
  }
  async leaveRoom() {
    if (this.busy) return;
    this.busy = true;
    this.sound.creak();
    if (this.bag.includes("paper")) { this.den.sheet = null; this.drop("paper"); }
    await this.cross(null, INTO, -.06, () => { if (this.on.caught) this.lieDown(); return this.on.free && !this.on.snow ? this.show("yandoor") : null; });
    this.ui.dataset.room = "";
    this.busy = false;
    if (this.on.free && !this.on.snow) this.later(500, () => { this.face(V3(1.02, 1.12, 3.36)); this.later(1100, () => this.nag()); });
  }

  // ---- 她挡在门口
  nag() { if (this.on.snow) return; const { guard } = LINES, i = this.nags = (this.nags ?? -1) + 1; this.voice(this.inside ? LINES.caught[4] : guard[i % guard.length]); }
  /** 把拼好的信给她看：她不信 */
  async doubt() { this.busy = true; this.hold(null); this.sound.page(); await this.speak(LINES.doubt); this.busy = false; }

  // ---- 电脑里出了什么事
  said(what, more) {
    if (this.gone) return;
    const { sound, on } = this;
    if (what === "click") sound.key(3);
    else if (what === "key") sound.key(Math.floor(Math.random() * 40));
    else if (what === "wrong") sound.buzz();
    else if (what === "login") { this.pass("login"); if (this.bag.includes("note")) this.drop("note"); sound.chime(1); this.later(1400, () => { if (!this.got.cable) sound.rattle(); }); this.stir("login", 700); }
    else if (what === "watch") { this.pass("watch"); this.desk.tuned = performance.now(); sound.chime(1); this.stir("watch", 1200); }
    else if (what === "feed") { if (more === 1) on.peeped = true; if (more === 3) on.under = true; this.save(); }          // 镜头里看见了，那儿的东西才拿得到
    else if (what === "half") sound.thud();                 // 只有半截，只看得见一只猫
    else if (what === "snow") this.proven();
    else if (what === "file" && more !== "备忘.txt") sound.glide(120, 96, 60, 1.6, .16, "sine");
  }
  /** 04 频道上出来了：一个人，一只猫 */
  async proven() {
    this.busy = true; this.sound.chime(.7);
    await rest(1500);
    if (this.gone) return;
    this.pass("snow"); this.bag = this.bag.filter(k => k !== "whole"); this.hold(null); this.fill(); this.save(); this.board();
    this.desk.laid = 0; this.pane = this.behind();
    this.sound.sweep(900, 60, .8, .14, .7, "lowpass");
    await rest(700);
    await this.speak(LINES.truth.slice(0, 2));
    if (this.gone) return;
    this.hide();                                            // 她离开了门口
    await this.speak([...LINES.truth.slice(2), LINES.pose]);
    this.on.told = true; this.save();
    this.busy = false;
  }
  tapScreen(hit) {
    if (!this.on.ram) { this.sound.thud(); return; }
    if (this.close !== "screen") { this.lean("screen"); return; }
    if (this.desk.channel === 4 && this.desk.laid) { this.desk.lay(); this.sound.page(); return; }
    if (hit.uv) this.desk.tap(hit.uv);
  }
  /** 拧旋钮换台 */
  turn(step = 1) {
    if (!this.on.login) { this.sound.tick(); return; }
    this.desk.turn((this.desk.channel + step + 5) % 5);
    this.row(this.desk.channel);
    this.stage.dial.to += step * Math.PI / 6; this.dialed = null;
    this.stage.monitor.glitch = this.calm ? 0 : .5;
    this.sound.tick();
  }
  /** 雪花解开以后，黑屏是一面镜子：先只有空屋子，手电关着，她才慢慢从背后靠过来 */
  glass(c, W, H) {
    c.fillStyle = "#020106"; c.fillRect(0, 0, W, H);
    const k = smoothstep(this.near ?? 0, .22, .92), im = this.pairs;
    if (this.pane) { c.globalAlpha = (this.shining ? .22 : 1) * (1 - .45 * k); c.drawImage(this.pane, 0, 0, W, H); c.globalAlpha = 1; }
    if (k > 0 && im) { const h = W * im.height / im.width; c.globalAlpha = k; c.drawImage(im, 0, -h * .105, W, h); c.globalAlpha = 1; }        // 她那张是透明底的，背后还是这间屋子
    if (!this.shining) return;
    const g = c.createRadialGradient(W * .37, H * .62, 0, W * .37, H * .62, H * 1.15), q = this.shining === 2 ? "190 150 255" : "255 246 226";
    for (const [p, a] of [[0, 1], [.18, .92], [.5, .34], [1, 0]]) g.addColorStop(p, `rgb(${q} / ${a})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  // ---- 合照
  shoot(k) {
    const { sound, on } = this, mirror = k === "screen" && this.desk.channel === 4 && on.snow, lit = this.shining;
    this.busy = true;
    sound.beep(1320, .05); this.later(200, () => sound.beep(1320, .05));
    this.later(420, () => {
      const c = canvas(800, 600), x = c.getContext("2d"), good = mirror && !lit && this.near > .86 && this.duo;
      if (mirror) {
        if (good) snap(x, this.duo); else brighter(x, 1.5, this.behind(), 330, 0, 720, 540, 0, 0, 800, 600);
        if (!good && lit) { // 开着手电拍镜子：只有一片白
          const g = x.createRadialGradient(150, 470, 0, 150, 470, 760);
          g.addColorStop(0, "#fffdf4"); g.addColorStop(.55, "rgb(255 250 235 / .75)"); g.addColorStop(1, "rgb(255 250 235 / 0)");
          x.fillStyle = g; x.fillRect(0, 0, 800, 600);
        }
      } else { const L = this.stage.look, u = this.stage.shared.uGloom.value, g = u.clone(); u.set(.55, .56, .64); x.drawImage(this.stage.snapshot(L.heading, L.tilt), 0, 0, 800, 600); u.copy(g); }
      sound.shutter();
      this.flash = 1;
      if (good) { // 相机换成照片，同一刻
        this.keep = c; this.bag = this.bag.filter(b => b !== "camera"); this.pass("photo"); this.take("photo", V3(0, 1.11, .08)); this.hold(null);
        sound.purr(); this.later(1100, () => this.voice(LINES.shot)); this.busy = false; return;
      }
      this.busy = false;
      this.ask.photo(c);
      this.later(700, () => this.voice(mirror && lit ? LINES.glare : LINES.alone));
    });
  }
  /** 合照夹进床头的大相框 */
  pin() {
    const u = this.frame.material.uniforms.tMap, t = texOf(Art.frame(this.duo), true);
    t.premultiplyAlpha = true;
    u.value.dispose(); u.value = t;
  }

  // ---- 最后：照片夹上去，把光还回去
  hang() {
    if (this.duo) this.pin();
    this.drop("photo"); this.pass("hung");
    this.sound.snap();
    if (this.close !== "frame") this.lean("frame");
    this.later(1300, () => { if (!this.on.lit) this.voice(LINES.dim); });
  }
  async giveBack() {
    const { on, sound } = this;
    if (!on.hung) { this.boxed = this.t + 1.2; this.refuse(); return; }
    this.busy = true;
    if (this.close) this.away();
    this.given = true; this.lamp = 0; this.held = null; this.fill();
    sound.snap();
    await rest(900);
    if (this.gone) return;
    on.torch = false; this.pass("lit"); this.fill();
    sound.chime(.9); sound.sweep(200, 1300, 1.3, .08, .8);
    this.face([innerWidth < innerHeight ? .54 : .18, 1.06, 4.2]);      // 竖着的屏幕窄，对准她；横着的连床一起看
    await this.show("yanbed");
    await rest(1100);
    sound.purr(); this.glad = this.t + 60;
    await this.speak(LINES.light);
    if (this.gone) return;
    this.finale();
  }
  /** 谁锁上的，谁来开 */
  async finale() {
    const { sound } = this, home = LOCK.clone().add(V3(0, -.34, -.02)), to = LOCK.clone().add(V3(0, -.072, -.02));
    const move = async (a, b, ms) => { const t0 = this.t; for (;;) { const k = clamp((this.t - t0) / ms * 1000, 0, 1); this.hand.position.lerpVectors(a, b, k * k * (3 - 2 * k)); if (k === 1 || this.gone) return; await rest(16); } };
    this.busy = true;
    await this.speak(LINES.open[1]);
    if (this.gone) return;
    this.hide();
    this.lean("lock");
    await rest(900);
    this.voice(LINES.open[0]);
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
    await rest(1300);
    if (this.gone) return;
    this.away();
    stage.look.face(2.5, -.10);                    // 看着门口
    this.hum(false);
    this.want.room = this.want.pc = this.want.net = 1;
    sound.sweep(80, 1200, 1.8, .20, .7);
    if (this.before.song) this.revive(player);
    await rest(1900);
    if (this.gone) return;
    const { duo } = this;
    this.stop();
    if (duo) { const c = canvas(800, 600); snap(c.getContext("2d"), duo); this.ask.photo(c, `停电 ${time}`); }      // 和相框里的是同一张
    await rest(1500);
    if (toys.quiet) return;
    this.part(LINES.after);
  }


}

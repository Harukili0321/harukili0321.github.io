// 总装：把渲染好的光影投影到简模上，叠加实时的部分，管镜头
import * as THREE from "three";
import room from "./room.json";
import { City } from "./city.js";
import { Gallery, YAW } from "./gallery3d.js";
import { BENDS, canvas, FONT, GLOWS, LIT, Loader, MIX, stream, SWAY, texOf, world } from "./gl.js";
import { Hologram } from "./hologram.js";
import { Look } from "./look.js";
import { Post } from "./post.js";
import { Dial, Guide, Props } from "./props.js";
import { H, Monitor } from "./screen.js";
import { Neko } from "./neko.js";
import { groups, projects } from "./projects.js";
import * as sign from "./sign.js";
import { sky } from "./sky.js";

// 屋子是从 eye 这一点往六个方向渲染的（像骰子的六个面），每个面配一块切好的简模，
// 把底图按原来的机位投回去：原地转身时严丝合缝，小幅平移时有真实的前后遮挡
const LAMPS = 8;
const ROOM = LIT + SWAY + /* glsl */ `
uniform sampler2D tBase, tTint, tTv, tLamp, tGal;   // uSplit 为 1 时底图拆成两张：tBase 只有亮度，tTint 是颜色
uniform sampler2D tHid;                             // 会晃的东西背后的样子（room/pack_props.py）
uniform sampler2D tDay, tHue, tSun; uniform float uLight;   // 白天的光：天光多亮、颜色、傍晚的太阳多亮；uLight 是亮起来的过程，夜里是 0
uniform vec3 uEye, uF, uR, uU, uLampK[${LAMPS}], uLampR[${LAMPS}]; uniform vec4 uRect, uHotA, uHotB, uHotC, uLampAt[${LAMPS}]; uniform float uSky, uShow, uFine, uSplit, uKeep; uniform vec3 uKeepAt, uKeepR;
vec2 place(vec3 d) { vec2 uv = (vec2(dot(d, uR), dot(d, uU)) / dot(d, uF) - uRect.xz) / (uRect.yw - uRect.xz); return vec2(uv.x, 1. - uv.y); }
void main() {
  vec3 d = vW - uEye, R, U, to, hid = vec3(0.), more;
  vec2 uv = place(d), dx = dFdx(uv), dy = dFdy(uv);
  float on = swayed(d, to, hid);                  // 有东西在晃：这个像素现在轮到它，还是露出了它背后
  if (on > 0.) { d = to; uv = place(d); hid.z = 0.; }
  float hot = vUv.y;                              // 指着的东西亮一点：有轮廓的只亮它自己，没有的亮一圈
  if (uHotB.z > 0. && hid.z < .5) { vec3 q = onto(d, uHotA, R, U); hot = max(hot, q.z * uHotB.z * (uHotC.z > 0. ? own(q.xy, uHotB.xy, uHotC) : 1. - smoothstep(.45, 1.05, length(q.xy * uHotB.xy)))); }
  vec3 e = uFine > .5 ? fine(tBase, uv, dx, dy) : texture(tBase, uv).rgb, tv = texture(tTv, uv).rgb, lamp = uFine > .5 ? fine(tLamp, uv, dx, dy) : texture(tLamp, uv).rgb;
  float gal = texture(tGal, uv).r;
  if (uSplit > .5) e = join(e.r, texture(tTint, uv).rg);
  if (hid.z > .5) {
    vec2 p = hid.xy * vec2(.5, .25);
    e = textureLod(tHid, hid.xy * vec2(1., .5), 0.).rgb; tv = textureLod(tHid, p + vec2(0., .5), 0.).rgb; lamp = textureLod(tHid, p + .5, 0.).rgb;
    more = textureLod(tHid, p + vec2(0., .75), 0.).rgb; gal = more.r;
  }
  vec3 dark = vec3(1.), base = hdr(e);   // 单独关掉的灯。w：1 圆的一团，2 方的一块，3 方的一块里只灭灯泡、不动墙
  for (int i = 0; i < ${LAMPS}; i++) if (uLampAt[i].w > 0.) {
    vec3 r = abs(vW - uLampAt[i].xyz) * uLampR[i];
    float m = uLampAt[i].w > 1.5 ? smoothstep(1.05, .93, max(r.x, max(r.y, r.z))) : exp(-dot(r, r));
    if (uLampAt[i].w > 2.5) base = mix(base, min(base, vec3(.26, .15, .30)), m * (1. - uLampK[i].x)); else dark *= mix(vec3(1.), uLampK[i], m);
  }
  vec3 c = lit(dimmed(base, min(dark, 1.)), hdr(tv), hdr(lamp), hdr(vec3(gal)).r, vW, uSky);
  if (uLight > 0.) {
    vec2 h = texture(tHue, uv).rg, l = vec2((uFine > .5 ? fine(tDay, uv, dx, dy) : texture(tDay, uv).rgb).r, texture(tSun, uv).r);
    if (hid.z > .5) { h = textureLod(tHid, hid.xy * vec2(.5, .25) + vec2(.5, .75), 0.).rg; l = more.gb; }
    c += (hdr(join(l.x, h)) * uDay + hdr(join(l.y, h)) * uBeam) * uLight * uDim;
  }
  if (uCut > 0.) { // 停电：只剩手电和几盏小灯。出口灯牌有自己的电池，uKeep 那一块还亮着
    vec3 a = seen(hdr(e)), r = abs(vW - uKeepAt) * uKeepR, w = on > 0. ? uEye + d : vW;   // w：这一点其实在哪儿，小灯按它算远近
    c += blackout(a, w, uSky) + (a * hot * .05 + hdr(e) * uKeep * step(max(r.x, max(r.y, r.z)), 1.)) * uCut;
  }
  o = vec4(c * (1. + .42 * hot) * uShow, 1.);
}`;
// 墙和摆设的模型。光幕、投影按它定前后；摆设晃起来的时候，把它自己的那一块收起来（uGone），不然光幕会留着它原来的影子
const RELIEF = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec4 uGone;
in vec3 position; in float id;
out vec3 vW, vN; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz; vN = vec3(0.); vUv = vec2(0.);
  gl_Position = id > .5 && any(lessThan(abs(uGone - id), vec4(.5))) ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * w;
}`;
// 从底图别处借一小块盖住原来的东西：取样时挪开 uShift，边上化开
const PATCH = "uniform vec3 uShift, uLeast, uFrom, uFlat; uniform float uAlpha, uSoft;" + ROOM.replace("vec3 d = vW - uEye", "vec3 d = max(mix(vW, uFrom, uFlat) + uShift, uLeast) - uEye").replace("float hot = vUv.y;", "float hot = 0.;")
  .replace("o = vec4(c * (1. + .42 * hot) * uShow, 1.);", "vec2 rim = min(vUv, 1. - vUv); float a = smoothstep(0., uSoft, rim.x) * smoothstep(0., uSoft, rim.y) * uAlpha; o = vec4(c * uShow * a, a);");
// 桌上的东西有自己的模型，能真的挪动：id 是第几件，贴图还按原来的位置取
const MOVES = 12;
const MOVING = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix, uMove[${MOVES}]; uniform float uHotId;
in vec3 position; in float id;
out vec3 vW; out vec2 vUv; out vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  int i = int(id + .5);
  vW = w.xyz; vN = vec3(0.); vUv = vec2(0., i > 0 && abs(id - uHotId) < .5 ? 1. : 0.);
  gl_Position = projectionMatrix * viewMatrix * (uMove[i] * w);
}`;

// 机箱灯的几套配色，点机箱会换
const SCHEMES = [
  [[.03, .26, .92], [.26, .10, 1.0], [.92, .15, .60]],
  [[.04, .72, .62], [.05, .34, .92], [.20, .16, 1.0]],
  [[.98, .22, .05], [.95, .09, .26], [.50, .12, .88]],
  [[.60, .58, .66], [.44, .44, .74], [.68, .52, .62]],
];

const { lerp, clamp, smoothstep } = THREE.MathUtils, ease = t => t * t * (3 - 2 * t);
const SIDES = ["front", "right", "back", "left", "up", "down"], SKINS = ["city", ...SIDES, "fg", "vine"];
const vectors = (name, n) => ({ [name]: { value: [...Array(n)].map(() => new THREE.Vector4(0, 0, 0, 0)) } }); // 全 0 表示没用上
const ones = n => [...Array(n)].map(() => new THREE.Vector3(1, 1, 1));
const rest = ms => new Promise(r => setTimeout(r, ms));
const file = path => `/room/${path}${__ROOM__}`; // 房间文件的网址都从这儿出（开场那几张在 index.html 里就开始下了）

/** 还原 pack.py 里 squeeze 存的数：高低字节分开放，每个数是和前面第 step 个的差 */
function unpack(buf, at, n, step) {
  const b = new Uint8Array(buf, at, n * 2), out = new Uint16Array(n);
  for (let i = 0; i < n; i++) { const z = b[i] | b[i + n] << 8; out[i] = (i < step ? 0 : out[i - step]) + ((z >>> 1) ^ -(z & 1)); }
  return out;
}

export class Stage {
  constructor(canvas, channels, { calm, lite, player, tag }) {
    this.calm = calm;
    this.player = player;
    this.lite = lite;
    this.tag = tag;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", stencil: false, depth: false });
    this.renderer.setClearColor(0x05070b, 1);
    canvas.addEventListener("webglcontextrestored", () => location.reload()); // 显卡重启、手机切走太久，画面会被清空；图传上去就没留底，重新进屋最省事
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // 查错要等显卡把手头的活干完，正式版里不查，画面不停顿
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera();
    this.camera.rotation.order = "YXZ";
    this.look = new Look(calm);
    this.monitor = new Monitor(channels, lite, player);
    this.guide = new Guide(channels);
    this.dial = new Dial(channels);
    this.gallery = new Gallery(calm);
    this.holo = new Hologram(player);
    this.monitor.onchoose = n => { if (this.monitor.channel.screen === "projects") this.holo.show(this.monitor.holo); this.onproject?.(n); };
    this.props = new Props();
    this.neko = new Neko(calm, lite);
    this.post = new Post(lite);
    this.ray = new THREE.Raycaster();
    this.time = 0;
    this.sx = this.sy = 0;
    this.focus = this.wantFocus = 0;
    this.dive = 0;
    this.neon = 1; this.neonOn = true;
    this.scheme = 0;
    this.zoom = this.wantZoom = 1;           // 滚轮、双指缩放：像凑近看照片，透视不变
    this.pin = [0, 0];                       // 缩放时屏幕上哪一点不动
    this.panX = this.panY = 0;
    this.most = 3;                           // 屋里最多放大几倍
    this.base = { h: 1, cy: 0 };
    this.eye = new THREE.Vector3(...room.eye);
    this.deck = { left: .75, low: .1 };      // 右下角的按钮从画面多宽处开始、占多高，main.js 量好给
    this.scaleDown = 1;
    this.slow = 0;
    this.zone = "front";
    this.sky = sky();
    this.lights = {};                        // 每一面白天的光下到哪一步了
    this.books = new Promise(ok => { this.shelved = ok; }); // 书架摆好了没有
    this.none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    this.none.needsUpdate = true;
    this.shared = {
      uEye: { value: new THREE.Vector3(...room.eye) }, uTv: { value: new THREE.Color(0, 0, 0) }, uNeon: { value: 1 }, tSign: { value: texOf(sign.map()) }, uHolo: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uGal: { value: new THREE.Color(0, 0, 0) }, uDim: { value: 1 }, uBeat: { value: 1 }, uFine: { value: lite ? 0 : 1 },
      uDay: { value: new THREE.Color(0, 0, 0) }, uBeam: { value: new THREE.Color(0, 0, 0) },
      uCut: { value: 0 }, uTorch: { value: new THREE.Vector4(0, 0, -1, 0) }, uGloom: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, .93, .82) }, uGlowAt: vectors("v", GLOWS).v, uGlowCol: { value: [...Array(GLOWS)].map(() => new THREE.Vector3()) }, uKeep: { value: 0 }, uKeepAt: { value: new THREE.Vector3() }, uKeepR: { value: new THREE.Vector3() }, // 停电的时候 blackout.js 来填
      uRoom: { value: 1 },                   // 屋里的灯开着多少。下面几组由 toys.js 来填：哪几样在晃、哪几盏灯关了、指着哪儿
      ...vectors("uBendA", BENDS), ...vectors("uBendB", BENDS), ...vectors("uBendC", BENDS), uBendD: { value: Array(BENDS).fill(0) }, ...vectors("uBendE", BENDS), tOwn: { value: null }, tHid: { value: null }, uGone: { value: new THREE.Vector4(0, 0, 0, 0) },
      ...vectors("uLampAt", LAMPS), uLampK: { value: ones(LAMPS) }, uLampR: { value: ones(LAMPS) },
      uHotA: { value: new THREE.Vector4(0, 0, 0, 0) }, uHotB: { value: new THREE.Vector4(0, 0, 0, 0) }, uHotC: { value: new THREE.Vector4(0, 0, 0, 0) },
      uPc: { value: new THREE.Vector3(room.pc.m[12], room.pc.m[13], room.pc.m[14]) },
      ...Object.fromEntries(["uA", "uB", "uC"].map((k, i) => [k, { value: new THREE.Vector3(...SCHEMES[0][i]) }])),
    };
    this.gallery.behind(this.shared);
    const box = (name, w, h, d, m) => { // 看不见的点击范围
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
      new THREE.Matrix4().fromArray(m).decompose(b.position, b.quaternion, b.scale);
      b.name = name;
      this.scene.add(b);
      return b;
    };
    this.targets = [
      this.monitor.mesh, this.dial.hit, this.guide.mesh, this.neko.mesh, ...this.gallery.targets,
      box("pc", room.pc.w, room.pc.h, room.pc.d, room.pc.m), box("neon", .34, 1.10, .06, new THREE.Matrix4().makeTranslation(...room.neon).toArray()),
      ...(player.songs.length ? [box("speaker", room.speaker.r * 2.2, room.speaker.h * 1.1, room.speaker.r * 2.2, room.speaker.m)] : []),
    ];
  }

  async load(tell) {
    this.loader = new Loader(file, tell);
    const bin = this.loader.bytes("room.bin", 400000).then(b => b.arrayBuffer());
    const city = this.loader.texture("city", { guess: 90000 }), depth = this.loader.texture("city-depth", { guess: 41000 });
    const first = Promise.all([this.fetchFace("front"), this.fetchFace("fg")]), day = this.sky.lit ? Promise.all(["front", "fg", "city"].map(k => this.fetchLight(k))) : [];
    Promise.all([first, city, depth, day]).then(() => this.neko.prepare(innerWidth < innerHeight * 1.5), () => {});   // 进屋要用的都下好了就轮到她，第一眼就能看到
    const fonts = Promise.race([document.fonts.load(`48px ${FONT}`, "Harukili频道主页0123456789:月日星期" + [...this.monitor.channels, ...groups, ...projects].map(c => c.title).join("")), rest(4000)]).catch(() => {});
    const buf = await bin;
    this.meshes = {};
    for (const key of [...SIDES, "fg"]) {
      const m = room.geo[key], f = room.faces[key], g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(unpack(buf, m.at, m.verts * 3, 3), 3, true));
      g.setIndex(new THREE.BufferAttribute(unpack(buf, m.at + m.verts * 6, m.tris * 3, 1), 1));
      const mat = world(ROOM, {
        ...this.shared, ...(key === "fg" ? this.loose() : {}), uSplit: { value: 0 }, tTint: { value: null }, tBase: { value: null }, tTv: { value: null }, tLamp: { value: null }, tGal: { value: null }, tDay: { value: null }, tHue: { value: null }, tSun: { value: null }, uLight: { value: 0 }, uShow: { value: 0 }, uSky: { value: key === "front" || key === "fg" ? 1 : .3 },
        uF: { value: new THREE.Vector3(...f.f) }, uR: { value: new THREE.Vector3(...f.r) }, uU: { value: new THREE.Vector3(...f.u) }, uRect: { value: new THREE.Vector4(...f.rect) },
      }, { side: THREE.DoubleSide, vertexShader: key === "fg" ? MOVING : RELIEF });
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.set(...m.lo);
      mesh.scale.set(...m.hi.map((h, i) => h - m.lo[i]));
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.meshes[key] = mesh;
      this.scene.add(mesh);
    }
    this.city = new City(await city, await depth, this.monitor.tex, this.lite);
    this.scene.add(this.city.glass, this.monitor.mesh, this.guide.mesh, this.dial.mesh, this.dial.hit, this.gallery.group, this.holo.group, this.props.group, this.neko.group);
    const shaders = this.compile(this.scene);
    const [front, fg] = await first;
    await Promise.all([fonts, shaders]);
    this.monitor.redress();
    this.showFace("front", front, 1);
    this.showFace("fg", fg, 1);
    for (const l of await day) this.showLight(l, 1);
    this.guide.draw();
    this.props.tick();
    this.resize();
    addEventListener("resize", () => this.resize());
    document.fonts.addEventListener("loadingdone", () => { this.guide.draw(); this.props.tick(); this.monitor.redress(); }); // 新频道用到的字可能晚一步才到
  }

  /** 着色器先在后台编好。有些东西进屋以后才露面，到那时再编会卡一下 */
  compile(what) {
    this.renderer.setRenderTarget(this.post.main);
    return Promise.race([this.renderer.compileAsync(what, this.camera, this.scene), rest(2500)]);
  }

  /** 会自己动的那一层：不跟着底图一起掰弯，每件东西各有一个矩阵 */
  loose() { return { ...vectors("uBendA", BENDS), uHotB: { value: new THREE.Vector4(0, 0, 0, 0) }, uMove: { value: [...Array(MOVES)].map(() => new THREE.Matrix4()) }, uHotId: { value: -1 } }; }
  /** 从某一面底图里单独拿出来的一层：光照和那面墙一样，形状、贴图和动法是自己的 */
  layer(name, vertexShader, more) {
    const { face, rect } = room.layers[name], [tBase, tTv, tLamp, tGal] = this.layers[name].map(value => ({ value }));
    return world(ROOM, { ...this.meshes[face].material.uniforms, ...this.loose(), tBase, tTv, tLamp, tGal, tDay: { value: null }, tHue: { value: null }, tSun: { value: null }, uLight: { value: 0 }, uSplit: { value: 0 }, uRect: { value: new THREE.Vector4(...rect) }, ...more }, { side: THREE.DoubleSide, vertexShader });
  }

  /** 一块补丁，shape 是 [宽, 高]（米）或者现成的形状。shift 去多远的地方借，least 最多借到哪儿为止；flat 哪几个方向固定从 from 那里借；depth 为 false 时盖在模型上面 */
  patch(key, shape, { shift = new THREE.Vector3(), least = new THREE.Vector3(-9, -9, -9), from = new THREE.Vector3(), flat = new THREE.Vector3(), depth = true, soft = .2 } = {}) {
    const m = new THREE.Mesh(shape.isBufferGeometry ? shape : new THREE.PlaneGeometry(...shape), world(PATCH, {
      ...this.meshes[key].material.uniforms, uShift: { value: shift }, uLeast: { value: least }, uFrom: { value: from }, uFlat: { value: flat }, uAlpha: { value: 1 }, uSoft: { value: soft },
    }, {
      ...MIX, depthTest: depth, side: THREE.DoubleSide,
    }));
    m.renderOrder = -2;
    return m;
  }

  fetchFace(key) {
    const folders = this.lite ? ["lo/"] : ["hi/", "lo/"];
    return Promise.all(["base", "tv", "lamp", "gal"].map(k => this.loader.texture(`${key}-${k}`, { folders, red: k === "gal" })));
  }

  showFace(key, tex, show = 0) {
    const m = this.meshes[key], u = m.material.uniforms;
    [u.tBase.value, u.tTv.value, u.tLamp.value, u.tGal.value] = tex;
    u.uShow.value = show;
    m.userData.ready = true;
  }

  /** 吊兰不在左墙的底图里，得和那面墙一起露面 */
  async loadVine() {
    const [{ Vine }, ...tex] = await Promise.all([import("./vine.js"), ...["base", "tv", "lamp", "gal"].map(k => this.loader.texture(`vine-${k}`, { red: k === "gal", mip: k === "base" }))]);
    this.layers = { vine: tex };
    const vine = new Vine(this);
    await this.compile(vine.mesh);
    this.scene.add(vine.mesh);
    this.vine = vine;
    if (this.sky.lit) this.showLight(await this.fetchLight("vine"), 1);
  }

  /** 白天的光：天光一张、颜色一张，太阳斜射进来的时候再加一张。夜里用不着，不下。pace 每等一次传一张 */
  async fetchLight(key, pace = async () => {}) {
    const has = this.lights[key] ??= {}, need = [...(has.day ? [] : ["day", "hue"]), ...(this.sky.slant && !has.sun ? ["sun"] : [])], one = key === "city" || key === "vine"; // 这两样大小屏都用同一套
    for (const k of need) has[k] = true;
    const got = {};
    try {
      await Promise.all(need.map(async k => { got[k] = await this.loader.texture(`${key}-${k}`, { folders: one ? [""] : this.lite ? ["lo/"] : ["hi/", "lo/"], guess: 60000, red: k !== "hue" }); }));
      for (const k of need) { await pace(); this.renderer.initTexture(got[k]); }
    } catch (e) { has.miss = (has.miss ?? 0) + 1; for (const k of need) has[k] = false; console.warn(e); return [key, {}]; } // 过一会儿再试，最多四次
    return [key, got];
  }
  /** 受白天的光照的东西：每面墙、桌面、窗外、吊兰。还没准备好的返回 undefined */
  skin(key) { return key === "city" ? this.city.pass.u : key === "vine" ? this.vine?.mesh.material.uniforms : this.meshes[key].userData.ready && this.meshes[key].material.uniforms || undefined; }
  showLight([key, got], level) {
    const u = this.skin(key);
    for (const [k, t] of Object.entries(got)) u[{ day: "tDay", hue: "tHue", sun: "tSun" }[k]].value = t;
    u.tSun.value ??= this.none;   // 还没到傍晚：太阳那张先用黑的
    if (level !== undefined) u.uLight.value = level;
  }
  /** 天亮了、太阳照进来了，才去下用得着的那几张；先下离视线最近的 */
  async daylight() {
    if (this.lighting || !this.sky.lit) return;
    this.lighting = true;
    const all = SKINS.filter(k => this.skin(k) && !(this.lights[k]?.miss > 3) && (!this.lights[k]?.day || this.sky.slant && !this.lights[k].sun)), city = all.includes("city");
    for (const left = all.filter(k => k !== "city"), first = city ? ["city"] : []; first.length || left.length;) this.showLight(await this.fetchLight(first.pop() ?? this.nearest(left), () => new Promise(requestAnimationFrame)));
    this.lighting = false;
    if (all.length) this.finer();
  }

  /** 开场后再取其余几个方向，先取离视线最近的；一张张传给显卡，不卡画面 */
  async loadRest() {
    this.loader.tell = null;
    const left = SIDES.filter(k => !this.meshes[k].userData.ready);
    while (left.length) {
      const key = this.nearest(left);
      try {
        const pace = () => new Promise(requestAnimationFrame), vine = key === "left" ? this.loadVine().catch(e => console.warn(e)) : null;
        const [tex, light] = await Promise.all([this.fetchFace(key), this.sky.lit ? this.fetchLight(key, pace) : null]); // 白天的光和墙一起露面，不会先暗后亮
        for (const [i, t] of tex.entries()) tex[i] = await stream(this.renderer, t.image, t.format, false, pace);
        await vine;
        this.showFace(key, tex);
        if (light) this.showLight(light, 1);
      } catch (e) { console.warn(e); }
    }
    this.monitor.buildReel();
    await this.holo.prepare([...this.monitor.channels, ...projects].map(c => c.holo), g => this.compile(g));
    await this.loadShelf();
    if (!this.lite) await this.neko.warm();
    await this.refine().catch(e => console.warn(e));
    await this.finer();
  }

  /** 白天的光也换成细的，凑近看木纹和书名才清楚。底图换细了、显存还有富余才换 */
  async finer() {
    if (this.spare === undefined || this.fining) return;
    this.fining = true;
    for (const left = SKINS.filter(k => this.lights[k]?.day && !this.lights[k].fine && this.skin(k)?.tDay.value && k !== "vine"); left.length;) {
      const key = this.nearest(left), mb = room.max[key]?.day ?? 8, u = this.skin(key);
      if (mb > this.spare) continue;
      this.lights[key].fine = true;
      try {
        const t = await this.loader.big(this.renderer, `${key}-day`, this.pace, { format: THREE.RedFormat, mip: key !== "city" }), old = u.tDay.value;
        u.tDay.value = t;
        old.dispose();
        this.spare -= mb;
      } catch (e) { console.warn(e); }
    }
    this.loader.worker?.stop();
    this.loader.worker = null;
    this.fining = false;
  }

  /** 从 list 里取走离视线最近的一面 */
  nearest(list) {
    const h = this.look.heading, dir = { front: [0, -1], city: [0, -1], fg: [0, -1.01], right: [1, 0], left: [-1, 0], vine: [-1, 0], back: [0, 1], up: [0, 0], down: [0, 0] };
    list.sort((a, b) => dir[b][0] * Math.sin(h) - dir[b][1] * Math.cos(h) - dir[a][0] * Math.sin(h) + dir[a][1] * Math.cos(h));
    return list.shift();
  }

  /** 把底图逐面换成渲染原尺寸的一套，凑近看才清楚。内容和先前那套完全重合，换的时候只会变清楚 */
  async refine() {
    const { renderer, loader } = this, net = navigator.connection, gl = renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info");
    // 每帧最多做一步；正要打开网页、上面盖着网页、或者歌还没缓冲够的时候先等着
    const pace = this.pace = async () => { do await new Promise(requestAnimationFrame); while (this.diving || this.asleep || this.player.playing && this.player.audio.readyState < 4); };
    await pace();
    if (!this.quick) this.measure(); // 刚打开时显卡可能还没提速，再量一次
    if (!this.quick || this.scaleDown < 1 || (await window.early).ext !== "avif" || renderer.capabilities.maxTextureSize < 8192 || net?.saveData || net?.effectiveType?.includes("2g")) return; // 浏览器说的 3g 多半只是延迟高（走代理就会），不算慢
    let spare = /NVIDIA|Radeon (RX|Pro)|Arc|Apple M/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) ? 400 : 110; // 比现在最多再多占多少显存（MB）：核显和认不出的少换几面
    const slot = { light: "tBase", tint: "tTint", lamp: "tLamp" }, how = { light: { format: THREE.RedFormat, mip: true }, tint: { format: THREE.RGFormat } };
    const get = (key, k, opt = how[k]) => loader.big(renderer, `${key}-${k}`, pace, opt);
    for (const left = [...SIDES, "fg"]; left.length;) {
      const key = this.nearest(left), { mb, layers } = room.max[key], u = this.meshes[key].material.uniforms, fresh = [];
      if (mb > spare) continue;
      spare -= mb;
      try {
        for (const k of ["light", "tint", ...layers]) fresh.push([u[slot[k]], await get(key, k)]);
        const old = fresh.map(([x, t]) => { const was = x.value; x.value = t; return was; });
        u.uSplit.value = 1; // 这一面的几张一起换，中间不会有半新半旧的一帧
        old.forEach(t => t?.dispose());
      } catch (e) { fresh.forEach(([, t]) => t.dispose()); console.warn(e); } // 没下全就还用先前那套
    }
    if (spare > 40) this.city.sharpen(await get("city", "light", { format: THREE.RedFormat }), await get("city", "tint"));
    this.spare = spare;
  }

  /** 书架上的书名现场排，字体和书单也到这时才下。没下成就过几秒再试，一共三回 */
  async loadShelf(left = 2) {
    try {
      const { Shelf } = await import("./shelf.js"), shelf = new Shelf(this, this.tag);
      await shelf.load(this.lite);
      await this.compile(shelf.group);
      this.scene.add(shelf.group);
      this.shelf = shelf;
      this.shelved();
      this.onshelf?.();
    } catch (e) { console.warn(e); if (left && !this.shelf) { await rest(3000); await this.loadShelf(left - 1); } }
  }

  /** 摆设的互动：开场以后再加载，不拖慢首屏 */
  async loadToys(sound, deeds) {
    try {
      Promise.all(["own", "hid"].map(k => this.loader.texture(`props-${k}`, { format: k === "own" ? THREE.RGFormat : undefined, mip: k === "own" }))).then(([own, hid]) => { this.shared.tOwn.value = own; this.shared.tHid.value = hid; }, e => console.warn(e)); // 没下成就不晃，别的照常
      const { Toys } = await import("./toys.js");
      const toys = new Toys(this, sound, deeds);
      await this.compile(toys.group);
      this.scene.add(toys.group);
      this.toys = toys;
    } catch (e) { console.warn(e); }
  }

  resize() {
    const w = innerWidth, h = innerHeight, cap = this.lite ? 1.6 : 2;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap) * this.scaleDown);
    this.renderer.setSize(w, h, false);
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.size(s.x, s.y);
    this.px = s.y;
  }

  /** 镜头位置和画幅（正切坐标）：面朝桌子时随频道推近、随鼠标平移；转开以后回到 eye，因为底图就是从那儿看的 */
  frame() {
    const a = innerWidth / innerHeight, wide = a >= 1, f = ease(this.focus), d = ease(this.dive), L = this.look, eye = room.eye, s = room.screen;
    const yaw = L.heading, pitch = L.tilt, away = this.away = this.inner ? 1 : Math.max(smoothstep(Math.abs(yaw), .28, .85), smoothstep(Math.abs(pitch), .24, .62));   // inner：正在另一间屋里（停电解谜的暗室），那儿怎么转镜头都不挪
    let h, cx = 0, cy, x = 0, y = eye[1], z = eye[2];
    const half = s.R * Math.sin(s.w / 2 / s.R), lip = s.c[2] + s.R * (1 - Math.cos(s.w / 2 / s.R)); // 弧面两边离镜头更近
    if (wide) { // 选了频道就放大，让显示器占到画面宽的六成。主要是收窄视野，镜头只往前挪一点点：走近了，显示器会挡住墙上的霓虹字
      h = Math.min(.97, 2.1 / a);
      const near = z - .04, eyes = y - .02, w = 2 * half / (near - lip), first = Math.max(w / (.62 * a), .78), right = .5 + w / first / a / 2;
      const low = right > this.deck.left - .01 ? this.deck.low + .014 : .04;   // 显示器下沿刚好落在按钮上面；够宽、碰不到按钮的时候可以再低一点
      const foot = (s.c[1] - s.h / 2 - eyes) / (near - lip), sign = (room.neon[1] + .48 - eyes) / (near - room.neon[2]), { keys } = this.deck;
      const tight = Math.min(h, keys ? first : Math.max(first, (sign - foot) / (.985 - low))); // 上面要放得下整块霓虹字
      const desk = (.765 - eyes) / (near - .43) - .012;                                        // 键盘前沿。停电的时候（keys）它和旋钮要露在物品栏上面，镜头低一点，霓虹字就不管了
      cy = lerp(-.100, keys ? desk + (.5 - this.deck.low) * tight : foot + (.5 - low) * tight, f);
      z = lerp(z, near, f);
      y = lerp(y, eyes, f);
      h = lerp(h, tight, f * (1 - away));      // 转开看别处时视野照旧
    } else { // 竖屏：整块显示器正好占满屏宽，下面留给文字
      h = Math.min(2.0, 2 * half / (z - lip) / .95 / a);
      cy = -.075 - h * 84 / innerHeight;
    }
    const t = this.time, sway = this.calm ? 0 : 1, still = (1 - away) / this.zoom;
    const lx = (this.sx * .046 + Math.sin(t * .23) * .0045 * sway) * still, ly = (this.sy * .020 + Math.sin(t * .31 + 1) * .0028 * sway) * still;
    const far = z - s.c[2] + 1e-3;
    x = lerp(x, 0, away) + lx; y = lerp(y, eye[1], away) + ly; z = lerp(z, eye[2], away);
    cx = (cx - lx / far * .86) * still;
    cy = lerp(cy, wide ? -.03 : -.10, away) - ly / far * .86;
    h *= lerp(1, wide ? 1.10 : .92, away);
    this.base.h = h;
    this.base.cy = cy;
    const Z = lerp(this.zoom, 1, d), slack = Math.max(0, 1 - 1 / Z) / 2; // 放大后最多挪到原画面的边
    this.panX = clamp(this.panX, -h * a * slack, h * a * slack);
    this.panY = clamp(this.panY, -h * slack, h * slack);
    cx += this.panX;
    cy += this.panY;
    h /= Z;
    let ry = yaw, rx = pitch;
    if (d > 0) {
      const g = this.goal;
      x = lerp(x, g.p[0], d); y = lerp(y, g.p[1], d); z = lerp(z, g.p[2], d);
      cx *= 1 - d; cy *= 1 - d;
      ry = lerp(yaw, yaw + Math.atan2(Math.sin(g.yaw - yaw), Math.cos(g.yaw - yaw)), Math.min(1, d * 1.6));
      rx = lerp(pitch, g.pitch, Math.min(1, d * 1.6));
    }
    this.camera.position.set(x, y, z);
    this.eye.set(x - lx, y - ly, z);        // 不算跟着鼠标的那点晃动，镜头本来在哪儿
    this.camera.rotation.set(rx, -ry, 0);
    this.camera.updateMatrixWorld();
    const n = .03, end = 14, hh = h / 2, hw = hh * a;
    this.camera.projectionMatrix.makePerspective((cx - hw) * n, (cx + hw) * n, (cy + hh) * n, (cy - hh) * n, n, end);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.h = h;
    this.angle = h / innerHeight; // 画面中央一个像素对应多少弧度
    // 只画视野里碰得到的面：在（放大一圈的）画面上撒点，看落在哪几个面里
    const m = this.camera.matrixWorld.elements, seen = new Set();
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const u = cx + hw * i / 3 * 1.3, v = cy + hh * j / 3 * 1.3;
      const X = m[0] * u + m[4] * v - m[8], Y = m[1] * u + m[5] * v - m[9], Z = m[2] * u + m[6] * v - m[10], ax = Math.abs(X), ay = Math.abs(Y), az = Math.abs(Z);
      seen.add(ax > ay && ax > az ? (X > 0 ? "right" : "left") : ay > az ? (Y > 0 ? "up" : "down") : Z < 0 ? "front" : "back");
    }
    for (const k of SIDES) this.meshes[k].visible = !!this.meshes[k].userData.ready && seen.has(k);
    this.meshes.fg.visible = seen.has("front");
    if (this.vine) this.vine.mesh.visible = this.meshes.left.visible;
    this.city.glass.visible = seen.has("front");

    const deg = Math.abs(yaw) * 57.3, level = Math.abs(pitch) < .6;
    const zone = level && yaw > 0 && deg > 52 && deg < 128 ? "wall" : level && yaw < 0 && deg > 50 && deg < 152 ? "shelf" : Math.abs(yaw) > (this.zone === "front" ? .66 : .56) || Math.abs(pitch) > .60 ? "away" : "front";
    if (zone !== this.zone) { this.zone = zone; this.onzone?.(zone); }
  }

  /** 缩放 f 倍，屏幕上 (px, py) 指着的地方不动 */
  zoomBy(f, px, py, now) {
    this.pin = [px / innerWidth * 2 - 1, 1 - py / innerHeight * 2];
    this.wantZoom = clamp(this.wantZoom * f, innerWidth > innerHeight ? .8 : .9, this.gallery.on ? 4 : Math.max(this.most, this.wantZoom));
    if (now) this.zoomTo(this.wantZoom);
  }
  zoomTo(z) {
    const k = this.base.h / 2 * (1 / this.zoom - 1 / z);
    this.panX += this.pin[0] * k * innerWidth / innerHeight;
    this.panY += this.pin[1] * k;
    this.zoom = z;
  }
  unzoom() { this.wantZoom = 1; }
  get zoomed() { return this.wantZoom > 1.02; }
  /** 放大以后拖着看别处 */
  panBy(dx, dy) { this.panX -= dx * this.angle; this.panY += dy * this.angle; }
  /** 窗口里竖着走一个像素，合显示器画面里歌单那儿的多少 */
  get grain() {
    const { c, h } = room.screen, y = s => new THREE.Vector3(c[0] + .42, c[1] + s * h / 2, c[2] + .06).project(this.camera).y;
    return H * 2 / ((y(1) - y(-1)) * innerHeight);
  }

  pick(px, py) {
    this.ray.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), this.camera);
    if (this.shelf?.open >= 0) return this.shelf.touch(this.ray) ? { name: "volume" } : null;
    const all = this.ray.intersectObjects(this.gallery.on ? this.gallery.targets : this.targets, false).filter(({ object: o, point, uv }) => (o.name === "card" ? o.visible && this.gallery.within(point) : o.name === "neko" ? o.visible && this.neko.touch(uv) : o.userData.k !== "figure" || this.gallery.hush < .5)); // 小投影熄着的时候点不到
    const h = all.find(x => x.object.name === "neko" && this.neko.onArm(x.uv)) ?? all.find(x => !x.object.userData.last) ?? all[0]; // 她搭在机箱上的手臂画在最前面；地面、窗户这种大块的，最后才轮到
    const b = !this.gallery.on && this.shelf?.hit(this.ray.ray);
    if (b && (!h || b[1] < h.distance || h.object.userData.last) && this.clear(b)) return { name: "book", i: b[0] };
    if (!h) return null;
    const name = h.object.name;
    if (name === "guide") return { name, row: this.guide.rowAt(h.uv) };
    if (name === "screen") return { name, uv: h.uv, channel: this.monitor.at(h.uv) };
    if (name === "card") return { name, i: h.object.userData.i };
    if (name === "window" || name === "toy") return { name: "toy", k: h.object.userData.k ?? name, uv: h.uv, point: h.point, far: h.distance };
    if (name === "neko") return { name, part: this.neko.touch(h.uv) };
    return { name };
  }

  /** 这本书有没有被柜子的立板之类挡住。算起来费一点，换了一本才算 */
  clear([i, far]) { return this.shelf.hovered === i || !this.blocked(far, ["left", "front", "back"]); }
  blocked(far, sides = [...SIDES, "fg"]) {
    const h = this.ray.intersectObjects(sides.map(k => this.meshes[k]).filter(m => m.visible), false)[0];
    return !!h && h.distance < far - .03;
  }

  /** 鼠标停在哪儿就提亮哪儿；返回这里能不能点 */
  hover(hit) {
    this.shelf?.hover(hit?.name === "book" ? hit.i : -1);
    const row = hit?.name === "guide" ? hit.row : -1;
    if (row !== this.guide.hover) { this.guide.hover = row; this.guide.draw(); }
    this.monitor.hover(hit?.name === "screen" ? hit.uv : null);
    this.dial.hot = hit?.name === "dial";
    this.gallery.hover = hit?.name === "card" ? hit.i : -1;
    this.neko.hot = hit?.name === "neko";
    if (hit?.name === "card") this.neko.tell("look");
    if (hit?.name === "book") this.neko.tell("book");
    const toy = this.toys?.hover(hit?.name === "toy" ? hit : null);
    if (hit?.name === "toy") return toy;
    if (!hit) return false;
    return hit.name === "guide" ? row >= 0 : hit.name === "screen" ? hit.channel >= 0 : hit.name === "card" ? !this.gallery.on || hit.i !== this.gallery.picked : true;
  }

  tune(i, quick, step = 0) {
    this.monitor.tune(i, quick);
    this.guide.index = i;
    this.guide.draw();
    this.dial.show(i, step);
    this.holo.show(this.monitor.holo);
    this.wantFocus = i === 0 ? 0 : 1;
    this.unzoom();
    if (!quick) this.look.face(0);
  }

  frameTick(dt) {
    const t = (this.time += dt), { monitor, renderer, look } = this, on = this.started ? 1 : 0;
    look.weight = lerp(1, .62, this.focus) * (this.dive ? 0 : 1) * (this.gallery.on || this.shelf?.now ? .22 : 1) / this.zoom;
    look.update(dt);
    const k = 1 - Math.exp(-dt * 4.5);
    this.sx += (look.mx - this.sx) * k;
    this.sy += (look.my - this.sy) * k;
    this.focus += (this.wantFocus - this.focus) * (1 - Math.exp(-dt * 3.2));
    this.dive = this.diving ? Math.min(1, this.dive + dt * Math.min(1.05, this.reach < 1 ? (this.reach - this.dive) * 5 : 2)) : Math.max(0, this.dive - dt / .7);
    if (Math.abs(this.wantZoom / this.zoom - 1) > 1e-4) this.zoomTo(this.zoom * (this.wantZoom / this.zoom) ** (1 - Math.exp(-dt * 13)));

    // 霓虹灯管偶尔接触不良；点它可以关掉
    const n = Math.sin(t * 1.7) * Math.sin(t * .43 + 2) * Math.sin(t * .29);
    const want = !this.neonOn ? 0 : this.calm ? 1 : n > .80 ? (Math.random() < .5 ? .25 : 1) : .97 + .03 * Math.sin(t * 50);
    this.neon += (want - this.neon) * Math.min(1, dt * (this.neonOn ? 40 : 14));

    this.player.update(t, dt);
    this.frame();
    const cam = this.camera.position, px = this.px / this.h, s = this.shared;
    ["uA", "uB", "uC"].forEach((key, i) => s[key].value.lerp(new THREE.Vector3(...SCHEMES[this.scheme][i]), 1 - Math.exp(-dt * 4)));
    const w = .5 + .5 * Math.sin(t * .55), rgb = w < .5 ? s.uA.value.clone().lerp(s.uB.value, w * 2) : s.uB.value.clone().lerp(s.uC.value, w * 2 - 1);
    monitor.on = this.started;
    monitor.air = this.sky;
    monitor.update(renderer, t, dt, this.neon);
    this.holo.update(t, on ? dt : 0, cam);
    this.guide.update(t, dt, on);
    this.dial.update(dt, on, this.twist || 0);
    this.gallery.hush = this.neko.name === "corner" ? this.neko.k : 0;
    this.gallery.update(t, dt, on, { ...this.base, a: innerWidth / innerHeight, px: this.px });
    this.shelf?.update(t, dt, { ...this.base, a: innerWidth / innerHeight });
    this.toys?.update(t, dt, px);
    this.vine?.update(dt);
    this.props.update(t, dt, on, monitor, this.neon, new THREE.Color(rgb.x, rgb.y, rgb.z), px);
    this.city.update(renderer, t, dt, cam, monitor.light, this.neon, this.calm, monitor.mode === "home" ? 0 : .5, this.sky);

    if (t > (this.skyAt ?? 0)) { this.skyAt = t + 1; this.sky = this.fixed ?? sky(); document.documentElement.style.setProperty("--sun", (1 - this.sky.night).toFixed(2)); if (on) this.daylight(); }
    const day = this.sky, lit = m => { const u = m.uLight; u.value = day.lit && m.tDay.value ? Math.min(1, u.value + dt * .6) : 0; };
    s.uDay.value.setRGB(...day.room);
    s.uBeam.value.setRGB(...day.beam);
    for (const key of SKINS) { const u = this.skin(key); if (u) lit(u); }
    this.neko.update(t, dt, {
      on: on && !this.neko.out, cam: this.camera, eye: this.eye, half: Math.max(this.base.h, this.h) / 2, px, heading: look.heading, slim: innerWidth < innerHeight * 1.5, hide: Math.max(this.gallery.e, this.dive, this.shelf?.e ?? 0), mx: look.mx, my: look.my, held: look.held, beat: this.player.playing ? this.player.beat : 0, flash: this.city.flash,
      tv: monitor.light, neon: sign.MID.map(v => v * this.neon), pc: rgb, gal: this.gallery.light, dim: s.uDim.value, room: s.uRoom.value, nook: this.toys?.lamps.nook.v ?? 1, day: s.uDay.value, beam: s.uBeam.value,
      renderer, sky: this.sky, zoom: this.zoom, rain: !!this.city.wantRain, dark: !!this.toys?.wantDark, neonOn: this.neonOn, scheme: this.scheme, channel: monitor.channel.id, playing: this.player.playing, song: this.player.song?.file, volume: this.player.volume,   // 屋里变了什么，她自己会看（neko-mind.js）
      ...this.glim,   // glim：停电时照着她的几盏灯
    });
    s.uTime.value = t;
    s.uTv.value.copy(monitor.light).multiplyScalar(1.5 + this.dive * 2);
    s.uNeon.value = this.neon;
    s.uBeat.value += ((this.player.playing ? .68 + 1.15 * this.player.beat : 1) - s.uBeat.value) * (1 - Math.exp(-dt * 26));
    s.uHolo.value = on ? this.holo.level * 1.5 : 0;
    s.uFlash.value = this.city.flash ** 2;
    s.uDim.value = this.city.glass.material.uniforms.uDim.value = lerp(1, .27, ease(Math.max(this.gallery.e, this.shelf?.e ?? 0)));
    s.uGal.value.copy(this.gallery.light).multiplyScalar(1.5);
    for (const key of SIDES) { const u = this.meshes[key].material.uniforms.uShow; if (this.meshes[key].userData.ready && u.value < 1) u.value = Math.min(1, u.value + dt * 1.6); }
    this.flash = Math.max(0, (this.flash ?? 0) - dt * 2.6);
    this.post.final.u.uWhite.value = Math.max(Math.max(0, (this.dive - .62) / .38) ** 2, this.flash ** 2 * .9);
    this.rule?.(t, dt);   // 停电的时候，哪些亮、哪些灭由 blackout.js 说了算
    this.draw();
  }

  draw() {
    const { renderer } = this;
    renderer.setRenderTarget(this.post.main);
    renderer.clear();
    renderer.render(this.inner ?? this.scene, this.camera);
    this.post.render(renderer, this.time);
  }

  /** 从屋子中间朝某个方向拍一张：转过去画一帧，存下来再转回来，中间不会被看到 */
  snapshot(yaw, pitch, same) { // same：不管窗口宽窄，拍到的都和横着的屏幕一样大、一样高低
    const L = this.look, look = { yaw: L.yaw, pitch: L.pitch, fx: L.fx, fy: L.fy }, me = {}, { onzone } = this;
    for (const k of ["focus", "zoom", "wantZoom", "sx", "sy", "panX", "panY", "zone"]) me[k] = this[k];
    Object.assign(L, { yaw, pitch, fx: 0, fy: 0 });
    Object.assign(this, { focus: 0, zoom: 1, wantZoom: 1, sx: 0, sy: 0, panX: 0, panY: 0, onzone: null });
    this.post.final.u.uWhite.value = 0;
    this.frame();
    let up = 0;
    if (same) { const { h, cy } = this.base; this.zoom = this.wantZoom = Math.min(h, h * innerWidth / innerHeight * .75) / 1.067; this.frame(); up = (-.03 - cy) / this.h; }
    this.draw();
    const s = this.renderer.domElement, w = Math.min(s.width, s.height * 4 / 3), h = w * 3 / 4, c = canvas(1200, 900);
    c.getContext("2d").drawImage(s, (s.width - w) / 2, (s.height - h) / 2 - up * s.height, w, h, 0, 0, 1200, 900);
    Object.assign(L, look);
    Object.assign(this, me, { onzone });
    this.frame();
    this.draw();
    return c;
  }

  /** 凑近看一样东西 */
  lean([x, y, z], zoom) {
    const d = new THREE.Vector3(x, y, z).sub(this.camera.position);
    this.look.face(Math.atan2(d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)) - Math.atan(this.base.cy));
    this.pin = [0, 0];
    this.wantZoom = zoom;
  }

  run() {
    let last = performance.now(), sum = 0, count = 0;
    const loop = now => {
      this.raf = requestAnimationFrame(loop);
      if (now - last < 12) return; // 高刷屏上限制在 60 到 80 帧，省电
      const dt = Math.min(.05, (now - last) / 1000);
      if (now - last < 250) { sum += now - last; count++; } // 窗口被挡住时系统会降帧，不算数
      last = now;
      this.frameTick(dt);
      if (count === 50) { // 跑不动就降分辨率
        const ms = sum / count;
        sum = count = 0;
        this.slow = ms > 27 ? this.slow + 1 : 0;
        if (this.slow >= 2 && this.scaleDown > .55) { this.scaleDown *= .8; this.slow = 0; this.resize(); }
      }
    };
    this.raf = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", this.wake = () => {
      cancelAnimationFrame(this.raf);
      if (!this.monitor.guest) this.monitor.rest(document.hidden || !!this.asleep); // 停电的时候屏幕归 blackout.js 管
      if (document.hidden || this.asleep) this.neko.quiet(); else { last = performance.now(); sum = count = 0; this.raf = requestAnimationFrame(loop); }
    });
  }
  /** 上面盖着网页的时候不画，省电 */
  sleep(on) { this.asleep = on; this.wake(); }

  /** 实测画一帧要多久（毫秒）；够快就开双三次取样和轻微锐化，之后还会换细底图 */
  measure() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    const draw = () => { this.frameTick(.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    draw(); draw();
    const t = performance.now();
    draw(); draw(); draw();
    const ms = (performance.now() - t) / 3;
    this.quick = !this.lite && ms < 14;
    this.shared.uFine.value = this.quick ? 1 : 0;
    this.post.final.u.uSharp.value = this.quick ? .12 : 0;
    return ms;
  }

  /** 开场前量一次。没有显卡加速时会非常慢，那就不该硬跑 */
  probe() {
    const ms = this.measure();
    if (ms > 26) { this.scaleDown = .7; this.resize(); }
    return ms;
  }

  /** 镜头扎进显示器。网页还没来就先贴近屏幕等着，来了再扎到底 */
  async enter(ready) {
    this.goal = { p: [room.screen.c[0], room.screen.c[1], room.screen.c[2] + .13], yaw: 0, pitch: 0 };
    this.diving = true;
    this.reach = .62;
    await ready;
    this.reach = 1;
    for (const t = performance.now(); this.diving && this.dive < 1 && performance.now() - t < 650;) await rest(30); // 画面卡的时候也不多等
  }
  leave() { this.diving = false; }

  /** 打开投影图库：转向右墙，画面飞出来；收起时转回打开前的方向 */
  showGallery(i) {
    this.before = this.look.aim ?? { yaw: this.look.yaw, pitch: this.look.pitch };
    this.look.take(YAW);
    this.unzoom();
    this.gallery.open(i);
  }
  hideGallery() {
    this.gallery.close();
    this.monitor.seek(this.gallery.picked, true);
    this.unzoom();
    this.look.face(this.before.yaw, this.before.pitch);
  }
  /** 抽一本书：转过去，书飞到面前 */
  takeBook(i) {
    this.unzoom();
    this.look.take(...this.shelf.facing(i));
    this.shelf.take(i);
  }
  putBook() { this.unzoom(); this.shelf.put(); }
  /** 随便一本，尽量挑画面里看得到的 */
  anyBook() {
    const d = this.camera.getWorldDirection(new THREE.Vector3()), all = [...Array(this.shelf.count).keys()], seen = all.filter(i => this.shelf.toward(i, d) > .93), from = seen.length > 5 ? seen : all;
    return from[Math.floor(Math.random() * from.length)];
  }

  /** 这一面墙已经完整露面了 */
  shown(key) { const m = this.meshes[key]; return !!m.userData.ready && m.material.uniforms.uShow.value >= 1; }

  /** 墙上离视线最近的那张 */
  facing() { return this.gallery.nearest(this.camera.getWorldDirection(new THREE.Vector3())); }

  recolor() { this.scheme = (this.scheme + 1) % SCHEMES.length; }
}

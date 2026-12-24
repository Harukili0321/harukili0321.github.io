// 总装：把渲染好的光影投影到简模上，叠加实时的部分，管镜头
import * as THREE from "three";
import room from "./room.json";
import { City } from "./city.js";
import { Loader, world } from "./gl.js";
import { Hologram } from "./hologram.js";
import { Post } from "./post.js";
import { Guide, Props } from "./props.js";
import { TV } from "./tv.js";

// 房间的底图是从固定机位渲染的；按同一机位投回几何体上，镜头小幅移动时就有真实的前后遮挡
const ROOM = /* glsl */ `
uniform sampler2D tBase, tTv, tNh;
uniform vec3 uEye, uTv; uniform vec4 uRect;
uniform float uNeon, uHolo, uFlash, uBase;
void main() {
  vec3 d = vW - uEye;
  vec2 uv = (d.xy / -d.z - uRect.xz) / (uRect.yw - uRect.xz);
  uv.y = 1. - uv.y;
  vec3 c = dec(texture(tBase, uv).rgb, ${room.scale.base.toFixed(3)});
  vec3 t = dec(texture(tTv, uv).rgb, ${room.scale.tv.toFixed(3)});
  vec3 k = pow(texture(tNh, uv).rgb, vec3(2.2)) * vec3(${room.scale.neon.toFixed(3)}, ${room.scale.holo.toFixed(3)}, ${room.scale.core.toFixed(3)});
  c *= uBase * (1. + uFlash * vec3(.9, 1.5, 2.1));
  c += t * uTv + vec3(k.r, k.b, k.b * .62) * uNeon + vec3(.10, .78, 1.) * k.g * uHolo;
  o = vec4(c, 1.);
}`;

const lerp = THREE.MathUtils.lerp, ease = t => t * t * (3 - 2 * t);

export class Stage {
  constructor(canvas, channels, { calm, lite }) {
    this.calm = calm;
    this.lite = lite;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", stencil: false, depth: false });
    this.renderer.setClearColor(0x05070b, 1);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = true;
    this.tv = new TV(channels);
    this.guide = new Guide(channels);
    this.holo = new Hologram();
    this.props = new Props();
    this.post = new Post(lite);
    this.ray = new THREE.Raycaster();
    this.time = 0;
    this.look = new THREE.Vector2();
    this.lookAt = new THREE.Vector2();
    this.focus = 0; this.wantFocus = 0;
    this.dive = 0; this.diving = false;
    this.neon = 1;
    this.scaleDown = 1;
    this.slow = 0;
    this.shared = {
      uEye: { value: new THREE.Vector3(...room.eye) }, uTv: { value: new THREE.Color(0, 0, 0) }, uNeon: { value: 1 }, uHolo: { value: 0 }, uFlash: { value: 0 }, uBase: { value: 1 },
    };
    this.sets = {};
  }

  get view() { return innerWidth / innerHeight >= 1 ? "wide" : "tall"; }

  async load(tell) {
    this.loader = new Loader("/room/", tell);
    const bin = this.loader.bytes("room.bin", 300000).then(b => b.arrayBuffer());
    const city = this.loader.texture("city", { guess: 180000 }), depth = this.loader.texture("city-depth", { guess: 12000 });
    const set = this.fetchSet(this.view), fonts = document.fonts.load('24px "HK Pixel"', "频道拼图HARUKILI").catch(() => {});
    const buf = await bin;
    this.meshes = {};
    for (const key of ["bg", "fg"]) {
      const m = room.geo[key], g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Uint16Array(buf, m.at, m.verts * 3), 3, true));
      g.setIndex(new THREE.BufferAttribute(m.wide ? new Uint32Array(buf, m.index, m.tris * 3) : new Uint16Array(buf, m.index, m.tris * 3), 1));
      const n = new Float32Array(m.verts * 3);
      g.setAttribute("normal", new THREE.BufferAttribute(n, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(m.verts * 2), 2));
      const mat = world(ROOM, { ...this.shared, tBase: { value: null }, tTv: { value: null }, tNh: { value: null }, uRect: { value: new THREE.Vector4() } }, { side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.set(...m.lo);
      mesh.scale.set(...m.hi.map((h, i) => h - m.lo[i]));
      mesh.frustumCulled = false;
      this.meshes[key] = mesh;
      this.scene.add(mesh);
    }
    this.city = new City(await city, await depth, this.tv.tex, this.lite);
    this.scene.add(this.city.glass, this.tv.group, this.guide.mesh, this.holo.group, this.props.group);
    await Promise.all([set, fonts]);
    this.useSet(this.view);
    this.tv.drawLed();
    this.guide.draw();
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  fetchSet(view) {
    return (this.sets[view] ??= Promise.all(["bg", "fg"].flatMap(l => ["base", "tv", "nh"].map(k => this.loader.texture(`${view}-${l}-${k}`)))).then(t => ({ bg: t.slice(0, 3), fg: t.slice(3) })));
  }

  async useSet(view) {
    const set = await this.fetchSet(view);
    if (view !== this.view) return;
    for (const key of ["bg", "fg"]) {
      const u = this.meshes[key].material.uniforms, p = room.plates[`${view}_${key}`];
      [u.tBase.value, u.tTv.value, u.tNh.value] = set[key];
      u.uRect.value.set(...p);
    }
    this.shownView = view;
  }

  resize() {
    const w = innerWidth, h = innerHeight, cap = this.lite ? 1.6 : 2;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap) * this.scaleDown);
    this.renderer.setSize(w, h, false);
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.size(s.x, s.y);
    this.px = s.y;
    if (this.meshes && this.view !== this.shownView) this.useSet(this.view);
  }

  /** 镜头位置和画幅（正切坐标），随频道和「钻进电视」变化 */
  frame() {
    const a = innerWidth / innerHeight, wide = a >= 1, f = ease(this.focus), d = this.dive * this.dive * (3 - 2 * this.dive);
    let h, cy, cx = 0, z = room.eye[2], y = room.eye[1], x = 0;
    if (wide) {
      h = Math.min(.97, 1.90 / a);
      cy = lerp(-.108, -.060, f);
      cx = lerp(Math.max(0, 1.6 - a) * .34, .10 + Math.max(0, 1.6 - a) * .12, f);
      z = lerp(z, 1.13, f);
      y = lerp(y, 1.255, f);
    } else {
      h = Math.min(1.40, .90 / a);
      cy = lerp(-.150, -.185, f) - Math.max(0, .62 - a) * .12;
      z = lerp(z, 1.33, f);
    }
    const sway = this.calm ? 0 : 1, t = this.time;
    const lx = this.look.x * .050 + Math.sin(t * .23) * .0045 * sway, ly = this.look.y * .022 + Math.sin(t * .31 + 1) * .0028 * sway;
    x += lx; y += ly;
    const dist = z - room.tv.c[2];
    cx -= lx / dist * .86; cy -= ly / dist * .86;
    if (d > 0) {
      const s = room.screen.c;
      x = lerp(x, s[0], d); y = lerp(y, s[1], d); z = lerp(z, s[2] + .20, d);
      cx = lerp(cx, 0, d); cy = lerp(cy, 0, d);
    }
    this.camera.position.set(x, y, z);
    this.camera.updateMatrixWorld();
    const n = .03, far = 12, hh = h / 2, hw = hh * a;
    this.camera.projectionMatrix.makePerspective((cx - hw) * n, (cx + hw) * n, (cy + hh) * n, (cy - hh) * n, n, far);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    return h;
  }

  pick(px, py) {
    this.ray.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), this.camera);
    const hits = this.ray.intersectObjects([this.tv.screen, ...this.tv.group.children.filter(o => o.name === "knob"), this.guide.mesh], false);
    const h = hits[0];
    if (!h) return null;
    return h.object.name === "guide" ? { name: "guide", row: this.guide.rowAt(h.uv) } : { name: h.object.name };
  }

  tune(i, quick) {
    this.tv.tune(i, quick);
    this.guide.index = i;
    this.guide.draw();
    this.holo.show(this.tv.channels[i].holo);
    this.wantFocus = i === 0 ? 0 : 1;
  }

  frameTick(dt) {
    const t = (this.time += dt), { tv, renderer } = this;
    this.look.lerp(this.lookAt, 1 - Math.exp(-dt * 4.5));
    this.focus += (this.wantFocus - this.focus) * (1 - Math.exp(-dt * 3.2));
    if (this.diving) this.dive = Math.min(1, this.dive + dt / .95);

    // 霓虹灯管偶尔接触不良
    const n = Math.sin(t * 1.7) * Math.sin(t * .43 + 2) * Math.sin(t * .29);
    const want = this.calm ? 1 : n > .80 ? (Math.random() < .5 ? .25 : 1) : .97 + .03 * Math.sin(t * 50);
    this.neon += (want - this.neon) * Math.min(1, dt * 40);

    const h = this.frame(), cam = this.camera.position, px = this.px / h * (1 / 1);
    tv.on = this.started;
    tv.update(t, dt, this.neon);
    this.holo.update(t, this.started ? dt : 0, cam, px);
    this.guide.update(t, this.started ? 1 : .0);
    this.props.update(t, tv, this.neon, px);
    this.city.update(renderer, t, dt, cam, tv.light, this.neon, this.calm);

    const s = this.shared, f = this.city.flash ** 2;
    s.uTv.value.copy(tv.light).multiplyScalar(1.7 + this.dive * 2);
    s.uNeon.value = this.neon;
    s.uHolo.value = this.started ? this.holo.level * 1.5 : 0;
    s.uFlash.value = f;
    this.post.final.u.uWhite.value = Math.max(0, (this.dive - .62) / .38) ** 2;

    renderer.setRenderTarget(this.post.main);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    this.post.render(renderer, t);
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
    document.addEventListener("visibilitychange", () => {
      cancelAnimationFrame(this.raf);
      if (!document.hidden) { last = performance.now(); sum = count = 0; this.raf = requestAnimationFrame(loop); }
    });
  }

  /** 实测画一帧要多久（毫秒）。没有显卡加速时会非常慢，那就不该硬跑 */
  probe() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    const draw = () => { this.frameTick(.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    draw(); draw();
    const t = performance.now();
    draw(); draw(); draw();
    const ms = (performance.now() - t) / 3;
    if (ms > 26) { this.scaleDown = .7; this.resize(); }
    return ms;
  }

  enter() {
    this.diving = true;
    return new Promise(done => setTimeout(done, 960));
  }
  leave() { this.diving = false; this.dive = 0; }
}

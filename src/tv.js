// 电视：节目画面画在一张小画布上，再由着色器变成显像管；画面的平均颜色会照亮整间屋子
import * as THREE from "three";
import room from "./room.json";
import { ADD, world } from "./gl.js";

const PW = 512, PH = 384;          // 节目画布
const LW = 128, LH = 96;           // 像素画用的小画布，放大 4 倍
const FONT = '"HK Pixel", "MiSans", "Microsoft YaHei", sans-serif';

const CRT = /* glsl */ `
uniform sampler2D tScreen;
uniform float uTime, uGlitch, uSnow, uPower, uGain, uNeon;
vec3 tap(vec2 uv) { return toLinear(texture(tScreen, uv).rgb); }
void main() {
  vec2 uv = vUv, c = uv - .5;
  float g = uGlitch, k = floor(uTime * 26.);
  uv.x += (vnoise(vec2(uv.y * 34., k)) - .5) * .30 * g * g + (hash2(vec2(floor(uv.y * 14.), k)) - .5) * .12 * g;
  uv.y = fract(uv.y + g * g * .45 * sin(uTime * 7.));
  uv.x += sin(uv.y * 230. + uTime * 60.) * .0007;
  float ca = .0013 + .012 * g + dot(c, c) * .003;
  vec3 v = vec3(tap(uv + vec2(ca, 0.)).r, tap(uv).g, tap(uv - vec2(ca, 0.)).b);
  v = mix(v, tap(uv + vec2(.0022, 0.)), .28);

  vec2 np = floor(vec2(uv.x * 260., uv.y * 200.));
  float n = grain(ivec2(np), int(k)), line = grain(ivec2(7, int(np.y)), int(k));
  vec3 snow = vec3(.80, .92, 1.) * (n * n * .95 + step(.93, line) * n * .7);
  float s = clamp(max(uSnow * (.86 + .14 * sin(uTime * 3.)), g * .92), 0., 1.);
  vec2 osd = abs((vUv - vec2(.5, .50)) * vec2(1., 1.));
  s *= 1. - uSnow / .74 * step(max(osd.x / .27, osd.y / .115), 1.) * (1. - g);
  v = mix(v, snow, s);

  // 扫描线和荫罩；画得太小时自动淡掉，免得起摩尔纹
  float fy = fwidth(vUv.y) * 200., fx = fwidth(vUv.x) * 190.;
  v *= mix(1., mix(.50, 1.34, .5 + .5 * cos(vUv.y * 200. * 6.28318)), smoothstep(.75, .25, fy));
  float tri = fract(vUv.x * 190.) * 3.;
  vec3 mask = vec3(smoothstep(1.1, .3, abs(tri - .5)), smoothstep(1.1, .3, abs(tri - 1.5)), smoothstep(1.1, .3, abs(tri - 2.5)));
  v *= mix(vec3(1.), .55 + mask * .85, smoothstep(.5, .15, fx));
  v *= 1. + .05 * sin((vUv.y + uTime * .13) * 6.28318) + (n - .5) * .05;
  v *= 1. - 1.25 * dot(c, c) * dot(c, c) * 2.2;

  // 开机：一条亮线撑开
  float open = smoothstep(0., 1., uPower);
  float win = smoothstep(open * .5 + .004, open * .5 - .004, abs(c.y)) * step(.001, uPower);
  v = v * win + vec3(.7, .95, 1.) * exp(-abs(c.y) * 160.) * (1. - open) * step(.001, uPower) * 6.;
  v += vec3(.006, .012, .015);

  // 玻璃上的反光：左边霓虹、右上天光
  vec3 rfl = vec3(1., .09, .05) * smoothstep(.10, .0, abs(c.x + .43 + c.y * .05)) * smoothstep(.5, .1, abs(c.y - .08)) * .055 * uNeon;
  rfl += vec3(.25, .75, .9) * smoothstep(.30, .0, length((c - vec2(.40, .40)) * vec2(1., 1.6))) * .035;
  o = vec4(v * uGain + rfl, 1.);
}`;

const LED = /* glsl */ `
uniform sampler2D tMap; uniform float uGain;
void main() { o = vec4(toLinear(texture(tMap, vUv).rgb) * uGain, 1.); }`;

/** 和 room.py 里同一条公式：圆角矩形一圈圈缩到中心，中间鼓出来 */
function screenGeometry({ w, h, r, bulge }) {
  const n = 9, ring = [];
  for (const [sx, sy, a0] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]]) {
    for (let i = 0; i < n; i++) {
      const a = (a0 + 90 * i / (n - 1)) * Math.PI / 180;
      ring.push([sx * (w / 2 - r) + r * Math.cos(a), sy * (h / 2 - r) + r * Math.sin(a)]);
    }
  }
  const pos = [], uv = [], idx = [], R = 16, m = ring.length;
  const put = (x, y, s) => { pos.push(x, y, bulge * (1 - s * s)); uv.push(x / w + .5, y / h + .5); };
  for (let k = 0; k < R; k++) for (const [x, y] of ring) { const s = 1 - k / R; put(x * s, y * s, s); }
  put(0, 0, 0);
  for (let k = 0; k < R; k++) for (let i = 0; i < m; i++) {
    const j = (i + 1) % m, a = k * m + i, b = k * m + j;
    if (k === R - 1) idx.push(a, b, R * m); else idx.push(a, b, b + m, a, b + m, a + m);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const texOf = c => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
};

// ---- 台标：风起云涌
function cloudStrip(seed, base, bumps, body, rim) {
  const c = canvas(LW * 2, LH), x = c.getContext("2d", { willReadFrequently: true });
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const paint = (dy, color) => {
    s = seed;
    x.fillStyle = color;
    for (let i = 0; i < bumps; i++) {
      const cx = rnd() * LW * 2, r = 5 + rnd() * 15, cy = base + rnd() * 9 + r * .4;
      for (const o of [-LW * 2, 0, LW * 2]) { x.beginPath(); x.arc(cx + o, cy + dy, r, 0, 7); x.fill(); }
    }
    x.fillRect(0, base + 15 + dy, LW * 2, LH);
  };
  paint(0, rim);
  paint(2, body);
  const d = x.getImageData(0, 0, c.width, c.height);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 127 ? 255 : 0;
  x.putImageData(d, 0, 0);
  return c;
}

export class TV {
  constructor(channels) {
    this.channels = channels;
    this.canvas = canvas(PW, PH);
    this.ctx = this.canvas.getContext("2d");
    this.small = canvas(LW, LH);
    this.sx = this.small.getContext("2d");
    this.tex = texOf(this.canvas);
    this.probe = canvas(8, 6);
    this.px = this.probe.getContext("2d", { willReadFrequently: true });
    this.avg = new THREE.Color(0, 0, 0);
    this.want = new THREE.Color(0, 0, 0);
    this.index = 0;
    this.glitch = 0;
    this.power = 0;
    this.osd = 0;
    this.drawnAt = this.probedAt = -1;
    this.videos = new Map();
    this.clouds = [
      [cloudStrip(77, 42, 22, "#0d5061", "#147084"), 7],
      [cloudStrip(311, 56, 18, "#168a98", "#35c3cb"), 15],
      [cloudStrip(905, 73, 15, "#a9c9c6", "#e2efe6"), 30],
    ];

    this.group = new THREE.Group();
    const s = room.screen;
    this.screen = new THREE.Mesh(screenGeometry(s), world(CRT, {
      tScreen: { value: this.tex }, uTime: { value: 0 }, uGlitch: { value: 0 }, uSnow: { value: 0 }, uPower: { value: 0 }, uGain: { value: 1.08 }, uNeon: { value: 1 },
    }));
    this.screen.position.set(...s.c);
    this.screen.name = "screen";

    this.led = canvas(160, 80);
    this.ledTex = texOf(this.led);
    const l = new THREE.Mesh(new THREE.PlaneGeometry(room.led.w, room.led.h), world(LED, { tMap: { value: this.ledTex }, uGain: { value: 2.6 } }));
    l.position.set(...room.led.c);

    // 旋钮上的指针会转；旋钮本体在底图里
    this.knob = new THREE.Group();
    this.knob.position.set(...room.knob.c);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(.0034, .0125), world("void main() { o = vec4(1.9, .42, .16, 1.); }", {}));
    bar.position.set(0, .0140, .0004);
    this.knob.add(bar);
    this.angle = this.angleOf(0);
    this.turn = this.angle;

    const hit = (name, w, h, x, y, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.set(x, y, z);
      m.name = name;
      this.group.add(m);
      return m;
    };
    hit("knob", .11, .11, room.knob.c[0], room.knob.c[1], room.knob.c[2] + .002);
    this.group.add(this.screen, l, this.knob);
    this.drawLed();
  }

  angleOf(i) { return THREE.MathUtils.degToRad(225 - 27 * (i % 11) - 90); }

  video(ch) {
    if (!ch.clip) return null;
    let v = this.videos.get(ch.id);
    if (!v) {
      v = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, preload: "auto", src: `/${ch.clip}.mp4` });
      v.setAttribute("playsinline", "");
      this.videos.set(ch.id, v);
    }
    return v;
  }

  tune(i, quick) {
    const old = this.channels[this.index];
    this.videos.get(old.id)?.pause();
    this.index = i;
    this.glitch = quick ? 0 : 1;
    this.osd = 3.2;
    this.angle = this.angleOf(i);
    this.video(this.channels[i])?.play().catch(() => {});
    this.drawLed();
    this.drawnAt = -1;
  }

  drawLed() {
    const c = this.led.getContext("2d"), on = "#ff5a2a", off = "#2a0d07";
    c.fillStyle = "#080303";
    c.fillRect(0, 0, 160, 80);
    const SEG = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];
    const digit = (d, x, y, w, h) => {
      const t = 7, m = y + h / 2;
      const s = { a: [x + 3, y, w - 6, t], b: [x + w - t, y + 3, t, h / 2 - 5], c: [x + w - t, m + 2, t, h / 2 - 5], d: [x + 3, y + h - t, w - 6, t], e: [x, m + 2, t, h / 2 - 5], f: [x, y + 3, t, h / 2 - 5], g: [x + 3, m - t / 2, w - 6, t] };
      for (const k in s) { c.fillStyle = SEG[d].includes(k) ? on : off; c.fillRect(...s[k]); }
    };
    const n = this.index;
    digit(Math.floor(n / 10), 74, 14, 32, 54);
    digit(n % 10, 116, 14, 32, 54);
    c.fillStyle = on;
    c.font = `24px ${FONT}`;
    c.fillText("CH", 16, 46);
    this.ledTex.needsUpdate = true;
  }

  drawHome(t) {
    const x = this.sx;
    const bands = ["#04161f", "#062331", "#083244", "#0b4457", "#0f5a6c", "#147585"];
    bands.forEach((b, i) => { x.fillStyle = b; x.fillRect(0, i * 13, LW, 14); });
    x.fillStyle = "#147585";
    x.fillRect(0, 78, LW, 20);
    for (let i = 0; i < 22; i++) { // 风：一道道横掠的亮线
      const y = 5 + (i * 37) % 74, sp = 40 + (i * 53) % 90, len = 6 + (i * 29) % 22;
      x.fillStyle = i % 3 ? "#1c8b99" : "#7fe3e4";
      x.fillRect(Math.floor(LW + 30 - ((t * sp + i * 71) % (LW + 60))), y, len, 1);
    }
    this.clouds.forEach(([c, sp], i) => {
      const o = Math.floor((t * sp) % (LW * 2)), y = Math.round(Math.sin(t * .5 + i * 2) * 1.6);
      x.drawImage(c, -o, y);
      x.drawImage(c, LW * 2 - o, y);
    });
    x.textAlign = "center";
    x.textBaseline = "alphabetic";
    x.font = `24px ${FONT}`;
    x.fillStyle = "#04161f";
    x.fillText("HARUKILI", 65, 40);
    x.fillStyle = "#fff4e2";
    x.fillText("HARUKILI", 64, 38);
    x.font = `12px ${FONT}`;
    x.fillStyle = "#04161f";
    x.fillText("风起云涌", 65, 57);
    x.fillStyle = "#ffb27a";
    x.fillText("风起云涌", 64, 56);
  }

  draw(t) {
    const c = this.ctx, ch = this.channels[this.index];
    c.imageSmoothingEnabled = false;
    const v = this.videos.get(ch.id);
    if (v && v.readyState >= 2) {
      c.imageSmoothingEnabled = true;
      c.drawImage(v, 0, 0, PW, PH);
    } else if (ch.holo === "cloud") {
      this.drawHome(t);
      c.drawImage(this.small, 0, 0, PW, PH);
    } else {
      c.fillStyle = "#0a0d12";
      c.fillRect(0, 0, PW, PH);
    }
    if (ch.holo === "lost") {
      c.fillStyle = "#05070a";
      c.fillRect(110, 146, 292, 92);
      c.fillStyle = "#f2f6f8";
      c.font = `48px ${FONT}`;
      c.textAlign = "center";
      c.fillText("没有信号", 256, 209);
    } else if (this.osd > 0 && this.index > 0) {
      c.font = `48px ${FONT}`;
      c.textAlign = "left";
      const s = `CH ${String(this.index).padStart(2, "0")}  ${ch.title}`;
      c.fillStyle = "#04120a";
      c.fillText(s, 34, 74);
      c.fillStyle = "#6dff9a";
      c.fillText(s, 30, 70);
    }
    this.tex.needsUpdate = true;
  }

  measure() {
    this.px.drawImage(this.canvas, 0, 0, 8, 6);
    const d = this.px.getImageData(0, 0, 8, 6).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += (d[i] / 255) ** 2.2; g += (d[i + 1] / 255) ** 2.2; b += (d[i + 2] / 255) ** 2.2; }
    this.want.setRGB(r / 48, g / 48, b / 48);
    if (this.channels[this.index].holo === "lost") this.want.setRGB(.30, .36, .40);
  }

  update(t, dt, neon) {
    const u = this.screen.material.uniforms;
    if (t - this.drawnAt > 1 / 30 || this.drawnAt < 0) { this.draw(t); this.drawnAt = t; }
    if (t - this.probedAt > .09) { this.measure(); this.probedAt = t; }
    this.osd -= dt;
    this.power = Math.min(1, this.power + dt * 1.7 * (this.on ? 1 : 0));
    this.glitch = Math.max(0, this.glitch - dt * 2.5);
    const lost = this.channels[this.index].holo === "lost" ? .74 : 0;
    const flick = lost || this.glitch > .1 ? .72 + .56 * Math.random() : 1;
    this.avg.lerp(this.want, 1 - Math.exp(-dt * 9));
    this.light ??= new THREE.Color();
    this.light.copy(this.avg).lerp(new THREE.Color(.34, .42, .48), this.glitch * .9).multiplyScalar(flick * this.power);
    u.uTime.value = t;
    u.uGlitch.value = this.glitch;
    u.uSnow.value = lost;
    u.uPower.value = this.power;
    u.uNeon.value = neon;
    this.turn += (this.angle - this.turn) * (1 - Math.exp(-dt * 16));
    this.knob.rotation.z = this.turn;
  }
}

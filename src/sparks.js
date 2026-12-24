// 飘出来的小东西：爱心、星星、花瓣、彩纸、音符、热气……都是同一套粒子，形状画在一张小图里
import * as THREE from "three";
import { canvas, COMMON, OVER, texOf } from "./gl.js";

const MAX = 240, S = 96, TAU = Math.PI * 2, rand = (a, b) => a + Math.random() * (b - a);
const SHAPES = {
  heart(c) { c.beginPath(); c.moveTo(0, 34); c.bezierCurveTo(-46, 4, -38, -34, -16, -32); c.bezierCurveTo(-6, -31, 0, -22, 0, -16); c.bezierCurveTo(0, -22, 6, -31, 16, -32); c.bezierCurveTo(38, -34, 46, 4, 0, 34); c.fill(); },
  star(c) {
    c.beginPath();
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4, b = a + TAU / 4; if (!i) c.moveTo(42, 0); c.quadraticCurveTo((Math.cos(a) + Math.cos(b)) * 6, (Math.sin(a) + Math.sin(b)) * 6, Math.cos(b) * 42, Math.sin(b) * 42); }
    c.fill();
  },
  petal(c) { c.beginPath(); c.moveTo(0, 34); c.bezierCurveTo(-30, 14, -26, -28, -6, -34); c.lineTo(0, -26); c.lineTo(6, -34); c.bezierCurveTo(26, -28, 30, 14, 0, 34); c.fill(); },
  paper(c) { c.fillRect(-28, -14, 56, 28); },
  note(c) {
    c.beginPath(); c.ellipse(-10, 24, 15, 11, -.35, 0, TAU); c.fill(); c.fillRect(1, -36, 6, 60); c.beginPath(); c.moveTo(4, -36); c.quadraticCurveTo(10, -18, 28, -12);
    c.quadraticCurveTo(30, 0, 22, 10); c.quadraticCurveTo(24, -4, 4, -12); c.fill();
  },
  paw(c) { c.beginPath(); c.ellipse(0, 14, 21, 17, 0, 0, TAU); c.fill(); for (const [x, y] of [[-26, -6], [-10, -23], [10, -23], [26, -6]]) { c.beginPath(); c.ellipse(x, y, 8, 11, x * .012, 0, TAU); c.fill(); } },
  feather(c) {
    c.beginPath(); c.moveTo(-36, 24); c.quadraticCurveTo(-18, -32, 38, -28); c.quadraticCurveTo(22, 18, -36, 24); c.fill();
    c.globalCompositeOperation = "destination-out"; c.lineWidth = 3; c.beginPath(); c.moveTo(-30, 20); c.quadraticCurveTo(0, 0, 32, -24); c.stroke();
  },
  bolt(c) { c.beginPath(); c.moveTo(10, -40); c.lineTo(-22, 6); c.lineTo(-2, 6); c.lineTo(-10, 40); c.lineTo(24, -8); c.lineTo(3, -8); c.closePath(); c.fill(); },
  mail(c) { c.fillRect(-34, -22, 68, 44); c.globalCompositeOperation = "destination-out"; c.lineWidth = 5; c.beginPath(); c.moveTo(-34, -20); c.lineTo(0, 6); c.lineTo(34, -20); c.stroke(); },
  z(c) { c.lineWidth = 11; c.lineJoin = "round"; c.beginPath(); c.moveTo(-22, -26); c.lineTo(24, -26); c.lineTo(-24, 26); c.lineTo(24, 26); c.stroke(); },
  puff(c) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 44); g.addColorStop(0, "rgb(255 255 255 / .55)"); g.addColorStop(.5, "rgb(255 255 255 / .22)");
    g.addColorStop(1, "rgb(255 255 255 / 0)"); c.fillStyle = g; c.fillRect(-48, -48, 96, 96);
  },
  streak(c) {
    const g = c.createLinearGradient(-46, 0, 46, 0); g.addColorStop(0, "rgb(255 255 255 / 0)"); g.addColorStop(.5, "rgb(255 255 255 / .8)");
    g.addColorStop(1, "rgb(255 255 255 / 0)"); c.fillStyle = g; c.fillRect(-46, -2, 92, 4);
  },
};
const KINDS = Object.keys(SHAPES);

export class Sparks {
  constructor() {
    const c = canvas(S * KINDS.length, S), x = c.getContext("2d");
    KINDS.forEach((k, i) => { x.save(); x.beginPath(); x.rect(i * S, 0, S, S); x.clip(); x.translate((i + .5) * S, S / 2); x.fillStyle = x.strokeStyle = "#fff"; SHAPES[k](x); x.restore(); });
    const g = new THREE.BufferGeometry(), arr = n => new THREE.BufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", arr(3));
    g.setAttribute("look", arr(4)); // 形状、角度、大小（米）、透明度
    g.setAttribute("tint", arr(3));
    this.u = { tMap: { value: texOf(c, true) }, uPx: { value: 1 } };
    this.points = new THREE.Points(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, ...OVER, uniforms: this.u,
      vertexShader: /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix; uniform float uPx;
in vec3 position, tint; in vec4 look; out vec4 vL; out vec3 vT;
void main() {
  vec4 v = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(uPx * look.z / -v.z, 1., 400.);
  vL = look; vT = tint;
}`,
      fragmentShader: COMMON + /* glsl */ `
in vec4 vL; in vec3 vT; uniform sampler2D tMap; out vec4 o;
void main() {
  float c = cos(vL.y), s = sin(vL.y);
  vec2 p = mat2(c, -s, s, c) * (gl_PointCoord - .5);
  if (max(abs(p.x), abs(p.y)) > .5) discard;
  float a = texture(tMap, vec2((vL.x + .5 + p.x) / ${KINDS.length}., .5 - p.y)).a * vL.w;
  o = vL.x > ${KINDS.indexOf("puff") - .5} ? vec4(vT * a * .34, a * .30) : vec4(unfilm(vT * .74) * a, a);   // 热气和风是半透明的，不能当成实色；太亮的颜色淡出时会偏红，压一点
}`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 45;
    this.list = [];
    this.off = false; // 减弱动态效果时不放
  }

  /** 放一把。p 从哪儿；o：n 几个、v 初速、wide 散开多少、size、life、colors、fall 往下掉、drag 空气阻力、spin、turn 固定的角度、path(位置, 秒, 第几个) 自己定路线 */
  burst(kind, p, { n = 1, v = [0, .3, 0], wide = .2, from = .01, size = .03, life = 1.2, colors = ["#ffffff"], fall = 0, drag = 1.2, spin = 0, wait = 0, grow = 0, alpha = 1, turn, path } = {}) {
    if (this.off) return;
    for (let i = 0; i < n && this.list.length < MAX; i++) {
      this.list.push({
        i, kind: KINDS.indexOf(kind), c: new THREE.Color().setStyle(colors[i % colors.length]), t: -wait * i, life: life * rand(.8, 1.2), size: size * rand(.75, 1.25),
        p: new THREE.Vector3(p.x + rand(-from, from), p.y + rand(-from, from), p.z + rand(-from, from)),
        v: new THREE.Vector3(v[0] + rand(-wide, wide), v[1] + rand(-wide, wide) * .7, v[2] + rand(-wide, wide)),
        a: turn ?? rand(-.5, .5) + (spin ? rand(0, TAU) : 0), spin: spin * rand(-1, 1), fall, drag, grow, alpha, path,
      });
    }
  }

  update(dt, px) {
    this.u.uPx.value = px;
    const { position, look, tint } = this.points.geometry.attributes;
    this.list = this.list.filter(s => s.t < s.life);
    this.points.visible = this.list.length > 0;
    this.points.geometry.setDrawRange(0, this.list.length);
    this.list.forEach((s, i) => {
      s.t += dt;
      const f = Math.max(0, s.t / s.life);
      if (s.t > 0) {
        if (s.path) s.path(s.p, s.t, s.i);
        else { s.v.y -= s.fall * dt; s.v.multiplyScalar(Math.exp(-s.drag * dt)); s.p.addScaledVector(s.v, dt); }
        s.a += s.spin * dt;
      }
      position.setXYZ(i, s.p.x, s.p.y, s.p.z);
      look.setXYZW(i, s.kind, s.a, s.size * (1 + s.grow * f) * Math.min(1, .3 + s.t * 7), s.t <= 0 || f >= 1 ? 0 : s.alpha * Math.min(1, f * 12, (1 - f) * 2.6));
      tint.setXYZ(i, s.c.r, s.c.g, s.c.b);
    });
    if (this.list.length) position.needsUpdate = look.needsUpdate = tint.needsUpdate = true;
  }
}

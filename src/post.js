// 后期：光晕、调色、颗粒
import * as THREE from "three";
import { EXPOSURE, Pass } from "./gl.js";

const DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
// 主画面的透明通道是「后期强度」：房间写 1；屏幕和图片写 0，不泛光、不加暗角和颗粒，颜色和原图一致
vec3 s(vec2 d) { vec4 c = texture(tSrc, vUv + d * uPx); return min(c.rgb, vec3(24.)) * (uFirst > .5 ? c.a : 1.); }
void main() {
  vec3 a = s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1));
  vec3 b = s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, -2)) + s(vec2(0, 2)), c = s(vec2(0));
  vec3 v = a * .1875 + b * .0375 + c * .10;
  if (uFirst > .5) { float l = max(v.r, max(v.g, v.b)); v *= smoothstep(.35, 1.7, l); }
  o = vec4(v, 1.);
}`;

const UP = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uPx; uniform float uK;
void main() {
  vec3 v = texture(tSrc, vUv).rgb * 4.;
  for (int i = 0; i < 4; i++) {
    float x = i < 2 ? -1. : 1., y = (i & 1) == 0 ? -1. : 1.;
    v += texture(tSrc, vUv + vec2(x, y) * uPx).rgb;
    v += (i == 0 ? texture(tSrc, vUv + vec2(-1., 0.) * uPx).rgb : i == 1 ? texture(tSrc, vUv + vec2(1., 0.) * uPx).rgb : i == 2 ? texture(tSrc, vUv + vec2(0., -1.) * uPx).rgb : texture(tSrc, vUv + vec2(0., 1.) * uPx).rgb) * 2.;
  }
  o = vec4(v / 16. * uK, 1.);
}`;

const FINAL = /* glsl */ `
uniform sampler2D tMain, tBloom; uniform float uTime, uExposure, uBloom, uWhite, uGrain, uSharp; uniform vec2 uRes;
vec3 film(vec3 x, float w) { // 特别亮的灯会往白里过渡；w 是后期强度，图片和屏幕不做这一步，颜色才和原图一致
  x = max(x * uExposure, 0.);
  float p = max(x.r, max(x.g, x.b));
  x = mix(x, vec3(p), clamp((p - .9) / 7., 0., .75) * w);
  return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
}
void main() {
  vec2 d = vUv - .5;
  float w = texture(tMain, vUv).a;
  vec2 ca = d * dot(d, d) * .0018 * w, px = 1. / uRes;
  vec3 c = vec3(texture(tMain, vUv + ca).r, texture(tMain, vUv).g, texture(tMain, vUv - ca).b);
  if (uSharp * w > .01) { // 轻微锐化。结果不许超出上下左右四点的明暗，所以不会有白边；屏幕和图片（w 接近 0）不动
    vec3 n = texture(tMain, vUv + vec2(0., px.y)).rgb, s = texture(tMain, vUv - vec2(0., px.y)).rgb, e = texture(tMain, vUv + vec2(px.x, 0.)).rgb, l = texture(tMain, vUv - vec2(px.x, 0.)).rgb;
    c = clamp(c + (c * 4. - n - s - e - l) * uSharp * w, min(c, min(min(n, s), min(e, l))), max(c, max(max(n, s), max(e, l))));
  }
  c += texture(tBloom, vUv).rgb * uBloom * mix(.05, 1., w);
  c *= 1. - smoothstep(.35, .95, length(d * vec2(1., .92))) * .42 * w;
  c = film(max(c - .0022, 0.), w);
  c = mix(c, vec3(1.), uWhite);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  float n = hash2(vUv * uRes + fract(uTime) * 91.7) - .5;
  o = vec4(c + n * uGrain * (1. - c * .6) * mix(.15, 1., w), 1.);
}`;

export class Post {
  constructor(lite) {
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lite ? 2 : 4, depthBuffer: true });
    this.levels = [...Array(lite ? 5 : 6)].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.down = new Pass(DOWN, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = new Pass(UP, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 1 } });
    Object.assign(this.up.mat, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.final = new Pass(FINAL, {
      tMain: { value: this.main.texture }, tBloom: { value: this.levels[0].texture }, uTime: { value: 0 }, uExposure: { value: EXPOSURE }, uBloom: { value: .17 },
      uWhite: { value: 0 }, uGrain: { value: .022 }, uSharp: { value: 0 }, uRes: { value: new THREE.Vector2() },
    });
  }

  size(w, h) {
    this.main.setSize(w, h);
    this.final.u.uRes.value.set(w, h);
    this.levels.forEach((l, i) => l.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  render(renderer, time) {
    const { down, up, levels } = this;
    renderer.autoClear = false;
    let src = this.main;
    levels.forEach((l, i) => {
      down.u.tSrc.value = src.texture;
      down.u.uPx.value.set(1 / src.width, 1 / src.height);
      down.u.uFirst.value = i === 0 ? 1 : 0;
      down.render(renderer, l);
      src = l;
    });
    for (let i = levels.length - 1; i > 0; i--) {
      up.u.tSrc.value = levels[i].texture;
      up.u.uPx.value.set(1 / levels[i].width, 1 / levels[i].height);
      up.u.uK.value = .86;
      up.render(renderer, levels[i - 1]);
    }
    this.final.u.uTime.value = time;
    this.final.render(renderer, null);
    renderer.autoClear = true;
  }
}

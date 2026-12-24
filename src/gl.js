// 全屏通道、着色器公共片段、贴图加载
import * as THREE from "three";
import room from "./room.json";

export const EXPOSURE = 1.2;

export const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2D;
float sq(float x) { return x * x; }   // 别用 pow(x, 2.)：x 为负时有的显卡会算出坏点
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash22(vec2 p) { float n = hash2(p); return vec2(n, hash2(p + n + 17.1)); }
float grain(ivec2 p, int t) {
  uvec3 v = uvec3(p.x, p.y, t) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  return float(v.x >> 8u) / 16777215.;
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return vnoise(p) * .55 + vnoise(p * 2.1 + 7.3) * .3 + vnoise(p * 4.3 + 1.7) * .15; }
vec3 dec(vec3 e, float s) { return pow(e, vec3(2.2)) * s; }
vec3 hdr(vec3 e) { vec3 x = pow(e, vec3(${room.gamma.toFixed(3)})); return ${room.knee.toFixed(3)} * x / (1.0005 - x); } // 和 pack.py 的 enc 互逆
// 后期 film() 的逆运算：图片着色器先定好屏幕上要的颜色，过完后期正好还原成原图
vec3 unfilm(vec3 y) {
  y = clamp(y, 0., .93);
  vec3 a = 2.51 - 2.43 * y, b = .03 - .59 * y, x = (sqrt(b * b + .56 * a * y) - b) / (2. * a);
  float p = max(x.r, max(x.g, x.b)), k = clamp((p - .9) / 7., 0., .75);
  return max((x - p * k) / (1. - k), 0.) / ${EXPOSURE.toFixed(3)} + .0022;
}
// 缩小时取四个错开的点再平均：清楚，又不会闪
vec4 crisp(sampler2D t, vec2 uv) {
  vec2 a = dFdx(uv), b = dFdy(uv);
  return .25 * (texture(t, uv + a * .125 + b * .375, -1.) + texture(t, uv - a * .125 - b * .375, -1.) + texture(t, uv + a * .375 - b * .125, -1.) + texture(t, uv - a * .375 + b * .125, -1.));
}
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
`;

const FS_VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }
`;

const tri = new THREE.BufferGeometry();
tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const quadCam = new THREE.Camera();

/** 画满整个目标的一次着色 */
export class Pass {
  constructor(frag, uniforms) {
    this.u = uniforms;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: "precision highp float;\n" + FS_VERT, fragmentShader: COMMON + "in vec2 vUv;\nout vec4 o;\n" + frag,
      uniforms, depthTest: false, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(tri, this.mat);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }
  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, quadCam);
  }
}

export const world = (frag, uniforms, extra = {}) => new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position; in vec2 uv; in vec3 normal;
out vec3 vW; out vec2 vUv; out vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz; vUv = uv; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  fragmentShader: COMMON + "in vec3 vW; in vec2 vUv; in vec3 vN;\nout vec4 o;\n" + frag,
  uniforms, ...extra,
});

/** 贴图：画布内容每次改完设 needsUpdate */
export const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
export const texOf = (c, mip = false) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.anisotropy = mip ? 4 : 1;
  return t;
};

export const FONT = '"HK Display", "MiSans", "PingFang SC", "Microsoft YaHei UI", sans-serif';

/** 图片盖在场景上：按透明度正常混合；同时把主画面的透明通道（后期强度，见 post.js）降到 0 */
export const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
export const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

// ---- 加载
const AVIF_PROBE = "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=";
let avif;
const canAvif = () => (avif ??= new Promise(done => {
  const im = new Image();
  im.onload = () => done(im.width === 2);
  im.onerror = () => done(false);
  im.src = AVIF_PROBE;
}));

const bitmap = async (blob, opt) => createImageBitmap(blob, opt).catch(() => createImageBitmap(blob));

export function bitmapTexture(bmp, mip = false) {
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.userData.ratio = bmp.width / bmp.height;
  t.generateMipmaps = mip;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.onUpdate = () => { t.onUpdate = null; bmp.close(); }; // 传到显卡后就放掉内存里的那份
  t.needsUpdate = true;
  return t;
}

/** 普通图片（图库的图、立绘）→ 贴图。颜色已经乘过透明度，这样缩放时边缘不会发黑发白 */
export async function picture(url) {
  const r = await fetch(url);
  if (!r.ok || r.headers.get("content-type")?.startsWith("text/html")) throw new Error(`${url}: ${r.status}`);
  const t = bitmapTexture(await bitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "premultiply" }), true);
  t.anisotropy = 8;
  return t;
}

export class Loader {
  constructor(base, onProgress) { this.base = base; this.got = 0; this.need = 0; this.tell = onProgress; }

  async bytes(path, guess) {
    const r = await fetch(this.base + path);
    if (!r.ok || r.headers.get("content-type")?.startsWith("text/html")) throw new Error(`${path}: ${r.status}`);
    const size = Number(r.headers.get("content-length")) || guess;
    this.need += size;
    const chunks = [];
    let mine = 0;
    for (const reader = r.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      mine += value.length;
      this.got += value.length;
      this.tell?.(Math.min(1, this.got / this.need));
    }
    this.need += mine - size;
    return new Blob(chunks);
  }

  /** folders 按顺序试，前一个没有就用后一个 */
  async texture(name, { folders = [""], guess = 200000, red = false } = {}) {
    const ext = (await canAvif()) ? "avif" : "webp";
    let raw;
    for (const [i, f] of folders.entries()) {
      try { raw = await this.bytes(`${f}${name}.${ext}`, guess); break; } catch (e) { if (i === folders.length - 1) throw e; }
    }
    const t = bitmapTexture(await bitmap(new Blob([raw], { type: `image/${ext}` }), { colorSpaceConversion: "none", premultiplyAlpha: "none" }));
    if (red) t.format = THREE.RedFormat; // 灰度图只占四分之一显存
    return t;
  }
}

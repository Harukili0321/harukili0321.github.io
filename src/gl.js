// 全屏通道、着色器公共片段、贴图加载
import * as THREE from "three";

export const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2D;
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

export class Loader {
  constructor(base, onProgress) { this.base = base; this.got = 0; this.need = 0; this.tell = onProgress; }

  async bytes(path, guess) {
    const r = await fetch(this.base + path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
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

  async texture(name, { linear = true, guess = 200000 } = {}) {
    const ext = (await canAvif()) ? "avif" : "webp";
    const raw = await this.bytes(`${name}.${ext}`, guess);
    const blob = new Blob([raw], { type: `image/${ext}` });
    const opt = { colorSpaceConversion: "none", premultiplyAlpha: "none" };
    const bmp = await createImageBitmap(blob, opt).catch(() => createImageBitmap(blob));
    const t = new THREE.Texture(bmp);
    t.flipY = false;
    t.generateMipmaps = false;
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  }
}

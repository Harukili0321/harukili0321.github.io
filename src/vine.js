// 吊兰：从左墙的底图里单独拿出来的一层，叶子和藤有自己的形状。晃的时候只有它自己动，不会把后面的书和相机一起拉歪
import * as THREE from "three";
import data from "./vine.json";

const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// 每根藤挂在盆沿上：越靠下摆得越开，动得也越晚，一根和一根错开。id 是第几根，0 是盆里的叶子
const HANG = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec4 uPush[2]; uniform float uTop, uWind, uTime, uWarm;
in vec3 position; in float id;
out vec3 vW, vN; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz; vN = vec3(0.); vUv = vec2(0., uWarm);                      // 贴图按没动时的位置取
  float d = uTop - w.y, k = d > 0. ? d * (.35 + d) : d * .3, a = uWind * sin(uTime * 1.1 - id * 1.3 - d * 2.5);
  for (int i = 0; i < 2; i++) {                                          // uPush：多用力、每秒摆多快、多久停、过了几秒
    float t = uPush[i].w - id * .06 - max(d, 0.) * .5;
    if (t > 0.) a += uPush[i].x * sin(t * uPush[i].y * (1. + id * .03)) * exp(-t * uPush[i].z);
  }
  w.xyz += vec3(.35, 0., 1.) * a * k;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export class Vine {
  constructor(stage) {
    const { lo, hi, top, v, id, f } = data, g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Uint16Array(bytes(v).buffer), 3, true));
    g.setAttribute("id", new THREE.BufferAttribute(bytes(id), 1));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(f).buffer), 1));
    this.u = { uPush: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uTop: { value: top }, uWind: { value: stage.calm ? 0 : .007 }, uWarm: { value: 0 } };
    this.mesh = new THREE.Mesh(g, stage.layer("vine", HANG, this.u));
    this.mesh.position.set(...lo);
    this.mesh.scale.set(...hi.map((h, i) => h - lo[i]));
    this.mesh.frustumCulled = false;
    this.hot = false;
    this.n = 0;
  }

  /** 推它一下。上一下还没停也没关系，两下叠在一起 */
  push(force = .10) { this.u.uPush.value[this.n++ % 2].set(force, 5.2, 1.1, 0); }

  update(dt) {
    for (const p of this.u.uPush.value) if (p.x && (p.w += dt) > 6) p.x = 0;
    this.u.uWarm.value += ((this.hot ? 1 : 0) - this.u.uWarm.value) * (1 - Math.exp(-dt * 14));
  }
}

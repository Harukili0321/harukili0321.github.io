// 猫娘的小动作：在本来的姿势上加一点起伏，一两秒做完。每条是 [几秒, 做到 q（0 到 1）时挪多少]，side 是往哪边（-1 或 1）
//   tilt 头歪几弧度，nod 头往下，turn 头往旁边，y 整个人往上，x 整个人往旁边，ear 耳朵往后压，big 凑近一点（大几成）。长度都以图高为 1
// 动作要自然、克制：幅度大了，头发会被扯开
const { sin, cos, PI, abs, exp } = Math, ease = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const hold = (q, a = .2, b = .75) => ease(0, a, q) * (1 - ease(b, 1, q));      // 过去、停住、回来

export const MOVES = {
  nod: [.95, q => ({ nod: .0085 * (1 - cos(q * PI * 4)) / 2 })],                                                 // 点两下头
  shake: [1.05, q => { const a = sin(q * PI * 5) * (1 - q); return { turn: .0085 * a, tilt: .018 * a }; }],      // 摇头
  tilt: [1.9, (q, s) => ({ tilt: .075 * s * hold(q), nod: .003 * hold(q) })],                                    // 歪头
  giggle: [1.15, q => { const a = 1 - q; return { y: .0042 * abs(sin(q * PI * 6)) * a, tilt: .014 * sin(q * PI * 6) * a }; }],      // 偷笑，肩膀一抖一抖
  bounce: [.86, q => ({ y: .0125 * abs(sin(q * PI * 2)) * (1 - q * .45), ear: -.004 * sin(q * PI) })],           // 高兴得蹦两下
  startle: [.8, q => ({ y: .012 * sin(Math.min(1, q * 2.6) * PI), x: .0028 * sin(q * 46) * exp(-q * 3.2), ear: .012 * (1 - q) })],      // 吓一跳
  shiver: [.95, q => ({ x: .0022 * sin(q * 62) * (1 - q), ear: .008 * (1 - q) })],                               // 打个哆嗦
  sigh: [2.0, q => ({ nod: .0075 * hold(q, .35, .55), y: .003 * sin(q * PI * 2) * (1 - q) })],                   // 叹气
  hmph: [2.6, q => { const a = hold(q, .12, .84); return { tilt: .05 * a, turn: -.010 * a, nod: -.0065 * a }; }],      // 哼，固定往左扭过头去，和眼睛同一边
  stretch: [2.6, q => { const a = hold(q, .3, .7); return { y: .0085 * a, nod: -.009 * a, ear: .010 * a, tilt: .02 * a }; }],       // 伸懒腰
  nuzzle: [2.2, q => { const a = hold(q, .15, .8), b = sin(q * PI * 6); return { tilt: .026 * b * a, turn: .0045 * b * a, nod: .003 * a }; }],      // 蹭一蹭
  dizzy: [2.3, q => { const a = 1 - q * .7; return { tilt: .055 * sin(q * PI * 5) * a, x: .0055 * sin(q * PI * 5 + 1) * a, nod: .004 * a }; }],     // 站不稳
  doze: [4.2, q => { const a = q < .86 ? ease(0, .86, q) ** 1.6 : (1 - ease(.86, .90, q)); return { nod: .0185 * a - .005 * sin(Math.max(0, q - .88) / .12 * PI) * (q > .88), tilt: .035 * a }; }],      // 打瞌睡：头慢慢沉下去，猛地抬起来
  leanl: [1.5, q => { const a = hold(q, .12, .6); return { tilt: -.050 * a, turn: -.0055 * a }; }],                // 脸被戳了，往看的人左边歪
  leanr: [1.5, q => { const a = hold(q, .12, .6); return { tilt: .050 * a, turn: .0055 * a }; }],                  // 往右边歪
  sneeze: [1.35, q => { const a = ease(0, .40, q) * (1 - ease(.40, .46, q)), b = ease(.42, .50, q) * (1 - ease(.56, 1, q)); return { nod: -.0085 * a + .0125 * b, tilt: -.012 * a, ear: .010 * b, y: -.003 * b }; }],      // 打喷嚏：先仰，再一点头
  lean: [2.2, q => { const a = hold(q, .22, .72); return { big: .035 * a, nod: .003 * a }; }],                   // 凑过来看你
  back: [1.6, q => { const a = hold(q, .1, .6); return { big: -.028 * a, nod: -.004 * a, ear: .008 * a }; }],    // 往后缩
  swing: [3.6, q => { const a = hold(q, .12, .85), b = sin(q * PI * 6); return { tilt: .032 * b * a, x: .0022 * b * a }; }],      // 跟着歌左右晃
};

// 雨滴赛跑公不公平：不擦玻璃，五滴各跑赢几成；在押的那滴前面擦一道，押中几成。用法：node tools/rain-odds.mjs [场数]
import { LANES, N, Race, TRACK } from "../src/games/rain/sim.js";

const runs = +(process.argv[2] ?? 1000);
const dice = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };

/** 跑一场，from 是押的那滴滑到哪儿才擦，不写就不擦 */
function play(lane, seed, bet = 0, from = 0) {
  const race = new Race({ ...TRACK, ...lane, rand: dice(seed * 7919 + 13) });
  for (let used = !from; !race.done && race.t < 60;) {
    race.tick(1 / 60);
    const d = race.owner(bet);
    if (!used && d.y > from) { used = true; for (let k = 0; k < 16; k++) race.rub(d.x, d.y + .04 + k * .02); }
  }
  return race;
}

for (const [name, lane] of Object.entries(LANES)) {
  const wins = Array(N).fill(0), time = [];
  for (let s = 0; s < runs; s++) { const r = play(lane, s); time.push(r.t); for (let i = 0; i < N; i++) if (r.owner(i) === r.winner) wins[i]++; }
  time.sort((a, b) => a - b);
  console.log(`${{ wide: "横屏", tall: "竖屏" }[name]}  不擦：${wins.map(w => (w / runs * 100).toFixed(1) + "%").join(" ")}，一场 ${time[runs * .05 | 0].toFixed(1)} 到 ${time[runs * .95 | 0].toFixed(1)} 秒`);
  for (const [when, from] of [["刚起步就擦", .13], ["半路擦", .32], ["快到底再擦", .42]]) {
    let won = 0;
    for (let s = 0; s < runs; s++) { const r = play(lane, s, s % N, from); if (r.owner(s % N) === r.winner) won++; }
    console.log(`      ${when}：押中 ${(won / runs * 100).toFixed(1)}%`);
  }
}

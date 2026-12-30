// 哪只猫什么时候来。只算时间，不碰画面；存在浏览器里，关了网页也照算
import { shift, solar } from "../../sun.js";

const SAVE = "cats", MIN = 6e4, VERSION = 1, MOST = 3;   // MOST：一次离开最多来过几只
const between = ([a, b]) => a + Math.random() * (b - a);
const FIRST = [12e3, 18e3], SOON = [25e3, 50e3], GAP = [45e3, 110e3], STAY = [80e3, 150e3];   // 人在屋里的时候：第一次放东西、又换了一样、两只之间、待多久
const AWAY = [14 * MIN, 50 * MIN], LINGER = [90e3, 180e3];                                     // 人不在的时候：隔多久来一只；回来时还蹲着的，再待多久

/** 每只猫的脾气，名字在 ../cats.js。when：t 那一刻肯不肯来，has 是那时屋里的样子（rain 下着雨，song 放着歌，dusk 是傍晚，thing 放着什么） */
export const CATS = [
  { id: "coal", hint: ["can", "rain"], when: h => h.thing === "can" && h.rain },
  { id: "cube", hint: ["box"], when: h => h.thing === "box" },
  { id: "dusk", hint: ["dusk"], when: h => h.dusk },
  { id: "disc", hint: ["song"], when: h => h.song },
];
/** 东京的傍晚：太阳快落到落下去不久。网址加了 ?at= 就跟着屋里的钟走 */
export const dusk = t => { const { high, pm } = solar(t + shift); return pm && high < 14 && high > -8; };

const blank = () => ({ v: VERSION, thing: null, next: 0, now: null, met: {}, last: null, prints: [], seen: 0, fresh: true });
export const saved = () => { try { const s = JSON.parse(localStorage.getItem(SAVE)); return s?.v === VERSION ? s : null; } catch { return null; } };

export class Visits {
  /** s：存着的那份。now：现在几点，毫秒 */
  constructor(s = saved(), now = Date.now()) {
    this.s = { ...blank(), ...s };
    if (s) this.back(now);
  }
  keep(now = Date.now()) { this.s.seen = now; try { localStorage.setItem(SAVE, JSON.stringify(this.s)); } catch { /* 不让存就只记到关掉网页 */ } }

  /** 肯来的里面挑一只：没见过的多给些机会，刚来过的少来 */
  choose(has) {
    const { met, last } = this.s, all = CATS.filter(c => c.when(has)).map(c => [c.id, (met[c.id] ? 1 : 3) * (c.id === last ? .15 : 1)]);
    let r = Math.random() * all.reduce((a, [, w]) => a + w, 0);
    return all.find(([, w]) => (r -= w) <= 0)?.[0] ?? all.at(-1)?.[0] ?? null;
  }

  /** 离开了一阵再回来：把这段时间里谁来过补上。来过的留下爪印，最后那只多半还蹲着 */
  back(now) {
    const { s } = this, gone = now - s.seen;
    s.prints = s.prints.filter(p => p.at <= now).slice(-MOST);
    if (gone < 0) { s.now = null; s.next = now + between(SOON); return; }                 // 系统时间往回调过
    if (gone < 2 * MIN || !s.thing) { if (s.now?.to < now) this.leave(now); return; }      // 只是刷新了一下
    const came = [];
    if (s.now) came.push({ id: s.now.id, at: Math.min(s.now.to, now) });
    for (let t = s.seen + between(AWAY) * .5; t < now && t < s.seen + 400 * 1440 * MIN; t += between(AWAY) * Math.max(1, gone / (1440 * MIN))) {
      const id = this.choose({ thing: s.thing, rain: true, song: false, dusk: dusk(t) });  // 人不在，没有歌；窗外的雨一直下着
      if (id) { came.push({ id, at: t }); s.last = id; }
    }
    const list = came.slice(-MOST), here = gone > 8 * MIN && list.length && Math.random() < .8 ? list.pop() : null;
    s.now = here && { id: here.id, from: now - 1e5, to: now + between(LINGER) };
    for (const c of list) this.print(c.id, c.at);
    s.next = now + between(SOON);
  }
  print(id, at) { this.s.prints = [...this.s.prints.filter(p => p.id !== id), { id, at }].slice(-MOST); }

  /** 放上一样东西，再点一下就收走。正蹲着的那只会跑开，过一会儿又有猫来 */
  put(thing, now) {
    const { s } = this;
    if (s.now) this.leave(now);
    s.thing = s.thing === thing ? null : thing;
    s.next = now + between(s.fresh ? FIRST : SOON);
    this.keep(now);
  }
  leave(now) { const { s } = this; this.print(s.now.id, now); s.last = s.now.id; s.now = null; s.next = now + between(GAP); }

  /** 每隔一会儿看一眼。返回 "come"、"go"，或者什么也没有 */
  tick(now, has) {
    const { s } = this;
    if (s.now) { if (now < s.now.to) return null; this.leave(now); this.keep(now); return "go"; }
    if (!s.thing || now < s.next) return null;
    const id = this.choose({ ...has, thing: s.thing }) ?? (s.fresh ? (s.thing === "box" ? "cube" : "coal") : null);   // 头一回一定来一只，好让人知道会发生什么
    if (!id) { s.next = now + 15e3; return null; }                                         // 这会儿谁都不肯来，过一会儿再看
    s.now = { id, from: now, to: now + between(STAY) };
    s.fresh = false;
    this.keep(now);
    return "come";
  }

  /** 拍到了：记下是什么时候、什么天气 */
  snap(now, look) { const { id } = this.s.now; this.s.met[id] = { at: now, ...look }; this.s.now.to = Math.max(this.s.now.to, now + 2e4); this.keep(now); }
}

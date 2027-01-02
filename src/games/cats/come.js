// 哪只猫什么时候来。只算时间，不碰画面；存在浏览器里，关了网页也照算。
// 开着游戏时，猫从搁板后面探出头，头上冒出它想要的东西，给对了就跳上来，拍完照走，换下一只；
// 没开着的时候不提要求，窗台上放着什么、屋里是什么样，合它意的就自己来，隔得也久
import { shift, solar } from "../../sun.js";

const SAVE = "cats", MIN = 6e4, VERSION = 1, MOST = 3;   // MOST：一次离开最多来过几只
const between = ([a, b]) => a + Math.random() * (b - a);
const FIRST = [12e3, 18e3], SOON = [25e3, 50e3], GAP = [45e3, 110e3], STAY = [80e3, 150e3];   // 没开着游戏、人在屋里的时候：第一次放东西、又换了一样、两只之间、待多久
const HELLO = 900, NEXT = [2200, 3800], WAIT = [60e3, 80e3], BYE = 5500;                       // 开着游戏的时候：点开多久探头、两只之间、探着头等多久、拍完多久走
const AWAY = [14 * MIN, 50 * MIN], LINGER = [90e3, 180e3];                                     // 人不在的时候：隔多久来一只；回来时还蹲着的，再待多久

/** 每只猫的脾气，名字在 ../cats.js。want：开着游戏时它想要什么（can 罐头、box 纸箱、dim 关灯、song 换首歌）。
 *  when：没开着游戏时，t 那一刻肯不肯来，has 是那时屋里的样子（rain 下着雨，song 放着歌，dusk 是傍晚，thing 放着什么） */
export const CATS = [
  { id: "coal", want: "can", when: h => h.thing === "can" && h.rain },
  { id: "cube", want: "box", when: h => h.thing === "box" },
  { id: "dusk", want: "dim", when: h => h.dusk },
  { id: "disc", want: "song", when: h => h.song },
];
const wants = id => CATS.find(c => c.id === id).want, any = list => list[Math.floor(Math.random() * list.length)];
/** 东京的傍晚：太阳快落到落下去不久。网址加了 ?at= 就跟着屋里的钟走 */
export const dusk = t => { const { high, pm } = solar(t + shift); return pm && high < 14 && high > -8; };

const blank = () => ({ v: VERSION, thing: null, next: 0, now: null, met: {}, last: null, prints: [], seen: 0, fresh: true });
export const saved = () => { try { const s = JSON.parse(localStorage.getItem(SAVE)); return s?.v === VERSION ? s : null; } catch { return null; } };

export class Visits {
  /** s：存着的那份。now：现在几点，毫秒 */
  constructor(s = saved(), now = Date.now()) {
    this.s = { ...blank(), ...s };
    this.near = this.dim = false;                                        // near：开着游戏，凑在窗边。dim：小灯关着
    if (this.s.now?.peek) this.s.now = null;                             // 探着头的时候关了网页，不算来过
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

  /** 开始玩：马上有一只探头。已经蹲着一只就先拍它 */
  open(now) { this.near = true; if (!this.s.now) this.s.next = now + HELLO; }
  shut(now) {
    const { s } = this;
    this.near = this.dim = false;
    if (s.now?.peek) s.now = null;
    s.next = now + between(s.fresh ? FIRST : SOON);
    this.keep(now);
  }
  /** 探着头的那只想要什么 */
  get wish() { const { now } = this.s; return now?.peek ? wants(now.id) : null; }

  /** 点了一样。返回 true：正是它想要的，它要跳上来了；false：有猫探着头，但不是要这个；null：没有猫在等 */
  give(what, now) {
    const { s, wish } = this, sat = s.now && !wish;
    if (what === "dim") this.dim = !this.dim;
    else if (what !== "song" && s.thing !== what) { if (sat) this.leave(now); s.thing = what; }   // 换了一样，蹲着的那只就走
    else if (what !== "song" && !sat) s.thing = null;                    // 同一样再点一下是收走；猫正吃着就不收
    if (wish === what) this.sit(s.now.id, now);
    this.keep(now);
    return wish ? wish === what : null;
  }
  sit(id, now) { const { s } = this; s.now = { id, from: now, to: now + between(STAY) }; s.fresh = false; this.keep(now); }
  leave(now) { const { s } = this; this.print(s.now.id, now); s.last = s.now.id; if (s.last === "dusk") this.dim = false; s.now = null; s.next = now + between(this.near ? NEXT : GAP); }

  /** 下一只轮到谁：头一回总是要罐头的那只，然后先来没拍过的 */
  turn() {
    const { met, last } = this.s, left = CATS.filter(c => !met[c.id]);
    if (left.length === CATS.length && last !== CATS[0].id) return CATS[0].id;
    const pool = left.length ? left : CATS, fresh = pool.filter(c => c.id !== last);
    return any(fresh.length ? fresh : pool).id;
  }

  /** 每隔一会儿看一眼。返回 "peek"（探头）、"hide"（没等到，缩回去了）、"come"、"go"，或者什么也没有 */
  tick(now, has) {
    const { s } = this;
    if (s.now) {
      if (now < s.now.to) return null;
      const { peek, id } = s.now;
      if (peek) { s.last = id; s.now = null; s.next = now + between(NEXT); } else this.leave(now);
      this.keep(now);
      return peek ? "hide" : "go";
    }
    if (this.near) {
      if (now < s.next) return null;
      const id = this.turn(), want = wants(id);
      if (want === s.thing || want === "dim" && this.dim) { this.sit(id, now); return "come"; }   // 想要的已经在了，不用问
      s.now = { id, from: now, to: now + between(WAIT), peek: true };
      return "peek";
    }
    if (!s.thing || now < s.next) return null;
    const id = this.choose({ ...has, thing: s.thing }) ?? (s.fresh ? (s.thing === "box" ? "cube" : "coal") : null);   // 头一回一定来一只，好让人知道会发生什么
    if (!id) { s.next = now + 15e3; return null; }                                         // 这会儿谁都不肯来，过一会儿再看
    this.sit(id, now);
    return "come";
  }

  /** 拍到了：记下是什么时候、什么天气。返回是不是头一回拍到它 */
  snap(now, look) {
    const { s } = this, { id } = s.now, first = !s.met[id];
    s.met[id] = { at: now, ...look };
    s.now.shot = true;
    s.now.to = this.near ? now + BYE : Math.max(s.now.to, now + 2e4);
    this.keep(now);
    return first;
  }
}

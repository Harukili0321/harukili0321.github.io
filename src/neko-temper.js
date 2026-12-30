// 猫娘的脾气，看来的是谁。
// 来客：客气，有点怕生，头要摸到第三回才肯，爱心和呼噜声都没有。
// 主人：一见面就高兴，记得你多久没来、墙上添了什么；转到哪儿都先开口，没人理还会自己找话说。
// 来客听到的话在 neko-lines.js 和 neko-spots.js；对主人说的话锁在 /me.bin 里，由 me.js 打开
import { GUEST } from "./neko-spots.js";
import { part } from "./neko-mind.js";
import { tokyo } from "./tokyo.js";

const HOUR = 36e5;
/** 上次来是什么时候、见面说了哪句、那时有几张图几首歌。只记在主人的浏览器里 */
const memo = v => { try { return v ? localStorage.setItem("neko", JSON.stringify(v)) : JSON.parse(localStorage.getItem("neko")); } catch { return null; } };

export class Temper {
  constructor(neko) {
    this.neko = neko;
    this.words = null;       // 对主人说的话；来客就一直空着
    this.book = null;        // 来客听到的那些话（neko-lines.js），进屋以后才下
    this.trust = 0;          // 来客摸了几回
    this.said = [];          // 最近说过的，先不重复
    this.told = new Set();   // 在哪几处已经先开过口了
    this.dwell = 0;          // 在这一处待了多久
    this.quiet = 0;          // 再过多久自己找话说
    this.saved = 0;
  }

  /** me.js 看清来的是谁了。have：现在有几张图、几首歌；playing：在不在放歌 */
  know({ owner, words, wrong }, have, playing) {
    this.wrong = wrong;
    if (!owner) return;
    Object.assign(this, { words, have, playing });
    this.neko.fond = true;
    if (this.neko.met) this.welcome(words.hello.again);  // 网慢，刚才当成来客招呼过了
  }

  /** 在这一处说的话。同一处的两个站位说的一样 */
  get lines() { const { by, spot } = this.neko, k = "poke." + by; return [...(this.words ? this.words.poke[by] ?? [] : spot.lines), ...(this.group(k) ?? [])]; }

  /** 某一组话。主人有主人的：手上那份旧，还没有这一组，就不说，不拿对来客的话凑数 */
  group(k) { return this.words ? this.words.talk?.[k] : this.book?.[k]; }
  line(k) { const l = this.group(k); return l?.length ? this.pick(l) : null; }

  /** 挑一句，最近说过的先不说 */
  pick(list) {
    const rest = list.filter(l => !this.said.includes(l)), l = (rest.length ? rest : list)[Math.floor(Math.random() * (rest.length || list.length))];
    this.said = [...this.said, l].slice(-24);
    return l;
  }

  /** 第一眼看到来的人 */
  greet() {
    const { neko } = this, { month, day } = tokyo();
    if (this.words) { this.welcome(); return; }
    if (neko.spot.asleep) return;
    neko.say(this.wrong ? GUEST.wrong : this.line(`days.${+month}-${+day}`) ?? (Math.random() < .45 ? null : this.line("hello." + part())) ?? GUEST.hello);
  }

  /** 主人回来了：先按时间打招呼，再说说添了什么 */
  welcome(line) {
    const { neko, words: w } = this, last = memo(), now = new Date(), h = now.getHours(), gone = last ? (now - last.at) / HOUR : 0;
    const today = !last || new Date(last.at).toDateString() !== now.toDateString(), date = `${now.getMonth() + 1}-${now.getDate()}`, day = today && (w.days[date] ?? w.talk?.["days." + date]);
    line ??= !last ? w.hello.first : day || (gone > 72 ? w.hello.long : h < 5 ? w.hello.late : gone < .5 ? w.hello.soon : h < 9 && today ? w.hello.morning : w.hello.back);
    Object.assign(neko, { hop: 1, ears: 1, waving: 3.4 });
    neko.mind.glad(gone > 72 ? "pout" : null);
    if (last?.hi) this.said.push(last.hi);                                    // 上次见面说过的，这次换一句
    this.hi = this.pick(neko.spot.asleep ? this.lines : line);
    neko.say(this.hi.replace("{h}", h || 12).replace("{n}", Math.floor(gone / 24)));
    const more = last && Object.keys(w.news).find(k => this.have[k] > last[k]);
    if (more) this.next = [4.2, this.pick(w.news[more]).replace("{n}", this.have[more] - last[more])];
    this.told.add(this.at = neko.by);
    this.save();
  }

  save() { this.saved = Date.now(); memo({ at: this.saved, hi: this.hi, ...this.have }); }

  /** 被点了一下，随口说一句 */
  chat() { const w = this.words; return this.pick(w && this.playing() && Math.random() < .3 ? w.music : this.lines); }

  /** 头被蹭了。主人一摸就眯眼；来客头两回她会躲开，第三回才肯 */
  stroke() {
    const { neko, words: w } = this, { asleep } = neko.spot, shy = !w && !asleep && this.trust < GUEST.shy.length;
    if (neko.shy > 0 || neko.rub < (w ? 45 : 90)) return;
    if (shy) {
      neko.rub = 0;
      neko.say(GUEST.shy[this.trust++]);
      if (this.trust < GUEST.shy.length) { neko.shy = 1.4; neko.mind.dodge(); } else neko.joy = .8;
      return;
    }
    if (neko.joy <= 0 && Math.random() < (w ? .75 : .5)) neko.say(asleep ? "……唔喵……" : this.pick([...(w ? w.pet : GUEST.pet), ...(this.group("pet") ?? [])]));
    neko.joy = w ? 1.6 : .8;
  }

  /** 看得见她的时候每帧来一次。只有对主人，她才会没事也自己开口；来客半天没动静，她顶多问一声 */
  update(dt, { on, hide }) {
    const { neko, words: w } = this, now = Date.now(), away = now - (this.tick ?? now);
    this.tick = now;
    if (!on || hide || !neko.met || neko.k < 1 || !neko.mind.free) return;
    if (neko.idle < 40 || neko.spot.asleep || neko.mind.nap) this.quiet = 5 + Math.random() * (w ? 60 : 30);
    else if ((this.quiet -= dt) < 0) { this.quiet = (w ? 180 : 420) + Math.random() * 240; neko.say(this.pick([...(w?.idle ?? []), ...(this.group("idle") ?? [])])); }
    if (!w) return;
    if (away > HOUR / 4) { this.welcome(); return; }                         // 切到别处很久又回来了
    if (now - this.saved > 3e4) this.save();
    if (this.next && (this.next[0] -= dt) < 0) { neko.say(this.next[1]); this.next = null; return; }
    if (neko.by !== this.at) { this.at = neko.by; this.dwell = 0; }
    if ((this.dwell += dt) > 1.2 && !this.told.has(this.at)) { this.told.add(this.at); neko.say(this.pick(this.lines)); }
  }
}

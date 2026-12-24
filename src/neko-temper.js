// 猫娘的脾气，看来的是谁。
// 来客：客气，有点怕生，头要摸到第三回才肯，爱心和呼噜声都没有。
// 主人：一见面就高兴，记得你多久没来、墙上添了什么；转到哪儿都先开口，没人理还会自己找话说。
// 来客听到的话在 neko-spots.js；对主人说的话锁在 /me.bin 里，由 me.js 打开
import { GUEST } from "./neko-spots.js";

const HOUR = 36e5;
/** 上次来是什么时候、见面说了哪句、那时有几张图几首歌。只记在主人的浏览器里 */
const memo = v => { try { return v ? localStorage.setItem("neko", JSON.stringify(v)) : JSON.parse(localStorage.getItem("neko")); } catch { return null; } };

export class Temper {
  constructor(neko) {
    this.neko = neko;
    this.words = null;       // 对主人说的话；来客就一直空着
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
  get lines() { return this.words?.poke[this.neko.by] ?? this.neko.spot.lines; }

  pick(list) {
    const rest = list.filter(l => !this.said.includes(l)), l = (rest.length ? rest : list)[Math.floor(Math.random() * (rest.length || list.length))];
    this.said = [...this.said, l].slice(-6);
    return l;
  }

  /** 第一眼看到来的人 */
  greet() {
    const { neko } = this;
    if (this.words) this.welcome(); else if (!neko.spot.asleep) neko.say(this.wrong ? GUEST.wrong : GUEST.hello);
  }

  /** 主人回来了：先按时间打招呼，再说说添了什么 */
  welcome(line) {
    const { neko, words: w } = this, last = memo(), now = new Date(), h = now.getHours(), gone = last ? (now - last.at) / HOUR : 0;
    const today = !last || new Date(last.at).toDateString() !== now.toDateString(), day = today && w.days[`${now.getMonth() + 1}-${now.getDate()}`];
    line ??= !last ? w.hello.first : day || (gone > 72 ? w.hello.long : h < 5 ? w.hello.late : gone < .5 ? w.hello.soon : h < 9 && today ? w.hello.morning : w.hello.back);
    Object.assign(neko, { hop: 1, ears: 1, joy: 2.2, smile: 6, waving: 3.4 });
    if (last?.hi) this.said.push(last.hi);                                    // 上次见面说过的，这次换一句
    this.hi = this.pick(neko.spot.asleep ? this.lines : line);
    neko.say(this.hi.replace("{h}", h || 12).replace("{n}", Math.floor(gone / 24)));
    const more = last && Object.keys(w.news).find(k => this.have[k] > last[k]);
    if (more) this.next = [4.2, this.pick(w.news[more]).replace("{n}", this.have[more] - last[more])];
    this.told.add(this.at = neko.by);
    this.save();
  }

  save() { this.saved = Date.now(); memo({ at: this.saved, hi: this.hi, ...this.have }); }

  /** 被点了一下 */
  poke() {
    const { neko, words: w } = this;
    if (w && !neko.calm) neko.float("heart", { size: .062, life: 1.5, colors: ["#ff9fd0"] });
    neko.say(this.pick(w && this.playing() && Math.random() < .3 ? w.music : this.lines));
  }

  /** 头被蹭了。主人一摸就眯眼；来客头两回她会躲开，第三回才肯 */
  stroke() {
    const { neko, words: w } = this, { asleep } = neko.spot, shy = !w && !asleep && this.trust < GUEST.shy.length;
    if (neko.shy > 0 || neko.rub < (w ? 45 : 90)) return;
    if (shy) {
      neko.rub = 0;
      neko.say(GUEST.shy[this.trust++]);
      if (this.trust < GUEST.shy.length) neko.shy = 1.4; else neko.joy = .8;
      return;
    }
    if (neko.joy <= 0 && Math.random() < (w ? .75 : .5)) neko.say(asleep ? "……唔喵……" : this.pick(w ? w.pet : GUEST.pet));
    neko.joy = w ? 1.6 : .8;
  }

  /** 看得见她的时候每帧来一次。只有对主人，她才会自己开口 */
  update(dt, { on, hide }) {
    const { neko, words: w } = this, now = Date.now(), away = now - (this.tick ?? now);
    this.tick = now;
    if (!w || !on || hide || !neko.met || neko.k < 1) return;
    if (away > HOUR / 4) { this.welcome(); return; }                         // 切到别处很久又回来了
    if (now - this.saved > 3e4) this.save();
    if (this.next && (this.next[0] -= dt) < 0) { neko.say(this.next[1]); this.next = null; return; }
    if (neko.by !== this.at) { this.at = neko.by; this.dwell = 0; }
    if ((this.dwell += dt) > 1.2 && !this.told.has(this.at)) { this.told.add(this.at); neko.say(this.pick(this.lines)); }
    if (neko.idle < 40 || neko.spot.asleep) this.quiet = 5 + Math.random() * 60;
    else if ((this.quiet -= dt) < 0) { this.quiet = 180 + Math.random() * 240; neko.say(this.pick(w.idle)); }
  }
}

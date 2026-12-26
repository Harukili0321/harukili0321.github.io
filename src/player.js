// 播放器：歌单、播放方式、音量、进度、节奏。和 3D 无关，没有 3D 的时候也能放歌
import songs from "virtual:music";
import { fallback, fromCdn, mediaUrl } from "./aws.js";

const BANDS = 28;
export const MODES = { shuffle: "随机播放", list: "列表循环", one: "单曲循环" };
const memo = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } }; // 有的浏览器不让存，那就不记

export class Player {
  constructor(lite) {
    this.songs = songs;
    const n = songs.length, last = songs.findIndex(s => s.id === memo("last-song"));
    this.i = n > 1 ? (last + 1 + Math.floor(Math.random() * (n - (last >= 0)))) % n : 0; // 每次进来随机一首，不和上次重样
    this.bands = new Float32Array(BANDS);  // 各个频段现在有多响，0 到 1
    this.beat = this.calmBass = 0;         // 鼓点
    this.route = !lite;                    // 手机上直接播，锁屏也不断；灯光的节奏就用模拟的
    this.adjustable = !matchMedia("(pointer: coarse)").matches; // 手机用机身的音量键
    this.level = Math.min(1, Math.max(.05, parseFloat(memo("volume")) || .6));
    this.touched = false;                  // 有人动过播放器了，就不再自动放
    const a = this.audio = new Audio();
    a.preload = "none";
    a.crossOrigin = "anonymous";         // 歌走 CDN 时要带上：接了频谱分析（createMediaElementSource），跨域又没带的话浏览器会把声音静掉。要在设 src 之前设
    a.addEventListener("error", () => {   // CDN 上没取到，换回本站，接着刚才的地方放
      if (!fromCdn(a.src)) return;
      const at = a.currentTime, go = !a.paused;
      a.src = fallback(a.src);
      if (at) a.currentTime = at;
      if (go) a.play().catch(() => {});
    });
    a.addEventListener("ended", () => this.skip(1, true));
    for (const e of ["play", "pause", "loadedmetadata", "error"]) a.addEventListener(e, () => this.changed());
    this.setMode(memo("play-mode"));
    this.volume = this.level;
    const m = navigator.mediaSession;      // 键盘的媒体键、手机锁屏上的按钮
    if (m && n) for (const [k, f] of [["play", () => this.play()], ["pause", () => a.pause()], ["previoustrack", () => this.skip(-1)], ["nexttrack", () => this.skip(1)], ["seekto", d => { a.currentTime = d.seekTime; }]]) try { m.setActionHandler(k, f); } catch { /* 不支持的键 */ }
  }

  get song() { return this.songs[this.i]; }
  /** 换上这一首（配了 CDN 就从 CDN 取） */
  cue() { this.audio.src = mediaUrl(this.song.url); }
  get playing() { return !this.audio.paused && !this.audio.ended; }
  get started() { return !!this.audio.src; }
  get progress() { return this.scrub ?? (this.audio.duration ? this.audio.currentTime / this.audio.duration : 0); }

  changed() {
    if (this.playing) memo("last-song", this.song.id);
    if (navigator.mediaSession && this.started) {
      const { title, artist, cover } = this.song;
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist, artwork: cover ? [{ src: mediaUrl(cover), type: "image/webp" }] : [] });
      navigator.mediaSession.playbackState = this.playing ? "playing" : "paused";
    }
    this.onchange?.();
  }

  // ---- 音量：0 到 1，耳朵听起来均匀。调的是最后一级，灯光的节奏不受影响
  get volume() { return this.loud; }
  set volume(v) {
    this.loud = Math.min(1, Math.max(0, v));
    if (this.loud) { this.level = this.loud; memo("volume", this.loud.toFixed(2)); } // 静音不记，下次进来不会没声音
    this.gain = this.adjustable ? this.loud ** 2 : 1;
    if (this.amp) this.ramp(g => g.setTargetAtTime(this.gain, this.ctx.currentTime, .02)); else if (!this.route) this.audio.volume = this.gain;
    this.onvolume?.();
  }
  mute() { this.volume = this.loud ? 0 : this.level; }
  /** 从现在的响度接着变，不突跳 */
  ramp(f) { const g = this.amp.gain, v = g.value, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(v, t); f(g); }

  // ---- 播放方式
  setMode(m) {
    this.mode = MODES[m] ? m : "shuffle";
    this.audio.loop = this.mode === "one";
    this.queue = null;
  }
  nextMode() {
    const all = Object.keys(MODES);
    this.setMode(all[(all.indexOf(this.mode) + 1) % all.length]);
    memo("play-mode", this.mode);
    this.changed();
    return MODES[this.mode];
  }
  /** 往后（1）或往前（-1）是哪一首。随机播放洗一次牌放完一轮再洗，所以不会老放同一首，也能退回刚才那首 */
  beside(d) {
    const n = this.songs.length;
    if (this.mode !== "shuffle") return (this.i + d + n) % n;
    if (this.queue?.[this.at] !== this.i || !(this.at + d in this.queue)) {
      const rest = this.songs.map((_, i) => i).filter(i => i !== this.i);
      for (let k = rest.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
      this.queue = d > 0 ? [this.i, ...rest] : [...rest, this.i];
      this.at = d > 0 ? 0 : n - 1;
    }
    return this.queue[this.at = (this.at + d + n) % n];
  }

  pick(i, play = true) {
    this.touched = true;
    this.scrub = undefined;
    if (i !== this.i || !this.started) {
      this.i = i;
      if (play || this.started) this.cue();
    }
    if (play) this.play(); else this.changed();
  }

  /** 接上频谱分析，灯光才跟得上节奏 */
  wire() {
    if (!this.route || this.ctx) return;
    const c = this.ctx = new AudioContext(), n = this.node = c.createAnalyser(), g = this.amp = c.createGain();
    Object.assign(n, { fftSize: 2048, smoothingTimeConstant: .70, minDecibels: -82, maxDecibels: -16 });
    g.gain.value = this.gain;
    c.createMediaElementSource(this.audio).connect(n).connect(g).connect(c.destination);
    this.raw = new Uint8Array(n.frequencyBinCount);
  }

  play() {
    this.touched = true;
    if (!this.started) this.cue();
    this.wire();
    this.ctx?.resume();
    this.audio.play().catch(e => { if (e.name !== "AbortError") { console.warn(e); this.changed(); } });
  }

  /** 没人点就自己放起来。浏览器不许的话返回 false */
  async auto() {
    if (!this.started) { this.cue(); this.changed(); }
    this.wire();
    if (this.ctx) {
      this.ctx.resume();
      for (let k = 0; k < 10 && this.ctx.state !== "running"; k++) await new Promise(r => setTimeout(r, 30));
      if (this.ctx.state !== "running") return false;
      this.amp.gain.value = 0; // 慢慢响起来，不吓人
      this.ramp(g => g.linearRampToValueAtTime(this.gain, this.ctx.currentTime + 1.8));
    }
    try { await this.audio.play(); return true; } catch { return false; }
  }

  toggle() { this.touched = true; if (this.playing) this.audio.pause(); else this.play(); }
  skip(d, play = this.playing) {
    const i = this.beside(d);
    if (i === this.i && this.started) { this.audio.currentTime = 0; if (play) this.play(); } else this.pick(i, play);
  }
  seek(f) { this.scrub = undefined; if (this.audio.duration) this.audio.currentTime = f * this.audio.duration; else this.play(); }

  update(t, dt) {
    const on = this.playing, hz = this.node ? this.ctx.sampleRate / 2048 : 0;
    if (on && this.node) this.node.getByteFrequencyData(this.raw);
    for (let b = 0; b < BANDS; b++) {
      let v = 0;
      if (on && this.node) { // 从低到高按比例分段，和耳朵听到的一致
        const lo = Math.max(1, Math.floor(45 * 260 ** (b / BANDS) / hz)), hi = Math.max(lo + 1, Math.ceil(45 * 260 ** ((b + 1) / BANDS) / hz));
        for (let k = lo; k < hi; k++) v = Math.max(v, this.raw[k]);
        v = Math.min(1, v / 255 * (.82 + .42 * b / BANDS)) ** 1.5;
      } else if (on) v = Math.max(0, .34 + .30 * Math.sin(t * (2.1 + b * .37) + b * 1.9) * Math.sin(t * 1.3 + b) + (b < 5 ? .4 * Math.exp(-((t * 1.9) % 1) * 5) : 0));
      this.bands[b] += (v - this.bands[b]) * (1 - Math.exp(-dt * (v > this.bands[b] ? 34 : 9)));
    }
    const bass = (this.bands[0] + this.bands[1] + this.bands[2] + this.bands[3]) / 4;
    this.calmBass += (bass - this.calmBass) * (1 - Math.exp(-dt * 1.4));
    this.beat = Math.max(this.beat * Math.exp(-dt * 6.5), Math.min(1, Math.max(0, bass - this.calmBass * 1.06) * 3.4));
  }
}

// 播放器：歌单、进度、节奏。和 3D 无关，没有 3D 的时候也能放歌
import songs from "virtual:music";

const BANDS = 28;

export class Player {
  constructor(lite) {
    this.songs = songs;
    this.i = 0;
    this.bands = new Float32Array(BANDS);  // 各个频段现在有多响，0 到 1
    this.beat = this.calmBass = 0;         // 鼓点
    this.route = !lite;                    // 手机上直接播，锁屏也不断；灯光的节奏就用模拟的
    const a = this.audio = new Audio();
    a.preload = "none";
    a.addEventListener("ended", () => this.skip(1, true));
    for (const e of ["play", "pause", "loadedmetadata", "error"]) a.addEventListener(e, () => this.changed());
    const m = navigator.mediaSession;      // 键盘的媒体键、手机锁屏上的按钮
    if (m && songs.length) for (const [k, f] of [["play", () => this.play()], ["pause", () => a.pause()], ["previoustrack", () => this.skip(-1)], ["nexttrack", () => this.skip(1)], ["seekto", d => { a.currentTime = d.seekTime; }]]) try { m.setActionHandler(k, f); } catch { /* 不支持的键 */ }
  }

  get song() { return this.songs[this.i]; }
  get playing() { return !this.audio.paused && !this.audio.ended; }
  get started() { return !!this.audio.src; }
  get progress() { return this.audio.duration ? this.audio.currentTime / this.audio.duration : 0; }

  changed() {
    if (navigator.mediaSession && this.started) {
      const { title, artist, cover } = this.song;
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist, artwork: cover ? [{ src: cover, sizes: "800x800", type: "image/webp" }] : [] });
      navigator.mediaSession.playbackState = this.playing ? "playing" : "paused";
    }
    this.onchange?.();
  }

  pick(i, play = true) {
    if (i !== this.i || !this.started) {
      this.i = i;
      if (play || this.started) this.audio.src = this.song.url;
    }
    if (play) this.play(); else this.changed();
  }

  play() {
    if (!this.started) this.audio.src = this.song.url;
    if (this.route && !this.ctx) { // 第一次播放时接上频谱分析，灯光才跟得上节奏
      const c = this.ctx = new AudioContext(), n = this.node = c.createAnalyser();
      Object.assign(n, { fftSize: 2048, smoothingTimeConstant: .70, minDecibels: -82, maxDecibels: -16 });
      c.createMediaElementSource(this.audio).connect(n).connect(c.destination);
      this.raw = new Uint8Array(n.frequencyBinCount);
    }
    this.ctx?.resume();
    this.audio.play().catch(e => { if (e.name !== "AbortError") { console.warn(e); this.changed(); } });
  }
  toggle() { if (this.playing) this.audio.pause(); else this.play(); }
  skip(d, play = this.playing) { this.pick((this.i + d + this.songs.length) % this.songs.length, play); }
  seek(f) { if (this.audio.duration) this.audio.currentTime = f * this.audio.duration; else this.play(); }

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

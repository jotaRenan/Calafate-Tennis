/**
 * Broadcast Sound Effects & Airport-Style PA Voice Announcer
 * Zero external audio files — Web Audio API tubular chimes + SpeechSynthesis API.
 */

class SoundFX {
  constructor() {
    this.ctx = null;
    this._voices = [];
    this._loadVoices();
  }

  _loadVoices() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const grab = () => {
      this._voices = window.speechSynthesis.getVoices() || [];
    };
    grab();
    if (typeof window.speechSynthesis.onvoiceschanged !== "undefined") {
      window.speechSynthesis.onvoiceschanged = grab;
    }
  }

  _ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Call on any user click/tap on the TV screen to satisfy browser autoplay policies.
   */
  unlock() {
    this._ensureCtx();
    this._loadVoices();
  }

  _tone(freq, startOffset, duration, type = "sine", gainVal = 0.08) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  /**
   * Warm tubular bell note (fundamental + soft harmonic shimmer) for authentic Airport PA chime
   */
  _bellNote(freq, startOffset, duration, gainVal = 0.14) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    masterGain.gain.exponentialRampToValueAtTime(gainVal * 0.42, now + 0.18);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3400, now);

    masterGain.connect(filter);
    filter.connect(ctx.destination);

    const partials = [
      { mult: 1.0, amp: 1.0, type: "sine" },
      { mult: 2.0, amp: 0.28, type: "sine" },
      { mult: 3.0, amp: 0.09, type: "triangle" },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const pGain = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.mult, now);
      pGain.gain.setValueAtTime(p.amp, now);
      osc.connect(pGain);
      pGain.connect(masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.04);
    }
  }

  point() {
    this._tone(660, 0, 0.09, "triangle", 0.06);
  }

  decidingPoint() {
    this._tone(587.33, 0, 0.14, "sine", 0.09);
    this._tone(880, 0.12, 0.24, "sine", 0.1);
  }

  game() {
    this._tone(523.25, 0, 0.14, "triangle", 0.09);
    this._tone(659.25, 0.11, 0.16, "triangle", 0.09);
    this._tone(783.99, 0.22, 0.28, "triangle", 0.1);
  }

  matchWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this._tone(n, i * 0.11, 0.42, "triangle", 0.11));
  }

  /**
   * Classic 4-note Airport Terminal PA Chime ("Ding - Dong - Ding - Doooong")
   * E5 -> G#5 -> B5 -> E6 ascending major chime, resolving when ready for speech.
   */
  airportChime() {
    const sequence = [
      { freq: 659.25, offset: 0.0, dur: 0.58, gain: 0.13 },
      { freq: 830.61, offset: 0.28, dur: 0.58, gain: 0.13 },
      { freq: 987.77, offset: 0.56, dur: 0.62, gain: 0.14 },
      { freq: 1318.51, offset: 0.84, dur: 1.25, gain: 0.15 },
    ];

    for (const note of sequence) {
      this._bellNote(note.freq, note.offset, note.dur, note.gain);
    }

    return new Promise((resolve) => {
      setTimeout(resolve, 1450);
    });
  }

  _pickVoice(lang = "pt") {
    if (!this._voices.length && "speechSynthesis" in window) {
      this._voices = window.speechSynthesis.getVoices() || [];
    }
    const targetPrefix = lang === "en" ? "en" : "pt";
    const preferredNames =
      lang === "en"
        ? ["Samantha", "Daniel", "Karen", "Google US English", "Google UK English"]
        : ["Luciana", "Fernanda", "Felipe", "Google português do Brasil", "Francisca", "Joana"];

    for (const pref of preferredNames) {
      const match = this._voices.find(
        (v) => v.name.toLowerCase().includes(pref.toLowerCase()) && v.lang.toLowerCase().startsWith(targetPrefix)
      );
      if (match) return match;
    }

    const exactRegion = lang === "en" ? "en-us" : "pt-br";
    const regional = this._voices.find((v) => v.lang.toLowerCase() === exactRegion);
    if (regional) return regional;

    return this._voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix)) || null;
  }

  /**
   * Plays the Airport PA chime, then speaks the announcement cleanly via SpeechSynthesis.
   */
  async announceWithVoice({ badge = "", text = "", lang = "pt", onStart = null, onEnd = null } = {}) {
    const cleanText = String(text || "").trim();
    if (!cleanText) return;

    if (onStart) onStart();

    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }

    await this.airportChime();

    if (!("speechSynthesis" in window)) {
      if (onEnd) onEnd();
      return;
    }

    const cleanBadge = String(badge || "").trim();
    const ignoreBadges = new Set(["aviso", "notice", "alerta", "info", ""]);
    let spoken = cleanText;

    if (lang === "en") {
      spoken = ignoreBadges.has(cleanBadge.toLowerCase())
        ? `Attention please. ${cleanText}`
        : `Attention please. ${cleanBadge}. ${cleanText}`;
    } else {
      spoken = ignoreBadges.has(cleanBadge.toLowerCase())
        ? `Atenção. ${cleanText}`
        : `Atenção. ${cleanBadge}. ${cleanText}`;
    }

    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = lang === "en" ? "en-US" : "pt-BR";
    utter.rate = 0.96;
    utter.pitch = 1.0;
    utter.volume = 1.0;

    const voice = this._pickVoice(lang);
    if (voice) utter.voice = voice;

    utter.onend = () => {
      if (onEnd) onEnd();
    };
    utter.onerror = () => {
      if (onEnd) onEnd();
    };

    try {
      window.speechSynthesis.speak(utter);
    } catch (_) {
      if (onEnd) onEnd();
    }
  }

  announcement() {
    return this.airportChime();
  }
}

export const soundFX = new SoundFX();

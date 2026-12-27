/* Chantier 7 — petits sons synthétisés avec l'API Web Audio (aucun fichier externe). */
(function () {
  'use strict';
  var C = window.Chantier = window.Chantier || {};

  var Sound = {
    ctx: null,
    master: null,
    muted: false,

    init: function () {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.55;
        this.master.connect(this.ctx.destination);
      } catch (err) {
        this.ctx = null;
      }
    },

    setMuted: function (muted) {
      this.muted = !!muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    },

    tone: function (freq, endFreq, type, delay, dur, vol, filterFreq) {
      if (!this.ctx || this.muted) return;
      var ctx = this.ctx, t0 = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.1), t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      var node = osc;
      if (filterFreq) {
        var flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = filterFreq;
        node.connect(flt);
        node = flt;
      }
      node.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    },

    click: function () { this.tone(680, 600, 'sine', 0, 0.05, 0.07); },
    select: function () { this.tone(520, 660, 'triangle', 0, 0.07, 0.06); },

    megaphone: function () {
      this.tone(392, 392, 'sawtooth', 0, 0.16, 0.11, 1400);
      this.tone(523, 523, 'sawtooth', 0.11, 0.2, 0.11, 1500);
      this.tone(659, 622, 'sawtooth', 0.25, 0.24, 0.1, 1700);
    },

    beacon: function () {
      this.tone(220, 170, 'sine', 0, 0.2, 0.13);
      this.tone(880, 880, 'sine', 0.02, 0.42, 0.1);
      this.tone(1320, 1320, 'sine', 0.1, 0.44, 0.075);
      this.tone(1760, 1760, 'sine', 0.18, 0.4, 0.055);
    },

    coffee: function () {
      this.tone(170, 100, 'triangle', 0, 0.17, 0.2);
      this.tone(480, 680, 'sine', 0.1, 0.1, 0.07);
      this.tone(640, 820, 'sine', 0.2, 0.1, 0.055);
    },

    coffeePickup: function () {
      this.tone(700, 980, 'sine', 0, 0.1, 0.07);
    },

    whistle: function () {
      this.tone(2300, 1750, 'triangle', 0, 0.17, 0.075);
      this.tone(1950, 2550, 'triangle', 0.2, 0.19, 0.07);
      this.tone(900, 600, 'sine', 0, 0.15, 0.05);
    },

    evacuated: function (n) {
      var base = 560 + Math.min(5, n || 1) * 38;
      this.tone(base, base, 'triangle', 0, 0.12, 0.09);
      this.tone(base * 1.335, base * 1.335, 'triangle', 0.09, 0.22, 0.085);
    },

    error: function () { this.tone(140, 110, 'square', 0, 0.09, 0.035, 600); },

    win: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      for (var i = 0; i < notes.length; i++) {
        this.tone(notes[i], notes[i], i < 2 ? 'triangle' : 'sine', i * 0.11, 0.52, 0.11);
        this.tone(notes[i] * 0.5, notes[i] * 0.5, 'sine', i * 0.11, 0.4, 0.045);
      }
    }
  };

  C.Sound = Sound;
})();

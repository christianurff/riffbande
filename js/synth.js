/* Riffbande – alle Klänge werden berechnet, es gibt keine Audiodateien. */
(function (root) {
  'use strict';
  var Riff = root.Riff = root.Riff || {};
  var RATE = 22050, TAU = 2 * Math.PI;
  // D-Dur-Pentatonik, aufsteigend.
  var SCALE = [293.66, 329.63, 369.99, 440.00, 493.88];

  function note(step) { var octave = Math.floor(step / 5); return SCALE[step - octave * 5] * Math.pow(2, octave); }

  function render(length, wave) {
    var samples = new Float32Array(Math.floor(length * RATE));
    for (var i = 0; i < samples.length; i++) samples[i] = wave(i / RATE);
    return samples;
  }
  function bubble(frequency, length, gain) {
    var phase = 0, total = length || 0.12;
    return render(total, function (t) {
      var x = t / total;
      phase += TAU * frequency * (1 + 1.1 * x * x) / RATE;
      return Math.sin(phase) * Math.exp(-5 * x) * Math.min(1, t / 0.004) * gain;
    });
  }
  function marimba(frequency, length, gain) {
    return render(length, function (t) {
      var body = Math.sin(TAU * frequency * t) * Math.exp(-6 * t);
      var wood = Math.sin(TAU * frequency * 3.93 * t) * Math.exp(-22 * t) * 0.35;
      return (body + wood) * Math.min(1, t / 0.002) * Math.min(1, (length - t) / 0.03) * gain;
    });
  }
  function sequence(parts) {
    var end = parts.reduce(function (max, p) { return Math.max(max, Math.floor(p[0] * RATE) + p[1].length); }, 0), mix = new Float32Array(end);
    parts.forEach(function (p) { for (var i = 0, at = Math.floor(p[0] * RATE); i < p[1].length; i++) mix[at + i] += p[1][i]; });
    return mix;
  }
  function arpeggio(from, count, spacing) {
    var parts = [];
    for (var i = 0; i < (count || 4); i++) parts.push([i * (spacing || 0.07), marimba(note(from + i * 2), 0.7, 0.38)]);
    return sequence(parts);
  }

  function effects() {
    var all = {
      tap: bubble(520, 0.12, 0.3), lift: bubble(note(3), 0.12, 0.4), drop: bubble(note(0), 0.12, 0.28),
      deny: render(0.16, function (t) { return Math.sin(TAU * (150 - 320 * t) * t) * Math.exp(-22 * t) * 0.45; }),
      wake: arpeggio(6, 2, 0.09), hint: arpeggio(4, 3, 0.1), grow: arpeggio(1, 5, 0.05)
    }, i, parts = [];
    for (i = 0; i < 14; i++) parts.push([i * 0.045, bubble(note((i * 3) % 11), 0.12, 0.25)]);
    all.whirl = sequence(parts);
    parts = [0, 3, 5, 8, 10].map(function (s, at) { return [at * 0.11, marimba(note(s), 1, 0.34)]; });
    all.win = sequence(parts.concat([5, 8, 10, 13].map(function (s) { return [0.62, marimba(note(s), 1.6, 0.24)]; })));
    for (i = 1; i <= 6; i++) all['plop' + i] = bubble(note(i), 0.16, 0.42);
    // Jeder weitere Schwarm eines Levels klingt eine Stufe höher.
    for (i = 0; i < 12; i++) { all['school' + i] = arpeggio(Math.ceil(i / 2)); all['poke' + i] = marimba(note(i), 0.7, 0.4); }
    return all;
  }

  /** Ruhige Endlosschleife: weiche Flächen, darüber verstreute Marimbatöne. */
  function music() {
    var bar = 6, chords = [
      [73.42, 220.00, 277.18, 329.63], [61.74, 185.00, 220.00, 293.66], [98.00, 196.00, 246.94, 369.99], [110.00, 196.00, 246.94, 329.63],
      [73.42, 185.00, 277.18, 329.63], [92.50, 220.00, 277.18, 329.63], [98.00, 246.94, 293.66, 440.00], [110.00, 220.00, 293.66, 329.63]
    ];
    var mix = new Float32Array(Math.floor(chords.length * bar * RATE));
    function add(samples, start, gain) {
      for (var i = 0, at = Math.floor(start * RATE); i < samples.length; i++) mix[(at + i) % mix.length] += samples[i] * gain;
    }
    chords.forEach(function (chord, index) {
      chord.forEach(function (frequency, voice) {
        var length = bar + 2, gain = voice ? 0.032 : 0.075;
        add(render(length, function (t) {
          var swell = Math.min(1, t / 1.8) * Math.min(1, (length - t) / 2), drift = 1 + 0.0018 * Math.sin(TAU * 0.21 * t + voice);
          return (Math.sin(TAU * frequency * t) + 0.5 * Math.sin(TAU * frequency * 1.004 * drift * t) + 0.16 * Math.sin(TAU * frequency * 2 * t)) * swell * gain;
        }), index * bar, 1);
      });
    });
    var rng = Riff.core.random(2026), step = 5;
    for (var beat = 0; beat < chords.length * 8; beat++) {
      if (rng() >= 0.46) continue;
      step = Math.min(11, Math.max(1, step + Math.floor(rng() * 5) - 2));
      var pluck = marimba(note(step), 1.6, 0.07);
      for (var echo = 0; echo < 3; echo++) add(pluck, beat * bar / 8 + echo * 0.5625, Math.pow(0.42, echo));
    }
    return mix;
  }

  Riff.synth = { RATE: RATE, effects: effects, music: music };
})(typeof self !== 'undefined' ? self : globalThis);

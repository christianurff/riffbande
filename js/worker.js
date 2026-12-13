/* Rechnet im Hintergrund, damit die Animationen flüssig bleiben. */
'use strict';
if (!self.Riff || !self.Riff.core) importScripts('core.js', 'synth.js');

self.Riff.jobs = {
  level: function (plan) { return Riff.core.generate(plan); },
  hint: function (data) { return Riff.core.findHint(data.board, data.history); },
  deadEnd: function (data) { return Riff.core.solve(data.board, 8000, 4).status === 'impossible'; },
  reshuffle: function (data) { return Riff.core.reshuffle(data.board, data.seed); },
  effects: function () { return Riff.synth.effects(); },
  music: function () { return Riff.synth.music(); }
};

if (typeof importScripts === 'function') {
  self.onmessage = function (event) {
    self.postMessage({ id: event.data.id, result: Riff.jobs[event.data.job](event.data.data) });
  };
}

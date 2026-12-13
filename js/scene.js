/* Riffbande – Bühne mit Spielbrett und Heimatriff.
   Die Szenen kennen keine Regeln: Sie zeigen einen Zustand und animieren den Weg dorthin. */
(function (root) {
  'use strict';
  var Riff = root.Riff, art = Riff.art, core = Riff.core, TAU = 2 * Math.PI;
  var motion = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function calm() { return motion.matches; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v) { return Math.min(1, Math.max(0, v)); }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t); }
  function easeOut(t) { return 1 - (1 - t) * (1 - t); }
  function easeIn(t) { return t * t; }

  function quadPath(a, c, b) {
    return function (t) {
      var u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
    };
  }
  function cubicPath(a, c, d, b) {
    return function (t) {
      var u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      return { x: k[0] * a.x + k[1] * c.x + k[2] * d.x + k[3] * b.x, y: k[0] * a.y + k[1] * c.y + k[2] * d.y + k[3] * b.y };
    };
  }
  function arc(a, b) {
    return quadPath(a, { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 34 - Math.abs(b.x - a.x) * 0.08 }, b);
  }

  // ---------------------------------------------------------------- Wasser
  var WATER = { calm: ['#2bb3be', '#0b4a72'], breeze: ['#1f86b8', '#12275e'], storm: ['#5b4fa8', '#1a1440'] };

  function Sea() { this.key = ''; }
  Sea.prototype = {
    prepare: function (w, h, mood) {
      var key = w + 'x' + h + mood;
      if (key === this.key) return;
      this.key = key; this.w = w; this.h = h; this.colors = WATER[mood];
      var still = this.still = art.canvas(w / 2, h / 2), g = still.getContext('2d');
      g.scale(0.5, 0.5);
      var water = g.createLinearGradient(0, 0, 0, h);
      water.addColorStop(0, this.colors[0]); water.addColorStop(1, this.colors[1]);
      g.fillStyle = water; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 4; i++) {
        var x = w * (0.14 + 0.25 * i), wide = w * 0.07;
        g.beginPath(); g.moveTo(x - wide / 2, -10); g.lineTo(x + wide / 2, -10); g.lineTo(x + wide * 3.4, h + 10); g.lineTo(x - wide * 0.6, h + 10);
        var ray = g.createLinearGradient(0, 0, 0, h);
        ray.addColorStop(0, 'rgba(255,255,255,0.10)'); ray.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = ray; g.fill();
      }
      this.kelp = [];
      var back = art.mix(this.colors[1], '#000000', 0.18), front = art.mix(this.colors[1], '#000000', 0.38), n;
      for (n = 0; n < 9; n++) this.kelp.push(this.blade(n, 9, 0.30, back));
      for (n = 0; n < 12; n++) this.kelp.push(this.blade(n, 12, 0.18, front));
      this.bubbles = [];
      for (n = 0; n < 14; n++) this.bubbles.push({ x: Math.random() * w, seed: Math.random(), speed: rand(1 / 20, 1 / 11), size: rand(8, 28) });
      this.specks = [];
      for (n = 0; n < 34; n++) this.specks.push({ x: Math.random() * w, y: Math.random() * h, r: rand(0.8, 2.4), p: rand(0, TAU), s: rand(0.2, 0.6) });
    },
    blade: function (n, count, tall, color) {
      return { x: this.w * (n + rand(0.2, 0.8)) / count, tall: this.h * tall * rand(0.55, 1), width: rand(12, 24) * Math.min(1, this.w / 700), color: color, p: rand(0, TAU), s: rand(0.7, 1.2) };
    },
    draw: function (g, t) {
      var w = this.w, h = this.h, still = calm();
      g.drawImage(this.still, 0, 0, w, h);
      g.lineCap = 'round';
      this.kelp.forEach(function (k) {
        var sway = still ? 0 : Math.sin(t * k.s + k.p) * 0.07;
        g.save(); g.translate(k.x, h + 10); g.rotate(sway);
        g.beginPath(); g.moveTo(0, 0);
        for (var i = 1; i <= 5; i++) g.quadraticCurveTo(i % 2 ? -18 : 18, -k.tall * (i - 0.5) / 5, 0, -k.tall * i / 5);
        g.strokeStyle = k.color; g.lineWidth = k.width; g.stroke(); g.restore();
      });
      g.fillStyle = '#fff2c4';
      this.specks.forEach(function (s) {
        g.globalAlpha = 0.18 + 0.18 * Math.sin(t * s.s + s.p);
        g.fillRect(s.x + Math.sin(t * 0.2 + s.p) * 14, s.y + Math.cos(t * 0.17 + s.p) * 10, s.r, s.r);
      });
      g.globalAlpha = 0.4;
      if (!still) this.bubbles.forEach(function (b) {
        var rise = (b.seed + t * b.speed) % 1;
        g.drawImage(art.bubble(), b.x + Math.sin(t + b.seed * 9) * 8, h + 40 - rise * (h + 80), b.size, b.size);
      });
      g.globalAlpha = 1;
    }
  };

  // ---------------------------------------------------------------- Figur
  function Creature(species, asleep) {
    this.species = species; this.asleep = asleep; this.resting = false;
    this.x = 0; this.y = 0; this.z = 20; this.look = 1; this.side = 1;
    this.ready = false; this.readyAt = 0; this.lift = 0; this.glad = 0;
    this.route = null; this.squashAt = -9; this.shakeAt = -9; this.popAt = -9; this.flipAt = -9; this.grow = 1;
    this.breath = rand(0, TAU); this.pace = rand(2, 2.8); this.blinkAt = rand(1, 6);
  }
  Creature.prototype = {
    travel: function (t, options) { this.route = { path: options.path, start: t + (options.delay || 0), time: options.time, ease: options.ease || easeInOut, end: options.end, done: options.done }; },
    update: function (t) {
      var r = this.route;
      if (r && t >= r.start) {
        var p = clamp((t - r.start) / r.time), at = r.path(r.ease(p));
        this.x = at.x; this.y = at.y;
        if (p >= 1) {
          this.route = null;
          if (r.end) { this.x = r.end.x; this.y = r.end.y; }
          if (r.done) r.done(this);
        }
      }
      var goal = this.ready && t >= this.readyAt ? 1 : 0;
      this.lift += (goal - this.lift) * 0.28;
      if (t > this.blinkAt + 0.13) this.blinkAt = t + rand(2, 7);
    },
    draw: function (g, t, size) {
      var face = this.ready || t < this.glad || t - this.flipAt < 0.6 ? 'happy' : this.resting || t > this.blinkAt ? 'blink' : 'open';
      var image = this.asleep ? art.sticker('shell', 'blink') : art.creature(this.species, face);
      var sx = 1, sy = 1, dx = 0, turn = 0, since;
      if (!calm()) { var b = Math.sin(t * this.pace * (this.resting ? 0.5 : 1) + this.breath); sx += 0.02 * b; sy -= 0.022 * b; }
      since = t - this.squashAt;
      if (since >= 0 && since < 0.3) sy *= 1 - 0.2 * Math.sin(since / 0.3 * TAU) * (1 - since / 0.3);
      since = t - this.shakeAt;
      if (since >= 0 && since < 0.28) dx = Math.sin(since / 0.28 * TAU * 2) * 8 * (1 - since / 0.28);
      since = t - this.flipAt;
      if (since >= 0 && since < 0.55) turn = easeInOut(since / 0.55) * TAU;
      var bob = this.lift > 0.6 ? Math.sin((t - this.readyAt) * 9.5) * size * 0.03 : 0, box = size * 1.06 * this.grow;
      g.save();
      g.translate(this.x + dx, this.y - this.lift * size * 0.2 + bob);
      g.scale(sx * this.look, sy);
      if (turn) g.rotate(turn);
      g.drawImage(image, -box / 2, -box / 2, box, box);
      since = t - this.popAt;
      if (since >= 0 && since < 0.35) {
        var k = since / 0.35, shell = box * (1 + 0.25 * k);
        g.globalAlpha = 1 - k;
        g.drawImage(art.sticker('shell', 'blink'), -shell / 2, -shell / 2 - size * 0.45 * k, shell, shell);
      }
      g.restore();
    },
    setReady: function (ready, t, delay) {
      if (ready && !this.ready) this.readyAt = t + (delay || 0);
      this.ready = ready;
    },
    wake: function (t) {
      if (!this.asleep) return;
      this.asleep = false; this.popAt = t; this.squashAt = t; this.glad = t + 0.9;
    },
    settle: function (side) { this.side = side; this.look = side; }
  };

  // ---------------------------------------------------------------- Aufteilung
  /** Verteilt die Bänke auf die linke und rechte Felswand, im Hoch- wie im Querformat. */
  function Layout(w, h, top, bottom, count, capacity) {
    this.w = w; this.h = h; this.top = top; this.bottom = bottom; this.count = count; this.capacity = capacity;
    this.wall = Math.min(20, w * 0.026);
    this.rows = Math.max(1, Math.ceil(count / 2));
    this.row = Math.min(190, (h - top - bottom) / this.rows);
    this.size = Math.max(20, Math.min(this.row * 0.8, (w * 0.475 - this.wall) / (capacity * 0.86 + 0.35), 150));
    this.gap = this.size * 0.86;
    this.slab = { w: this.wall + this.gap * capacity + this.size * 0.35, h: Math.max(12, this.size * 0.34) };
    this.free = h - top - bottom - this.row * this.rows;
  }
  Layout.prototype = {
    /** Länge einer Bank mit `room` Plätzen. Felsnischen sind kürzer. */
    width: function (room) { return this.wall + this.gap * room + this.size * 0.35; },
    side: function (i) { return i % 2 ? -1 : 1; },
    surface: function (i) { return this.top + this.free / 2 + this.row * (Math.floor(i / 2) + 1) - this.row * 0.17; },
    slot: function (i, position) {
      var inset = this.wall + this.gap * (position + 0.55);
      return { x: i % 2 ? this.w - inset : inset, y: this.surface(i) - this.size * 0.44 };
    },
    /** Tippfläche einer Bank. */
    zone: function (i) { return { x: i % 2 ? this.w / 2 : 0, y: this.surface(i) - this.row * 0.83, w: this.w / 2, h: this.row }; }
  };

  // ---------------------------------------------------------------- Spielbrett
  var TONES = ['#e8805f', '#d9679a', '#e0a04a', '#b876d8'];
  var CHEERS = ['Flossen hoch!', 'Ab ins Blaue!', 'Juhu!', 'Schwarm komplett!', 'Blubb blubb!', 'Auf geht’s!'];
  var GOODNIGHTS = ['Gute Nacht!', 'Pssst …', 'Schlaft schön!', 'Schwarm komplett!'];

  function BoardScene(stage) {
    this.stage = stage; this.sea = new Sea(); this.board = null; this.mood = 'breeze'; this.insets = { top: 120, bottom: 130 };
    this.creatures = {}; this.leaving = []; this.particles = []; this.cheers = []; this.agenda = []; this.shelves = []; this.ghost = null;
    this.onLayout = null;
  }
  BoardScene.prototype = {
    resize: function () { this.rebuild(); },
    setInsets: function (top, bottom) {
      if (Math.abs(top - this.insets.top) < 1 && Math.abs(bottom - this.insets.bottom) < 1) return;
      this.insets = { top: top, bottom: bottom };
      this.rebuild();
    },
    after: function (delay, job) { this.agenda.push({ at: this.stage.time + delay, job: job }); },

    present: function (board, mood) {
      this.board = core.cloneBoard(board); this.mood = mood;
      this.leaving = []; this.agenda = []; this.ghost = null;
      this.rebuild();
      var self = this, t = this.stage.time, layout = this.layout;
      if (!layout) return;
      board.shelves.forEach(function (shelf, i) {
        shelf.animals.forEach(function (animal, position) {
          var node = self.creatures[animal.id], end = { x: node.x, y: node.y };
          var start = { x: end.x - layout.side(i) * layout.w * 0.6, y: end.y + rand(-30, 30) };
          node.x = start.x; node.y = start.y;
          node.travel(t, {
            path: function (k) { return { x: start.x + (end.x - start.x) * k, y: start.y + (end.y - start.y) * k }; }, end: end, ease: easeOut, time: 0.55,
            delay: Math.floor(i / 2) * 0.05 + (shelf.animals.length - position) * 0.05, done: function (n) { n.squashAt = self.stage.time; }
          });
        });
      });
    },

    rebuild: function () {
      var w = this.stage.w, h = this.stage.h, self = this, board = this.board;
      if (w < 10) return;
      this.sea.prepare(w, h, this.mood);
      if (!board) return;
      var layout = this.layout = new Layout(w, h, this.insets.top, this.insets.bottom, board.shelves.length, board.capacity), old = this.creatures, t = this.stage.time;
      this.creatures = {};
      this.shelves = board.shelves.map(function (shelf, i) {
        var host = shelf.host, tone = host === null ? TONES[shelf.id % TONES.length] : art.mix(art.signal(host), '#8a6a9a', 0.35);
        if (shelf.room) tone = '#9a93b8';
        if (shelf.outflow) tone = '#2f9fc4';
        var width = layout.width(core.roomOf(board, shelf));
        var previous = self.shelves[i];
        return {
          image: art.shelf(width, layout.slab.h, tone, self.stage.ratio), host: host, width: width, outflow: !!shelf.outflow,
          lock: core.hasLock(shelf) ? shelf.lock : null, locked: core.isLocked(board, i), unlockAt: -9,
          arms: host === null ? null : art.anemone(layout.slab.w * 0.9, layout.size * 0.6, art.signal(host), self.stage.ratio),
          closed: shelf.opensAfter > board.finished, waits: shelf.opensAfter - board.finished,
          growAt: previous && previous.growAt !== undefined ? previous.growAt : -9, glow: 0, glowMode: 'off', flashAt: -9,
          done: core.isDone(board, i)
        };
      });
      board.shelves.forEach(function (shelf, i) {
        shelf.animals.forEach(function (animal, position) {
          var node = self.creatures[animal.id] = old[animal.id] || new Creature(animal.species, animal.asleep), at = layout.slot(i, position);
          node.asleep = animal.asleep; node.resting = self.shelves[i].done; node.route = null; node.x = at.x; node.y = at.y; node.z = 20 + position;
          node.settle(layout.side(i)); node.setReady(false, t);
        });
      });
      if (this.onLayout) this.onLayout(layout);
    },

    // -- Auswahl und Hinweise
    select: function (index) {
      var self = this, t = this.stage.time;
      if (!this.board) return;
      this.board.shelves.forEach(function (shelf, i) {
        var chosen = i === index, group = chosen ? core.tipCount(shelf) : 0;
        self.shelves[i].glowMode = chosen ? 'on' : 'off';
        shelf.animals.forEach(function (animal, position) {
          var fromTip = shelf.animals.length - 1 - position;
          self.creatures[animal.id].setReady(fromTip < group, t, fromTip * 0.04);
        });
      });
    },
    showHint: function (move) {
      var from = this.board.shelves[move.from], to = this.board.shelves[move.to], last = core.tip(from);
      if (!last) return;
      this.shelves[move.from].glowMode = this.shelves[move.to].glowMode = 'pulse';
      this.ghost = {
        species: last.species, side: this.layout.side(move.from), start: this.stage.time,
        path: arc(this.layout.slot(move.from, from.animals.length - 1), this.layout.slot(move.to, to.animals.length))
      };
    },
    clearHint: function () {
      this.ghost = null;
      this.shelves.forEach(function (s) { if (s.glowMode === 'pulse') s.glowMode = 'off'; });
    },
    reject: function (index) {
      var self = this;
      this.board.shelves[index].animals.forEach(function (a) { self.creatures[a.id].shakeAt = self.stage.time; });
    },

    // -- Züge
    play: function (move, result, next) {
      var self = this, layout = this.layout, t = this.stage.time, first = this.board.shelves[move.to].animals.length;
      this.clearHint();
      this.select(null);
      result.moved.forEach(function (animal, order) {
        self.swim(self.creatures[animal.id], layout.slot(move.to, first + order), layout.side(move.to), 20 + first + order, order * 0.075);
      });
      this.board = core.cloneBoard(next);
      var landing = 0.46 + result.moved.length * 0.075;
      if (result.awakened.length) this.after(0.16, function () {
        result.awakened.forEach(function (id) { if (self.creatures[id]) self.creatures[id].wake(self.stage.time); });
      });
      if (!result.school.length) return;
      var school = next.stays ? null : this.release(result.school), over = core.isSolved(next);
      this.after(landing, function () {
        if (school) self.depart(school, move.to, layout); else self.rest(move.to);
        if (!school && over) self.after(0.9, function () { self.finale(); });
        next.shelves.forEach(function (shelf, i) {
          var view = self.shelves[i];
          if (!view) return;
          if (result.unlocked.indexOf(i) >= 0) { view.locked = false; view.unlockAt = self.stage.time; }
          if (result.opened.indexOf(i) >= 0) { view.closed = false; view.growAt = self.stage.time; }
          else if (view.closed) view.waits = shelf.opensAfter - next.finished;
        });
      });
      void t;
    },

    /** Nimmt die Tiere vom Brett und merkt sie für den Abschied vor. */
    release: function (animals) {
      var self = this;
      return animals.map(function (animal) {
        var node = self.creatures[animal.id];
        delete self.creatures[animal.id];
        node.resting = false;
        self.leaving.push(node);
        return node;
      });
    },
    /** Volles Riff: Der fertige Schwarm schläft auf seiner Bank ein. */
    rest: function (index) {
      var self = this, t = this.stage.time, layout = this.layout, middle = layout.slot(index, (layout.capacity - 1) / 2);
      this.shelves[index].flashAt = t; this.shelves[index].done = true;
      this.board.shelves[index].animals.forEach(function (a) { self.creatures[a.id].resting = true; self.creatures[a.id].glad = t + 0.9; });
      this.puff(middle.x, middle.y, 8, layout.size * 2);
      this.cheers.push({ text: GOODNIGHTS[Math.floor(Math.random() * GOODNIGHTS.length)], x: layout.w / 2, y: Math.max(layout.top + 40, layout.surface(index) - layout.size - 20), start: t });
    },
    /** Alles sortiert: Die ruhenden Schwärme wachen auf und ziehen gemeinsam los. */
    finale: function () {
      var self = this, layout = this.layout, order = 0;
      this.cheers.push({ text: 'Alle zusammen!', x: layout.w / 2, y: layout.h * 0.4, start: this.stage.time });
      this.board.shelves.forEach(function (shelf, i) {
        if (!shelf.animals.length) return;
        var school = self.release(shelf.animals);
        shelf.animals = []; self.shelves[i].done = false;
        self.after(order++ * 0.1, function () { self.depart(school, i, layout, true); });
      });
    },

    /** Gleicht die Szene mit einem beliebigen Brett ab (Zurück, Strudel, Neustart, neue Bank). */
    sync: function (next, whirl) {
      var self = this, before = this.board, t = this.stage.time;
      this.clearHint();
      var places = {}, id;
      for (id in this.creatures) places[id] = { x: this.creatures[id].x, y: this.creatures[id].y };
      var grown = next.shelves.length > before.shelves.length;
      this.board = core.cloneBoard(next);
      this.agenda = this.agenda.filter(function (a) { return a.keep; });
      this.leaving = this.leaving.filter(function (n) { return n.route && n.route.away; });
      var sameShape = next.shelves.length === before.shelves.length;
      if (!sameShape) this.rebuild();
      else this.shelves.forEach(function (view, i) {
        var opensAfter = next.shelves[i].opensAfter;
        view.closed = opensAfter > next.finished; view.waits = opensAfter - next.finished; view.glowMode = 'off';
        view.done = core.isDone(next, i); view.locked = core.isLocked(next, i);
      });
      if (grown) this.shelves[next.shelves.length - 1].growAt = t;
      var layout = this.layout, known = {};
      next.shelves.forEach(function (shelf, i) {
        shelf.animals.forEach(function (animal, position) {
          var node = self.creatures[animal.id], target = layout.slot(i, position), from = places[animal.id];
          known[animal.id] = true;
          if (!node) node = self.creatures[animal.id] = new Creature(animal.species, animal.asleep);
          node.setReady(false, t); node.resting = core.isDone(next, i);
          if (!from) from = { x: layout.w / 2, y: -80 };
          node.x = from.x; node.y = from.y;
          if (animal.asleep) node.asleep = true; else node.wake(t);
          if (Math.abs(from.x - target.x) + Math.abs(from.y - target.y) > 1 || node.route) {
            self.swim(node, target, layout.side(i), 20 + position, whirl ? rand(0, 0.25) : 0, whirl);
          } else { node.settle(layout.side(i)); node.z = 20 + position; }
        });
      });
      for (id in this.creatures) if (!known[id]) delete this.creatures[id];
    },

    swim: function (node, target, side, z, delay, whirl) {
      var self = this, start = { x: node.x, y: node.y }, w = this.stage.w, h = this.stage.h;
      node.z = 60;
      node.setReady(false, this.stage.time);
      if (Math.abs(target.x - start.x) > 8) node.look = target.x > start.x ? 1 : -1;
      var path = whirl ? cubicPath(start, { x: w / 2 + rand(-160, 160), y: h / 2 - 260 }, { x: w / 2 + rand(-160, 160), y: h / 2 + 260 }, target) : arc(start, target);
      if (!whirl) this.puff(start.x, start.y, 2, 18);
      node.travel(this.stage.time, {
        path: path, end: target, delay: delay, time: whirl ? 0.95 : 0.42,
        done: function (n) { n.z = z; n.settle(side); n.squashAt = self.stage.time; }
      });
    },

    /** Ein vollständiger Schwarm zieht eine Schleife und verschwindet ins offene Meer. */
    depart: function (school, index, layout, quiet) {
      var self = this, t = this.stage.time, side = layout.side(index), w = layout.w, mx = w / 2, my = layout.surface(index) - layout.size;
      this.shelves[index].flashAt = t;
      var middle = layout.slot(index, (layout.capacity - 1) / 2);
      this.puff(middle.x, middle.y, 14, layout.size * 2);
      if (!quiet) this.cheers.push({ text: CHEERS[Math.floor(Math.random() * CHEERS.length)], x: mx, y: Math.max(layout.top + 40, my - 20), start: t });
      school.slice().reverse().forEach(function (node, order) {
        var start = { x: node.x, y: node.y }, rise = order * 14, turn = { x: mx + side * 40, y: my - 70 - rise };
        var first = cubicPath(start, { x: start.x + side * 60, y: start.y - 90 }, { x: mx - side * 40, y: my + 40 }, turn);
        var second = cubicPath(turn, { x: mx + side * w * 0.28, y: my - 190 - rise }, { x: mx + side * w * 0.1, y: layout.h * 0.05 }, { x: mx - side * w * 0.2, y: -160 });
        node.settle(side); node.glad = t + 5; node.z = 70 + order;
        node.travel(t, {
          path: function (k) { node.grow = 1 + 0.2 * clamp(k * 3); return k < 0.5 ? first(k * 2) : second(k * 2 - 1); },
          time: 1.55, delay: order * 0.1, ease: easeIn,
          done: function (n) { self.leaving.splice(self.leaving.indexOf(n), 1); }
        });
        node.route.away = true;
      });
    },

    puff: function (x, y, count, spread) {
      for (var i = 0; i < count; i++) this.particles.push({
        image: art.bubble(), x: x + rand(-spread, spread), y: y + rand(-16, 16), vx: rand(-14, 14), vy: -rand(60, 130),
        size: rand(9, 25), start: this.stage.time, life: rand(0.6, 1.2), fade: true
      });
    },
    /** Blasenregen zum gelösten Level. */
    celebrate: function () {
      var h = this.stage.h, colors = [art.SUN, art.CORAL, art.LAGOON, art.SAND];
      for (var i = 0; i < 46; i++) {
        var life = rand(1.6, 3);
        this.particles.push({ image: art.tintedBubble(colors[i % 4]), x: rand(0, this.stage.w), y: h + 40, vx: rand(-30, 30), vy: -(h + 140) / life, size: rand(20, 70), start: this.stage.time + rand(0, 0.9), life: life });
      }
    },

    // -- Bild für Bild
    draw: function (g, t) {
      var self = this, layout = this.layout, size = layout ? layout.size : 0, id;
      this.agenda.filter(function (a) { return a.at <= t; }).forEach(function (a) {
        self.agenda.splice(self.agenda.indexOf(a), 1);
        a.job();
      });
      this.sea.draw(g, t);
      if (!layout || !this.board) return;

      this.shelves.forEach(function (view, i) {
        var side = layout.side(i), y = layout.surface(i), x = side > 0 ? 0 : layout.w, slab = layout.slab;
        var goal = view.glowMode === 'on' ? 0.38 : view.glowMode === 'pulse' ? 0.36 + 0.24 * Math.sin(t * 7) : 0;
        view.glow += (goal - view.glow) * 0.25;
        var flash = t - view.flashAt < 0.7 ? 0.9 * (1 - (t - view.flashAt) / 0.7) : 0, strength = Math.max(view.glow, flash);
        if (strength > 0.01) {
          g.globalAlpha = strength; g.globalCompositeOperation = 'lighter';
          g.drawImage(art.glow(), x + side * view.width / 2 - view.width * 0.625, y - size * 1.3, view.width * 1.25, size * 2);
          g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        }
        if (view.closed) return;
        var length = easeOut(clamp((t - view.growAt) / 0.55));
        g.save(); g.translate(x, y); g.scale(side * Math.max(0.001, length), 1);
        if (view.arms) g.drawImage(view.arms, 0, -size * 0.6 + 4, slab.w * 0.9, size * 0.6);
        // Eine leere Strömungsbank ist für den Rest des Levels nutzlos und tritt zurück.
        if (view.outflow && !self.board.shelves[i].animals.length) g.globalAlpha = 0.4;
        g.drawImage(view.image, 0, -6, view.width, slab.h);
        if (view.outflow) self.drawCurrent(g, t, size, view.width, slab.h);
        g.restore(); g.globalAlpha = 1;
      });
      this.drawWalls(g);

      this.shelves.forEach(function (view, i) {
        if (!view.closed) return;
        var side = layout.side(i), y = layout.surface(i), x = side > 0 ? 0 : layout.w;
        g.save(); g.translate(x + side * (size * 0.55 + layout.wall * 0.5), y - size * 0.24); g.scale(side, 1);
        g.drawImage(art.sticker('bud', 'blink'), -size / 2, -size / 2, size, size); g.restore();
        g.font = '800 ' + Math.max(13, size * 0.24) + 'px ' + self.stage.font; g.fillStyle = art.SAND;
        g.textAlign = side > 0 ? 'left' : 'right'; g.textBaseline = 'middle';
        g.fillText(view.waits === 1 ? 'noch 1 Schwarm' : 'noch ' + view.waits + ' Schwärme', x + side * (size * 1.15 + layout.wall * 0.5), y - size * 0.26);
      });

      var nodes = this.leaving.slice();
      for (id in this.creatures) nodes.push(this.creatures[id]);
      nodes.forEach(function (n) { n.update(t); });
      nodes.sort(function (a, b) { return a.z - b.z; });
      nodes.forEach(function (n) { if (n.z <= 60) n.draw(g, t, size); });
      if (this.board.together) this.drawHearts(g, t, size);

      this.shelves.forEach(function (view, i) {
        if (view.lock !== null && (view.locked || t - view.unlockAt < 0.6)) self.drawLock(g, t, size, i, view);
        if (view.done) { self.drawDone(g, t, size, i); return; }
        if (view.host === null) return;
        var side = layout.side(i), r = size * 0.27, cx = (side > 0 ? 0 : layout.w) + side * (layout.slab.w - size * 0.18), cy = layout.surface(i) + layout.slab.h * 0.35;
        g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fillStyle = art.SAND; g.fill();
        g.lineWidth = Math.max(2, size * 0.04); g.strokeStyle = art.signal(view.host); g.stroke();
        g.save(); g.translate(cx, cy); g.scale(side, 1); g.drawImage(art.creature(view.host), -size * 0.24, -size * 0.24, size * 0.48, size * 0.48); g.restore();
      });

      nodes.forEach(function (n) { if (n.z > 60) n.draw(g, t, size); });
      if (this.ghost) this.drawGhost(g, t, size);
      this.particles = this.particles.filter(function (p) { return t < p.start + p.life; });
      this.particles.forEach(function (p) {
        var k = (t - p.start) / p.life;
        if (k < 0) return;
        g.globalAlpha = p.fade ? 1 - k : 1;
        g.drawImage(p.image, p.x + p.vx * k * p.life - p.size / 2, p.y + p.vy * k * p.life - p.size / 2, p.size, p.size);
      });
      g.globalAlpha = 1;
      this.drawCheers(g, t);
    },

    drawWalls: function (g) {
      var h = this.stage.h, w = this.stage.w, k = this.layout.wall / 20, tone = art.mix(this.sea.colors[1], '#3a2348', 0.55);
      [1, -1].forEach(function (side) {
        g.save(); g.translate(side > 0 ? 0 : w, 0); g.scale(side, 1);
        g.beginPath(); g.moveTo(-30, -20); g.lineTo(14 * k, -20);
        for (var i = 0; i * 46 < h + 60; i++) g.quadraticCurveTo(34 * k, i * 46 + 2, (i % 2 ? 20 : 12) * k, i * 46 + 26);
        g.lineTo(-30, h + 60); g.closePath();
        g.fillStyle = tone; g.fill(); g.lineWidth = 3; g.strokeStyle = art.alpha(art.lighter(tone), 0.35); g.stroke(); g.restore();
      });
    },
    /** Pfeile auf der Strömungsbank treiben zum offenen Ende. */
    drawCurrent: function (g, t, size, width, h) {
      var a = size * 0.1, n, k, x;
      g.strokeStyle = '#fff'; g.lineWidth = Math.max(2.5, size * 0.055); g.lineCap = g.lineJoin = 'round';
      for (n = 0; n < 4; n++) {
        k = calm() ? (n + 0.5) / 4 : (t * 0.22 + n / 4) % 1;
        x = this.layout.wall + (width - this.layout.wall - size * 0.35) * k;
        g.save(); g.globalAlpha *= 0.95 * Math.sin(k * Math.PI);
        g.beginPath(); g.moveTo(x - a * 0.6, h * 0.36 - a); g.lineTo(x + a * 0.6, h * 0.36); g.lineTo(x - a * 0.6, h * 0.36 + a); g.stroke(); g.restore();
      }
    },
    /** Herzen zwischen unzertrennlichen Nachbarn. Sie schwimmen beim Umzug mit. */
    drawHearts: function (g, t, size) {
      var self = this, r = size * 0.1;
      this.board.shelves.forEach(function (shelf, i) {
        if (self.shelves[i] && self.shelves[i].done) return;
        for (var n = 1; n < shelf.animals.length; n++) {
          var a = shelf.animals[n - 1], b = shelf.animals[n], one = self.creatures[a.id], two = self.creatures[b.id];
          if (a.species !== b.species || a.asleep || b.asleep || !one || !two || Math.abs(one.x - two.x) > size * 1.3 || Math.abs(one.y - two.y) > size) continue;
          var beat = calm() ? 1 : 1 + 0.12 * Math.sin(t * 3.4 + n);
          g.save(); g.translate((one.x + two.x) / 2, (one.y + two.y) / 2 + size * 0.2 - (one.lift + two.lift) * size * 0.1); g.scale(beat, beat);
          g.beginPath(); g.moveTo(0, r * 1.25);
          g.bezierCurveTo(-r * 2.1, -r * 0.1, -r * 1.1, -r * 1.6, 0, -r * 0.5);
          g.bezierCurveTo(r * 1.1, -r * 1.6, r * 2.1, -r * 0.1, 0, r * 1.25);
          g.closePath(); g.lineJoin = 'round'; g.lineWidth = Math.max(3, size * 0.07); g.strokeStyle = art.SAND; g.stroke(); g.fillStyle = art.CORAL; g.fill(); g.restore();
        }
      });
    },
    /** Netz über der Schlossbank und eine Plakette mit der Art, die sie öffnet. */
    drawLock: function (g, t, size, i, view) {
      var layout = this.layout, side = layout.side(i), open = view.locked ? 0 : clamp((t - view.unlockAt) / 0.6), n, step = size * 0.26;
      var left = layout.wall * 0.6, right = view.width - size * 0.1, top = -size * 1.02, bottom = size * 0.04, r = size * 0.33;
      g.save(); g.translate(side > 0 ? 0 : layout.w, layout.surface(i)); g.scale(side, 1); g.globalAlpha = 1 - open;
      g.save(); g.beginPath(); g.rect(left, top - size * 0.5 * open, right - left, bottom - top); g.clip();
      g.fillStyle = 'rgba(23,40,74,0.34)'; g.fillRect(left, top - size * 0.5 * open, right - left, bottom - top);
      g.beginPath();
      for (n = left - size * 1.2; n < right + size * 1.2; n += step) { g.moveTo(n, top - size * 0.5 * open); g.lineTo(n + size * 1.06, bottom); g.moveTo(n + size * 1.06, top - size * 0.5 * open); g.lineTo(n, bottom); }
      g.strokeStyle = 'rgba(255,243,220,0.5)'; g.lineWidth = Math.max(1.5, size * 0.025); g.stroke(); g.restore();
      // Vorhängeschloss: Bügel, Körper, Schlüsselart.
      g.translate(right - r * 0.5, -size * 0.36); g.scale(1 + open * 0.5, 1 + open * 0.5);
      g.beginPath(); g.arc(0, -r * 0.75, r * 0.58, Math.PI, 0); g.lineTo(r * 0.58, -r * 0.3); g.moveTo(-r * 0.58, -r * 0.75); g.lineTo(-r * 0.58, -r * 0.3);
      g.lineCap = 'round'; g.lineWidth = r * 0.46; g.strokeStyle = art.SAND; g.stroke(); g.lineWidth = r * 0.24; g.strokeStyle = '#8b93ad'; g.stroke();
      g.beginPath(); g.arc(0, r * 0.25, r, 0, TAU); g.fillStyle = art.SUN; g.fill(); g.lineWidth = Math.max(2, size * 0.05); g.strokeStyle = art.SAND; g.stroke();
      g.drawImage(art.creature(view.lock), -r * 0.88, r * 0.25 - r * 0.88, r * 1.76, r * 1.76);
      g.restore(); g.globalAlpha = 1;
    },
    /** Sternplakette und aufsteigende Z: Diese Bank ist fertig und bleibt belegt. */
    drawDone: function (g, t, size, i) {
      var layout = this.layout, side = layout.side(i), r = size * 0.27, edge = side > 0 ? 0 : layout.w;
      var cx = edge + side * (layout.slab.w - size * 0.18), cy = layout.surface(i) + layout.slab.h * 0.35, k, n;
      g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fillStyle = art.SUN; g.fill(); g.lineWidth = Math.max(2, size * 0.05); g.strokeStyle = art.SAND; g.stroke();
      g.beginPath();
      for (n = 0; n < 10; n++) g.lineTo(cx + Math.sin(n * TAU / 10) * r * (n % 2 ? 0.28 : 0.64), cy - Math.cos(n * TAU / 10) * r * (n % 2 ? 0.28 : 0.64));
      g.closePath(); g.fillStyle = '#fff'; g.fill();
      g.fillStyle = art.SAND; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (n = 0; n < 3; n++) {
        k = calm() ? 0.25 + n * 0.25 : (t * 0.28 + n / 3 + i * 0.17) % 1;
        g.globalAlpha = 0.85 * Math.sin(k * Math.PI);
        g.font = '800 ' + Math.round(size * (0.2 + 0.2 * k)) + 'px ' + this.stage.font;
        g.fillText('z', edge + side * (layout.slab.w - size * (0.5 - 0.35 * k)), layout.surface(i) - size * (0.55 + 0.5 * k));
      }
      g.globalAlpha = 1;
    },
    /** Ein Geisterbild schwimmt den empfohlenen Weg voraus. */
    drawGhost: function (g, t, size) {
      var k = ((t - this.ghost.start) % 1.7), at = this.ghost.path(easeInOut(clamp((k - 0.2) / 0.9)));
      var visible = k < 0.2 ? k / 0.2 : k < 1.1 ? 1 : Math.max(0, 1 - (k - 1.1) / 0.25);
      g.save(); g.globalAlpha = 0.65 * visible; g.translate(at.x, at.y); g.scale(this.ghost.side, 1);
      g.drawImage(art.creature(this.ghost.species), -size * 0.53, -size * 0.53, size * 1.06, size * 1.06); g.restore();
    },
    drawCheers: function (g, t) {
      var font = this.stage.font, w = this.stage.w;
      this.cheers = this.cheers.filter(function (c) { return t - c.start < 1.15; });
      this.cheers.forEach(function (c) {
        var k = t - c.start, scale = k < 0.2 ? 0.3 + 0.7 * easeOut(k / 0.2) : 1, leave = clamp((k - 0.75) / 0.4);
        g.save(); g.globalAlpha = 1 - leave; g.translate(c.x, c.y - 50 * leave); g.scale(scale, scale);
        g.font = '800 ' + Math.min(42, w * 0.075) + 'px ' + font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        g.lineWidth = 8; g.strokeStyle = art.CORAL; g.strokeText(c.text, 0, 0); g.fillStyle = art.SAND; g.fillText(c.text, 0, 0); g.restore();
      });
    },

    /** Prüfhilfe: vergleicht die sichtbaren Tiere mit dem Brett. */
    mismatch: function () {
      var self = this, problem = null, count = 0;
      this.board.shelves.forEach(function (shelf, i) {
        shelf.animals.forEach(function (animal, position) {
          var node = self.creatures[animal.id], target = self.layout.slot(i, position);
          count++;
          if (!node) problem = 'Tier ' + animal.id + ' fehlt';
          else if (Math.abs(node.x - target.x) + Math.abs(node.y - target.y) > 2) problem = 'Tier ' + animal.id + ' am falschen Platz';
          else if (node.asleep !== animal.asleep) problem = 'Tier ' + animal.id + ' schläft falsch';
          else if (node.resting !== core.isDone(self.board, i)) problem = 'Tier ' + animal.id + ' ruht falsch';
          else if (node.look !== self.layout.side(i)) problem = 'Tier ' + animal.id + ' schaut falsch';
        });
      });
      if (Object.keys(this.creatures).length !== count) problem = 'falsche Anzahl';
      if (this.leaving.length) problem = this.leaving.length + ' Tiere hängen beim Abschied fest';
      return problem;
    }
  };

  // ---------------------------------------------------------------- Heimatriff
  function HomeScene(stage) { this.stage = stage; this.sea = new Sea(); this.friends = []; this.nodes = []; this.corals = 0; this.onPoke = null; }
  HomeScene.prototype = {
    populate: function (friends, corals) { this.friends = friends; this.corals = corals; this.rebuild(); },
    resize: function () { this.rebuild(); },
    rebuild: function () {
      var self = this, w = this.stage.w, h = this.stage.h;
      if (w < 10) return;
      this.sea.prepare(w, h, 'calm');
      this.size = Math.min(112, Math.max(62, w * 0.14));
      this.nodes = this.friends.map(function (species, i) {
        var node = new Creature(species, false);
        node.x = rand(50, w - 50); node.y = h * rand(0.06, 0.84); node.z = i;
        self.wander(node);
        return node;
      });
      this.plant(w, h);
    },
    plant: function (w, h) {
      var ratio = this.stage.ratio, tall = this.tall = Math.min(260, h * 0.3), c = this.floor = art.canvas(w * ratio, tall * ratio), g = c.getContext('2d');
      var rng = core.random(77), tones = ['#ff6f59', '#ffc94d', '#d9679a', '#27c2b4', '#b876d8', '#ff9f5a'], pen = new art.Pen(g, 'open'), k = Math.min(1, w / 640);
      g.scale(ratio, ratio);
      g.beginPath(); g.moveTo(-10, tall + 10); g.lineTo(-10, tall - h * 0.07);
      g.bezierCurveTo(w * 0.3, tall - h * 0.12, w * 0.65, tall - h * 0.02, w + 10, tall - h * 0.06); g.lineTo(w + 10, tall + 10);
      g.fillStyle = '#e9c98f'; g.fill();
      // Zufällige, aber feste Plätze: Das Riff wächst, ohne umzuziehen.
      for (var i = 0; i < Math.min(26, this.corals); i++) {
        var tone = tones[i % tones.length], x = w * (0.03 + 0.94 * rng()), y = tall - h * (0.02 + 0.055 * rng()), height = (70 + 80 * rng()) * k, arms = 3 + Math.floor(rng() * 3);
        for (var arm = 0; arm < arms; arm++) {
          var lean = (arm / (arms - 1) - 0.5) * 1.3, reach = 0.7 + 0.3 * rng(), ex = Math.sin(lean) * height * 0.8, ey = Math.cos(lean) * height * reach;
          pen.stroke(art.shape().move(x, y).quad(x + ex, y - ey, x + ex * 0.2, y - ey * 0.6), arm % 2 ? art.darker(tone) : tone, 17 * k);
          pen.oval(x + ex, y - ey, 12 * k, 12 * k, art.lighter(tone));
        }
      }
    },
    wander: function (node) {
      var self = this, w = this.stage.w, h = this.stage.h, start = { x: node.x, y: node.y }, end = { x: rand(50, w - 50), y: h * rand(0.06, 0.84) };
      var distance = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
      node.travel(this.stage.time, {
        path: quadPath(start, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 + rand(-120, 120) }, end), end: end, delay: rand(0.1, 1.2),
        time: distance / (calm() ? 20 : 58) + 1, done: function (n) { self.wander(n); }
      });
      node.look = end.x > start.x ? 1 : -1;
    },
    poke: function (x, y) {
      var size = this.size, hit = this.nodes.filter(function (n) { return Math.abs(n.x - x) < size * 0.6 && Math.abs(n.y - y) < size * 0.6; }).pop();
      if (!hit) return;
      hit.flipAt = this.stage.time;
      if (this.onPoke) this.onPoke(hit.species);
    },
    draw: function (g, t) {
      var size = this.size;
      this.sea.draw(g, t);
      this.nodes.forEach(function (n) { n.update(t); n.draw(g, t, size); });
      if (this.floor) g.drawImage(this.floor, 0, this.stage.h - this.tall, this.stage.w, this.tall);
    }
  };

  // ---------------------------------------------------------------- Bühne
  function Stage(canvas) {
    this.canvas = canvas; this.g = canvas.getContext('2d', { alpha: false }); this.w = 0; this.h = 0; this.ratio = 1; this.time = 0; this.scene = null;
    this.font = getComputedStyle(document.body).fontFamily;
    this.home = new HomeScene(this); this.boardScene = new BoardScene(this); this.frames = 0;
    var self = this;
    this.fit();
    root.addEventListener('resize', function () { self.fit(); });
    root.addEventListener('orientationchange', function () { setTimeout(function () { self.fit(); }, 250); });
    (function loop() { root.requestAnimationFrame(loop); self.frame(performance.now() / 1000); })();
  }
  Stage.prototype = {
    fit: function () {
      var w = root.innerWidth, h = root.innerHeight, ratio = Math.min(2, root.devicePixelRatio || 1);
      if (w === this.w && h === this.h && ratio === this.ratio) return;
      this.w = w; this.h = h; this.ratio = ratio;
      this.canvas.width = Math.round(w * ratio); this.canvas.height = Math.round(h * ratio);
      this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
      this.home.resize(); this.boardScene.resize();
    },
    show: function (scene) { this.scene = scene; },
    frame: function (t) {
      this.time = t;
      if (!this.scene || !this.w) return;
      this.g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      this.scene.draw(this.g, t);
      this.frames++;
    }
  };

  Riff.Stage = Stage;
})(self);

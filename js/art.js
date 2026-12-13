/* Riffbande – alle Figuren und Requisiten, als Code gezeichnet. */
(function (root) {
  'use strict';
  var Riff = root.Riff = root.Riff || {};

  // ---------------------------------------------------------------- Farben
  function mix(a, b, amount) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), out = '#';
    [16, 8, 0].forEach(function (shift) {
      var from = (x >> shift) & 255, to = (y >> shift) & 255, value = Math.round(from + (to - from) * amount);
      out += (value < 16 ? '0' : '') + value.toString(16);
    });
    return out;
  }
  function lighter(c) { return mix(c, '#ffffff', 0.32); }
  function darker(c) { return mix(c, '#1b1440', 0.28); }
  function alpha(c, a) {
    var v = parseInt(c.slice(1), 16);
    return 'rgba(' + (v >> 16) + ',' + ((v >> 8) & 255) + ',' + (v & 255) + ',' + a + ')';
  }
  var INK = '#17284a', SAND = '#fff3dc', CORAL = '#ff6f59', SUN = '#ffc94d', LAGOON = '#27c2b4';

  // ---------------------------------------------------------------- Formen
  /** Merkt sich einen Umriss samt Ausdehnung, damit Verläufe passen. */
  function Shape() { this.steps = []; this.x = 0; this.y = 0; this.box = [1e9, 1e9, -1e9, -1e9]; }
  Shape.prototype = {
    reach: function (x, y) {
      var b = this.box;
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    },
    move: function (x, y) { this.steps.push(['moveTo', x, y]); this.reach(x, y); this.x = x; this.y = y; return this; },
    line: function (x, y) { this.steps.push(['lineTo', x, y]); this.reach(x, y); this.x = x; this.y = y; return this; },
    quad: function (x, y, cx, cy) {
      for (var t = 0.1; t < 1; t += 0.1) {
        var u = 1 - t;
        this.reach(u * u * this.x + 2 * u * t * cx + t * t * x, u * u * this.y + 2 * u * t * cy + t * t * y);
      }
      this.steps.push(['quadraticCurveTo', cx, cy, x, y]); this.reach(x, y); this.x = x; this.y = y;
      return this;
    },
    cubic: function (x, y, ax, ay, bx, by) {
      for (var t = 0.1; t < 1; t += 0.1) {
        var u = 1 - t;
        this.reach(u * u * u * this.x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x,
          u * u * u * this.y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y);
      }
      this.steps.push(['bezierCurveTo', ax, ay, bx, by, x, y]); this.reach(x, y); this.x = x; this.y = y;
      return this;
    },
    close: function () { this.steps.push(['closePath']); return this; },
    trace: function (g) {
      g.beginPath();
      this.steps.forEach(function (s) { g[s[0]].apply(g, s.slice(1)); });
    }
  };
  function shape() { return new Shape(); }

  function ellipseShape(x, y, rx, ry, turn) {
    var s = shape(), a = (turn || 0) * Math.PI / 180, c = Math.cos(a), d = Math.sin(a);
    s.steps.push(['ellipse', x, y, rx, ry, a, 0, 2 * Math.PI]);
    var w = Math.sqrt(rx * rx * c * c + ry * ry * d * d), h = Math.sqrt(rx * rx * d * d + ry * ry * c * c);
    s.reach(x - w, y - h); s.reach(x + w, y + h);
    return s;
  }

  // ---------------------------------------------------------------- Stift
  /** Zeichnet auf einer Fläche von 200 × 200 Punkten. Alle Tiere schauen nach rechts. */
  function Pen(g, face) { this.g = g; this.face = face; }
  Pen.prototype = {
    fill: function (s, color) { s.trace(this.g); this.g.fillStyle = color; this.g.fill(); },
    /** Körperform mit weichem Verlauf: oben hell, unten dunkler. */
    body: function (s, color) {
      var g = this.g, gradient = g.createLinearGradient(0, s.box[1], 0, s.box[3]);
      gradient.addColorStop(0, lighter(color)); gradient.addColorStop(0.45, color); gradient.addColorStop(1, darker(color));
      this.fill(s, gradient);
    },
    oval: function (x, y, rx, ry, color, turn) { this.fill(ellipseShape(x, y, rx, ry, turn), color); },
    bodyOval: function (x, y, rx, ry, color, turn) { this.body(ellipseShape(x, y, rx, ry, turn), color); },
    stroke: function (s, color, width) {
      var g = this.g;
      s.trace(g); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
    },
    shine: function (x, y, rx, ry, turn) { this.oval(x, y, rx, ry, 'rgba(255,255,255,0.45)', turn === undefined ? -25 : turn); },
    eye: function (x, y, r, lid) {
      if (this.face === 'open') {
        this.oval(x, y, r, r * 1.08, '#fff');
        this.oval(x + r * 0.22, y + r * 0.06, r * 0.62, r * 0.7, INK);
        this.oval(x + r * 0.42, y - r * 0.26, r * 0.24, r * 0.24, '#fff');
        this.oval(x + r * 0.02, y + r * 0.34, r * 0.12, r * 0.12, '#fff');
      } else if (this.face === 'blink') {
        this.stroke(shape().move(x - r * 0.75, y).quad(x + r * 0.75, y, x, y + r * 0.7), lid || INK, r * 0.32);
      } else {
        this.stroke(shape().move(x - r * 0.75, y + r * 0.35).quad(x + r * 0.75, y + r * 0.35, x, y - r * 0.95), lid || INK, r * 0.36);
      }
    },
    cheek: function (x, y, color) { this.oval(x, y, 9, 6, color || alpha('#ff5c7a', 0.5)); },
    smile: function (x, y, w) {
      if (this.face === 'happy') {
        this.fill(shape().move(x - w / 2, y).line(x + w / 2, y).quad(x - w / 2, y, x, y + w * 1.15).close(), INK);
        this.oval(x, y + w * 0.36, w * 0.22, w * 0.14, '#ff7a8a');
      } else this.stroke(shape().move(x - w / 2, y).quad(x + w / 2, y, x, y + w * 0.6), INK, 4.5);
    }
  };

  // ---------------------------------------------------------------- Die Bande
  var SPECIES = [
    { key: 'octopus', name: 'Tilda', kind: 'Krake', color: '#9a63e8', fact: 'Kraken haben drei Herzen und blaues Blut.' },
    { key: 'puffer', name: 'Piks', kind: 'Kugelfisch', color: '#ffcb2e', fact: 'Bei Gefahr schluckt der Kugelfisch Wasser und wird kugelrund.' },
    { key: 'crab', name: 'Zwicki', kind: 'Krabbe', color: '#ee4136', fact: 'Die meisten Krabben laufen seitwärts, weil ihre Beine so am besten beugen.' },
    { key: 'turtle', name: 'Moosbert', kind: 'Meeresschildkröte', color: '#7cc142', fact: 'Weibchen kehren zur Eiablage oft in die Gegend zurück, in der sie selbst geschlüpft sind.' },
    { key: 'whale', name: 'Wummo', kind: 'Wal', color: '#2e86e8', fact: 'Wale sind Säugetiere und müssen zum Atmen auftauchen.' },
    { key: 'axolotl', name: 'Pippa', kind: 'Axolotl', color: '#ff9cc2', fact: 'Ein Axolotl kann ganze Beine nachwachsen lassen. Er lebt eigentlich im Süßwasser und ist hier nur zu Besuch.' },
    { key: 'seahorse', name: 'Kringel', kind: 'Seepferdchen', color: '#ff8b2c', fact: 'Bei den Seepferdchen trägt das Männchen die Jungen aus.' },
    { key: 'jelly', name: 'Lumi', kind: 'Qualle', color: '#e6e0ff', fact: 'Quallen bestehen zu rund 95 Prozent aus Wasser und kommen ohne Gehirn aus.' },
    { key: 'manta', name: 'Flatterike', kind: 'Mantarochen', color: '#1eb7a8', fact: 'Das Fleckenmuster am Bauch ist bei jedem Manta anders, wie ein Fingerabdruck.' },
    { key: 'penguin', name: 'Frack', kind: 'Pinguin', color: '#2b3350', signal: '#a9d8ff', fact: 'Kaiserpinguine können über 500 Meter tief tauchen.' },
    { key: 'hermit', name: 'Häusle', kind: 'Einsiedlerkrebs', color: '#b0713f', fact: 'Wächst der Einsiedlerkrebs, zieht er in ein größeres Schneckenhaus um.' },
    { key: 'angler', name: 'Funzel', kind: 'Anglerfisch', color: '#5a2d55', signal: '#e0457b', fact: 'Das Licht an der Angel machen Bakterien, die dort wohnen.' }
  ];

  var draw = {
    octopus: function (p, c) {
      [[62, 118, 38, 176, 18, 148, darker(c)], [138, 118, 162, 176, 182, 148, darker(c)], [78, 122, 66, 188, 44, 180, c],
        [122, 122, 134, 188, 156, 180, c], [100, 124, 96, 178, 104, 184, c]].forEach(function (a) {
        p.stroke(shape().move(a[0], a[1]).quad(a[4], a[5], a[2], a[3]), a[6], 23);
      });
      [[60, 158], [140, 158], [72, 146], [128, 146], [101, 158]].forEach(function (d) { p.oval(d[0], d[1], 4.5, 4.5, lighter(c)); });
      p.bodyOval(100, 82, 66, 60, c);
      var spot = alpha(darker(c), 0.5);
      p.oval(62, 58, 8, 7, spot); p.oval(52, 78, 5, 5, spot); p.oval(78, 42, 5, 4, spot);
      p.shine(120, 42, 16, 8, 20);
      p.eye(92, 88, 17); p.eye(136, 88, 17); p.cheek(74, 110); p.cheek(150, 110); p.smile(114, 110, 20);
    },
    puffer: function (p, c) {
      var orange = '#f08c1e';
      for (var i = 0; i < 18; i++) {
        var a = i / 18 * 2 * Math.PI;
        p.fill(shape().move(104 + Math.cos(a) * 84, 100 + Math.sin(a) * 82).line(104 + Math.cos(a + 0.14) * 62, 100 + Math.sin(a + 0.14) * 60)
          .line(104 + Math.cos(a - 0.14) * 62, 100 + Math.sin(a - 0.14) * 60).close(), orange);
      }
      p.fill(shape().move(44, 100).quad(8, 72, 20, 92).quad(8, 130, 24, 100).close(), orange);
      p.bodyOval(104, 100, 67, 65, c);
      p.oval(108, 132, 48, 30, '#fff6d0');
      [[62, 76], [78, 56], [56, 98]].forEach(function (d) { p.oval(d[0], d[1], 6, 6, alpha(orange, 0.7)); });
      p.oval(64, 118, 18, 11, orange, 30);
      p.shine(110, 48, 18, 7, 4);
      p.eye(104, 86, 18); p.eye(148, 86, 16); p.cheek(88, 110);
      if (p.face === 'happy') p.smile(130, 110, 22);
      else { p.oval(131, 116, 11, 9, '#f0782a'); p.oval(131, 116, 5.5, 4.5, INK); }
    },
    crab: function (p, c) {
      [-1, 1].forEach(function (side) {
        for (var leg = 0; leg < 3; leg++) {
          var y = 124 + leg * 13, reach = 82 - leg * 10;
          p.stroke(shape().move(100 + side * 44, y).quad(100 + side * reach, y + 26, 100 + side * reach, y - 4), darker(c), 10);
        }
        p.stroke(shape().move(100 + side * 52, 110).quad(100 + side * 74, 72, 100 + side * 84, 100), c, 14);
        p.bodyOval(100 + side * 74, 54, 24, 27, c, side * 12);
        p.g.globalCompositeOperation = 'destination-out';
        p.fill(shape().move(100 + side * 72, 54).line(100 + side * 62, 18).line(100 + side * 84, 18).close(), '#000');
        p.g.globalCompositeOperation = 'source-over';
        p.stroke(shape().move(100 + side * 20, 92).line(100 + side * 22, 66), darker(c), 8);
      });
      p.bodyOval(100, 120, 64, 43, c);
      p.oval(100, 142, 40, 15, alpha('#ffb49a', 0.75));
      [[54, 108], [66, 96], [146, 108]].forEach(function (d) { p.oval(d[0], d[1], 5, 4, lighter(c)); });
      p.oval(80, 62, 20, 20, c); p.oval(124, 62, 20, 20, c);
      p.eye(81, 62, 15); p.eye(125, 62, 15);
      p.cheek(70, 120, alpha('#ffc3b0', 0.7)); p.cheek(134, 120, alpha('#ffc3b0', 0.7)); p.smile(102, 114, 24);
    },
    turtle: function (p, c) {
      p.bodyOval(48, 148, 26, 13, c, -24); p.bodyOval(118, 154, 30, 14, c, 28); p.oval(18, 124, 14, 7, darker(c), -14);
      p.body(shape().move(18, 128).cubic(146, 128, 20, 18, 138, 18).quad(18, 128, 82, 154).close(), '#2f7d55');
      [[82, 78, 21], [46, 102, 14], [118, 102, 14], [82, 120, 13]].forEach(function (t) {
        var tile = shape();
        for (var i = 0; i < 6; i++) {
          var a = i / 6 * 2 * Math.PI, x = t[0] + Math.cos(a) * t[2], y = t[1] + Math.sin(a) * t[2] * 0.88;
          if (i) tile.line(x, y); else tile.move(x, y);
        }
        p.fill(tile.close(), '#f2c14e');
      });
      p.stroke(shape().move(20, 130).quad(144, 130, 82, 154), '#1f5c3e', 9);
      p.bodyOval(158, 96, 36, 33, c);
      p.shine(150, 72, 12, 5, -8);
      p.eye(152, 92, 14); p.eye(180, 92, 11); p.cheek(144, 112); p.smile(168, 110, 18);
    },
    whale: function (p, c) {
      p.fill(shape().move(36, 108).quad(4, 48, 8, 88).quad(30, 62, 18, 46).quad(58, 44, 40, 44).quad(58, 100, 42, 74).close(), darker(c));
      var hull = shape().move(26, 104).cubic(192, 106, 62, 40, 186, 32).cubic(26, 104, 192, 184, 64, 182).close();
      p.body(hull, c);
      p.g.save(); hull.trace(p.g); p.g.clip();
      p.oval(134, 160, 80, 34, '#ddf1ff');
      for (var i = 0; i < 4; i++) p.stroke(shape().move(92 + i * 22, 138).quad(84 + i * 22, 166, 94 + i * 22, 154), '#9cc9f0', 3.5);
      p.g.restore();
      p.oval(88, 142, 24, 11, darker(c), 34);
      [[128, 34, 8], [112, 22, 6], [144, 20, 7], [128, 10, 5]].forEach(function (d) { p.oval(d[0], d[1], d[2], d[2] * 1.2, '#9fe4ff'); });
      p.shine(108, 68, 24, 8, -10);
      p.eye(142, 100, 15); p.eye(178, 100, 10); p.cheek(128, 120); p.smile(164, 118, 20);
    },
    axolotl: function (p, c) {
      var gill = '#d93a78';
      p.fill(shape().move(34, 146).quad(4, 96, 4, 136).quad(52, 118, 30, 98).close(), gill);
      p.bodyOval(56, 138, 48, 26, c, -14);
      p.oval(58, 166, 9, 14, darker(c), 12); p.oval(96, 168, 9, 14, darker(c), -8);
      [-1, 1].forEach(function (side) {
        for (var i = 0; i < 3; i++) {
          var bx = 112 + side * 44, by = 74 + i * 14.4, tx = 112 + side * (70 + i * 2.88), ty = 34 + i * 30;
          p.stroke(shape().move(bx, by).quad(tx, ty, bx + side * 10, by - 18), gill, 12);
          p.oval(tx, ty, 9, 9, '#f0629a');
        }
      });
      p.bodyOval(112, 98, 60, 46, c);
      p.shine(94, 66, 18, 7, -12);
      p.eye(84, 94, 13); p.eye(144, 94, 13);
      p.cheek(76, 114, alpha('#f0447e', 0.45)); p.cheek(150, 114, alpha('#f0447e', 0.45)); p.smile(114, 106, 34);
    },
    seahorse: function (p, c) {
      var fin = '#ffd166';
      p.fill(shape().move(62, 92).quad(28, 78, 40, 70).quad(26, 128, 14, 104).quad(68, 128, 46, 136).close(), fin);
      p.stroke(shape().move(92, 142).cubic(130, 178, 86, 178, 112, 194).cubic(122, 156, 144, 164, 132, 150), darker(c), 17);
      p.bodyOval(84, 114, 33, 43, c, 8);
      for (var i = 0; i < 4; i++) p.stroke(shape().move(92, 90 + i * 16).quad(114, 89 + i * 16, 104, 96 + i * 16), '#ffe3b0', 6);
      [[74, 22], [94, 12], [114, 20]].forEach(function (d) {
        p.fill(shape().move(d[0], d[1]).line(86, 46).line(108, 46).close(), fin);
        p.oval(d[0], d[1] + 2, 6, 6, fin);
      });
      p.body(shape().move(129, 64).line(173, 64).cubic(173, 87, 188, 64, 188, 87).line(129, 87).cubic(129, 64, 114, 87, 114, 64).close(), c);
      p.oval(180, 75.5, 6.5, 10, darker(c));
      p.bodyOval(100, 66, 39, 35, c);
      p.shine(92, 42, 14, 5, -10);
      p.eye(112, 62, 17); p.cheek(98, 84);
      if (p.face === 'happy') p.smile(134, 80, 14);
    },
    jelly: function (p, c) {
      var glow = '#8e7bff', i;
      for (i = 0; i < 5; i++) {
        var x = 48 + i * 26, sway = i % 2 ? -14 : 14;
        p.stroke(shape().move(x, 106).cubic(x + sway * 0.4, 182, x + sway, 132, x - sway, 156), i % 2 ? glow : '#ff9ad5', 9);
      }
      var dome = shape().move(26, 112).cubic(174, 112, 22, -6, 178, -6);
      for (i = 0; i < 5; i++) dome.quad(144.4 - i * 29.6, 112, 159.2 - i * 29.6, 136);
      p.body(dome.close(), c);
      [[62, 52, 9], [92, 38, 6], [130, 46, 8]].forEach(function (d) { p.oval(d[0], d[1], d[2], d[2] * 0.85, alpha(glow, 0.45)); });
      p.eye(92, 84, 15); p.eye(136, 84, 15); p.cheek(74, 102); p.cheek(152, 102); p.smile(114, 100, 18);
    },
    manta: function (p, c) {
      p.stroke(shape().move(96, 136).cubic(54, 190, 96, 168, 58, 160), darker(c), 8);
      p.body(shape().move(100, 42).cubic(196, 92, 134, 38, 164, 92).cubic(100, 154, 164, 106, 142, 152).cubic(4, 92, 58, 152, 36, 106).cubic(100, 42, 36, 92, 66, 38).close(), c);
      p.body(shape().move(70, 56).quad(62, 20, 52, 36).quad(90, 48, 84, 22).close(), c);
      p.body(shape().move(130, 56).quad(138, 20, 148, 36).quad(110, 48, 116, 22).close(), c);
      p.oval(102, 118, 38, 27, '#e4fff7');
      [[34, 94], [50, 104], [166, 94], [150, 104]].forEach(function (d) { p.oval(d[0], d[1], 5.5, 4.5, lighter(c)); });
      p.eye(80, 80, 15); p.eye(126, 80, 15); p.cheek(72, 102); p.cheek(134, 102); p.smile(104, 104, 26);
    },
    penguin: function (p, c) {
      var orange = '#ff9a2e', frame = '#ff5a4e';
      p.oval(78, 180, 20, 9, orange); p.oval(122, 180, 20, 9, orange);
      p.bodyOval(38, 118, 13, 36, c, 24); p.bodyOval(162, 118, 13, 36, c, -24);
      p.bodyOval(100, 106, 60, 74, c);
      p.oval(104, 128, 43, 48, '#fff'); p.oval(84, 76, 25, 25, '#fff'); p.oval(124, 76, 25, 25, '#fff');
      // Die Taucherbrille macht den Frackträger zum Bandenmitglied.
      p.stroke(shape().move(44, 68).line(62, 72).move(148, 72).line(157, 68), frame, 9);
      [84, 126].forEach(function (x) { p.oval(x, 74, 25, 24, frame); p.oval(x, 74, 18.5, 17.5, '#cdf3ff'); });
      p.eye(85, 75, 12.5); p.eye(127, 75, 12.5);
      p.fill(shape().move(92, 100).quad(128, 100, 110, 90).quad(92, 100, 112, p.face === 'happy' ? 134 : 122).close(), orange);
      p.cheek(76, 112); p.cheek(142, 112);
    },
    hermit: function (p, c) {
      var skin = '#ff9e7a';
      for (var i = 0; i < 3; i++) p.stroke(shape().move(100 + i * 22, 144).quad(116 + i * 22, 182, 120 + i * 22, 156), darker(skin), 10);
      p.bodyOval(130, 126, 46, 34, skin);
      p.body(shape().move(118, 158).cubic(10, 118, 64, 184, 8, 166).cubic(62, 34, 10, 72, 30, 38).cubic(128, 106, 112, 28, 136, 66).close(), c);
      p.stroke(shape().move(112, 146).cubic(28, 106, 66, 166, 26, 146).cubic(72, 60, 30, 74, 48, 56).cubic(98, 104, 98, 64, 108, 88)
        .cubic(62, 112, 90, 122, 66, 126).cubic(78, 92, 58, 98, 66, 88), '#fbe3bc', 10);
      p.stroke(shape().move(138, 102).line(138, 74).move(164, 106).line(170, 80), skin, 8);
      p.oval(138, 68, 19, 19, skin); p.oval(172, 74, 16, 16, skin);
      p.eye(139, 68, 14.5); p.eye(173, 74, 11.5);
      p.bodyOval(172, 154, 20, 17, skin, -20);
      p.stroke(shape().move(176, 152).line(191, 146), INK, 4);
      p.cheek(136, 128); p.smile(156, 120, 18);
    },
    angler: function (p, c) {
      var fin = '#e0457b';
      p.oval(168, 40, 30, 30, alpha('#ffe66d', 0.28));
      p.stroke(shape().move(98, 46).cubic(166, 34, 102, 4, 152, 4), lighter(c), 8);
      p.oval(168, 40, 17, 17, '#ffe66d'); p.oval(163, 35, 6, 5, '#fff');
      p.fill(shape().move(42, 112).quad(4, 72, 18, 100).quad(4, 152, 22, 112).close(), fin);
      p.fill(shape().move(64, 64).quad(84, 30, 60, 40).line(112, 54).close(), fin);
      p.bodyOval(104, 112, 70, 62, c);
      p.oval(62, 122, 20, 12, fin, 24);
      p.fill(shape().move(96, 122).quad(172, 116, 136, 138).quad(96, 122, 144, p.face === 'happy' ? 184 : 170).close(), '#2a0f28');
      [[108, 126], [126, 130], [144, 129], [160, 123]].forEach(function (d) {
        p.fill(shape().move(d[0] - 6, d[1] - 1).line(d[0] + 6, d[1] - 2).line(d[0], d[1] + 13).close(), '#fff');
      });
      p.shine(90, 64, 18, 6, -14);
      p.eye(112, 92, 19, SAND); p.eye(154, 92, 14, SAND); p.cheek(84, 114, alpha('#ff7fae', 0.55));
    },
    shell: function (p) {
      var tone = '#c9b8d8', i;
      p.bodyOval(100, 132, 74, 40, darker(tone));
      var lid = shape().move(22, 126).cubic(178, 126, 26, 12, 174, 12);
      for (i = 0; i < 6; i++) lid.quad(152 - i * 26, 126, 165 - i * 26, 144);
      p.body(lid.close(), tone);
      for (i = -2; i <= 2; i++) p.stroke(shape().move(100 + i * 8, 48).quad(100 + i * 30, 116, 100 + i * 24, 74), alpha(darker(tone), 0.45), 5);
      p.eye(76, 94, 13); p.eye(124, 94, 13); p.oval(100, 108, 5, 4, INK);
    },
    bud: function (p) {
      var tone = '#59d6b4';
      p.stroke(shape().move(10, 130).quad(80, 108, 44, 136), darker(tone), 18);
      p.bodyOval(124, 66, 52, 25, darker(tone), -38); p.bodyOval(124, 136, 52, 25, darker(tone), 38);
      p.bodyOval(126, 101, 62, 33, tone);
      p.oval(176, 101, 13, 13, CORAL);
      p.eye(118, 92, 12); p.eye(150, 92, 12); p.smile(136, 108, 16);
    }
  };

  // ---------------------------------------------------------------- Vorrat fertiger Bilder
  var cache = {};

  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }

  /** Aufkleber-Look: Eine helle Kontur hebt die Figur vom dunklen Meer ab. */
  function sticker(key, face) {
    var id = key + '-' + face;
    if (cache[id]) return cache[id];
    var side = 320, scale = side / 224, figure = canvas(side, side), g = figure.getContext('2d');
    g.scale(scale, scale); g.translate(12, 12);
    var species = SPECIES.filter(function (s) { return s.key === key; })[0];
    draw[key](new Pen(g, face), species && species.color);
    var outline = canvas(side, side), o = outline.getContext('2d');
    for (var i = 0; i < 40; i++) {
      var a = i / 40 * 2 * Math.PI;
      o.drawImage(figure, Math.cos(a) * 6.5 * scale, Math.sin(a) * 6.5 * scale);
    }
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = SAND; o.fillRect(0, 0, side, side);
    o.globalCompositeOperation = 'source-over';
    o.drawImage(figure, 0, 0);
    return (cache[id] = outline);
  }

  function creature(species, face) { return sticker(SPECIES[species].key, face || 'open'); }

  function bubble() {
    if (cache.bubble) return cache.bubble;
    var c = canvas(64, 64), g = c.getContext('2d');
    g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fillStyle = 'rgba(255,255,255,0.16)'; g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.75)'; g.stroke();
    g.beginPath(); g.ellipse(23, 20, 7, 4.5, 0, 0, 7); g.fillStyle = 'rgba(255,255,255,0.9)'; g.fill();
    return (cache.bubble = c);
  }

  function tintedBubble(color) {
    var id = 'bubble' + color;
    if (cache[id]) return cache[id];
    var c = canvas(64, 64), g = c.getContext('2d');
    g.drawImage(bubble(), 0, 0);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = alpha(color, 0.7); g.fillRect(0, 0, 64, 64);
    return (cache[id] = c);
  }

  function glow() {
    if (cache.glow) return cache.glow;
    var c = canvas(128, 128), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, alpha(SUN, 1)); r.addColorStop(1, alpha(SUN, 0));
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return (cache.glow = c);
  }

  /** Korallenbank, links an der Wand verankert. Rechte Bänke werden gespiegelt. */
  function shelf(w, h, tone, scale) {
    var c = canvas(w * scale, h * scale), g = c.getContext('2d'), p = new Pen(g, 'open'), i;
    g.scale(scale, scale);
    var slab = shape().move(0, 2).line(w - h * 0.5, 4).quad(w - h * 0.42, h * 0.56, w + h * 0.1, h * 0.16);
    for (i = 1; i <= 6; i++) {
      var x = (w - h * 0.42) * (1 - i / 6), depth = h * (0.56 + 0.4 * i / 6);
      slab.quad(x, depth - h * 0.08, x + (w - h) / 12, Math.min(h - 1, depth + h * 0.12));
    }
    slab.close();
    p.body(slab, tone);
    g.save(); slab.trace(g); g.clip();
    for (i = 0; i < w / 14; i++) p.oval(Math.random() * w, h * (0.25 + Math.random() * 0.75), 3.2, 2.4, alpha(darker(tone), 0.35));
    g.restore();
    p.stroke(shape().move(2, 4).line(w - h * 0.5, 6), 'rgba(255,255,255,0.5)', Math.min(4, h * 0.12));
    return c;
  }

  /** Fangarme hinter den Gästen einer Anemonenbank. */
  function anemone(w, h, tone, scale) {
    var c = canvas(w * scale, h * scale), g = c.getContext('2d'), p = new Pen(g, 'open'), thick = Math.min(10, h * 0.17);
    g.scale(scale, scale);
    var count = Math.max(4, Math.floor(w / (thick * 1.7)));
    for (var i = 0; i < count; i++) {
      var x = (i + 0.5) * w / count, lean = (i % 2 ? -0.8 : 0.8) * thick, top = h * (i % 3 ? 0.34 : 0.16);
      p.stroke(shape().move(x, h).quad(x + lean, top, x - lean, h * 0.6), alpha(tone, 0.8), thick);
      p.oval(x + lean, top, thick * 0.7, thick * 0.7, lighter(tone));
    }
    return c;
  }

  Riff.art = {
    SPECIES: SPECIES, INK: INK, SAND: SAND, CORAL: CORAL, SUN: SUN, LAGOON: LAGOON,
    mix: mix, lighter: lighter, darker: darker, alpha: alpha, shape: shape, Pen: Pen, canvas: canvas,
    sticker: sticker, creature: creature, bubble: bubble, tintedBubble: tintedBubble, glow: glow, shelf: shelf, anemone: anemone,
    signal: function (species) { return SPECIES[species].signal || SPECIES[species].color; },
    /** Alle Figuren nach und nach vorzeichnen, damit beim Spielen nichts ruckelt. */
    warmUp: function () {
      var jobs = [['shell', 'blink'], ['bud', 'blink']];
      SPECIES.forEach(function (s) { ['open', 'happy', 'blink'].forEach(function (f) { jobs.push([s.key, f]); }); });
      (function work() {
        var job = jobs.shift();
        if (!job) return;
        sticker(job[0], job[1]);
        setTimeout(work, 8);
      })();
    }
  };
})(self);

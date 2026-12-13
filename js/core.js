/* Riffbande – Spielkern: Regeln, Lösungssuche, Levelgenerator, Spielermodell.
   Übertragung des Swift-Pakets RiffCore. Läuft im Browser, im Worker und in Node.
   Bewusst ohne neuere Sprachmittel, damit auch alte iPads mitspielen können. */
(function (root) {
  'use strict';
  var Riff = root.Riff = root.Riff || {};
  var TWISTS = ['sleepers', 'anemone', 'bud', 'full', 'nook', 'flow', 'together', 'lock'];
  /** Sonderregeln: höchstens eine je Level, später auch zwei. Die übrigen Besonderheiten dürfen immer dabei sein. */
  var SPECIALS = ['full', 'nook', 'flow', 'together', 'lock'];

  // ---------------------------------------------------------------- Zufall

  /** Reproduzierbarer Zufall: Gleicher Startwert ergibt das gleiche Level. */
  function random(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(list, rng) {
    var result = list.slice();
    for (var i = result.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1)), swap = result[i];
      result[i] = result[j];
      result[j] = swap;
    }
    return result;
  }

  function newSeed() { return Math.floor(Math.random() * 4294967296); }

  // ---------------------------------------------------------------- Brett
  // Bank: { id, animals: [{ id, species, asleep }], host, opensAfter, room, outflow, lock }
  // `room`: Plätze einer Felsnische, sonst null. `outflow`: Strömungsbank, hier landet niemand.
  // `lock`: Die Bank öffnet sich, sobald kein Tier dieser Art mehr unsortiert ist. Ältere Spielstände kennen diese Felder nicht.
  // Index 0 sitzt an der Felswand, das letzte Tier am offenen Ende.
  // `stays` (Volles Riff): Fertige Schwärme bleiben liegen und belegen ihre Bank bis zum Schluss.
  // `together` (Unzertrennlich): Eine Gruppe zieht nur um, wenn alle Platz haben.

  function makeBoard(capacity, shelves, finished, stays, together) {
    var board = { capacity: capacity, shelves: shelves, finished: finished || 0, stays: !!stays, together: !!together };
    for (var i = 0; i < shelves.length; i++) wakeTip(board, i);
    return board;
  }

  function cloneBoard(board) {
    return {
      capacity: board.capacity,
      finished: board.finished,
      stays: !!board.stays,
      together: !!board.together,
      shelves: board.shelves.map(function (shelf) {
        return {
          id: shelf.id, host: shelf.host, opensAfter: shelf.opensAfter, room: shelf.room || null, outflow: !!shelf.outflow, lock: hasLock(shelf) ? shelf.lock : null,
          animals: shelf.animals.map(function (a) { return { id: a.id, species: a.species, asleep: a.asleep }; })
        };
      })
    };
  }

  function hasLock(shelf) { return shelf.lock !== null && shelf.lock !== undefined; }
  function roomOf(board, shelf) { return shelf.room || board.capacity; }
  /** Verschlossen, solange noch ein Tier der Schlüsselart unsortiert ist. */
  function isLocked(board, index) {
    var shelf = board.shelves[index];
    return hasLock(shelf) && board.shelves.some(function (other, i) {
      return !isDone(board, i) && other.animals.some(function (a) { return a.species === shelf.lock; });
    });
  }

  function tip(shelf) { return shelf.animals.length ? shelf.animals[shelf.animals.length - 1] : null; }

  function tipCount(shelf) {
    var last = tip(shelf), count = 0;
    while (last && count < shelf.animals.length && shelf.animals[shelf.animals.length - 1 - count].species === last.species) count++;
    return count;
  }

  function animalCount(board) { return board.shelves.reduce(function (sum, s) { return sum + s.animals.length; }, 0); }
  function isComplete(board, shelf) { return shelf.animals.length === board.capacity && tipCount(shelf) === board.capacity; }
  /** Im vollen Riff: Auf dieser Bank ruht ein fertiger Schwarm, sie ist für den Rest des Levels belegt. */
  function isDone(board, index) { return !!board.stays && isComplete(board, board.shelves[index]); }
  function isSolved(board) { return board.shelves.every(function (shelf, i) { return !shelf.animals.length || isDone(board, i); }); }
  function totalSchools(board) { return (board.stays ? 0 : board.finished) + Math.floor(animalCount(board) / board.capacity); }
  function isOpen(board, index) { return board.shelves[index].opensAfter <= board.finished && !isLocked(board, index); }

  /** Wie viele Tiere der Zug bewegt. 0 bedeutet: nicht erlaubt. */
  function countFor(board, from, to) {
    if (from === to || !isOpen(board, from) || !isOpen(board, to) || isDone(board, from)) return 0;
    var last = tip(board.shelves[from]), target = board.shelves[to], other = tip(target);
    if (!last || target.outflow) return 0;
    if (target.host !== null && target.host !== last.species) return 0;
    if (other && other.species !== last.species) return 0;
    var group = tipCount(board.shelves[from]), space = roomOf(board, target) - target.animals.length;
    return board.together && space < group ? 0 : Math.min(group, space);
  }

  /** Züge, die wirklich etwas verändern: Eine sortenreine Bank auf eine gleichartige leere umzuziehen zählt nicht. */
  function usefulMoves(board) {
    var moves = [];
    for (var from = 0; from < board.shelves.length; from++) {
      var source = board.shelves[from], whole = tipCount(source) === source.animals.length;
      for (var to = 0; to < board.shelves.length; to++) {
        var target = board.shelves[to];
        if (whole && !target.animals.length && target.host === null && !source.outflow && roomOf(board, source) === roomOf(board, target)) continue;
        if (countFor(board, from, to) > 0) moves.push({ from: from, to: to });
      }
    }
    return moves;
  }

  /** Führt den Zug aus und meldet, was dabei passiert ist. */
  function applyMove(board, from, to) {
    var count = countFor(board, from, to);
    if (!count) return null;
    var source = board.shelves[from], target = board.shelves[to];
    var locked = board.shelves.map(function (shelf, index) { return isLocked(board, index); });
    var result = { moved: source.animals.splice(source.animals.length - count, count).reverse(), awakened: [], school: [], opened: [], unlocked: [] };
    target.animals = target.animals.concat(result.moved);
    if (isComplete(board, target)) {
      result.school = target.animals.slice();
      if (!board.stays) target.animals = [];
      board.finished++;
      board.shelves.forEach(function (shelf, index) {
        if (shelf.opensAfter > 0 && shelf.opensAfter === board.finished) result.opened.push(index);
        if (locked[index] && !isLocked(board, index)) result.unlocked.push(index);
      });
    }
    result.awakened = wakeTip(board, from);
    return result;
  }

  /** Schläfer wachen auf, wenn sie vorn sitzen oder direkt vor ihnen wache Artgenossen sitzen. */
  function wakeTip(board, index) {
    var animals = board.shelves[index].animals, group = tipCount(board.shelves[index]), awakened = [];
    for (var i = animals.length - 1; i >= animals.length - group; i--) {
      if (animals[i].asleep) { animals[i].asleep = false; awakened.push(animals[i].id); }
    }
    return awakened;
  }

  function emptyShelf(id) { return { id: id, animals: [], host: null, opensAfter: 0, room: null, outflow: false, lock: null }; }
  function addShelfTo(board) {
    var highest = board.shelves.reduce(function (max, s) { return Math.max(max, s.id); }, -1);
    board.shelves.push(emptyShelf(highest + 1));
  }

  // ---------------------------------------------------------------- Lösungssuche

  /** Packt jede Bank in eine Zahl, 4 Bit je Tier. */
  function encode(board) {
    var packed = new Int32Array(board.shelves.length);
    board.shelves.forEach(function (shelf, index) {
      shelf.animals.forEach(function (animal, position) { packed[index] |= (animal.species + 1) << (position * 4); });
    });
    return packed;
  }

  function sizeOf(packed) { return (35 - Math.clz32(packed)) >> 2; }
  function groupOf(packed, size, species) {
    var count = 0;
    while (count < size && ((packed >> ((size - 1 - count) * 4)) & 15) === species) count++;
    return count;
  }

  function grow(array, length) {
    var bigger = new array.constructor(length);
    bigger.set(array);
    return bigger;
  }

  /**
   * A*-Suche. `greed` 1 liefert kürzeste Lösungen, höhere Werte finden schneller irgendeine.
   * Ergebnis: { status: 'solved' | 'impossible' | 'unknown', moves }
   */
  function solve(board, budget, greed) {
    var n = board.shelves.length, capacity = board.capacity, full = (1 << (capacity * 4)) - 1;
    var hosts = board.shelves.map(function (s) { return s.host === null ? 0 : s.host + 1; });
    var opensAfter = board.shelves.map(function (s) { return s.opensAfter; });
    var plain = [];
    var rooms = board.shelves.map(function (s) { return roomOf(board, s); });
    var outflow = board.shelves.map(function (s) { return !!s.outflow; }), together = !!board.together;
    var locks = board.shelves.map(function (s) { return hasLock(s) ? s.lock + 1 : 0; }), anyLock = locks.some(Boolean);
    board.shelves.forEach(function (s, i) { if (s.host === null && s.opensAfter <= board.finished && !s.room && !s.outflow && !locks[i]) plain.push(i); });
    var startAnimals = animalCount(board), stays = !!board.stays, uniform = 0x11111 & full;
    /** Volle, sortenreine Bank: Jede 4-Bit-Stelle trägt dieselbe Art. */
    function complete(packed) { return packed !== 0 && packed === (packed & 15) * uniform; }

    var room = 4096, nodeCount = 0;
    var states = new Int32Array(room * n), parents = new Int32Array(room), depths = new Int16Array(room);
    var froms = new Uint8Array(room), tos = new Uint8Array(room), keysOf = new Int32Array(room);
    // Eigene Streutabelle: Schlüssel sind Bretter mit sortierten, austauschbaren Bänken.
    var keyRoom = 4096, keyCount = 0, keys = new Int32Array(keyRoom * n), best = new Int16Array(keyRoom);
    var table = new Int32Array(16384).fill(-1), current = new Int32Array(n), next = new Int32Array(n), key = new Int32Array(n);
    var buckets = [];

    function makeKey(state) {
      var i, j, value;
      for (i = 0; i < n; i++) key[i] = state[i];
      for (i = 1; i < plain.length; i++) {
        value = key[plain[i]];
        j = i;
        while (j > 0 && key[plain[j - 1]] < value) { key[plain[j]] = key[plain[j - 1]]; j--; }
        key[plain[j]] = value;
      }
    }
    function hashAt(array, offset) {
      var hash = 17;
      for (var i = 0; i < n; i++) { hash = Math.imul(hash ^ array[offset + i], 0x9E3779B1); hash ^= hash >>> 15; }
      return hash >>> 0;
    }
    /** Liefert den Platz des Schlüssels und merkt sich den kürzesten Weg; −1, wenn es nicht besser ist. */
    function visit(depth) {
      var mask = table.length - 1, slot = hashAt(key, 0) & mask, found, i;
      while ((found = table[slot]) >= 0) {
        for (i = 0; i < n && keys[found * n + i] === key[i]; i++);
        if (i === n) {
          if (best[found] <= depth) return -1;
          best[found] = depth;
          return found;
        }
        slot = (slot + 1) & mask;
      }
      if (keyCount === keyRoom) { keyRoom *= 2; keys = grow(keys, keyRoom * n); best = grow(best, keyRoom); }
      for (i = 0; i < n; i++) keys[keyCount * n + i] = key[i];
      best[keyCount] = depth;
      table[slot] = keyCount++;
      if (keyCount * 2 > table.length) {
        table = new Int32Array(table.length * 2).fill(-1);
        mask = table.length - 1;
        for (i = 0; i < keyCount; i++) {
          slot = hashAt(keys, i * n) & mask;
          while (table[slot] >= 0) slot = (slot + 1) & mask;
          table[slot] = i;
        }
      }
      return keyCount - 1;
    }
    /** Bitmaske aller Arten, von denen noch Tiere unsortiert sind. */
    function looseSpecies() {
      var mask = 0;
      for (var i = 0; i < n; i++) {
        if (stays && complete(current[i])) continue;
        for (var rest = current[i]; rest; rest >>= 4) mask |= 1 << (rest & 15);
      }
      return mask;
    }
    /** Mindestzahl noch nötiger Züge: Jeder Zug verbindet höchstens zwei Gruppen. */
    function estimate(state) {
      var groups = 0, animals = 0;
      for (var i = 0; i < n; i++) {
        var shelf = state[i], last = 0;
        if (stays && complete(shelf)) continue;
        while (shelf) {
          if ((shelf & 15) !== last) { groups++; last = shelf & 15; }
          animals++;
          shelf >>= 4;
        }
      }
      return groups - Math.floor(animals / capacity);
    }
    function push(state, parent, from, to, depth, keyIndex) {
      if (nodeCount === room) {
        room *= 2;
        states = grow(states, room * n); parents = grow(parents, room); depths = grow(depths, room);
        froms = grow(froms, room); tos = grow(tos, room); keysOf = grow(keysOf, room);
      }
      for (var i = 0; i < n; i++) states[nodeCount * n + i] = state[i];
      parents[nodeCount] = parent; froms[nodeCount] = from; tos[nodeCount] = to;
      depths[nodeCount] = depth; keysOf[nodeCount] = keyIndex;
      var cost = depth + greed * estimate(state);
      while (buckets.length <= cost) buckets.push([]);
      buckets[cost].push(nodeCount++);
      return cost;
    }

    var start = encode(board), lowest = 0, expanded = 0;
    makeKey(start);
    push(start, -1, 0, 0, 0, visit(0));

    while (lowest < buckets.length) {
      if (!buckets[lowest].length) { lowest++; continue; }
      var index = buckets[lowest].pop(), depth = depths[index], animals = 0, resting = 0, i;
      if (best[keysOf[index]] < depth) continue;
      for (i = 0; i < n; i++) {
        current[i] = states[index * n + i];
        if (stays && complete(current[i])) resting++; else animals += sizeOf(current[i]);
      }
      if (!animals) {
        var moves = [];
        while (parents[index] >= 0) { moves.push({ from: froms[index], to: tos[index] }); index = parents[index]; }
        return { status: 'solved', moves: moves.reverse() };
      }
      if (++expanded > budget) return { status: 'unknown', moves: [] };
      var loose = anyLock ? looseSpecies() : 0;
      var finished = stays ? resting : board.finished + Math.floor((startAnimals - animals) / capacity);

      for (var from = 0; from < n; from++) {
        var source = current[from];
        if (!source || (stays && complete(source)) || (locks[from] && loose >> locks[from] & 1)) continue;
        var size = sizeOf(source), species = (source >> ((size - 1) * 4)) & 15, group = groupOf(source, size, species);
        var triedEmpty = 0;
        for (var to = 0; to < n; to++) {
          if (to === from || opensAfter[to] > finished || outflow[to] || (locks[to] && loose >> locks[to] & 1)) continue;
          if (hosts[to] && hosts[to] !== species) continue;
          var target = current[to], targetSize = sizeOf(target);
          if (!targetSize) {
            // Gleich große leere Bänke sind austauschbar, eine genügt.
            if (!hosts[to]) {
              if (triedEmpty >> rooms[to] & 1 || (group === size && !outflow[from] && rooms[from] === rooms[to])) continue;
              triedEmpty |= 1 << rooms[to];
            }
          } else if (targetSize >= rooms[to] || ((target >> ((targetSize - 1) * 4)) & 15) !== species) continue;
          var count = Math.min(group, rooms[to] - targetSize), filled = target;
          if (together && count < group) continue;
          for (i = 0; i < count; i++) filled |= species << ((targetSize + i) * 4);
          if (!stays && complete(filled)) filled = 0;
          next.set(current);
          next[from] = source & ((1 << ((size - count) * 4)) - 1) & full;
          next[to] = filled;
          makeKey(next);
          var keyIndex = visit(depth + 1);
          if (keyIndex < 0) continue;
          var cost = push(next, index, from, to, depth + 1, keyIndex);
          if (cost < lowest) lowest = cost;
        }
      }
    }
    return { status: 'impossible', moves: [] };
  }

  /** Erst sorgfältig, dann großzügig suchen. */
  function solveBest(board, budget) {
    var outcome;
    for (var greed = 1; greed <= 4; greed *= 2) {
      outcome = solve(board, budget || 12000, greed);
      if (outcome.status !== 'unknown') return outcome;
    }
    return outcome;
  }

  /** Sucht eine Lösung und spielt sie mit den echten Regeln nach. Nur ein bewiesener Weg zählt, sonst `null`. */
  function provenPath(board) {
    var outcome = solveBest(board), game = cloneBoard(board);
    if (outcome.status !== 'solved') return null;
    var works = outcome.moves.every(function (move) { return applyMove(game, move.from, move.to) !== null; });
    return works && isSolved(game) ? outcome.moves : null;
  }

  // ---------------------------------------------------------------- Schwierigkeit

  /** Wählt einen Zug nach Augenmaß: Naheliegendes bevorzugt, ohne vorauszudenken. */
  function naiveMove(board, visited, rng) {
    var options = [], total = 0;
    usefulMoves(board).forEach(function (move) {
      var source = board.shelves[move.from], target = board.shelves[move.to];
      var count = countFor(board, move.from, move.to), group = tipCount(source), weight;
      var merges = count === group && target.animals.length > 0;
      // Nur Züge, die keine Gruppen verbinden, können im Kreis führen.
      if (!merges && visited) {
        var next = cloneBoard(board);
        applyMove(next, move.from, move.to);
        if (visited[boardKey(next)]) return;
      }
      if (target.animals.length && target.animals.length + count === board.capacity && tipCount(target) === target.animals.length) weight = 50;
      else if (!target.animals.length && target.host === null) {
        var below = source.animals[source.animals.length - count - 1];
        weight = below && board.shelves.some(function (s) { return s !== source && tip(s) && tip(s).species === below.species; }) ? 3 : 1;
      } else weight = count === group ? 8 : 0.5;
      total += weight;
      options.push({ move: move, weight: weight });
    });
    var pick = rng() * total;
    for (var i = 0; i < options.length; i++) {
      pick -= options[i].weight;
      if (pick < 0) return options[i].move;
    }
    return options.length ? options[options.length - 1].move : null;
  }

  function boardKey(board) { return encode(board).join(); }

  /** Ein gedachter Anfänger spielt das Level oft nach Augenmaß: Je öfter er sich festfährt, desto schwerer ist es. */
  function measure(board, par, rng, playouts) {
    var rounds = playouts || 60, solved = 0, progress = 0, total = totalSchools(board);
    for (var round = 0; round < rounds; round++) {
      var game = cloneBoard(board), visited = {};
      visited[boardKey(game)] = true;
      for (var step = 0; step < 200 && !isSolved(game); step++) {
        var move = naiveMove(game, visited, rng);
        if (!move) break;
        applyMove(game, move.from, move.to);
        visited[boardKey(game)] = true;
      }
      if (isSolved(game)) solved++;
      progress += game.finished / Math.max(1, total);
    }
    var success = (solved + 0.5) / (rounds + 1), animals = animalCount(board);
    var asleep = board.shelves.reduce(function (sum, s) { return sum + s.animals.filter(function (a) { return a.asleep; }).length; }, 0);
    return Math.max(0, 1.6 - 0.42 * Math.log(success / (1 - success)) + 2.2 * (1 - progress / rounds) + 0.062 * par + (animals ? 2.4 * asleep / animals : 0));
  }

  // ---------------------------------------------------------------- Levelgenerator
  // Bauplan: [Schwärme, Arten, Plätze, freie Bänke, Schläferanteil, Anemonen, Knospen, typische Schwierigkeit, Sonderregeln]
  // Sonderregeln: { full, together: 1 }, { nook, flow, lock: Anzahl der Bänke }

  var RECIPES = [
    [2, 2, 4, 2, 0, 0, 0, 0.00], [3, 3, 4, 2, 0, 0, 0, 0.10], [4, 4, 4, 2, 0, 0, 0, 0.43], [6, 4, 4, 2, 0, 0, 0, 0.52],
    [4, 4, 4, 1, 0, 1, 0, 0.63], [6, 6, 4, 1, 0, 2, 0, 0.72], [6, 4, 5, 2, 0, 0, 0, 0.90], [4, 4, 4, 2, 0.3, 0, 0, 0.91],
    [7, 7, 4, 1, 0, 2, 0, 1.12], [6, 6, 5, 2, 0, 1, 0, 1.17], [5, 5, 4, 2, 0, 0, 0, 1.20], [8, 6, 4, 2, 0, 0, 0, 1.43],
    [5, 5, 4, 1, 0, 1, 0, 1.49], [5, 5, 4, 2, 0.3, 0, 0, 1.73], [7, 7, 5, 2, 0, 1, 0, 1.81], [8, 8, 4, 1, 0, 2, 0, 1.97],
    [6, 6, 4, 1, 0, 1, 1, 2.03], [8, 6, 5, 2, 0, 0, 0, 2.17], [5, 5, 5, 2, 0, 0, 0, 2.22], [8, 8, 5, 2, 0, 1, 0, 2.47],
    [9, 9, 4, 1, 0, 2, 0, 2.51], [6, 6, 4, 2, 0, 0, 0, 2.69], [6, 6, 4, 2, 0.3, 0, 0, 2.79], [6, 6, 4, 1, 0, 1, 0, 2.88],
    [10, 8, 4, 2, 0, 0, 0, 2.93], [7, 7, 4, 2, 0, 0, 0, 3.05], [6, 6, 5, 2, 0, 0, 0, 3.19], [6, 6, 4, 2, 0.6, 0, 0, 3.30],
    [7, 7, 4, 1, 0, 1, 1, 3.60], [7, 7, 4, 2, 0.3, 0, 0, 3.74], [9, 9, 5, 2, 0, 1, 0, 3.82], [6, 6, 5, 1, 0, 1, 1, 3.82],
    [4, 4, 4, 1, 0, 0, 1, 3.90], [6, 6, 4, 1, 0.4, 1, 1, 3.97], [6, 6, 5, 2, 0.4, 0, 1, 4.01], [8, 8, 4, 2, 0, 0, 0, 4.04],
    [6, 6, 5, 2, 0.4, 0, 0, 4.10], [10, 8, 5, 2, 0, 0, 0, 4.14], [7, 7, 4, 1, 0, 1, 0, 4.14], [8, 8, 4, 1, 0, 1, 1, 4.27],
    [5, 5, 4, 1, 0, 0, 1, 4.31], [7, 7, 4, 1, 0.4, 1, 1, 4.49], [8, 8, 4, 1, 0.4, 1, 1, 4.50], [9, 9, 4, 2, 0, 0, 0, 4.51],
    [7, 7, 5, 2, 0, 0, 0, 4.60], [8, 8, 4, 2, 0.3, 0, 0, 4.62], [8, 8, 4, 1, 0, 1, 0, 4.62], [6, 6, 4, 1, 0, 0, 1, 4.68],
    [9, 9, 4, 1, 0, 1, 1, 4.75], [7, 7, 5, 1, 0, 1, 1, 4.97], [9, 9, 4, 2, 0.3, 0, 0, 5.09], [8, 8, 5, 2, 0, 0, 0, 5.12],
    [9, 9, 4, 1, 0, 1, 0, 5.15], [8, 8, 4, 2, 0.6, 0, 0, 5.15], [7, 7, 5, 2, 0.4, 0, 1, 5.23], [7, 7, 4, 1, 0, 0, 1, 5.23],
    [10, 10, 4, 2, 0, 0, 0, 5.37], [8, 8, 4, 1, 0, 0, 1, 5.58], [8, 8, 5, 1, 0, 1, 1, 5.67], [9, 9, 4, 1, 0, 0, 1, 5.69],
    [9, 9, 4, 1, 0.4, 1, 1, 5.82], [10, 10, 4, 2, 0.3, 0, 0, 5.95], [8, 8, 5, 2, 0.4, 0, 1, 6.11], [8, 8, 5, 2, 0.4, 0, 0, 6.16],
    [9, 9, 5, 2, 0, 0, 0, 6.41], [10, 10, 4, 2, 0.6, 0, 0, 6.45], [9, 9, 5, 1, 0, 1, 1, 6.74], [9, 9, 5, 2, 0.4, 0, 1, 6.91],
    [10, 10, 5, 2, 0, 0, 0, 7.27], [10, 10, 5, 2, 0.4, 0, 0, 7.91],
    // Volles Riff: Fertige Schwärme bleiben liegen.
    [5, 5, 4, 2, 0, 0, 0, 1.27, { full: 1 }], [5, 5, 5, 2, 0, 0, 0, 2.21, { full: 1 }], [6, 6, 4, 2, 0, 0, 0, 2.38, { full: 1 }], [6, 6, 4, 2, 0, 0, 1, 2.52, { full: 1 }],
    [6, 6, 4, 2, 0.3, 0, 0, 2.94, { full: 1 }], [7, 7, 4, 2, 0, 0, 0, 3.66, { full: 1 }], [6, 6, 5, 2, 0, 0, 0, 3.79, { full: 1 }], [8, 8, 4, 2, 0, 0, 1, 3.82, { full: 1 }],
    [7, 7, 4, 2, 0.3, 0, 0, 4.15, { full: 1 }], [7, 7, 4, 1, 0, 1, 0, 4.38, { full: 1 }], [8, 8, 4, 2, 0, 0, 0, 4.68, { full: 1 }], [7, 7, 5, 2, 0, 0, 0, 4.96, { full: 1 }],
    [9, 9, 4, 1, 0, 1, 1, 5.21, { full: 1 }], [8, 8, 4, 2, 0.3, 0, 0, 5.18, { full: 1 }], [9, 9, 4, 2, 0, 0, 0, 5.59, { full: 1 }], [7, 7, 5, 1, 0, 1, 1, 5.40, { full: 1 }],
    [8, 8, 5, 2, 0, 0, 0, 5.98, { full: 1 }], [10, 10, 4, 2, 0, 0, 0, 6.23, { full: 1 }], [9, 9, 4, 2, 0.3, 0, 0, 6.05, { full: 1 }], [8, 8, 5, 2, 0.3, 0, 0, 6.51, { full: 1 }],
    [9, 9, 5, 2, 0, 0, 0, 7.09, { full: 1 }], [9, 9, 5, 2, 0.3, 0, 0, 7.56, { full: 1 }], [10, 10, 5, 2, 0, 0, 0, 7.72, { full: 1 }], [10, 10, 5, 2, 0.3, 0, 0, 8.36, { full: 1 }],
    // Felsnische
    [4, 4, 5, 1, 0.3, 0, 0, 1.05, { nook: 2 }], [7, 7, 4, 2, 0, 0, 0, 1.48, { nook: 1 }], [7, 7, 4, 2, 0.3, 0, 0, 1.99, { nook: 1 }],
    [7, 7, 4, 1, 0, 0, 0, 2.47, { nook: 2 }], [5, 5, 5, 1, 0, 0, 0, 3.06, { nook: 1 }], [8, 8, 4, 1, 0, 0, 0, 3.59, { nook: 2 }],
    [8, 8, 5, 1, 0, 0, 0, 4.11, { nook: 2 }], [7, 7, 4, 1, 0, 0, 0, 4.31, { nook: 1 }], [8, 8, 4, 1, 0, 0, 0, 4.90, { nook: 1 }],
    [9, 9, 5, 1, 0.3, 0, 0, 5.66, { nook: 2 }], [10, 10, 4, 1, 0, 0, 0, 6.21, { nook: 1 }], [10, 10, 5, 1, 0.3, 0, 0, 6.66, { nook: 2 }],
    [9, 9, 5, 1, 0, 0, 0, 7.08, { nook: 1 }], [11, 11, 4, 1, 0.3, 0, 0, 7.35, { nook: 1 }], [9, 9, 5, 1, 0.3, 0, 0, 7.75, { nook: 1 }],
    [11, 11, 5, 1, 0, 0, 0, 8.41, { nook: 1 }], [11, 11, 5, 1, 0.3, 0, 0, 8.86, { nook: 1 }],
    // Strömungsbank
    [4, 4, 4, 3, 0, 0, 0, 0.91, { flow: 2 }], [4, 4, 4, 3, 0.3, 0, 0, 1.40, { flow: 2 }], [4, 4, 4, 2, 0, 0, 0, 2.25, { flow: 1 }],
    [5, 5, 5, 3, 0, 0, 0, 2.58, { flow: 2 }], [4, 4, 4, 2, 0.3, 0, 0, 2.82, { flow: 1 }], [6, 6, 4, 2, 0, 0, 0, 3.67, { flow: 1 }],
    [7, 7, 4, 2, 0, 0, 0, 4.23, { flow: 1 }], [5, 5, 4, 2, 0, 0, 0, 4.24, { flow: 2 }], [8, 8, 4, 2, 0, 0, 0, 4.92, { flow: 1 }],
    [10, 10, 4, 3, 0.3, 0, 0, 5.41, { flow: 2 }], [9, 9, 5, 3, 0, 0, 0, 5.98, { flow: 2 }], [7, 7, 5, 2, 0.3, 0, 0, 6.35, { flow: 1 }],
    [10, 10, 4, 2, 0.3, 0, 0, 7.22, { flow: 2 }], [8, 8, 5, 2, 0.3, 0, 0, 7.30, { flow: 1 }], [10, 10, 5, 2, 0, 0, 0, 8.05, { flow: 1 }],
    [11, 11, 5, 2, 0, 0, 0, 8.53, { flow: 2 }], [11, 11, 5, 2, 0.3, 0, 0, 8.89, { flow: 1 }],
    // Unzertrennlich
    [5, 5, 4, 3, 0.3, 0, 0, 0.99, { together: 1 }], [7, 7, 4, 3, 0.3, 0, 0, 1.52, { together: 1 }], [7, 7, 5, 3, 0, 0, 0, 1.71, { together: 1 }],
    [8, 8, 5, 3, 0, 0, 0, 2.64, { together: 1 }], [10, 10, 4, 3, 0, 0, 0, 2.83, { together: 1 }], [9, 9, 5, 3, 0, 0, 0, 3.42, { together: 1 }],
    [6, 6, 5, 2, 0.3, 0, 0, 4.14, { together: 1 }], [9, 9, 5, 3, 0.3, 0, 0, 4.19, { together: 1 }], [7, 7, 5, 2, 0.3, 0, 0, 5.03, { together: 1 }],
    [10, 10, 4, 2, 0.3, 0, 0, 5.82, { together: 1 }], [9, 9, 5, 2, 0.3, 0, 0, 6.72, { together: 1 }], [10, 10, 5, 2, 0, 0, 0, 7.10, { together: 1 }],
    [11, 11, 5, 2, 0, 0, 0, 7.68, { together: 1 }], [10, 10, 5, 2, 0.3, 0, 0, 7.82, { together: 1 }],
    // Schlossbank
    [4, 4, 4, 2, 0, 0, 0, 1.14, { lock: 1 }], [4, 4, 4, 2, 0.3, 0, 0, 1.71, { lock: 1 }], [4, 4, 5, 2, 0, 0, 0, 2.29, { lock: 1 }],
    [8, 8, 4, 3, 0, 0, 0, 3.18, { lock: 2 }], [8, 8, 4, 3, 0.3, 0, 0, 3.53, { lock: 2 }], [9, 9, 4, 3, 0, 0, 0, 4.12, { lock: 2 }],
    [10, 10, 4, 3, 0, 0, 0, 4.54, { lock: 2 }], [6, 6, 5, 2, 0.3, 0, 0, 5.30, { lock: 1 }], [8, 8, 4, 2, 0.3, 0, 0, 5.32, { lock: 1 }],
    [7, 7, 5, 2, 0, 0, 0, 5.60, { lock: 1 }], [10, 10, 4, 2, 0, 0, 0, 6.52, { lock: 2 }], [11, 11, 4, 2, 0.3, 0, 0, 7.01, { lock: 1 }],
    [11, 11, 4, 2, 0.3, 0, 0, 7.32, { lock: 2 }], [9, 9, 5, 2, 0.3, 0, 0, 7.82, { lock: 1 }], [11, 11, 5, 2, 0.3, 0, 0, 8.71, { lock: 1 }],
    // Zwei Sonderregeln auf einmal
    [5, 5, 4, 1, 0, 0, 0, 2.61, { nook: 1, together: 1 }], [6, 6, 4, 1, 0, 0, 0, 3.42, { nook: 1, together: 1 }], [7, 7, 4, 1, 0, 0, 0, 4.27, { nook: 1, together: 1 }],
    [8, 8, 4, 1, 0, 0, 0, 5.13, { nook: 1, together: 1 }], [9, 9, 4, 1, 0, 0, 0, 5.54, { nook: 1, together: 1 }], [8, 8, 5, 1, 0, 0, 0, 6.30, { nook: 1, together: 1 }],
    [9, 9, 5, 1, 0, 0, 0, 7.01, { nook: 1, together: 1 }], [9, 9, 5, 1, 0.3, 0, 0, 7.44, { nook: 1, together: 1 }], [10, 10, 5, 1, 0.3, 0, 0, 8.41, { nook: 1, together: 1 }],
    [5, 5, 4, 2, 0, 0, 0, 2.59, { together: 1, lock: 1 }], [5, 5, 4, 2, 0, 0, 0, 2.75, { together: 1, flow: 1 }], [7, 7, 4, 1, 0, 0, 0, 2.89, { full: 1, nook: 2 }],
    [7, 7, 4, 1, 0, 0, 0, 3.01, { nook: 2, lock: 1 }], [5, 5, 4, 2, 0.3, 0, 0, 3.18, { full: 1, lock: 1 }], [7, 7, 5, 1, 0, 0, 0, 3.31, { nook: 2, together: 1 }],
    [7, 7, 4, 2, 0.3, 0, 0, 3.40, { nook: 1, flow: 1 }], [5, 5, 4, 2, 0, 0, 0, 3.78, { flow: 1, lock: 1 }], [8, 8, 4, 1, 0.3, 0, 0, 3.87, { nook: 2, together: 1 }],
    [6, 6, 4, 2, 0, 0, 0, 3.89, { full: 1, lock: 1 }], [9, 9, 4, 2, 0, 0, 0, 3.91, { nook: 1, lock: 1 }], [6, 6, 4, 2, 0, 0, 0, 4.00, { together: 1, lock: 1 }],
    [6, 6, 5, 1, 0, 0, 0, 4.07, { nook: 2, flow: 1 }], [6, 6, 4, 1, 0, 0, 0, 4.08, { full: 1, nook: 1 }], [5, 5, 4, 2, 0, 0, 0, 4.12, { full: 1, flow: 1 }],
    [6, 6, 4, 2, 0.3, 0, 0, 4.12, { together: 1, flow: 1 }], [5, 5, 5, 2, 0.3, 0, 0, 4.43, { full: 1, lock: 1 }], [5, 5, 5, 2, 0, 0, 0, 4.69, { full: 1, flow: 1 }],
    [8, 8, 5, 1, 0.3, 0, 0, 4.72, { nook: 2, together: 1 }], [8, 8, 5, 1, 0, 0, 0, 4.80, { nook: 2, lock: 1 }], [6, 6, 4, 2, 0.3, 0, 0, 4.82, { flow: 1, lock: 1 }],
    [8, 8, 5, 2, 0, 0, 0, 4.86, { nook: 1, flow: 1 }], [7, 7, 4, 2, 0.3, 0, 0, 4.93, { together: 1, lock: 1 }], [9, 9, 4, 1, 0, 0, 0, 4.94, { full: 1, nook: 2 }],
    [10, 10, 4, 1, 0.3, 0, 0, 5.30, { nook: 2, together: 1 }], [8, 8, 4, 2, 0.3, 0, 0, 5.42, { together: 1, flow: 1 }], [9, 9, 5, 2, 0.3, 0, 0, 5.65, { nook: 1, lock: 1 }],
    [8, 8, 4, 2, 0, 0, 0, 5.72, { flow: 1, lock: 1 }], [9, 9, 4, 1, 0.3, 0, 0, 5.76, { nook: 2, flow: 1 }], [6, 6, 5, 2, 0, 0, 0, 5.99, { full: 1, flow: 1 }],
    [7, 7, 5, 1, 0, 0, 0, 6.01, { full: 1, nook: 1 }], [10, 10, 4, 2, 0, 0, 0, 6.02, { together: 1, lock: 1 }], [8, 8, 4, 2, 0.3, 0, 0, 6.16, { full: 1, lock: 1 }],
    [7, 7, 5, 2, 0.3, 0, 0, 6.21, { together: 1, flow: 1 }], [8, 8, 5, 2, 0.3, 0, 0, 6.86, { together: 1, lock: 1 }], [9, 9, 5, 1, 0.3, 0, 0, 6.87, { nook: 2, flow: 1 }],
    [10, 10, 5, 1, 0, 0, 0, 6.87, { nook: 2, lock: 1 }], [9, 9, 4, 1, 0, 0, 0, 6.87, { full: 1, nook: 1 }], [10, 10, 4, 2, 0.3, 0, 0, 6.97, { flow: 1, lock: 1 }],
    [10, 10, 4, 2, 0, 0, 0, 7.01, { full: 1, lock: 1 }], [9, 9, 4, 2, 0, 0, 0, 7.01, { full: 1, flow: 1 }], [11, 11, 4, 2, 0.3, 0, 0, 7.03, { together: 1, flow: 1 }],
    [11, 11, 4, 2, 0.3, 0, 0, 7.73, { flow: 1, lock: 1 }], [9, 9, 5, 2, 0.3, 0, 0, 7.79, { together: 1, lock: 1 }], [9, 9, 5, 2, 0, 0, 0, 7.86, { full: 1, flow: 1 }],
    [10, 10, 5, 1, 0.3, 0, 0, 7.94, { nook: 2, flow: 1 }], [9, 9, 5, 1, 0, 0, 0, 8.05, { full: 1, nook: 1 }], [11, 11, 5, 2, 0, 0, 0, 8.10, { together: 1, flow: 1 }],
    [9, 9, 5, 2, 0.3, 0, 0, 8.19, { full: 1, lock: 1 }], [10, 10, 5, 2, 0.3, 0, 0, 8.39, { together: 1, lock: 1 }], [10, 10, 5, 2, 0.3, 0, 0, 8.71, { flow: 1, lock: 1 }],
    [10, 10, 5, 2, 0.3, 0, 0, 8.91, { full: 1, flow: 1 }], [11, 11, 5, 2, 0.3, 0, 0, 8.95, { together: 1, flow: 1 }], [10, 10, 5, 1, 0.3, 0, 0, 9.04, { full: 1, nook: 1 }],
    [11, 11, 5, 2, 0.3, 0, 0, 9.19, { full: 1, lock: 1 }]
  ].map(function (r) {
    return { schools: r[0], species: r[1], capacity: r[2], free: r[3], sleepers: r[4], hosts: r[5], buds: r[6], typical: r[7], extras: r[8] || {} };
  });

  function twistsOf(recipe) {
    var base = { sleepers: 'sleepers', anemone: 'hosts', bud: 'buds' };
    return TWISTS.filter(function (twist) { return (base[twist] ? recipe[base[twist]] : recipe.extras[twist]) > 0; });
  }

  /** Verteilt die Tiere zufällig. Liefert `null`, wenn keine Lösung gefunden wurde. */
  function deal(recipe, options, rng) {
    var species = shuffled(options.pool, rng).slice(0, recipe.species), animals = [], shelves = [], id = 0, i, extras = recipe.extras;
    function add(fields) {
      var shelf = emptyShelf(shelves.length);
      Object.keys(fields).forEach(function (key) { shelf[key] = fields[key]; });
      shelves.push(shelf);
    }
    if (species.length < recipe.species) return null;
    for (i = 0; i < recipe.schools * recipe.capacity; i++) animals.push(species[Math.floor(i / recipe.capacity) % species.length]);
    animals = shuffled(animals, rng);
    for (i = 0; i < recipe.schools; i++) {
      var group = animals.slice(i * recipe.capacity, (i + 1) * recipe.capacity);
      // Fertige Schwärme zum Start wären geschenkt und sähen nach einem Fehler aus.
      if (group.every(function (s) { return s === group[0]; })) return null;
      add({
        animals: group.map(function (s) { return { id: id++, species: s, asleep: recipe.sleepers > 0 && rng() < recipe.sleepers }; })
      });
    }
    // Strömungs- und Schlossbänke liegen auf verschiedenen Plätzen. Der Schlüssel sitzt nie hinter dem eigenen Schloss.
    var places = shuffled(shelves.map(function (shelf, index) { return index; }), rng);
    places.splice(0, extras.flow || 0).forEach(function (index) { shelves[index].outflow = true; });
    var lockable = places.splice(0, extras.lock || 0).every(function (index) {
      var keys = species.filter(function (s) { return !shelves[index].animals.some(function (a) { return a.species === s; }); });
      if (!keys.length) return false;
      shelves[index].lock = keys[Math.floor(rng() * keys.length)];
      return true;
    });
    if (!lockable) return null;
    for (i = 0; i < recipe.free; i++) add({});
    for (i = 0; i < (extras.nook || 0); i++) add({ room: recipe.capacity - 2 });
    shuffled(species, rng).slice(0, recipe.hosts).forEach(function (host) { add({ host: host }); });
    for (i = 0; i < recipe.buds; i++) add({ opensAfter: Math.min(recipe.schools - 1, 1 + i * 2) });

    var board = makeBoard(recipe.capacity, shelves, 0, extras.full, extras.together), path = provenPath(board);
    if (!path) return null;
    var par = path.length;
    return {
      number: options.number, mood: options.mood, twists: twistsOf(recipe), board: board, par: par,
      difficulty: measure(board, par, rng)
    };
  }

  /** Mischt Level, bis eines nah genug an der gewünschten Schwierigkeit liegt. */
  function generate(options) {
    var rng = random(options.seed), target = options.target, start = Date.now(), best = null;
    function distance(recipe) { return Math.abs(recipe.typical - target); }
    var featured = options.featured || [];
    var known = RECIPES.filter(function (recipe) {
      return recipe.species <= options.pool.length && twistsOf(recipe).every(function (t) { return options.twists.indexOf(t) >= 0; });
    });
    var allowed = known.filter(function (recipe) {
      return featured.every(function (t) { return twistsOf(recipe).indexOf(t) >= 0; });
    });
    var recipes = (allowed.length ? allowed : known).slice().sort(function (a, b) { return distance(a) - distance(b); }).slice(0, 5);
    for (var attempt = 0; attempt < (options.attempts || 24); attempt++) {
      var candidate = deal(recipes[attempt % recipes.length], options, rng);
      if (candidate && (!best || Math.abs(candidate.difficulty - target) < Math.abs(best.difficulty - target))) best = candidate;
      if (!best) continue;
      var gap = Math.abs(best.difficulty - target);
      // Auf älteren Geräten zählt eine kurze Wartezeit mehr als die letzte Nachkommastelle.
      if (gap < 0.15 || (options.patience && gap < 0.6 && Date.now() - start > options.patience) ||
        (options.patience && Date.now() - start > options.patience * 3)) break;
    }
    while (!best) best = deal(RECIPES[1], options, rng);
    return best;
  }

  /** Strudel: Mischt alle verbliebenen Tiere neu, bis das Brett lösbar ist. */
  function reshuffle(board, seed) {
    var rng = random(seed);
    for (var attempt = 0; attempt < 40; attempt++) {
      var mixed = cloneBoard(board), animals = [], next = 0;
      // Auf Anemonenbänken sitzen nur passende Gäste, die bleiben dort. Fertige Schwärme im vollen Riff auch.
      var loose = mixed.shelves.filter(function (s, i) { return s.host === null && !isDone(board, i); });
      loose.forEach(function (s) { animals = animals.concat(s.animals); });
      animals = shuffled(animals, rng);
      loose.forEach(function (s) { s.animals = s.animals.map(function () { return animals[next++]; }); });
      mixed = makeBoard(mixed.capacity, mixed.shelves, mixed.finished, mixed.stays, mixed.together);
      if (loose.some(function (s) { return isComplete(mixed, s); }) || boardKey(mixed) === boardKey(board)) continue;
      if (provenPath(mixed)) return mixed;
    }
    return null;
  }

  // ---------------------------------------------------------------- Laufendes Level

  var Session = {
    create: function (level) {
      return { level: level, board: cloneBoard(level.board), history: [], undos: 0, restarts: 0, hintsUsed: 0, shelvesAdded: 0, shuffles: 0 };
    },
    isSolved: function (s) { return isSolved(s.board); },
    isStuck: function (s) { return !isSolved(s.board) && !usefulMoves(s.board).length; },
    /** Wer neu ansetzt, bekommt zusätzliche Tipps. */
    hintsLeft: function (s) { return Math.max(0, 3 + s.restarts - s.hintsUsed); },
    canAddShelf: function (s) { return !s.shelvesAdded && !isSolved(s.board); },
    canShuffle: function (s) { return !s.shuffles && !isSolved(s.board); },
    play: function (s, from, to) {
      var before = cloneBoard(s.board), result = applyMove(s.board, from, to);
      if (result) s.history.push(before);
      return result;
    },
    rewind: function (s, steps) {
      if (steps < 1 || steps > s.history.length) return false;
      s.board = s.history[s.history.length - steps];
      s.history.length -= steps;
      s.undos++;
      return true;
    },
    restart: function (s) {
      s.board = cloneBoard(s.level.board);
      s.history = [];
      s.restarts++;
      if (s.shelvesAdded) addShelfTo(s.board);
    },
    addShelf: function (s) {
      addShelfTo(s.board);
      // Auch nach „Zurück“ soll die neue Bank noch da sein.
      s.history.forEach(addShelfTo);
      s.shelvesAdded++;
    },
    replace: function (s, mixed) {
      s.history.push(s.board);
      s.board = mixed;
      s.shuffles++;
    },
    outcome: function (s) {
      return {
        solved: isSolved(s.board), moves: s.history.length, par: s.level.par, undos: s.undos, hints: s.hintsUsed,
        extraShelves: s.shelvesAdded, shuffles: s.shuffles, restarts: s.restarts
      };
    }
  };

  /** Nächster guter Zug oder, in der Sackgasse, wie viele Züge es zurückgehen muss. */
  function findHint(board, history) {
    var outcome = solveBest(board);
    if (outcome.status === 'solved') return { type: 'move', move: outcome.moves[0] };
    for (var steps = 1; steps <= history.length; steps++) {
      if (solveBest(history[history.length - steps]).status === 'solved') return { type: 'rewind', steps: steps };
    }
    return { type: 'none' };
  }

  // ---------------------------------------------------------------- Spielermodell

  /** 0 = nicht geschafft, 1 = mühelos gelöst. Zeit zählt bewusst nicht. */
  function mastery(o) {
    if (!o.solved) return 0;
    var value = 1 - 0.35 * Math.min(1, Math.max(0, (o.moves / Math.max(1, o.par) - 1.15) / 0.8));
    value -= Math.min(0.3, 0.03 * Math.max(0, o.undos - 2));
    value -= 0.10 * o.hints + 0.25 * o.extraShelves + 0.30 * o.shuffles + 0.20 * o.restarts;
    return Math.max(0.1, value);
  }

  function starsFor(o) {
    if (!o.solved) return 0;
    if (!(o.extraShelves + o.shuffles) && o.hints <= 1 && o.moves <= o.par * 1.2 + 1) return 3;
    return o.moves <= o.par * 1.6 + 2 ? 2 : 1;
  }

  var SUCCESS = { cozy: 0.88, balanced: 0.76, tricky: 0.60 };
  var PREMIERE = { sleepers: { level: 4, skill: 1.6 }, anemone: { level: 7, skill: 2.4 }, bud: { level: 11, skill: 3.4 }, full: { level: 14, skill: 3.6 },
    nook: { level: 18, skill: 4.0 }, flow: { level: 25, skill: 4.4 }, together: { level: 33, skill: 4.8 }, lock: { level: 42, skill: 5.2 } };
  /** Wer langsamer vorankommt, lernt jede Regel trotzdem kennen: spätestens so viele Level später, dann in leichter Form. */
  var PATIENCE_LEVELS = 12;
  /** Wie oft eine Sonderregel vorkommt und wie oft es dann das volle Riff ist. Ruhige Level bleiben meist ohne. */
  var SPECIAL_RATE = { storm: 0.85, breeze: 0.45, calm: 0.15 }, FULL_SHARE = { storm: 0.6, breeze: 0.15, calm: 0 };
  /** Ab hier kommen auch zwei Sonderregeln auf einmal vor, wenn alle einzeln bekannt sind. */
  var DOUBLES = { from: 50, rate: { storm: 0.6, breeze: 0.12, calm: 0 } };
  var PAIRS = RECIPES.map(function (r) { return Object.keys(r.extras); }).filter(function (pair, i, list) {
    return pair.length === 2 && list.findIndex(function (other) { return other.join() === pair.join(); }) === i;
  });

  /** Wählt die Sonderregeln für das nächste Level, möglichst nicht zweimal dieselbe hintereinander. */
  function pickSpecials(p, number, mood, rng) {
    var known = SPECIALS.filter(function (t) { return p.knownTwists.indexOf(t) >= 0; }), last = p.lastSpecials || [];
    function fresh(list) {
      var other = list.filter(function (x) { return [].concat(x).join() !== last.join(); });
      return (other.length ? other : list)[Math.floor(rng() * (other.length || list.length))];
    }
    if (number >= DOUBLES.from && known.length === SPECIALS.length && rng() < DOUBLES.rate[mood]) return fresh(PAIRS).slice();
    if (rng() >= SPECIAL_RATE[mood]) return [];
    if (known.indexOf('full') >= 0 && rng() < FULL_SHARE[mood]) return ['full'];
    var others = known.filter(function (t) { return t !== 'full' && !(mood === 'calm' && t === 'together'); });
    return others.length ? [fresh(others)] : [];
  }

  /** Können und Schwierigkeit liegen auf derselben Skala, ähnlich wie bei einer Elo-Zahl. */
  var Player = {
    create: function () { return { skill: 1.2, played: 0, history: [], knownTwists: [], challenge: 'balanced', streak: 0 }; },
    expected: function (p, difficulty) { return 1 / (1 + Math.exp(difficulty - p.skill)); },
    record: function (p, outcome, level) {
      var surprise = mastery(outcome) - Player.expected(p, level.difficulty);
      if (surprise * p.streak < 0) p.streak = 0;
      p.streak += surprise > 0.03 ? 1 : surprise < -0.03 ? -1 : 0;
      // Zu Beginn lernt das Modell schnell, später ändert es seine Meinung nur langsam.
      var rate = (0.45 + 1.5 * Math.exp(-p.played / 8)) * (Math.abs(p.streak) >= 3 ? 1.5 : 1);
      p.skill = Math.min(10, Math.max(0, p.skill + rate * surprise));
      p.played++;
      level.twists.forEach(function (t) { if (p.knownTwists.indexOf(t) < 0) { p.knownTwists.push(t); p.premiereAt = level.number; } });
      p.lastSpecials = level.twists.filter(function (t) { return SPECIALS.indexOf(t) >= 0; });
      p.history.push({ number: level.number, difficulty: level.difficulty, mastery: mastery(outcome), stars: starsFor(outcome), skill: p.skill });
      if (p.history.length > 400) p.history.shift();
    },
    /** Auf zwei, drei fordernde Level folgt immer wieder ein ruhiges. */
    plan: function (p, number, seed) {
      var rng = random(seed), goal = SUCCESS[p.challenge], target = p.skill - Math.log(goal / (1 - goal)), mood = 'breeze';
      var last = p.history[p.history.length - 1];
      if (last && last.mastery < 0.35) { target -= 0.9; mood = 'calm'; }
      else if (number % 5 === 0) { target += 0.8; mood = 'storm'; }
      else if (number % 5 === 1) { target -= number > 1 ? 0.6 : 0; mood = 'calm'; }
      else if (number % 5 === 3) target += 0.25;
      var premiere = mood === 'storm' ? null : TWISTS.filter(function (t) {
        return p.knownTwists.indexOf(t) < 0 && number >= PREMIERE[t].level && (p.skill >= PREMIERE[t].skill || number >= PREMIERE[t].level + PATIENCE_LEVELS);
      })[0] || null;
      // Nach jeder Neuerung erst ein paar Level zum Eingewöhnen.
      if (number - (p.premiereAt || 0) < 3) premiere = null;
      if (premiere) target -= 0.5;
      // Nicht jedes Level enthält alles, sonst geht die Abwechslung verloren.
      var featured = premiere ? [premiere] : pickSpecials(p, number, mood, rng), pool = [];
      var twists = premiere ? [premiere] : p.knownTwists.filter(function (t) { return SPECIALS.indexOf(t) < 0 && rng() < 0.6; }).concat(featured);
      for (var i = 0; i < Player.speciesUnlocked(number); i++) pool.push(i);
      return { number: number, target: Math.max(0, target), mood: mood, twists: twists, featured: featured, pool: pool, seed: Math.floor(rng() * 4294967296), patience: 1500 };
    },
    speciesUnlocked: function (number) { return Math.min(12, 5 + Math.floor((number - 1) / 2)); }
  };

  Riff.core = {
    TWISTS: TWISTS, SPECIALS: SPECIALS, PREMIERE: PREMIERE, RECIPES: RECIPES, random: random, shuffled: shuffled, newSeed: newSeed,
    makeBoard: makeBoard, cloneBoard: cloneBoard, tip: tip, tipCount: tipCount, isSolved: isSolved, isOpen: isOpen, isDone: isDone, isLocked: isLocked, roomOf: roomOf, hasLock: hasLock, provenPath: provenPath,
    totalSchools: totalSchools, animalCount: animalCount, countFor: countFor, usefulMoves: usefulMoves, applyMove: applyMove,
    solve: solve, solveBest: solveBest, naiveMove: naiveMove, measure: measure, deal: deal, generate: generate, reshuffle: reshuffle,
    Session: Session, findHint: findHint, Player: Player, mastery: mastery, starsFor: starsFor
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Riff.core;
})(typeof self !== 'undefined' ? self : globalThis);

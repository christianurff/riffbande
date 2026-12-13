/* Riffbande – Spielsteuerung und Oberfläche. */
(function () {
  'use strict';
  const { core, art } = Riff, { Session, Player } = core, $ = id => document.getElementById(id);
  const MOODS = { calm: 'Ruhige See', breeze: 'Frische Brise', storm: 'Sturmflut' };
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const number = value => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // ---------------------------------------------------------------- Spielstand
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const query = new URLSearchParams(local ? location.search : '');
  const testing = query.has('level');

  function freshSave() {
    return { player: Player.create(), levelNumber: 1, session: null, stars: 0, schools: art.SPECIES.map(() => 0), explained: [], soundOn: true, musicOn: true };
  }
  function loadSave() {
    if (testing) return testSave();
    try {
      const stored = JSON.parse(localStorage.getItem('riffbande'));
      if (stored && stored.player) return Object.assign(freshSave(), stored);
    } catch (error) { /* Kein oder beschädigter Spielstand: von vorn. */ }
    return freshSave();
  }
  /** Vorgespielter Stand für Tests, etwa ?level=14&skill=5. Wird nie gespeichert. */
  function testSave() {
    const save = freshSave(), level = Number(query.get('level')), skill = Number(query.get('skill') || 1.2);
    save.levelNumber = level;
    for (let n = 1; n < level; n++) {
      const value = 1.2 + (skill - 1.2) * n / (level - 1);
      save.player.history.push({ number: n, difficulty: Math.max(0, value - 1.15 + [0.8, -0.6, 0, 0.25, 0][n % 5]), mastery: 0.8, stars: 2 + n % 2, skill: value });
    }
    save.player.skill = skill; save.player.played = level - 1; save.stars = (level - 1) * 2;
    save.player.knownTwists = core.TWISTS.filter(t => level > core.PREMIERE[t].level);
    if (!query.has('intro')) save.explained = core.TWISTS.slice();
    save.schools = save.schools.map((_, i) => i < Player.speciesUnlocked(level) ? (i * 5) % 13 + 2 : 0);
    return save;
  }
  let save = loadSave();
  function store() {
    if (testing) return;
    try { localStorage.setItem('riffbande', JSON.stringify(save)); } catch (error) { /* Privates Fenster: Spiel läuft ohne Speichern. */ }
  }

  // ---------------------------------------------------------------- Hintergrundrechner
  function Calculator() {
    const waiting = {};
    let worker = null, id = 0;
    try {
      worker = new Worker('js/worker.js');
      worker.onmessage = event => { waiting[event.data.id](event.data.result); delete waiting[event.data.id]; };
    } catch (error) { worker = null; }
    this.run = (job, data) => new Promise(resolve => {
      if (worker) { waiting[++id] = resolve; worker.postMessage({ id, job, data }); return; }
      loadLocally().then(() => setTimeout(() => resolve(Riff.jobs[job](data)), 20));
    });
  }
  let localJobs = null;
  function loadLocally() {
    const load = file => new Promise(done => { const tag = document.createElement('script'); tag.src = file; tag.onload = done; document.head.appendChild(tag); });
    return localJobs || (localJobs = load('js/synth.js').then(() => load('js/worker.js')));
  }
  const brain = new Calculator(), composer = new Calculator();

  // ---------------------------------------------------------------- Ton
  const sound = {
    context: null, buffers: {}, loop: null,
    /** Browser erlauben Ton erst nach der ersten Berührung. */
    unlock() {
      if (this.context) { if (this.context.state !== 'running' && !document.hidden) this.context.resume(); return; }
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      this.context = new Context();
      composer.run('effects').then(waves => { Object.keys(waves).forEach(name => { this.buffers[name] = this.buffer(waves[name]); }); });
      composer.run('music').then(wave => { this.musicWave = this.buffer(wave); this.music(); });
    },
    buffer(wave) {
      const buffer = this.context.createBuffer(1, wave.length, 22050);
      buffer.getChannelData(0).set(wave);
      return buffer;
    },
    play(name, delay) {
      if (!save.soundOn || !this.context || !this.buffers[name]) return;
      const source = this.context.createBufferSource();
      source.buffer = this.buffers[name];
      source.connect(this.context.destination);
      source.start(this.context.currentTime + (delay || 0));
    },
    music() {
      if (this.loop) { this.loop.stop(); this.loop = null; }
      if (!save.musicOn || !this.musicWave) return;
      const gain = this.context.createGain();
      gain.gain.value = 0.55;
      this.loop = this.context.createBufferSource();
      this.loop.buffer = this.musicWave; this.loop.loop = true;
      this.loop.connect(gain); gain.connect(this.context.destination);
      this.loop.start();
    }
  };
  ['touchend', 'mousedown', 'keydown'].forEach(type => document.addEventListener(type, () => sound.unlock(), true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { store(); if (sound.context) sound.context.suspend(); } else if (sound.context) sound.context.resume();
  });

  // ---------------------------------------------------------------- Zustand
  const stage = new Riff.Stage($('sea')), scene = stage.boardScene;
  let phase = 'home', selected = null, guide = null, upcoming = null, thinking = false, lostMoves = 0, explaining = false, paused = false;

  const friends = () => Array.from({ length: Player.speciesUnlocked(save.levelNumber) }, (_, i) => i);
  const canPlay = () => phase === 'playing' && !explaining && !paused && save.session && !Session.isSolved(save.session);
  const later = (seconds, job) => setTimeout(job, seconds * 1000);
  const say = text => { $('live').textContent = text; };

  // ---------------------------------------------------------------- Ablauf
  function goHome() {
    phase = 'home'; paused = false; selected = null; guide = null;
    closeCard();
    stage.home.populate(friends(), save.levelNumber - 1);
    stage.show(stage.home);
    store();
    render();
  }

  function enterGame() {
    phase = 'preparing';
    stage.show(scene);
    render();
    if (save.session && !Session.isSolved(save.session)) { begin(save.session); return; }
    nextLevel().then(level => { if (phase === 'preparing') begin(Session.create(level)); });
  }

  /** Das nächste Level entsteht schon, während die Siegeskarte zu sehen ist. */
  function planNext() {
    const plan = Player.plan(save.player, save.levelNumber, core.newSeed()), forced = query.get('twist');
    if (forced) { plan.featured = forced.split(','); plan.twists = plan.twists.filter(t => core.SPECIALS.indexOf(t) < 0 && plan.featured.indexOf(t) < 0).concat(plan.featured); }
    return (upcoming = brain.run('level', plan));
  }
  function nextLevel() { const task = upcoming || planNext(); upcoming = null; return task; }

  function begin(session) {
    save.session = session; selected = null; guide = null; lostMoves = 0;
    closeCard();
    phase = Session.isStuck(session) ? 'stuck' : 'playing';
    render();
    measureBars();
    scene.present(session.board, session.level.mood);
    store();
    if (phase === 'playing') announce(session.level.twists);
    if (phase === 'stuck') showStuck();
    tutorial();
    render();
    say(`Level ${session.level.number}, ${MOODS[session.level.mood]}`);
  }

  function advance() {
    phase = 'preparing';
    closeCard();
    render();
    nextLevel().then(level => { if (phase === 'preparing') begin(Session.create(level)); });
  }

  /** Gibt das Level auf und holt ein leichteres. */
  function swapLevel() {
    const session = save.session;
    if (session.history.length || session.restarts) Player.record(save.player, Session.outcome(session), session.level);
    save.session = null; paused = false;
    planNext();
    advance();
  }

  // ---------------------------------------------------------------- Züge
  function tap(index) {
    if (!canPlay()) return;
    const board = save.session.board, animals = board.shelves[index].animals, free = animals.length > 0 && core.isOpen(board, index) && !core.isDone(board, index);
    if (guide && save.levelNumber !== 1) guide = null;
    scene.clearHint();
    if (selected === null) {
      if (free) select(index); else { scene.reject(index); explain(whyClosed(board, index)); if (animals.length) sound.play('deny'); }
    } else if (selected === index) {
      sound.play('drop');
      select(null);
    } else if (core.countFor(board, selected, index)) {
      perform({ from: selected, to: index });
    } else {
      scene.reject(selected);
      explain(whyNot(board, selected, index));
      // Passt nicht: Die angetippte Bank wird zur neuen Auswahl.
      if (free) select(index); else sound.play('deny');
    }
    render();
  }

  // -- Warum geht das nicht? Kurze Begründung statt Rätselraten.
  function whyClosed(board, index) {
    const shelf = board.shelves[index];
    if (core.isLocked(board, index)) return `Verschlossen! Sortiere erst alle Tiere dieser Art fertig: ${art.SPECIES[shelf.lock].kind}.`;
    if (!core.isOpen(board, index)) return 'Diese Bank wächst noch. Schick erst weitere Schwärme los.';
    if (core.isDone(board, index)) return 'Hier ruht schon ein fertiger Schwarm.';
    return null;
  }
  function whyNot(board, from, to) {
    const closed = whyClosed(board, to), target = board.shelves[to], animal = core.tip(board.shelves[from]), other = core.tip(target);
    if (closed) return closed;
    if (!animal || (other && other.species !== animal.species)) return null;
    if (target.outflow) return 'Auf der Strömungsbank kann niemand landen.';
    if (target.host !== null && target.host !== animal.species) return `Hier darf nur eine Art anlegen: ${art.SPECIES[target.host].kind}.`;
    if (target.animals.length >= core.roomOf(board, target)) return 'Hier ist kein Platz mehr.';
    return board.together ? 'Sie bleiben zusammen, aber hier ist nicht genug Platz für alle.' : null;
  }
  function explain(text) {
    if (!text || save.levelNumber === 1) return;
    const note = guide = { text };
    later(4.5, () => { if (guide === note) { guide = null; render(); } });
  }

  function select(index) {
    selected = index;
    scene.select(index);
    if (index !== null) sound.play('lift');
    tutorial();
  }

  function perform(move) {
    const session = save.session, result = Session.play(session, move.from, move.to), finished = session.board.finished;
    selected = null;
    scene.play(move, result, session.board);
    const landing = 0.46 + result.moved.length * 0.075;
    result.moved.forEach((_, order) => sound.play('plop' + Math.min(6, order + 1), 0.4 + order * 0.075));
    if (result.awakened.length) sound.play('wake', 0.18);
    if (result.opened.length || result.unlocked.length) sound.play('grow', landing + 0.3);
    if (result.school.length) {
      sound.play('school' + Math.min(11, finished - 1), landing);
      save.schools[result.school[0].species]++;
      say(`Schwarm komplett: ${art.SPECIES[result.school[0].species].kind}. ${finished} von ${core.totalSchools(session.board)}`);
    }
    if (Session.isSolved(session)) win(session);
    else if (Session.isStuck(session)) {
      later(0.9, () => { if (save.session === session && phase === 'playing' && Session.isStuck(session)) { phase = 'stuck'; showStuck(); render(); } });
    } else checkDeadEnd(session);
    tutorial();
    store();
  }

  /** Prüft im Hintergrund, ob das Level noch lösbar ist. Verraten wird es nur dezent. */
  function checkDeadEnd(session) {
    const board = session.board, moves = session.history.length;
    brain.run('deadEnd', { board }).then(lost => {
      if (save.session !== session || session.board !== board || session.history.length !== moves) return;
      lostMoves = lost ? lostMoves + 1 : 0;
      render();
    });
  }

  function win(session) {
    const before = save.player.skill, known = friends().length, outcome = Session.outcome(session), stars = core.starsFor(outcome);
    Player.record(save.player, outcome, session.level);
    save.stars += stars; save.levelNumber++; guide = null;
    planNext();
    const change = save.player.skill - before, friend = friends().length > known ? friends().length - 1 : null;
    // Im vollen Riff ziehen zum Schluss erst alle Schwärme gemeinsam los.
    const wait = session.board.stays ? 1.6 : 0;
    later(1.5 + wait * 0.6, () => { if (save.session === session && phase === 'playing') { sound.play('win'); scene.celebrate(); } });
    later(2 + wait, () => { if (save.session === session && phase === 'playing') { phase = 'won'; render(); showVictory(outcome, stars, change, friend); } });
  }

  // ---------------------------------------------------------------- Hilfen
  function backToBoard(whirl) {
    selected = null; guide = null; lostMoves = 0;
    scene.sync(save.session.board, whirl);
    closeCard();
    phase = Session.isStuck(save.session) ? 'stuck' : 'playing';
    if (phase === 'stuck') showStuck();
    tutorial();
    store();
    render();
  }
  const open = () => save.session && (phase === 'stuck' || canPlay());
  function undo(steps) { if (open() && Session.rewind(save.session, steps || 1)) { sound.play('drop'); backToBoard(); } }
  function restart() { if (open()) { Session.restart(save.session); sound.play('whirl'); backToBoard(); } }
  function addShelf() { if (open() && Session.canAddShelf(save.session)) { Session.addShelf(save.session); sound.play('grow'); backToBoard(); } }
  function whirl() {
    const session = save.session;
    if (!open() || !Session.canShuffle(session)) return Promise.resolve();
    const board = session.board;
    return brain.run('reshuffle', { board, seed: core.newSeed() }).then(mixed => {
      if (save.session !== session || session.board !== board) return;
      if (!mixed) { sound.play('deny'); return; }
      Session.replace(session, mixed); sound.play('whirl'); backToBoard(true);
    });
  }
  function hint() {
    const session = save.session;
    if (!canPlay() || thinking || !Session.hintsLeft(session)) return Promise.resolve();
    const board = session.board, moves = session.history.length;
    thinking = true; render();
    return brain.run('hint', { board, history: session.history }).then(found => {
      thinking = false;
      if (save.session === session && session.board === board && session.history.length === moves) {
        selected = null; scene.select(null);
        sound.play('hint');
        if (found.type === 'none') guide = { text: 'Hier weiß auch ich nicht weiter. Versuch den Strudel oder eine neue Bank.' };
        else session.hintsUsed++;
        if (found.type === 'move') { scene.showHint(found.move); say(`Tipp: von Bank ${found.move.from + 1} nach Bank ${found.move.to + 1}`); }
        if (found.type === 'rewind') guide = { text: 'Sackgasse! Von hier führt kein Weg weiter.', steps: found.steps };
        store();
      }
      render();
    });
  }

  /** Level 1 erklärt sich Schritt für Schritt und zeigt jeden Zug vor. */
  function tutorial() {
    const session = save.session;
    if (save.levelNumber !== 1 || phase !== 'playing' || !session || Session.isSolved(session)) return;
    if (selected !== null) { guide = { text: 'Tippe jetzt auf eine Bank, deren vorderstes Tier gleich ist, oder auf eine leere Bank.' }; return; }
    guide = { text: session.board.finished ? 'Schwarm komplett! Schick auch die anderen auf die Reise.' : 'Tippe auf eine Korallenbank. Die vordersten Tiere machen sich bereit.' };
    const moves = session.history.length, path = core.solve(session.board, 4000, 1);
    if (path.status !== 'solved') return;
    later(moves ? 0.8 : 1.4, () => {
      if (save.session === session && session.history.length === moves && selected === null && phase === 'playing') { scene.clearHint(); scene.showHint(path.moves[0]); }
    });
  }

  // ---------------------------------------------------------------- Anzeige
  function render() {
    const inGame = phase !== 'home', session = save.session;
    $('home').hidden = inGame; $('game').hidden = !inGame;
    $('stars').textContent = save.stars;
    $('schools').textContent = save.schools.reduce((a, b) => a + b, 0);
    $('playText').textContent = session && !Session.isSolved(session) ? 'Weiterspielen' : 'Abtauchen';
    $('playLevel').textContent = 'Level ' + save.levelNumber;
    if (!inGame) return;
    $('wait').hidden = phase !== 'preparing';
    $('shelves').hidden = !session || phase === 'preparing';
    $('level').textContent = 'Level ' + (session ? session.level.number : save.levelNumber);
    // Sonderregeln stehen das ganze Level über oben. Antippen zeigt die Erklärung noch einmal.
    const mood = session ? icon(session.level.mood) + MOODS[session.level.mood] + specialsOf(session).map(t => `<button data-rule="${t}">${TWIST[t][1]}</button>`).join('') : '';
    if ($('mood').dataset.key !== mood) {
      $('mood').dataset.key = mood; $('mood').innerHTML = mood;
      $('mood').querySelectorAll('button').forEach(button => { button.onclick = () => { if (canPlay()) ruleCard(button.dataset.rule, 'info'); }; });
    }
    const total = session ? core.totalSchools(session.board) : 0, done = session ? session.board.finished : 0, progress = $('progress');
    if (progress.children.length !== total) progress.innerHTML = icon('fish').repeat(total);
    Array.from(progress.children).forEach((fish, i) => fish.setAttribute('class', i < done ? 'done' : ''));
    progress.setAttribute('aria-label', `${done} von ${total} Schwärmen unterwegs`);

    const play = canPlay(), moved = !!session && session.history.length > 0;
    $('restart').disabled = $('undo').disabled = !(play && moved);
    helper('hint', session ? Session.hintsLeft(session) : 0, play);
    helper('shelf', session && Session.canAddShelf(session) ? 1 : 0, play);
    helper('whirl', session && Session.canShuffle(session) ? 1 : 0, play);
    $('hint').classList.toggle('glow', lostMoves >= 3 && play);
    $('hint').classList.toggle('busy', thinking);

    const box = $('guide'), key = guide ? guide.text + (guide.steps || '') : '';
    if (box.dataset.key !== key) {
      box.dataset.key = key; box.hidden = !guide; box.textContent = guide ? guide.text : '';
      if (guide && guide.steps) {
        const button = document.createElement('button'), steps = guide.steps;
        button.textContent = steps === 1 ? '1 Zug zurück' : steps + ' Züge zurück';
        button.onclick = () => undo(steps);
        box.appendChild(button);
      }
      if (guide) say(guide.text);
      measureBars();
    }
    describeShelves();
  }
  function helper(id, count, play) {
    $(id).disabled = !play || !count;
    $(id).querySelector('b').textContent = count;
    $(id).setAttribute('aria-label', `${$(id).textContent.replace(/^\d+/, '').trim()}, noch ${count}`);
  }

  /** Meldet der Szene, wie viel Platz die Leisten belegen. Die Sprechblase darf nur im Einstieg Platz verdrängen. */
  function measureBars() {
    if ($('game').hidden) return;
    const helpers = $('helpers').getBoundingClientRect(), box = $('guide');
    const reserve = save.levelNumber === 1 && !box.hidden ? box.getBoundingClientRect().height + 14 : 0;
    scene.setInsets($('top').getBoundingClientRect().bottom + 6, innerHeight - helpers.top + 8 + reserve);
  }
  window.addEventListener('resize', measureBars);

  // Echte Knöpfe über den Bänken: gut für Finger, Tastatur und VoiceOver.
  let skipClick = 0;
  scene.onLayout = layout => {
    const holder = $('shelves');
    while (holder.children.length > layout.count) holder.removeChild(holder.lastChild);
    while (holder.children.length < layout.count) {
      const button = document.createElement('button'), index = holder.children.length;
      button.addEventListener('touchstart', event => { event.preventDefault(); tap(index); }, { passive: false });
      button.addEventListener('mousedown', event => { if (event.button === 0) { skipClick = Date.now(); tap(index); } });
      button.addEventListener('click', () => { if (Date.now() - skipClick > 700) tap(index); skipClick = 0; });
      holder.appendChild(button);
    }
    Array.from(holder.children).forEach((button, i) => {
      const zone = layout.zone(i);
      button.style.cssText = `left:${zone.x}px;top:${zone.y}px;width:${zone.w}px;height:${zone.h}px`;
    });
    describeShelves();
  };
  function describeShelves() {
    if (!save.session) return;
    const board = save.session.board;
    Array.from($('shelves').children).forEach((button, i) => {
      const shelf = board.shelves[i];
      if (!shelf) return;
      let text = 'Bank ' + (i + 1);
      if (shelf.host !== null) text += ', nur für ' + art.SPECIES[shelf.host].kind;
      if (shelf.room) text += `, Felsnische mit ${shelf.room} Plätzen`;
      if (shelf.outflow) text += ', Strömungsbank, nur zum Verlassen';
      if (core.isLocked(board, i)) text += `, verschlossen, bis diese Art fertig ist: ${art.SPECIES[shelf.lock].kind}`;
      else if (!core.isOpen(board, i)) text += ', noch geschlossen';
      else if (core.isDone(board, i)) text += `, fertig: ${art.SPECIES[shelf.animals[0].species].kind}, Schwarm ruht`;
      else if (!shelf.animals.length) text += ', leer';
      else text += ', von vorn: ' + shelf.animals.slice().reverse().map(a => a.asleep ? 'schlafend' : art.SPECIES[a.species].kind).join(', ');
      button.setAttribute('aria-label', text);
      button.setAttribute('aria-pressed', selected === i);
    });
  }

  // ---------------------------------------------------------------- Karten
  let backFocus = null, onEscape = null;
  function openCard(html, options) {
    const card = $('card'), settings = options || {};
    if ($('veil').hidden) backFocus = document.activeElement;
    card.innerHTML = html;
    card.className = settings.wide ? 'wide' : '';
    card.setAttribute('aria-label', settings.label);
    card.querySelectorAll('[data-art]').forEach(canvas => {
      const parts = canvas.dataset.art.split(':');
      canvas.width = canvas.height = 260;
      canvas.getContext('2d').drawImage(art.sticker(parts[0], parts[1]), 0, 0, 260, 260);
    });
    card.querySelectorAll('[data-do]').forEach(button => { button.onclick = () => settings.actions[button.dataset.do](button); });
    onEscape = settings.escape || null;
    $('home').setAttribute('aria-hidden', 'true'); $('game').setAttribute('aria-hidden', 'true');
    $('veil').hidden = false;
    $('veil').scrollTop = 0;
    const first = card.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }
  function closeCard() {
    if ($('veil').hidden) return;
    $('veil').hidden = true; $('card').innerHTML = ''; onEscape = null;
    $('home').removeAttribute('aria-hidden'); $('game').removeAttribute('aria-hidden');
    if (backFocus && document.contains(backFocus)) backFocus.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', event => {
    if ($('veil').hidden) return;
    if (event.key === 'Escape' && onEscape) onEscape();
    if (event.key !== 'Tab') return;
    const stops = Array.from($('card').querySelectorAll('button, input, summary')), edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus(); }
  });

  function trendText(change) {
    if (change >= 0.35) return 'Das war leicht für dich. Die Strömung zieht an!';
    if (change >= 0.08) return 'Stark gelöst. Es wird ein wenig kniffliger.';
    if (change >= -0.08) return 'Genau deine Wellenlänge.';
    return 'Harte Nuss, trotzdem geknackt. Jetzt kommt ruhigeres Wasser.';
  }
  function showVictory(outcome, stars, change, friend) {
    const guest = friend === null ? null : art.SPECIES[friend];
    openCard(`<div class="threeStars" role="img" aria-label="${stars} von 3 Sternen">${icon('star').repeat(3)}</div>
      <h3>${stars === 3 ? 'Meisterhaft!' : stars === 2 ? 'Super sortiert!' : 'Geschafft!'}</h3>
      <p class="quiet">${outcome.moves} Züge · Bestwert ${Math.min(outcome.par, outcome.moves)}</p><p>${trendText(change)}</p>
      ${guest ? `<div class="friend"><canvas data-art="${guest.key}:happy"></canvas><div><small>Neu in der Bande</small><b>${guest.name}, ${guest.kind}</b></div></div>` : ''}
      <button class="big" data-do="next">Weiter</button><button class="link" data-do="home">Zum Riff</button>`,
    { label: 'Level geschafft', actions: { next: advance, home: goHome } });
    Array.from($('card').querySelectorAll('.threeStars svg')).slice(0, stars).forEach((star, i) => later(0.28 * (i + 1), () => { star.setAttribute('class', 'lit'); sound.play('poke' + (5 + i * 2)); }));
  }
  function showStuck() {
    const session = save.session;
    openCard(`<canvas class="portrait" data-art="puffer:blink"></canvas><h3>Festgefahren</h3><p>Kein Zug bringt dich weiter. Kein Problem, such dir einen Ausweg aus:</p>
      <button class="big teal" data-do="undo">Zug zurück</button>${Session.canAddShelf(session) ? '<button class="big teal" data-do="shelf">Neue Bank</button>' : ''}
      <button class="big" data-do="restart">Von vorn</button>${session.restarts >= 2 ? '<button class="link" data-do="easier">Lieber etwas Leichteres</button>' : ''}`,
    { label: 'Festgefahren', actions: { undo: () => undo(), shelf: addShelf, restart, easier: swapLevel } });
  }
  function showPause() {
    if (phase !== 'playing' || explaining) return;
    paused = true;
    const resume = () => { paused = false; closeCard(); render(); };
    openCard(`<h3>Pause</h3>${toggles()}<button class="big" data-do="resume">Weiter</button><button class="big teal" data-do="swap">Anderes Level</button><button class="link" data-do="home">Zum Riff</button>`,
      { label: 'Pause', escape: resume, actions: { resume, swap: swapLevel, home: goHome } });
    wireToggles();
    render();
  }
  const TWIST = {
    sleepers: ['shell:blink', 'Schlafmuscheln', 'Manche Tiere schlafen noch in ihrer Muschel. Sie wachen auf, sobald sie ganz vorn sitzen oder ein Artgenosse direkt vor ihnen liegt.'],
    anemone: ['crab:happy', 'Anemonenbank', 'Hier darf nur der Stammgast auf der Plakette anlegen. Alle anderen müssen woandershin.'],
    bud: ['bud:blink', 'Korallenknospe', 'Diese Bank muss erst wachsen. Schick so viele Schwärme los, wie auf der Knospe steht, dann geht sie auf.'],
    full: ['octopus:blink', 'Volles Riff', 'Aufgepasst, hier gilt eine andere Regel: Fertige Schwärme schwimmen nicht davon. Sie schlafen auf ihrer Bank ein und belegen sie bis zum Schluss. Erst wenn alle sortiert sind, ziehen sie gemeinsam los.',
      'Fertige Schwärme bleiben diesmal liegen und belegen ihre Bank. Teil dir den Platz gut ein!'],
    nook: ['hermit:happy', 'Felsnische', 'Diese kurze Bank hat nur Platz für wenige Tiere. Ein ganzer Schwarm passt nicht hinein, aber zum Zwischenparken ist sie Gold wert.',
      'Die Felsnische ist kurz und nur zum Parken da.'],
    flow: ['turtle:happy', 'Strömungsbank', 'Hier zieht die Strömung alle hinaus: Tiere können diese Bank verlassen, aber niemand kann darauf landen. Die Pfeile zeigen sie dir.',
      'Von der Strömungsbank können Tiere nur weg, landen kann dort niemand.'],
    together: ['penguin:happy', 'Unzertrennlich', 'Aufgepasst, hier gilt eine andere Regel: Gleiche Tiere, die nebeneinander sitzen, halten zusammen. Sie ziehen nur um, wenn auf der neuen Bank Platz für alle ist. Die Herzen zeigen dir, wer zusammengehört.',
      'Gleiche Nachbarn ziehen diesmal nur gemeinsam um. Schau vorher, ob der Platz für alle reicht!'],
    lock: ['puffer:happy', 'Schlossbank', 'Diese Bank ist verschlossen. Das Tier auf dem Schloss verrät den Schlüssel: Sortiere alle seine Artgenossen fertig, dann geht sie auf.',
      'Die Schlossbank öffnet sich, sobald die abgebildete Art fertig sortiert ist.']
  };
  const specialsOf = session => session.level.twists.filter(t => core.SPECIALS.indexOf(t) >= 0);
  /** Diese Regeln gelten für das ganze Brett und sind ihm nicht anzusehen, darum werden sie jedes Mal angekündigt. */
  const ALWAYS = ['full', 'together'];

  /** Neues wird ausführlich erklärt, danach gibt es nur noch eine kurze Ankündigung. */
  function announce(twists) {
    const fresh = twists.filter(t => save.explained.indexOf(t) < 0), specials = twists.filter(t => core.SPECIALS.indexOf(t) >= 0);
    const cards = fresh.map(t => next => ruleCard(t, 'new', next));
    if (specials.length > 1) cards.push(next => doubleCard(specials, next));
    else specials.filter(t => ALWAYS.indexOf(t) >= 0 && fresh.indexOf(t) < 0).forEach(t => cards.push(next => ruleCard(t, 'again', next)));
    (function show() { const card = cards.shift(); if (card && phase === 'playing') card(show); })();
  }
  function ruleCard(twist, mode, next) {
    const info = TWIST[twist], again = mode === 'again';
    explainCard(`<p class="quiet">${mode === 'new' ? 'Neu im Riff' : again ? 'Sonderlevel' : 'So geht’s'}</p><canvas class="portrait" data-art="${info[0]}"></canvas><h3>${info[1]}</h3><p>${again ? info[3] : info[2]}</p>`,
      info[1], again ? 'Los geht’s' : 'Alles klar', () => { if (save.explained.indexOf(twist) < 0) save.explained.push(twist); if (next) next(); });
  }
  function doubleCard(twists, next) {
    explainCard(`<p class="quiet">Sonderlevel</p><h3>Doppelt knifflig</h3>${twists.map(t => `<div class="friend"><canvas data-art="${TWIST[t][0]}"></canvas><div><b>${TWIST[t][1]}</b><small>${TWIST[t][3]}</small></div></div>`).join('')}`,
      'Doppelt knifflig', 'Los geht’s', next);
  }
  function explainCard(html, label, button, after) {
    explaining = true;
    const done = () => { explaining = false; closeCard(); if (after) after(); store(); render(); };
    openCard(`${html}<button class="big" data-do="done">${button}</button>`, { label, escape: done, actions: { done } });
    render();
  }

  const toggles = () => `<label class="switch">Klänge<input type="checkbox" data-set="soundOn" ${save.soundOn ? 'checked' : ''}></label><label class="switch">Musik<input type="checkbox" data-set="musicOn" ${save.musicOn ? 'checked' : ''}></label>`;
  function wireToggles() {
    $('card').querySelectorAll('[data-set]').forEach(input => {
      input.onchange = () => { save[input.dataset.set] = input.checked; if (input.dataset.set === 'musicOn') sound.music(); store(); };
    });
  }

  // ---------------------------------------------------------------- Album und Logbuch
  const head = title => `<div class="head"><h3>${title}</h3><button data-do="close">Fertig</button></div>`;
  function showAlbum() {
    const known = friends().length;
    openCard(head('Die Bande') + '<div class="album">' + art.SPECIES.map((s, i) => i < known
      ? `<div style="background:${art.alpha(s.color, 0.24)}"><canvas data-art="${s.key}:happy"></canvas><h4>${s.name}</h4><small>${s.kind}</small><p>${s.fact}</p><p class="count">${save.schools[i]} ${save.schools[i] === 1 ? 'Schwarm' : 'Schwärme'}</p></div>`
      : `<div class="unknown" style="background:rgba(23,40,74,.06)"><canvas data-art="${s.key}:happy"></canvas><h4>Noch unterwegs</h4></div>`).join('') + '</div>',
    { wide: true, label: 'Die Bande', escape: closeCard, actions: { close: closeCard } });
  }

  const CHALLENGES = {
    cozy: ['Gemütlich', 'Zum Entspannen: Die meisten Level gehen dir leicht von der Hand.'],
    balanced: ['Ausgewogen', 'Mal ruhig, mal stürmisch: meist gut machbar, ab und zu eine harte Nuss.'],
    tricky: ['Knifflig', 'Für Tüftler: Viele Level verlangen genaues Vorausplanen.']
  };
  function showLog() {
    const records = save.player.history.slice(-40), standalone = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
    openCard(`${head('Logbuch')}<div class="log">
      <section><h4>So fordernd soll es sein</h4><div class="choice">${Object.keys(CHALLENGES).map(key => `<button data-do="choose" data-key="${key}" aria-pressed="${save.player.challenge === key}">${CHALLENGES[key][0]}</button>`).join('')}</div><p id="choiceText">${CHALLENGES[save.player.challenge][1]}</p></section>
      <section><h4>Dein Verlauf</h4>${records.length < 2 ? '<p>Nach zwei Leveln siehst du hier, wie das Riff mit dir mitwächst.</p>' : chart(records) + '<p>Nach jedem Level schätzt das Spiel dein Können neu: Umwege, Tipps und Neustarts zählen, Zeit nicht. Das nächste Level wird dazu passend gemischt.</p>'}</section>
      <section><h4>Ton</h4>${toggles()}</section>
      ${standalone ? '' : '<section><h4>Als App auf dem iPad</h4><p>Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Danach startet Riffbande ohne Browserleiste und läuft auch ohne Internet.</p></section>'}
      <section><h4>Spielstand</h4><p>Er liegt nur in diesem Browser auf diesem Gerät.</p><button class="link" data-do="reset">Neu anfangen</button></section></div>`,
    {
      wide: true, label: 'Logbuch', escape: closeCard,
      actions: {
        close: closeCard,
        choose: button => {
          save.player.challenge = button.dataset.key;
          upcoming = null;
          $('card').querySelectorAll('[data-key]').forEach(b => b.setAttribute('aria-pressed', b === button));
          $('choiceText').textContent = CHALLENGES[button.dataset.key][1];
          store();
        },
        reset: button => {
          if (!button.dataset.sure) { button.dataset.sure = '1'; button.textContent = 'Wirklich? Level, Sterne und Album gehen verloren. Noch einmal tippen.'; return; }
          const old = save;
          save = freshSave(); save.soundOn = old.soundOn; save.musicOn = old.musicOn; save.player.challenge = old.player.challenge;
          upcoming = null;
          goHome();
        }
      }
    });
    wireToggles();
    if (records.length > 1) wireChart(records);
  }

  const PLOT = { w: 720, h: 270, left: 34, right: 14, top: 12, bottom: 42 };
  const plotX = (records, i) => PLOT.left + (PLOT.w - PLOT.left - PLOT.right) * i / (records.length - 1);
  const plotY = value => PLOT.h - PLOT.bottom - (PLOT.h - PLOT.top - PLOT.bottom) * value / 10;
  function chart(records) {
    const every = Math.ceil(records.length / 8);
    const grid = [0, 2, 4, 6, 8, 10].map(v => `<line x1="${PLOT.left}" x2="${PLOT.w - PLOT.right}" y1="${plotY(v)}" y2="${plotY(v)}" stroke="#17284a" stroke-opacity=".13"/><text x="${PLOT.left - 10}" y="${plotY(v) + 5}" text-anchor="end">${v}</text>`).join('');
    const labels = records.map((r, i) => i % every ? '' : `<text x="${plotX(records, i)}" y="${PLOT.h - 20}" text-anchor="middle">${r.number}</text>`).join('');
    const line = records.map((r, i) => `${i ? 'L' : 'M'}${plotX(records, i).toFixed(1)} ${plotY(r.skill).toFixed(1)}`).join('');
    const dots = records.map((r, i) => `<circle cx="${plotX(records, i).toFixed(1)}" cy="${plotY(Math.min(10, r.difficulty)).toFixed(1)}" r="5" fill="#e2553f" stroke="#fffaf0" stroke-width="2"/>`).join('');
    return `<div class="legend"><span><i></i>Dein Können</span><span><i></i>Schwierigkeit des Levels</span></div>
      <div class="plot" id="plot"><svg viewBox="0 0 ${PLOT.w} ${PLOT.h}" role="img" aria-label="Verlauf von Können und Schwierigkeit über ${records.length} Level" font-size="15" fill="#17284a">${grid}${labels}
      <text x="${(PLOT.w + PLOT.left) / 2}" y="${PLOT.h - 2}" text-anchor="middle">Level</text>
      <path d="${line}" fill="none" stroke="#1f6fc4" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${dots}<line id="cross" y1="${PLOT.top}" y2="${PLOT.h - PLOT.bottom}" stroke="#17284a" stroke-opacity="0"/></svg><div class="tip" id="tip" hidden></div></div>
      <details><summary>Als Tabelle</summary><table><tr><th>Level</th><th>Können</th><th>Schwierigkeit</th><th>Sterne</th></tr>${records.slice().reverse().map(r => `<tr><td>${r.number}</td><td>${number(r.skill)}</td><td>${number(r.difficulty)}</td><td>${r.stars}</td></tr>`).join('')}</table></details>`;
  }
  function wireChart(records) {
    const plot = $('plot'), tip = $('tip'), cross = $('cross');
    const show = clientX => {
      const box = plot.getBoundingClientRect(), x = (clientX - box.left) / box.width * PLOT.w;
      const i = Math.min(records.length - 1, Math.max(0, Math.round((x - PLOT.left) / (PLOT.w - PLOT.left - PLOT.right) * (records.length - 1)))), r = records[i];
      const at = plotX(records, i) / PLOT.w;
      cross.setAttribute('x1', plotX(records, i)); cross.setAttribute('x2', plotX(records, i)); cross.setAttribute('stroke-opacity', 0.35);
      tip.innerHTML = `<b>Level ${r.number}</b><br>Können ${number(r.skill)}<br>Schwierigkeit ${number(r.difficulty)}`;
      tip.hidden = false;
      tip.style.left = at < 0.5 ? `calc(${at * 100}% + 12px)` : 'auto'; tip.style.right = at < 0.5 ? 'auto' : `calc(${(1 - at) * 100}% + 12px)`;
    };
    const hide = () => { tip.hidden = true; cross.setAttribute('stroke-opacity', 0); };
    plot.addEventListener('mousemove', event => show(event.clientX));
    plot.addEventListener('mouseleave', hide);
    ['touchstart', 'touchmove'].forEach(type => plot.addEventListener(type, event => show(event.touches[0].clientX), { passive: true }));
  }

  // ---------------------------------------------------------------- Start
  $('logo').innerHTML = Array.from('Riffbande').map((letter, i) => `<span aria-hidden="true" style="animation-delay:${(-i * 0.36).toFixed(2)}s">${letter}</span>`).join('');
  $('play').onclick = () => { sound.play('hint'); enterGame(); };
  $('openAlbum').onclick = () => { sound.play('tap'); showAlbum(); };
  $('openLog').onclick = () => { sound.play('tap'); showLog(); };
  $('pause').onclick = () => { sound.play('tap'); showPause(); };
  $('restart').onclick = restart;
  $('undo').onclick = () => undo();
  $('hint').onclick = hint;
  $('shelf').onclick = addShelf;
  $('whirl').onclick = whirl;
  stage.home.onPoke = species => sound.play('poke' + species);
  $('sea').addEventListener('mousedown', event => { if (phase === 'home') stage.home.poke(event.clientX, event.clientY); });
  $('sea').addEventListener('touchstart', event => { if (phase === 'home') stage.home.poke(event.touches[0].clientX, event.touches[0].clientY); }, { passive: true });
  document.addEventListener('contextmenu', event => event.preventDefault());

  goHome();
  art.warmUp();
  if (query.has('play')) enterGame();
  if (query.get('open') === 'album') showAlbum();
  if (query.get('open') === 'log') showLog();
  if (local) window.riffTest = { get state() { return { phase, selected, save, guide, lostMoves }; }, tap, undo, hint, addShelf, whirl, restart, advance, scene, stage, swapLevel, sound };
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();

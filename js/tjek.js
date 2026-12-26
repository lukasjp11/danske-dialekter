(function () {
  'use strict';

  const CLIPS = window.PHRASES.filter((p) => p.tjek);
  const app = document.getElementById('app');
  const sound = new Audio();
  let playing = -1;

  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  function warning() {
    app.innerHTML = `<h1>Tjek klippene</h1>
      <p>Siden viser svarene på ${CLIPS.length} klip. Skal du selv spille med, så luk den igen.</p>
      <button type="button" class="main" data-action="show">Jeg spiller ikke med. Vis klippene</button>`;
  }

  function list() {
    app.innerHTML = `<h1>Tjek klippene</h1>
      <p>Hør hvert klip. Det er godt, når:</p>
      <ul><li>man kan høre stemmen tydeligt</li><li>sætningen bliver sagt i klippet</li><li>klippet ikke nævner stedet eller en by i nærheden</li><li>det ikke starter eller slutter midt i et ord</li></ul>
      <ol>${CLIPS.map((p, i) => `<li>
        <button type="button" class="play" data-action="play" data-n="${i}">Afspil klip ${i + 1}</button>
        <p class="dialect">${esc(p.tekst)}</p><p>${esc(p.dansk)}</p><p class="place">${esc(p.sted)}</p>
        <fieldset><legend class="hidden">Klip ${i + 1}</legend>
          <label><input type="radio" name="k${i}" value="god"> Godt</label>
          <label><input type="radio" name="k${i}" value="ikke god"> Ikke godt</label></fieldset>
        <label class="note">Hvad er galt? Skriv ikke stedet.<input type="text" name="n${i}"></label>
      </li>`).join('')}</ol>
      <h2>Send svaret</h2>
      <p>Teksten røber ingen svar, så den kan sendes til en, der skal spille.</p>
      <textarea readonly rows="${CLIPS.length + 1}" aria-label="Svaret"></textarea>
      <button type="button" class="main" data-action="copy">Kopiér svaret</button><span role="status"></span>`;
    write();
  }

  function write() {
    const value = (name) => (app.querySelector(`[name="${name}"]:checked`) || {}).value;
    app.querySelector('textarea').value = CLIPS.map((_, i) => {
      const note = app.querySelector(`[name="n${i}"]`).value.trim();
      return `Klip ${i + 1}: ${value(`k${i}`) || 'ikke hørt'}${note ? ` - ${note}` : ''}`;
    }).join('\n');
  }

  function stop() {
    sound.pause();
    playing = -1;
    label();
  }

  function label() {
    app.querySelectorAll('.play').forEach((el, i) => { el.textContent = i === playing ? `Stop klip ${i + 1}` : `Afspil klip ${i + 1}`; });
  }

  const actions = {
    show: list,
    play(el) {
      const n = Number(el.dataset.n);
      if (n === playing) return stop();
      playing = n;
      sound.pause();
      label();
      window.Sound.load(sound, CLIPS[n].id).then(() => {
        if (playing !== n) return;
        sound.currentTime = CLIPS[n].klip.fra;
        sound.play().catch(stop);
      });
    },
    copy() {
      const area = app.querySelector('textarea'), status = app.querySelector('[role=status]');
      area.select();
      navigator.clipboard.writeText(area.value).then(() => { status.textContent = 'Kopieret'; }, () => { status.textContent = 'Kopiér teksten selv'; });
    }
  };

  (function follow() {
    if (playing >= 0 && !sound.paused && (sound.ended || sound.currentTime >= CLIPS[playing].klip.til)) stop();
    requestAnimationFrame(follow);
  })();

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) actions[el.dataset.action](el);
  });
  document.addEventListener('input', write);

  if (CLIPS.length) warning();
  else app.innerHTML = '<h1>Tjek klippene</h1><p>Alle klip er tjekket.</p>';
})();

(function () {
  'use strict';

  const ready = new Map();

  /*
   * The whole file, as an address in the memory of the browser. Cloudflare does not send a part of a file.
   * Then a browser plays from the start of the recording and not from the start of the clip, and Safari plays no video.
   */
  function source(file) {
    if (location.protocol === 'file:') return Promise.resolve(file);
    if (!ready.has(file)) {
      ready.set(file, fetch(file).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status)))).then((b) => URL.createObjectURL(b)));
      ready.get(file).catch(() => ready.delete(file));
    }
    return ready.get(file);
  }

  const recording = (id) => `lyd/${id}.m4a`;

  /* Puts the recording in the player. It does nothing when a different recording has come after it. */
  async function load(audio, id) {
    audio.dataset.id = id;
    let address;
    try { address = await source(recording(id)); } catch { address = recording(id); }
    if (audio.dataset.id === id && audio.getAttribute('src') !== address) audio.src = address;
  }

  window.Sound = { load, prepare: (id) => source(recording(id)).catch(() => {}), source };
})();

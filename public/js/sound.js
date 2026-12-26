(function () {
  'use strict';

  const ready = new Map();

  /*
   * The whole recording, as an address in the memory of the browser. Cloudflare does not send a part of a file,
   * and then a browser plays from the start of the recording and not from the start of the clip.
   */
  function source(id) {
    const file = `lyd/${id}.m4a`;
    if (location.protocol === 'file:') return Promise.resolve(file);
    if (!ready.has(id)) {
      ready.set(id, fetch(file).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status)))).then((b) => URL.createObjectURL(b)));
      ready.get(id).catch(() => ready.delete(id));
    }
    return ready.get(id);
  }

  /* Puts the recording in the player. It does nothing when a different recording has come after it. */
  async function load(audio, id) {
    audio.dataset.id = id;
    let address;
    try { address = await source(id); } catch { address = `lyd/${id}.m4a`; }
    if (audio.dataset.id === id && audio.getAttribute('src') !== address) audio.src = address;
  }

  window.Sound = { load, prepare: (id) => source(id).catch(() => {}) };
})();

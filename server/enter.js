/* Sends a phone or a TV to its room. The Worker and the Pages site use this code for the same rooms. */
export async function enter(request, env) {
  const url = new URL(request.url);
  const code = /^\/rum\/([A-Z]{4})$/.exec(url.pathname)?.[1];
  if (!code) return new Response('Not found', { status: 404 });
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('A room needs a WebSocket', { status: 426 });
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) return new Response('Wrong origin', { status: 403 });
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
}

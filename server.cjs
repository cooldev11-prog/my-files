const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const page = fs.readFileSync(path.join(__dirname, 'index.html'));
const rooms = new Map();
const tickets = new Map();
const presence = new Map();
const PRESENCE_TTL = 75000;
const clubs = ['anfield','city','manchester','lionheart','birds','bees','giants'];
const id = () => crypto.randomBytes(16).toString('hex');
const profile = p => ({
  name: String(p?.name || 'Player').trim().slice(0, 16) || 'Player',
  tone: p?.tone === 'black' ? 'black' : 'white',
  tape: p?.tape === true,
  club: clubs.includes(p?.club) ? p.club : 'anfield',
  hair: Number.isInteger(p?.hair) && p.hair >= 0 && p.hair < 40 ? p.hair : 0,
  boot: typeof p?.boot === 'string' && /^#[0-9a-f]{6}$/i.test(p.boot) ? p.boot : '#eff7ff',
  kit: Number.isInteger(p?.kit) && p.kit >= 0 && p.kit <= 99 ? p.kit : 10
});
function route(pathname, data) {
  const now = Date.now();
  if (pathname === '/api/presence') {
    for (const [key, seen] of presence) if (now - seen > PRESENCE_TTL) presence.delete(key);
    if (typeof data.browserId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(data.browserId))
      return [400, { error: 'Invalid browser session.' }];
    presence.set(data.browserId, now);
    return [200, { online: presence.size }];
  }
  for (const [code, room] of rooms) if (now - room.updated > 120000) rooms.delete(code);
  for (const [key, t] of tickets) if (now - t.seen > (t.result ? 60000 : 20000)) tickets.delete(key);
  if (pathname === '/api/queue') {
    const key = id(), player = profile(data.profile);
    const waiting = [...tickets.values()].find(t => !t.result);
    const ticket = { player, seen: now, result: null };
    if (waiting) {
      let code;
      do { code = id().slice(0, 6).toUpperCase(); } while (rooms.has(code));
      const room = { host: id(), guest: id(), hostProfile: waiting.player, guestProfile: player,
        hostSeen: now, guestSeen: now, updated: now, input: null, snapshot: null };
      rooms.set(code, room);
      waiting.result = { role: 'host', code, token: room.host, peer: player };
      ticket.result = { role: 'guest', code, token: room.guest, peer: waiting.player };
      waiting.seen = now;
    }
    tickets.set(key, ticket);
    return [200, { ticket: key }];
  }
  if (pathname === '/api/queue-status' || pathname === '/api/queue-cancel') {
    const t = tickets.get(data.ticket);
    if (!t) return [404, { error: 'Queue expired. Please queue again.' }];
    if (pathname === '/api/queue-cancel') {
      if (t.result) rooms.delete(t.result.code);
      tickets.delete(data.ticket);
      return [200, { ok: true }];
    }
    t.seen = now;
    if (t.result) { tickets.delete(data.ticket); return [200, { match: t.result }]; }
    return [200, { match: null }];
  }
  if (pathname === '/api/create') {
    let code;
    do { code = id().slice(0, 6).toUpperCase(); } while (rooms.has(code));
    const room = { host: id(), guest: '', hostProfile: profile(data.profile),
      guestProfile: null, hostSeen: now, guestSeen: now, updated: now, input: null, snapshot: null };
    rooms.set(code, room);
    return [200, { code, token: room.host }];
  }
  const code = String(data.code || '').toUpperCase(), room = rooms.get(code);
  if (!room) return [404, { error: 'Room not found.' }];
  if (pathname === '/api/join') {
    if (room.guest) return [400, { error: 'Room is full.' }];
    room.guest = id(); room.guestProfile = profile(data.profile);
    room.guestSeen = room.updated = now;
    return [200, { code, token: room.guest, peer: room.hostProfile }];
  }
  const host = data.token === room.host, guest = !!room.guest && data.token === room.guest;
  if (!host && !guest) return [400, { error: 'Invalid room session.' }];
  if (pathname === '/api/leave') { rooms.delete(code); return [200, { ok: true }]; }
  if (pathname !== '/api/sync') return [404, { error: 'Unknown request.' }];
  room.updated = now;
  if (host) {
    room.hostSeen = now;
    if (data.snapshot) room.snapshot = data.snapshot;
    if (data.profile) room.hostProfile = profile(data.profile);
    return [200, { connected: !!room.guest && now - room.guestSeen < 15000,
      peer: room.guestProfile, input: room.input }];
  }
  room.guestSeen = now;
  if (data.input) room.input = data.input;
  if (data.profile) room.guestProfile = profile(data.profile);
  return [200, { connected: now - room.hostSeen < 15000,
    peer: room.hostProfile, snapshot: room.snapshot }];
}
const server = http.createServer((req, res) => {
  const pathname = (req.url || '/').split('?')[0];
  const send = (status, value) => {
    const body = Buffer.from(JSON.stringify(value));
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
  };
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(page); return;
  }
  if (req.method !== 'POST' || !pathname.startsWith('/api/')) {
    send(404, { error: 'Not found.' }); return;
  }
  let size = 0, chunks = [], tooLarge = false;
  req.on('data', chunk => {
    size += chunk.length;
    if (size > 300000) { tooLarge = true; chunks = []; }
    else if (!tooLarge) chunks.push(chunk);
  });
  req.on('end', () => {
    if (tooLarge) { send(400, { error: 'Request too large.' }); return; }
    try {
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const [status, value] = route(pathname, data);
      send(status, value);
    } catch { send(400, { error: 'Invalid request.' }); }
  });
});
server.listen(Number(process.env.PORT || 8765), '0.0.0.0', () => {
  console.log('Floppy Football is listening on port ' + (process.env.PORT || 8765));
});

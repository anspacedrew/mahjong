// Web server for private mahjong tables. Needs only Node, no packages.
// Browsers send choices with POST and hear about changes over one open event stream.
const http = require('http'), fs = require('fs'), path = require('path');
const { randomBytes, randomInt } = require('crypto');
const { Game } = require('./game.js');

const PORT = process.env.PORT || 3000;
const SPEED = +process.env.SPEED || 1; // tests set this above 1 to shorten every wait
const PACE = { normal: { turn: 30, call: 10 }, relaxed: { turn: 75, call: 25 } }; // seconds
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ', MAX_ROOMS = 500;
const rooms = new Map();

/* ---------- tables ---------- */
const now = () => Date.now();
const wait = s => s * 1000 / SPEED;
const newCode = () => { for (;;) { const c = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); if (!rooms.has(c)) return c; } };
const cleanName = n => (String(n ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16)) || 'Player';
const human = s => s && !s.bot;
const online = s => human(s) && s.streams.size > 0;
const newSeat = name => ({ token: randomBytes(18).toString('base64url'), name: cleanName(name), bot: false, streams: new Set(), away: false, missed: 0, ready: false, goneAt: now() });
// Whoever made the table is the host. If they drop out, the next person online can take over.
const hostOf = r => r.seats.includes(r.host) && online(r.host) ? r.host : r.seats.find(online) || r.seats.find(human);
const botSeat = n => ({ bot: true, name: 'Computer ' + n, streams: new Set() });

function viewFor(r, s) {
  const me = r.seats.indexOf(s), g = r.game, t = now();
  const v = { code: r.code, me, host: r.seats.indexOf(hostOf(r)), opts: r.opts, playing: !!g, seats: r.seats.map(x => x && { name: x.name, bot: x.bot, on: x.bot || online(x), away: !!x.away, ready: !!x.ready }) };
  if (g) {
    v.g = g.view(me);
    // Only say how long you have, or whoever's turn it is. A pending call stays private.
    const p = g.phase === 'act' ? g.turn : v.g.opt ? me : null;
    if (p !== null && r.due[p] && !isAuto(r.seats[p])) v.timer = { p, ms: Math.max(0, r.due[p] - t) };
  }
  return v;
}
const isAuto = s => s.bot || s.away || !online(s);
function push(r) { for (const s of r.seats) if (human(s)) { if (!s.streams.size) continue; const data = `data: ${JSON.stringify(viewFor(r, s))}\n\n`; for (const res of s.streams) res.write(data); } }

// Sets the clock for everyone who has a choice to make. With nobody connected, the game waits.
function arm(r) {
  clearTimeout(r.timer); const g = r.game;
  if (!g || !r.seats.some(online)) { r.due = {}; return; }
  if (r.tick !== g.tick) { r.tick = g.tick; r.due = {}; r.seats.forEach(s => { s.ready = false; }); }
  if (g.phase === 'over') return;
  if (g.phase === 'end') {
    // No clock while people read the scoring. Only look again once a dropped connection has had its minute.
    const gone = r.seats.filter(s => human(s) && !online(s) && !s.ready).map(s => s.goneAt + wait(GRACE) - now()).filter(ms => ms > 0);
    if (gone.length) r.timer = setTimeout(() => { nextIfReady(r); changed(r); }, Math.min(...gone) + 20);
    return;
  }
  const pend = g.pending(), pace = PACE[r.opts.pace];
  for (const p of pend) if (!r.due[p]) { const s = r.seats[p]; r.due[p] = now() + wait(s.bot || s.away ? 0.7 + Math.random() * 0.5 : !online(s) ? 5 : g.phase === 'act' ? pace.turn : pace.call); }
  const p = pend.reduce((a, b) => r.due[b] < r.due[a] ? b : a);
  r.timer = setTimeout(() => {
    const s = r.seats[p], auto = isAuto(s);
    if (!auto && g.phase === 'act' && ++s.missed > 1) s.away = true; // two missed turns in a row
    g.act(p, auto ? g.botChoice(p) : g.timeoutChoice(p)); delete r.due[p]; changed(r);
  }, Math.max(0, r.due[p] - now()));
}
function changed(r) { arm(r); push(r); }
function reset(r, s) { const p = r.seats.indexOf(s); delete r.due[p]; } // connection or away state changed: give that seat a fresh clock

function leave(r, s) {
  const i = r.seats.indexOf(s); if (i < 0) return;
  for (const res of s.streams) res.end(); s.streams.clear();
  r.seats[i] = r.game ? botSeat(i + 1) : null; delete r.due[i];
  if (!r.seats.some(human)) { clearTimeout(r.timer); rooms.delete(r.code); return; }
  if (r.game && r.game.phase === 'end') nextIfReady(r);
  changed(r);
}
// The next hand waits until everyone has confirmed the scoring. A locked phone gets a minute to come back before it stops counting.
const GRACE = 60;
const holding = s => human(s) && !s.ready && (online(s) ? !s.away : now() - s.goneAt < wait(GRACE));
function nextIfReady(r) { if (r.game.phase === 'end' && r.seats.some(s => s.ready) && !r.seats.some(holding)) r.game.next(); }

setInterval(() => {
  for (const r of rooms.values()) {
    if (!r.seats.some(online) && now() - r.seenAt > 15 * 60e3) { clearTimeout(r.timer); rooms.delete(r.code); continue; }
    if (!r.game) for (const s of r.seats) if (human(s) && !online(s) && now() - s.goneAt > 90e3) leave(r, s);
    for (const s of r.seats) if (s) for (const res of s.streams) res.write(': still here\n\n');
  }
}, 20e3).unref();

/* ---------- requests ---------- */
const hits = new Map(); setInterval(() => hits.clear(), 60e3).unref();
const tooMany = req => { const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress, n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > (+process.env.JOIN_LIMIT || 40); };
const fail = (status, error) => Object.assign(new Error(error), { status });
const room = code => { const r = rooms.get(String(code || '').toUpperCase()); if (!r) throw fail(404, 'No table has that code. It may have closed.'); return r; };
const member = b => { const r = room(b.code), s = r.seats.find(x => human(x) && x.token === b.token); if (!s) throw fail(403, 'You are not at this table any more.'); return [r, s]; };
const hostOnly = (r, s) => { if (hostOf(r) !== s) throw fail(403, 'Only the host can do that.'); };

const api = {
  create(b, req) {
    if (tooMany(req)) throw fail(429, 'Too many tries. Wait a minute.');
    if (rooms.size >= MAX_ROOMS) throw fail(503, 'The server is full. Try again later.');
    const s = newSeat(b.name), r = { code: newCode(), host: s, seats: [s, null, null, null], opts: { len: 1, pace: 'normal', jian: false }, game: null, due: {}, tick: -1, timer: null, seenAt: now() };
    rooms.set(r.code, r); return { code: r.code, token: s.token };
  },
  join(b, req) {
    if (tooMany(req)) throw fail(429, 'Too many tries. Wait a minute.');
    const r = room(b.code), i = r.seats.findIndex(x => !x || x.bot);
    if (i < 0) throw fail(409, 'That table already has four players.');
    const s = newSeat(b.name); r.seats[i] = s; delete r.due[i]; changed(r); return { code: r.code, token: s.token };
  },
  opts(b) {
    const [r, s] = member(b); hostOnly(r, s); if (r.game) throw fail(409, 'The game has started.');
    if (b.len === 1 || b.len === 4) r.opts.len = b.len; if (Object.hasOwn(PACE, b.pace)) r.opts.pace = b.pace; if (typeof b.jian === 'boolean') r.opts.jian = b.jian; push(r);
  },
  start(b) {
    const [r, s] = member(b); hostOnly(r, s); if (r.game && r.game.phase !== 'over') throw fail(409, 'The game has started.');
    const ps = r.seats.filter(human); let n = 1; while (ps.length < 4) ps.push(botSeat(n++));
    for (let i = 3; i > 0; i--) { const j = randomInt(i + 1); [ps[i], ps[j]] = [ps[j], ps[i]]; } // draw for seats
    ps.forEach(x => { x.missed = 0; x.away = false; }); r.seats = ps; r.due = {}; r.tick = -1; r.game = new Game(r.opts); changed(r);
  },
  lobby(b) { const [r, s] = member(b); hostOnly(r, s); if (!r.game || r.game.phase !== 'over') throw fail(409, 'The game is still going.'); clearTimeout(r.timer); r.game = null; r.seats = r.seats.map(x => x.bot ? null : x); push(r); },
  act(b) {
    const [r, s] = member(b), p = r.seats.indexOf(s); if (!r.game) throw fail(409, 'No game is running.');
    s.missed = 0; s.away = false;
    if (b.tick !== r.game.tick || !r.game.act(p, b.x)) { reset(r, s); changed(r); throw fail(409, 'Too late, play has moved on.'); }
    delete r.due[p]; changed(r);
  },
  ready(b) { const [r, s] = member(b); if (!r.game || r.game.phase !== 'end') return; s.ready = true; s.away = false; s.missed = 0; nextIfReady(r); changed(r); },
  back(b) { const [r, s] = member(b); s.away = false; s.missed = 0; reset(r, s); changed(r); },
  ping(b) { member(b); }, // open tables call this so a free host doesn't put the server to sleep mid-game
  leave(b) { const [r, s] = member(b); leave(r, s); },
};

function events(req, res, q) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
  let r, s; try { [r, s] = member({ code: q.get('code'), token: q.get('token') }); } catch (e) { res.end(`event: gone\ndata: ${JSON.stringify(e.message)}\n\n`); return; }
  const first = !online(s); s.streams.add(res); r.seenAt = now(); if (first) reset(r, s); changed(r);
  req.on('close', () => { s.streams.delete(res); if (!r.seats.includes(s) || s.streams.size) return; s.goneAt = r.seenAt = now(); reset(r, s); if (r.game && r.game.phase === 'end' && r.seats.some(online)) nextIfReady(r); changed(r); });
}

const FILES = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/rules.js': ['rules.js', 'text/javascript'], '/tiles.js': ['tiles.js', 'text/javascript'], '/scoring.js': ['scoring.js', 'text/javascript'], '/app.js': ['app.js', 'text/javascript'] };
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), json = (n, o) => { res.writeHead(n, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET' && u.pathname === '/health') return json(200, { ok: true });
  if (req.method === 'GET' && u.pathname === '/api/events') return events(req, res, u.searchParams);
  if (req.method === 'GET' && Object.hasOwn(FILES, u.pathname)) {
    const [f, type] = FILES[u.pathname];
    return fs.readFile(path.join(__dirname, 'public', f), (e, d) => { if (e) return json(500, { error: 'Missing file.' }); res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); res.end(d); });
  }
  const name = u.pathname.startsWith('/api/') ? u.pathname.slice(5) : '';
  if (req.method !== 'POST' || !Object.hasOwn(api, name)) return json(404, { error: 'Not found.' });
  let body = ''; req.setEncoding('utf8');
  req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); });
  req.on('end', () => {
    try { let b; try { b = JSON.parse(body || '{}'); } catch { throw fail(400, 'Bad request.'); } if (!b || typeof b !== 'object') throw fail(400, 'Bad request.'); json(200, api[name](b, req) || { ok: true }); }
    catch (e) { if (!e.status) console.error(e); json(e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server.' }); }
  });
});
server.listen(PORT, () => console.log('Mahjong is running on http://localhost:' + PORT));

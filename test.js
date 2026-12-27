// Plays many random games straight through the rules, then a full game over the network.
const assert = require('assert'), { spawn } = require('child_process');
const { Game, tilesOf } = require('./game.js'), { sum } = require('./public/rules.js');
const pick = a => a[Math.floor(Math.random() * a.length)];
const total = g => g.wall.length + sum(g.c.flat()) + g.fl.flat().length + g.riv.flat().length + sum(g.melds.flat().map(m => tilesOf(m).length));
const stats = {};
for (let n = 0; n < 60; n++) {
  const g = new Game({ len: n % 6 ? 1 : 4, jian: n % 2 === 0 });
  for (let steps = 0; g.phase !== 'over'; steps++) {
    assert(steps < 40000, 'game never ended'); assert.equal(total(g), 144); assert.equal(sum(g.sc), 0);
    if (g.phase === 'end') { const w = g.end.w; const k = !w ? 'draw' : w.h.rob ? 'rob' : w.from === null ? 'self' : 'discard'; stats[k] = (stats[k] || 0) + 1; g.next(); continue; }
    const p = pick(g.pending()), o = g.options(p);
    for (let q = 0; q < 4; q++) { // nobody is sent another player's hidden tiles
      const v = g.view(q); assert.equal(v.all, null); assert.deepEqual(v.mine, g.c[q]); if (g.turn !== q || g.phase !== 'act') assert.equal(v.drawn, null);
      v.melds.forEach((ms, s) => ms.forEach(m => { if (m.k === 'an' && s !== q) assert.equal(m.t, null); })); if (!g.pending().includes(q)) assert.equal(v.opt, null); assert(!('wall' in v) && !('c' in v) && !('offers' in v));
    }
    assert.equal(g.act(p, { a: 'discard', t: 99 }), false); assert.equal(g.act((p + 1) % 4, { a: 'nonsense' }), false);
    let x = g.botChoice(p);
    if (Math.random() < 0.2) x = g.phase === 'claim' ? pick([{ a: 'pass' }, o.pon && { a: 'pon' }, o.ming && { a: 'ming' }, o.chi.length && { a: 'chi', t: o.chi[0] }].filter(Boolean)) : o.kongs.length ? { a: 'kong', t: o.kongs[0] } : g.timeoutChoice(p);
    assert(g.act(p, x), 'legal move refused');
  }
}
console.log('Rules: 60 games finished, no tiles lost, no hidden tiles sent.', JSON.stringify(stats));

(async () => {
  const port = 3999, base = `http://localhost:${port}`, srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: port, SPEED: 100 }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.once('data', r));
  const post = async (p, b) => { const r = await fetch(base + '/api/' + p, { method: 'POST', body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
  const listen = (who, fn) => { const ac = new AbortController(); fetch(`${base}/api/events?code=${who.code}&token=${who.token}`, { signal: ac.signal }).then(async r => { let buf = ''; for await (const d of r.body) { buf += Buffer.from(d); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const m = buf.slice(0, i); buf = buf.slice(i + 2); if (m.startsWith('data: ')) fn(JSON.parse(m.slice(6))); } } }).catch(() => {}); return () => ac.abort(); };
  const until = async (f, what) => { for (let i = 0; i < 1500; i++) { if (f()) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('timed out: ' + what); };
  try {
    const a = await post('create', { name: '<b>Ann</b>' }), b = await post('join', { code: a.code.toLowerCase(), name: 'Ben' }); let va, vb;
    const offA = listen(a, v => { va = v; }); let offB = listen(b, v => { vb = v; }); await until(() => va && vb && vb.seats[0].on && va.seats[1].on, 'lobby');
    assert.equal((await post('start', b)).status, 403); assert.equal((await post('join', { code: 'ZZZZZ' })).status, 404); assert.equal((await post('act', { code: a.code, token: 'x' })).status, 403);
    await post('start', a); await until(() => va.g && vb.g, 'start'); assert.equal(va.seats.filter(s => s.bot).length, 2);
    assert.equal((await post('act', { ...a, tick: -5, x: { a: 'pass' } })).status, 409);
    offB(); await until(() => va.seats.some(s => s.name === 'Ben' && !s.on), 'offline'); offB = listen(b, v => { vb = v; }); await until(() => va.seats.every(s => s.on), 'rejoin');
    const c = await post('join', { code: a.code, name: 'Cat' }); assert.equal(c.status, 200); await until(() => va.seats.filter(s => s.bot).length === 1, 'late join');
    await post('leave', c); await until(() => va.seats.filter(s => s.bot).length === 2, 'leave');
    // Nobody touches anything: time limits and computer players must still finish the game.
    await until(() => { if (va.g.phase === 'end' && !va.seats[va.me].ready) { post('ready', a); post('ready', b); } return va.g.phase === 'over'; }, 'game over');
    await post('lobby', a); await until(() => !va.playing, 'back to lobby'); offA(); offB();
    console.log('Network: joining, reconnecting, late joining, leaving and time limits all work.');
  } finally { srv.kill(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

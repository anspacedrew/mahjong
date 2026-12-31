// One table of Taiwanese 16-tile mahjong. No networking and no timers in here:
// call act(seat, action) with a player's choice, and view(seat) for what that player may see.
const { randomInt } = require('crypto');
const { zero, sum, shanten, evalDiscards, score, range } = require('./public/rules.js');

const BASE = 100, PER = 20, RESERVE = 16;
const RANK = { hu: 3, ming: 2, pon: 2, chi: 1 };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const tilesOf = m => m.k === 'chi' ? [m.t, m.t + 1, m.t + 2] : Array(m.k === 'pon' ? 3 : 4).fill(m.t);

class Game {
  constructor({ len = 1, jian = false } = {}) {
    Object.assign(this, { len, jian, tick: 0, round: 0, dealer: randomInt(4), turns: 0, streak: 0, hand: 0, sc: [0, 0, 0, 0], wins: [0, 0, 0, 0] });
    this.deal();
  }

  /* ---------- dealing and drawing ---------- */
  deal() {
    const w = []; for (let i = 0; i < 136; i++) w.push(i >> 2); for (let i = 34; i < 42; i++) w.push(i);
    Object.assign(this, { wall: shuffle(w), c: range(0, 4).map(zero), melds: [[], [], [], []], fl: [[], [], [], []], riv: [[], [], [], []], end: null, offers: null, resp: null, last: null, rob: null, drawn: null, repl: false, hand: this.hand + 1 });
    for (let i = 0; i < 4; i++) { const p = (this.dealer + i) % 4; for (let k = 0; k < 16; k++) this.c[p][this.take(p, false)]++; }
    this.ev = { k: 'deal', p: this.dealer };
    this.begin(this.dealer, false);
  }
  // Flowers are set aside and replaced from the back of the wall.
  take(p, end) {
    this.repl = end;
    for (;;) {
      const t = end ? this.wall.pop() : this.wall.shift();
      if (t === undefined) return null;
      if (t < 34) return t;
      this.fl[p].push(t); end = this.repl = true;
    }
  }
  begin(p, repl) {
    if (!repl && this.wall.length <= RESERVE) return this.finish(null);
    const t = this.take(p, repl);
    if (t === null) return this.finish(null);
    this.c[p][t]++; this.setTurn(p, t);
  }
  setTurn(p, drawn) { Object.assign(this, { turn: p, drawn, phase: 'act', offers: null, resp: null, rob: null }); this.tick++; }

  /* ---------- what is allowed ---------- */
  seat(p) { return (p - this.dealer + 4) % 4; }
  canWin(p, t) { const c = this.c[p]; if (c[t] > 3) return false; c[t]++; const s = shanten(c, this.melds[p].length); c[t]--; return s < 0; }
  chis(p, t) { return t > 26 ? [] : [t - 2, t - 1, t].filter(a => a >= Math.floor(t / 9) * 9 && a % 9 < 7 && [a, a + 1, a + 2].every(x => x === t || this.c[p][x])); }
  kongs(p) { return this.drawn === null ? [] : range(0, 34).filter(t => this.c[p][t] === 4 || (this.c[p][t] && this.melds[p].some(m => m.k === 'pon' && m.t === t))); }
  pending() {
    if (this.phase === 'act') return [this.turn];
    if (this.phase === 'claim') return Object.keys(this.offers).map(Number).filter(p => !this.resp[p]);
    return [];
  }
  options(p) {
    if (!this.pending().includes(p)) return null;
    if (this.phase === 'claim') return this.offers[p];
    return { turn: true, hu: this.drawn !== null && shanten(this.c[p], this.melds[p].length) < 0, kongs: this.kongs(p) };
  }

  /* ---------- a player's choice. Returns false when it isn't legal ---------- */
  act(p, x) {
    const o = this.options(p);
    if (!o || !x) return false;
    if (this.phase === 'act') {
      if (x.a === 'hu' && o.hu) { this.win(p, this.drawn, true); return true; }
      if (x.a === 'kong' && o.kongs.includes(x.t)) { this.kong(p, x.t); return true; }
      if (x.a === 'discard' && Number.isInteger(x.t) && x.t >= 0 && x.t < 34 && this.c[p][x.t] > 0) { this.discard(p, x.t); return true; }
      return false;
    }
    const ok = x.a === 'pass' || (x.a === 'hu' && o.hu) || (x.a === 'pon' && o.pon) || (x.a === 'ming' && o.ming) || (x.a === 'chi' && o.chi && o.chi.includes(x.t));
    if (!ok) return false;
    this.resp[p] = { a: x.a, t: x.t };
    this.resolve();
    return true;
  }
  discard(p, t) {
    this.c[p][t]--; this.riv[p].push(t); this.last = { p, t }; this.drawn = null; this.ev = { k: 'discard', p, t };
    const offers = {};
    for (let i = 1; i < 4; i++) {
      const q = (p + i) % 4, n = this.c[q][t], o = { hu: this.canWin(q, t), pon: n > 1, ming: n > 2, chi: i === 1 ? this.chis(q, t) : [] };
      if (o.hu || o.pon || o.chi.length) offers[q] = o;
    }
    if (!Object.keys(offers).length) return this.begin((p + 1) % 4, false);
    Object.assign(this, { phase: 'claim', offers, resp: {} }); this.tick++;
  }
  // Winning beats pung and kong, which beat chow. Between two wins, the next player in turn takes it.
  resolve() {
    const from = this.rob ? this.rob.p : this.last.p, rank = (q, a) => (RANK[a] || 0) * 10 - (q - from + 4) % 4;
    let best = null;
    for (const [k, r] of Object.entries(this.resp)) { const q = +k; if (r.a !== 'pass' && (!best || rank(q, r.a) > best.n)) best = { q, r, n: rank(q, r.a) }; }
    for (const q of this.pending()) { const o = this.offers[q], top = rank(q, o.hu ? 'hu' : o.pon ? 'pon' : 'chi'); if (!best || top > best.n) return; }
    if (!best) return this.rob ? this.begin(from, true) : this.begin((from + 1) % 4, false);
    const { q, r } = best;
    if (r.a === 'hu') return this.win(q, (this.rob || this.last).t, false, from);
    const t = this.last.t, c = this.c[q];
    this.riv[from].pop(); this.last = null;
    if (r.a === 'chi') [r.t, r.t + 1, r.t + 2].filter(x => x !== t).forEach(x => c[x]--); else c[t] -= r.a === 'pon' ? 2 : 3;
    this.melds[q].push({ k: r.a, t: r.a === 'chi' ? r.t : t });
    this.ev = { k: r.a, p: q, t };
    if (r.a === 'ming') return this.begin(q, true);
    this.setTurn(q, null);
  }
  kong(p, t) {
    const c = this.c[p];
    if (c[t] === 4) { c[t] = 0; this.melds[p].push({ k: 'an', t }); this.ev = { k: 'an', p }; return this.begin(p, true); }
    c[t]--; this.melds[p].find(m => m.k === 'pon' && m.t === t).k = 'jia'; this.ev = { k: 'jia', p, t };
    const offers = {};
    for (let i = 1; i < 4; i++) { const q = (p + i) % 4; if (this.canWin(q, t)) offers[q] = { hu: true, pon: false, ming: false, chi: [] }; }
    if (!Object.keys(offers).length) return this.begin(p, true);
    Object.assign(this, { phase: 'claim', offers, resp: {}, rob: { p, t }, drawn: null }); this.tick++;
  }

  /* ---------- the end of a hand ---------- */
  win(p, t, self, from) {
    if (!self) {
      this.c[p][t]++;
      if (this.rob) this.melds[from].find(m => m.k === 'jia' && m.t === t).k = 'pon'; else this.riv[from].pop();
    }
    const h = { c: this.c[p].slice(), melds: this.melds[p], fl: this.fl[p], win: t, self, seat: this.seat(p), round: this.round, dealer: p === this.dealer, streak: this.streak, repl: self && this.repl, last: this.wall.length <= RESERVE, rob: !!this.rob };
    const r = score(h, this.jian);
    this.finish({ p, from: self ? null : from, h, tai: r.tai, it: r.it, head: r.d.head, sets: r.d.sets, sl: r.sl }); // sl: which set the winning tile finished, -1 for the pair
  }
  finish(w) {
    const pay = [0, 0, 0, 0], extra = 1 + 2 * this.streak;
    if (w) {
      for (const q of w.from === null ? [0, 1, 2, 3].filter(x => x !== w.p) : [w.from]) { const x = BASE + PER * (w.tai + (q === this.dealer ? extra : 0)); pay[q] -= x; pay[w.p] += x; }
      pay.forEach((x, i) => { this.sc[i] += x; }); this.wins[w.p]++;
    }
    const moves = w && w.p !== this.dealer;
    Object.assign(this, { phase: 'end', offers: null, resp: null, rob: null, last: null, drawn: null, end: { w, pay, extra, dealerPays: !!moves && (w.from === null || w.from === this.dealer), final: !!moves && this.turns + 1 >= this.len * 4 } });
    this.tick++;
  }
  next() {
    if (this.phase !== 'end') return;
    const { w, final } = this.end;
    if (!w || w.p === this.dealer) this.streak++;
    else {
      this.streak = 0; this.turns++;
      if (final) { this.phase = 'over'; this.tick++; return; }
      this.dealer = (this.dealer + 1) % 4; if (this.turns % 4 === 0) this.round++;
    }
    this.deal();
  }

  /* ---------- computer player: uses only what that seat can see ---------- */
  seen(p) {
    const v = this.c[p].slice(); this.riv.flat().forEach(t => v[t]++);
    this.melds.forEach((ms, q) => ms.forEach(m => { if (m.k !== 'an' || q === p) tilesOf(m).forEach(t => v[t]++); }));
    return v;
  }
  botChoice(p) {
    const o = this.options(p), c = this.c[p], m = this.melds[p].length;
    if (o.hu) return { a: 'hu' };
    const s = shanten(c, m);
    if (this.phase === 'claim') {
      const t = this.last.t, after = use => { use.forEach(x => c[x]--); const n = shanten(c, m + 1); use.forEach(x => c[x]++); return n; };
      if (o.pon && after([t, t]) < s) return { a: 'pon' };
      let best = null;
      for (const a of o.chi) { const n = after([a, a + 1, a + 2].filter(x => x !== t)); if (n < s && (!best || n < best.n)) best = { a, n }; }
      return best ? { a: 'chi', t: best.a } : { a: 'pass' };
    }
    for (const t of o.kongs) { const n = c[t] === 4 ? 4 : 1; c[t] -= n; const s2 = shanten(c, m + (n === 4 ? 1 : 0)); c[t] += n; if (s2 <= s) return { a: 'kong', t }; }
    const v = this.seen(p), e = evalDiscards(c, m, v), danger = this.melds.some((x, q) => q !== p && x.length > 2) || this.wall.length < 44;
    if (danger && e[0].s > 1) {
      const recent = this.riv.flatMap((r, q) => q === p ? [] : r.slice(-3));
      const risk = t => recent.includes(t) || v[t] > 3 ? 0 : t > 26 ? 4 - v[t] : v[t] > 2 ? 2 : t % 9 === 0 || t % 9 === 8 ? 3 : 5;
      e.sort((a, b) => risk(a.t) - risk(b.t) || a.s - b.s);
    }
    return { a: 'discard', t: e[0].t };
  }
  // When someone runs out of time: take a win if there is one, otherwise the least surprising choice.
  timeoutChoice(p) {
    const o = this.options(p);
    if (o.hu) return { a: 'hu' };
    if (this.phase === 'claim') return { a: 'pass' };
    return this.drawn !== null ? { a: 'discard', t: this.drawn } : this.botChoice(p);
  }

  /* ---------- what seat p is allowed to see ---------- */
  view(p) {
    const open = this.phase === 'end' || this.phase === 'over', o = this.options(p);
    return {
      tick: this.tick, len: this.len, jian: this.jian, round: this.round, dealer: this.dealer, turns: this.turns, streak: this.streak, hand: this.hand, sc: this.sc, wins: this.wins,
      phase: this.phase, turn: this.turn, left: Math.max(0, this.wall.length - RESERVE), fl: this.fl, riv: this.riv, last: this.last, ev: this.ev, end: this.end,
      count: this.c.map(sum), mine: this.c[p], all: open ? this.c : null, drawn: this.phase === 'act' && this.turn === p ? this.drawn : null,
      melds: this.melds.map((ms, q) => ms.map(m => m.k === 'an' && q !== p && !open ? { k: 'an', t: null } : m)),
      opt: o, on: o && this.phase === 'claim' ? (this.rob || this.last).t : null,
    };
  }
}
module.exports = { Game, tilesOf };

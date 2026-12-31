// The scoring screen after each hand: how the winning hand is built, why each pattern counts, and how tai become points.
const SHAPE = { pon: 'Pung 碰 pèng', chi: 'Chow 吃 chī', ming: 'Kong 槓 gàng', jia: 'Kong 槓 gàng', an: 'Concealed kong 暗槓 àn gàng' };
const names = a => a.map(nm).join(', ');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const setTiles = s => s.k === 'chi' ? [s.t, s.t + 1, s.t + 2] : s.k === 'p' ? [s.t, s.t, s.t] : mt(s);
const flowerNo = t => (t - 34) % 4;

// Everything the explanations need to know about a winning hand.
function readHand(w) {
  const h = w.h, me = w.p === V.me, called = h.melds.filter(m => m.k !== 'an'), all = [...h.melds, ...w.sets], trips = all.filter(s => s.k !== 'chi');
  const c = h.c.slice(); c[h.win]--; const finished = w.sl < 0 ? null : w.sets[w.sl];
  const hidden = [...h.melds.filter(m => m.k === 'an'), ...w.sets.filter((s, i) => s.k === 'p' && (h.self || i !== w.sl))];
  const used = [...all.map(s => s.t), w.head], suits = [...new Set(used.filter(t => t < 27).map(t => Math.floor(t / 9)))], honors = used.some(t => t > 26);
  return { h, me, who: nameOf(w.p), s: (you, they) => me ? you : they, called, all, trips, finished, hidden, suits, honors, waits: waits(c, h.melds.length), head: w.head };
}
const tripOf = (r, f) => r.trips.filter(s => f(s.t)).flatMap(setTiles);

// [why it counts in this hand, the tiles responsible]
function because(x, r) {
  const { h, who, s } = r, seat = `${WE[h.seat]} ${WINDS[h.seat]}`, wait = () => {
    if (!r.finished) return 'It was a pair wait (單吊 dān diào): the last tile only made the pair.';
    if (r.finished.k !== 'chi') return '';
    return h.win === r.finished.t + 1 ? 'It was a middle wait (嵌張 qiàn zhāng): the gap inside a sequence.' : 'It filled one end of a sequence, and nothing else would have worked.';
  };
  const f = {
    dealer: () => [`${who} ${s('were', 'was')} the dealer (莊家 zhuāng jiā). A win by the dealer is worth 1 extra tai.`],
    streak: () => [`${who} stayed dealer for ${plural(h.streak, 'extra hand')} in a row. Each one adds 2 tai.`],
    closedself: () => [`${who} called nothing from other players and also drew the winning tile. Together that is 3 tai, not 1 + 1.`, [h.win]],
    closed: () => [`${who} built the whole hand without calling chow, pung or an open kong.`],
    self: () => [`${who} drew the winning tile instead of taking a discard.`, [h.win]],
    single: () => [`Only one kind of tile could finish this hand: ${nm(h.win)}. ${wait()}`, [h.win]],
    round: () => [`This is the ${WE[h.round]} round, so a triplet of ${nm(27 + h.round)} counts for anyone.`, tripOf(r, t => t === 27 + h.round)],
    seat: () => [`${who} ${s('were', 'was')} sitting ${seat} this hand, so a triplet of that wind counts.`, tripOf(r, t => t === 27 + h.seat)],
    wind: () => [`Your table uses 見花見字 (jiàn huā jiàn zì), so every triplet of winds counts.`, tripOf(r, t => t > 26 && t < 31)],
    dragon: () => [`A triplet of any dragon counts, whoever holds it.`, tripOf(r, t => t > 30)],
    flower: () => h && V.g.jian ? ['Your table uses 見花見字 (jiàn huā jiàn zì), so every flower counts.', h.fl] : [`${who} sat ${seat}, which matches flowers numbered ${h.seat + 1}.`, h.fl.filter(t => flowerNo(t) === h.seat && ![0, 1, 2, 3].every(i => h.fl.includes((t < 38 ? 34 : 38) + i)))],
    flowerset: () => ['All four flowers of one set were collected.', [34, 38].filter(b => [0, 1, 2, 3].every(i => h.fl.includes(b + i))).flatMap(b => [b, b + 1, b + 2, b + 3])],
    eight: () => ['All eight flowers were collected.', h.fl],
    ping: () => ['Five sequences and a number pair, with no flowers or honors, won on a discard with a sequence that was open at both ends.'],
    begged: () => ['All five sets were called from other players, and the pair was finished on a discard.'],
    an3: () => [`Three triplets were made without calling.${h.self ? '' : ' A triplet finished by the winning discard would not count.'}`, r.hidden.flatMap(setTiles)],
    pung: () => ['Every set is a triplet or a kong. There are no sequences.'],
    half: () => [`Every tile is ${'萬筒條'[r.suits[0]]}, a wind or a dragon.`], full: () => [`Every tile is ${'萬筒條'[r.suits[0]]}.`], honors: () => ['Every tile is a wind or a dragon.'],
    small3: () => ['Two dragon triplets and a pair of the third.', [...tripOf(r, t => t > 30), r.head, r.head]], big3: () => ['Triplets of all three dragons.', tripOf(r, t => t > 30)],
    small4: () => ['Three wind triplets and a pair of the fourth.', [...tripOf(r, t => t > 26 && t < 31), r.head, r.head]], big4: () => ['Triplets of all four winds.', tripOf(r, t => t > 26 && t < 31)],
    repl: () => ['The winning tile was a replacement, drawn after a kong or a flower.', [h.win]],
    lastself: () => ['The winning tile was the last one that could be drawn.', [h.win]], lastdisc: () => ['It was won on the very last discard of the hand.', [h.win]],
    rob: () => [`Someone added ${nm(h.win)} to a pung to make a kong, and it was exactly the tile ${s('you', who)} needed.`, [h.win]],
  };
  f.an4 = f.an5 = () => [`${r.hidden.length} triplets were made without calling.`, r.hidden.flatMap(setTiles)];
  return f[x.id]();
}

// Common patterns this hand came close to, and what stopped them.
function almost(w, r) {
  const { h } = r, has = id => w.it.some(x => x.id === id), out = [], add = (id, why, tiles = []) => out.push([id, why, tiles]);
  if (r.called.length) add('closed', `${plural(r.called.length, 'set was', 'sets were')} called from other players.`);
  if (!h.self) add('self', 'The winning tile was someone’s discard.');
  if (!has('single') && !has('begged') && r.waits.length > 1) add('single', `${r.waits.length} different tiles could have won.`, r.waits);
  if (!has('ping') && !r.trips.length) {
    const no = [h.fl.length && 'there were flowers', r.honors && 'the pair is an honor', h.self && 'the winning tile was self-drawn'].filter(Boolean);
    add('ping', no.length ? `All five sets are sequences, but ${no.join(' and ')}.` : 'All five sets are sequences, but the last tile didn’t finish one that was open at both ends.');
  }
  if (!has('pung') && r.trips.length > 2) add('pung', `Only ${r.trips.length} of the 5 sets are triplets.`);
  if (!has('half') && !has('full') && r.suits.length === 2) add('half', `The hand mixes two suits, ${r.suits.map(s => '萬筒條'[s]).join(' and ')}.`);
  if (has('half')) add('full', 'The hand includes winds or dragons.');
  if (r.head > 30 && !has('small3')) add('dragon', 'Two are only a pair. It takes a triplet.', [r.head, r.head]);
  if (!V.g.jian) {
    const w2 = r.trips.map(s => s.t).filter(t => t > 26 && t < 31 && t !== 27 + h.round && t !== 27 + h.seat);
    if (w2.length && !has('small4') && !has('big4')) add('seat', `${names(w2)} was neither the round wind nor ${r.s('your', 'their')} seat wind.`, w2.flatMap(t => [t, t, t]));
    const set = b => [0, 1, 2, 3].every(i => h.fl.includes(b + i)), f2 = h.fl.filter(t => flowerNo(t) !== h.seat && !set(t < 38 ? 34 : 38));
    if (f2.length && !has('eight')) add('flower', `${f2.length === 1 ? 'This flower belongs' : 'These flowers belong'} to other seats. ${WE[h.seat]} matches number ${h.seat + 1}.`, f2);
  }
  return out;
}

const patName = (id, n = 1) => `${PM[id][1]} ${PM[id][2]}${n > 1 ? ' × ' + n : ''}`;
function groups(w, r) {
  const one = (label, tiles, mark) => { let left = mark; return `<figure><div class="tiles">${tiles.map(t => T(t, 'md ' + (left && t === r.h.win ? (left = false, 'new') : ''))).join('')}</div><figcaption>${label}</figcaption></figure>`; };
  return `<div class="groups">${r.h.melds.map(m => one(SHAPE[m.k] + (m.k === 'an' ? '' : ', called'), setTiles(m))).join('')}${w.sets.map((s, i) => one((s.k === 'chi' ? 'Sequence' : 'Triplet') + (i === w.sl ? ', finished by the win' : ', from hand'), setTiles(s), i === w.sl)).join('')}${one('Pair' + (w.sl < 0 ? ', finished by the win' : ''), [w.head, w.head], w.sl < 0)}${r.h.fl.length ? one('Flowers', r.h.fl) : ''}</div>`;
}
function vPoints(w) {
  const g = V.g, { pay, extra } = g.end, payers = [0, 1, 2, 3].filter(p => pay[p] < 0);
  return `<p>${w.from === null ? 'It was a self-draw, so all three other players pay.' : `It was won on a discard, so only the discarder pays. That was ${w.from === V.me ? 'you' : nameOf(w.from)}.`} Each payer owes a fixed base (底 dǐ) of 100, plus 20 for every tai.</p>
  ${payers.map(p => { const d = p === g.dealer ? extra : 0, n = w.tai + d; return `<div class="sum"><span><b>${nameOf(p)} ${p === V.me ? 'pay' : 'pays'}</b><br><span class="calc">100 + 20 × ${n} tai</span>${d ? `<br><span class="soft">${w.tai} for the hand, plus ${d} because ${p === V.me ? 'you are' : 'they are'} the dealer${g.streak ? ` (1, plus 2 × ${g.streak} for the dealer streak 連莊 lián zhuāng)` : ''}. The dealer wins more and loses more.</span>` : ''}</span><b class="big">${100 + 20 * n}</b></div>`; }).join('')}
  <div class="sum"><b>${nameOf(w.p)} ${w.p === V.me ? 'receive' : 'receives'}</b><b class="big gain">+${pay[w.p]}</b></div>`;
}
const vTotals = () => { const g = V.g; return `<div class="box"><h3>Scores after this hand</h3>${[0, 1, 2, 3].sort((a, b) => g.sc[b] - g.sc[a]).map(p => `<div class="sum"><span>${nameOf(p)}</span><span><span class="soft">${sign(g.sc[p] - g.end.pay[p])} → </span><b>${sign(g.sc[p])}</b></span></div>`).join('')}</div>`; };
const vHands = () => { const g = V.g; return `<details class="box" id="allhands"><summary>See everyone’s hand</summary>${[0, 1, 2, 3].map(p => `<div style="border-top:1px solid var(--line);padding:10px 0"><b>${nameOf(p)} · ${WINDS[wind(p)]}</b><div class="tiles" style="margin-top:6px">${g.melds[p].map(m => meld(m)).join('')}${small(list(g.all[p]))}</div></div>`).join('')}</details>`; };
const vList = () => `<details class="box" id="alltai"><summary>Look up every tai pattern</summary><div class="tai">${PAT.filter(p => V.g.jian ? !['round', 'seat', 'flowerset'].includes(p[0]) : p[0] !== 'wind').map(p => `<div><span class="big">${p[3]}</span><span><b>${p[1]} ${p[2]}</b><br>${p[0] === 'flower' && V.g.jian ? '1 tai for every flower (見花見字 jiàn huā jiàn zì).' : p[5]}</span></div>`).join('')}</div></details>`;
function vConfirm() {
  const people = V.seats.filter(s => !s.bot), mine = V.seats[V.me], left = people.filter(s => !s.ready && s.on && !s.away).map(s => esc(s.name)), done = people.filter(s => s.ready && s !== mine).map(s => esc(s.name));
  return `<div class="confirm">${mine.ready ? `<b>You’ve confirmed. ${left.length ? `Waiting for ${left.join(' and ')}.` : 'Waiting for a player to reconnect.'}</b>` : `${btn('ready', 'Confirm scoring', '', 1)}<span class="soft">${done.length ? `${done.join(' and ')} confirmed.` : people.length > 1 ? 'The next hand starts when everyone confirms.' : 'Starts the next hand.'}</span>`}</div>`;
}
function vScore() {
  const g = V.g, w = g.end.w;
  if (!w) return `<div class="score"><h2>Nobody won: a draw (流局 liú jú)</h2><p>The wall ran down to its last 16 tiles, which are never drawn. No points change hands, and ${nameOf(g.dealer) === 'You' ? 'you stay' : nameOf(g.dealer) + ' stays'} dealer. That adds to the dealer streak (連莊 lián zhuāng), so the next hand is worth more if the dealer wins or pays.</p>${vTotals()}${vHands()}${vList()}${vConfirm()}</div>`;
  const r = readHand(w), miss = almost(w, r);
  return `<div class="score"><h2>${r.who} ${r.s('win', 'wins')} ${w.from === null ? 'by self-draw' : w.from === V.me ? 'on your discard' : `on ${nameOf(w.from) === 'You' ? 'your' : nameOf(w.from) + '’s'} discard`}</h2>
  <div class="box"><h3>1. The winning hand</h3>${groups(w, r)}<p class="soft" style="margin:12px 0 0">Five sets and a pair. The outlined tile, ${nm(w.h.win)}, won it.</p></div>
  <div class="box"><h3>2. Count the tai (台 tái)</h3>${w.it.map(x => { const [t, tiles = []] = because(x, r); return `<div class="sum"><span><b>${patName(x.id, x.n)}</b><br>${t}${tiles.length ? `<span class="tiles" >${small(tiles)}</span>` : ''}</span><b class="big">${x.tai}</b></div>`; }).join('') || '<p>No patterns count, so the hand is worth 0 tai. It still wins the base payment.</p>'}<div class="sum total"><b>Total</b><b class="big">${w.tai} tai</b></div></div>
  <div class="box"><h3>3. Turn tai into points</h3>${vPoints(w)}</div>
  ${miss.length ? `<div class="box"><h3>Why other common patterns didn’t count</h3>${miss.map(([id, why, tiles]) => `<div class="sum"><span><b>${patName(id)}</b><br>${why}${tiles.length ? `<span class="tiles" >${small(tiles)}</span>` : ''}</span><span class="soft" style="flex:none">${PM[id][3]} tai</span></div>`).join('')}</div>` : ''}
  ${vTotals()}${vHands()}${vList()}${vConfirm()}</div>`;
}

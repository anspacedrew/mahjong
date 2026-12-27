// The browser side: draws whatever the server sends and posts the player's choices back.
const $ = i => document.getElementById(i);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const WINDS = '東南西北', PLACE = ['You', 'Right 下家', 'Across 對家', 'Left 上家'];
let V = null, me = null, src = null, clockEnd = 0, error = '', hintsOn = store.get('mj:hint') !== '0', best = null, down = false, shownDraw = -1;

const btn = (a, label, v = '', go) => `<button class="btn ${go ? 'go' : ''}" data-a="${a}" data-v="${v}">${label}</button>`;
const sign = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
const away = s => s < 0 ? 'complete' : s === 0 ? 'ready (聽牌)' : s === 1 ? '1 tile from ready' : s + ' tiles from ready';
const toast = t => { $('toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => { $('toast').textContent = ''; }, 3500); };

/* ---------- talking to the server ---------- */
async function post(path, body) {
  let r; try { r = await fetch('/api/' + path, { method: 'POST', body: JSON.stringify(body) }); } catch { throw new Error('Can’t reach the server. Check your connection.'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'The server had a problem. Try again.'); return d;
}
const send = (path, extra = {}) => post(path, { ...me, ...extra }).catch(e => toast(e.message));
function sit(d) { me = { code: d.code, token: d.token }; store.set('mj:' + d.code, d.token); error = ''; if (location.hash.slice(1) !== d.code) history.replaceState(null, '', '#' + d.code); connect(); }
function connect() {
  if (src) src.close();
  src = new EventSource(`/api/events?code=${me.code}&token=${encodeURIComponent(me.token)}`);
  src.onmessage = e => { down = false; const old = V; V = JSON.parse(e.data); if (!old || !old.g || !V.g || old.g.tick !== V.g.tick) best = null; clockEnd = V.timer ? Date.now() + V.timer.ms : 0; render(); };
  src.addEventListener('gone', e => { store.set('mj:' + me.code, null); quit(JSON.parse(e.data)); });
  src.onerror = () => { if (!src) return; if (!down) { down = true; if (V) render(); } if (src.readyState === 2) setTimeout(() => { if (me && src && src.readyState === 2) connect(); }, 3000); };
}
function quit(msg = '') { if (src) src.close(); src = null; me = V = null; down = false; error = msg; render(); }

/* ---------- screens ---------- */
function vHome() {
  const code = location.hash.slice(1).replace(/[^a-z]/gi, '').slice(0, 5).toUpperCase(), name = esc(store.get('mj:name') || '');
  return `<div class="hero" aria-hidden="true">${[31, 32, 33].map(t => T(t)).join('')}</div><h2 style="text-align:center">Taiwanese 16-tile mahjong at a private table</h2>
  <p style="margin-inline:auto;text-align:center">Play with one to three friends. Computer players fill any empty seats.</p>${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
  <label class="field" style="max-width:420px;margin:20px auto 0">Your name<input id="name" maxlength="16" autocomplete="nickname" value="${name}"></label>
  <div class="home"><form class="box" id="join"><h3>Join a friend’s table</h3><label class="field">Table code<input id="code" class="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${code}"></label><button class="btn ${code ? 'go' : ''}">Join table</button></form>
  <form class="box" id="create"><h3>Start a new table</h3><p>You get a code and a link to send to your friends. You choose the settings before play starts.</p><button class="btn ${code ? '' : 'go'}">Make a table</button></form></div>`;
}
function vLobby() {
  const host = V.me === V.host, n = V.seats.filter(Boolean).length, o = V.opts, sel = (id, label, list) => `<label class="field">${label}<select id="${id}" ${host ? '' : 'disabled'}>${list.map(([v, l]) => `<option value="${v}" ${String(o[id]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  return `<h2>Your table is open</h2><p>Friends can open the link, or type this code on the home page.</p><div class="bigcode">${V.code}</div><div class="row" style="margin:12px 0">${btn('copy', 'Copy invite link', '', n < 2)}</div>
  <div class="home"><div class="box"><h3>${n} of 4 players here</h3><ul class="seats">${V.seats.map((s, i) => `<li>${s ? `<b>${esc(s.name)}${i === V.me ? ' (you)' : ''}</b><span class="soft">${i === V.host ? 'Host' : s.on ? '' : 'Reconnecting'}</span>` : '<span class="soft">Open seat, or a computer player</span>'}</li>`).join('')}</ul></div>
  <div class="box"><h3>Game settings</h3>${sel('len', 'Length', [[1, 'One round 一圈, at least 4 hands'], [4, 'Full game 一將, at least 16 hands']])}${sel('pace', 'Time limits', [['normal', 'Normal: 30 seconds a turn, 10 to call'], ['relaxed', 'Relaxed: 75 seconds a turn, 25 to call']])}${sel('jian', 'Flowers and winds', [['false', 'Only your own seat and round count'], ['true', 'Every one counts (見花見字)']])}</div></div>
  <div style="margin-top:16px">${host ? btn('start', n === 4 ? 'Start the game' : `Start with ${4 - n} computer player${n === 3 ? '' : 's'}`, '', n > 1) : `<p>Waiting for ${esc(V.seats[V.host].name)} to start.</p>`}</div>`;
}
const rel = p => (p - V.me + 4) % 4, nameOf = p => p === V.me ? 'You' : esc(V.seats[p].name), wind = p => (p - V.g.dealer + 4) % 4;
function said() {
  const e = V.g.ev, w = nameOf(e.p), t = e.t === undefined ? '' : nm(e.t);
  return { deal: `${w} deal${e.p === V.me ? '' : 's'}.`, discard: `${w} discarded ${t}.`, chi: `${w} called chow 吃 on ${t}.`, pon: `${w} called pung 碰 on ${t}.`, ming: `${w} called kong 槓 on ${t}.`, an: `${w} made a concealed kong 暗槓.`, jia: `${w} added ${t} to a pung, making a kong 加槓.` }[e.k];
}
const payLine = pay => pay.map((x, i) => x ? `${nameOf(i)} <b>${sign(x)}</b>` : '').filter(Boolean).join(' · ');
function vEnd() {
  const g = V.g, { w, pay, extra, dealerPays, final } = g.end, mine = V.seats[V.me];
  let h = ''; if (w) { const c = w.h.c.slice(); c[w.h.win]--; h = `<div class="hand">${w.h.melds.map(m => meld(m, '')).join('')}${list(c).map(t => T(t)).join('')}${T(w.h.win, 'gap new')}</div>`; }
  const wait = V.seats.filter(s => !s.bot && s.on && !s.ready && !s.away).map(s => esc(s.name));
  return `<div class="box" style="margin:0 0 16px"><h2>${w ? `${nameOf(w.p)} ${w.p === V.me ? 'win' : 'wins'} ${w.from === null ? 'by self-draw' : w.from === V.me ? 'on your discard' : `on ${nameOf(w.from)}’s discard`}, ${w.tai} tai` : 'The wall ran out: a draw (流局)'}</h2>
  ${w ? h + (w.h.fl.length ? `<div class="row" style="margin-bottom:12px"><span class="soft">Flowers</span>${small(w.h.fl)}</div>` : '') + (w.it.map(x => `<div class="sum"><span>${PM[x.id][1]} ${PM[x.id][2]}${x.n > 1 ? ' × ' + x.n : ''}</span><b>${x.tai}</b></div>`).join('') || '<p>No tai, so just the base payment.</p>') + `<p class="soft" style="margin-top:8px">Each payer owes 100 base plus 20 per tai.${dealerPays ? ` The dealer owes ${extra} extra tai.` : ''}</p><p>${payLine(pay)}</p>` : '<p>Nobody pays, and the dealer deals again.</p>'}
  <div class="row">${mine.ready ? `<b>Waiting for ${wait.join(', ') || 'the next hand'}</b>` : btn('ready', final ? 'See the final result' : 'Next hand', '', 1)}<span class="soft">Continues in <span class="clock" id="clock"></span></span></div></div>`;
}
function vOver() {
  const g = V.g, o = [0, 1, 2, 3].sort((a, b) => g.sc[b] - g.sc[a]), top = o.filter(p => g.sc[p] === g.sc[o[0]]);
  return `<h2>${top.length > 1 ? 'It’s a tie at the top' : `${nameOf(o[0])} ${o[0] === V.me ? 'win' : 'wins'} the game`}</h2><p>${g.hand} hands played.</p><div class="box">${o.map(p => `<div class="sum"><span><b>${nameOf(p)}</b><br><span class="soft">${g.wins[p]} hand${g.wins[p] === 1 ? '' : 's'} won</span></span><b class="big">${sign(g.sc[p])}</b></div>`).join('')}</div>
  <div style="margin-top:16px">${V.me === V.host ? btn('lobby', 'Back to the table for another game', '', 1) : `<p>${esc(V.seats[V.host].name)} can start another game.</p>`}</div>`;
}
function vTable() {
  const g = V.g, end = g.phase === 'end', o = g.opt, my = o && o.turn, at = r => (V.me + r) % 4, c = g.mine, m = g.melds[V.me].length;
  const who = p => `<b class="nm">${nameOf(p)} · ${WINDS[wind(p)]}</b>${p === g.dealer ? ` <b style="color:var(--gold)">莊${g.streak ? '連' + g.streak : ''}</b>` : ''} <span class="soft">${sign(g.sc[p])}</span>${V.seats[p].on ? V.seats[p].away ? ' <span class="soft">(away)</span>' : '' : ' <span class="soft">(offline)</span>'}`;
  const river = r => { const p = at(r); return `<div class="river r${r}" role="group" aria-label="${nameOf(p)} discards">${g.riv[p].map((t, i, a) => T(t, 'sm ' + (g.last && !g.rob && g.last.p === p && i === a.length - 1 ? 'new' : ''))).join('')}</div>`; };
  const foe = r => { const p = at(r); return `<section class="foe f${r} ${g.phase === 'act' && g.turn === p ? 'on' : ''}" title="${PLACE[r]}"><div>${who(p)}</div>${g.all ? `<div class="tiles open">${small(list(g.all[p]))}</div>` : `<div class="backs" role="img" aria-label="${g.count[p]} tiles in hand">${'<i></i>'.repeat(g.count[p])}</div>`}${g.melds[p].length ? `<div class="tiles">${g.melds[p].map(x => meld(x)).join('')}</div>` : ''}${g.fl[p].length ? `<div class="soft">花 ${g.fl[p].map(t => nm(t).slice(-1)).join('')}</div>` : ''}</section>`; };
  const hub = (r, area) => `<b style="grid-area:${area}" class="${g.phase === 'act' && g.turn === at(r) ? 'on' : ''}">${WINDS[wind(at(r))]}</b>`;
  let act = '';
  if (my) act = (o.hu ? btn('hu', 'Win 胡 (self-draw)', '', 1) : '') + o.kongs.map(t => btn('kong', 'Kong 槓 ' + nm(t), t)).join('') + (hintsOn ? btn('best', 'Show best discard') : '');
  else if (o) act = (o.hu ? btn('hu', 'Win 胡', '', 1) : '') + (o.ming ? btn('ming', 'Kong 槓') : '') + (o.pon ? btn('pon', 'Pung 碰') : '') + o.chi.map(a => btn('chi', 'Chow 吃 ' + [a, a + 1, a + 2].map(x => x % 9 + 1).join(''), a)).join('') + btn('pass', 'Pass') + `<span>on ${nm(g.on)}</span>`;
  let state = ''; if (hintsOn && !end) { const s = shanten(c, m); state = !my && s === 0 ? `Ready. Waiting on ${waits(c, m).map(nm).join(', ') || 'nothing'}.` : s < 0 ? 'Complete hand.' : `You are ${away(s)}.`; }
  const hand = list(c); let gap = -1; if (my && g.drawn !== null) { gap = hand.lastIndexOf(g.drawn); hand.push(hand.splice(gap, 1)[0]); gap = hand.length - 1; }
  const fresh = gap >= 0 && shownDraw !== g.tick; if (fresh) shownDraw = g.tick;
  const mt = V.timer && V.timer.p === V.me, turn = my ? (gap >= 0 ? `<b class="clock">You drew ${nm(g.drawn)}.</b> ` : '') + 'Tap a tile to discard.' : o ? 'You can call this tile.' : g.phase === 'act' ? `${nameOf(g.turn)} to play.` : '';
  return `<div class="top"><div><h2>${WE[g.round]} round ${WINDS[g.round]}圈, hand ${g.hand}</h2><span class="soft">Dealer turn ${g.turns + 1} of ${g.len * 4}</span></div></div>
  ${V.seats[V.me].away ? `<div class="box row" style="margin:0 0 12px"><b>A computer player is covering for you.</b>${btn('back', 'I’m back', '', 1)}</div>` : ''}${end ? vEnd() : ''}
  <div class="table">${foe(3)}${foe(2)}${foe(1)}<div class="mid">${river(2)}${river(3)}<div class="hub">${hub(2, 'n')}${hub(3, 'w')}${hub(1, 'o')}${hub(0, 's')}<div><span class="big">${g.left}</span><br>left</div></div>${river(1)}${river(0)}</div></div>
  <section class="me ${end ? '' : 'pin '}${o ? 'on' : ''}"><div>${who(V.me)}</div><p style="margin:6px 0 0"><b>${said()}</b> ${end ? '' : turn} ${V.timer && !end ? `<span class="clock" id="clock" ${mt ? '' : 'style="color:var(--soft)"'}></span>` : ''} <span class="soft">${state}</span></p>
  <div class="row act">${act}</div><div class="hand">${hand.map((t, i) => T(t, (i === gap ? `drew ${fresh ? 'in ' : ''}` : '') + (best && best.t === t ? 'best' : ''), 'discard', !my)).join('')}</div>
  ${m || g.fl[V.me].length ? `<div class="tiles">${g.melds[V.me].map(x => meld(x)).join('')}${g.fl[V.me].length ? `<span class="soft" style="align-self:center;margin:0 6px">Flowers</span>${small(g.fl[V.me])}` : ''}</div>` : ''}</section>`;
}
function render() {
  const f = document.activeElement, k = f && f.dataset && f.dataset.a ? [f.dataset.a, f.dataset.v] : null, id = f && f.id;
  const g = V && V.g;
  $('tools').innerHTML = V ? `${g ? `<label><input type="checkbox" id="hints" ${hintsOn ? 'checked' : ''}>Hints</label><span class="soft">Table ${V.code}</span>` : ''}${btn('leave', 'Leave')}` : '';
  $('main').innerHTML = (down && V ? '<p class="err" role="alert">Connection lost. Trying to reconnect.</p>' : '') + (!V ? me ? '<p>Connecting to the table.</p>' : vHome() : !V.playing ? vLobby() : g.phase === 'over' ? vOver() : vTable());
  document.title = g && g.opt ? '● Your move – Mahjong' : 'Mahjong with friends'; tick();
  const n = k ? document.querySelector(`[data-a="${k[0]}"][data-v="${k[1]}"]:not(:disabled)`) : id ? $(id) : null; if (n) n.focus({ preventScroll: true });
}
function tick() { const e = $('clock'); if (e) e.textContent = Math.max(0, Math.ceil((clockEnd - Date.now()) / 1000)) + 's'; }
setInterval(tick, 250); setInterval(() => { if (me && V) post('ping', me).catch(() => {}); }, 5 * 60e3);

/* ---------- clicks ---------- */
const play = (a, t) => send('act', { tick: V.g.tick, x: { a, t } });
let leaving = 0;
const A = {
  discard: v => play('discard', +v), chi: v => play('chi', +v), kong: v => play('kong', +v), hu: () => play('hu'), pon: () => play('pon'), ming: () => play('ming'), pass: () => play('pass'),
  best() { const g = V.g, vis = g.mine.slice(); g.riv.flat().forEach(t => vis[t]++); g.melds.flat().forEach(m => { if (m.t !== null) mt(m).forEach(t => vis[t]++); }); best = evalDiscards(g.mine, g.melds[V.me].length, vis)[0]; toast(`${nm(best.t)} leaves you ${away(best.s)}, with ${best.n} useful tiles.`); render(); },
  start: () => send('start'), ready: () => send('ready'), back: () => send('back'), lobby: () => send('lobby'),
  copy() { const l = location.origin + '/#' + V.code; navigator.clipboard ? navigator.clipboard.writeText(l).then(() => toast('Invite link copied.'), () => toast(l)) : toast(l); },
  async leave() { if (V.playing && V.g.phase !== 'over' && Date.now() - leaving > 4000) { leaving = Date.now(); toast('Leave the game? A computer player takes your seat. Press Leave again to confirm.'); return; } const m = me; store.set('mj:' + m.code, null); history.replaceState(null, '', location.pathname); quit(); post('leave', m).catch(() => {}); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v); });
document.addEventListener('change', e => { const i = e.target.id, v = e.target.value; if (i === 'hints') { hintsOn = e.target.checked; store.set('mj:hint', hintsOn ? '1' : '0'); render(); } if (i === 'len') send('opts', { len: +v }); if (i === 'pace') send('opts', { pace: v }); if (i === 'jian') send('opts', { jian: v === 'true' }); });
document.addEventListener('submit', async e => {
  e.preventDefault(); const name = $('name').value.trim(), code = $('code').value.trim().toUpperCase();
  const stop = (m, id) => { toast(m); $(id).focus(); };
  if (!name) return stop('Type your name first.', 'name'); if (e.target.id === 'join' && code.length !== 5) return stop('The table code has 5 letters.', 'code');
  store.set('mj:name', name);
  try { sit(await post(e.target.id, { name, code })); } catch (x) { toast(x.message); }
});
function arrive() { const code = location.hash.slice(1).toUpperCase(), token = store.get('mj:' + code); if (me && me.code === code) return; if (src) { src.close(); src = null; } me = V = null; if (code && token) { me = { code, token }; connect(); } render(); }
addEventListener('hashchange', arrive); arrive();

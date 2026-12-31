// The browser side: draws whatever the server sends and posts the player's choices back.
const $ = i => document.getElementById(i);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const WINDS = '東南西北', PLACE = ['You', 'Right 下家', 'Across 對家', 'Left 上家'];
let V = null, me = null, src = null, clockEnd = 0, error = '', hintsOn = store.get('mj:hint') !== '0', best = null, down = false, shownDraw = -1, picked = null, tickAt = 0;

const btn = (a, label, v = '', go) => `<button class="btn ${go ? 'go' : ''}" data-a="${a}" data-v="${v}">${label}</button>`;
const sign = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
const away = s => s < 0 ? 'complete' : s === 0 ? 'ready (聽牌 tīng pái)' : s === 1 ? '1 tile from ready' : s + ' tiles from ready';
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
  src.onmessage = e => { down = false; const old = V; V = JSON.parse(e.data); if (!old || !old.g || !V.g || old.g.tick !== V.g.tick) { best = picked = null; tickAt = Date.now(); } const moved = !!(V.g && (!old || !old.g || old.g.phase !== V.g.phase) && (V.g.phase === 'end' || (old && old.g && old.g.phase === 'end'))); clockEnd = V.timer ? Date.now() + V.timer.ms : 0; render(); if (moved) scrollTo(0, 0); };
  src.addEventListener('gone', e => { store.set('mj:' + me.code, null); quit(JSON.parse(e.data)); });
  src.onerror = () => { if (!src) return; if (!down) { down = true; if (V) render(); } if (src.readyState === 2) setTimeout(() => { if (me && src && src.readyState === 2) connect(); }, 3000); };
}
function quit(msg = '') { if (src) src.close(); src = null; me = V = null; down = false; error = msg; render(); }

/* ---------- screens ---------- */
function vHome() {
  const code = location.hash.slice(1).replace(/[^a-z]/gi, '').slice(0, 5).toUpperCase(), name = esc(store.get('mj:name') || '');
  return `${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}<div class="home"><div class="felt"><div class="hero" aria-hidden="true">${[31, 32, 33].map(t => T(t)).join('')}</div>
  <h2>Taiwanese mahjong at a private table</h2><p class="soft">Play with one to three friends. Computer players fill any empty seats.</p></div>
  <div class="forms"><label class="field">Your name<input id="name" maxlength="16" autocomplete="nickname" value="${name}"></label>
  <form id="join"><div class="join"><label class="field">Table code<input id="code" class="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${code}"></label><button class="btn ${code ? 'go' : ''}">Join table</button></div></form>
  <form id="create"><p class="soft">No code yet? Make a table and send the link to your friends.</p><button class="btn ${code ? '' : 'go'}">Make a table</button></form></div></div>`;
}
function vLobby() {
  const host = V.me === V.host, n = V.seats.filter(Boolean).length, o = V.opts, sel = (id, label, list) => `<label class="field">${label}<select id="${id}" ${host ? '' : 'disabled'}>${list.map(([v, l]) => `<option value="${v}" ${String(o[id]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  return `<div class="lobby"><div class="felt"><div><h3 style="margin:0">Table code</h3><div class="bigcode">${V.code}</div><p class="soft">Friends can type this code, or open the link.</p></div>${btn('copy', 'Copy invite link', '', n < 2)}</div>
  <div class="box"><h3>${n} of 4 players here</h3><ul class="seats">${V.seats.map((s, i) => `<li>${s ? `<b>${esc(s.name)}${i === V.me ? ' (you)' : ''}</b><span class="soft">${i === V.host ? 'Host' : s.on ? '' : 'Reconnecting'}</span>` : '<span class="soft">Open seat, or a computer player</span>'}</li>`).join('')}</ul></div>
  <div class="box"><h3>Game settings</h3>${sel('len', 'Length', [[1, 'One round 一圈 yì quān, 4+ hands'], [4, 'Full game 一將 yí jiàng, 16+ hands']])}${sel('pace', 'Time limits', [['normal', 'Normal: 30s a turn, 10s to call'], ['relaxed', 'Relaxed: 75s a turn, 25s to call']])}${sel('jian', 'Flowers and winds', [['false', 'Only your own seat and round count'], ['true', 'Every one counts (見花見字 jiàn huā jiàn zì)']])}</div></div>
  <div style="margin:20px 0">${host ? btn('start', n === 4 ? 'Start the game' : `Start with ${4 - n} computer player${n === 3 ? '' : 's'}`, '', n > 1) : `<p>Waiting for ${esc(V.seats[V.host].name)} to start.</p>`}</div>`;
}
const rel = p => (p - V.me + 4) % 4, nameOf = p => p === V.me ? 'You' : esc(V.seats[p].name), wind = p => (p - V.g.dealer + 4) % 4;
function said() {
  const e = V.g.ev, w = nameOf(e.p), t = e.t === undefined ? '' : nm(e.t);
  return { deal: `${w} deal${e.p === V.me ? '' : 's'}.`, discard: `${w} discarded ${t}.`, chi: `${w} called chow 吃 chī on ${t}.`, pon: `${w} called pung 碰 pèng on ${t}.`, ming: `${w} called kong 槓 gàng on ${t}.`, an: `${w} made a concealed kong 暗槓 àn gàng.`, jia: `${w} added ${t} to a pung, making a kong 加槓 jiā gàng.` }[e.k];
}
const payLine = pay => pay.map((x, i) => x ? `${nameOf(i)} <b>${sign(x)}</b>` : '').filter(Boolean).join(' · ');
function vOver() {
  const g = V.g, o = [0, 1, 2, 3].sort((a, b) => g.sc[b] - g.sc[a]), top = o.filter(p => g.sc[p] === g.sc[o[0]]);
  return `<div class="score"><h2>${top.length > 1 ? 'It’s a tie at the top' : `${nameOf(o[0])} ${o[0] === V.me ? 'win' : 'wins'} the game`}</h2><p>${g.hand} hands played.</p><div class="box">${o.map(p => `<div class="sum"><span><b>${nameOf(p)}</b><br><span class="soft">${g.wins[p]} hand${g.wins[p] === 1 ? '' : 's'} won</span></span><b class="big">${sign(g.sc[p])}</b></div>`).join('')}</div>
  <div style="margin-top:16px">${V.me === V.host ? btn('lobby', 'Back to the table for another game', '', 1) : `<p>${esc(V.seats[V.host].name)} can start another game.</p>`}</div></div>`;
}
function vTable() {
  const g = V.g, o = g.opt, my = o && o.turn, at = r => (V.me + r) % 4, c = g.mine, m = g.melds[V.me].length;
  const who = p => `<div class="who"><span class="nm">${nameOf(p)}</span><span>${WINDS[wind(p)]}</span>${p === g.dealer ? `<span class="seal" title="Dealer 莊家 zhuāng jiā">莊${g.streak ? '連' + g.streak : ''}</span>` : ''}<span class="soft">${sign(g.sc[p])}${V.seats[p].on ? V.seats[p].away ? ', away' : '' : ', offline'}</span></div>`;
  const river = r => { const p = at(r); return `<div class="river r${r}" role="group" aria-label="${nameOf(p)} discards">${g.riv[p].map((t, i, a) => T(t, 'sm ' + (g.last && !g.rob && g.last.p === p && i === a.length - 1 ? 'new' : ''))).join('')}</div>`; };
  const foe = r => { const p = at(r); return `<section class="foe f${r}" title="${PLACE[r]}">${who(p)}${g.all ? `<div class="tiles open">${small(list(g.all[p]))}</div>` : `<div class="backs" role="img" aria-label="${g.count[p]} tiles in hand">${'<i></i>'.repeat(g.count[p])}</div>`}${g.melds[p].length ? `<div class="tiles">${g.melds[p].map(x => meld(x)).join('')}</div>` : ''}${g.fl[p].length ? `<div class="soft fl">花 ${g.fl[p].map(t => plain(t).slice(-1)).join('')}</div>` : ''}</section>`; };
  const hub = (r, area) => `<b style="grid-area:${area}" class="${g.phase === 'act' && g.turn === at(r) ? 'on' : ''}">${WINDS[wind(at(r))]}</b>`;
  let act = '';
  if (my) act = (picked ? btn('confirm', 'Discard ' + nm(picked.t), '', 1) : '') + (o.hu ? btn('hu', 'Win 胡 hú (self-draw)', '', 1) : '') + o.kongs.map(t => btn('kong', 'Kong 槓 gàng ' + nm(t), t)).join('') + (hintsOn ? btn('best', 'Hint') : '');
  else if (o) act = (o.hu ? btn('hu', 'Win 胡 hú', '', 1) : '') + (o.ming ? btn('ming', 'Kong 槓 gàng') : '') + (o.pon ? btn('pon', 'Pung 碰 pèng') : '') + o.chi.map(a => btn('chi', 'Chow 吃 chī ' + [a, a + 1, a + 2].map(x => x % 9 + 1).join(''), a)).join('') + btn('pass', 'Pass 過 guò');
  let state = ''; if (hintsOn) { const s = shanten(c, m); state = !my && s === 0 ? `Ready. Waiting on ${waits(c, m).map(nm).join(', ') || 'nothing'}.` : s < 0 ? 'Complete hand.' : `You are ${away(s)}.`; }
  const hand = list(c); let gap = -1; if (my && g.drawn !== null) { gap = hand.lastIndexOf(g.drawn); hand.push(hand.splice(gap, 1)[0]); gap = hand.length - 1; }
  const fresh = gap >= 0 && shownDraw !== g.tick; if (fresh) shownDraw = g.tick;
  // One clear line for what matters now, and a quieter one for the rest.
  const mine = V.timer && V.timer.p === V.me, drew = gap >= 0 ? `You drew ${nm(g.drawn)}` : '';
  const lead = my ? drew || 'Your turn' : o ? `Call ${nm(g.on)}?` : said();
  const next = my ? (picked ? '' : 'Tap a tile to pick your discard.') : !o && g.phase === 'act' ? `${nameOf(g.turn)} to play.` : '';
  return `${V.seats[V.me].away ? `<div class="box cover"><b>A computer player is covering for you.</b>${btn('back', 'I’m back', '', 1)}</div>` : ''}
  <div class="table">${foe(3)}${foe(2)}${foe(1)}<div class="mid">${river(2)}${river(3)}<div class="hub">${hub(2, 'n')}${hub(3, 'w')}${hub(1, 'o')}${hub(0, 's')}<div><span class="big">${g.left}</span><br>left</div></div>${river(1)}${river(0)}</div></div>
  <section class="me"><div class="status"><div><div class="lead">${lead}</div><div class="soft">${[next, my || o ? said() : '', state].filter(Boolean).join(' ')}</div></div>${V.timer ? `<span class="clock ${mine ? 'mine' : ''}" id="clock"></span>` : ''}</div>
  <div class="row act">${act}</div><div class="hand">${hand.map((t, i) => T(t, (i === gap ? `drew ${fresh ? 'in ' : ''}` : '') + (best && best.t === t ? 'best ' : '') + (picked && picked.i === i ? 'sel' : ''), 'discard', !my)).join('')}</div>
  <div class="yours">${who(V.me)}${m || g.fl[V.me].length ? `<div class="tiles">${g.melds[V.me].map(x => meld(x)).join('')}${g.fl[V.me].length ? `<span class="soft" style="margin:0 6px">Flowers</span>${small(g.fl[V.me])}` : ''}</div>` : ''}</div></section>`;
}
function render() {
  const f = document.activeElement, k = f && f.dataset && f.dataset.a ? [f.dataset.a, f.dataset.v] : null, id = f && f.id;
  const g = V && V.g, open = [...document.querySelectorAll('#main details[open]')].map(d => d.id);
  $('tools').innerHTML = V ? `${g ? `<label><input type="checkbox" id="hints" ${hintsOn ? 'checked' : ''}>Hints</label>` : ''}${btn('leave', 'Leave')}` : '';
  const rd = g && ['dōng', 'nán', 'xī', 'běi'][g.round];
  $('title').innerHTML = g ? `${WE[g.round]} round <span class="soft">${WINDS[g.round]}圈<span class="py"> ${rd} quān</span>, hand ${g.hand}</span>` : 'Mahjong with friends';
  $('main').innerHTML = (down && V ? '<p class="err" role="alert">Connection lost. Trying to reconnect.</p>' : '') + (!V ? me ? '<p>Connecting to the table.</p>' : vHome() : !V.playing ? vLobby() : g.phase === 'over' ? vOver() : g.phase === 'end' ? vScore() : vTable());
  open.forEach(i => { const d = $(i); if (d) d.open = true; });
  document.title = g && g.opt ? '● Your move – Mahjong' : 'Mahjong with friends'; tick();
  const n = k ? document.querySelector(`[data-a="${k[0]}"][data-v="${k[1]}"]:not(:disabled)`) : id ? $(id) : null; if (n) n.focus({ preventScroll: true });
}
function tick() { const e = $('clock'); if (e) e.textContent = Math.max(0, Math.ceil((clockEnd - Date.now()) / 1000)) + 's'; }
setInterval(tick, 250); setInterval(() => { if (me && V) post('ping', me).catch(() => {}); }, 5 * 60e3);

/* ---------- clicks ---------- */
// Ignore taps in the instant after the table changes, so a tap meant for the old screen can't press a new button.
const play = (a, t) => Date.now() - tickAt < 350 ? null : send('act', { tick: V.g.tick, x: { a, t } });
let leaving = 0;
const A = {
  discard(v, el) { picked = { t: +v, i: [...el.parentNode.children].indexOf(el) }; render(); }, confirm: () => picked && play('discard', picked.t), chi: v => play('chi', +v), kong: v => play('kong', +v), hu: () => play('hu'), pon: () => play('pon'), ming: () => play('ming'), pass: () => play('pass'),
  best() { const g = V.g, vis = g.mine.slice(); g.riv.flat().forEach(t => vis[t]++); g.melds.flat().forEach(m => { if (m.t !== null) mt(m).forEach(t => vis[t]++); }); best = evalDiscards(g.mine, g.melds[V.me].length, vis)[0]; toast(`${nm(best.t)} leaves you ${away(best.s)}, with ${best.n} useful tiles.`); render(); },
  start: () => send('start'), ready: () => send('ready'), back: () => send('back'), lobby: () => send('lobby'),
  copy() { const l = location.origin + '/#' + V.code; navigator.clipboard ? navigator.clipboard.writeText(l).then(() => toast('Invite link copied.'), () => toast(l)) : toast(l); },
  async leave() { if (V.playing && V.g.phase !== 'over' && Date.now() - leaving > 4000) { leaving = Date.now(); toast('Leave the game? A computer player takes your seat. Press Leave again to confirm.'); return; } const m = me; store.set('mj:' + m.code, null); history.replaceState(null, '', location.pathname); quit(); post('leave', m).catch(() => {}); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v, b); });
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

// Tile maths, tai patterns and scoring. Shared by the server and the browser.
(function(root){
const rnd=n=>Math.floor(Math.random()*n),shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const zero=()=>Array(34).fill(0),sum=a=>a.reduce((x,y)=>x+y,0);
// Tiles: 0-8 characters, 9-17 dots, 18-26 bamboo, 27-30 ESWN, 31-33 dragons, 34-41 flowers.
// best(c)[pair*6+sets] = most partial shapes that go with that many sets, memoised per suit.
const memo=[new Map,new Map];
function best(c,hon){
  let k=0;for(const x of c)k=k*5+x;const M=memo[hon],hit=M.get(k);if(hit)return hit;
  const r=Array(12).fill(-9),i=c.findIndex(x=>x>0);
  if(i<0)r[0]=0;else{
    const go=(use,s,t,p)=>{for(const u of use)c[u]--;const f=best(c,hon);for(const u of use)c[u]++;
      for(let a=0;a+p<2;a++)for(let b=0;b+s<6;b++){const v=f[a*6+b];if(v>=0)r[(a+p)*6+b+s]=Math.max(r[(a+p)*6+b+s],v+t)}};
    go([i],0,0,0);if(c[i]>2)go([i,i,i],1,0,0);if(c[i]>1){go([i,i],0,0,1);go([i,i],0,1,0)}
    if(!hon){const a=c[i+1]>0,b=c[i+2]>0;if(a&&b)go([i,i+1,i+2],1,0,0);if(a)go([i,i+1],0,1,0);if(b)go([i,i+2],0,1,0)}
  }
  if(M.size>150000)M.clear();M.set(k,r);return r;
}
// 0 = ready, -1 = complete. m = number of melds already called.
function shanten(c,m){
  const need=5-m;let acc=best(c.slice(0,9),0);
  for(const g of[best(c.slice(9,18),0),best(c.slice(18,27),0),best(c.slice(27),1)]){
    const n=Array(12).fill(-9);
    for(let p=0;p<2;p++)for(let s=0;s<6;s++){const v=acc[p*6+s];if(v<0)continue;
      for(let q=0;p+q<2;q++)for(let u=0;u+s<6;u++){const w=g[q*6+u];if(w>=0){const x=(p+q)*6+s+u;if(v+w>n[x])n[x]=v+w}}}
    acc=n;
  }
  let hi=0;for(let p=0;p<2;p++)for(let s=0;s<=need;s++){const v=acc[p*6+s];if(v>=0)hi=Math.max(hi,2*s+Math.min(v,need-s)+p)}
  return 2*need-hi;
}
function accepts(c,m,s){const o=[];for(let u=0;u<34;u++)if(c[u]<4){c[u]++;if(shanten(c,m)<s)o.push(u);c[u]--}return o}
const waits=(c,m)=>accepts(c,m,0);
function evalDiscards(c,m,vis){
  const o=[];for(let t=0;t<34;t++)if(c[t]){c[t]--;o.push({t,s:shanten(c,m)});c[t]++}
  const lo=Math.min(...o.map(x=>x.s));
  for(const x of o){x.n=0;x.u=[];if(x.s===lo){c[x.t]--;x.u=accepts(c,m,x.s);c[x.t]++;x.n=sum(x.u.map(u=>Math.max(0,4-vis[u])))}}
  return o.sort((a,b)=>a.s-b.s||b.n-a.n);
}
function decomp(c,need){
  const out=[],seen=new Set;
  for(let h=0;h<34;h++)if(c[h]>1){c[h]-=2;
    const rec=(i,sets)=>{while(i<34&&!c[i])i++;if(i>=34){if(sets.length===need)out.push({head:h,sets:sets.slice()});return}
      if(c[i]>2){c[i]-=3;sets.push({k:'p',t:i});rec(i,sets);sets.pop();c[i]+=3}
      if(i<27&&i%9<7&&c[i+1]&&c[i+2]){c[i]--;c[i+1]--;c[i+2]--;sets.push({k:'chi',t:i});rec(i,sets);sets.pop();c[i]++;c[i+1]++;c[i+2]++}};
    rec(0,[]);c[h]+=2}
  return out;
}
const PAT=[
 ['dealer','莊家 zhuāng jiā','Dealer',1,1,'You are the dealer (East seat). When the dealer pays, the winner collects this too.'],
 ['streak','連莊 lián zhuāng','Dealer streak',2,3,'Each repeat as dealer adds 2 tai: 連一拉一 is 2, 連二拉二 is 4.'],
 ['closedself','門清自摸 mén qīng zì mō','Concealed self-draw',3,1,'Nothing called, and you drew the winning tile. Replaces the next two.'],
 ['closed','門清 mén qīng','Fully concealed',1,1,'No chow, pung or open kong, won on a discard. A concealed kong is allowed.'],
 ['self','自摸 zì mō','Self-draw',1,1,'You drew the winning tile yourself.'],
 ['single','獨聽 dú tīng','Single wait',1,1,'Only one kind of tile could win: a middle, an edge or a pair wait.'],
 ['round','圈風 quān fēng','Round wind',1,1,'A triplet of the current round’s wind.'],
 ['seat','門風 mén fēng','Seat wind',1,1,'A triplet of your own seat’s wind. If it is also the round wind, count both.'],
 ['wind','風牌 fēng pái','Any wind triplet',1,4,'見花見字 house rule only: every wind triplet counts.'],
 ['dragon','三元牌 sān yuán pái','Dragon triplet',1,2,'1 tai for each triplet of 中, 發 or 白.'],
 ['flower','花牌 huā pái','Flower',1,6,'1 tai for each flower with your seat number: East 1, South 2, West 3, North 4.'],
 ['flowerset','花槓 huā gàng','Complete flower set',2,1,'All four seasons, or all four plants. Replaces the seat flower in that set.'],
 ['eight','八仙過海 bā xiān guò hǎi','All eight flowers',8,1,'Replaces other flower tai.'],
 ['ping','平胡 píng hú','All sequences',2,1,'Five sequences and a number pair, no honors, no flowers, two-sided wait, won on a discard.'],
 ['begged','全求人 quán qiú rén','Everything called',2,1,'Five called melds, winning on a discard for the pair. Includes the single wait.'],
 ['an3','三暗刻 sān àn kè','Three concealed triplets',2,1,'A triplet finished by someone’s discard does not count as concealed.'],
 ['an4','四暗刻 sì àn kè','Four concealed triplets',5,1,'Replaces 三暗刻.'],
 ['an5','五暗刻 wǔ àn kè','Five concealed triplets',8,1,'Replaces 三暗刻 and 四暗刻. This page also adds 碰碰胡.'],
 ['pung','碰碰胡 pèng pèng hú','All triplets',4,1,'Five triplets or kongs and a pair.'],
 ['half','混一色 hùn yí sè','One suit plus honors',4,1,'One suit, with winds or dragons mixed in.'],
 ['full','清一色 qīng yí sè','One suit only',8,1,'One suit and no honors. Replaces 混一色.'],
 ['honors','字一色 zì yí sè','All honors',16,1,'Winds and dragons only. Some tables give 8.'],
 ['small3','小三元 xiǎo sān yuán','Little three dragons',4,1,'Two dragon triplets and a pair of the third. Replaces 三元牌.'],
 ['big3','大三元 dà sān yuán','Big three dragons',8,1,'All three dragon triplets. Replaces 三元牌.'],
 ['small4','小四喜 xiǎo sì xǐ','Little four winds',8,1,'Three wind triplets and a pair of the fourth. Replaces the wind tai.'],
 ['big4','大四喜 dà sì xǐ','Big four winds',16,1,'All four wind triplets. Replaces the wind tai.'],
 ['repl','槓上開花 gàng shàng kāi huā','Win on a replacement tile',1,1,'The tile you drew after a kong or a flower wins.'],
 ['lastself','海底撈月 hǎi dǐ lāo yuè','Self-draw on the last tile',1,1,'Added to self-draw.'],
 ['lastdisc','河底撈魚 hé dǐ lāo yú','Win on the last discard',1,1,'The final discard of the hand.'],
 ['rob','搶槓 qiǎng gàng','Robbing the kong',1,1,'You win on the tile someone adds to a pung.']];
const PM=Object.fromEntries(PAT.map(p=>[p[0],p]));
// h:{c (with winning tile),melds,fl,win,self,seat,round,dealer,streak,repl,last,rob}; every way of reading the hand is tried, the highest counts.
function score(h,jian){
  const {c,melds,win,self}=h,m=melds.length,b4=c.slice();b4[win]--;
  const ws=waits(b4,m),closed=melds.every(x=>x.k==='an');let top=null;
  for(const d of decomp(c,5-m)){
    const slots=[];if(d.head===win)slots.push(-1);
    d.sets.forEach((s,i)=>{if(s.k==='p'?s.t===win:win>=s.t&&win<=s.t+2)slots.push(i)});
    for(const sl of slots){
      const it=[],add=(id,n=1)=>n>0&&it.push({id,n,tai:PM[id][3]*n});
      const all=[...melds,...d.sets],trip=all.filter(x=>x.k!=='chi').map(x=>x.t);
      if(h.dealer){add('dealer');add('streak',h.streak)}
      if(closed&&self)add('closedself');else if(closed)add('closed');else if(self)add('self');
      const begged=m===5&&!self&&melds.every(x=>x.k!=='an');
      if(begged)add('begged');else if(ws.length===1)add('single');
      const W=trip.filter(t=>t>26&&t<31),D=trip.filter(t=>t>30);
      if(W.length===4)add('big4');else if(W.length===3&&d.head>26&&d.head<31)add('small4');
      else if(jian)add('wind',W.length);else{if(W.includes(27+h.round))add('round');if(W.includes(27+h.seat))add('seat')}
      if(D.length===3)add('big3');else if(D.length===2&&d.head>30)add('small3');else add('dragon',D.length);
      const F=h.fl;
      if(F.length===8)add('eight');else if(jian)add('flower',F.length);else{let n=0;for(const b of[34,38]){if([0,1,2,3].every(i=>F.includes(b+i)))add('flowerset');else if(F.includes(b+h.seat))n++}add('flower',n)}
      const an=melds.filter(x=>x.k==='an').length+d.sets.filter((s,i)=>s.k==='p'&&(self||i!==sl)).length;
      if(an>2)add('an'+an);if(trip.length===5)add('pung');
      const used=[...all.map(x=>x.t),d.head],suits=new Set(used.filter(t=>t<27).map(t=>Math.floor(t/9))),hon=used.some(t=>t>26);
      if(!suits.size)add('honors');else if(suits.size===1)add(hon?'half':'full');
      const s=d.sets[sl];
      if(!trip.length&&!hon&&!F.length&&!self&&s&&((win===s.t&&s.t%9<6)||(win===s.t+2&&s.t%9>0)))add('ping');
      if(self&&h.repl)add('repl');if(h.last)add(self?'lastself':'lastdisc');if(h.rob)add('rob');
      const tai=sum(it.map(x=>x.tai));if(!top||tai>top.tai)top={tai,it,d,sl};
    }
  }
  return top;
}

const range=(a,b)=>Array.from({length:b-a},(_,i)=>a+i);
const api={zero,sum,shanten,waits,evalDiscards,decomp,score,PAT,PM,range};
if(typeof module!=='undefined')module.exports=api;else root.Rules=api;
})(this);

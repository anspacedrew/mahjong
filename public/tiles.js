// Draws every tile as an SVG symbol, plus small helpers that return tile HTML.
const {zero,sum,shanten,waits,evalDiscards,PM,PAT,range}=Rules;

const R='#c8202f',B='#1d4f91',G='#177a54',K='#241a1c',X=[14,30,46];
const txt=(s,y,z,f)=>`<text x="30" y="${y}" font-size="${z}" fill="${f}" text-anchor="middle" font-family="'Noto Serif TC','Songti TC','Noto Serif CJK TC',serif" font-weight="900">${s}</text>`;
const dot=(x,y,r,f)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/><circle cx="${x}" cy="${y}" r="${r*.62}" fill="none" stroke="#fffaf0" stroke-width="${r*.2}"/><circle cx="${x}" cy="${y}" r="${r*.22}" fill="#fffaf0"/>`;
const DOT=[0,[[30,49,20,R]],[[30,36,10,G],[30,63,10,B]],[[14,32,8.5,B],[30,49,8.5,R],[46,66,8.5,G]],[[18,36,9.5,B],[42,36,9.5,G],[18,63,9.5,G],[42,63,9.5,B]],[[15,33,8,B],[45,33,8,G],[30,49,8,R],[15,66,8,G],[45,66,8,B]],[[19,32,7.8,G],[41,32,7.8,G],[19,50,7.8,R],[41,50,7.8,R],[19,68,7.8,R],[41,68,7.8,R]],[[15,28,6,G],[30,34,6,G],[45,40,6,G],[19,54,7,R],[41,54,7,R],[19,69,7,R],[41,69,7,R]],[28,41,54,67].flatMap(y=>[[20,y,6,B],[40,y,6,B]]),[[31,G],[49,R],[67,B]].flatMap(([y,f])=>X.map(x=>[x,y,7,f]))];
const st=(x,y,h,f,a=0)=>`<g transform="rotate(${a} ${x} ${y})" fill="${f}"><rect x="${x-3.2}" y="${y-h/2}" width="6.4" height="${h}" rx="3"/><rect x="${x-4.6}" y="${y-1.6}" width="9.2" height="3.2" rx="1.6"/></g>`;
const two=[37,62],BAM=[0,0,[[30,36,G],[30,63,G]],[[30,36,G],[18,63,G],[42,63,G]],[18,42].flatMap(x=>two.map(y=>[x,y,G])),[[14,36,G],[46,36,G],[30,49,R],[14,63,G],[46,63,G]],X.flatMap(x=>two.map(y=>[x,y,G]))];
BAM[7]=[[30,30,R],...X.flatMap(x=>[[x,49,G],[x,67,G]])];BAM[9]=[[31,G],[49,R],[67,G]].flatMap(([y,f])=>X.map(x=>[x,y,f]));
const bird=`<path d="M12 68C10 50 18 36 32 34c3-7 14-7 15 1l7 4-7 3c0 14-8 24-20 24z" fill="${G}"/><path d="M18 60c2-10 9-15 19-15-1 10-8 16-19 15z" fill="${R}"/><circle cx="41" cy="35" r="2" fill="#fffaf0"/><path d="M28 66v8m7-10v10" stroke="${R}" stroke-width="2.6"/>`;
const face=t=>{
  if(t<9)return txt('一二三四五六七八九'[t],46,27,K)+txt('萬',74,27,R);
  if(t<18)return DOT[t-8].map(a=>dot(...a)).join('');
  if(t<27){const n=t-17;if(n===1)return bird;if(n===8)return[[14,37,0],[25,37,-28],[35,37,28],[46,37,0],[14,63,0],[25,63,28],[35,63,-28],[46,63,0]].map(([x,y,a])=>st(x,y,21,G,a)).join('');
    const h=n===7||n===9?15:22;return BAM[n].map(([x,y,f])=>st(x,y,h,f)).join('')}
  if(t===33)return`<rect x="13" y="27" width="34" height="44" rx="3" fill="none" stroke="${B}" stroke-width="4"/><rect x="19" y="33" width="22" height="32" fill="none" stroke="${B}" stroke-width="1.6"/>`;
  if(t<34)return txt('東南西北中發'[t-27],65,42,[K,K,K,K,R,G][t-27]);
  return txt('春夏秋冬梅蘭菊竹'[t-34],64,38,t<38?R:B);
};
const hint=t=>t<27?t%9+1:t<34?['E','S','W','N','Rd','Gn','Wh'][t-27]:(t-34)%4+1;
document.getElementById('defs').innerHTML=range(0,42).map(t=>`<symbol id="t${t}" viewBox="0 0 60 80">${face(t)}<text x="5" y="20" font-size="19" font-weight="800" font-family="Nunito,system-ui,sans-serif" fill="#6b5a50" style="opacity:var(--hint)">${hint(t)}</text></symbol>`).join('');
const WZ='東南西北',WE=['East','South','West','North'];
const plain=t=>t<27?(t%9+1)+'萬筒條'[Math.floor(t/9)]:t<31?WE[t-27]+' '+WZ[t-27]:t<34?['Red 中','Green 發','White 白'][t-31]:['Spring 春','Summer 夏','Autumn 秋','Winter 冬','Plum 梅','Orchid 蘭','Chrysanthemum 菊','Bamboo 竹'][t-34];
// How to say each tile. 一 is written with the tone it takes before the next word.
const NUM=['yī','èr','sān','sì','wǔ','liù','qī','bā','jiǔ'],SUIT=['wàn','tǒng','tiáo'],SAY=['dōng fēng','nán fēng','xī fēng','běi fēng','hóng zhōng','fā cái','bái bǎn','chūn','xià','qiū','dōng','méi','lán','jú','zhú'];
const say=t=>t>26?SAY[t-27]:(t%9?NUM[t%9]:t<9?'yí':'yì')+' '+SUIT[Math.floor(t/9)];
const nm=t=>`${plain(t)} (${say(t)})`;
const T=(t,cls='',act='',dis=false)=>{const s=`<svg aria-hidden="true"><use href="#t${t}"/></svg>`;return act?`<button class="t ${cls}" data-a="${act}" data-v="${t}" aria-label="${nm(t)}" ${dis?'disabled':''}>${s}</button>`:`<span class="t ${cls}" role="img" aria-label="${nm(t)}">${s}</span>`};
const back=(c='sm')=>`<span class="t back ${c}" role="img" aria-label="Face-down tile"></span>`;
const list=c=>c.flatMap((n,t)=>Array(n).fill(t));
const mt=m=>m.k==='chi'?[m.t,m.t+1,m.t+2]:Array(m.k==='pon'?3:4).fill(m.t);
const meld=(m,z='sm')=>m.t===null?`<span class="set">${back(z).repeat(4)}</span>`:`<span class="set">${mt(m).map((t,i)=>m.k==='an'&&(i===0||i===3)?back(z):T(t,z)).join('')}</span>`;
const small=a=>a.map(t=>T(t,'sm')).join('');


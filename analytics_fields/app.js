// The table editor, the basket and the starter queries. The data is in fields.js.
'use strict';
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const SRC={dune:{n:'Dune',c:'#f4795b',a:'SQL in the browser. Needs a paid plan, or the 7-day trial: the free plan only lets you view.',l:'https://dune.com/docs/resources/credits-billing/how-credits-work'},
api:{n:'Auction API',c:'#3ecf8e',a:'Open, no key. One call per auction, order or token.',l:'https://docs.cow.fi/cow-protocol/reference/apis/orderbook'},
subgraph:{n:'Subgraph',c:'#8b8cf6',a:'GraphQL. Needs a free key from The Graph.',l:'https://docs.cow.fi/reference/sdks/subgraph'},
postgres:{n:'CoW database',c:'#8a8a8a',a:'Private: only people working at CoW can query it.',l:'https://github.com/cowprotocol/services/blob/main/database/README.md'}};
const ICON='<svg width="15" height="15" viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M2 6h12M6.5 6v7.5"/></svg>',LOCK='<svg width="13" height="13" viewBox="0 0 16 16" role="img" aria-label="private"><rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>';
const ASK=[
['Which solvers win the most auctions?','base',['auction_id@da','solver@da','score@da','solver_name@so']],
['Was a solver paid more than the trade was worth?','base',['auction_id@da','score@da','reference_score@da','reward_uncapped@da','reward_capped@da','order_uid@tr','usd_volume@tr']],
['How close were the losing bids?','base',['auction_id@as','solver@as','score@as','is_winner@as','ranking@as']],
['Which apps bring the most volume?','ethereum',['block_month@tr','usd_volume@tr','app_code@ad']],
['What does it cost CoW to settle a trade?','base',['block_date@ba','num_trades@ba','gas_used@ba','tx_cost_usd@ba','batch_value@ba']]];
let T={},F=[],C={},order=[],S={tab:'all',tabs:[],cart:[],chain:'base',q:'',aisle:'',src:'',pub:true};
const FK=new Map(),AT=new Map();                       // field by key, field by "table column"
const full=(id,ch=S.chain)=>{const t=T[id];return t.s.replace('{c}',ch)+(t.src==='dune'&&t.s.startsWith('query_')?t.n.replace('{c}',ch):'.'+t.n)};
const nm=id=>T[id].lb||T[id].n;
const col=(id,n)=>T[id].c.find(c=>c.n===n);
const num=v=>v>=1e6?'~'+(v/1e6).toFixed(v<1e7?1:0)+'M':v>=1e4?'~'+Math.round(v/1e3)+'k':v>=1e3?'~'+(v/1e3).toFixed(1)+'k':'~'+v;
const kb=b=>b>=1e4?Math.round(b/1e3)+' KB':(b/1e3).toFixed(1)+' KB';
function weight(id){const t=T[id],w=C[S.chain].w[id];
 if(w&&w.v!=null)return{l:w.v>1e6?4:w.v>5e4?3:w.v>2e3?2:1,t:num(w.v)+' '+w.t};
 if(w&&w.b)return{l:w.b>5e5?4:w.b>1e5?3:w.b>2e4?2:1,t:kb(w.b)+(w.u?' per '+w.u:' per auction')};
 if(t.per)return{l:/heaviest/.test(t.per)?4:/1,440/.test(t.per)?3:1,t:t.per};
 return{l:0,t:t.src==='postgres'?'private':'not measured'}}
const lv=w=>w.l?`<span class="lv l${w.l}" aria-hidden="true">${[1,2,3,4].map(i=>`<i class="${i<=w.l?'on':''}"></i>`).join('')}</span>`:'';
const W=w=>`<span class="w">${lv(w)}<span>${esc(w.t)}</span></span>`;
const dot=id=>`<span class="dot" style="--c:${SRC[T[id].src].c}"></span>`;
const ok=id=>!(S.pub&&T[id].src==='postgres')&&(!S.src||T[id].src===S.src);
const inCart=(k,t)=>S.cart.find(x=>x.k===k&&(!t||x.t===t));
const save=()=>{try{localStorage.setItem('fieldshop',JSON.stringify(S))}catch{}};

function side(){const q=$('tq').value.trim().toLowerCase();let h='';
 for(const s in SRC){if(S.src&&S.src!==s)continue;
  const L=order.filter(id=>T[id].src===s&&(!q||(full(id)+nm(id)).toLowerCase().includes(q)));if(!L.length)continue;
  h+=`<h3><span>${SRC[s].n}</span><span>${L.length}</span></h3>`+L.map(id=>`<button type="button" data-t="${id}" title="${esc(full(id))}"${S.tab===id?' aria-current="page"':''}>${ICON}<span>${esc(nm(id))}</span>${s==='postgres'?LOCK:lv(weight(id))}</button>`).join('')}
 $('tables').innerHTML=`<button type="button" data-t="all"${S.tab==='all'?' aria-current="page"':''}>${ICON}<span>all_fields</span></button>`+(h||'<p class="none">No table with that name.</p>')}
function tabs(){$('tabs').innerHTML=['all',...S.tabs].map(id=>`<div class="${S.tab===id?'on':''}"><button type="button" data-t="${id}">${ICON}${id==='all'?'all_fields':esc(nm(id))}</button>${id==='all'?'':`<button class="x" type="button" data-x="${id}" aria-label="Close ${esc(nm(id))}">×</button>`}</div>`).join('');
 $('tabs').querySelector('.on')?.scrollIntoView({block:'nearest',inline:'nearest'})}
function info(){const e=$('info');e.hidden=S.tab==='all';if(e.hidden)return;const id=S.tab,t=T[id],s=SRC[t.src],w=weight(id);
 const ex=C[S.chain].w[id];
 const links=[...t.docs.map(d=>[d.t,d.u]),...(t.code?[[t.src==='postgres'?'Schema notes':'Source code',t.code]]:[])];
 e.innerHTML=`<h2>${t.s.startsWith('query_')?esc(nm(id))+' <span style="color:var(--dim)">on Dune: '+esc(full(id))+'</span>':esc(full(id))}</h2><p>${esc(t.d)}</p>
 <div class="f"><span><b>Source</b> ${s.n}</span><span class="w"><b>Size</b> ${W(w)}</span>${ex&&ex.n?`<span><b>Bids in one auction</b> ${ex.n}</span>`:''}${t.part?`<span><b>Filter on</b> <code>${t.part}</code></span>`:''}</div>
 <p style="color:var(--mid)">${s.a} <a href="${s.l}">How to get access</a></p>${t.note?`<p class="note">${esc(t.note)}</p>`:''}
 <div class="f">${links.map(l=>`<a href="${esc(l[1])}">${esc(l[0])}</a>`).join('')}${t.q.length?`<span>Used in CoW's queries: ${t.q.map(l=>`<a href="${esc(l.u)}">${esc(l.t.replace(/_\d+\.sql$/,''))}</a>`).join(', ')}</span>`:''}</div>`}
const chips=(P,not)=>{P=P.filter(p=>p[0]!==not);const h=P.map(p=>`<button type="button" data-t="${p[0]}" data-c="${esc(p[1])}" title="${esc(full(p[0])+'  '+p[1])}">${dot(p[0])}${esc(nm(p[0]))}${T[p[0]].src==='postgres'?LOCK:''}</button>`);return P.length>4?h.slice(0,3).join('')+`<button type="button" data-more aria-label="Show ${P.length-3} more places">+${P.length-3}</button><span class="pl" hidden>${h.slice(3).join('')}</span>`:h.join('')};
const docOf=id=>{const t=T[id],d=t.docs[0];return d?`<a href="${esc(d.u)}" title="${esc(d.t)}">Docs</a>`:t.code?`<a href="${esc(t.code)}">Code</a>`:''};
function grid(){const q=S.q.trim().toLowerCase(),words=q.split(/\s+/).filter(Boolean),hit=s=>words.every(w=>s.includes(w));let rows=[],n=0;
 if(S.tab==='all'){
  for(const a of aisles){if(S.aisle&&S.aisle!==a)continue;let g=[];
   for(const f of F){if(f.a!==a)continue;const P=f.p.filter(p=>ok(p[0]));if(!P.length)continue;
    if(q&&!hit((f.k+' '+f.d+' '+P.map(p=>p[1]+' '+nm(p[0])).join(' ')).toLowerCase()))continue;
    const p=P[0],c=col(...p),on=inCart(f.k);n++;
    g.push([q&&f.k.includes(q)?0:1,`<tr class="${on?'on':''}"><td><label><input type="checkbox" data-k="${esc(f.k)}" data-p="${p[0]}" ${on?'checked':''}><span><span class="n">${esc(f.k)}</span><span class="t">${esc(c.t)}</span></span></label></td><td>${esc(f.d||c.d)}</td><td><div class="pl">${chips(P)}</div></td><td class="x">${esc(f.x)}</td><td>${W(weight(p[0]))}</td><td>${docOf(p[0])}</td></tr>`])}
   if(g.length)rows.push(`<tr class="ai"><td colspan="6">${a}</td></tr>`,...(q?g.sort((x,y)=>x[0]-y[0]):g).map(x=>x[1]))}
  $('grid').innerHTML=n?`<table><colgroup><col style="width:22%"><col style="width:26%"><col style="width:22%"><col style="width:12%"><col style="width:11%"><col style="width:7%"></colgroup><thead><tr><th>field<small>type</small></th><th>what it is</th><th>where to find it</th><th>example</th><th>size</th><th>docs</th></tr></thead><tbody>${rows.join('')}</tbody></table>`:none()}
 else{const id=S.tab;
  for(const c of T[id].c){const f=AT.get(id+' '+c.n);if(!f||(S.aisle&&f.a!==S.aisle))continue;if(q&&!hit((c.n+' '+f.k+' '+c.d).toLowerCase()))continue;n++;
   const on=inCart(f.k,id),o=chips(f.p.filter(p=>!(S.pub&&T[p[0]].src==='postgres')),id);
   rows.push(`<tr class="${on?'on':''}" data-row="${esc(c.n)}"><td><label><input type="checkbox" data-k="${esc(f.k)}" data-p="${id}" ${on?'checked':''}><span><span class="n">${esc(c.n)}</span><span class="t">${esc(c.t)}</span></span></label></td><td>${esc(c.d||f.d)}</td><td class="x">${esc(f.x)}</td><td class="${o?'':'e'}"><div class="pl">${o}</div></td></tr>`)}
  $('grid').innerHTML=n?`<table><colgroup><col style="width:27%"><col style="width:36%"><col style="width:15%"><col style="width:22%"></colgroup><thead><tr><th>column<small>type</small></th><th>what it is</th><th>example</th><th>also in</th></tr></thead><tbody>${rows.join('')}</tbody></table>`:none()}
 $('foot').innerHTML=`<span>${n} ${S.tab==='all'?'fields':'columns'}</span><span>Examples come from <a href="https://basescan.org/tx/0x64fae107a0b05a6ed5d5fc9f48b4fef14625fe853ce849dfea087c83036ac643">one real trade on Base</a></span><span>Sizes measured 28 Dec 2026</span>`}
const none=()=>`<p class="none">Nothing matches here.${S.pub?' CoW-only data is hidden, so it may be there.':''}</p>`;

// ---- basket and starter queries
const KEYS=[['auction_id','order_uid'],['order_uid','tx_hash'],['auction_id','solver'],['order_uid'],['auction_id'],['tx_hash'],['app_hash'],['solver'],['block_number'],['trader']];
const cc=(id,k)=>FK.get(k)?.p.find(p=>p[0]===id)?.[1];
const qt=n=>/^(from|to|index|number|time|timestamp|hash|type|size|data|value|minute|label|kind|block|end|owner|project|input|output|success)$/.test(n)?`"${n}"`:n;
const many=new Set(['da','ba','es','ei','cs','lg','tc']);
function sql(ids,items,pg){const al={},used=new Set();let i=0;const fr=id=>T[id].s.startsWith('query_')?`"${full(id)}"`:full(id);ids=[...ids].sort((a,b)=>rank(a)-rank(b));
 for(const id of ids)al[id]='abcdefghijklmnop'[i++];
 const lone=[],done=[ids[0]];let from=`from ${fr(ids[0])} as ${al[ids[0]]}`,fan=false;
 for(const id of ids.slice(1)){let on='';
  if(/^p[mhdlu]$/.test(id)){const b=done.find(x=>cc(x,'buy_token'));if(b){const g={pm:'minute',ph:'hour',pd:'day',pu:'minute'}[id],bt=cc(b,'block_time');
    on=`${al[id]}.contract_address = ${al[b]}.${cc(b,'buy_token')}\n  and ${al[id]}.blockchain = '${S.chain}'`+(g&&bt?`\n  and ${al[id]}.${id==='pu'?'minute':'"timestamp"'} = date_trunc('${g}', ${al[b]}.${bt})`:'')}}
  else if(id==='tk'){const b=done.find(x=>cc(x,'buy_token'));if(b)on=`${al[id]}.contract_address = ${al[b]}.${cc(b,'buy_token')}\n  and ${al[id]}.blockchain = '${S.chain}'`}
  else for(const K of KEYS){const b=done.find(x=>K.every(k=>cc(x,k)&&cc(id,k)));if(b){on=K.map(k=>`${al[id]}.${qt(cc(id,k))} = ${al[b]}.${qt(cc(b,k))}`).join('\n  and ');if(!K.includes('order_uid')&&(many.has(b)||many.has(id))&&!['so'].includes(id))fan=true;break}}
  if(on){const bd=T[id].part;done.push(id);from+=`\nleft join ${fr(id)} as ${al[id]}\n  on ${on}`+(!pg&&/^block_(month|date)$/.test(bd||'')?`\n  and ${al[id]}.${bd} >= ${since(bd)}`:'')}else lone.push(id)}
 const sel=items.filter(x=>done.includes(x.t)).map(x=>{const c=cc(x.t,x.k),q=qt(c);let o=x.k;while(used.has(o))o+='_2';used.add(o);return`  ${al[x.t]}.${q}${o===c?'':' as '+o}`});
 const p=T[ids[0]].part,m=/^p[mhdu]$/.test(ids[0])||['mt','xa','ft'].includes(ids[0]);
 const wh=[];if(!pg&&p)wh.push(`${al[ids[0]]}.${qt(p)} >= ${since(p)}`);if(!pg&&m||ids[0]==='tk'||ids[0]==='pl')wh.push(`${al[ids[0]]}.blockchain = '${S.chain}'`);
 return{t:`select\n${sel.join(',\n')}\n${from}${wh.length?'\nwhere '+wh.join('\n  and '):''}\nlimit 100`,lone,fan}}
const since=p=>p==='block_month'?"date_trunc('month', current_date)":p==='block_date'?"current_date - interval '7' day":"now() - interval '7' day";
const rank=id=>['tr','ft','mt','xa','da','do','ba'].includes(id)?['tr','ft','mt','xa','da','do','ba'].indexOf(id):/^(p[mhdlu]|tk|so|ad)$/.test(id)?90:20;
function py(ids,items){const c=C[S.chain],R={};for(const id of ids)(R[T[id].route]??=[]).push(id);
 let o=`import json, urllib.request\n\nAPI = "https://api.cow.fi/${c.api}/api/"\n\ndef get(path):\n    req = urllib.request.Request(API + path, headers={"User-Agent": "analytics"})\n    return json.load(urllib.request.urlopen(req, timeout=30))\n`;
 for(const r in R){const its=items.filter(x=>R[r].includes(x.t)),v=/solver_comp|trades/.test(r)?'v2/':'v1/';
  const last=n=>n.replace(/\[\]|\{\}/g,'').split('.').pop();
  if(r.startsWith('solver')){const deep=R[r].includes('ao'),bid=deep||R[r].includes('as');const u=new Set();
   const val=x=>{const n=cc(x.t,x.k);if(!n.startsWith('solutions'))return n.startsWith('auction.')?`a["auction"]["${last(n)}"]`:`a["${last(n)}"]`;return n.includes('orders[]')?`o.get("${last(n)}")`:`s.get("${last(n)}")`};
   const cells=its.filter(x=>!u.has(x.k)&&u.add(x.k)).map(x=>`"${x.k}": ${val(x)}`).join(',\n'+' '.repeat(deep?12:bid?8:4)+'    ');
   o+=`\na = get("v2/solver_competition/latest")   # or a number in place of latest\n`;
   o+=deep?`for s in a["solutions"]:\n    for o in s["orders"]:\n        print({\n                ${cells}\n        })\n`:bid?`for s in a["solutions"]:\n    print({\n            ${cells}\n    })\n`:`print({\n        ${cells}\n})\n`}
  else{const li=r.startsWith('trades');o+=`\nrow = get("${v}${r}")${li?'[0]':''}   # fill in the part in braces\nprint({\n${its.map(x=>`    "${x.k}": row${cc(x.t,x.k).split('.').map(p=>`["${p}"]`).join('')},`).join('\n')}\n})\n`}}
 return o}
function gql(ids,items){return'{\n'+ids.map(id=>{const e=T[id].n,p=e==='Total'?'totals':e[0].toLowerCase()+e.slice(1)+(/Daily$|Hourly$/.test(e)?'s':'s'),ts=col(id,'timestamp');
 return`  ${p}(first: 100${ts?', orderBy: timestamp, orderDirection: desc':''}) {\n`+items.filter(x=>x.t===id).map(x=>{const n=cc(id,x.k),t=col(id,n).t.replace(/[!\[\]]/g,'');return`    ${n}${/^(ID|Bytes|Int|BigInt|BigDecimal|String|Boolean)$/.test(t)?'':' { id }'}`}).join('\n')+'\n  }'}).join('\n')+'\n}'}
function cart(){const n=S.cart.length;$('cnt').textContent=n;
 let h=`<div class="hd"><h2>Your basket</h2>${n?'<button type="button" data-clear>Empty it</button>':''}</div><div class="in">`;
 if(!n)h+=`<p>Tick the fields your question needs. You get the tables to use, their size and a starter query.</p><p>Or start from a question:</p><div class="q">${ASK.map((a,i)=>`<button type="button" data-ask="${i}">${a[0]}</button>`).join('')}</div>`;
 else{const by={};for(const x of S.cart)(by[x.t]??=[]).push(x);const ids=Object.keys(by),srcs=[...new Set(ids.map(i=>T[i].src))];
  for(const id of ids){h+=`<div class="pick"><h3>${dot(id)}<span>${esc(full(id))}</span>${lv(weight(id))}</h3>`+by[id].map(x=>{const P=FK.get(x.k).p.filter(p=>!(S.pub&&T[p[0]].src==='postgres')||p[0]===x.t);
   return`<div class="i"><span>${esc(x.k)}</span>${P.length>1?`<select class="box" data-mv="${esc(x.k)}" data-from="${x.t}" aria-label="Where to take ${esc(x.k)} from">${P.map(p=>`<option value="${p[0]}"${p[0]===x.t?' selected':''}>${esc(nm(p[0]))}</option>`).join('')}</select>`:''}<button type="button" data-rm="${esc(x.k)}" data-from="${x.t}" aria-label="Remove ${esc(x.k)}">×</button></div>`}).join('')+'</div>'}
  if(srcs.length>1)h+=`<p class="warn">These fields live in ${srcs.length} separate places, so one query can't get them all. Run each part, then join the results on a shared key such as the order or auction ID.</p>`;
  codes=[];
  for(const s of srcs){const I=ids.filter(i=>T[i].src===s),it=S.cart.filter(x=>I.includes(x.t));let code,l,note='';
   if(s==='api'){code=py(I,it);l='Python'}else if(s==='subgraph'){code=gql(I,it);l='GraphQL'}
   else{const r=sql(I,it,s==='postgres');code=r.t;l=s==='dune'?'Dune SQL':'Postgres SQL';
    if(r.lone.length)note+=`<p class="warn">Left out: ${r.lone.map(i=>esc(nm(i))).join(', ')}. I found no shared key with the other tables.</p>`;
    if(r.fan)note+='<p class="warn">One settlement or reward can cover several trades, so its values repeat on each row. Don\'t sum them without grouping first.</p>';
    if(/^from "query_/m.test(code))note+='<p>This one has no date column. To pick a period, filter on <code>block_deadline</code>.</p>'}
   h+=`<div class="code"><div class="h"><span>${l}</span><button class="go s" type="button" data-copy="${codes.length}">Copy</button></div><pre tabindex="0">${esc(code)}</pre></div>${note}`;codes.push(code)}
  h+=`<p>Starter ${codes.length>1?'queries':'query'}, not tested on your data. Add your own grouping and dates.</p>`}
 $('cart').innerHTML=h+'</div>'}
let codes=[],aisles=[];
function draw(keep){const y=$('grid').scrollTop;side();tabs();info();grid();cart();$('grid').scrollTop=keep?y:0;save()}
function openT(id,c){if(id!=='all'&&!S.tabs.includes(id)){S.tabs.push(id);if(S.tabs.length>7)S.tabs.shift()}S.tab=id;if(c||id!=='all'){S.q='';$('q').value='';S.aisle='';$('aisle').value=''}
 $('side').classList.remove('show');$('menu').setAttribute('aria-expanded','false');draw();
 if(c){const r=[...$('grid').querySelectorAll('[data-row]')].find(r=>r.dataset.row===c);r?.scrollIntoView({block:'center'});r?.querySelector('input').focus({preventScroll:true})}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.t)openT(d.t,d.c);
 else if(d.x){S.tabs=S.tabs.filter(i=>i!==d.x);if(S.tab===d.x)S.tab=S.tabs.at(-1)||'all';draw()}
 else if(d.rm){S.cart=S.cart.filter(x=>!(x.k===d.rm&&x.t===d.from));draw(1)}
 else if('more'in d){b.nextElementSibling.hidden=false;b.remove()}
 else if('clear'in d){S.cart=[];draw(1)}
 else if(d.ask){const a=ASK[d.ask];S.chain=a[1];$('chain').value=a[1];S.cart=a[2].map(s=>{const[k,t]=s.split('@');return{k,t}});draw(1)}
 else if(d.copy){navigator.clipboard.writeText(codes[d.copy]).then(()=>b.textContent='Copied',()=>b.textContent='Select it by hand');setTimeout(()=>b.textContent='Copy',1600)}
 else if(b.id==='open'){b.setAttribute('aria-expanded',$('cart').classList.toggle('show'))}
 else if(b.id==='menu'){b.setAttribute('aria-expanded',$('side').classList.toggle('show'))}});
$('grid').addEventListener('change',e=>{const d=e.target.dataset;if(!d.k)return;
 if(e.target.checked)S.cart.push({k:d.k,t:d.p});else S.cart=S.cart.filter(x=>!(x.k===d.k&&(S.tab==='all'||x.t===d.p)));
 e.target.closest('tr').classList.toggle('on',e.target.checked);cart();save()});
$('cart').addEventListener('change',e=>{const d=e.target.dataset;if(!d.mv)return;const x=inCart(d.mv,d.from);if(inCart(d.mv,e.target.value))S.cart.splice(S.cart.indexOf(x),1);else x.t=e.target.value;draw(1)});
$('q').addEventListener('input',e=>{S.q=e.target.value;grid();$('grid').scrollTop=0;save()});
$('tq').addEventListener('input',side);
for(const[i,k]of[['aisle','aisle'],['src','src'],['chain','chain']])$(i).addEventListener('change',e=>{S[k]=e.target.value;if(k==='src'){S.tab='all';if(S.src==='postgres'){S.pub=false;$('pub').checked=false}}draw(k==='chain')});
$('pub').addEventListener('change',e=>{S.pub=e.target.checked;if(S.pub&&S.src==='postgres'){S.src='';$('src').value=''}draw()});
addEventListener('keydown',e=>{if(e.key==='Escape'){$('cart').classList.remove('show');$('side').classList.remove('show')}});
{
 for(const r of FIELDS)if(r.type==='chain')C[r.id]=r;else if(r.type==='table'){T[r.id]=r;order.push(r.id)}else{F.push(r)}
 // one key per field: a name used twice gets its table in front
 for(const f of F){if(FK.has(f.k))f.k=nm(f.p[0][0])+'_'+f.k;while(FK.has(f.k))f.k+='_2';FK.set(f.k,f);for(const p of f.p)AT.set(p.join(' '),f)}
 const top=['tr','ba','da','do','so','ft','xa'];order.sort((a,b)=>(top.indexOf(a)+1||99)-(top.indexOf(b)+1||99));
 aisles=['Trade','Auctions and solvers','Fees','Prices','Users and apps','Time and blocks','Gas and costs','Tokens','Raw chain data'];
 try{const o=JSON.parse(localStorage.getItem('fieldshop'));if(o)S={...S,...o}}catch{}
 S.tabs=S.tabs.filter(i=>T[i]);if(!T[S.tab])S.tab='all';S.cart=S.cart.filter(x=>cc(x.t,x.k));if(!C[S.chain])S.chain='base';
 $('chain').innerHTML=Object.keys(C).map(c=>`<option>${c}</option>`).join('');$('chain').value=S.chain;
 $('src').innerHTML='<option value="">all</option>'+Object.keys(SRC).map(s=>`<option value="${s}">${SRC[s].n}</option>`).join('');$('src').value=S.src;
 $('aisle').innerHTML='<option value="">All topics</option>'+aisles.map(a=>`<option>${a}</option>`).join('');$('aisle').value=S.aisle;
 $('q').value=S.q;$('pub').checked=S.pub;draw()
}

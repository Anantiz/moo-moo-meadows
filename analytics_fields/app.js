// The page: the paths, the list of all fields and the panels. The data is in fields.js, the links in graph.js.
'use strict';
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const SRC={dune:{n:'Dune',s:'Dune',c:'#f4795b',a:'SQL in the browser. Needs a paid plan, or the 7-day trial: the free plan only lets you view.',l:'https://dune.com/docs/resources/credits-billing/how-credits-work'},
api:{n:'Auction API',s:'API',c:'#3ecf8e',a:'Open, no key. One call per auction, order or token.',l:'https://docs.cow.fi/cow-protocol/reference/apis/orderbook'},
subgraph:{n:'Subgraph',s:'Graph',c:'#8b8cf6',a:'GraphQL. Needs a free key from The Graph.',l:'https://docs.cow.fi/reference/sdks/subgraph'},
postgres:{n:'CoW database',s:'DB',c:'#8a8a8a',a:'Private: only people working at CoW can query it.',l:'https://github.com/cowprotocol/services/blob/main/database/README.md'}};
const ICON='<svg width="15" height="15" viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M2 6h12M6.5 6v7.5"/></svg>',LOCK='<svg width="13" height="13" viewBox="0 0 16 16" role="img" aria-label="private"><rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>';
// The left panel: tables that answer the same question sit together, whatever their source.
const GROUPS=[
['Trades','tr p_trades at ft g_Trade et mt xa'],
['Orders','oo p_orders g_Order ef p_order_events p_jit_orders'],
['Auctions and bids','aa p_competition_auctions as p_proposed_solutions ao p_proposed_trade_executions'],
['Solvers and rewards','da p_reference_scores or so'],
['Fees','do p_order_execution p_fee_policies'],
['Settlements and gas','ba p_settlements g_Settlement p_settlement_executions es cs ei'],
['Quotes and slippage','p_order_quotes p_quotes sl'],
['Prices','pd ph pm pl pu an g_TokenDailyTotal g_TokenHourlyTotal g_TokenTradingEvent'],
['Tokens and pairs','tk g_Token g_Pair g_PairDaily g_PairHourly'],
['Users and apps','ad p_app_data rf us g_User'],
['Ready-made totals','g_Total g_DailyTotal g_HourlyTotal'],
['Raw chain data','tx lg tc bl']].map(([n,l])=>[n,l.split(' ')]);
let T={},F=[],C={},S={view:'path',path:[{t:'bl'}],chain:'base',far:false,q:'',aisle:'',src:'',hideDb:false,compact:true,L:true,R:true,shut:[]};
const AT=new Map();                                   // "table column" to its field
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
const ok=id=>!(S.hideDb&&T[id].src==='postgres')&&(!S.src||T[id].src===S.src);
const save=()=>{try{localStorage.setItem('fieldgraph',JSON.stringify(S))}catch{}};
const last=()=>S.path.at(-1).t;
const edge=i=>{const p=S.path[i];return i?G.out[S.path[i-1].t].find(e=>e.b===p.t&&e.x===p.x&&e.y===p.y):null};
const tag=id=>`<span class="tag" style="--c:${SRC[T[id].src].c}">${SRC[T[id].src].s}</span>`;
const clock=id=>G.hold[id].cols.find(c=>c.k==='time')?.c;
const plural=(n,w)=>n+' '+w+(n===1?'':'s');

function side(){const q=$('tq').value.trim().toLowerCase();let h='';
 for(const[g,all]of GROUPS){const L=all.filter(id=>ok(id)&&(!q||(full(id)+' '+nm(id)+' '+g).toLowerCase().includes(q)));if(!L.length)continue;
  const shut=!q&&S.shut.includes(g);
  h+=`<h3><button type="button" data-g="${g}" aria-expanded="${!shut}"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M3 1.5 6.5 5 3 8.5"/></svg><span>${g}</span><span>${L.length}</span></button></h3>`+(shut?'':L.map(id=>`<button type="button" data-start="${id}" title="${esc('Start from '+full(id)+' · '+weight(id).t)}"${S.view==='path'&&S.path[0].t===id?' aria-current="page"':''}>${ICON}<span>${esc(nm(id))}</span>${tag(id)}</button>`).join(''))}
 $('tables').innerHTML=h||'<p class="none">No table with that name.</p>'}

// ---- paths: one pane per table, each opened from a column of the one before
const ROWS=e=>e.rows==='one'?'1 row':e.rows==='token'?'1 row per token':e.rows==='if'?'1 row with '+e.need.join(' + '):'many rows';
function join(i){const e=edge(i),a=nm(e.a),b=nm(e.b),L=[];
 const eq=(x,y,op='=')=>`<div><b>${esc(a)}</b>.${esc(x)} <em>${op}</em> <b>${esc(b)}</b>.${esc(y)}</div>`;
 let h=e.kind==='cut'?`<div>date_trunc('${STEP[e.b]}', <b>${esc(a)}</b>.${esc(e.x)}) <em>=</em> <b>${esc(b)}</b>.${esc(e.y)}</div>`:eq(e.x,e.y,e.kind==='list'?'in':e.kind==='nested'?'→':'=');
 for(const q of e.also)h+=q.cut?`<div><i>and</i> date_trunc('${q.cut}', <b>${esc(a)}</b>.${esc(q.a)}) <em>=</em> <b>${esc(b)}</b>.${esc(q.b)}</div>`:`<div><i>and</i> <b>${esc(a)}</b>.${esc(q.a)} <em>${q.next?esc(q.next):'='}</em> <b>${esc(b)}</b>.${esc(q.b)}</div>`;
 const A=ALL_CHAINS.includes(e.a),B=ALL_CHAINS.includes(e.b);
 if(!e.far&&(A||B))h+=A&&B?`<div><i>and</i> <b>${esc(a)}</b>.blockchain <em>=</em> <b>${esc(b)}</b>.blockchain</div>`:`<div><i>and</i> <b>${esc(A?a:b)}</b>.blockchain <em>=</em> '${S.chain}'</div>`;
 const per=G.hold[e.a].per;
 if(e.kind==='range'&&e.a==='bl')L.push(`To keep a period, find the first and last block of your dates, then keep every row with <code>${esc(e.y)}</code> between the two. To give each row its time, match them one to one.`);
 else if(e.kind==='range'&&e.b==='bl')L.push('This gives each row the time of its block.');
 else if(e.kind==='cut')L.push(`Prices have one row per ${STEP[e.b]}, so cut the time down to the ${STEP[e.b]} first.`);
 else if(e.kind==='list')L.push('One side holds a list. Unpack it into one row per item before you match.');
 else if(e.kind==='nested')L.push('The subgraph follows this link by itself. Ask for the fields inside it.');
 if(e.rows==='many')L.push(`For each ${esc(per.split(',')[0])}, you can get several rows here.`);
 if(e.rows==='if')L.push(`Match on <code>${esc(e.y)}</code> alone and you can get several rows. Add <code>${e.need.map(esc).join('</code> and <code>')}</code> and you get at most one.`);
 if(e.rows==='one')L.push('You get at most one row here for each row before.');
 if(e.far)L.push(`${SRC[T[e.a].src].n} and ${SRC[T[e.b].src].n} are separate places. Load both, then join them on your computer.`);
 return`<div class="join"><div class="cond">${h}</div>${L.map(l=>`<p>${l}</p>`).join('')}${e.note.map(n=>`<p class="note">${esc(n)}</p>`).join('')}
 <p class="by">${e.kind==='nested'?'Declared in the subgraph schema.':e.seen.length?'CoW makes this join in '+e.seen.map(s=>`<a href="${esc(s.u)}">${esc(s.t)}</a>`).join(', ')+'.':"Matched by what the columns hold. I have no CoW query to back this one."}</p></div>`}
const order=e=>(e.seen.length?0:4)+(RAW.includes(e.b)?3:ALL_CHAINS.includes(e.b)&&!STEP[e.b]?1:0)+(e.far?8:0);
function leads(i,name){const id=S.path[i].t,been=S.path.slice(0,i+1).map(p=>p.t),nx=S.path[i+1];
 const E=links(id,S.chain,S.far).filter(e=>e.x===name&&!been.includes(e.b)).sort((a,b)=>order(a)-order(b));if(!E.length)return'';
 const one=e=>`<button type="button" class="go" data-at="${i}" data-b="${e.b}" data-x="${esc(e.x)}" data-y="${esc(e.y)}"${nx&&nx.t===e.b&&nx.x===e.x&&nx.y===e.y?' aria-current="true"':''} title="${esc(full(e.b)+' · '+T[e.b].d)}"><span>→ <b>${esc(nm(e.b))}</b>.${esc(e.y)}</span>${e.far?tag(e.b):''}<i class="${e.rows==='many'?'m':''}">${esc(ROWS(e))}</i></button>`;
 const list=(L,n)=>{const h=L.map(one),k=nx?L.findIndex(e=>e.b===nx.t&&e.x===nx.x&&e.y===nx.y):-1;n=Math.max(n,k+1);return h.length>n+1?h.slice(0,n).join('')+`<button type="button" class="more" data-more>+${h.length-n} more</button><div hidden>${h.slice(n).join('')}</div>`:h.join('')};
 if(id!=='bl'||name!=='number')return list(E,6);
 const no=E.filter(e=>!e.far&&!clock(e.b)),yes=E.filter(e=>!e.far&&clock(e.b)),far=E.filter(e=>e.far);
 return(no.length?'<s># these have no date: blocks is how you pick a period</s>'+list(no,8):'')+(yes.length?'<s># these have their own date: you can skip blocks</s>'+list(yes,5):'')+(far.length?'<s># these are in other sources</s>'+list(far,5):'')}
function pane(i){const p=S.path[i],id=p.t,t=T[id],g=G.hold[id],w=weight(id),e=edge(i),hit=e?.y||p.hit;
 const names=[...new Set([...g.cols.map(c=>c.c),...(t.src==='subgraph'?G.out[id].filter(x=>x.kind==='nested').map(x=>x.x):[])])];
 const row=n=>{const c=col(id,n)||{n,t:'you send it',d:''},f=AT.get(id+' '+n),d=c.d||f?.d||'';return`<div class="c${n===hit?' hit':''}" data-row="${esc(n)}" title="${esc(d)}"><b>${esc(n)}</b>: <i>${esc(c.t||'?')}</i>${d?` <s># ${esc(d)}</s>`:''}</div>`};
 const L=names.map(n=>[n,leads(i,n)]),on=L.filter(x=>x[1]),off=[...names.filter(n=>!on.some(x=>x[0]===n)),...t.c.map(c=>c.n).filter(n=>!names.includes(n))];
 const fan=S.path.slice(i+1).map((_,k)=>edge(i+1+k)).find(x=>x.rows==='many'&&!(x.a==='bl'&&x.kind==='range'));
 const when=clock(id),docs=[...t.docs.map(d=>[d.t,d.u]),...(t.code?[[t.src==='postgres'?'Schema notes':'Source code',t.code]]:[])];
 return`<section class="pane" aria-label="${esc(nm(id))}"><div class="ph"><h2 tabindex="-1">${esc(nm(id))}</h2>${tag(id)}${i?`<button type="button" class="x" data-cut="${i}" aria-label="Close ${esc(nm(id))}">×</button>`:''}</div>
 <div class="pb">${i?join(i):''}
 <div class="about"><p>${esc(t.d)}</p>
 <dl>${g.per?`<dt>One row per</dt><dd>${esc(g.per)}</dd>`:''}<dt>Name</dt><dd><code>${esc(full(id))}</code></dd><dt>Size</dt><dd>${W(w)}</dd>
 ${t.src==='dune'&&!LOOKUP.includes(id)?`<dt>Date</dt><dd>${when?`<code>${esc(when)}</code>${t.part&&t.part!==when?`, and <code>${esc(t.part)}</code> to keep it fast`:''}`:'None. Go through <code>blocks</code> to pick a period.'}</dd>`:''}
 ${t.route?`<dt>Ask with</dt><dd><code>${esc(t.route)}</code></dd>`:''}</dl>
 ${fan?`<p class="note">One row here becomes several in ${esc(nm(fan.b))}, so these values repeat. Don't sum them after that join.</p>`:''}${REPEATS[id]?`<p class="note">${esc(REPEATS[id])}</p>`:''}${t.note?`<p class="note">${esc(t.note)}</p>`:''}</div>
 <h3>Leads to</h3><div class="tree">${on.map(([n,h])=>row(n)+`<div class="kids">${h}</div>`).join('')||(ETHEREUM_ONLY.includes(id)&&S.chain!=='ethereum'?`<p>This table only covers Ethereum. Set the chain to ethereum to follow it.</p>`:'')||`<p>Nothing new from here${S.far?'':' on '+SRC[t.src].n+'. Tick “Other sources” to look further'}.</p>`}</div>
 ${off.length?`<h3>${on.length?'Other columns':'Columns'}</h3><div class="tree">${off.map(row).join('')}</div>`:''}
 <p class="docs">${docs.map(l=>`<a href="${esc(l[1])}">${esc(l[0])}</a>`).join('')}</p></div></section>`}
function crumbs(){$('crumbs').innerHTML=S.path.map((p,i)=>(i?`<span class="via" title="${esc(p.x+' = '+p.y)}">${esc(p.x===p.y?p.x:p.x+' = '+p.y)} →</span>`:'')+`<button type="button" data-cut="${i+1}"${i===S.path.length-1?' aria-current="true"':''}>${esc(nm(p.t))}</button>`).join('')}
function paths(){$('panes').innerHTML=S.path.map((_,i)=>pane(i)).join('');crumbs()}

// ---- what can be reached from the last table
function reach(){const from=last(),been=S.path.map(p=>p.t),q=$('rq').value.trim().toLowerCase(),words=q.split(/\s+/).filter(Boolean);
 const cols=id=>words.length?T[id].c.filter(c=>words.every(w=>(c.n+' '+(AT.get(id+' '+c.n)?.k||'')).toLowerCase().includes(w))):[];
 const named=id=>words.length&&words.every(w=>(nm(id)+' '+full(id)).toLowerCase().includes(w));
 const find=far=>routes(from,S.chain,far,been).filter(r=>!words.length||named(r.id)||cols(r.id).length);
 const R=find(S.far),more=S.far?0:find(true).length-R.length;let h='',step=0;
 const list=c=>c.length?`<span class="cs">${c.slice(0,5).map(x=>esc(x.n)).join(', ')}${c.length>5?` +${c.length-5}`:''}</span>`:'';
 const mine=words.length?been.filter(id=>cols(id).length):[];
 if(mine.length)h+='<h3>Already in your path</h3>'+mine.map(id=>`<div class="r"><span><b>${esc(nm(id))}</b></span>${list(cols(id))}</div>`).join('');
 found=R;R.forEach((r,i)=>{if(r.w.length!==step){step=r.w.length;h+=`<h3>${plural(step,'join')} away</h3>`}
  const thru=r.w.slice(0,-1).map(e=>nm(e.b)),e=r.w.at(-1);
  h+=`<button type="button" class="r" data-r="${i}"><span><b>${esc(nm(r.id))}</b>${tag(r.id)}</span>${list(cols(r.id))}<span class="how">${thru.length?'through '+thru.map(esc).join(', '):'on '+esc(e.x===e.y?e.x:e.x+' = '+e.y)}</span></button>`});
 $('found').innerHTML=(h||`<p class="none">${words.length?'No column or table with that name in reach.':'Nothing in reach.'}</p>`)+(more?`<button type="button" class="far" data-far>${more} more in other sources</button>`:'');
 $('rfrom').textContent=nm(from)}
let found=[];

// ---- all fields
const chips=P=>{const h=P.map(p=>`<button type="button" data-start="${p[0]}" data-c="${esc(p[1])}" title="${esc(full(p[0])+'  '+p[1])}">${dot(p[0])}${esc(nm(p[0]))}${T[p[0]].src==='postgres'?LOCK:''}</button>`);return P.length>4?h.slice(0,3).join('')+`<button type="button" data-more aria-label="Show ${P.length-3} more places">+${P.length-3}</button><span class="pl" hidden>${h.slice(3).join('')}</span>`:h.join('')};
const docOf=id=>{const t=T[id],d=t.docs[0];return d?`<a href="${esc(d.u)}" title="${esc(d.t)}">Docs</a>`:t.code?`<a href="${esc(t.code)}">Code</a>`:''};
const few=(h,n)=>h.length>n+1?h.slice(0,n).join('')+`<button type="button" data-more aria-label="Show ${h.length-n} more places">+${h.length-n}</button><span hidden>${h.slice(n).join('')}</span>`:h.join('');
const line=(f,c,P)=>{const d=f.d||c.d||'';return`<div class="ln"><span class="cd" title="${esc(d)}"><b>${esc(f.k)}</b>: <i>${esc(c.t||'?')}</i>${f.x?` = <u>${esc(f.x)}</u>`:''}${d?`  <s># ${esc(d)}</s>`:''}</span><span class="in">${few(P.map(p=>`<button type="button" data-start="${p[0]}" data-c="${esc(p[1])}" title="${esc(full(p[0])+'  '+p[1])}" style="--c:${SRC[T[p[0]].src].c}">${esc(nm(p[0]))}</button>`),2)}</span></div>`};
function grid(){const q=S.q.trim().toLowerCase(),words=q.split(/\s+/).filter(Boolean);let rows=[],n=0;
 for(const a of aisles){if(S.aisle&&S.aisle!==a)continue;let g=[];
  for(const f of F){if(f.a!==a)continue;const P=f.p.filter(p=>ok(p[0]));if(!P.length)continue;
   const s=(f.k+' '+f.d+' '+P.map(p=>p[1]+' '+nm(p[0])).join(' ')).toLowerCase();if(!words.every(w=>s.includes(w)))continue;
   const p=P[0],c=col(...p);n++;
   g.push([q&&f.k.includes(q)?0:1,S.compact?line(f,c,P):`<tr><td><span class="n">${esc(f.k)}</span><span class="t">${esc(c.t)}</span></td><td>${esc(f.d||c.d)}</td><td><div class="pl">${chips(P)}</div></td><td class="x">${esc(f.x)}</td><td>${W(weight(p[0]))}</td><td>${docOf(p[0])}</td></tr>`])}
  if(g.length)rows.push(S.compact?`<div class="cl sec"># --- --- --- --- --- ---\n# --- ${a.toUpperCase()}</div>`:`<tr class="ai"><td colspan="6">${a}</td></tr>`,...(q?g.sort((x,y)=>x[0]-y[0]):g).map(x=>x[1]))}
 $('grid').innerHTML=!n?`<p class="none">Nothing matches here.${S.hideDb?' The CoW database is hidden, so it may be there.':''}</p>`:S.compact?rows.join(''):`<table><colgroup><col style="width:22%"><col style="width:26%"><col style="width:22%"><col style="width:12%"><col style="width:11%"><col style="width:7%"></colgroup><thead><tr><th>field<small>type</small></th><th>what it is</th><th>where to find it</th><th>example</th><th>size</th><th>docs</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
 $('foot').innerHTML=`<span>${plural(n,'field')}</span><span>Examples come from <a href="https://basescan.org/tx/0x64fae107a0b05a6ed5d5fc9f48b4fef14625fe853ce849dfea087c83036ac643">one real trade on Base</a></span><span>Sizes measured 28 Dec 2026</span>`}
let aisles=[];

function draw(){const p=S.view==='path';document.body.classList.toggle('fields',!p);
 $('tabs').innerHTML=[['path','paths'],['fields','all_fields']].map(([v,n])=>`<div class="${S.view===v?'on':''}"><button type="button" data-view="${v}">${ICON}${n}</button></div>`).join('');
 side();if(p){paths();reach()}else grid();panels();save()}
function show(i=S.path.length-1,focus){const e=$('panes').children[i];if(!e)return;const box=$('panes');box.scrollTo({left:e.offsetLeft+e.offsetWidth-box.clientWidth,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
 if(focus)e.querySelector('h2').focus({preventScroll:true});
 if(S.path[i].hit){const b=e.querySelector('.pb'),r=e.querySelector('.hit');if(r)b.scrollTop=r.offsetTop-b.clientHeight/2}}
// Redraw the panes but leave each one scrolled where it was.
function go(path,i){const y=[...$('panes').children].map(e=>e.querySelector('.pb').scrollTop);S.path=path;S.view='path';draw();
 [...$('panes').children].forEach((e,k)=>{if(k<i&&y[k])e.querySelector('.pb').scrollTop=y[k]});show(undefined,true)}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.start){$('side').classList.remove('show');$('rq').value='';go([{t:d.start,hit:d.c}],0)}
 else if(d.b){const i=+d.at;go([...S.path.slice(0,i+1),{t:d.b,x:d.x,y:d.y}],i+1)}
 else if(d.cut){const n=+d.cut;if(n<S.path.length)go(S.path.slice(0,n),n);else show(n-1,true)}
 else if(d.r){const n=S.path.length;$('reach').classList.remove('show');go([...S.path,...found[d.r].w.map(e=>({t:e.b,x:e.x,y:e.y}))],n)}
 else if(d.view){S.view=d.view;draw()}
 else if('far'in d){S.far=$('far').checked=true;go(S.path,S.path.length)}
 else if('more'in d){b.nextElementSibling.hidden=false;b.nextElementSibling.querySelector('button')?.focus();b.remove()}
 else if(d.g){S.shut=S.shut.includes(d.g)?S.shut.filter(g=>g!==d.g):[...S.shut,d.g];side();save();[...$('tables').querySelectorAll('[data-g]')].find(x=>x.dataset.g===d.g)?.focus()}
 else if(b.id==='open')panel('R');
 else if(b.id==='menu')panel('L');
 else if(b.id==='wide'){const on=S.L||S.R;S.L=S.R=!on;panels()}});
// On a wide screen a panel takes room or folds away. On a small one it slides over the page.
const PAN={L:['side','(max-width:760px)'],R:['reach','(max-width:1180px)']};
function panels(){for(const p in PAN){const small=matchMedia(PAN[p][1]).matches,e=$(PAN[p][0]);document.body.classList.toggle('no'+p,!S[p]||p==='R'&&S.view!=='path');$(p==='L'?'menu':'open').setAttribute('aria-expanded',small?e.classList.contains('show'):S[p])}
 $('open').hidden=S.view!=='path';$('wide').setAttribute('aria-pressed',!S.L&&!S.R);save()}
function panel(p){const e=$(PAN[p][0]);if(matchMedia(PAN[p][1]).matches)e.classList.toggle('show');else S[p]=!S[p];panels()}
addEventListener('resize',panels);
$('q').addEventListener('input',e=>{S.q=e.target.value;grid();$('grid').scrollTop=0;save()});
$('tq').addEventListener('input',side);
$('rq').addEventListener('input',reach);
$('far').addEventListener('change',e=>{S.far=e.target.checked;go(S.path,S.path.length)});
$('chain').addEventListener('change',e=>{S.chain=e.target.value;S.path=fit(S.path);draw()});
$('src').addEventListener('change',e=>{S.src=e.target.value;if(S.src==='postgres')S.hideDb=$('pub').checked=false;draw()});
$('aisle').addEventListener('change',e=>{S.aisle=e.target.value;grid();save()});
$('compact').addEventListener('change',e=>{S.compact=e.target.checked;grid();save()});
$('pub').addEventListener('change',e=>{S.hideDb=e.target.checked;if(S.hideDb&&S.src==='postgres'){S.src='';$('src').value=''}draw()});
addEventListener('keydown',e=>{if(e.key==='Escape'){$('reach').classList.remove('show');$('side').classList.remove('show');panels()}});
// Keep the part of a path that still exists, after a chain change or an update of the data.
function fit(path){const out=[];for(const p of path){if(!T[p.t])break;if(out.length&&!(G.out[out.at(-1).t].some(e=>e.b===p.t&&e.x===p.x&&e.y===p.y&&usable(e,S.chain))))break;out.push(p)}return out.length?out:[{t:'bl'}]}
{
 for(const r of FIELDS)if(r.type==='chain')C[r.id]=r;else if(r.type==='table')T[r.id]=r;else F.push(r);
 const names=new Set();                               // one name per field: a name used twice gets its table in front
 for(const f of F){if(names.has(f.k))f.k=nm(f.p[0][0])+'_'+f.k;while(names.has(f.k))f.k+='_2';names.add(f.k);for(const p of f.p)AT.set(p.join(' '),f)}
 buildGraph(T);
 aisles=['Trade','Auctions and solvers','Fees','Prices','Users and apps','Time and blocks','Gas and costs','Tokens','Raw chain data'];
 try{const o=JSON.parse(localStorage.getItem('fieldgraph'));if(o)S={...S,...o}}catch{}
 if(!C[S.chain])S.chain='base';S.path=fit(S.path);
 $('chain').innerHTML=Object.keys(C).map(c=>`<option>${c}</option>`).join('');$('chain').value=S.chain;
 $('src').innerHTML='<option value="">all</option>'+Object.keys(SRC).map(s=>`<option value="${s}">${SRC[s].n}</option>`).join('');$('src').value=S.src;
 $('aisle').innerHTML='<option value="">All topics</option>'+aisles.map(a=>`<option>${a}</option>`).join('');$('aisle').value=S.aisle;
 $('q').value=S.q;$('pub').checked=S.hideDb;$('compact').checked=S.compact;$('far').checked=S.far;draw();show()
}

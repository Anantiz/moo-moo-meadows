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
let T={},F=[],C={},S={view:'path',roots:[{t:'bl',open:1}],zoom:1,chain:'base',far:false,q:'',aisle:'',src:'',hideDb:false,compact:true,L:true,shut:null};
const AT=new Map(),ID=new Map();                      // "table column" to its field, and to its number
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
const save=()=>{try{localStorage.setItem('fieldtree',JSON.stringify(S))}catch{}};
const edge=(a,k)=>G.out[a].find(e=>e.b===k.t&&e.x===k.x&&e.y===k.y);
const tag=id=>`<span class="tag" style="--c:${SRC[T[id].src].c}">${SRC[T[id].src].s}</span>`;
const clock=id=>G.hold[id].cols.find(c=>c.k==='time')?.c;
const plural=(n,w)=>n+' '+w+(n===1?'':'s');

function side(){const q=$('tq').value.trim().toLowerCase();let h='';
 for(const[g,all]of GROUPS){const L=all.filter(id=>ok(id)&&(!q||(full(id)+' '+nm(id)+' '+g).toLowerCase().includes(q)));if(!L.length)continue;
  const shut=!q&&S.shut.includes(g);
  h+=`<h3><button type="button" data-g="${g}" aria-expanded="${!shut}"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M3 1.5 6.5 5 3 8.5"/></svg><span>${g}</span><span>${L.length}</span></button></h3>`+(shut?'':L.map(id=>`<button type="button" data-start="${id}" title="${esc('Start from '+full(id)+' · '+weight(id).t)}"${S.view==='path'&&S.roots.some(n=>n.t===id)?' aria-current="page"':''}>${ICON}<span>${esc(nm(id))}</span>${tag(id)}</button>`).join(''))}
 $('tables').innerHTML=h||'<p class="none">No table with that name.</p>'}

// ---- the tree: every opened table stays until its own button closes it, and a table can be open in many places.
// A node: t table, open, how (the join is shown), notes, and c: its opened columns, {column: {open, all, k: [nodes]}}.
// A closed node keeps what was under it, so opening it again brings it all back.
function join(e){const a=nm(e.a),b=nm(e.b),L=[];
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
const leads=id=>{const by=new Map();for(const c of new Set([...G.hold[id].cols.map(c=>c.c),...G.out[id].map(e=>e.x)])){const E=links(id,S.chain,S.far).filter(e=>e.x===c).sort((a,b)=>order(a)-order(b));if(E.length)by.set(c,E)}return by};
const no=k=>`<u data-id="${ID.get(k)}">${ID.get(k)??''}</u>`;
let N=[],UP=[];                                       // the nodes on the page, and the node each one hangs from
function node(n,up,e){const i=N.push(n)-1,id=n.t,t=T[id],by=leads(id);UP[i]=up;
 const color=`style="--c:${SRC[t.src].c}"`;
 if(!n.open)return`<button type="button" class="end" data-open="${i}" ${color} title="${esc(t.d)}">${no(id)}${esc(nm(id))}${n.c?'<i>+</i>':''}</button>`;
 // The columns that lead somewhere come first, in color. The rest are plain text.
 const pk=(G.hold[id].ids[0]||[]).flatMap(k=>G.hold[id].cols.filter(c=>c.k===k).slice(0,1).map(c=>c.c));
 const names=[...by.keys(),...t.c.map(c=>c.n).filter(c=>!by.has(c))],outs=[];
 const row=c=>{const x=col(id,c),d=x?.d||AT.get(id+' '+c)?.d||'',key=pk.includes(c)?'PK':by.has(c)?'FK':'',on=by.has(c)&&n.c?.[c]?.open;if(on)outs.push(c);
  const h=`${no(id+' '+c)}<b>${esc(c)}</b><i>${/^not /.test(x?.t)?'':esc(x?.t||'')}</i><em>${key}</em>`,cl=c===n.hit?' hit':'';
  return by.has(c)?`<div class="row${on?' on':''}${cl} ${key.toLowerCase()}" data-row="${i} ${esc(c)}"><button type="button" class="c" data-n="${i}" data-col="${esc(c)}" aria-expanded="${!!on}" title="${esc(d)}">${h}</button>${on?`<button type="button" class="min" data-n="${i}" data-shut="${esc(c)}" title="Collapse" aria-label="Collapse ${esc(c)}">−</button>`:''}</div>`:`<div class="row c${cl}" title="${esc(d)}">${h}</div>`};
 const rows=names.map(row).join('');
 return`<div class="node"><div class="cardbox" data-card="${i}" ${color}><div class="head">${no(id)}<h2 tabindex="-1" title="${esc(t.d)}">${esc(nm(id))}</h2>${tag(id)}<button type="button" class="min" data-min="${i}" title="Collapse" aria-label="Collapse ${esc(nm(id))}">−</button>${up<0?`<button type="button" class="min" data-drop="${i}" title="Remove" aria-label="Remove ${esc(nm(id))}">×</button>`:''}</div>
 ${e?`<button type="button" class="how" data-how="${i}" aria-expanded="${!!n.how}">${n.how?'▾':'▸'} on ${esc(e.x===e.y?e.x:e.x+' = '+e.y)}</button>${n.how?join(e):''}`:''}
 <p class="per">${G.hold[id].per?`one row per ${esc(G.hold[id].per)}<br>`:''}${esc(weight(id).t)}</p>${rows}
 ${by.size?'':`<p>${ETHEREUM_ONLY.includes(id)&&S.chain!=='ethereum'?'Only covers Ethereum. Change the chain to follow it.':S.far?'Leads nowhere.':'Leads nowhere on '+SRC[t.src].n+'. Try “Other sources”.'}</p>`}${about(n,i)}</div>
 ${outs.length?`<div class="outs">${outs.map(c=>branch(n,i,c,by.get(c))).join('')}</div>`:''}</div>`}
function branch(n,i,c,E){const b=n.c[c],kid=e=>b.k.find(k=>k.t===e.b&&k.y===e.y),few=!b.all&&E.length>7?E.slice(0,6):E,L=E.filter(e=>few.includes(e)||kid(e));
 return`<div class="out" data-from="${i} ${esc(c)}">${L.map(e=>{const k=kid(e);if(k)return node(k,i,e);
  return`<button type="button" class="end" data-n="${i}" data-from-col="${esc(c)}" data-b="${e.b}" data-y="${esc(e.y)}" style="--c:${SRC[T[e.b].src].c}" title="${esc(T[e.b].d)}">${no(e.b)}${esc(nm(e.b))}${E.some(z=>z!==e&&z.b===e.b)?`<i>${esc(e.y)}</i>`:''}${e.far?`<i>${SRC[T[e.b].src].s}</i>`:''}</button>`}).join('')}${L.length<E.length?`<button type="button" class="dim" data-n="${i}" data-all="${esc(c)}">${E.length-L.length} more</button>`:''}</div>`}
function about(n,i){const id=n.t,t=T[id],when=clock(id),docs=[...t.docs.map(d=>[d.t,d.u]),...(t.code?[[t.src==='postgres'?'Schema notes':'Source code',t.code]]:[])];
 return`<details data-notes="${i}"${n.notes?' open':''}><summary>notes and docs</summary><p>${esc(t.d)}</p><p><code>${esc(full(id))}</code></p>
 ${t.src==='dune'&&!LOOKUP.includes(id)?`<p>${when?`Date: <code>${esc(when)}</code>${t.part&&t.part!==when?`. Filter on <code>${esc(t.part)}</code> too, to keep it fast.`:''}`:'No date column. Go through <code>blocks</code> to pick a period.'}</p>`:''}
 ${t.route?`<p>Ask with <code>${esc(t.route)}</code></p>`:''}${REPEATS[id]?`<p class="note">${esc(REPEATS[id])}</p>`:''}${t.note?`<p class="note">${esc(t.note)}</p>`:''}
 ${docs.length?`<p class="docs">${docs.map(l=>`<a href="${esc(l[1])}">${esc(l[0])}</a>`).join('')}</p>`:''}</details>`}
function paths(){N=[];UP=[];$('tree').innerHTML=S.roots.map(n=>node(n,-1)).join('');$('map').style.zoom=S.zoom;$('pct').textContent=Math.round(S.zoom*100)+'%';
 // A number that shows in several places is lit, so the repeats stand out.
 const seen={};for(const u of $('tree').querySelectorAll('u'))(seen[u.dataset.id]??=[]).push(u);for(const k in seen)if(seen[k].length>1)seen[k].forEach(u=>u.className='twice');
 if(!N[S.at])S.at=0;$('tree').querySelector(`[data-card="${S.at}"]`)?.classList.add('at');$('rq').placeholder=N.length?'Find a column from '+nm(N[S.at].t):'Pick a table on the left';wires()}
// One line from each opened column to every table it leads to.
function wires(){const m=$('map').getBoundingClientRect(),z=S.zoom,at=e=>{const b=e.getBoundingClientRect();return{l:(b.left-m.left)/z,r:(b.right-m.left)/z,y:((b.top+b.bottom)/2-m.top)/z}};let d='';
 for(const o of $('tree').querySelectorAll('.out')){const s=at([...$('tree').querySelectorAll('.row.on')].find(r=>r.dataset.row===o.dataset.from)),x=at(o).l-22;
  d+=`M${s.r} ${s.y}H${x}`;for(const k of o.children)if(!k.classList.contains('dim')){const e=at(k.querySelector('.head')||k);d+=`M${x} ${s.y}V${e.y}H${e.l}`}}
 $('wires').innerHTML=`<path d="${d}"/>`}

// ---- what can be reached from the table used last
function reach(){const from=N[S.at]?.t,q=$('rq').value.trim().toLowerCase(),words=q.split(/\s+/).filter(Boolean);$('found').hidden=!q||!from;if(!q||!from)return;
 const cols=id=>words.length?T[id].c.filter(c=>words.every(w=>(c.n+' '+(AT.get(id+' '+c.n)?.k||'')).toLowerCase().includes(w))):[];
 const named=id=>words.length&&words.every(w=>(nm(id)+' '+full(id)).toLowerCase().includes(w));
 const find=far=>routes(from,S.chain,far).filter(r=>!words.length||named(r.id)||cols(r.id).length);
 const R=find(S.far),more=S.far?0:find(true).length-R.length;let h='',step=0;
 const list=c=>c.length?`<span class="cs">${c.slice(0,5).map(x=>esc(x.n)).join(', ')}${c.length>5?` +${c.length-5}`:''}</span>`:'';
 const mine=[from].filter(id=>cols(id).length);
 if(mine.length)h+='<h3>In this table</h3>'+mine.map(id=>`<div class="r"><span><b>${esc(nm(id))}</b></span>${list(cols(id))}</div>`).join('');
 found=R;R.forEach((r,i)=>{if(r.w.length!==step){step=r.w.length;h+=`<h3>${plural(step,'join')} away</h3>`}
  const thru=r.w.slice(0,-1).map(e=>nm(e.b)),e=r.w.at(-1);
  h+=`<button type="button" class="r" data-r="${i}"><span><b>${esc(nm(r.id))}</b>${tag(r.id)}</span>${list(cols(r.id))}<span class="how">${thru.length?'through '+thru.map(esc).join(', '):'on '+esc(e.x===e.y?e.x:e.x+' = '+e.y)}</span></button>`});
 $('found').innerHTML=(h||`<p class="none">${words.length?'No column or table with that name in reach of '+esc(nm(from))+'.':'Nothing in reach.'}</p>`)+(more?`<button type="button" class="far" data-far>${more} more in other sources</button>`:'');}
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
// Draw again, then bring what just opened into view.
function go(n,column,focus){S.view='path';$('rq').value='';S.at=0;draw();if(n&&N.includes(n)){S.at=N.indexOf(n);draw()}
 const i=S.at,box=$('stage'),q=s=>[...$('tree').querySelectorAll(s)],card=q(`[data-card="${i}"]`)[0]||q(`[data-open="${i}"]`)[0];if(!card)return;
 const out=column&&q('.out').find(o=>o.dataset.from===i+' '+column),v=box.getBoundingClientRect(),a=(out||card).getBoundingClientRect(),c=card.getBoundingClientRect(),pad=20;
 const w=out?Math.max(...[...out.children].map(k=>k.getBoundingClientRect().left))+200:a.right;
 let x=0,y=0;if(w+pad>v.right)x=w+pad-v.right;if(!(out&&small())&&c.left-x<v.left+pad)x=c.left-v.left-pad;
 if(a.bottom+pad>v.bottom)y=a.bottom+pad-v.bottom;if(a.top-y<v.top+pad)y=a.top-v.top-pad;
 box.scrollBy({left:x,top:y,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
 (focus&&q(focus)[0]||(out?q('.row .c').find(r=>r.dataset.n==i&&r.dataset.col===column):card.querySelector('h2'))||card).focus({preventScroll:true})}
// Open a table under a column, or find it there.
function grow(n,x,t,y){const b=((n.c??={})[x]??={k:[]});b.open=1;let k=b.k.find(k=>k.t===t&&k.y===y);if(!k)b.k.push(k={t,x,y});k.open=1;return k}
const zoom=z=>{S.zoom=Math.min(1.4,Math.max(.3,Math.round(z*10)/10));paths();save()};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 const n=N[d.n];
 if(d.start){$('side').classList.remove('show');let k=S.roots.find(k=>k.t===d.start);if(!k)S.roots.push(k={t:d.start});k.open=1;k.hit=d.c;const lead=d.c&&leads(k.t).has(d.c);if(lead)((k.c??={})[d.c]??={k:[]}).open=1;go(k,lead&&d.c)}
 else if(d.col){((n.c??={})[d.col]??={k:[]}).open=1;go(n,d.col)}
 else if(d.shut){n.c[d.shut].open=0;go(n,null,`[data-n="${d.n}"][data-col="${d.shut}"]`)}
 else if(d.all){n.c[d.all].all=1;go(n,d.all)}
 else if(d.b)go(grow(n,d.fromCol,d.b,d.y));
 else if(d.open){N[d.open].open=1;go(N[d.open])}
 else if(d.min){N[d.min].open=0;go(N[d.min],null,`[data-open="${d.min}"]`)}
 else if(d.drop){S.roots=S.roots.filter(k=>k!==N[d.drop]);go(S.roots.at(-1))}
 else if(d.how){const k=N[d.how];k.how=!k.how;go(k,null,`[data-how="${d.how}"]`)}
 else if(d.zoom)zoom(d.zoom==='1'?1:S.zoom+ +d.zoom);
 else if(d.r){let k=N[S.at];k.open=1;for(const e of found[d.r].w)k=grow(k,e.x,e.b,e.y);go(k)}
 else if(d.view){S.view=d.view;draw()}
 else if('far'in d){S.far=$('far').checked=true;draw();$('rq').focus()}
 else if('more'in d){b.nextElementSibling.hidden=false;b.nextElementSibling.querySelector('button')?.focus();b.remove()}
 else if(d.g){S.shut=S.shut.includes(d.g)?S.shut.filter(g=>g!==d.g):[...S.shut,d.g];side();save();[...$('tables').querySelectorAll('[data-g]')].find(x=>x.dataset.g===d.g)?.focus()}
 else if(b.id==='menu')panel()});
// On a wide screen the table list takes room or folds away. On a small one it slides over the page.
const small=()=>matchMedia('(max-width:760px)').matches;
function panels(){document.body.classList.toggle('noL',!S.L);$('menu').setAttribute('aria-expanded',small()?$('side').classList.contains('show'):S.L);if(S.view==='path')wires();save()}
function panel(){if(small())$('side').classList.toggle('show');else S.L=!S.L;panels()}
addEventListener('resize',panels);
$('q').addEventListener('input',e=>{S.q=e.target.value;grid();$('grid').scrollTop=0;save()});
$('tq').addEventListener('input',side);
$('tree').addEventListener('toggle',e=>{const n=N[e.target.dataset.notes];if(n){n.notes=e.target.open;wires();save()}},true);
// Point at a table or a column to see every other place it is open.
$('tree').addEventListener('mouseover',e=>{const u=e.target.closest('.row,.end,.head')?.querySelector('u');for(const o of $('tree').querySelectorAll('.same'))o.classList.remove('same');if(u?.className)for(const o of $('tree').querySelectorAll(`u[data-id="${u.dataset.id}"]`))o.closest('.row,.end,.head').classList.add('same')});
// Drag the background to move around.
$('stage').addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button||e.target.closest('.cardbox,button'))return;const s=$('stage'),x=e.clientX+s.scrollLeft,y=e.clientY+s.scrollTop;if(e.offsetX>s.clientWidth&&e.target===s)return;e.preventDefault();s.setPointerCapture(e.pointerId);s.classList.add('drag');
 const move=e=>{s.scrollLeft=x-e.clientX;s.scrollTop=y-e.clientY},end=()=>{s.classList.remove('drag');s.removeEventListener('pointermove',move)};s.addEventListener('pointermove',move);s.addEventListener('pointerup',end,{once:true});s.addEventListener('pointercancel',end,{once:true})});
$('rq').addEventListener('input',reach);
$('far').addEventListener('change',e=>{S.far=e.target.checked;draw()});
$('chain').addEventListener('change',e=>{S.chain=e.target.value;draw()});
$('src').addEventListener('change',e=>{S.src=e.target.value;if(S.src==='postgres')S.hideDb=$('pub').checked=false;draw()});
$('aisle').addEventListener('change',e=>{S.aisle=e.target.value;grid();save()});
$('compact').addEventListener('change',e=>{S.compact=e.target.checked;grid();save()});
$('pub').addEventListener('change',e=>{S.hideDb=e.target.checked;if(S.hideDb&&S.src==='postgres'){S.src='';$('src').value=''}draw()});
addEventListener('keydown',e=>{if(e.key==='Escape'){$('rq').value='';reach();$('side').classList.remove('show');panels()}});
// Drop what the data no longer has. A chain or a source that hides a link keeps it for later.
const fit=n=>{for(const c in n.c||{})n.c[c].k=n.c[c].k.filter(k=>T[k.t]&&edge(n.t,k)&&fit(k));return true};
{
 for(const r of FIELDS)if(r.type==='chain')C[r.id]=r;else if(r.type==='table')T[r.id]=r;else F.push(r);
 const names=new Set();                               // one name per field: a name used twice gets its table in front
 for(const f of F){if(names.has(f.k))f.k=nm(f.p[0][0])+'_'+f.k;while(names.has(f.k))f.k+='_2';names.add(f.k);for(const p of f.p)AT.set(p.join(' '),f)}
 // The numbers: tables from 1, columns from 101, in the order of fields.js.
 let a=0,b=100;for(const t in T)ID.set(t,++a);for(const t in T)for(const c of T[t].c)ID.set(t+' '+c.n,++b);
 buildGraph(T);for(const t in T)for(const c of G.hold[t].cols)if(!ID.has(t+' '+c.c))ID.set(t+' '+c.c,++b);
 aisles=['Trade','Auctions and solvers','Fees','Prices','Users and apps','Time and blocks','Gas and costs','Tokens','Raw chain data'];
 try{const o=JSON.parse(localStorage.getItem('fieldtree'));if(o)S={...S,...o}}catch{}
 if(!C[S.chain])S.chain='base';S.roots=S.roots.filter(n=>T[n.t]&&fit(n));S.shut??=GROUPS.map(g=>g[0]);
 $('chain').innerHTML=Object.keys(C).map(c=>`<option>${c}</option>`).join('');$('chain').value=S.chain;
 $('src').innerHTML='<option value="">all</option>'+Object.keys(SRC).map(s=>`<option value="${s}">${SRC[s].n}</option>`).join('');$('src').value=S.src;
 $('aisle').innerHTML='<option value="">All topics</option>'+aisles.map(a=>`<option>${a}</option>`).join('');$('aisle').value=S.aisle;
 $('q').value=S.q;$('pub').checked=S.hideDb;$('compact').checked=S.compact;$('far').checked=S.far;draw();document.fonts?.ready.then(()=>S.view==='path'&&wires())
}

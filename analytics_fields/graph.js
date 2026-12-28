// The graph behind the page: which table leads to which, through which column. No drawing here.
// Nobody declares foreign keys on Dune, so a link exists when two columns hold the same thing.
'use strict';
// table id: [one row per, what identifies a row (any one of these), what each column holds]
// "thing:column". A * means the column holds a list. The things are explained in THINGS.
const HOLDS={
bl:['block','block','block:number time:time'],
tx:['transaction, CoW or not','tx','tx:hash block:block_number time:block_time solver:from'],
lg:['event, CoW or not','tx+log','tx:tx_hash block:block_number time:block_time log:index'],
tc:['internal call, CoW or not','','tx:tx_hash block:block_number time:block_time'],
tr:['order filled in a transaction','order+tx tx+log','order:order_uid tx:tx_hash block:block_number time:block_time log:evt_index token:sell_token_address token:buy_token_address app:app_data trader:trader'],
ba:['settlement transaction','tx','tx:tx_hash block:block_number time:block_time solver:solver_address'],
so:['solver address','solver','solver:address'],
ef:['native ETH order','order','order:order_uid tx_placed:tx_hash block:block_number time:block_time token:buy_token app:app_hash trader:sender quote:quote_id'],
ad:['app data hash','app','app:app_hash'],
or:['order filled in a transaction','order+tx','order:order_uid tx:tx_hash block:block_number solver:solver solver:quote_solver'],
sl:['order filled in a block','order+block','order:order_uid block:block_number time:block_time'],
rf:['trader','trader','trader:trader'],
mt:['trade','tx+log','tx:tx_hash time:block_time log:evt_index token:token_sold_address token:token_bought_address trader:taker'],
xa:['trade, on any aggregator','','tx:tx_hash time:block_time log:evt_index token:token_sold_address token:token_bought_address trader:taker'],
et:['Trade event','tx+log order+tx','order:orderUid tx:evt_tx_hash block:evt_block_number time:evt_block_time log:evt_index token:sellToken token:buyToken trader:owner'],
es:['Settlement event','tx','tx:evt_tx_hash block:evt_block_number time:evt_block_time solver:solver'],
ei:['contract a settlement called','','tx:evt_tx_hash block:evt_block_number time:evt_block_time'],
cs:['call to settle(), failed ones included','','tx:call_tx_hash block:call_block_number time:call_block_time'],
da:['winning solution','auction+solver+tx tx','block:block_deadline block:block_number auction:auction_id solver:solver tx:tx_hash env:environment'],
do:['order filled in an auction','order+tx order+auction','block:block_number order:order_uid tx:tx_hash auction:auction_id solver:solver solver:quote_solver token:protocol_fee_token env:environment'],
ft:['order filled in a transaction','order+tx','order:order_uid tx:tx_hash time:block_time token:sell_token_address token:buy_token_address trader:trader'],
pm:['token and minute','token+time','token:contract_address time:timestamp'],
ph:['token and hour','token+time','token:contract_address time:timestamp'],
pd:['token and day','token+time','token:contract_address time:timestamp'],
pu:['token and minute','token+time','token:contract_address time:minute'],
pl:['token','token','token:contract_address'],
tk:['token','token','token:contract_address'],
aa:['auction','auction','auction:auctionId block:auctionStartBlock block:auctionDeadlineBlock order*:auction.orders[] tx*:transactionHashes[]'],
as:['bid, losing ones included','auction+solution','auction:auctionId solver:solutions[].solverAddress tx:solutions[].txHash'],
ao:['order inside a bid','auction+solution+order','auction:auctionId order:solutions[].orders[].id token:solutions[].orders[].sellToken token:solutions[].orders[].buyToken'],
at:['order filled in a transaction','order+tx','order:orderUid tx:txHash block:blockNumber log:logIndex token:sellToken token:buyToken trader:owner'],
oo:['order, filled or not','order','order:uid app:appData token:sellToken token:buyToken trader:owner solver:quote.solver'],
an:['token you ask about','token','token:{token}'],
us:['wallet you ask about','trader','trader:{address}'],
p_orders:['order, filled or not','order','order:uid app:app_data token:sell_token token:buy_token trader:owner'],
p_trades:['Trade event','block+log','block:block_number log:log_index order:order_uid'],
p_settlements:['Settlement event','block+log_settle tx auction+solution','auction:auction_id tx:tx_hash block:block_number solver:solver solution:solution_uid log_settle:log_index'],
p_settlement_executions:['attempt to settle a winning solution','auction+solver+solution','auction:auction_id solver:solver solution:solution_uid block:start_block block:end_block block:deadline_block'],
p_order_execution:['order filled in an auction','order+auction','order:order_uid auction:auction_id block:block_number token:executed_fee_token'],
p_order_quotes:['order','order','order:order_uid quote:quote_id solver:solver'],
p_order_events:['step in the life of an order','','order:order_uid'],
p_fee_policies:['fee rule applied to an order in an auction','','auction:auction_id order:order_uid'],
p_competition_auctions:['auction','auction','auction:id block:block block:deadline order*:order_uids'],
p_proposed_solutions:['bid, losing ones included','auction+solution','auction:auction_id solver:solver solution:uid'],
p_proposed_trade_executions:['order inside a bid','auction+solution+order','auction:auction_id solution:solution_uid order:order_uid'],
p_reference_scores:['winning solver in an auction','auction+solver','auction:auction_id solver:solver'],
p_jit_orders:['order brought by a solver','block+log','order:uid block:block_number log:log_index app:app_data token:sell_token token:buy_token trader:owner'],
p_app_data:['app data hash','app','app:contract_app_data'],
p_quotes:['quote, deleted once it expires','quote','quote:id token:sell_token token:buy_token solver:solver'],
g_User:['wallet','trader','trader:id'],
g_Token:['token','token','token:id'],
g_Order:['order','order','order:id'],
g_Trade:['Trade event','','tx:txHash'],
g_Settlement:['settlement transaction','tx','tx:id'],
g_Total:['','',''],g_DailyTotal:['day','',''],g_HourlyTotal:['hour','',''],
g_TokenDailyTotal:['token and day','',''],g_TokenHourlyTotal:['token and hour','',''],g_TokenTradingEvent:['token in a trade','',''],
g_Pair:['token pair','',''],g_PairDaily:['pair and day','',''],g_PairHourly:['pair and hour','','']};
// The things that identify one event join any two tables that hold them.
// The others are shared by thousands of rows, so they only lead to or from the table that has one row for each.
const EVENTS=['order','tx','auction'];
const SHARED=['block','solver','token','app','trader','quote'];
const ALSO=['env','auction','solver','solution','order','tx','log'];     // what can tighten a match
const ALL_CHAINS=['mt','xa','ft','pm','ph','pd','pu','pl','tk'];          // these need blockchain = '...'
const ETHEREUM_ONLY=['or','sl','rf'];
const STEP={pm:'minute',pu:'minute',ph:'hour',pd:'day'};                  // how each price table cuts time
const RAW=['tx','lg','tc','bl'];
const LOOKUP=['pm','ph','pd','pu','pl','tk','so','ad','rf','an','us','p_app_data','g_User','g_Token']; // good to end on, poor to pass through

// CoW's own queries that make the same join: [tables, thing, file, lines]
const REPO='https://github.com/cowprotocol/dune-queries/blob/75b4aff7662d7cae47cb3e69c04ae64a0cee695b/cowprotocol/';
const SEEN=[
['bl do','block','accounting/rewards/excluded_auctions_from_rewards_query_4842868.sql','9-22'],
['bl do','block','accounting/cost_coverage/cost_coverage_2601653.sql','146-149'],
['bl da','block','alerts/solver_daily_revert_rate_base_query_6228775.sql','11-14'],
['bl da','block','accounting/rewards/auction_data_5270914.sql','65-67'],
['bl tr','block','accounting/payouts/data_consistency_orders_table_5957426.sql','1-10'],
['bl pd','time','accounting/rewards/reward_capping_experiments/rewards_per_auction_5787562.sql','69-72'],
['da do','auction solver tx','accounting/rewards/reward_capping_experiments/rewards_per_auction_5787562.sql','62-64'],
['do tr','order tx','accounting/fees/classified_fees_4058574.sql','32-34'],
['ba da','tx','accounting/rewards/auction_data_5270914.sql','38-39'],
['ba or','tx','solver_dashboard/deprecated_queries/solver_rewards_totals_1821285.sql','65-70'],
['ba so','solver','solver_dashboard/batch_settlement_info_1373033.sql','62-64'],
['do so','solver','revenue/daily_revenue_by_solver_per_chain_4515000.sql','20-21'],
['tx so','solver','solver_dashboard/cost_coverage_production_solver_1372758.sql','35-41'],
['tx pm','time','solver_dashboard/cost_coverage_production_solver_1372758.sql','35-38'],
['ef et','order','ethflow/missing_refunds_4904398.sql','25-27'],
['ef ad','app','ethflow/missing_refunds_4904398.sql','28-29'],
['tr ad','app','revenue/trade_revenue_per_chain_4217030.sql','24-27'],
['mt pu','token','execution_quality/markout/cow_markout_6031665.sql','20-30']];
// Things worth knowing before using a link: "tables thing" or "table.column"
const NOTES={
'da.block_deadline':'CoW counts an auction in a period by this column, not by block_number.',
'da.block_number':'Empty when the winning solution never landed on chain. Filter periods on block_deadline to keep those.',
'da tx':'tx_hash is empty when the winning solution never landed on chain, so those rows find no match.',
'aa tx':'Empty when nothing was settled.','as tx':'Only filled for winning bids that were settled.',
'ad app':"CoW's own queries use dune.cowprotocol.dim_app_data here. It covers every chain, so it also needs a blockchain filter.",
'tx.from':'Only settlement transactions are sent by a solver. Any other transaction finds no match.',
'an token':'This is the price now, not at the time of the trade.',
'env':'prod and barn each run their own auctions, so match environment too.',
'notime':'This table has no time, so you can\'t tell which price to take. Go through a table that has one first.',
'pick':'You choose the token yourself, for example WETH to turn native amounts into dollars.',
'quote':'Quotes are deleted once they expire, so old orders find no match.',
'p_settlements p_trades':'Trades have no transaction hash here. The settlement of a trade is the first one after it in the same block.'};
// Columns whose value repeats inside the table itself
const REPEATS={da:"reference_score, uncapped_payment_native_token and capped_payment are per auction and solver. They repeat when a solver wins with several solutions, so CoW groups by them before it sums."};

const THINGS={order:'order',tx:'transaction',auction:'auction',block:'block',time:'moment',solver:'solver',token:'token',app:'app data hash',trader:'wallet',quote:'quote'};
const G={out:{},hold:{}};
const wants=s=>s.split('+');

function buildGraph(T){
 for(const id in HOLDS){const[per,keys,cols]=HOLDS[id];
  G.hold[id]={per,ids:keys.split(' ').filter(Boolean).map(wants),cols:cols.split(' ').filter(Boolean).map(s=>{const i=s.indexOf(':'),k=s.slice(0,i);return{k:k.replace('*',''),c:s.slice(i+1),list:k.endsWith('*')}})};G.out[id]=[]}
 const ids=Object.keys(HOLDS),has=(id,k)=>G.hold[id].cols.some(x=>x.k===k),first=(id,k)=>G.hold[id].cols.find(x=>x.k===k)?.c;
 const one=(id,ks)=>G.hold[id].ids.some(set=>set.every(k=>ks.includes(k)));
 const seen=(a,b,k)=>SEEN.filter(s=>{const t=s[0].split(' ');return t.includes(a)&&t.includes(b)&&s[1].split(' ').includes(k)}).map(s=>({t:s[2].split('/').at(-1).replace(/(_query)?_\d+\.sql$/,''),u:REPO+s[2]+'#L'+s[3].replace('-','-L')}));
 const add=(a,b,k,x,y,more={})=>{
  const shared=ALSO.filter(q=>q!==k&&has(a,q)&&has(b,q)&&!G.hold[a].cols.concat(G.hold[b].cols).some(c=>c.k===q&&c.list)),also=shared.map(q=>({a:first(a,q),b:first(b,q),k:q}));
  const got=[k];if(STEP[b]&&k==='token'&&has(a,'time')){also.push({a:first(a,'time'),b:first(b,'time'),k:'time',cut:STEP[b]});got.push('time')}
  const need=G.hold[b].ids.filter(s=>s.every(q=>got.includes(q)||shared.includes(q))).map(s=>s.filter(q=>!got.includes(q))).sort((m,n)=>m.length-n.length)[0];
  const note=[NOTES[a+'.'+x.c],NOTES[b+'.'+y.c],NOTES[[a,b].sort().join(' ')],NOTES[a+' '+k],NOTES[b+' '+k],NOTES[k],k==='auction'&&has(a,'env')&&has(b,'env')&&NOTES.env,STEP[b]&&k==='token'&&!has(a,'time')&&NOTES.notime,STEP[b]&&k==='time'&&NOTES.pick].filter(Boolean);
  G.out[a].push({a,b,k,x:x.c,y:y.c,also,note:[...new Set(note)],rows:x.list||y.list?'many':STEP[b]&&k==='time'?'token':one(b,got)?'one':need?'if':'many',need:need?.map(q=>first(b,q)),
   kind:x.list||y.list?'list':k==='block'?'range':k==='time'?'cut':'same',far:T[a].src!==T[b].src,seen:seen(a,b,k),...more})};
 for(const a of ids)for(const b of ids){if(a===b)continue;const sub=T[a].src==='subgraph'&&T[b].src==='subgraph';if(sub)continue;
  for(const x of G.hold[a].cols)for(const y of G.hold[b].cols){if(x.k!==y.k)continue;
   if(EVENTS.includes(x.k)||SHARED.includes(x.k)&&(owns(a,x.k)||owns(b,x.k)))add(a,b,x.k,x,y);
   else if(x.k==='time'&&STEP[b]&&!STEP[a]&&!has(a,'token')&&T[a].src==='dune')add(a,b,'time',x,y)}}
 // a trade and its settlement share a block, not a hash
 for(const[a,b,rows]of[['p_trades','p_settlements','one'],['p_settlements','p_trades','many']])add(a,b,'block',{c:'block_number'},{c:'block_number'},{rows,kind:'same',also:[{a:'log_index',b:'log_index',k:'log',next:a==='p_trades'?'<':'>'}]});
 // the subgraph links its entities itself: follow the name
 for(const a of ids)if(T[a].src==='subgraph')for(const c of T[a].c){const b='g_'+c.t.replace(/[\[\]!]/g,'');if(T[b])
  G.out[a].push({a,b,k:'nested',x:c.n,y:'id',also:[],note:[],rows:c.t.includes('[')?'many':'one',kind:'nested',far:false,seen:[]})}}
function owns(id,k){return G.hold[id].ids.some(s=>s.every(q=>q===k||q==='time'))}

const usable=(e,chain)=>chain==='ethereum'||!ETHEREUM_ONLY.includes(e.b)&&!ETHEREUM_ONLY.includes(e.a);
const links=(id,chain,far)=>(G.out[id]||[]).filter(e=>usable(e,chain)&&(far||!e.far));
// The shortest way from one table to every other. Joins that CoW makes itself win over the others.
function routes(from,chain,far,skip=[]){const cost={[from]:0},way={[from]:[]},left=new Set([from]);
 while(left.size){const id=[...left].sort((a,b)=>cost[a]-cost[b])[0];left.delete(id);
  for(const e of links(id,chain,far)){if(skip.includes(e.b)&&e.b!==from)continue;
   const c=cost[id]+1+(e.seen.length?0:.2)+(e.rows==='one'?0:.05)+(e.far?.6:0)+(e.kind==='list'?.1:0)+(id===from?0:RAW.includes(id)?.4:LOOKUP.includes(id)?3:0);
   if(!(e.b in cost)||c<cost[e.b]-1e-9){cost[e.b]=c;way[e.b]=[...way[id],e];left.add(e.b)}}}
 delete way[from];return Object.entries(way).map(([id,w])=>({id,w,c:cost[id]})).sort((a,b)=>a.w.length-b.w.length||a.c-b.c)}

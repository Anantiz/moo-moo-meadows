import sys; sys.path.insert(0,'vendor/circuit-breaker-validator')
import json
from hexbytes import HexBytes as H
from circuit_breaker_validator.check_tx import check_solver,check_orders,check_execution
from circuit_breaker_validator.models import *
o=json.load(open('spike/out.json')); E=10**18
def bid(uids,tx,s,a): return OffchainSettlementData(a,H(s),[OffchainTrade(H(uids[0]),E,2985*E,0),OffchainTrade(H(uids[1]),1500*E,-(-1500*E//2985),0)],{},H(tx))
for k in('honest','cheat'):
    r=o[k]; tr=[OnchainTrade(H(t['orderUid']),int(t['sellAmount']),int(t['buyAmount']),H(t['owner']),H(t['sellToken']),H(t['buyToken']),0,0,'sell') for t in r['trades']]
    on=OnchainSettlementData(r['auction'],H(r['tx']),r['block'],H(r['solver']),tr,Hooks()); off=bid([t['orderUid'] for t in r['trades']],r['tx'],r['solver'],r['auction'])
    print(k,'| chain:',r['status'],'| auction',r['auction'],'| solver',check_solver(on,off),'| execution',check_execution(on,off),'| orders',check_orders(on,off),[t['buyAmount'] for t in r['trades']])
for k in('belowLimit','notSolver'): print(k,'| chain:',o[k]['status'])
print({k:o[k] for k in('rewound','paused','ms_per_block','setup_ms','anvil_rss_mb','node_rss_mb')})

assert o['honest']['status']=='success' and o['cheat']['status']=='success'
assert o['belowLimit']['status']==o['notSolver']['status']=='reverted' and o['paused'] and o['rewound']==str(100*E)
def orders_ok(k):
    r=o[k]; tr=[OnchainTrade(H(t['orderUid']),int(t['sellAmount']),int(t['buyAmount']),H(t['owner']),H(t['sellToken']),H(t['buyToken']),0,0,'sell') for t in r['trades']]
    return check_orders(OnchainSettlementData(r['auction'],H(r['tx']),r['block'],H(r['solver']),tr,Hooks()),bid([t['orderUid'] for t in r['trades']],r['tx'],r['solver'],r['auction']))
assert orders_ok('honest') and not orders_ok('cheat'); print('GOLDEN TEST PASSED')

// Proof of the core idea, not production code. Rewrite it as modules, keep its results as the golden test.
import {createTestClient,http,publicActions,walletActions,encodeFunctionData,parseEther as E,concat,toHex,decodeEventLog,parseAbi} from 'viem'
import {foundry} from 'viem/chains'; import {privateKeyToAccount} from 'viem/accounts'; import fs from 'fs'; import {spawn} from 'child_process'
const A=n=>JSON.parse(fs.readFileSync(`vendor/artifacts/${n}.json`)); const t0=Date.now()
const local='node_modules/@foundry-rs/anvil-linux-amd64/bin/anvil'
const ANVIL=process.env.ANVIL_BIN??(fs.existsSync(local)?local:'anvil') // cloud: npm binary. NixOS: set ANVIL_BIN=anvil
const an=spawn(ANVIL,['--no-mining','--silent','--timestamp','1767225600']); process.on('exit',()=>an.kill()); await new Promise(r=>setTimeout(r,900))
// Anvil's public default keys. They are printed in its docs: local chain only, never real funds.
const K=['0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80','0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d','0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a','0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6']
const [admin,alice,bob,solver]=K.map(k=>privateKeyToAccount(k))
const c=createTestClient({mode:'anvil',chain:foundry,transport:http(),account:admin,cacheTime:0,pollingInterval:20}).extend(publicActions).extend(walletActions)
let now=1767225600; const tick=async()=>{now+=12; await c.setNextBlockTimestamp({timestamp:BigInt(now)}); await c.mine({blocks:1})}
const nx={}; const send=async(o)=>{const a=o.account??admin; const h=await c.sendTransaction({gas:6000000n,...o,account:a}); await tick(); return c.getTransactionReceipt({hash:h})}
const dep=async(n,args=[])=>{const a=A(n); const h=await c.deployContract({abi:a.abi,bytecode:a.bytecode.startsWith?.('0x')?a.bytecode:'0x'+(a.bytecode.object??a.bytecode),args,gas:12000000n}); await tick(); const r=await c.getTransactionReceipt({hash:h}); if(r.status!='success')throw n; return {address:r.contractAddress,abi:a.abi}}
const call=(k,f,args,account)=>send({to:k.address,data:encodeFunctionData({abi:k.abi,functionName:f,args}),account})
const auth=await dep('GPv2AllowListAuthentication'); await call(auth,'initializeManager',[admin.address])
const dummy='0x000000000000000000000000000000000000dEaD'
const st=await dep('GPv2Settlement',[auth.address,dummy]); const relayer=await c.readContract({...st,functionName:'vaultRelayer'})
const eth=await dep('ERC20Mintable'),usd=await dep('ERC20Mintable'); const fac=await dep('UniswapV2Factory',[admin.address]); const rt=await dep('UniswapV2Router02',[fac.address,eth.address])
const erc=parseAbi(['function mint(address,uint256)','function approve(address,uint256)','function transfer(address,uint256)','function balanceOf(address) view returns(uint256)']); const T=k=>({address:k.address,abi:erc}); const max=2n**255n
for(const [k,w,a] of [[eth,admin,E('1000')],[usd,admin,E('3000000')],[eth,alice,E('100')],[usd,bob,E('100000')]]) await call(T(k),'mint',[w.address,a])
for(const k of [eth,usd]) await call(T(k),'approve',[rt.address,max])
await call(rt,'addLiquidity',[eth.address,usd.address,E('1000'),E('3000000'),0n,0n,admin.address,99999999999n])
await call(T(eth),'approve',[relayer,max],alice); await call(T(usd),'approve',[relayer,max],bob)
await call(auth,'addSolver',[solver.address])
const setup=Date.now()-t0
const types={Order:[['sellToken','address'],['buyToken','address'],['receiver','address'],['sellAmount','uint256'],['buyAmount','uint256'],['validTo','uint32'],['appData','bytes32'],['feeAmount','uint256'],['kind','string'],['partiallyFillable','bool'],['sellTokenBalance','string'],['buyTokenBalance','string']].map(([name,type])=>({name,type}))}
const domain={name:'Gnosis Protocol',version:'v2',chainId:31337,verifyingContract:st.address}; const zero=toHex(0,{size:32})
let salt=1; const order=async(u,s,b,sa,ba)=>{const m={sellToken:s.address,buyToken:b.address,receiver:u.address,sellAmount:sa,buyAmount:ba,validTo:4000000000,appData:toHex(salt++,{size:32}),feeAmount:0n,kind:'sell',partiallyFillable:false,sellTokenBalance:'erc20',buyTokenBalance:'erc20'}; return {m,sig:await u.signTypedData({domain,types,primaryType:'Order',message:m})}}
const settle=async(orders,pe,id,from=solver)=>{const toks=[eth.address,usd.address]; const tr=orders.map(({m,sig})=>({sellTokenIndex:BigInt(toks.indexOf(m.sellToken)),buyTokenIndex:BigInt(toks.indexOf(m.buyToken)),receiver:m.receiver,sellAmount:m.sellAmount,buyAmount:m.buyAmount,validTo:m.validTo,appData:m.appData,feeAmount:0n,flags:0n,executedAmount:m.sellAmount,signature:sig}))
 const amt=E('1')-(E('1500')+pe-1n)/pe; const inter=[{target:eth.address,value:0n,callData:encodeFunctionData({abi:erc,functionName:'approve',args:[rt.address,amt]})},{target:rt.address,value:0n,callData:encodeFunctionData({abi:parseAbi(['function swapExactTokensForTokens(uint256,uint256,address[],address,uint256)']),functionName:'swapExactTokensForTokens',args:[amt,0n,[eth.address,usd.address],st.address,99999999999n]})}]
 const data=concat([encodeFunctionData({abi:st.abi,functionName:'settle',args:[toks,[pe,1n],tr,[[],inter,[]]]}),toHex(id,{size:8})]); if(process.env.DBG){try{await c.call({to:st.address,data,account:from})}catch(e){console.log(id,'REVERT',e.shortMessage,e.details)}}; const r=await send({to:st.address,data,account:from}); const tx=await c.getTransaction({hash:r.transactionHash})
 return {status:r.status,tx:r.transactionHash,block:Number(r.blockNumber),auction:Number(BigInt('0x'+tx.input.slice(-16))),trades:r.logs.filter(l=>l.address.toLowerCase()==st.address.toLowerCase()).map(l=>{try{return decodeEventLog({abi:st.abi,...l})}catch{}}).filter(e=>e?.eventName=='Trade').map(e=>e.args),solver:from.address}}
const pair=async()=>[await order(alice,eth,usd,E('1'),E('2900')),await order(bob,usd,eth,E('1500'),E('0.49'))]
const out={}; const snap=await c.snapshot()
const o=await pair(); out.honest=await settle(o,2985n,1); await c.revert({id:snap}); 
out.rewound=(await c.readContract({...T(eth),functionName:'balanceOf',args:[alice.address]})).toString()
now=Number((await c.getBlock()).timestamp); out.cheat=await settle(await pair(),2920n,2); out.belowLimit=await settle(await pair(),2800n,3); out.notSolver=await settle(await pair(),2985n,4,bob)
const h1=await c.getBlockNumber(); await new Promise(r=>setTimeout(r,2500)); out.paused=(await c.getBlockNumber())===h1
const t=Date.now(); for(let i=0;i<200;i++) await tick(); out.ms_per_block=(Date.now()-t)/200; out.setup_ms=setup
out.anvil_rss_mb=Math.round(+fs.readFileSync(`/proc/${an.pid}/status`,'utf8').match(/VmRSS:\s+(\d+)/)[1]/1024); out.node_rss_mb=Math.round(process.memoryUsage().rss/1048576)
fs.writeFileSync('spike/out.json',JSON.stringify(out,(k,v)=>typeof v=='bigint'?v.toString():v,1)); an.kill(); process.exit()

import cairocffi as c, numpy as np, math, random
random.seed(7); np.random.seed(7)
U=32; W,H=80,101
S=c.ImageSurface(c.FORMAT_ARGB32,W*U,H*U); x=c.Context(S)
def col(h,a=1):
    h=h.lstrip('#'); return tuple(int(h[i:i+2],16)/255 for i in(0,2,4))+(a,)
def setc(h,a=1): x.set_source_rgba(*col(h,a))
def rect(X,Y,w,h,f,a=1): setc(f,a); x.rectangle(X,Y,w,h); x.fill()
def rr(X,Y,w,h,r):
    x.new_sub_path(); x.arc(X+w-r,Y+r,r,-math.pi/2,0); x.arc(X+w-r,Y+h-r,r,0,math.pi/2); x.arc(X+r,Y+h-r,r,math.pi/2,math.pi); x.arc(X+r,Y+r,r,math.pi,1.5*math.pi); x.close_path()
def rrf(X,Y,w,h,r,f,a=1): setc(f,a); rr(X,Y,w,h,r); x.fill()
def circ(X,Y,r,f,a=1): setc(f,a); x.new_sub_path(); x.arc(X,Y,r,0,7); x.fill()
def ring(X,Y,r,f,w,a=1): setc(f,a); x.set_line_width(w); x.new_sub_path(); x.arc(X,Y,r,0,7); x.stroke()
def text(s,X,Y,sz,f='#f3e7c8',font='Fira Sans',bold=True,al='l',a=1):
    x.select_font_face(font,c.FONT_SLANT_NORMAL,c.FONT_WEIGHT_BOLD if bold else c.FONT_WEIGHT_NORMAL); x.set_font_size(sz)
    w=x.text_extents(s)[4]; X-={'l':0,'c':w/2,'r':w}[al]; setc(f,a); x.move_to(X,Y); x.show_text(s); return w
def tw(s,sz,font='Fira Sans',bold=True):
    x.select_font_face(font,c.FONT_SLANT_NORMAL,c.FONT_WEIGHT_BOLD if bold else c.FONT_WEIGHT_NORMAL); x.set_font_size(sz); return x.text_extents(s)[4]
# ---- ground
rect(0,0,W*U,H*U,'#7a5c38')
for _ in range(1500):
    X,Y=random.random()*W*U,random.random()*H*U; r=random.uniform(20,130)
    x.save(); x.translate(X,Y); x.scale(1,random.uniform(.4,.8)); circ(0,0,r,random.choice(['#86663e','#6d5231','#8f7046','#75593a','#6a6135']),.13); x.restore()
for _ in range(9000):
    X,Y=random.random()*W*U,random.random()*H*U; circ(X,Y,random.uniform(.8,2.6),random.choice(['#4c3820','#a5855a','#5d4729']),.55)
# ---- concrete zones
def zone(X,Y,w,h,name):
    X,Y,w,h=[v*U for v in(X,Y,w,h)]
    rrf(X+8,Y+12,w,h,10,'#000000',.3); rrf(X,Y,w,h,10,'#62625f')
    x.save(); rr(X,Y,w,h,10); x.clip()
    for i in range(int(w/U/2)+1):
        for j in range(int(h/U/2)+1):
            rect(X+i*2*U,Y+j*2*U,2*U,2*U,random.choice(['#686865','#5d5d5a','#646461','#6c6c68']),.75)
    setc('#454542',.55); x.set_line_width(1.5)
    for i in range(int(w/U/2)+1): x.move_to(X+i*2*U,Y); x.line_to(X+i*2*U,Y+h)
    for j in range(int(h/U/2)+1): x.move_to(X,Y+j*2*U); x.line_to(X+w,Y+j*2*U)
    x.stroke(); x.restore()
    # hazard edge
    x.save(); rr(X,Y,w,h,10); x.clip(); x.rectangle(X,Y,w,12); x.rectangle(X,Y+h-12,w,12); x.clip()
    rect(X,Y,w,h,'#d9a520')
    setc('#23221f'); x.set_line_width(12)
    for i in range(-2,int((w+h)/34)+2):
        for y0 in (Y,Y+h-12): x.move_to(X+i*34,y0+14); x.line_to(X+i*34+18,y0-2)
    x.stroke(); x.restore()
    n=tw(name,24)+36
    rrf(X+16,Y-20,n,40,6,'#1f1d1a'); setc('#d9a520'); x.set_line_width(2.5); rr(X+16,Y-20,n,40,6); x.stroke(); text(name,X+34,Y+9,24,'#ffcf4a')
zone(1,5,61,9,'A · APPS'); zone(65,5,14,42,'B · HELPERS'); zone(1,19,64-3,9,'C · PROTOCOL BACKEND')
zone(17,33,45,17,'D · SOLVERS'); zone(1,55,61,17,'E · ON-CHAIN'); zone(1,80,61,20,'F · AFTER THE TRADE')
# ---- belts
def along(pts):
    out=[]; 
    for (a,b),(d,e) in zip(pts,pts[1:]):
        L=math.hypot(d-a,e-b); out.append((a,b,d,e,L))
    return out
ITEM={'order':'#e9e2cc','bid':'#ff9d3c','tx':'#59d185','data':'#57b7ff','coin':'#ffd23f','rule':'#c58bff'}
def item(k,X,Y):
    f=ITEM[k]; rrf(X-7,Y-5,16,14,3,'#000000',.35)
    if k=='coin': circ(X,Y,8,'#a87b0c'); circ(X,Y,6.4,f); circ(X-1.5,Y-1.5,2.6,'#fff3b0')
    elif k in('order',): rect(X-7,Y-8,14,16,f); [rect(X-4.5,Y-5+i*4,9,1.6,'#7d765f') for i in range(3)]
    elif k=='data': rrf(X-8,Y-7,16,14,3,'#1d5f94'); rrf(X-6,Y-5,12,5,2,f); rect(X-5,Y+2,10,2,f)
    else: rrf(X-8,Y-7,16,14,4,'#30302c'); rrf(X-6,Y-5,12,10,3,f)
def belt(pts,k,ghost=False,both=False,w=26):
    P=[(a*U,b*U) for a,b in pts]
    def path():
        x.new_path(); x.move_to(*P[0]); [x.line_to(*p) for p in P[1:]]
    x.set_line_join(c.LINE_JOIN_ROUND); x.set_line_cap(c.LINE_CAP_BUTT)
    if ghost:
        path(); setc('#6fc8ff',.28); x.set_line_width(w); x.stroke()
        path(); setc('#a9e0ff',.95); x.set_line_width(w); x.set_dash([4,0]); 
        x.set_dash([14,12]); x.set_line_width(3); x.stroke(); x.set_dash([])
    else:
        x.save(); x.translate(4,7); path(); setc('#000000',.35); x.set_line_width(w+6); x.stroke(); x.restore()
        path(); setc('#8d7430'); x.set_line_width(w+6); x.stroke()
        path(); setc('#c9a53a'); x.set_line_width(w+2); x.stroke()
        path(); setc('#35332f'); x.set_line_width(w-4); x.stroke()
    n=0
    for a,b,d,e,L in along(P):
        t=11
        while t<L-4:
            X,Y=a+(d-a)*t/L,b+(e-b)*t/L; ang=math.atan2(e-b,d-a)
            x.save(); x.translate(X,Y); x.rotate(ang); setc('#a9e0ff' if ghost else '#e0b63c',.9 if ghost else .85); x.set_line_width(3.2)
            x.move_to(-4,-7); x.line_to(3,0); x.line_to(-4,7); x.stroke()
            if both and n%2: pass
            x.restore(); t+=22; n+=1
        if not ghost:
            t=26
            while t<L-14: item(k,a+(d-a)*t/L,b+(e-b)*t/L); t+=66
def sign(s,X,Y,num=None):
    X*=U;Y*=U; w=tw(s,18)+22+(30 if num else 0)
    X-=w/2; rrf(X+3,Y-13,w,32,6,'#000000',.4); rrf(X,Y-17,w,32,6,'#26231e'); setc('#8a7a55'); x.set_line_width(1.6); rr(X,Y-17,w,32,6); x.stroke()
    o=11
    if num: circ(X+19,Y-1,13,'#ffb52e'); text(num,X+19,Y+5.5,17 if len(num)<3 else 13,'#1c1a16',al='c'); o=39
    text(s,X+o,Y+5.5,18,'#f5ead0')
# ---- machines
CAS={'b':('#2f6fa8','#5aa5e0','#1d4568'),'p':('#6c4796','#a67bd6','#432a60'),'o':('#b8611d','#f0954a','#743a0e'),'g':('#3b7d45','#71c47c','#214c28')}
def gear(X,Y,r,f,n=10,rot=0):
    x.save(); x.translate(X,Y); x.rotate(rot); setc(f)
    for i in range(n):
        x.save(); x.rotate(i*2*math.pi/n); x.move_to(-r*.17,-r*1.22); x.line_to(r*.17,-r*1.22); x.line_to(r*.24,-r*.8); x.line_to(-r*.24,-r*.8); x.close_path(); x.fill(); x.restore()
    x.restore(); circ(X,Y,r,f)
def icon(k,X,Y,m,l,d):
    if k in('gear','gears'):
        circ(X,Y,46,'#1c1b19'); ring(X,Y,46,'#77736a',5); gear(X,Y,25,'#b9b3a4',10,.15); circ(X,Y,15,m); circ(X,Y,6,'#22211e')
        if k=='gears':
            for s in(-1,1): circ(X+s*82,Y+8,30,'#1c1b19'); ring(X+s*82,Y+8,30,'#77736a',4); gear(X+s*82,Y+8,15,'#a19b8c',8,s*.3); circ(X+s*82,Y+8,6,'#22211e')
    elif k=='tanks':
        for s in(-88,0,88):
            circ(X+s+4,Y+6,41,'#000000',.4); circ(X+s,Y,41,d); circ(X+s,Y,37,m); ring(X+s,Y,28,l,3,.8); ring(X+s,Y,17,l,2,.6); circ(X+s,Y,8,'#d8d3c6'); x.save(); x.translate(X+s,Y); x.rotate(.7); rect(-37,-2,74,4,d,.6); x.restore()
    elif k=='radar':
        circ(X,Y+6,47,'#000000',.35); circ(X,Y,46,'#8f8b80'); circ(X,Y,41,'#cfcabd'); ring(X,Y,30,'#8f8b80',2); ring(X,Y,18,'#8f8b80',2)
        setc(l,.45); x.move_to(X,Y); x.arc(X,Y,41,-1.3,-.5); x.close_path(); x.fill(); circ(X,Y,8,m); setc('#4a473f'); x.set_line_width(5); x.move_to(X,Y); x.line_to(X+27,Y-24); x.stroke(); circ(X+27,Y-24,6,'#e84a3c')
    elif k=='screen':
        rrf(X-84,Y-44,168,84,8,'#191816'); rrf(X-76,Y-36,152,68,5,'#0f2c3d'); rrf(X-66,Y-26,60,9,3,l); 
        for i,q in enumerate((90,60,110)): rrf(X-66,Y-10+i*13,q,6,3,'#4e8aa6')
        rrf(X+34,Y-26,34,48,5,m); rrf(X+38,Y+8,26,9,3,'#ffd23f')
    elif k=='chests':
        for s in(-78,0,78):
            rrf(X+s-30,Y-28,64,60,5,'#000000',.4); rrf(X+s-32,Y-32,64,60,5,d); rrf(X+s-28,Y-28,56,24,4,l); rrf(X+s-28,Y-2,56,26,4,m); rrf(X+s-7,Y-10,14,16,3,'#e6d9a8')
    elif k=='furnace':
        rrf(X-86,Y-40,172,80,8,'#282623'); 
        for s in(-54,0,54): circ(X+s,Y,24,'#111111'); circ(X+s,Y,19,'#e2531c'); circ(X+s,Y,12,'#ffb43a'); circ(X+s,Y,5,'#fff2b8')
        for s in(-27,27): rect(X+s-3,Y-36,6,72,'#6e6a60')
    elif k=='dome':
        circ(X+4,Y+8,48,'#000000',.4); circ(X,Y,48,'#d9cda9'); circ(X,Y,42,m); circ(X-10,Y-12,24,l,.7); ring(X,Y,42,'#efe6c8',4)
        for a in range(6): setc('#efe6c8',.8); x.set_line_width(3); x.move_to(X,Y); x.line_to(X+42*math.cos(a*1.047),Y+42*math.sin(a*1.047)); x.stroke()
        for i,hh in enumerate((18,34,24,44)): rect(X+66+i*13,Y+34-hh,9,hh,'#ffd23f')
        circ(X-88,Y,20,'#d9cda9'); circ(X-88,Y,15,m)
    elif k=='shield':
        for s in(-78,78): rrf(X+s-18,Y-32,36,64,5,'#292724'); [circ(X+s,Y-18+i*18,6,('#e84a3c','#ffd23f','#6ee07c')[i]) for i in range(3)]
        x.move_to(X,Y-46); x.line_to(X+40,Y-32); x.line_to(X+36,Y+14); x.line_to(X,Y+44); x.line_to(X-36,Y+14); x.line_to(X-40,Y-32); x.close_path(); setc('#d8d3c6'); x.fill_preserve(); setc(d); x.set_line_width(5); x.stroke()
        setc(m); x.set_line_width(11); x.move_to(X-17,Y-2); x.line_to(X-4,Y+13); x.line_to(X+20,Y-17); x.stroke()
    elif k=='vault':
        rrf(X-54,Y-46,108,92,8,'#8d897e'); rrf(X-47,Y-39,94,78,6,'#5a574f'); circ(X,Y,30,'#c8c3b5'); circ(X,Y,22,m)
        for a in range(4): 
            setc('#efe9da'); x.set_line_width(5); q=a*math.pi/4; x.move_to(X-27*math.cos(q),Y-27*math.sin(q)); x.line_to(X+27*math.cos(q),Y+27*math.sin(q)); x.stroke()
        circ(X,Y,7,'#30302c')
        for i,(a,b) in enumerate(((-92,14),(-78,24),(-98,28),(84,12),(96,24),(80,28))): circ(X+a,Y+b,13,'#a87b0c'); circ(X+a,Y+b-2,11,'#ffd23f')
    elif k=='gate':
        for s in(-60,60): rrf(X+s-14,Y-40,28,80,4,'#8d897e'); circ(X+s,Y-26,8,'#6ee07c' if s<0 else '#e84a3c')
        for i in range(6): rect(X-46+i*15.5,Y-5,15.5,12,'#e84a3c' if i%2 else '#f4eee0')
    elif k=='pools':
        for s in(-70,0,70): circ(X+s,Y,34,'#8d897e'); circ(X+s,Y,29,'#1f7fa8'); circ(X+s-6,Y-6,14,'#6fd0f0',.65); ring(X+s,Y,19,'#a6ecff',2,.7)
def machine(X,Y,w,h,k,ic,name,repo=None,wake=None,star=None,ns=23,steps=()):
    X*=U;Y*=U;w*=U;h*=U; m,l,d=CAS[k]
    rrf(X+9,Y+13,w,h,12,'#000000',.45); rrf(X,Y,w,h,12,'#26241f'); rrf(X+4,Y+4,w-8,h-8,10,d); rrf(X+4,Y+4,w-8,h-14,10,m); rrf(X+12,Y+12,w-24,h-24,7,'#4a4740'); rrf(X+12,Y+12,w-24,5,3,l,.7)
    for a in(X+19,X+w-19):
        for b in(Y+22,): circ(a,b,4.5,'#1f1d1a'); circ(a-1,b-1,3,'#bdb7a7')
    for a in(X+34,X+w-52):
        rrf(a,Y-9,20,18,4,'#1f1d1a'); circ(a+10,Y,6,'#5b5850')
    n=1+bool(repo)+bool(wake); ph=14+26+(20 if repo else 0)+(20 if wake else 0)
    py=Y+h-ph-10; cy=Y+14+(py-Y-14)/2
    if ic=='steps':
        icon('furnace',X+w/2,Y+66,m,l,d); n=len(steps); g=(py-Y-122)/n
        for i,q in enumerate(steps):
            yy=Y+122+i*g; rrf(X+22,yy,w-44,g-9,5,'#1f1d1a'); rrf(X+26,yy+4,6,g-17,3,l); text(q,X+44,yy+(g-9)/2+7,19,'#f5ead0',bold=False); circ(X+w-38,yy+(g-9)/2,6,'#6ee07c')
    else:
        k2=min(1,(py-Y-20)/98); x.save(); x.translate(X+w/2,cy); x.scale(k2,k2); icon(ic,0,0,m,l,d); x.restore()
    rrf(X+10,py,w-20,ph,6,'#1b1916',.96); setc(l); x.set_line_width(2); rr(X+10,py,w-20,ph,6); x.stroke()
    yy=py+26; text(name,X+w/2,yy,ns,'#fff5dc',al='c'); 
    if repo: yy+=20; text(repo,X+w/2,yy,15,l if k!='b' else '#8fcbff','DejaVu Sans Mono',False,'c')
    if wake: yy+=20; text(wake,X+w/2,yy,15.5,'#ffcf4a',al='c',bold=False)
    if star: circ(X+w-4,Y+4,27,'#1b1916'); circ(X+w-4,Y+4,23,'#ffb52e'); text('R'+star,X+w-4,Y+12,22,'#1b1916',al='c')
C=[3,19,35,51]; w=9
# belts first
belt([(19,8.5),(12,8.5)],'order'); belt([(12,10.3),(19,10.3)],'rule')
belt([(23.5,13),(23.5,21)],'order'); belt([(12,24),(19,24)],'order'); belt([(28,24),(35,24)],'order'); belt([(44,24),(51,24)],'data')
belt([(23.5,27),(23.5,33.4)],'order')
belt([(53.6,27),(53.6,35)],'order'); belt([(57.4,35),(57.4,27)],'bid')
belt([(51,37),(44,37)],'order'); belt([(44,38.8),(51,38.8)],'bid'); belt([(44,45.5),(51,45.5)],'data')
belt([(60,22.8),(61.7,22.8),(61.7,42),(60,42)],'coin')
belt([(55.5,49),(55.5,56)],'tx')
belt([(60,60),(63.7,60),(63.7,17),(55.5,17),(55.5,21)],'tx')
belt([(7.5,56),(7.5,27)],'rule')
belt([(51,59),(44,59)],'rule'); belt([(51,68),(44,68)],'coin')
belt([(39.5,72),(39.5,81)],'data')
belt([(12,84.5),(19,84.5)],'rule',True); belt([(23.5,81),(23.5,71)],'rule',True)
belt([(51,84.5),(44,84.5)],'rule')
belt([(39.5,88),(39.5,90),(55.5,90),(55.5,92)],'data')
belt([(51,95.5),(44,95.5)],'data'); belt([(35,95.5),(28,95.5)],'data'); belt([(19,95.5),(12,95.5)],'coin')
# rail + train of blocks
def rail(y):
    for i in range(0,W*2): rrf(i*U/2+3,y*U-24,9,48,2,'#4b3521')
    for s in(-15,15): rect(0,y*U+s-3,W*U,7,'#3a3a3a'); rect(0,y*U+s-3,W*U,3,'#c3c3bd')
rail(75.6)
Y0=75.6*U
def wagon(X,L,lab,loco=False):
    rrf(X+6,Y0-26,L,64,8,'#000000',.45)
    if loco:
        rrf(X,Y0-32,L,62,14,'#8f2f22'); rrf(X+8,Y0-24,L-16,46,10,'#c94a35'); rrf(X+L-62,Y0-20,34,38,6,'#22303a'); rrf(X+L-57,Y0-16,24,30,4,'#7cc4e6'); circ(X+L-8,Y0-18,5,'#fff2b8'); circ(X+L-8,Y0+16,5,'#fff2b8'); text(lab,X+26,Y0+6,19,'#fff3df')
    else:
        rrf(X,Y0-30,L,58,5,'#4b4f54'); rrf(X+7,Y0-23,L-14,44,4,'#23262a')
        for i in range(int((L-30)/26)): item(random.choice(['tx','order','coin','bid']),X+26+i*26,Y0-11)
        rrf(X+12,Y0+1,L-24,18,3,'#1b1916'); text(lab,X+L/2,Y0+15,14,'#c9f5d4','DejaVu Sans Mono',True,'c')
    
for i in range(8):
    X=70+i*232; wagon(X,216,f'block N+{i}' if i else 'block N'); rect(X+216,Y0-4,16,8,'#777777'); 
wagon(70+8*232,270,'THE CHAIN',True)
rrf(2230,Y0-20,300,38,6,'#1f1d1a'); text('a new block every 12 s',2380,Y0+6,20,'#ffcf4a',al='c')
belt([(57.5,69),(57.5,74.5)],'tx')
# machines
machine(C[0],7,w,6,'o','vault',"User's wallet",None,'holds the key, signs')
machine(C[1],7,w,6,'b','screen','CoW Swap','cowswap','wakes on: a click')
machine(C[2],7,w,6,'b','screen','CoW Explorer','cowswap','wakes on: a page view')
machine(C[3],7,w,6,'o','gears','Bots, DAOs, other sites',None,'same API as CoW Swap',ns=21)
machine(C[0],21,w,6,'b','radar','Watch-tower','watch-tower','wakes: each block')
machine(C[1],21,w,6,'b','chests','Order book API','services/orderbook','wakes on: HTTP call')
machine(C[2],21,w,6,'b','tanks','Postgres','services/database','orders, auctions, bids')
machine(C[3],21,w,6,'b','gears','Autopilot','services/autopilot','wakes on: new block or order')
machine(C[2],35,w,6,'o','gears','Solver engine',"the solver's own code",'wakes on: HTTP call')
machine(C[2],42.6,w,6,'b','pools','Pool indexer','services/pool-indexer','wakes: each block')
machine(C[3],35,w,14,'b','steps','Driver','services/driver','wakes on: HTTP call',steps=('adds pool data','simulates, scores','adds deadline check','signs and submits'))
machine(C[0],56,w,6,'g','radar','ComposableCoW','composable-cow','TWAP and stop-loss rules')
machine(C[0],65,w,6,'g','pools','ETH flow','ethflowcontract','orders paid in native ETH')
machine(C[1],56,w,6,'g','gears','Hooks trampoline','hooks-trampoline',"the user's extra calls")
machine(C[1],65,w,6,'g','gate','Solver allowlist','contracts','is this caller a solver?')
machine(C[2],56,w,6,'g','chests','Vault relayer','contracts','moves approved tokens')
machine(C[2],65,w,6,'o','pools','DEX pools',None,'Uniswap, Balancer, others')
machine(C[3],56,w,13,'g','steps','GPv2Settlement','contracts','wakes on: settle()',steps=('pre-hooks','tokens in','swaps','tokens out','post-hooks'))
machine(C[0],81.5,w,6,'b','shield','Validator','circuit-breaker-validator','rules only, fetches nothing','1')
machine(C[1],81.5,w,6,'p','gate','Circuit breaker','code not public','wakes on: a settlement?')
machine(C[2],81.5,w,6,'o','dome','Dune',None,'the chains as SQL tables')
machine(C[3],81.5,w,6,'b','screen','Queries','dune-queries','wakes on: merge to main','3')
machine(C[0],92.5,w,6,'g','vault','Payout Safe',None,'wakes on: enough signatures')
machine(C[1],92.5,w,6,'b','gears','Payouts','solver-rewards','wakes: once a week','2')
machine(C[2],92.5,w,6,'p','tanks','Analytics DB','not public','one row per solver per week')
machine(C[3],92.5,w,6,'p','gears','Job scheduler','cow-dagster (private)','wakes: on a schedule')
for i,(ic,nm,rp,wk) in enumerate([('gear','Refunder','services/refunder','wakes: every 30 s'),('chests','BFF API','bff','wakes on: HTTP call'),('radar','Notifications','bff','wakes: every 10 s'),('screen','CMS','cms','wakes on: HTTP call'),('tanks','Balances watcher','balances-watcher','wakes: each block'),('gears','Programmatic orders API','cow-programmatic-orders-api','wakes on: contract events'),('chests','Token lists','token-lists','wakes: scheduled CI jobs')]):
    machine(66.5,6.6+i*5.75,11,5.3,'b',ic,nm,rp,wk)
# signs
for s_,X,Y in [('sign',15.5,6.35),('signed order',15.5,12.5),('POST /quote',19.6,16.6),('POST /orders',27.6,16.6),('POST /orders',15.5,22.6),('INSERT',31.5,22.6),('NOTIFY',47.5,22.6),('GET /quote',19.7,30.2),('POST /solve',49.6,30.2),('bids',59.05,29.2),('POST /solve',47.5,34.9),('solutions',47.5,41),('pools',47.5,44.2),('POST /settle',60.0,31.6),('signed transaction',52.2,52.5),('events, next block',59.6,14.95),('each block: anything due?',9,40),('pull tokens',47.5,57.6),('swap',47.5,66.6),('every block',39.5,78.4),('rules',15.5,83),('removes the solver',24,78.4),('SQL',47.5,83),('weekly results',47.5,90),('loads',47.5,94),('weekly numbers',31.5,94),('proposes',15.5,94)]: sign(s_,X,Y)
# numbered step arrows
def badge(X,Y,t,r=18):
    circ(X,Y,r+3,'#14120f'); circ(X,Y,r,'#ffffff'); text(t,X,Y+(7.5 if len(t)<2 else 6.8),22 if len(t)<2 else 19,'#14120f',al='c')
def step(t,pts,at):
    P=[(p*U,q*U) for p,q in pts]; (a,b),(d,e)=P[-2],P[-1]; g=math.atan2(e-b,d-a); hx,hy=d-15*math.cos(g),e-15*math.sin(g)
    x.set_line_join(c.LINE_JOIN_ROUND)
    for f,wd,hw in(('#14120f',11,4),('#ffffff',5,0)):
        x.new_path(); x.move_to(*P[0]); [x.line_to(*p) for p in P[1:-1]]; x.line_to(hx,hy); setc(f); x.set_line_width(wd); x.stroke()
        x.save(); x.translate(d,e); x.rotate(g); x.move_to(hw*1.3,0); x.line_to(-22-hw,-11-hw); x.line_to(-22-hw,11+hw); x.close_path(); setc(f); x.fill(); x.restore()
    for p,q in at: badge(p*U,q*U,t)
step('1a',[(22.35,13.2),(22.35,20.8)],[(22.35,15)])
step('1b',[(22.35,27.2),(22.35,32.2)],[(22.35,28.7)])
step('2a',[(18.8,7.45),(12.2,7.45)],[(17.4,7.45)])
step('2b',[(12.2,11.35),(18.8,11.35)],[(13.6,11.35)])
step('3',[(24.65,13.2),(24.65,20.8)],[(24.65,15)])
step('4',[(28.2,25.1),(34.8,25.1)],[(29.6,25.1)])
step('5',[(44.2,25.1),(50.8,25.1)],[(45.6,25.1)])
step('6',[(52.45,27.2),(52.45,34.8)],[(52.45,28.7)])
step('7a',[(50.8,36),(44.2,36)],[(49.4,36)])
step('7b',[(44.2,39.85),(50.8,39.85)],[(45.6,39.85)])
step('7c',[(56.25,34.8),(56.25,27.2)],[(56.25,33.3)])
step('8',[(60.2,21.75),(62.65,21.75),(62.65,43.05),(60.2,43.05)],[(62.65,24),(62.65,38)])
step('9',[(56.6,49.2),(56.6,55.7)],[(56.6,51)])
step('10',[(60.2,61.1),(64.6,61.1),(64.6,16),(54.5,16),(54.5,20.8)],[(64.6,51.5),(64.6,42),(64.6,30),(62.4,16)])
# step list
px,py,pw,ph=17.6*U,34.6*U,16.6*U,14.6*U
rrf(px+5,py+8,pw,ph,10,'#000000',.4); rrf(px,py,pw,ph,10,'#1f1d1a'); setc('#ffffff'); x.set_line_width(2.5); rr(px,py,pw,ph,10); x.stroke()
text('FOLLOW ONE TRADE',px+22,py+38,25,'#ffffff')
for i,(q,t) in enumerate([('1','The app asks for a price, drivers answer'),('2','The user signs the order'),('3','The app sends the signed order'),('4','The order book saves it'),('5','Postgres wakes the autopilot'),('6','The auction goes to every driver'),('7','Engine finds a route, driver sends a bid'),('8','The autopilot tells the winner to settle'),('9','The driver submits the transaction'),('10','The autopilot reads the result on-chain')]):
    yy=py+74+i*39; badge(px+38,yy,q,14); text(t,px+70,yy+7,20.5,'#f5ead0',bold=False)
# scenery
def tree(X,Y,r):
    circ(X+7,Y+10,r,'#000000',.3)
    for _ in range(9): circ(X+random.uniform(-r*.5,r*.5),Y+random.uniform(-r*.5,r*.5),r*random.uniform(.35,.6),random.choice(['#4a6b2c','#3d5a25','#587d36','#35501f']))
    circ(X-r*.25,Y-r*.3,r*.3,'#7aa04b',.7)
def rock(X,Y,r):
    circ(X+4,Y+6,r,'#000000',.3); x.new_path()
    for i in range(7): x.line_to(X+r*random.uniform(.75,1.05)*math.cos(i*.9),Y+r*random.uniform(.6,.9)*math.sin(i*.9))
    x.close_path(); setc('#8b8175'); x.fill(); circ(X-r*.2,Y-r*.2,r*.35,'#a89d8e')
for a,b in [(3,36),(12,38),(4,46),(13,47),(3,51),(13,33),(12,51.5),(70,51),(77,53),(74,60),(68,66),(77,69),(71,72.5),(78,82),(70,96),(77,98),(66,87),(74,79.5)]: tree(a*U,b*U,random.uniform(30,50))
for a,b in [(5,41),(14,42.5),(69,56),(76,64),(68,80),(76,88)]: rock(a*U,b*U,random.uniform(16,28))
def ore(X,Y,f,g,n=90,R=95):
    for _ in range(n):
        q,r=random.random()*7,R*math.sqrt(random.random()); X1,Y1=X+r*math.cos(q),Y+r*.75*math.sin(q); circ(X1+2,Y1+3,6,'#000000',.3); circ(X1,Y1,random.uniform(4,8),random.choice([f,g]))
ore(72*U,85*U,'#c9743a','#e89a5b'); ore(72.5*U,92.3*U,'#4f86a8','#83b9d8')
# key
kx,ky=65*U,53.2*U
rrf(kx+5,ky+8,14*U,6.9*U,10,'#000000',.4) ; rrf(kx,ky,14*U,6.9*U,10,'#1f1d1a'); setc('#d9a520'); x.set_line_width(2.5); rr(kx,ky,14*U,6.9*U,10); x.stroke()
for i,(k,t) in enumerate([('b','CoW code, public repo'),('p','CoW code, not public'),('o','Not CoW'),('g','Contract on-chain')]):
    rrf(kx+20,ky+18+i*33,38,24,5,CAS[k][0]); rrf(kx+20,ky+18+i*33,38,7,4,CAS[k][1]); text(t,kx+74,ky+37+i*33,20,bold=False)
circ(kx+39,ky+164,13,'#ffb52e'); text('R1',kx+39,ky+169,14,'#1b1916',al='c'); text('Your 3 repos',kx+74,ky+171,20,bold=False)
setc('#a9e0ff'); x.set_dash([12,8]); x.set_line_width(4); x.move_to(kx+20,ky+196); x.line_to(kx+58,ky+196); x.stroke(); x.set_dash([]); text("Inferred, code isn't public",kx+74,ky+203,20,bold=False)
# title
rrf(1*U,.7*U,61*U,2.9*U,10,'#1f1d1a',.95); setc('#d9a520'); x.set_line_width(3); rr(1*U,.7*U,61*U,2.9*U,10); x.stroke()
text('The CoW Protocol factory',2*U,2.75*U,46,'#ffcf4a'); text('follow the white arrows, 1 to 10',61*U,2.6*U,26,al='r',bold=False)
S.write_to_png('./CoW Protocol factory map.png')

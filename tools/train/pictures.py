import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import *
k,N,O=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]);L=[];LN=json.load(open(S+'bglines.json'));ids=sorted(LN);TR=[i for j,i in enumerate(ids) if j%5];wl=[i for i in TR if LN[i]]
FL=list(FOES.values())+[sail,sail,person,person,umbrella,motor,rower,rower,rower,rower];DR={x[2:] for x in json.load(open(S+'drop.json'))};TR=[i for i in TR if i not in DR];wl=[i for i in wl if i not in DR]
for i in range(O+k,O+N,4):
    r=random.Random(161000+i);np.random.seed(161000+i);hz=None;plain=False
    if r.random()<.62:
        plain=r.random()<.35;q=r.choice(TR if plain else wl);im=cv2.imread(f'{S}oi/bg/{q}.jpg');im=cv2.resize(im,(1280,int(1280*im.shape[0]/im.shape[1])),interpolation=cv2.INTER_CUBIC);hh=im.shape[0];y=int((LN[q] or .5)*hh);t=max(0,min(y-r.randint(150,280),hh-540));im=im[t:t+540].copy();lo=y-t;sea='oi'+q
    else: n=r.choice(TUNE*2+SPARE);im,hz=scene(n,r,540);lo=hz;sea=f'sea{n}'
    if r.random()<.5: im=im[:,::-1].copy()
    im=light(im,r);H,W=im.shape[:2];bx=[];base=lambda h:min(H-6,lo+int(h*r.uniform(.2,1.5))+2) if lo is not None else r.randint(h+10,H-6)
    if not plain:
        if r.random()<.12: [spray(im,r.randint(0,W),(lo or 200)+r.randint(10,120),r.randint(15,45),r) for _ in range(3)]
        if r.random()<.25: glitter(im,lo or 20,r)
        size=r.choice([9,10,11,13,15,18,22,26,32,45,70,100,150,220]);cols=8 if size<90 else 4;slot=list(range(cols));r.shuffle(slot);X=lambda j:int((j+.5)*W/cols+r.uniform(-30,30));nb=r.choice([0,2,3,4,5,6]) if size<90 else r.choice([0,1,2,2]);nf=r.choice([0,1,2,3]) if size<90 else r.choice([0,1,1])
        for j in slot[nb:nb+nf]: h=max(8,round(size*r.uniform(.6,1.8)*r.choice([1,1,3])));h=min(h,300);r.choice(FL)(im,X(j),base(h),h,r)
        for j in slot[:nb]:
            h=max(8,round(size*r.uniform(.85,1.3)));z=r.random();b,f=racing(r) if z<.6 else inflatable(r) if z<.8 else good[r.choice(A)]
            if z>=.6 and r.random()<.75: b=recolour(b,r.choice(list(HUE)))
            y=base(h);x=X(j)
            if r.random()<.22:                       # a farther one partly behind
                h2=max(8,round(h*r.uniform(.4,.8)));b2,f2=(b,f) if r.random()<.5 else racing(r);q2=paste(im,b2,f2,x+int(r.choice([-1,1])*h*r.uniform(.1,.6)),y-int(h*r.uniform(.15,.7)),h2)
            else: q2=None
            q=paste(im,b,f,x,y,h)
            if not q: 
                if q2: bx.append(q2)
                continue
            if q2 and max(0,min(q[2],q2[2])-max(q[0],q2[0]))*max(0,min(q[3],q2[3])-max(q[1],q2[1]))/((q2[2]-q2[0])*(q2[3]-q2[1]))<=.35: bx.append(q2)
            if r.random()<.25:                       # a wave across its foot
                c=int(h*r.uniform(.12,.38));y0=min(y+3,im.shape[0]-c-1);w_=im[y0:y0+c,q[0]:q[2]].copy();im[y-c:y-c+w_.shape[0],q[0]:q[2]]=w_;q=[q[0],q[1],q[2],y-c];y-=c;h-=c
            if r.random()<.35:
                d=max(2,h//2);sub=im[y:y+d,q[0]:q[2]]
                if sub.shape[0]==d: im[y:y+d,q[0]:q[2]]=(sub*.65+cv2.resize(cv2.flip(im[y-h:y,q[0]:q[2]],0),(sub.shape[1],d))*.35).astype(np.uint8)
            bx.append(q)
        if r.random()<.2: c=r.uniform(.15,.65);im=(im*(1-c)+np.array(im[:20].mean((0,1)))*c).astype(np.uint8)
        if r.random()<.2: im=np.clip(im*np.array([1,r.uniform(.85,1),r.uniform(.85,1.15)])*r.uniform(.25,.7),0,255).astype(np.uint8)
        if r.random()<.12: im=cv2.GaussianBlur(im,(0,0),r.uniform(.8,3.5) if size>25 else r.uniform(.5,1.2))
        if r.random()<.1: K=r.choice([3,5,7]);ker=np.zeros((K,K),np.float32);ker[K//2]=1/K;im=cv2.filter2D(im,-1,ker)
    save(finish(im,r) if not plain else im,'tr',i-O,L,boxes=bx,sea=sea,size=0,col='mix',hz=hz)
json.dump(L,open(f'{S}tr/part{k}.json','w'))

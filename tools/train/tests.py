import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import *
TRUE='true' in sys.argv;sys.argv=[a for a in sys.argv if a!='true'];k=int(sys.argv[1]);kind=sys.argv[2];OFF=int(sys.argv[3]) if len(sys.argv)>3 else 0;L=[];os.makedirs(S+kind,exist_ok=True)
def sup(im,x,y,h,r):
    cv2.ellipse(im,(x,y-1),(int(h*.9),max(1,h//14)),0,0,360,brightcol(r),-1,cv2.LINE_AA);person(im,x,y,h,r);cv2.line(im,(x+h//4,y-int(h*.9)),(x+h//3,y),(60,60,60),1)
def swimmer(im,x,y,h,r): cap(im,x,y,h,r);cv2.ellipse(im,(x+h,y-h//8),(max(2,h//3),max(1,h//6)),0,0,360,(20,110,250),-1,cv2.LINE_AA)
def jetty(im,x,y,h,r):
    for i in range(6): cv2.rectangle(im,(x+i*h//2,y-int(h*1.1)),(x+i*h//2+max(1,h//10),y),(50,65,80),-1)
    cv2.rectangle(im,(x-h//4,y-int(h*1.2)),(x+3*h,y-int(h*1.05)),(70,85,100),-1)
NEW=dict(sup=sup,swimmer=swimmer,jetty=jetty,umbrella=umbrella)
CASES=['glare','spray','sails','rowing boats and kayaks','people and paddleboards','jetty, posts, flags','blur','haze','dusk','heavy compression','part hidden','umbrellas and swimmers']
N=192 if kind=='hard' else 128
for i in range(k,N,4):
    r=random.Random(90000+i+OFF);np.random.seed(90000+i+OFF);n=HELD[(i//len(CASES))%8] if kind=='hard' else HELD[i%8];im,hz=scene(n,r);W=im.shape[1];bx=[];case=CASES[i%len(CASES)] if kind=='hard' else 'race course'
    im=light(im,r,.6)
    if case=='glare': glitter(im,hz,r);glitter(im,hz,r)
    # a sprint course: lanes of three, 85, 170 and 250 m out, tall buoys about 1.5 to 2 m, as a phone's 2560-pixel picture shows them, cropped to 1280
    f=2560*.78;tall=r.uniform(1.4,2.2);eye=r.uniform(2.2,4);cols=[brightcol(r),brightcol(r)];lanes=r.choice([1,2]);b0=[racing(r,'tube'),racing(r,'barrel')] if TRUE else [inflatable(r) for _ in range(2)];spots=[]
    if not TRUE and r.random()<.35: b0=[good[r.choice(B)] for _ in range(2)];c=r.choice(list(HUE));b0=[(recolour(b,c),g) for b,g in b0]
    ang=r.uniform(-.12,.12)
    for l in range(lanes):
        for j,d in enumerate((85,170,250)):
            h=round(f*tall/d);x=int(W*(.3+.4*l if lanes==2 else .5)+(ang*(j-1)*1.1+r.uniform(-.03,.03))*W*1.6);y=hz+3+round(f*eye/d*r.uniform(.8,1.1));b,g=b0[j==2];spots.append((d,x,y,h,b,g))
    occ=lambda x,h:any(abs(x-s[1])<h*1.6+s[3] for s in spots)
    foes={'sails':[sail],'rowing boats and kayaks':[kayak,motor,rower],'people and paddleboards':[person,sup],'jetty, posts, flags':[jetty,post,flag],'umbrellas and swimmers':[umbrella,swimmer]}.get(case,[])
    for _ in range(r.choice([2,3,4]) if foes else 0):
        h=r.choice([12,16,22,30,42]);
        for _t in range(20):
            x=r.randint(60,W-160)
            if not occ(x,h): break
        else: continue
        r.choice(foes)(im,x,hz+3+int(h*r.uniform(.2,1.2)),h,r)
    for d,x,y,h,b,g in sorted(spots,key=lambda s:-s[0]):
        q=paste(im,b,g,x,y,h)
        if not q: continue
        # one behind another: past 35% covered, the far one isn't there to be found
        cov=lambda o:max(0,min(o[2],q[2])-max(o[0],q[0]))*max(0,min(o[3],q[3])-max(o[1],q[1]))/((o[2]-o[0])*(o[3]-o[1]))
        bx=[o for o in bx if cov(o)<=.35]
        if case=='part hidden' and r.random()<.6: c=int(h*r.uniform(.15,.35));sea_=im[min(y+4,im.shape[0]-c-1):min(y+4,im.shape[0]-c-1)+c,q[0]:q[2]].copy();im[y-c:y-c+sea_.shape[0],q[0]:q[2]]=sea_;q=[q[0],q[1],q[2],y-c]
        bx.append(q)
    # one buoy drawn over another counts once: the nearer one was skipped in the list, so drop pictures where that happened
    if len(bx)<len(spots) and lanes==2 and False: continue
    if case=='spray':
        for _ in range(3): spray(im,r.randint(0,W),hz+r.randint(20,120),r.randint(20,45),r)
    if case=='haze': c=r.uniform(.4,.65);im=(im*(1-c)+np.array(im[:20].mean((0,1)))*c).astype(np.uint8)
    if case=='dusk': im=np.clip(im*np.array([.45,.42,.5])*r.uniform(.7,1.1),0,255).astype(np.uint8)
    if case=='blur': K=r.choice([5,7,9]);ker=np.zeros((K,K),np.float32);ker[K//2]=1/K;im=cv2.filter2D(im,-1,ker)
    if case=='heavy compression': im=cv2.imdecode(cv2.imencode('.jpg',im,[1,r.randint(18,32)])[1],1)
    save(finish(im,r,jpg=.3),kind,i,L,boxes=bx,sea=case,size=n,col='x',hz=hz)
json.dump(L,open(f'{S}{kind}/part{k}.json','w'))

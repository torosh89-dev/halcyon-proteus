import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from seas import *
import json,random,math
def cuts():
    c=S+'cuts.npy'
    if os.path.exists(c): return np.load(c,allow_pickle=True).item()
    src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'outlines.py')).read();ns={};exec(src[src.index('G={1:'):src.index('P={int')],{},ns);good={}
    for k,boxes in ns['G'].items():
        m=cv2.imread(P[k]);m=cv2.resize(m,None,fx=500/m.shape[1],fy=500/m.shape[1],interpolation=cv2.INTER_AREA);h,w=m.shape[:2]
        for bi,(a,b,cc,d) in enumerate(boxes):
            r=(int(a*w),int(b*h),int((cc-a)*w),int((d-b)*h));mask=np.zeros((h,w),np.uint8);cv2.grabCut(m,mask,r,np.zeros((1,65)),np.zeros((1,65)),4,cv2.GC_INIT_WITH_RECT);f=((mask==1)|(mask==3)).astype(np.uint8);x,y,ww,hh=r;f=f[y:y+hh,x:x+ww];ys,xs=np.where(f)
            if f.mean()<.25: continue
            q=(slice(ys.min(),ys.max()+1),slice(xs.min(),xs.max()+1));good[f'{k}.{bi}']=(m[y:y+hh,x:x+ww][q],f[q])
    np.save(c,good,allow_pickle=True);return good
good=cuts();ks=sorted(good,key=float);A,B=ks[::2],ks[1::2]
HZ={21:.52,12:.42,15:.53,5:.465,17:.3,20:.56,8:.385,1:.385,6:.5,11:.41,16:.42,26:.305,30:.21,2:.51,27:.505,22:.08}
TUNE=[21,12,15,5,17,20,8,1];HELD=[6,11,16,26,30,2,27,22];SPARE=[28,3,10,29,23,4]
HUE={'orange':9,'yellow':26,'red':177,'pink':165}
def recolour(b2,col):
    if col=='green': return b2
    hs=cv2.cvtColor(b2,cv2.COLOR_BGR2HSV).astype(int);g=(hs[...,0]>30)&(hs[...,0]<100)&(hs[...,1]>50);hs[...,0][g]=HUE[col];hs[...,1][g]=np.minimum(255,hs[...,1][g]*1.1);hs[...,2][g]=np.minimum(255,hs[...,2][g]*1.5);return cv2.cvtColor(hs.astype(np.uint8),cv2.COLOR_HSV2BGR)
HSV=lambda h,s,v:tuple(int(x) for x in cv2.cvtColor(np.uint8([[[h%180,s,v]]]),cv2.COLOR_HSV2BGR)[0,0])
def brightcol(r):
    q=r.random()
    if q<.15: return (240,240,240)
    if q<.27: return (30,30,32)
    return HSV(r.choice([5,9,12,24,28,177,2,165,50,120]),r.randint(170,255),r.randint(170,255))
def inflatable(r):
    """a tall blow-up racing buoy: drum, cone, pillar or ball, one bold colour, sometimes a band or panel, shaded round"""
    H=200;W=int(H/r.uniform(1.15,3.2));im=np.zeros((H,W,3),float);c=np.array(brightcol(r),float);im[:]=c;f=np.zeros((H,W),np.uint8);kind=r.choice(['drum','cone','pillar','ball'])
    if kind=='cone': cv2.fillPoly(f,[np.array([[int(W*.35),0],[int(W*.65),0],[W-1,H-1],[0,H-1]])],1)
    elif kind=='ball': cv2.ellipse(f,(W//2,H//2),(W//2,H//2),0,0,360,1,-1)
    else: cv2.ellipse(f,(W//2,14),(W//2,14),0,0,360,1,-1);f[14:H]=1
    if r.random()<.5: y=r.randint(20,120);im[y:y+r.randint(15,60)]=brightcol(r) if r.random()<.5 else (245,245,245)
    if r.random()<.4: y=r.randint(30,110);im[y:y+45,W//4:3*W//4]=brightcol(r)
    sh=1-r.uniform(.1,.55)*np.abs(np.linspace(-1,1,W)-r.uniform(-.7,.7));im*=sh[None,:,None]*np.linspace(1.05,.8,H)[:,None,None];return np.clip(im,0,255).astype(np.uint8),f
def racecol(r):
    q=r.random()
    if q<.3: return HSV(r.randint(18,30),r.randint(150,255),r.randint(120,255))
    if q<.45: return HSV(r.randint(8,17),r.randint(170,255),r.randint(130,255))
    if q<.62: return HSV(r.choice([0,2,4,176,178]),r.randint(150,250),r.randint(60,240))
    if q<.76: return HSV(r.randint(40,85),r.randint(120,255),r.randint(70,240))
    if q<.86: return (r.randint(215,250),)*3
    return brightcol(r)
def racing(r,kind=None):
    """what the World Rowing beach sprint courses use: a slim blow-up tube (slalom) or a fat barrel (turning), often leaning with the wind"""
    kind=kind or r.choice(['tube','tube','barrel']);H=220;W=int(H/(r.uniform(3,6.2) if kind=='tube' else r.uniform(1.2,1.75)));c=np.array(racecol(r),float);im=np.zeros((H,W,3),float);im[:]=c;f=np.zeros((H,W),np.uint8)
    q=int(W*(r.uniform(.2,.5) if kind=='tube' else r.uniform(.15,.35)));cv2.rectangle(f,(q,0),(W-1-q,H-1),1,-1);cv2.rectangle(f,(0,q),(W-1,H-1-q),1,-1);[cv2.circle(f,p,q,1,-1) for p in((q,q),(W-1-q,q),(q,H-1-q),(W-1-q,H-1-q))]
    if r.random()<.35:
        y=r.randint(25,110);k=(20,20,20) if r.random()<.7 else (245,245,245)
        for i in range(r.randint(1,4)): cv2.line(im,(int(W*.25),y+i*9),(int(W*r.uniform(.5,.8)),y+i*9+r.randint(-3,3)),k,r.randint(2,5))
    if r.random()<.15: y=r.randint(8,60);im[y:y+r.randint(8,30)]=(245,245,245)
    x=np.linspace(-1,1,W)-r.uniform(-.9,.9);im*=(1-r.uniform(.15,.65)*np.abs(x))[None,:,None]*np.linspace(1.08,r.uniform(.65,.95),H)[:,None,None]
    if r.random()<.4: im=im+70*np.exp(-(x/.18)**2)[None,:,None]
    im=np.clip(im,0,255).astype(np.uint8);a=r.gauss(0,11 if kind=='tube' else 5);a=max(-32,min(32,a));n=int(abs(math.sin(math.radians(a)))*H+W+4);h=int(H*math.cos(math.radians(a))+abs(math.sin(math.radians(a)))*W+4);M=cv2.getRotationMatrix2D((W/2,H/2),a,1);M[0,2]+=(n-W)/2;M[1,2]+=(h-H)/2
    im=cv2.warpAffine(im,M,(n,h),borderMode=cv2.BORDER_REPLICATE);f=cv2.warpAffine(f,M,(n,h));ys,xs=np.where(f);e=int(ys.max()-r.uniform(0,.06)*H);o=slice(ys.min(),e+1),slice(xs.min(),xs.max()+1);return im[o],f[o]
def rower(im,x,y,h,r):
    """a crew in a boat, close enough to show bright bibs, oar sleeves and painted blades"""
    skin=r.choice([(120,150,200),(60,80,120),(150,180,225)]);L=int(h*r.uniform(1.2,4));hull=r.choice([(235,235,235),(60,55,50),brightcol(r)]);poly(im,[(x-L//2,y-int(h*.16)),(x+L//2,y-int(h*r.uniform(.12,.4))),(x+int(L*.4),y),(x-int(L*.4),y)],hull);n=r.choice([1,1,2,4])
    for i in range(n):
        q=x+int((i-(n-1)/2)*h*.55);w=max(2,int(h*.2));t=y-int(h*.2);cv2.ellipse(im,(q,t-int(h*.3)),(w,max(2,int(h*.32))),r.randint(-20,20),0,360,brightcol(r),-1,cv2.LINE_AA)
        if r.random()<.5: cv2.rectangle(im,(q-w//2,t-int(h*.35)),(q+w//2,t-int(h*.15)),brightcol(r),-1)
        cv2.circle(im,(q,t-int(h*.68)),max(2,int(h*.13)),skin,-1,cv2.LINE_AA)
        if r.random()<.6: cv2.ellipse(im,(q,t-int(h*.72)),(max(2,int(h*.14)),max(1,int(h*.1))),0,180,360,brightcol(r),-1,cv2.LINE_AA)
        for s in(-1,1):
            u=q+s*int(h*.2);v=t-int(h*.25);X=q+s*int(h*r.uniform(.9,2.2));Y=t+int(h*r.uniform(-.3,.35));k=max(1,h//26);at=lambda p:(int(u+(X-u)*p),int(v+(Y-v)*p));cv2.line(im,(u,v),(X,Y),(35,35,35),k,cv2.LINE_AA);p=r.uniform(.15,.45);cv2.line(im,at(p),at(p+r.uniform(.06,.14)),brightcol(r),k*r.choice([2,3]),cv2.LINE_AA);cv2.line(im,at(0),at(.07),brightcol(r),k*2,cv2.LINE_AA)
            d=max(2,int(h*.07));a=(X-u,Y-v);m=math.hypot(*a)+1e-6;e=(int(X+a[0]/m*h*.3),int(Y+a[1]/m*h*.3));cv2.line(im,(X,Y),e,brightcol(r),d*2);mid=((X+e[0])//2,(Y+e[1])//2)
            if r.random()<.6: cv2.line(im,mid,e,brightcol(r),d*2)
def paste(im,b,f,x,y,h,r=random):
    H,W=im.shape[:2];w=max(3,round(b.shape[1]*h/b.shape[0]));b2=cv2.resize(b,(w,h),interpolation=cv2.INTER_AREA);a=cv2.resize(f.astype(np.float32),(w,h),interpolation=cv2.INTER_AREA)[...,None]
    x0=x-w//2
    if y-h<3 or y>H-3 or x0<3 or x0+w>W-3: return None
    im[y-h:y,x0:x0+w]=(b2*a+im[y-h:y,x0:x0+w]*(1-a)).astype(np.uint8);return [x0,y-h,x0+w,y]
def poly(im,pts,c): cv2.fillPoly(im,[np.array(pts,np.int32)],c,cv2.LINE_AA)
# ---- look-alikes
def sail(im,x,y,h,r):
    c=brightcol(r) if r.random()<.6 else (240,240,240);poly(im,[(x,y-h),(x+int(h*r.uniform(.3,.55)),y-int(h*.12)),(x,y-int(h*.12))],c)
    if r.random()<.6: poly(im,[(x-1,y-int(h*.9)),(x-int(h*.3),y-int(h*.12)),(x-1,y-int(h*.12))],c)
    poly(im,[(x-int(h*.35),y-int(h*.1)),(x+int(h*.5),y-int(h*.1)),(x+int(h*.4),y),(x-int(h*.3),y)],brightcol(r));return 1
def kayak(im,x,y,h,r):
    L=int(h*r.uniform(2.2,4.5));c=brightcol(r);cv2.ellipse(im,(x,y-int(h*.12)),(L//2,max(1,int(h*.14))),0,0,360,c,-1,cv2.LINE_AA)
    for i in range(r.choice([1,1,2,4])): 
        q=x+int((i-.5)*h*.8);cv2.ellipse(im,(q,y-int(h*.5)),(max(1,int(h*.17)),max(1,int(h*.3))),0,0,360,brightcol(r),-1,cv2.LINE_AA);cv2.circle(im,(q,y-int(h*.88)),max(1,int(h*.12)),(120,150,190),-1,cv2.LINE_AA)
    cv2.line(im,(x-int(h*.9),y-int(h*r.uniform(.2,.8))),(x+int(h*.9),y-int(h*r.uniform(.2,.8))),(60,60,60),1,cv2.LINE_AA)
def person(im,x,y,h,r):
    skin=r.choice([(120,150,200),(60,80,120),(150,180,225)]);w=max(2,int(h*.14));cv2.rectangle(im,(x-w,y-int(h*.45)),(x-1,y),skin,-1);cv2.rectangle(im,(x+1,y-int(h*.45)),(x+w,y-int(h*r.uniform(0,.1))),skin,-1);cv2.rectangle(im,(x-w-1,y-int(h*.82)),(x+w+1,y-int(h*.42)),brightcol(r),-1);cv2.circle(im,(x,y-int(h*.9)),max(1,int(h*.09)),skin,-1,cv2.LINE_AA)
    cv2.line(im,(x+w,y-int(h*.78)),(x+int(w*r.uniform(1.5,3.5)),y-int(h*r.uniform(.4,1))),skin,max(1,w//3),cv2.LINE_AA)
def cap(im,x,y,h,r):
    q=max(3,h//3);cv2.ellipse(im,(x,y),(q,q),0,180,360,brightcol(r),-1,cv2.LINE_AA)
def bird(im,x,y,h,r):
    q=max(4,h//2);cv2.ellipse(im,(x,y-q//2),(q,max(1,q//3)),r.randint(-25,25),0,360,r.choice([(245,245,245),(50,50,50)]),-1,cv2.LINE_AA)
def flag(im,x,y,h,r):
    cv2.line(im,(x,y),(x,y-int(h*1.5)),(200,200,200),1,cv2.LINE_AA);poly(im,[(x,y-int(h*1.5)),(x+int(h*.6),y-int(h*1.35)),(x,y-int(h*1.1))],brightcol(r))
def post(im,x,y,h,r):
    w=max(1,h//9);cv2.rectangle(im,(x-w//2,y-int(h*1.3)),(x+w-w//2,y),(50,60,70),-1)
def motor(im,x,y,h,r):
    L=int(h*r.uniform(1.6,3));poly(im,[(x-L//2,y-int(h*.4)),(x+L//2,y-int(h*.45)),(x+int(L*.4),y),(x-int(L*.42),y)],r.choice([(240,240,240),brightcol(r)]));cv2.rectangle(im,(x-int(L*.15),y-int(h*.9)),(x+int(L*.1),y-int(h*.4)),(200,190,180),-1);cv2.circle(im,(x+int(L*.2),y-int(h*.6)),max(1,h//8),brightcol(r),-1)
def spray(im,x,y,h,r):
    for _ in range(int(h*4)): cv2.circle(im,(int(r.gauss(x,h*.9)),int(y-abs(r.gauss(0,h*.4)))),r.choice([0,1,1,2]),(245,245,245),-1)
def umbrella(im,x,y,h,r):
    cv2.line(im,(x,y),(x,y-h),(190,190,190),max(1,h//25),cv2.LINE_AA);cv2.ellipse(im,(x,y-int(h*.7)),(int(h*.5),int(h*.32)),0,180,360,brightcol(r),-1,cv2.LINE_AA)
FOES=dict(sail=sail,kayak=kayak,person=person,cap=cap,bird=bird,flag=flag,post=post,motor=motor,spray=spray)
def glitter(im,hz,r):
    H,W=im.shape[:2];x0=r.uniform(.1,.9)*W;w=r.uniform(40,160);c=r.choice([(255,255,255),(150,205,250),(120,190,250)])
    for _ in range(r.randint(400,3500)):
        y=hz+3+int((H-hz-6)*r.random()**1.6);d=1+(y-hz)/90;cv2.ellipse(im,(int(r.gauss(x0,w)),y),(int(r.uniform(.5,2.5)*d),int(r.uniform(0,.9)*d)),0,0,360,c,-1)
def scene(n,r,H=520):
    im=bg(n);hz=HZ.get(n);hh=im.shape[0]
    if hz is None: t=r.randint(0,max(0,hh-H));return im[t:t+H].copy(),None
    y=int(hz*hh);t=max(0,min(y-r.randint(150,260),hh-H));return im[t:t+H].copy(),y-t
def light(im,r,k=1):
    f=im.astype(np.float32);f=(f-110)*r.uniform(1-.35*k,1+.25*k)+110+r.uniform(-30,30)*k;f*=np.array([r.uniform(1-.1*k,1+.1*k) for _ in range(3)],np.float32);return np.clip(f,0,255).astype(np.uint8)
def finish(im,r,blur=(.3,.9),noise=(1,4.5),jpg=.6):
    im=cv2.GaussianBlur(im,(0,0),r.uniform(*blur));im=np.clip(im+np.random.normal(0,r.uniform(*noise),im.shape),0,255).astype(np.uint8)
    if r.random()<jpg: im=cv2.imdecode(cv2.imencode('.jpg',im,[1,r.randint(45,92)])[1],1)
    return im
def save(im,split,i,L,**o):
    p=f'{S}{split}/{i}.raw';open(p,'wb').write(cv2.cvtColor(im,cv2.COLOR_BGR2RGBA).tobytes());L.append(dict(raw=p,w=im.shape[1],h=im.shape[0],**o))

import json,sys,glob,time,os,numpy as np,jax,jax.numpy as jnp,optax,base64
MODE=sys.argv[1];EP=int(sys.argv[2])
def load(p):
    R=json.load(open(p));X=np.fromfile(p.replace('.json','.bin'),np.int8).reshape(-1,28,24,3);o=0
    for r in R: n=len(r['c']);r['c']=np.array(r['c'],float).reshape(-1,38);r['x']=X[o:o+n];o+=n
    return R
D=[r for p in sorted(glob.glob('tr/feat*.json')) for r in load(p)];T=load('tr/tune.json')
hold={'sea1','sea17','sea8'} if MODE=='cv' else set();ids=sorted(json.load(open('bglines.json')));hb={'oi'+i for j,i in enumerate(ids) if j%5==1} if MODE=='cv' else set()
if os.path.exists('drop.json'): bad=set(json.load(open('drop.json')));D=[r for r in D if r['sea'] not in bad]
TRN=[r for r in D+T if r['sea'] not in hold|hb];VAL=[r for r in D if r['sea'] in hold|hb];VT=[r for r in T if r['sea'] in hold]
def xy(R):
    c=np.concatenate([r['c'] for r in R]);x=np.concatenate([r['x'] for r in R]);k=(c[:,0]>.6)|(c[:,0]<.42);return x[k],c[k,6:],(c[k,0]>.5).astype(np.float32)
X,F,Y=xy(TRN);mu,sd=F.mean(0),F.std(0)+1e-3;print(len(Y),'shapes',Y.mean().round(3),flush=True)
def init(k):
    ks=jax.random.split(k,8);he=lambda k,s,f:jax.random.normal(k,s)*np.sqrt(2/f)
    return dict(a=he(ks[0],(3,3,3,12),27),ab=jnp.zeros(12),b=he(ks[1],(3,3,12,20),108),bb=jnp.zeros(20),c=he(ks[2],(3,3,20,24),180),cb=jnp.zeros(24),d=he(ks[3],(7*6*24+32,40),1040),db=jnp.zeros(40),e=he(ks[4],(40,1),40)*.1,eb=jnp.zeros(1))
def net(p,x,f,key=None):
    cv=lambda x,w,b:jax.nn.relu(jax.lax.conv_general_dilated(x,w,(1,1),'SAME',dimension_numbers=('NHWC','HWIO','NHWC'))+b);pool=lambda x:jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,2,2,1),(1,2,2,1),'VALID')
    x=pool(cv(x,p['a'],p['ab']));x=pool(cv(x,p['b'],p['bb']));x=cv(x,p['c'],p['cb']).reshape(x.shape[0],-1);x=jnp.concatenate([x,f],1)
    if key is not None: x=x*jax.random.bernoulli(key,.75,x.shape)/.75
    h=jax.nn.relu(x@p['d']+p['db']);return (h@p['e']+p['eb'])[:,0]
nf=lambda f:np.clip((f-mu)/sd,-4,4).astype(np.float32)
B=256;steps=EP*(len(Y)//B);opt=optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,2.5e-3,200,steps,1e-5),weight_decay=1e-3);p=init(jax.random.PRNGKey(0));st=opt.init(p)
@jax.jit
def step(p,st,x,f,y,k):
    def L(p): z=net(p,x,f,k);y2=y*.98+.01;return optax.sigmoid_binary_cross_entropy(z,y2).mean()
    l,g=jax.value_and_grad(L)(p);u,st=opt.update(g,st,p);return optax.apply_updates(p,u),st,l
fw=jax.jit(net);Fn=nf(F);rng=np.random.default_rng(0);key=jax.random.PRNGKey(1);t0=time.time()
for e in range(EP):
    o=rng.permutation(len(Y));tot=0
    for i in range(0,len(Y)//B*B,B):
        j=o[i:i+B];x=X[j].astype(np.float32)/25
        if rng.random()<.5: x=x[:,:,::-1]
        x=x*rng.uniform(.8,1.25,(B,1,1,1)).astype(np.float32);key,k=jax.random.split(key);p,st,l=step(p,st,x,Fn[j],Y[j],k);tot+=float(l)
    print(e,round(tot/(len(Y)//B),4),round(time.time()-t0),flush=True)
def score(R): return [np.array(jax.nn.sigmoid(net(p,r['x'].astype(np.float32)/25,nf(r['c'][:,6:])))) if len(r['c']) else np.zeros(0) for r in R]
src=open('fit.py').read();exec(src[src.index('def ev('):src.index('seas=sorted')])
np.save('net.npy',dict(p={k:np.array(v) for k,v in p.items()},mu=mu,sd=sd),allow_pickle=True)
if MODE=='cv':
    PV,PT=score(VAL),score(VT)
    for th in(.3,.4,.5,.6,.7):
        s=''
        for nm,R,P in(('tune',VT,PT),('mixed-sea',[r for r in VAL if r['sea'][0]=='s'],[q for r,q in zip(VAL,PV) if r['sea'][0]=='s']),('mixed-real-beach',[r for r in VAL if r['sea'][0]=='o'],[q for r,q in zip(VAL,PV) if r['sea'][0]=='o'])):
            a=ev(R,P,th);s+=f'  {nm} {100*a[0]:.1f}/{100*a[1]:.1f}'
        print(th,s)
    fp={}
    for r,q in zip(VAL,PV): fp[r['sea']]=max(fp.get(r['sea'],0),max([v for v,c in zip(q,r['c']) if c[0]<.05],default=0))
    json.dump({k:float(v) for k,v in fp.items()},open('fp.json','w'))

# Turns the CAD previews of the four devices into site/models, Hal's clips and the logo outlines.
# python3 tools/site-models.py <folder with af/<artifact id>/project/preview.mesh.txt> <this repository>
import json,gzip,base64,glob,re,sys,struct,array
S,R=sys.argv[1],sys.argv[2]
# id: prefix, units per mm, axes
M={'hoopoe':('4c8c',51.6,'z'),'aetos':('323e',46.5,'z'),'proteus':('a049',31.4,'z'),'bowseye':('1ae3',29.4,'z')}
LIFT={('aetos',18):.3,('aetos',22):.55,('aetos',38):.3,('aetos',39):.4,('aetos',40):.4,('proteus',11):.3,('proteus',21):.5,('proteus',22):.5,('proteus',23):.5,('proteus',26):.6,('proteus',53):.9}
if len(sys.argv)>3: LIFT={k:v*.6 for k,v in LIFT.items()}   # any third argument: write shapes for tools/site-renders.py instead (use a copy of this repository)
def kind(c,idx,name):
  r,g,b=c>>16,c>>8&255,c&255
  if c in(0xc3c5c7,0xc7ccd1,0xb9bbbd,0xc9ccd0,0xd9dde0,0xb8babd,0x9a968f): return 'metal'
  if c in(0xc9a24b,0xc2a14d,0xb58a4a): return 'brass'
  if c in(0xdfe8ea,0xcfe0e4,0x15110f): return 'glass'
  if c in(0x26262a,0x26221f,0x3a2a22,0x33241d,0x2a2a2c,0xb5482a,0x4a362c): return 'rubber'
  return 'paint'
# which parts change with the colour of the device (site/js/colours.js): casing, accents, keys, rubber skin. Lettering and screens never do.
def role(c,idx,name):
  if (name,idx) in {('aetos',17),('aetos',40),('proteus',11),('proteus',20),('proteus',23),('proteus',53)}: return ''
  if c==0x4a362c or (name,idx) in {('proteus',41),('proteus',42)}: return 'k'
  return {0xebe1d6:'b',0xd9cdbf:'b',0xa5370f:'a',0x96300f:'a',0x33241d:'s',0x3a2a22:'s',0xc9c4bd:'s'}.get(c,'')
for n,(pre,u,up) in M.items():
  t=open(glob.glob(f'{S}/af/{pre}*/project/preview.mesh.txt')[0]).read()
  d=json.loads(gzip.decompress(base64.b64decode(t.split('base64,',1)[1])))
  parts=[]
  for idx,m in enumerate(d):
    if n=='bowseye' and idx in(34,35,36,37): continue
    q=[0,0,0];P=[]
    for k in range(0,len(m['points']),3): q=[q[j]+m['points'][k+j] for j in range(3)];P.append(q)
    c=0;C=[]
    for x in m['corners']: c+=x;C.append(c)
    for cp in m['copies']:
      a=cp['matrix'];V=[]
      for x,y,z in P:
        w=[a[j]*x+a[4+j]*y+a[8+j]*z+a[12+j] for j in range(3)]
        if up=='z': w=[w[0],w[2],-w[1]]
        V.append([v/u for v in w])
      det=a[0]*(a[5]*a[10]-a[6]*a[9])-a[4]*(a[1]*a[10]-a[2]*a[9])+a[8]*(a[1]*a[6]-a[2]*a[5])
      I=C if det>0 else [C[i+o] for i in range(0,len(C),3) for o in(0,2,1)]
      parts.append([cp['color'],V,I,idx])
  if n=='hoopoe': print([hex(p[0]) for p in parts][:5])
  import math
  # Aetos and Proteus sit on a rail with the screen tipped back 55 degrees; stand them up so it faces you
  tip=math.radians(37 if n in('aetos','proteus') else 0); co,si=math.cos(tip),math.sin(tip)
  for p in parts: p[1]=[[x,y*co-z*si,y*si+z*co] for x,y,z in p[1]]
  up=math.radians(18); ax={'aetos':(0,math.sin(up),math.cos(up)),'proteus':(0,math.sin(up),math.cos(up)),'hoopoe':(0,0,1),'bowseye':(0,1,0)}[n]
  lo=[min(v[j] for p in parts for v in p[1]) for j in range(3)];hi=[max(v[j] for p in parts for v in p[1]) for j in range(3)]
  mid=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]; print(n,'size mm',[round(h-l) for h,l in zip(hi,lo)])
  out=[];alo={}
  for c,V,I,idx in parts:
    q=[sum((v[j]-mid[j])*ax[j] for j in range(3)) for v in V]; alo.setdefault(idx,(min(q)+max(q))/2)
  same={'hoopoe':(9,(8,23,28)),'aetos':(10,(18,22,38,39,40)),'proteus':(4,(11,21,22,23,26,53)),'bowseye':(1,(2,3))}[n]
  for k in same[1]: alo[k]=alo[same[0]]
  for c,V,I,idx in parts:
    V=[[v[j]-mid[j] for j in range(3)] for v in V]
    cz=alo[idx]
    # the picture and lettering are thousandths above the window; lift them so they don't flicker
    up_=LIFT.get((n,idx),0); V=[[v[j]+ax[j]*up_ for j in range(3)] for v in V]
    p=array.array('h',[round(x*100) for v in V for x in v]); i=array.array('H',I)
    out.append(dict(**({'n':idx} if len(sys.argv)>3 else {}),**({'r':role(c,idx,n)} if role(c,idx,n) else {}),c='%06x'%c,k=kind(c,idx,n),z=round(cz,1),p=base64.b64encode(p.tobytes()).decode(),i=base64.b64encode(i.tobytes()).decode()))
  json.dump(dict(axis=[round(a,4) for a in ax],size=[round(h-l,1) for h,l in zip(hi,lo)],parts=out),open(f'{R}/site/models/{n}.json','w'),separators=(',',':'))
# Hal clips
h=json.load(open(R+'/voice/hal.json'))['clips'];b=open(R+'/voice/hal.bin','rb').read()
def clip(f,*ks): open(f'{R}/site/audio/{f}.mp3','wb').write(b''.join(b[h[k][0]:h[k][0]+h[k][1]] for k in ks))
clip('slide','longer, slower slide.');clip('fade',"don't let it fade.");clip('bank',"every stroke's money in the bank.")
clip('rushing','your body weight moving toward the stern carries the boat along on the recovery.','rushing in throws that weight at the footplate, so the boat checks hard at the catch and loses speed.','the fix: hands away quickly, then let the seat follow slowly, easing into the catch.')
# lettering out of "by halcyon"
art=open(R+'/js/art.js').read()
g=lambda k:re.search(r'^\s*'+k+r': \[([\d.]+), ([\d.]+), "([^"]+)"',art,re.M).groups()
subs=['M'+s for s in g('by')[2].split('M')[1:]]
def box(s):
  s=re.sub(r'[Zz]','',s); toks=re.findall(r'[MLHVC]|-?[\d.]+',s); x=y=0;X=[];Y=[];cmd='';b=[]
  need=dict(M=2,L=2,H=1,V=1,C=6)
  for t in toks:
    if t in need: cmd=t;b=[];continue
    b.append(float(t))
    if len(b)==need[cmd]:
      if cmd=='H': x=b[0]
      elif cmd=='V': y=b[0]
      else: x,y=b[-2:]
      X.append(x);Y.append(y);b=[]
  return min(X),min(Y),max(X),max(Y)
print(set(re.findall('[a-zA-Z]',g('by')[2])))
bs=sorted((box(s),s) for s in subs); outer=[]
for bx,s in bs:
  for o in outer:
    if bx[0]>=o[0][0] and bx[2]<=o[0][2]+.1 and bx[1]>=o[0][1] and bx[3]<=o[0][3]: o[1]+=s;break
  else: outer.append([bx,s])
for o in outer: print([round(x,1) for x in o[0]],len(o[1]))
json.dump(dict(letters=[[o[0],o[1]] for o in outer],bird=g('bird'),figs={k:g(k) for k in('snake','lion','seal','proteus','word')}),open(S+'/logo.json','w'))

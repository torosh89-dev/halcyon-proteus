"""How the bow eye is marked, version 2 (rocks, piers, weirs, bridges, posts and a general hazard added). Fixed before any training.

HAZARD   a labelled thing other than a bird, at least 12 px on its long side at the 640 px the camera sees.
         People sitting in a labelled boat count as that boat. "ignore" boxes (rocky banks, far-off clutter, things nobody
         could name from the picture) are neither hazards nor false alarms, and a detection that only matches one is left out of
         every count. A picture with an ignore box never counts as clean, so ignoring can't make the marks look better.
SEEN     some non-bird detection covers it: IoU >= 0.3, or one box holds >= 60% of the other and is at most 6x its size.
NAMED    seen, and with exactly the right name.
FALSE    a non-bird detection that covers nothing labelled at all (birds, ignored and tiny things included).
Marks:   recall = seen / hazards.  clean = share of hazard-free pictures with no false alarm.  precision = 1 - false / detections.
Bands:   by long side at 640 px. A 1.5 m log is about 24 px at 48 m (12 s off at 4 m/s, the first warning) and 48 px at 24 m (6 s).
"""
import numpy as np
NAMES=['log','debris','buoy','boat','person','bird','rock','pier','weir','bridge','post','hazard']; IGNORE=12; BIRD=5; MIN=12; BANDS=(12,24,48)
def area(b): return max(0,b[2]-b[0])*max(0,b[3]-b[1])
def inter(a,b): return area((max(a[0],b[0]),max(a[1],b[1]),min(a[2],b[2]),min(a[3],b[3])))
def covers(a,b):
    i=inter(a,b); A,B=area(a),area(b)
    if i<=0: return False
    return i/(A+B-i)>=.3 or (i/min(A,B)>=.6 and max(A,B)<=6*min(A,B))
def aboard(p,G):
    """a person sitting in, or standing on, a boat"""
    w=p[2]-p[0]
    return any(g[4]==3 and min(p[2],g[2])-max(p[0],g[0])>.6*w and p[3]>g[1] and p[1]<g[3] for g in G)
def long(g,px): return max((g[2]-g[0])*px[0],(g[3]-g[1])*px[1])
def mark(G,P,px=(1,1)):
    """G: [x0,y0,x1,y1,c]; P: [x0,y0,x1,y1,c,score], normalised; px: width, height as the camera sees it."""
    H=[g for g in G if g[4] not in(BIRD,IGNORE) and long(g,px)>=MIN and not(g[4]==4 and aboard(g,G))]
    Z=[g for g in G if g[4]==IGNORE]; G=[g for g in G if g[4]!=IGNORE]
    fits=lambda p: any(covers(g,p) or inter(p,g)>.8*area(p) for g in G) or (p[4]==4 and aboard(p,G))
    P=[p for p in P if p[4]!=BIRD and (fits(p) or not any(covers(z,p) or inter(p,z)>.5*area(p) for z in Z))]; r=[]
    for g in H:
        m=[p for p in P if covers(g,p) or (p[4]==4 and g[4]==3 and aboard(p,[g]))]
        r.append((g[4],bool(m),any(p[4]==g[4] or (g[4]==3 and p[4]==4) for p in m),long(g,px)))
    F=[p for p in P if not fits(p)]
    return r,F,len(P)
def total(rows):
    """rows: (G,P,px) for each picture"""
    seen={c:[0,0,0] for c in range(12) if c!=BIRD}; band={b:[0,0] for b in BANDS}; false=det=clean=quiet=0
    for G,P,px in rows:
        r,F,n=mark(G,P,px); false+=len(F); det+=n
        for c,s,m,l in r:
            seen[c][0]+=1; seen[c][1]+=s; seen[c][2]+=m
            for b in BANDS:
                if l>=b: band[b][0]+=1; band[b][1]+=s
        if not r and not any(g[4]==IGNORE for g in G): clean+=1; quiet+=not F
    n,s,m=(sum(v[k] for v in seen.values()) for k in range(3))
    return dict(pictures=len(rows),hazards=n,recall=s/max(n,1),named=m/max(n,1),precision=1-false/max(det,1),false=false,clean_n=clean,clean=quiet/max(clean,1),
        band={b:(v[0],round(v[1]/max(v[0],1),3)) for b,v in band.items()},by={NAMES[c]:(v[0],round(v[1]/v[0],3) if v[0] else None,round(v[2]/v[0],3) if v[0] else None) for c,v in seen.items()})
def wilson(k,n,z=1.96):
    if not n: return 0,1
    p=k/n; d=1+z*z/n; c=p+z*z/2/n; h=z*np.sqrt(p*(1-p)/n+z*z/4/n/n); return (c-h)/d,(c+h)/d

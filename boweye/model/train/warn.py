"""warn.py : a second way of marking, by picture, written down on 1 January 2027 before any exam was run on any model. It uses score.py's matching unchanged and does not replace score.py's marks.
WARNED   share of pictures holding a hazard of 24 px or more where at least one such hazard is seen.
BIGGEST  share of those pictures where the biggest one (the likeliest to be nearest) is seen.
QUIET    share of hazard-free pictures with no false alarm (the same as score.py's).
One picture is not one warning: the app waits for 4 sightings, and nothing here measures that."""
import score as s
def warned(rows):
    n=a=b=0
    for G,P,px in rows:
        r=[x for x in s.mark(G,P,px)[0] if x[3]>=24]
        if r: n+=1; a+=any(x[1] for x in r); b+=max(r,key=lambda x:x[3])[1]
    return n,a,b
def show(rows):
    n,a,b=warned(rows); f=lambda k:'%d of %d, %.1f%% (%.1f-%.1f)'%(k,n,100*k/max(n,1),*(100*v for v in s.wilson(k,n)))
    print('  by picture: warned',f(a),'| biggest hazard seen',f(b))

import numpy as np,cv2,glob,os
S=os.environ.get('WORK','.')+'/'
P={int(os.path.splitext(os.path.basename(p))[0][4:]):p for p in glob.glob(S+'real/pfranktj/**/buoy*.*',recursive=True) if os.path.splitext(os.path.basename(p))[0][4:].isdigit()}
CROP={21:(0,0,.45,1),12:(0,0,.3,1),15:(.35,0,.64,.95),1:(.52,0,1,1),6:(.62,0,1,1),11:(0,0,.5,.85),16:(.5,0,1,1),17:(0,0,.36,1),27:(0,0,.3,1),28:(0,0,.32,1),3:(0,0,.38,1),10:(0,0,.5,.93),20:(.74,0,1,1),22:(0,0,.38,.85),26:(0,0,.24,1),29:(.76,0,1,.95),5:(.5,0,1,.9),30:(0,0,.2,1),23:(0,0,.42,1),8:(.63,0,1,1),2:(0,0,.45,.88),4:(0,0,.45,.9)}
def bg(k):
    a,b,c,d=CROP[k];m=cv2.imread(P[k]);h,w=m.shape[:2];q=m[int(b*h):int(d*h),int(a*w):int(c*w)];s=640/q.shape[1];q=cv2.resize(q,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC if s>1 else cv2.INTER_AREA);return cv2.hconcat([q,cv2.flip(q,1)])

# python tools/site-fade.py in.png out.png [in.png out.png ...]
# soften the cast shadow towards the edges of a cut-out, so the picture has no visible border
import bpy,sys,numpy as np
for f,o in zip(sys.argv[1::2],sys.argv[2::2]):
    im=bpy.data.images.load(f); w,h=im.size; p=np.empty(w*h*4,np.float32); im.pixels.foreach_get(p); p=p.reshape(h,w,4); a=p[...,3]
    x=np.linspace(0,1,w)[None]; y=np.linspace(0,1,h)[:,None]; e=np.minimum(np.minimum(x,1-x)/.2,np.minimum(y,1-y)/.1).clip(0,1); e=e*e*(3-2*e); solid=((a-.72)/.2).clip(0,1); p[...,3]=a*(solid+(1-solid)*e*.8); im.pixels.foreach_set(p.ravel()); im.filepath_raw=o; im.file_format='PNG'; im.save()

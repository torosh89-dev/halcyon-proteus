import os
import numpy as np,base64,sys
d=np.load('net.npy',allow_pickle=True).item();p=d['p'];out=[]
for k in 'abcde':
    w=p[k].reshape(-1,p[k].shape[-1]);s=np.abs(w).max(0)/127;s[s==0]=1;q=np.round(w/s).astype(np.int8);out.append(f'  {{ w: "{base64.b64encode(q.tobytes()).decode()}", s: {[float("%.4g"%v) for v in s]}, b: {[float("%.4g"%v) for v in p[k+"b"]]} }}')
f=lambda a:'['+', '.join('%.4g'%v for v in a)+']'
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../js/buoy-model.js'),'w').write('// The buoy scorer: a small neural network, trained on pictures of real buoys, beaches and boats. Not for editing by hand.\n// Three layers look at the 28 by 24 patch, two weigh that up with the measurements. Weights are whole bytes, each times its own scale.\nexport const SURE = %s, MEAN = %s, SPREAD = %s;\nexport const LAYERS = [\n%s\n];\n'%(sys.argv[1],f(d['mu']),f(d['sd']),',\n'.join(out)))

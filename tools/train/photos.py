import csv,random,collections,hashlib
name={r[0]:r[1] for r in csv.reader(open('oidv7-class-descriptions.csv'))};inv={v:k for k,v in name.items()}
W=['Beach','Coast','Ocean','Sea','Sailboat','Sailing','Kayak','Kayaking','Boating','Shore','Horizon','Bay','Rowing','Surfing','Lake','Watercraft','Dinghy','Surfboard','Boat','Lighthouse','Wave','Motorboat','Canoe'];ids={inv[w]:w for w in W if w in inv};B=collections.defaultdict(set)
for f,s in(('oidv7-val-annotations-human-imagelabels.csv','validation'),('oidv7-test-annotations-human-imagelabels.csv','test')):
    for r in csv.reader(open(f)):
        if r[2] in ids and r[3]=='1': B[ids[r[2]]].add((r[0],s))
print({k:len(v) for k,v in B.items()});used={l.split('\t')[0] for l in open('want.tsv')};random.seed(3);out={}
for k,v in B.items():
    v=sorted(v);random.shuffle(v);n=0
    for i,s in v:
        if i in out or i in used: continue
        out[i]=(s,k);n+=1
        if n>=60: break
open('bg.tsv','w').write(''.join(f'{i}\t{s}\t{k}\n' for i,(s,k) in out.items()));print(len(out))

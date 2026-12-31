cd "${WORK:-.}"; rm -f tr/feat*
node measure.mjs set/tune.json tr/tune.json
for b in 0 1 2 3 4 5; do for k in 0 1 2 3; do python3 pictures.py $k 400 $((b*1000)) & done; wait
python3 -c "import json;json.dump([o for k in range(4) for o in json.load(open(f'tr/part{k}.json'))],open('tr/all.json','w'))"; node measure.mjs tr/all.json tr/feat$b.json; done; echo done

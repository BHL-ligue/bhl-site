import json,re,collections,datetime,unicodedata
import numpy as np
from scipy.optimize import linear_sum_assignment
def norm(s):return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if not unicodedata.combining(c))
js=open('bhl-trades.js').read()
aliases={k:v for k,v in re.findall(r"'([^']+)':\['([^']+)','[^']+'\]",js)}
def org(s):return aliases.get(norm(s),s)
teams=sorted(set(aliases.values()))
drafts=json.load(open('bhl-trade-draft-index.json'))['picks']
trade=sum([json.load(open(f))['trades'] for f in ['bhl-trades-data-canonical.json','bhl-trades-additions.json']],[])
origin=collections.defaultdict(list);slot=collections.defaultdict(list)
for t in sorted(trade,key=lambda t:int(t['id'])):
 for m in t['moves']:
  p=re.match(r'^\*?(\d{4}) Draft Pick, Round (\d+) (?:Pick (\d+)|\((.+)\))\*?$',m['asset'])
  if p:
   y,r,n,o=p.groups(); y,r=int(y),int(r)
   (slot if n else origin)[y,r,int(n) if n else org(o)].append((int(t['id']),org(m['from']),org(m['to'])))
by={(d['year'],d['round']-(1 if d['year']==2019 else 0),d['slot']):d for d in drafts}
def valid(y,r,o,s):
 d=by.get((y,r,s))
 if not d:return None
 events=sorted(origin[y,r,o]+slot[y,r,s]);cur=o
 for i,a,b in events:
  if a!=cur:return False
  cur=b
 return cur==org(d['team'])
def mat(y,rs):return np.array([[sum(valid(y,r,o,s)==True for r in rs) for s in range(1,17)] for o in teams])

# 2019: the commissioner confirmed a manually inserted amateur first round.
# Fantrax round r maps to archive round r+1. Round 1 order is not inferred.
# Leave the target round out of the order estimate. Accept a link only when
# the independent rounds strongly support the same slot AND the full transfer
# chain for the target round ends at the official drafting franchise.
links={}
for y,r,o in list(origin):
 if y<2019 or y>2026 or not origin[y,r,o] or o not in teams or (y==2019 and r==1):continue
 rounds=sorted({d['round'] for d in drafts if d['year']==y and d['round']!=r})
 if y==2019:
  # The 2019 archive verifies a fixed order through Fantrax round 6,
  # followed by reverse odd rounds. Use only independently agreeing rounds:
  # even rounds + rounds 3 and 5; reverse the later odd rounds.
  rounds=[q for q in range(2,14) if q!=r]
  def actual(q,s):return 17-s if q>=7 and q%2 else s
  a=np.array([[sum(valid(y,q,k,actual(q,s))==True for q in rounds) for s in range(1,17)] for k in teams])
 else:
  def actual(q,s):return s
  a=mat(y,rounds)
 ii,jj=linear_sum_assignment(-a);i=teams.index(o);j=dict(zip(ii,jj))[i];s=actual(r,int(j+1))
 score=int(a[i,j]);runner=int(max(a[i,k] for k in range(16) if k!=j))
 # Also require this origin to be the strongest candidate for the selected slot.
 rival=int(max(a[k,j] for k in range(16) if k!=i))
 if score<max(5,len(rounds)*.65) or score-max(runner,rival)<3 or not valid(y,r,o,s):continue
 d=by[y,r,s]
 links[f'origin:{y}:{r}:{o}']={'slot':s,'support':score,'rounds':len(rounds),'nextBest':max(runner,rival),'transactions':[x[0] for x in sorted(origin[y,r,o]+slot[y,r,s])]}
# An origin-to-slot link must be unique per numbered pick.
counts=collections.Counter((k.split(':')[1],k.split(':')[2],v['slot']) for k,v in links.items())
links={k:v for k,v in links.items() if counts[(k.split(':')[1],k.split(':')[2],v['slot'])]==1}
print('reconstructed',len(links),collections.Counter(k.split(':')[1] for k in links))
print('Nashville example',links.get('origin:2022:10:NASHVILLE'),by[2022,10,13])
json.dump({'source':'TRADES et DRAFTS BHL — rapprochement de la chaîne de possession et du rang sur les autres rondes (2019 : ronde Fantrax + 1, ronde 1 non inférée)','links':links},open('bhl-trade-pick-links.json','w'),ensure_ascii=False,separators=(',',':'))

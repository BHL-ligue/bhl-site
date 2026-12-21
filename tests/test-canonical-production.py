"""No reserve points; only a center gets faceoff credit; correct period identity."""
import datetime as dt
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import bhl_period_production as p
import importlib.util
spec=importlib.util.spec_from_file_location("builder",Path(__file__).resolve().parents[1]/"scripts/build-canonical-production.py")
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
assert p.weights("C")["FOW"]==.05
assert all(p.weights(pos)["FOW"]==0 for pos in ["LW","RW","D"])
assert p.weights("G")["A"]==2.5
teams=[{"id":str(i),"name":"Team "+str(i),"players":[{"id":str(i),"name":"Player "+str(i),"position":"C","status":"ACTIVE"},{"id":str(i)+"r","name":"Reserve","position":"D","status":"RESERVE"}]} for i in range(16)]
identities={str(i):{"status":"confirmed","nhlId":i+100} for i in range(16)}
roster={"teams":teams,"rosterPeriod":12,"scoringPeriod":12,"updatedAt":"2026-12-20T23:00:00+00:00"}
rows=p.starters(roster,identities,{})
assert len(rows)==16 and all(x["starts"]==1 for x in rows.values())
assert not any(x["name"]=="Reserve" for x in rows.values())
p.get=lambda url: {"games":[]}  # verified no-game day
day=dt.date(2026,12,20)
r=p.calculate(roster,day,day,identities,{},True)
assert all(x["gp"]==0 and x["fpts"]==0 for x in r["players"])
assert r["complete"] and len(r["players"])==16
fake={"matchups":[{"away":{"teamName":"Team "+str(i),"score":0},"home":{"teamName":"Team "+str(i+1),"score":0}} for i in range(0,16,2)]}
starts,scorers,coverage,diag,m=b.summarize([r],{12:fake})
assert len(starts)==16 and sum(x["starts"] for x in scorers)==16 and not m
assert diag["matching"]==16
print("Canonical production: active-only, position weights, zero-game rows, aggregation and official comparison OK.")

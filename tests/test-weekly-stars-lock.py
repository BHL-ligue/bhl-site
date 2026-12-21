"""Regression checks for official weekly selections."""
import copy
import datetime as dt
import runpy
import sys
from pathlib import Path

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"scripts"))
mod=runpy.run_path(str(root/"scripts/sync-weekly-stars.py"))
merge=mod["merge"]
slots=mod["SLOTS"]
players=[{"id":str(i),"nhlId":i,"name":f"Player {i}","slot":slot,"eligible":[slot],"gp":3,"fpts":10,"fpg":3.33}
         for i,slot in enumerate(slots,1)]
old={"periods":[{"period":11,"start":"2026-12-07","end":"2026-12-13","players":players,"complete":True}]}
different=copy.deepcopy(old["periods"][0])
different["players"][0]["name"]="Would overwrite"
proposal={"season":2026,"periods":[different]}
first=merge(old,proposal)
assert first["periods"][0]["players"]==players
assert first["periods"][0]["locked"]
assert merge(first,proposal)==first
new=copy.deepcopy(different)
new.update(period=12,start="2026-12-14",end="2026-12-20")
out=merge(first,{"season":2026,"periods":[new]})
assert len(out["periods"])==2
assert out["periods"][1]["locked"]
manually=copy.deepcopy(out)
manually["periods"][1]["players"][0]["fpts"]=12
assert merge(manually,{"season":2026,"periods":[new]})==manually
for bad in [dict(season=2027,periods=[]),dict(season=2026,periods=[dict(new,end="2026-12-21")])]:
    try: merge(out,bad)
    except ValueError: pass
    else: raise AssertionError("Should reject season/date mismatch")
mod["collect"].__globals__["get"]=lambda url: {"games":[{"id":1,"gameType":2,"gameState":"LIVE","gameDate":"2026-12-20"}]}
try: mod["collect"](dt.date(2026,12,20),dt.date(2026,12,20),{})
except ValueError: pass
else: raise AssertionError("Should reject unfinished game")
print("Weekly honours: immutable publication, conflict protection, unfinished-game guard OK.")

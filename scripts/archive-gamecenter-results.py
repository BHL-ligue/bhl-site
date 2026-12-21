"""Read-only official historical scores from the public Fantrax archives.
Use only previously documented BHL league IDs; never send an API credential.
No live snapshot, existing archival data or database is modified.
"""
import datetime as dt
import json
import math
from pathlib import Path
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import urllib.parse
import urllib.request
import urllib.error

ROOT=Path(__file__).resolve().parents[1]
BASE="https://www.fantrax.com/fxea/general/"
DEST=ROOT/"data/gamecenter/historical-regular.json"
CURRENT=2026
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

def request(method, **params):
    if method not in {"getLeagueInfo","getMatchupScores"}:
        raise ValueError("Unsupported public method")
    url=BASE+method+"?"+urllib.parse.urlencode(params)
    req=urllib.request.Request(url,headers={"User-Agent":"BHL-Archives/1.0","Accept":"application/json"})
    for trial in range(3):
        try:
            with urllib.request.build_opener(NoRedirect()).open(req,timeout=30) as resp:
                d=json.load(resp)
            if not isinstance(d,dict) or "error" in d or "errors" in d:
                raise ValueError("Fantrax returned an error")
            return d
        except urllib.error.HTTPError as exc:
            if exc.code in (401,403,404):
                raise ValueError("Public archive unavailable") from None
            if trial==2: raise RuntimeError("Request failed: "+method) from None
        except ValueError: raise
        except Exception:
            if trial==2: raise RuntimeError("Request failed: "+method) from None
        time.sleep(2**trial)

def parse_scores(raw, period, teams):
    if raw.get("period")!=period or not isinstance(raw.get("matchups"),list):
        raise ValueError("Wrong or incomplete period")
    games={}
    for m in raw["matchups"]:
        sides=[]
        for side in ("away","home"):
            row=m[side]; tid=row["teamId"]; score=row.get("score")
            if tid not in teams or isinstance(score,bool) or not isinstance(score,(int,float)) or not math.isfinite(score):
                raise ValueError("Unknown team or invalid score")
            sides.append({"teamId":tid,"teamName":teams[tid]["name"],"score":score})
        a,b=sides
        ids=tuple(sorted((a["teamId"],b["teamId"])))
        if ids[0]==ids[1]: raise ValueError("Self matchup")
        signature={x["teamId"]:x["score"] for x in sides}
        if ids in games:
            prev=games[ids]
            if signature!={x["teamId"]:x["score"] for x in prev.values()}:
                raise ValueError("Conflicting duplicate matchup")
            raise ValueError("Duplicate matchup; multiplicity unverified")
        games[ids]={"away":a,"home":b}
    if not games or set(tid for pair in games for tid in pair)!=set(teams):
        raise ValueError("No matches or incomplete team coverage")
    appearances=Counter(tid for pair in games for tid in pair)
    if len(set(appearances.values()))!=1: raise ValueError("Unbalanced period coverage")
    if all(x["score"]==0 for g in games.values() for x in g.values()):
        raise ValueError("All scores zero; completion not verified")
    return list(games.values())

def archive_season(item, playoff, old):
    season=item["season"]
    if old and old.get("status")=="complete":
        print("PRESERVED",season,flush=True); return old
    try:
        archive=json.loads((ROOT/"data/ownership"/item["file"]).read_text())
        league=item["leagueId"]
        if archive["leagueId"]!=league or archive["season"]!=season or playoff["leagueId"]!=league:
            raise ValueError("Archive identity mismatch")
        if len(archive["teams"])!=16:
            raise ValueError("Unexpected team count")
        # Both documents were collected from Fantrax before this migration.
        first=min(r["period"] for r in playoff["rounds"])
        if not isinstance(first,int) or first<=1: raise ValueError("Unverified regular season cutoff")
        cutoff=first-1
        expected=sorted(p["number"] for p in archive["periods"] if p["number"]<=cutoff)
        if expected!=list(range(1,cutoff+1)) or not any(p["number"]==first for p in archive["periods"]):
            raise ValueError("Incomplete archived scoring calendar")
        confirmed={p["period"]:p for p in (old or {}).get("periods",[])}
        for period in expected:
            if period in confirmed: continue
            try:
                raw=request("getMatchupScores",leagueId=league,period=period)
                games=parse_scores(raw,period,archive["teams"])
                confirmed[period]={"period":period,"matchups":games}
            except Exception as exc:
                print("PERIOD_UNVERIFIED",season,period,type(exc).__name__,str(exc),flush=True)
            time.sleep(0.25)
        missing=[p for p in expected if p not in confirmed]
        periods=[confirmed[p] for p in expected if p in confirmed]
        print("SEASON",season,"PERIODS",len(periods),"/",len(expected),"MATCHES",sum(len(p["matchups"]) for p in periods),"MISSING",missing,flush=True)
        return {"season":season,"status":"partial" if missing else "complete","expectedPeriods":len(expected),"missingPeriods":missing,"periods":periods}
    except Exception as exc:
        print("SEASON_UNVERIFIED",season,type(exc).__name__,str(exc),flush=True)
        return old or {"season":season,"status":"partial","periods":[]}

def main():
    manifest=json.loads((ROOT/"data/ownership/index.json").read_text())
    known=[s for s in manifest["seasons"] if int(s["season"][:4])<CURRENT]
    playoffs={s["season"]:s for s in json.loads((ROOT/"data/playoffs.json").read_text())["seasons"]}
    previous=json.loads(DEST.read_text()) if DEST.exists() else {"seasons":[]}
    saved={s["season"]:s for s in previous["seasons"]}
    # Probe one documented matchup before attempting a bulk collection.
    probe=next(s for s in known if s["season"]=="2023-24")
    probe_archive=json.loads((ROOT/"data/ownership"/probe["file"]).read_text())
    probe_games=parse_scores(request("getMatchupScores",leagueId=probe["leagueId"],period=1),1,probe_archive["teams"])
    if len(probe_games)!=24: raise ValueError("Known sample matchup count differs")
    print("PUBLIC_SCORE_PROBE",len(probe_games),"verified",flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        tasks={pool.submit(archive_season,item,playoffs[item["season"]],saved.get(item["season"])):item["season"] for item in known if item["season"] in playoffs}
        for future,season in tasks.items():
            saved[season]=future.result()
    if not any(s.get("periods") for s in saved.values()): raise RuntimeError("No verified historical matchups")
    data={"schemaVersion":1,"source":"Public Fantrax getMatchupScores; cutoff checked against previously archived BHL calendar and playoff archive","updatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"seasons":sorted(saved.values(),key=lambda s:s["season"])}
    DEST.parent.mkdir(parents=True,exist_ok=True)
    temp=DEST.with_suffix(".tmp")
    temp.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
    temp.replace(DEST)
if __name__=="__main__":main()

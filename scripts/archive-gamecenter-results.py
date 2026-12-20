"""Read-only official historical scores of renewed BHL leagues.
The existing API key is used only for seasons explicitly returned by getLeagueSeasons.
No live snapshot, existing archival data or database is modified.
"""
import datetime as dt
import json
import math
import os
from pathlib import Path
import time
import urllib.parse
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
BASE="https://www.fantrax.com/fxea/general/"
DEST=ROOT/"data/gamecenter/historical-regular.json"
CURRENT=2026
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

def request(method, **params):
    if method not in {"getLeagueSeasons","getLeagueInfo","getMatchupScores"}:
        raise ValueError("Unsupported method")
    key=os.environ.get("FANTRAX_API_KEY","").strip()
    if not key: raise ValueError("Missing configured API key")
    url=BASE+method
    body=urllib.parse.urlencode({**params,"apiKey":key}).encode()
    req=urllib.request.Request(url,data=body,headers={"User-Agent":"BHL-Historical-Archive/1.0","Accept":"application/json","Content-Type":"application/x-www-form-urlencoded"},method="POST")
    for trial in range(3):
        try:
            with urllib.request.build_opener(NoRedirect()).open(req,timeout=25) as resp:
                d=json.load(resp)
            if not isinstance(d,dict) or "error" in d or "errors" in d:
                raise ValueError("Fantrax returned an error")
            return d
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
            continue
        games[ids]={"away":a,"home":b}
    if not games or set(tid for pair in games for tid in pair)!=set(teams):
        raise ValueError("No matches or incomplete team coverage")
    if all(x["score"]==0 for g in games.values() for x in g.values()):
        raise ValueError("All scores zero; completion not verified")
    return list(games.values())

def main():
    manifest=json.loads((ROOT/"data/ownership/index.json").read_text())
    known={int(s["season"][:4]):s for s in manifest["seasons"] if int(s["season"][:4])<CURRENT}
    allowed=request("getLeagueSeasons")
    seasons=allowed.get("seasons")
    if not isinstance(seasons,list): raise ValueError("No authorized seasons list")
    ids={int(row["year"]):row["leagueId"] for row in seasons}
    print("AUTHORIZED_YEARS",sorted(ids),flush=True)
    previous=json.loads(DEST.read_text()) if DEST.exists() else {"seasons":[]}
    saved={s["season"]:s for s in previous["seasons"]}
    for year,item in sorted(known.items()):
        season=item["season"]
        if ids.get(year)!=item["leagueId"]:
            print("UNAUTHORIZED_OR_MISMATCH",season,flush=True);continue
        old=saved.get(season)
        if old and old.get("status")=="complete":
            print("PRESERVED",season,flush=True); continue
        try:
            archive=json.loads((ROOT/"data/ownership"/item["file"]).read_text())
            league=item["leagueId"]
            info=request("getLeagueInfo",leagueId=league,excludePlayerInfo="true")
            cutoff=info.get("playoffs",{}).get("lastRegularSeasonPeriod")
            first=info.get("playoffs",{}).get("firstPlayoffPeriod")
            if not isinstance(cutoff,int) and isinstance(first,int): cutoff=first-1
            if not isinstance(cutoff,int) or cutoff<=0 or (isinstance(first,int) and first!=cutoff+1):
                raise ValueError("Unverified regular season cutoff")
            calendar=info.get("scoringPeriods")
            if not isinstance(calendar,list): raise ValueError("Missing scoring calendar")
            expected=sorted({p["number"] for p in calendar if isinstance(p.get("number"),int) and 1<=p["number"]<=cutoff})
            if expected!=list(range(1,cutoff+1)): raise ValueError("Incomplete scoring calendar")
            confirmed={p["period"]:p for p in (old or {}).get("periods",[])}
            for period in expected:
                if period in confirmed: continue
                try:
                    raw=request("getMatchupScores",leagueId=league,period=period)
                    games=parse_scores(raw,period,archive["teams"])
                    confirmed[period]={"period":period,"matchups":games}
                except Exception as e:
                    print("PERIOD_UNVERIFIED",season,period,type(e).__name__,str(e),flush=True)
                time.sleep(0.35)
            missing=[p for p in expected if p not in confirmed]
            periods=[confirmed[p] for p in expected if p in confirmed]
            saved[season]={"season":season,"status":"partial" if missing else "complete","expectedPeriods":len(expected),"missingPeriods":missing,"periods":periods}
            print("SEASON",season,"PERIODS",len(periods),"/",len(expected),"MATCHES",sum(len(p["matchups"]) for p in periods),"MISSING",missing,flush=True)
        except Exception as e:
            print("SEASON_UNVERIFIED",season,type(e).__name__,str(e),flush=True)
    if not any(s.get("periods") for s in saved.values()): raise RuntimeError("No verified historical matchups")
    data={"schemaVersion":1,"source":"Fantrax getLeagueSeasons / getLeagueInfo / getMatchupScores","updatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"seasons":sorted(saved.values(),key=lambda s:s["season"])}
    DEST.parent.mkdir(parents=True,exist_ok=True)
    DEST.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
if __name__=="__main__":main()

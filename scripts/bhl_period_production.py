"""Canonical BHL starter production: one row per player/team/period.
NHL game data, Fantrax active roster and position-specific league weights.
No writes to historical seasons or official Fantrax scores.
"""
import datetime as dt
import json
import runpy
from collections import defaultdict
from pathlib import Path
import bhl_periods

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SEASON = "2026-27"
TZ = bhl_periods.EASTERN
SOURCE = "BHL starters from Fantrax; completed NHL boxscores and play-by-play; position-specific Fantrax weights"
# Retain the established data retrieval and parsing helpers.
nhl = runpy.run_path(str(ROOT/"scripts/sync-current-period-production.py"))
get, API = nhl["get"], nhl["API"]
faceoff_wins, game_categories = nhl["faceoff_wins"], nhl["game_categories"]
SKATER = {"G":3,"A":2.5,"SOG":.3,"Hit":.1,"Blk":.2,"Tk":.1,"FOW":0}
GOALIE = {"W":4,"GA":-1,"SV":.2,"SHO":4,"G":3,"A":2.5}

def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))

def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    tmp.replace(path)

def weights(position):
    return GOALIE if position=="G" else {**SKATER,"FOW":.05 if position=="C" else 0}

def roster_from_history(archive, directory, period):
    teams={tid:{"id":tid,"name":t["name"],"players":[]} for tid,t in archive["teams"].items()}
    for fid, spans in archive["lineups"].items():
        relevant=[s for s in spans if s[0]<=period<=s[1]]
        if len(relevant)>1:
            raise ValueError(f"Conflicting historical lineup {fid}/{period}")
        if relevant and relevant[0][3]=="ACTIVE":
            _,_,tid,_,pos=relevant[0]
            name=directory[fid]["name"]
            teams[tid]["players"].append({"id":fid,"name":name,"position":pos,"eligiblePositions":[pos],"status":"ACTIVE"})
    return {"season":2026,"rosterPeriod":period,"scoringPeriod":period,"teams":list(teams.values()),"updatedAt":archive["retrievedAt"],"rosterSource":"Fantrax historical lineups"}

def starters(roster, current, historical):
    if len(roster["teams"])!=16 or len({t["id"] for t in roster["teams"]})!=16:
        raise ValueError("Incomplete roster teams")
    result={}
    fids=set()
    for team in roster["teams"]:
        active=[p for p in team["players"] if p.get("status")=="ACTIVE"]
        if not active: raise ValueError("Empty team lineup: "+team["name"])
        for p in active:
            fid=str(p["id"]).replace("*","")
            ident=current.get(fid,{})
            if ident.get("status")!="confirmed" or not ident.get("nhlId"):
                prior=historical.get(fid,{})
                if prior.get("status")=="confirmed" and prior.get("nhlId") and (not ident.get("nhlId") or str(ident["nhlId"])==str(prior["nhlId"])):
                    ident=prior
            if not ident.get("nhlId") or ident.get("status")!="confirmed":
                raise ValueError("Unresolved active player: "+p["name"])
            nid=str(ident["nhlId"]); pos=p["position"]
            if pos not in ("LW","C","RW","D","G") or nid in result or fid in fids:
                raise ValueError("Invalid or duplicate active player: "+p["name"])
            fids.add(fid)
            result[nid]={"id":fid,"nhlId":int(nid),"name":p["name"],"team":team["name"],"position":pos,"eligible":p.get("eligiblePositions") or [pos],"positionGroup":"goalie" if pos=="G" else "defense" if pos=="D" else "forward","starts":1,"gp":0,"fpts":0,"stats":dict.fromkeys(weights(pos),0)}
    return result

def calculate(roster, start, end, current, historical, completed, through=None):
    if roster["rosterPeriod"]!=roster["scoringPeriod"]: raise ValueError("Mixed roster periods")
    rows=starters(roster,current,historical)
    seen=set()
    daily=[]
    team_totals={t["name"]:dict.fromkeys(("forward","defense","goalie"),0) for t in roster["teams"]}
    through=through or end
    if not start<=through<=end: raise ValueError("Invalid collection dates")
    for i in range((through-start).days+1):
        day=start+dt.timedelta(days=i)
        games=get(f"{API}/score/{day.isoformat()}").get("games")
        if not isinstance(games,list): raise ValueError("Missing NHL schedule "+str(day))
        for game in games:
            if game.get("gameType") not in (1,2,3,4): raise ValueError("Invalid game type")
            if game["gameType"]!=2: continue
            if game.get("gameDate") not in (None,day.isoformat()): raise ValueError("Unexpected NHL date")
            gid=game.get("id")
            if not gid or gid in seen: raise ValueError("Missing or duplicate game")
            if game.get("gameState") not in ("OFF","FINAL"):
                if completed: raise ValueError("Unfinished game "+str(gid))
                continue
            seen.add(gid)
            box=get(f"{API}/gamecenter/{gid}/boxscore")
            play=get(f"{API}/gamecenter/{gid}/play-by-play")
            plays=play.get("plays")
            if box.get("gameState") not in ("OFF","FINAL") or not plays: raise ValueError("Incomplete game "+str(gid))
            faceoffs=[x for x in plays if x.get("typeDescKey")=="faceoff"]
            if not faceoffs or any(not (x.get("details") or {}).get("winningPlayerId") for x in faceoffs):
                raise ValueError("Incomplete faceoff data "+str(gid))
            stats=game_categories(box,faceoff_wins(plays))
            # Goalie scoring (rare goals/assists) comes from official scoring plays.
            goals=defaultdict(int);assists=defaultdict(int)
            for event in plays:
                if event.get("typeDescKey")!="goal" or (event.get("periodDescriptor") or {}).get("periodType")=="SO": continue
                details=event.get("details") or {}
                if not details.get("scoringPlayerId"): raise ValueError("Missing goal scorer")
                goals[str(details["scoringPlayerId"])]+=1
                for key in ("assist1PlayerId","assist2PlayerId"):
                    if details.get(key): assists[str(details[key])]+=1
            game_ids=set()
            for side in ("awayTeam","homeTeam"):
                team=(box.get("playerByGameStats") or {}).get(side) or {}
                for group in ("forwards","defense","goalies"):
                    if not isinstance(team.get(group),list) or not team[group]: raise ValueError("Incomplete game roster")
                    for p in team[group]:
                        pid=str(p.get("playerId"))
                        if pid not in rows: continue
                        row=rows[pid]
                        goalie=group=="goalies"
                        if goalie!=(row["position"]=="G"): raise ValueError("Player position disagreement")
                        if p.get("toi") in ("00:00","0:00"): continue
                        if goalie and not p.get("toi"): raise ValueError("Missing goalie TOI")
                        if pid in game_ids: raise ValueError("Duplicate player game")
                        game_ids.add(pid)
                        categories=dict(stats.get(pid,{}))
                        if goalie: categories.update(G=goals[pid],A=assists[pid])
                        w=weights(row["position"])
                        if any(categories.get(k) is None for k in w):
                            raise ValueError(f"Missing statistical category {gid}/{pid}")
                        points=sum(categories[k]*v for k,v in w.items())
                        row["gp"]+=1
                        row["fpts"]+=points
                        for k in w: row["stats"][k]+=categories[k]
                        team_totals[row["team"]][row["positionGroup"]]+=points
        daily.append({"date":day.isoformat(),"at":(dt.datetime.now(dt.timezone.utc) if day==dt.datetime.now(TZ).date() else dt.datetime.combine(day+dt.timedelta(days=1),dt.time.min,TZ).astimezone(dt.timezone.utc)-dt.timedelta(seconds=1)).isoformat(),"scores":{t["id"]:round(sum(team_totals[t["name"]].values()),2) for t in roster["teams"]}})
    for r in rows.values():
        r["fpts"]=round(r["fpts"],2)
        r["fpg"]=round(r["fpts"]/r["gp"],2) if r["gp"] else None
    return {"schemaVersion":1,"source":SOURCE,"season":2026,"period":roster["rosterPeriod"],"startDate":start.isoformat(),"throughDate":through.isoformat(),"updatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"rosterUpdatedAt":roster["updatedAt"],"rosterSource":roster.get("rosterSource","period-specific Fantrax snapshot"),"complete":completed,"recalculatedThroughPeriodEnd":completed,"gamesChecked":len(seen),"unresolved":[],"dailyScores":daily,"teams":{t:{g:round(v,2) for g,v in gs.items()} for t,gs in team_totals.items()},"players":list(rows.values())}

def period_path(n):
    return DATA/"production"/"periods"/SEASON/f"period-{n}.json"

def live():
    snapshot=read(DATA/"fantrax.json")
    if snapshot["season"]!=2026: raise ValueError("New season requires reviewed migration")
    period=next(p for p in snapshot["schedule"] if p["period"]==snapshot["rosterPeriod"])
    start,end=bhl_periods.window(period)
    now=dt.datetime.now(TZ).date()
    if now<start or now>end+dt.timedelta(days=1): raise ValueError("Stale current roster")
    result=calculate(snapshot,start,end,read(DATA/"player-identity-map.json")["players"],read(DATA/"historical-player-identities.json")["players"],False,min(now,end))
    write(DATA/"production"/"current-period.json",result)
    print("Canonical current period",result["period"],"games",result["gamesChecked"],"starters",len(result["players"]))

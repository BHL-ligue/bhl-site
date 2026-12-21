"""Refresh current-season accumulators from immutable completed period records.
All closed-season rows remain byte-equivalent after JSON canonicalization.
"""
import collections
import concurrent.futures
import datetime as dt
from pathlib import Path
import bhl_periods
import bhl_period_production as prod

ROOT=prod.ROOT; DATA=prod.DATA; SEASON=prod.SEASON
OUT=DATA/"production"
read,write=prod.read,prod.write

def archive_roster(n,start,end,archive,directory):
    path=DATA/"weekly-starters"/"2026"/f"period-{n}.json"
    if path.exists():
        r=read(path)
        if (r["season"],r["rosterPeriod"],r["scoringPeriod"],r["start"],r["end"])!=(2026,n,n,start.isoformat(),end.isoformat()):
            raise ValueError("Invalid archived starter snapshot")
        at=dt.datetime.fromisoformat(r["updatedAt"].replace("Z","+00:00")).astimezone(prod.TZ).date()
        if at<end or at>end+dt.timedelta(days=1): raise ValueError("No final starter snapshot")
        return r
    # Existing historical archive was retrieved after all of periods 1–12.
    # For later periods require the actual period archive rather than guessing.
    if n>12 or not any(p["number"]==n and p.get("available") for p in archive["periods"]): raise ValueError(f"No historical lineup for period {n}")
    r=prod.roster_from_history(archive,directory,n)
    if sum(len(t["players"]) for t in r["teams"])!=304: raise ValueError("Historical roster incomplete")
    return r

def official_scores(period):
    scores={}
    for matchup in period.get("matchups",[]):
        for side in ("away","home"):
            team=matchup[side]; name=team["teamName"]; value=team.get("score")
            if type(value) not in (int,float): raise ValueError("Missing official team score")
            if name in scores and scores[name]!=value: raise ValueError("Conflicting Fantrax scores")
            scores[name]=value
    if len(scores)!=16: raise ValueError("Incomplete Fantrax score list")
    return scores

def summarize(period_records,schedule):
    starts=[]; totals={}; mismatches=[]; matches=0
    for rec in period_records:
        n=rec["period"]
        scores=official_scores(schedule[n])
        reviewed={}
        for name,groups in rec["teams"].items():
            official=scores[name]; calculated=round(sum(groups.values()),2)
            diff=round(calculated-official,2)
            reviewed[name]=abs(diff)>=.005
            if reviewed[name]:
                mismatches.append({"season":SEASON,"phase":"regular","period":n,"team":name,"official":official,"calculated":calculated,"difference":diff,"unresolved":[],"categoryDifferences":{},"reason":"score_difference"})
            else: matches+=1
        for p in rec["players"]:
            group=p["positionGroup"];kind="goalie" if group=="goalie" else "skater"
            s={"id":p["id"],"name":p["name"],"season":SEASON,"phase":"regular","period":n,"team":p["team"],"position":p["position"],"kind":kind,"fpts":p["fpts"],"gp":p["gp"],"goals":p["stats"]["G"],"assists":p["stats"]["A"],"stats":p["stats"],"review":reviewed[p["team"]]}
            starts.append(s)
            k=(p["id"],p["team"],group)
            t=totals.setdefault(k,{"season":SEASON,"phase":"regular","id":p["id"],"name":p["name"],"team":p["team"],"kind":kind,"positionGroup":group,"fpts":0,"goals":0,"assists":0,"gp":0,"starts":0,"missingStarts":0,"reviewStarts":0})
            for field in ("fpts","goals","assists","gp"): t[field]+=s[field]
            t["starts"]+=1
            t["reviewStarts"]+=int(s["review"])
    for t in totals.values(): t["fpts"]=round(t["fpts"],4)
    n=len(period_records)
    coverage={"season":SEASON,"phase":"regular","periods":n,"checkedPeriods":n,"comparisons":16*n,"matchingComparisons":matches,"unresolvedStarts":0,"blockedPeriods":[]}
    empty={**coverage,"phase":"playoffs","periods":0,"checkedPeriods":0,"comparisons":0,"matchingComparisons":0}
    diagnostics={"season":SEASON,"compared":16*n,"matching":matches,"mismatches":len(mismatches),"unresolvedPlayerPeriods":0,"scoreDifferencePeriods":len(mismatches),"categoryOnlyPeriods":0}
    return starts,list(totals.values()),[coverage,empty],diagnostics,mismatches

def replace(old,field,rows):
    old[field]=[r for r in old[field] if r["season"]!=SEASON]+rows

def main():
    snap=read(DATA/"fantrax.json")
    if snap["season"]!=2026: raise ValueError("Season migration required")
    archive=read(DATA/"ownership"/(SEASON+".json"))
    directory=read(DATA/"ownership"/"players.json")["players"]
    current=read(DATA/"player-identity-map.json")["players"]
    historical=read(DATA/"historical-player-identities.json")["players"]
    schedule={p["period"]:p for p in snap["schedule"]}
    completed=sorted(n for n,p in schedule.items() if bhl_periods.complete(p) and n<snap["scoringPeriod"] and p.get("matchups"))
    if not completed or completed!=list(range(1,max(completed)+1)): raise ValueError("Completed period gap")
    def one(n):
        start,end=bhl_periods.window(schedule[n]);path=prod.period_path(n)
        if path.exists():
            rec=read(path)
            if rec["source"]!=prod.SOURCE or rec["complete"] is not True or rec["period"]!=n or rec["season"]!=2026 or rec["startDate"]!=start.isoformat() or rec["throughDate"]!=end.isoformat() or rec["unresolved"] or not rec["players"]:
                raise ValueError(f"Invalid canonical period {n}")
            return rec
        roster=archive_roster(n,start,end,archive,directory)
        rec=prod.calculate(roster,start,end,current,historical,True)
        write(path,rec)
        print("Canonical completed period",n,"games",rec["gamesChecked"],"starters",len(rec["players"]),flush=True)
        return rec
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        records=list(pool.map(one,completed))
    starts,rows,coverage,diag,mismatches=summarize(records,schedule)
    # Preserve prior seasons verbatim as JSON row content, and refuse lost starts.
    oldstarts=read(OUT/"starts.json"); oldscorers=read(OUT/"scorers.json"); olddiag=read(OUT/"diagnostics.json")
    k=lambda r:(r["season"],r["phase"],r["id"],r["team"],r["positionGroup"])
    new={k(r):r for r in rows}
    for r in oldscorers["rows"]:
        if r["season"]==SEASON and (k(r) not in new or new[k(r)]["starts"]<r["starts"]): raise ValueError("Lost previously published starter "+str(k(r)))
    replace(oldstarts,"rows",starts)
    replace(oldscorers,"rows",rows)
    replace(oldscorers,"coverage",coverage)
    oldscorers.update(updatedAt=dt.datetime.now(dt.timezone.utc).isoformat(),completedThroughPeriod=max(completed),currentSeason=SEASON,currentSeasonSource=prod.SOURCE)
    oldscorers["unresolvedIds"]=sorted({r["id"] for r in oldscorers["rows"] if r.get("missingStarts")})
    replace(olddiag,"seasons",[diag]);replace(olddiag,"mismatches",mismatches)
    olddiag["categoryFrequency"]=dict(collections.Counter(c for r in olddiag["mismatches"] for c in r.get("categoryDifferences",{})).most_common())
    olddiag["currentSeasonComparison"]="Official team FPTS versus canonical NHL-derived starter totals (score-only, no fabricated category comparison)"
    summary={"seasons":len(oldscorers["seasons"]),"records":len(oldscorers["rows"]),"periods":sum(c["checkedPeriods"] for c in oldscorers["coverage"]),"matchingTeamPeriods":sum(c["matchingComparisons"] for c in oldscorers["coverage"]),"teamPeriods":sum(c["comparisons"] for c in oldscorers["coverage"]),"unresolvedIds":len(oldscorers["unresolvedIds"]),"blockedPeriods":sum(len(c["blockedPeriods"]) for c in oldscorers["coverage"]),"diagnosticMismatches":len(olddiag["mismatches"])}
    write(OUT/"starts.json",oldstarts);write(OUT/"scorers.json",oldscorers);write(OUT/"diagnostics.json",olddiag);write(OUT/"summary.json",summary)
    print("Published canonical totals through",max(completed),"starts",len(starts),"games",sum(r["gamesChecked"] for r in records))
if __name__=="__main__": main()

"""NHL advanced stats: current season and rolling three-season totals/per-60 percentiles."""
import bisect
import datetime as dt
import json
import urllib.parse
import urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/"data/nhl-advanced-stats.json"
PLAYERS_DEST=ROOT/"data/nhl-player-pool.json"
TEAM_CODES=["ANA","BOS","BUF","CAR","CBJ","CGY","CHI","COL","DAL","DET","EDM","FLA","LAK","MIN","MTL","NJD","NSH","NYI","NYR","OTT","PHI","PIT","SEA","SJS","STL","TBL","TOR","UTA","VAN","VGK","WPG","WSH"]
SEASONS=["20242025","20252026","20262027"]
METRICS={"FPTS":"FPTS","PTS":"PTS","G":"B","A":"A","SOG":"TIRS","HIT":"HITS","BLK":"BLOCS","TK":"TK","FOW":"MÀJ","TOI":"TOI","PPTOI":"PPTOI","PKTOI":"PKTOI"}
GOALIE_METRICS={"FPTS":"FPTS","FPG":"FP/GP","W":"V","GA":"BA","SV":"ARR","SHO":"BL","SVPCT":"%ARR","GAA":"MBA"}
WEIGHTS={"G":3,"A":2.5,"SOG":.3,"HIT":.1,"BLK":.2,"TK":.1,"FOW":.05}

def get(url):
    req=urllib.request.Request(url,headers={"User-Agent":"BHL-NHL-Advanced/2.0","Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=45) as response:
        return json.load(response)

def report(kind,season):
    out=[];start=0
    while True:
        params=urllib.parse.urlencode({"cayenneExp":f"seasonId={season} and gameTypeId=2",
            "isAggregate":"true","isGame":"false","sort":json.dumps([{"property":"playerId","direction":"ASC"}]),"start":start,"limit":100})
        data=get(f"https://api.nhle.com/stats/rest/en/skater/{kind}?{params}")
        batch=data.get("data",[])
        if not batch:break
        out.extend(batch);start+=len(batch)
        if start>=int(data.get("total",start)):break
        if start>3000:raise RuntimeError(f"Excessive pagination: {kind} {season}")
    return out

def number(row,*keys):
    for key in keys:
        value=row.get(key)
        if value is not None:
            try:return float(value)
            except (ValueError,TypeError):pass
    return None

def by_id(rows):
    result={}
    for row in rows:
        pid=row.get("playerId")
        if pid is None:continue
        key=str(pid)
        if key not in result or (number(row,"gamesPlayed") or 0)>(number(result[key],"gamesPlayed") or 0):
            result[key]=row
    return result

def realtime_fallback(season,pid):
    """Try the same official report with an explicit player filter.

    The league-wide aggregate report sometimes omits rows that the
    player-profile endpoint can return individually.
    """
    params=urllib.parse.urlencode({"cayenneExp":f"seasonId={season} and gameTypeId=2 and playerId={pid}",
        "isAggregate":"true","isGame":"false","start":0,"limit":100})
    try:
        data=get(f"https://api.nhle.com/stats/rest/en/skater/realtime?{params}")
        rows=data.get("data",[])
        return by_id(rows).get(str(pid),{})
    except (OSError,ValueError,KeyError) as exc:
        print(f"Realtime fallback unavailable for {season} / {pid}: {exc}")
        return {}

def timeonice_fallback(season,pid):
    """Fetch one missing official NHL time-on-ice row without dropping the player."""
    params=urllib.parse.urlencode({"cayenneExp":f"seasonId={season} and gameTypeId=2 and playerId={pid}",
        "isAggregate":"true","isGame":"false","start":0,"limit":100})
    try:
        data=get(f"https://api.nhle.com/stats/rest/en/skater/timeonice?{params}")
        return by_id(data.get("data",[])).get(str(pid),{})
    except (OSError,ValueError,KeyError) as exc:
        print(f"TOI fallback unavailable for {season} / {pid}: {exc}")
        return {}

def localized(value):
    if isinstance(value,dict):return str(value.get("default") or next(iter(value.values()),""))
    return str(value or "")

def player_pool():
    """Current NHL rosters plus every NHL club prospect list."""
    players={}
    for team in TEAM_CODES:
        endpoints=[(f"https://api-web.nhle.com/v1/roster/{team}/current","roster"),
                   (f"https://api-web.nhle.com/v1/prospects/{team}","prospect")]
        for endpoint,source in endpoints:
            try:data=get(endpoint)
            except Exception as exc:
                print(f"Player pool {source} unavailable for {team}: {exc}");continue
            for section in ("forwards","defensemen","goalies"):
                for p in data.get(section,[]) or []:
                    pid=str(p.get("id") or "")
                    if not pid:continue
                    name=(localized(p.get("firstName"))+" "+localized(p.get("lastName"))).strip()
                    old=players.get(pid,{})
                    players[pid]={"id":pid,"name":name or old.get("name",""),"position":p.get("positionCode") or old.get("position",""),
                        "team":team if source=="roster" or not old.get("team") else old.get("team"),"headshot":p.get("headshot") or old.get("headshot",""),
                        "birthDate":p.get("birthDate") or old.get("birthDate",""),"birthCountry":p.get("birthCountry") or old.get("birthCountry",""),
                        "heightInInches":p.get("heightInInches") or old.get("heightInInches"),"weightInPounds":p.get("weightInPounds") or old.get("weightInPounds"),
                        "roster":bool(old.get("roster")) or source=="roster","prospect":bool(old.get("prospect")) or source=="prospect"}
    return players

def one_season(season):
    summary=by_id(report("summary",season))
    realtime=by_id(report("realtime",season))
    faceoffs=by_id(report("faceoffwins",season))
    toi=by_id(report("timeonice",season))
    players={}
    missing_realtime=[]
    missing_toi=[]
    for pid,s in summary.items():
        gp=number(s,"gamesPlayed") or 0
        if gp<1:continue
        toi_row=toi.get(pid,{})
        seconds=number(toi_row,"timeOnIce","totalTimeOnIce")
        if seconds is None or seconds<=0:
            missing_toi.append(pid)
            alternate_toi=timeonice_fallback(season,pid)
            if alternate_toi:
                toi_row=alternate_toi
                seconds=number(toi_row,"timeOnIce","totalTimeOnIce")
        # Keep a valid NHL skater even if the official TOI fallback is temporarily unavailable.
        if seconds is None:seconds=0
        r=realtime.get(pid,{})
        f=faceoffs.get(pid,{})
        if any(number(r,*fields) is None for fields in
               (("hits",),("blockedShotAttempts","blockedShots"),("takeaways",))):
            missing_realtime.append(pid)
            alternate=realtime_fallback(season,pid)
            if alternate:r=alternate
        values={"G":number(s,"goals"),"A":number(s,"assists"),
                "SOG":number(s,"shots","shotsOnGoal"),"HIT":number(r,"hits"),
                "BLK":number(r,"blockedShotAttempts","blockedShots"),
                "TK":number(r,"takeaways"),
                "TOI":seconds,
                "PPTOI":number(toi_row,"ppTimeOnIce","powerPlayTimeOnIce"),
                "PKTOI":number(toi_row,"shTimeOnIce","shortHandedTimeOnIce","pkTimeOnIce")}
        wins=number(f,"faceoffWins","faceoffsWon","faceoffsWonTotal","totalFaceoffWins","totalFaceoffsWon")
        if wins is None:
            wins=number(s,"faceoffWins","faceoffsWon","faceoffsWonTotal","totalFaceoffsWon")
        if wins is None:
            for kind in ("faceoffwins","faceoffpercentages"):
                params=urllib.parse.urlencode({"cayenneExp":f"seasonId={season} and gameTypeId=2 and playerId={pid}","isAggregate":"true","isGame":"false","start":0,"limit":100})
                try:
                    row=by_id(get(f"https://api.nhle.com/stats/rest/en/skater/{kind}?{params}").get("data",[])).get(pid,{})
                    wins=number(row,"faceoffWins","faceoffsWon","faceoffsWonTotal","totalFaceoffWins","totalFaceoffsWon")
                    if wins is not None:break
                except (OSError,ValueError,KeyError) as exc:
                    print(f"Faceoff fallback {season}/{pid}: {exc}")
        faceoffs_available=wins is not None
        values["FOW"]=wins
        if not faceoffs_available:
            print(f"Unresolved FOW {season}/{pid}: {s.get('skaterFullName')}")
        # Some NHL responses expose special-teams usage only as per-game seconds.
        if values["PPTOI"] is None:
            pp_pg=number(toi_row,"ppTimeOnIcePerGame")
            values["PPTOI"]=pp_pg*gp if pp_pg is not None else None
        if values["PKTOI"] is None:
            pk_pg=number(toi_row,"shTimeOnIcePerGame")
            values["PKTOI"]=pk_pg*gp if pk_pg is not None else None
        if values["G"] is not None and values["A"] is not None:
            values["PTS"]=values["G"]+values["A"]
        else:values["PTS"]=None
        values["FPTS"]=(sum(values[k]*weight for k,weight in WEIGHTS.items())
                        if all(values[k] is not None for k in WEIGHTS) else None)
        position=str(s.get("positionCode") or s.get("position") or "").upper()
        group="defense" if position=="D" else "forward"
        players[pid]={"gp":int(gp),"toiSeconds":seconds,"position":position,"group":group,"totals":values,
                      "name":str(s.get("skaterFullName") or s.get("playerName") or s.get("name") or "").strip(),
                      "faceoffWinsAvailable":faceoffs_available}
    unresolved=sum(any(p["totals"][key] is None for key in ("HIT","BLK","TK")) for p in players.values())
    print(f"{season}: {len(players)} eligible skaters, {len(missing_realtime)} realtime retries, {len(missing_toi)} TOI retries, {unresolved} unresolved")
    return players

def goalie_report(season):
    out=[];start=0
    while True:
        params=urllib.parse.urlencode({"cayenneExp":f"seasonId={season} and gameTypeId=2","isAggregate":"true","isGame":"false","start":start,"limit":100})
        data=get(f"https://api.nhle.com/stats/rest/en/goalie/summary?{params}");batch=data.get("data",[])
        if not batch:break
        out.extend(batch);start+=len(batch)
        if start>=int(data.get("total",start)):break
    return out

def goalie_season(season):
    players={}
    for s in goalie_report(season):
        pid=str(s.get("playerId") or "");gp=number(s,"gamesPlayed") or 0
        if not pid or gp<1:continue
        w=number(s,"wins") or 0;ga=number(s,"goalsAgainst") or 0;sv=number(s,"saves") or 0;sho=number(s,"shutouts") or 0
        goals=number(s,"goals") or 0;assists=number(s,"assists") or 0
        fpts=w*4-ga+sv*.2+sho*4+goals*3+assists*2.5
        toi=number(s,"timeOnIce","timeOnIceSeconds")
        if toi is None:toi=(number(s,"minutes") or 0)*60
        players[pid]={"gp":int(gp),"toiSeconds":toi or 0,"position":"G","group":"goalie","totals":{"FPTS":round(fpts,3),"FPG":round(fpts/gp,3),"W":w,"GA":ga,"SV":sv,"SHO":sho,"SVPCT":number(s,"savePct","savePctg","savePercentage"),"GAA":number(s,"goalsAgainstAverage")}}
    return players

def combine_goalies(season_data):
    merged={}
    for season_players in season_data:
        for pid,p in season_players.items():
            e=merged.setdefault(pid,{"gp":0,"toiSeconds":0,"position":"G","group":"goalie","totals":{"FPTS":0,"W":0,"GA":0,"SV":0,"SHO":0},"weighted":{"SVPCT":0,"GAA":0},"weight":0})
            e["gp"]+=p["gp"];e["toiSeconds"]+=p["toiSeconds"]
            for k in ("FPTS","W","GA","SV","SHO"):e["totals"][k]+=p["totals"].get(k) or 0
            for k in ("SVPCT","GAA"):
                if p["totals"].get(k) is not None:e["weighted"][k]+=p["totals"][k]*p["gp"]
            e["weight"]+=p["gp"]
    for e in merged.values():
        e["totals"]["FPG"]=e["totals"]["FPTS"]/e["gp"] if e["gp"] else None
        for k in ("SVPCT","GAA"):e["totals"][k]=e["weighted"][k]/e["weight"] if e["weight"] else None
        e.pop("weighted");e.pop("weight")
    return merged

def publish_goalies(players):
    for p in players.values():
        p["perGame"]={k:(v/p["gp"] if k not in ("FPG","SVPCT","GAA") and p["gp"] else v) for k,v in p["totals"].items()}
        p["rates"]={k:(v*3600/p["toiSeconds"] if k not in ("FPG","SVPCT","GAA") and p["toiSeconds"] else v) for k,v in p["totals"].items()}
        p["percentiles"]={}
    for mode,field in (("total","totals"),("perGame","perGame"),("per60","rates")):
        for sample_name,minimum_seconds in (("all",0),("min200",12000)):
            eligible={pid:p for pid,p in players.items() if p["toiSeconds"]>=minimum_seconds}
            for key in GOALIE_METRICS:
                population=sorted(p[field][key] for p in eligible.values() if p[field].get(key) is not None)
                for pid,p in eligible.items():
                    value=p[field].get(key)
                    if value is None or not population:continue
                    pct=100*(bisect.bisect_left(population,value)+bisect.bisect_right(population,value))/(2*len(population))
                    if key in ("GA","GAA"):pct=100-pct
                    p.setdefault("percentiles",{}).setdefault(mode,{}).setdefault(sample_name,{})[key]=round(pct,1)
    return {"population":len(players),"populations":{"all":{"goalie":len(players)},"min200":{"goalie":sum(p["toiSeconds"]>=12000 for p in players.values())}},"minimumMinutes":{"all":0,"min200":200},"players":players}

def combine(season_data):
    merged={}
    for season_players in season_data:
        for pid,p in season_players.items():
            entry=merged.setdefault(pid,{"gp":0,"toiSeconds":0,"position":p.get("position",""),"group":p.get("group","forward"),"name":p.get("name",""),"totals":{},
                "faceoffWinsAvailable":True})
            if not entry.get("name") and p.get("name"):entry["name"]=p["name"]
            entry["gp"]+=p["gp"]
            entry["toiSeconds"]+=p["toiSeconds"]
            entry["faceoffWinsAvailable"] &= p["faceoffWinsAvailable"]
            for key,value in p["totals"].items():
                if key not in entry["totals"]:entry["totals"][key]=0
                if value is None:entry["totals"][key]=None
                elif entry["totals"][key] is not None:entry["totals"][key]+=value
    return merged

def percentile_map(players, field):
    """Percentiles stay inside forward/defense groups and optional 200-minute population."""
    result={}
    for sample_name,minimum_seconds in (("all",0),("min200",12000)):
        result[sample_name]={}
        for group in ("forward","defense"):
            group_players={pid:p for pid,p in players.items() if p.get("group")==group and p.get("toiSeconds",0)>=minimum_seconds}
            result[sample_name][group]={"population":len(group_players),"metrics":{}}
            for key in METRICS:
                population=sorted(p[field][key] for p in group_players.values() if p[field].get(key) is not None)
                metric={}
                if population:
                    for pid,p in group_players.items():
                        value=p[field].get(key)
                        metric[pid]=(round(100*(bisect.bisect_left(population,value)+bisect.bisect_right(population,value))/(2*len(population)),1) if value is not None else None)
                result[sample_name][group]["metrics"][key]=metric
    return result

def publish_dataset(players):
    if len(players)<200:raise RuntimeError(f"Only {len(players)} eligible skaters")
    for p in players.values():
        p["rates"]={key:(round(value*3600/p["toiSeconds"],3) if key not in ("TOI","PPTOI","PKTOI") and value is not None and p["toiSeconds"]>0 else None) for key,value in p["totals"].items()}
        p["perGame"]={key:round(value/p["gp"],3) if value is not None and p["gp"] else None for key,value in p["totals"].items()}
        p["percentiles"]={}
    percentile_sets={"total":percentile_map(players,"totals"),"perGame":percentile_map(players,"perGame"),"per60":percentile_map(players,"rates")}
    for mode,samples in percentile_sets.items():
        for sample_name,groups in samples.items():
            for group,gdata in groups.items():
                for key,values in gdata["metrics"].items():
                    for pid,pct in values.items():
                        players[pid].setdefault("percentiles",{}).setdefault(mode,{}).setdefault(sample_name,{})[key]=pct
    populations={sample:{group:data["population"] for group,data in groups.items()} for sample,groups in percentile_sets["total"].items()}
    missing=sum(not p["faceoffWinsAvailable"] for p in players.values())
    complete=sum(p["totals"]["FPTS"] is not None for p in players.values())
    if not complete:raise RuntimeError("No valid FPTS values; preserving last published file")
    return {"population":len(players),"populations":populations,"minimumMinutes":{"all":0,"min200":200},"missingFaceoffWinsCount":missing,"fptsProvisional":missing>0,"players":players}

def main():
    seasons={season:one_season(season) for season in SEASONS}
    goalies={season:goalie_season(season) for season in SEASONS}
    current=publish_dataset(combine([seasons[SEASONS[-1]]]))
    last3=publish_dataset(combine([seasons[s] for s in SEASONS]))
    current_goalies=publish_goalies(combine_goalies([goalies[SEASONS[-1]]]))
    last3_goalies=publish_goalies(combine_goalies([goalies[s] for s in SEASONS]))
    pool=player_pool()
    for dataset in (last3,current):
        for pid,p in dataset["players"].items():
            pool.setdefault(pid,{"id":pid,"name":p.get("name",""),"position":p.get("position",""),"team":"","headshot":"","roster":False,"prospect":False})
    PLAYERS_DEST.write_text(json.dumps({"updatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"players":pool},ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    name_index={}
    for dataset in (last3,current):
        for pid,p in dataset["players"].items():
            name=p.get("name")
            if name:name_index[name]=pid
    output={"season":SEASONS[-1],"seasons":SEASONS,
            "updatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"nameIndex":name_index,
            "minimumGames":1,"minimumMinutesOptions":[0,200],"groups":["forward","defense","goalie"],"modes":["total","perGame","per60"],"metrics":METRICS,"goalieMetrics":GOALIE_METRICS,
            "datasets":{"current":current,"last3":last3},"goalieDatasets":{"current":current_goalies,"last3":last3_goalies},
            "source":"NHL official skater summary, realtime, faceoffwins and timeonice reports"}
    # Atomic write so an interrupted run does not corrupt the snapshot.
    tmp=DEST.with_suffix(".tmp")
    tmp.write_text(json.dumps(output,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    tmp.replace(DEST)
    print(f"Published current={current['population']} and last3={last3['population']} skaters")
if __name__=="__main__":main()

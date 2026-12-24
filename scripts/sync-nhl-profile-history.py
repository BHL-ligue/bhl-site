#!/usr/bin/env python3
"""Publish NHL career profiles from the same NHL game archives as BHL projections.
No Fantrax starter statistics or other BHL archives are modified.
"""
import datetime as dt
import importlib.util
import json
import tempfile
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/nhl-history"
OUT.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location("projections", ROOT / "scripts/build-gamecenter-projections.py")
source = importlib.util.module_from_spec(spec)
spec.loader.exec_module(source)
CURRENT = 2027
SKATER = {"G":"goals","A":"assists","SOG":"shots_on_goal","Hit":"hits","Blk":"blocked_shots","Tk":"takeaways"}
WEIGHTS = {"G":3,"A":2.5,"SOG":.3,"Hit":.1,"Blk":.2,"Tk":.1,"FOW":.05,"W":4,"GA":-1,"SV":.2,"SHO":4}
def read(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}
def seconds(value):
    if pd.isna(value):
        return None
    parts=str(value).split(":")
    try:
        return int(parts[0])*60+float(parts[1]) if len(parts)==2 else float(value)
    except (ValueError, TypeError):
        return None
def average(rows, column):
    if column not in rows or rows[column].isna().any():
        return "N/D"
    n=round(rows[column].mean())
    return f"{n//60}:{n%60:02d}"
def total(rows, column):
    if column not in rows or rows[column].isna().any():
        return None
    v=float(rows[column].sum())
    return int(v) if v.is_integer() else v
def record(rows, goalie, team):
    if goalie:
        vals={k:total(rows,c) for k,c in {"W":"wins","GA":"goals_against","SV":"saves","SHO":"shutouts","G":"gg","A":"ga"}.items()}
    else:
        vals={k:total(rows,c) for k,c in {**SKATER,"FOW":"fow"}.items()}
    fp=round(sum(WEIGHTS[k]*v for k,v in vals.items()),4) if all(v is not None for v in vals.values()) else None
    return {"goalie":bool(goalie),"nhlTeam":team,"stats":{**vals,"GP":len(rows),"FPts":fp,"FP/G":round(fp/len(rows),4) if fp is not None else None},
            "usage":{"TOI":average(rows,"toi_sec"),"TOIPP":average(rows,"pp_sec"),"TOIPK":average(rows,"pk_sec")},
            "missing":[k for k,v in vals.items() if v is None]}
def build(cache, end):
    year=f"{end-1}{end}"
    b=pd.read_parquet(source.fetch(cache,f"box{end}",source.BASE+f"nhl_player_boxscores/player_box_{end}.parquet"))
    pb=pd.read_parquet(source.fetch(cache,f"pbp{end}",source.BASE+f"source_nhl_pbp/play_by_play_{end}.parquet"),
        columns=["source_game_id","typeDescKey","periodDescriptor.periodType","details.winningPlayerId","details.scoringPlayerId","details.assist1PlayerId","details.assist2PlayerId"])
    schedule=pd.read_parquet(source.fetch(cache,f"schedule{end}",source.BASE+f"nhl_schedules/nhl_schedule_{end}.parquet"))
    final=schedule[(schedule.game_id//10000)%100==2]
    final=final[final.game_state.isin(["OFF","FINAL"])]
    final_ids=set(final.game_id)
    pb["game_id"]=pb.source_game_id.astype(int)
    b=b[b.game_id.isin(final_ids) & b.toi.notna() & ~b.toi.isin(["00:00","0:00"])].copy()
    if b.empty or not final_ids or b.duplicated(["game_id","player_id"]).any():
        raise ValueError("Missing or duplicate NHL boxscore data")
    b["goalie"]=b.position.isna()
    good=set(pb.loc[pb.typeDescKey=="faceoff","game_id"])
    # Missing play-by-play is not a zero. Keep basic boxscore totals and
    # leave dependent categories unknown so incomplete points cannot be published.
    def counts(rows,key,name):
        out=rows.groupby(["game_id",key]).size()
        out.index.names=["game_id","player_id"]
        return out.rename(name)
    b=b.join(counts(pb[pb.typeDescKey=="faceoff"],"details.winningPlayerId","fow"),on=["game_id","player_id"])
    b.loc[b.game_id.isin(good),"fow"]=b.loc[b.game_id.isin(good),"fow"].fillna(0)
    goals=pb[(pb.typeDescKey=="goal")&(pb["periodDescriptor.periodType"]!="SO")]
    for key,name in [("details.scoringPlayerId","gg"),("details.assist1PlayerId","ga1"),("details.assist2PlayerId","ga2")]:
        b=b.join(counts(goals,key,name),on=["game_id","player_id"])
        b.loc[b.game_id.isin(good),name]=b.loc[b.game_id.isin(good),name].fillna(0)
    b["ga"]=b.ga1+b.ga2
    b["wins"]=(b.decision=="W").astype(int)
    # Individual shutout only if the winning goaltender was the sole goalie who played.
    goalie_count=b[b.goalie].groupby(["game_id","team_abbrev"]).size()
    b=b.join(goalie_count.rename("goalie_count"),on=["game_id","team_abbrev"])
    b["shutouts"]=((b.goals_against==0)&(b.saves>0)&(b.decision=="W")&(b.goalie_count==1)).astype(int)
    b["toi_sec"]=b.toi.map(seconds)
    for dst, variants in [("pp_sec",["pp_toi","power_play_toi","power_play_time_on_ice","powerplay_toi"]),("pk_sec",["sh_toi","short_handed_toi","shorthanded_toi","short_handed_time_on_ice","pk_toi"])]:
        col=next((name for name in variants if name in b.columns),None)
        if col:
            b[dst]=b[col].map(seconds)
    players,stints={},{}
    for pid, rows in b.groupby("player_id"):
        goalie=bool(rows.goalie.iloc[0])
        if rows.goalie.nunique()!=1:
            continue
        clubs=sorted(set(rows.team_abbrev.dropna()))
        key=str(int(pid))
        players[key]=record(rows,goalie,str(rows.sort_values("game_date").team_abbrev.iloc[-1]))
        stints[key]={str(team):record(part,goalie,str(team)) for team,part in rows.groupby("team_abbrev")}
    # Do not mark an incomplete team box as a completed game.
    counts_by_team=b.groupby(["game_id","team_abbrev"]).goalie.agg(["size","sum"])
    verified=counts_by_team[(counts_by_team["size"]-counts_by_team["sum"]>=16)&(counts_by_team["sum"]>=1)]
    full_ids=set(verified.reset_index().groupby("game_id").size().loc[lambda s:s==2].index)&good
    through=str(b.game_date.max())[:10]
    result={"schemaVersion":2,"season":year,"gameType":2,"updatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"historyThrough":through,
            "source":"NHL game boxscores, schedule and play-by-play (SportsDataverse, same source as BHL match projections)",
            "gamesExpected":len(final_ids),"gamesVerified":len(full_ids),"completeSchedule":final_ids==full_ids,
            "players":players,"stints":stints}
    if len(players)<200 or len(full_ids)<len(final_ids)*.9:
        raise ValueError(f"Insufficient game coverage {len(full_ids)}/{len(final_ids)}")
    path=OUT/(year+".json")
    previous=read(path)
    if previous.get("historyThrough","")>through or previous.get("gamesVerified",0)>len(full_ids):
        raise ValueError("Refusing to replace a more complete snapshot")
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n")
    tmp.replace(path)
    print(f"{year}: {len(players)} players, {len(full_ids)}/{len(final_ids)} verified games through {through}; Tuch={players.get('8477949',{}).get('stats')}",flush=True)

def main():
    career=read(ROOT/"data/nhl-career-history.json")
    years=sorted({int(str(row["season"])[4:]) for p in career.get("players",{}).values() for row in p.get("seasonTotals",[]) if row.get("gameTypeId")==2 and len(str(row.get("season","")))==8},reverse=True)
    todo=[CURRENT]+[y for y in range(CURRENT-1,2018,-1) if not (OUT/f"{y-1}{y}.json").exists()]
    if len(todo)==1:
        older=[y for y in years if y<2019 and not (OUT/f"{y-1}{y}.json").exists()]
        if older:
            offset=dt.date.today().toordinal()%len(older)
            todo.extend((older[offset:]+older[:offset])[:2])
    successes=0
    with tempfile.TemporaryDirectory() as temp:
        cache=Path(temp)
        for year in todo:
            try:
                build(cache,year)
                successes+=1
            except Exception as error:
                print(f"{year}: not replaced: {type(error).__name__}: {error}",flush=True)
            finally:
                for p in cache.glob(f"*{year}"):
                    p.unlink()
    if not successes:
        raise RuntimeError("No usable NHL game archive was published")

if __name__=="__main__":
    main()

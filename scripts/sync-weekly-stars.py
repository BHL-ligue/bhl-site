"""Publish BHL weekly honours once, using completed NHL game boxscores.
Existing published selections are immutable during automatic runs.
A deliberate, reviewed repository edit is the route for official corrections.
"""
import datetime as dt
import json
import math
import runpy
import sys
from collections import defaultdict
from pathlib import Path
import bhl_periods

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
DEST = DATA / "bhl-weekly-stars.json"
SLOTS = ("LW", "C", "RW", "D", "D", "G")
WEIGHTS = {"G": 3, "A": 2.5, "SOG": .3, "Hit": .1, "Blk": .2, "Tk": .1, "FOW": .05}
GOALIE = {"W": 4, "GA": -1, "SV": .2, "SHO": 4}
SOURCE = "NHL completed game boxscores and play-by-play; archived ACTIVE Fantrax roster for the selected period"
OLD_SOURCE = "NHL completed game boxscores and play-by-play; BHL roster ownership at publication"
# Explicit, one-time administrator-authorized correction of the erroneous period 12.
CORRECTION_AT = "2026-12-21T22:01:19.071243+00:00"
SCORING = "60% normalized weekly FPTS + 40% normalized weekly FP/G"
nhl = runpy.run_path(str(ROOT / "scripts/sync-current-period-production.py"))
get = nhl["get"]
API = nhl["API"]
faceoff_wins = nhl["faceoff_wins"]
game_categories = nhl["game_categories"]

def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))

def write(path, data):
    tmp = Path(path).with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp.replace(path)

def roster_path(season, period):
    return DATA / "weekly-starters" / str(season) / f"period-{period}.json"

def starter_snapshot(snapshot):
    period = snapshot["rosterPeriod"]
    if period != snapshot["scoringPeriod"]:
        raise ValueError("Roster and scoring period do not match")
    teams = [{"id": t["id"], "name": t["name"],
              "players": [p for p in t["players"] if p.get("status") == "ACTIVE"]}
             for t in snapshot["teams"]]
    if len(teams) != 16 or len({t["id"] for t in teams}) != 16 or any(not t["players"] for t in teams):
        raise ValueError("Incomplete Fantrax roster")
    ids = [p["id"] for t in teams for p in t["players"]]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate starter")
    calendar = next(p for p in snapshot["schedule"] if p["period"] == period)
    start, end = bhl_periods.window(calendar)
    at = dt.datetime.fromisoformat(snapshot["updatedAt"].replace("Z", "+00:00"))
    if at.tzinfo is None or not start <= at.astimezone(bhl_periods.EASTERN).date() <= end + dt.timedelta(days=1):
        raise ValueError("Roster snapshot outside its period")
    return {"season":snapshot["season"],"rosterPeriod":period,"scoringPeriod":period,
            "updatedAt":snapshot["updatedAt"],"start":start.isoformat(),"end":end.isoformat(),"teams":teams}

def archive_roster(snapshot):
    row = starter_snapshot(snapshot)
    path = roster_path(row["season"],row["rosterPeriod"])
    if path.exists():
        old = read(path)
        if dt.datetime.fromisoformat(old["updatedAt"].replace("Z","+00:00")) >= dt.datetime.fromisoformat(row["updatedAt"].replace("Z","+00:00")):
            return
    path.parent.mkdir(parents=True,exist_ok=True)
    write(path,row)

def period_roster(season, period, start, end):
    row = read(roster_path(season,period))
    if (row["season"],row["rosterPeriod"],row["scoringPeriod"],row["start"],row["end"]) != (season,period,period,start.isoformat(),end.isoformat()):
        raise ValueError("Archived roster does not match period")
    at = dt.datetime.fromisoformat(row["updatedAt"].replace("Z","+00:00"))
    if not end <= at.astimezone(bhl_periods.EASTERN).date() <= end+dt.timedelta(days=1):
        raise ValueError("No end-of-period roster; publication deferred")
    if len(row["teams"]) != 16 or any(not t["players"] or any(p.get("status") != "ACTIVE" for p in t["players"]) for t in row["teams"]):
        raise ValueError("Invalid archived active roster")
    return row

def correctable(row):
    return row.get("period")==12 and row.get("publishedAt")==CORRECTION_AT and row.get("source")==OLD_SOURCE

def key(p):
    return (p["period"], p["start"], p["end"])

def validate(p):
    players = p["players"]
    if p.get("complete") is not True or [x["slot"] for x in players] != list(SLOTS):
        raise ValueError(f"Incomplete published stars: {key(p)}")
    if len({x["nhlId"] for x in players}) != 6 or len({x["id"] for x in players}) != 6:
        raise ValueError("Duplicate player in selection")
    for x in players:
        if not all(type(x[k]) in (int, float) and math.isfinite(x[k]) for k in ("gp","fpts","fpg")):
            raise ValueError("Invalid player production")
        if x["gp"] < (1 if x["slot"] == "G" else 2) or x["slot"] not in x["eligible"]:
            raise ValueError("Ineligible selection")
    return p

def merge(latest, proposal):
    # First published selection wins, even if a newer run calculated something else.
    # An explicit change already on main must never be undone by an overlapping run.
    if latest.get("season") not in (None, proposal["season"]):
        raise ValueError("Archive previous season before publishing a new season")
    rows = {}
    for p in latest["periods"]:
        validate(p)
        if key(p) in rows or any(x["period"] == p["period"] for x in rows.values()):
            raise ValueError("Duplicate historical period")
        rows[key(p)] = {**p, "locked": True}
    for p in proposal["periods"]:
        validate(p)
        if any(x["period"] == p["period"] and key(x) != key(p) for x in rows.values()):
            raise ValueError("Period dates disagree; refusing to overwrite")
        if key(p) not in rows or (correctable(rows[key(p)]) and p.get("replacesPublishedAt")==CORRECTION_AT and p.get("source")==SOURCE):
            rows[key(p)] = {**p, "locked": True}
    new = {**latest, "season": proposal["season"], "source": SOURCE, "scoring": SCORING,
           "periods": sorted(rows.values(), key=lambda p: p["period"])}
    if new != latest:
        new["updatedAt"] = dt.datetime.now(dt.timezone.utc).isoformat()
    return new

def ownership(snapshot, identities, historical=None):
    historical = historical or {}
    owners = {}
    unresolved = []
    for team in snapshot["teams"]:
        for p in team["players"]:
            if p.get("status") != "ACTIVE":
                continue
            fid = str(p["id"]).replace("*", "")
            ident = identities.get(fid, {})
            if ident.get("status") != "confirmed" or not ident.get("nhlId"):
                prior = historical.get(fid, {})
                if (prior.get("status") == "confirmed" and prior.get("nhlId") and
                    prior.get("fantraxName", "").casefold() == p["name"].casefold() and
                    (not ident.get("nhlId") or ident["nhlId"] == prior["nhlId"])):
                    ident = prior  # previously verified exact Fantrax ID and name
            if ident.get("status") != "confirmed" or not ident.get("nhlId"):
                if p.get("status") == "ACTIVE":
                    unresolved.append(p["name"])
                continue
            nid = str(ident["nhlId"])
            if nid in owners:
                raise ValueError("Duplicate NHL ID in current BHL ownership")
            owners[nid] = {"id": fid, "name": p["name"], "team": team["name"],
                           "position": p.get("position", ""),
                           "eligible": p.get("eligiblePositions") or [p.get("position", "")]}
    if unresolved:
        raise ValueError("Unverified active BHL players: " + ", ".join(unresolved))
    return owners

def collect(start, end, owners):
    totals = defaultdict(float)
    gp = defaultdict(int)
    seen = set()
    for i in range((end-start).days+1):
        day = (start+dt.timedelta(days=i)).isoformat()
        schedule = get(f"{API}/score/{day}")
        games = schedule.get("games")
        if not isinstance(games, list):
            raise ValueError(f"No NHL game list for {day}")
        for game in games:
            if game.get("gameType") not in (1, 2, 3, 4):
                raise ValueError(f"Missing or invalid game type for {day}")
            if game["gameType"] != 2:
                continue
            if game.get("gameDate") not in (None, day):
                raise ValueError(f"Unexpected game date {game.get('gameDate')}")
            gid = game.get("id")
            if not gid or gid in seen or game.get("gameState") not in ("OFF", "FINAL"):
                raise ValueError(f"Game {gid} missing, duplicated or unfinished")
            seen.add(gid)
            box = get(f"{API}/gamecenter/{gid}/boxscore")
            play = get(f"{API}/gamecenter/{gid}/play-by-play")
            if box.get("gameState") not in ("OFF", "FINAL") or not play.get("plays"):
                raise ValueError(f"Incomplete boxscore or play-by-play for {gid}")
            plays = play["plays"]
            faceoffs = [x for x in plays if x.get("typeDescKey") == "faceoff"]
            if not faceoffs or any(not (x.get("details") or {}).get("winningPlayerId") for x in faceoffs):
                raise ValueError(f"Incomplete faceoff data for {gid}")
            stats = game_categories(box, faceoff_wins(plays))
            sides = box.get("playerByGameStats") or {}
            for side in ("awayTeam", "homeTeam"):
                roster = sides.get(side) or {}
                if not all(isinstance(roster.get(group), list) and roster[group] for group in ("forwards", "defense", "goalies")):
                    raise ValueError(f"Incomplete roster for {gid} {side}")
                for group in ("forwards", "defense", "goalies"):
                    for p in roster[group]:
                        pid = str(p.get("playerId"))
                        if pid not in owners:
                            continue
                        isgoalie = group == "goalies"
                        if isgoalie:
                            toi = p.get("toi")
                            if toi in ("00:00", "0:00"):
                                continue   # dressed backup who did not play
                            if not toi:
                                raise ValueError(f"Missing goalie TOI: {gid}/{pid}")
                        if isgoalie != (owners[pid]["position"] == "G"):
                            raise ValueError(f"Position disagreement: {pid}")
                        categories = stats.get(pid, {})
                        weights = GOALIE if isgoalie else WEIGHTS
                        if any(categories.get(k) is None for k in weights):
                            raise ValueError(f"Missing statistical category: {gid}/{pid}")
                        totals[pid] += sum(categories[k]*w for k,w in weights.items())
                        gp[pid] += 1
    candidates = [{**owners[nid], "nhlId":int(nid), "gp":n,
                   "fpts":round(totals[nid],2), "fpg":round(round(totals[nid],2)/n,2)}
                  for nid,n in gp.items()]
    return candidates, len(seen)

def choose(candidates):
    ranked = {}
    for pos in set(SLOTS):
        pool = [p for p in candidates if pos in p["eligible"] and p["gp"] >= (1 if pos=="G" else 2)]
        mp = max((p["fpts"] for p in pool), default=0)
        mr = max((p["fpg"] for p in pool), default=0)
        rank = lambda p: (.6*p["fpts"]/mp if mp>0 else 0)+(.4*p["fpg"]/mr if mr>0 else 0)
        ranked[pos] = sorted(pool, key=lambda p: (-rank(p),-p["fpts"],-p["fpg"],p["nhlId"]))
    chosen, used = [], set()
    for pos in SLOTS:
        p = next((p for p in ranked[pos] if p["nhlId"] not in used), None)
        if p is None:
            raise ValueError("No complete six-player selection")
        chosen.append({**p, "slot":pos})
        used.add(p["nhlId"])
    return chosen

def main():
    snapshot = read(DATA/"fantrax.json")
    season = snapshot["season"]
    latest = read(DEST)
    if latest.get("season") not in (None, season):
        raise ValueError("Archive previous season before publishing a new season")
    periods = snapshot["schedule"]
    calendar = {(p["period"], *(v.isoformat() for v in bhl_periods.window(p))) for p in periods}
    if any(key(p) not in calendar for p in latest["periods"]):
        raise ValueError("Existing honour dates do not match current season")
    existing = {key(p) for p in latest["periods"] if not correctable(p)}
    corrections = {key(p) for p in latest["periods"] if correctable(p)}
    result = {"season":season,"periods":[]}
    now = dt.datetime.now(dt.timezone.utc)
    for period in periods:
        start,end = bhl_periods.window(period)
        k=(period["period"],start.isoformat(),end.isoformat())
        if k in existing or not bhl_periods.complete(period, now):
            continue
        try:
            roster = period_roster(season,k[0],start,end)
            owners = ownership(roster,read(DATA/"player-identity-map.json")["players"],
                               read(DATA/"historical-player-identities.json")["players"])
            # Use the canonical completed BHL contribution, never recalculate a second version.
            from bhl_period_production import period_path, SOURCE as production_source
            production = read(period_path(k[0]))
            if (production["source"] != production_source or production["complete"] is not True
                or production["period"] != k[0] or production["season"] != season
                or production["startDate"] != k[1] or production["throughDate"] != k[2]
                or production["unresolved"]):
                raise ValueError("Canonical completed period is not ready")
            recorded = {str(p["nhlId"]):p for p in production["players"]}
            if set(recorded) != set(owners) or any(recorded[n]["id"] != v["id"] or recorded[n]["team"] != v["team"] or recorded[n]["position"] != v["position"] for n,v in owners.items()):
                raise ValueError("Canonical period roster differs from archived roster")
            candidates = [{**owners[n],"nhlId":int(n),"gp":p["gp"],"fpts":p["fpts"],"fpg":p["fpg"]} for n,p in recorded.items() if p["gp"]>0]
            games = production["gamesChecked"]
            p = {"period":k[0],"start":k[1],"end":k[2],"players":choose(candidates),
                 "candidates":len(candidates),"gamesChecked":games,"complete":True,
                 "publishedAt":now.isoformat(),"rosterUpdatedAt":roster["updatedAt"],"starterCount":len(owners),
                 "source":SOURCE,"locked":True}
            if k in corrections:
                p["replacesPublishedAt"] = CORRECTION_AT
                p["correctionReason"] = "Restrict to period 12 Fantrax active starters"
            result["periods"].append(validate(p))
            print(f"Official selection {k[0]}: {games} completed NHL games, {len(candidates)} candidates.")
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print(f"Period {k[0]}: publication deferred: {exc}")
    updated = merge(latest,result)
    if updated != latest:
        write(DEST,updated)
    print(f"{len(updated['periods'])} locked periods; {len(result['periods'])} new selections.")

if __name__ == "__main__":
    if len(sys.argv)==3 and sys.argv[1]=="--merge":
        write(DEST,merge(read(DEST),read(sys.argv[2])))
    elif len(sys.argv)==2 and sys.argv[1]=="--archive-roster":
        archive_roster(read(DATA/"fantrax.json"))
    else:
        main()

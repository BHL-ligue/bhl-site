"""Compute provisional BHL starter FPTS from public NHL game data (no Fantrax login)."""
import datetime as dt
import json
import os
import time
import urllib.request
from collections import defaultdict
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
TZ = ZoneInfo("America/Toronto")
API = "https://api-web.nhle.com/v1"

def get(url):
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "BHL-Stats/1.0", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=22) as response:
                return json.load(response)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1 + attempt * 2)

def as_number(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0

def faceoff_wins(plays):
    wins = defaultdict(int)
    for play in plays:
        if play.get("typeDescKey") == "faceoff":
            player = (play.get("details") or {}).get("winningPlayerId")
            if player:
                wins[str(player)] += 1
    return wins

def game_points(box, wins):
    result = defaultdict(float)
    stats = box.get("playerByGameStats") or {}
    for side in ("awayTeam", "homeTeam"):
        team = stats.get(side) or {}
        for position in ("forwards", "defense"):
            for p in team.get(position) or []:
                pid = str(p.get("playerId"))
                result[pid] += (3 * as_number(p.get("goals")) +
                    2.5 * as_number(p.get("assists")) +
                    0.3 * as_number(p.get("sog")) +
                    0.1 * as_number(p.get("takeaways")) +
                    0.1 * as_number(p.get("hits")) +
                    0.2 * as_number(p.get("blockedShots")) +
                    0.05 * wins.get(pid, 0))
        for p in team.get("goalies") or []:
            pid = str(p.get("playerId"))
            shots = str(p.get("saveShotsAgainst") or "0/0").split("/")
            saves = as_number(shots[0]) if shots else 0
            if not saves:
                saves = as_number(p.get("saves"))
            shutout = int(as_number(p.get("goalsAgainst")) == 0 and saves > 0 and p.get("decision") == "W")
            result[pid] += (4 * (p.get("decision") == "W") -
                as_number(p.get("goalsAgainst")) +
                2.5 * as_number(p.get("assists")) +
                3 * as_number(p.get("goals")) +
                0.2 * saves + 4 * shutout)
    return result

# Category breakdown is additive only: the existing FPTS formula is unchanged.
SKATER_FIELDS = {"G":"goals", "A":"assists", "SOG":"sog", "Hit":"hits",
                  "Blk":"blockedShots", "Tk":"takeaways"}
GOALIE_FIELDS = {"GA":"goalsAgainst"}
SKATER_KEYS = (*SKATER_FIELDS, "FOW")
GOALIE_KEYS = ("W", "GA", "SV", "SHO")

def known_number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(value)
        return result if result == result and abs(result) != float("inf") else None
    except (TypeError, ValueError):
        return None

def game_categories(box, wins):
    result = {}
    for side in ("awayTeam", "homeTeam"):
        team = (box.get("playerByGameStats") or {}).get(side) or {}
        for position in ("forwards", "defense"):
            for p in team.get(position) or []:
                pid = str(p.get("playerId"))
                result[pid] = {k: known_number(p.get(field)) for k, field in SKATER_FIELDS.items()}
                result[pid]["FOW"] = wins.get(pid, 0)
        for p in team.get("goalies") or []:
            pid = str(p.get("playerId"))
            ga = known_number(p.get("goalsAgainst"))
            saves = known_number(p.get("saves"))
            if saves is None and p.get("saveShotsAgainst"):
                saves = known_number(str(p["saveShotsAgainst"]).split("/")[0])
            decision = p.get("decision")
            result[pid] = {"W": int(decision == "W") if decision is not None or (saves is not None and ga is not None) else None,
                           "GA": ga, "SV": saves,
                           "SHO": int(ga == 0 and saves > 0 and decision == "W") if ga is not None and saves is not None else None}
    return result

def add_categories(total, stats):
    for key, value in stats.items():
        if key not in total:
            total[key] = value
        elif total[key] is None or value is None:
            total[key] = None
        else:
            total[key] += value

def main():
    # The same verified calculation is used for live and completed periods.
    from bhl_period_production import live
    live()

if __name__ == "__main__":
    main()

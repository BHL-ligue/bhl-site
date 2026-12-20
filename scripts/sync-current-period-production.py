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
    snapshot = json.loads((ROOT / "data/fantrax.json").read_text())
    identities = json.loads((ROOT / "data/player-identity-map.json").read_text()).get("players", {})
    period = int(snapshot["rosterPeriod"])
    if period != int(snapshot["scoringPeriod"]):
        raise RuntimeError("Roster and scoring periods differ: refuse to mix alignments")
    start = dt.datetime.fromisoformat(snapshot["periodDates"]["startDate"]).astimezone(TZ).date()
    today = dt.datetime.now(TZ).date()
    if today < start or (today - start).days > 10:
        raise RuntimeError("Period dates are stale or inconsistent")
    active = defaultdict(list)
    unresolved = []
    for team in snapshot["teams"]:
        for player in team["players"]:
            if player.get("status") != "ACTIVE":
                continue
            identity = identities.get(player["id"]) or {}
            nhl_id = identity.get("nhlId")
            if not nhl_id:
                unresolved.append({"team": team["name"], "player": player["name"]})
                continue
            group = "goalie" if player.get("position") == "G" else ("defense" if player.get("position") == "D" else "forward")
            active[str(nhl_id)].append((team["name"], player["id"], player["name"], group))
    # Use game dates in Montreal; never include future games or unfinished boxscores.
    totals = defaultdict(lambda: {"forward": 0.0, "defense": 0.0, "goalie": 0.0})
    players = defaultdict(float)
    player_games = defaultdict(int)
    player_categories = defaultdict(dict)
    seen = set()
    checked = 0
    daily_scores = []
    date = start
    while date <= today:
        schedule = get(f"{API}/score/{date.isoformat()}")
        for game in schedule.get("games") or []:
            game_id = game.get("id")
            if not game_id or game_id in seen or game.get("gameState") not in ("OFF", "FINAL"):
                continue
            seen.add(game_id)
            box = get(f"{API}/gamecenter/{game_id}/boxscore")
            play = get(f"{API}/gamecenter/{game_id}/play-by-play")
            wins = faceoff_wins(play.get("plays") or [])
            points = game_points(box, wins)
            categories = game_categories(box, wins)
            for nhl_id, fpts in points.items():
                for team_name, fantrax_id, player_name, group in active.get(nhl_id, []):
                    totals[team_name][group] += fpts
                    players[(team_name, fantrax_id, player_name, group)] += fpts
                    player_games[(team_name, fantrax_id, player_name, group)] += 1
                    add_categories(player_categories[(team_name, fantrax_id, player_name, group)], categories.get(nhl_id, {}))
            checked += 1
        # End-of-day cumulative points, using the same current starting roster
        # and completed NHL games as the existing provisional production.
        # On the current day, only games completed at collection time count.
        daily_scores.append({
            "date": date.isoformat(),
            "at": (dt.datetime.now(dt.timezone.utc) if date == today else
                   dt.datetime.combine(date + dt.timedelta(days=1), dt.time.min, TZ)
                   .astimezone(dt.timezone.utc) - dt.timedelta(seconds=1)).isoformat(),
            "scores": {team["id"]: round(sum(totals[team["name"]].values()) + 1e-8, 2)
                       for team in snapshot["teams"]}
        })
        date += dt.timedelta(days=1)
    # Include all active starters, even those with zero NHL games this period.
    for entries in active.values():
        for team_name, fantrax_id, player_name, group in entries:
            player_key = (team_name, fantrax_id, player_name, group)
            players[player_key] += 0.0
            player_games[player_key] += 0
            if not player_games[player_key]:
                player_categories[player_key] = dict.fromkeys(GOALIE_KEYS if group == "goalie" else SKATER_KEYS, 0)

    # A new period may have no completed games yet; publish zero provisional FPTS.
    output = {
        "source": "NHL public boxscores and play-by-play; provisional BHL calculation",
        "updatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "period": period, "startDate": start.isoformat(), "throughDate": today.isoformat(),
        "gamesChecked": checked, "unresolved": unresolved,
        "dailyScores": daily_scores,
        "teams": {team: {group: round(value + 1e-8, 2) for group, value in groups.items()} for team, groups in totals.items()},
        "players": [{"team": team, "id": pid, "name": name, "positionGroup": group, "fpts": round(value + 1e-8, 2), "gp": player_games[(team, pid, name, group)], "starts": 1, "stats": player_categories[(team, pid, name, group)]}
                    for (team, pid, name, group), value in players.items()]
    }
    target = ROOT / "data/production/current-period.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"Computed period {period}: {checked} completed NHL games, {len(players)} BHL starters, {len(unresolved)} unresolved IDs")

if __name__ == "__main__":
    main()



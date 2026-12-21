"""Append actual Fantrax score snapshots to a separate current-season namespace.

No credentials, network calls, archive edits or writes to the existing snapshot.
The existing Fantrax workflow remains authoritative; repeated/stale snapshots
do not create artificial time-series points.
"""
import datetime as dt
import json
import math
from pathlib import Path

LEAGUE = "32q8rjpomo2tig1z"
SEASON = 2026

def prepare(snapshot):
    if snapshot.get("leagueId") != LEAGUE or snapshot.get("season") != SEASON:
        return None
    period = snapshot.get("scoringPeriod")
    if type(period) is not int or period < 1:
        raise ValueError("Invalid scoring period")
    at = dt.datetime.fromisoformat(snapshot["updatedAt"].replace("Z", "+00:00"))
    if at.tzinfo is None:
        raise ValueError("Snapshot timestamp must have a timezone")
    ids = {t["id"] for t in snapshot["teams"]}
    if len(ids) != 16:
        raise ValueError("Incomplete team list")
    scores = {}
    seen_pairs = set()
    for matchup in snapshot["matchups"]:
        a, b = matchup["away"], matchup["home"]
        pair = tuple(sorted((a["teamId"], b["teamId"])))
        if pair[0] == pair[1] or pair in seen_pairs:
            raise ValueError("Invalid or repeated matchup")
        seen_pairs.add(pair)
        for side in (a, b):
            team, value = side["teamId"], side.get("score")
            if team not in ids or type(value) not in (float, int) or not math.isfinite(value):
                raise ValueError("Invalid or missing team score")
            if team in scores and scores[team] != value:
                raise ValueError("Conflicting scores for the same team")
            scores[team] = value
    if set(scores) != ids:
        raise ValueError("Incomplete score snapshot")
    return period, {"at": at.astimezone(dt.timezone.utc).isoformat(), "scores": scores}

def archive_production(root, snap):
    # Preserve each period independently of the rolling current-period file.
    if snap.get("season") != SEASON or snap.get("leagueId") != LEAGUE:
        return False
    period = snap.get("scoringPeriod")
    source = root / "data/production/current-period.json"
    if snap.get("rosterPeriod") != period or not source.exists():
        return False
    production = json.loads(source.read_text())
    if production.get("period") != period or not production.get("players"):
        return False
    updated = dt.datetime.fromisoformat(production["updatedAt"])
    path = root / f"data/gamecenter/{SEASON}-{str(SEASON+1)[-2:]}/production-{period}.json"
    if path.exists():
        old = json.loads(path.read_text())
        if old.get("season") != SEASON or old.get("period") != period:
            raise ValueError("Unexpected production destination")
        if dt.datetime.fromisoformat(old["updatedAt"]) >= updated or old.get("gamesChecked", 0) > production.get("gamesChecked", 0):
            return False
    stats = {(r["team"], r["id"]): r for r in production["players"]}
    rows = []
    for team in snap["teams"]:
        for player in team["players"]:
            if player.get("status") != "ACTIVE":
                continue
            row = stats.get((team["name"], player["id"]), {})
            position = player["position"]
            rows.append({**row, "team": team["name"], "id": player["id"], "name": player["name"],
                         "position": position, "positionGroup": row.get("positionGroup") or
                         ("goalie" if position == "G" else "defense" if position == "D" else "forward"),
                         "fpts": row.get("fpts"), "gp": row.get("gp"), "stats": row.get("stats")})
    if not rows or not stats.keys() <= {(r["team"], r["id"]) for r in rows}:
        print("Production not archived: roster and production do not match.")
        return False
    data = {**production, "season": SEASON, "rosterUpdatedAt": snap["updatedAt"], "players": rows}
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\\n")
    tmp.replace(path)
    print(f"Archived period {period} production: {len(rows)} starters.")
    return True


def collect(root):
    snap = json.loads((root / "data/fantrax.json").read_text())
    result = prepare(snap)
    if result is None:
        print("No collection: league or season not configured.")
        return False
    period, sample = result
    archived = archive_production(root, snap)
    path = root / f"data/gamecenter/{SEASON}-{str(SEASON+1)[-2:]}/period-{period}.json"
    data = json.loads(path.read_text()) if path.exists() else {
        "schemaVersion": 1, "season": SEASON, "period": period,
        "source": "Fantrax / data/fantrax.json", "samples": []
    }
    if data.get("period") != period or data.get("season") != SEASON:
        raise ValueError("Unexpected destination")
    if any(s["at"] == sample["at"] for s in data["samples"]):
        print("Snapshot already recorded.")
        return archived
    if data["samples"] and sample["at"] < max(s["at"] for s in data["samples"]):
        print("Older snapshot ignored.")
        return archived
    data["samples"].append(sample)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    tmp.replace(path)
    print(f"Recorded {len(sample['scores'])} team scores for period {period}.")
    return True

if __name__ == "__main__":
    collect(Path(__file__).resolve().parents[1])

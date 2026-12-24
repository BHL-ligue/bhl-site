#!/usr/bin/env python3
"""Cache NHL season reports on BHL Pages without changing the BHL scoring archive."""
import datetime as dt
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("official_profiles", ROOT / "scripts/sync-nhl-player-profiles.py")
profiles = importlib.util.module_from_spec(spec)
spec.loader.exec_module(profiles)
OUT = ROOT / "data/nhl-history"
OUT.mkdir(parents=True, exist_ok=True)

def read(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}

def build(year):
    path = OUT / (year + ".json")
    tmp = OUT / (year + ".tmp")
    previous = read(path)
    try:
        profiles.build_stats(year, str(tmp.relative_to(ROOT)))
        data = read(tmp)
        if data.get("season") != year or not data.get("players"):
            raise ValueError("Invalid season snapshot")
        # Preserve a verified completed-season record if a later report is partial.
        if year != profiles.SEASON:
            for pid, old in previous.get("players", {}).items():
                current = data["players"].get(pid)
                if current is None or (current["stats"]["GP"] == old["stats"]["GP"] and len(current.get("missing", [])) > len(old.get("missing", []))):
                    data["players"][pid] = old
        tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
        tmp.replace(path)
        print("Published", year, "players:", len(data["players"]), flush=True)
        return True
    except (OSError, ValueError, RuntimeError) as error:
        print("Season not replaced:", year, error, flush=True)
        return False
    finally:
        tmp.unlink(missing_ok=True)

def main():
    career = read(ROOT / "data/nhl-career-history.json")
    years = sorted({str(row["season"]) for p in career.get("players", {}).values()
                    for row in p.get("seasonTotals", []) if row.get("gameTypeId") == 2
                    and row.get("season") and len(str(row["season"])) == 8}, reverse=True)
    current = profiles.SEASON
    recent = [y for y in years if "20182019" <= y < current]
    older = [y for y in years if y < "20182019"]
    required = [current] + [y for y in recent if not (OUT / (y + ".json")).exists()]
    # Fill BHL-era seasons first; expand older careers in small daily batches.
    if len(required) == 1:
        missing = [y for y in older if not (OUT / (y + ".json")).exists()]
        if missing:
            offset = (dt.date.today().toordinal() * 3) % len(missing)
            required.extend((missing[offset:] + missing[:offset])[:3])
        # Retry one incomplete historical report on a rotating basis.
        partial = [y for y in recent if read(OUT / (y + ".json")).get("reportErrors")]
        if partial:
            required.append(partial[dt.date.today().toordinal() % len(partial)])
    successes = [build(y) for y in dict.fromkeys(required)]
    if not any(successes):
        raise RuntimeError("No NHL season snapshot could be refreshed")

if __name__ == "__main__":
    main()

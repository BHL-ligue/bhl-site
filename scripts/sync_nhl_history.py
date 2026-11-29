#!/usr/bin/env python3
"""Cache official NHL career season totals for the BHL player comparator."""
import concurrent.futures
import json
import os
import pathlib
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
IDENTITY = ROOT / "data/player-identity-map.json"
OUTPUT = ROOT / "data/nhl-career-history.json"
identity = json.loads(IDENTITY.read_text(encoding="utf-8"))
players = identity.get("players", {})
entries = {}
for item in players.values():
    if item.get("nhlId") and item.get("status") == "confirmed":
        entries[str(item["nhlId"])] = item
try:
    previous = json.loads(OUTPUT.read_text(encoding="utf-8"))
    cache = previous.get("players", {})
except (OSError, ValueError):
    cache = {}

def fetch(pair):
    nhl_id, item = pair
    url = "https://api-web.nhle.com/v1/player/{}/landing".format(nhl_id)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "BHL-Stats-Sync/1.0", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=18) as response:
                data = json.load(response)
            seasons = [r for r in data.get("seasonTotals", []) if r.get("leagueAbbrev") == "NHL"]
            if not seasons:
                raise ValueError("No NHL seasons")
            return nhl_id, {"name": item.get("nhlName") or item.get("fantraxName") or "", "seasonTotals": seasons}, None
        except Exception as error:
            if attempt == 2:
                return nhl_id, None, str(error)
            time.sleep(attempt + 1)

# Preserve existing successful records; refresh a bounded subset each night.
missing = [(k, v) for k, v in entries.items() if k not in cache]
existing = sorted([(k, v) for k, v in entries.items() if k in cache])
day = int(time.time() // 86400)
refresh = existing[(day % 14) * 45:(day % 14 + 1) * 45]
work = missing + refresh
print("NHL career sync: {} known IDs, {} missing, {} to fetch".format(len(entries), len(missing), len(work)), flush=True)
failed = []
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
    for nhl_id, record, error in executor.map(fetch, work):
        if record:
            cache[nhl_id] = record
        else:
            failed.append((nhl_id, error))
        if (len(cache) % 50) == 0:
            print("Cached", len(cache), flush=True)
if not cache:
    raise RuntimeError("No NHL profiles could be downloaded")
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
OUTPUT.write_text(json.dumps({"schemaVersion": 1, "source": "NHL official player landing API", "players": cache}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("Saved {} NHL career profiles; {} requests failed".format(len(cache), len(failed)))
for nhl_id, error in failed[:12]:
    print("Warning:", nhl_id, error)

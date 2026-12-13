#!/usr/bin/env python3
"""Build NHL season-history cache using the same NHL IDs/directory as BHL player profiles."""
import concurrent.futures
import datetime
import json
import pathlib
import re
import time
import unicodedata
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "nhl-career-history.json"

def read(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default

def norm(name):
    text = unicodedata.normalize("NFD", str(name or ""))
    return re.sub("[^a-z0-9]", "", "".join(c for c in text if not unicodedata.combining(c)).lower())

def request(url):
    req = urllib.request.Request(url, headers={"User-Agent": "BHL-hockey-stats/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=18) as response:
        return json.load(response)

identity = read(DATA / "player-identity-map.json", {"players": {}})
directory = read(DATA / "nhl-player-directory.json", {"players": {}})
scorers = read(DATA / "production/scorers.json", {"rows": []})
previous = read(OUT, {"players": {}, "nameIndex": {}})
cache = previous.get("players", {})
name_index = previous.get("nameIndex", {})

# Identity sources mirror the BHL player profile: verified Fantrax identities,
# then the expanded NHL player directory. Never match ambiguous names.
ids = {}
for item in identity.get("players", {}).values():
    if item.get("status") == "confirmed" and item.get("nhlId"):
        pid = str(item["nhlId"])
        ids[pid] = item.get("nhlName") or item.get("fantraxName") or ""
        for label in [item.get("fantraxName"), item.get("nhlName")] + item.get("aliases", []):
            if label:
                name_index[norm(label)] = pid
directory_names = {}
for pid, item in directory.get("players", {}).items():
    name = item.get("name", "")
    if name:
        ids.setdefault(str(pid), name)
        directory_names.setdefault(norm(name), set()).add(str(pid))
for key, matches in directory_names.items():
    if len(matches) == 1:
        name_index.setdefault(key, next(iter(matches)))

wanted = set()
for row in scorers.get("rows", []):
    name = row.get("name", "")
    if name:
        wanted.add(name)
missing_names = [name for name in sorted(wanted) if norm(name) not in name_index]

def lookup(name):
    url = "https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=100&q=" + urllib.parse.quote(name)
    for attempt in range(2):
        try:
            result = request(url)
            rows = result if isinstance(result, list) else result.get("data", [])
            found = {str(row.get("playerId") or row.get("id")) for row in rows if norm(row.get("name") or row.get("fullName")) == norm(name) and (row.get("playerId") or row.get("id"))}
            if len(found) == 1:
                return name, next(iter(found))
            return name, None
        except Exception:
            if attempt:
                return name, None
            time.sleep(1)

# NHL search is performed server-side by GitHub Actions, never in visitors' browsers.
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
    for name, pid in executor.map(lookup, missing_names):
        if pid:
            ids.setdefault(pid, name)
            name_index[norm(name)] = pid

def fetch(pair):
    pid, name = pair
    for attempt in range(3):
        try:
            profile = request("https://api-web.nhle.com/v1/player/{}/landing".format(pid))
            rows = [r for r in profile.get("seasonTotals", []) if str(r.get("leagueAbbrev", "")).upper() == "NHL" and int(r.get("gameTypeId") or 0) in (2, 3)]
            if not rows:
                return pid, None, None
            full = " ".join(str(profile.get(k, {}).get("default", "")) for k in ("firstName", "lastName")).strip()
            return pid, {"name": full or name, "position": profile.get("position", ""), "seasonTotals": rows, "headshot": profile.get("headshot") or ""}, None
        except Exception as error:
            if attempt == 2:
                return pid, None, str(error)
            time.sleep(attempt + 1)

# Initial run collects ALL known profiles. Subsequent runs refresh a rotating
# fraction daily, and always fetch newly identified players.
missing = [(pid, name) for pid, name in ids.items() if pid not in cache or not cache[pid].get("headshot")]
existing = sorted((pid, name) for pid, name in ids.items() if pid in cache and cache[pid].get("headshot"))
day = int(time.time() // 86400)
rotation = existing[(day % 14) * 80:((day % 14) + 1) * 80]
work = missing + rotation
print("NHL history: {} known IDs; {} scorer names; {} missing profiles; {} requests".format(len(ids), len(wanted), len(missing), len(work)), flush=True)
failed = []
with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
    for pid, record, error in executor.map(fetch, work):
        if record:
            cache[pid] = record
        elif error:
            failed.append((pid, error))

# Enrich historical season totals with NHL Stats REST reports. This is batched
# by season so every player can eventually receive hits, blocks, takeaways,
# faceoff wins and ice time without 1000s of individual API requests.
ADVANCED = DATA / "nhl-advanced-history.json"
advanced = read(ADVANCED, {"schemaVersion": 1, "seasons": {}, "players": {}})
advanced.setdefault("seasons", {})
advanced.setdefault("players", {})
season_ids = sorted({
    str(row.get("season")) for profile in cache.values()
    for row in profile.get("seasonTotals", [])
    if row.get("season") and len(str(row.get("season"))) == 8
}, reverse=True)
pending = [year for year in season_ids if year >= "20182019" and year not in advanced["seasons"]]
# Prioritize the current season and the two preceding seasons whenever their
# cached time-on-ice fields are incomplete. This repairs partial seasons that
# were previously marked complete after only one report populated data.
recent = [year for year in season_ids if year >= "20182019"][:3]
def season_needs_toi_refresh(year):
    for pid, profile in cache.items():
        for row in profile.get("seasonTotals", []):
            if str(row.get("season")) != year or int(row.get("gameTypeId") or 0) != 2 or not row.get("gamesPlayed"):
                continue
            record = advanced["players"].get(pid, {}).get("{}:2".format(year), {})
            if any(record.get(field) is None for field in ("avgToi", "ppToi", "pkToi")):
                return True
    return False
repair = [year for year in recent if season_needs_toi_refresh(year)]
# First run prioritizes current/recent repairs, then fills the historical catalog.
batch = list(dict.fromkeys(repair + sorted(pending)[:4]))[:4]
if not batch and recent:
    batch = [recent[day % len(recent)]]
print("Advanced NHL seasons:", batch, flush=True)

def advanced_report(task):
    year, game_type, report = task
    # The NHL stats endpoint no longer reliably honours limit=-1 for every
    # report. Fetch explicit pages so lower-TOI/depth players are not silently
    # omitted from timeonice/realtime results.
    rows = []
    start = 0
    page_size = 100
    try:
        while True:
            query = urllib.parse.urlencode({
                "cayenneExp": "seasonId={} and gameTypeId={}".format(year, game_type),
                "limit": page_size, "start": start,
            })
            url = "https://api.nhle.com/stats/rest/en/skater/{}?{}".format(report, query)
            payload = request(url)
            page = payload.get("data", [])
            if not isinstance(page, list):
                raise ValueError("Invalid report data")
            rows.extend(page)
            if len(page) < page_size:
                break
            start += len(page)
            if start > 5000:
                raise ValueError("Unexpected NHL report pagination")
        return task, rows, None
    except Exception as error:
        return task, rows, str(error)

tasks = [(year, game_type, report) for year in batch for game_type in (2, 3)
         for report in ("realtime", "faceoffwins", "timeonice")]
outcomes = {}
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
    for task, rows, error in executor.map(advanced_report, tasks):
        outcomes[task] = (rows, error)
        if error:
            print("Advanced report failed", task, error, flush=True)

for year in batch:
    ok = True
    for game_type in (2, 3):
        for report in ("realtime", "faceoffwins", "timeonice"):
            rows, error = outcomes[(year, game_type, report)]
            if error:
                ok = False
                continue
            for row in rows:
                pid = str(row.get("playerId") or "")
                if pid not in cache:
                    continue
                key = "{}:{}".format(year, game_type)
                target = advanced["players"].setdefault(pid, {}).setdefault(key, {})
                if report == "realtime":
                    for src, dst in (("hits", "hits"), ("blockedShotAttempts", "blockedShots"),
                                     ("blockedShots", "blockedShots"), ("takeaways", "takeaways")):
                        if row.get(src) is not None:
                            target[dst] = row[src]
                elif report == "faceoffwins":
                    for src in ("faceoffWins", "faceoffsWon", "totalFaceoffWins", "faceoffsWonTotal"):
                        if row.get(src) is not None:
                            target["faceoffsWon"] = row[src]
                            break
                elif report == "timeonice":
                    for src, dst in (("timeOnIcePerGame", "avgToi"), ("evTimeOnIcePerGame", "evToi"),
                                     ("ppTimeOnIcePerGame", "ppToi"), ("shTimeOnIcePerGame", "pkToi")):
                        if row.get(src) is not None:
                            target[dst] = row[src]
    if ok:
        advanced["seasons"][year] = datetime.datetime.now(datetime.timezone.utc).isoformat()
if batch:
    ADVANCED.write_text(json.dumps(advanced, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Advanced cache: {} seasons, {} players".format(len(advanced["seasons"]), len(advanced["players"])), flush=True)

# Save even if a subset failed, preserving all previously fetched histories.
if not cache:
    raise RuntimeError("No NHL career profiles downloaded; refusing empty publication")
OUT.write_text(json.dumps({
    "schemaVersion": 2,
    "source": "Official NHL player landing API; BHL verified identities and NHL player directory",
    "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "players": cache,
    "nameIndex": {key: pid for key, pid in name_index.items() if pid in cache}
}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("Published {} NHL career profiles, {} name matches, {} failures".format(len(cache), len(name_index), len(failed)), flush=True)
for pid, error in failed[:12]:
    print("Warning:", pid, error)

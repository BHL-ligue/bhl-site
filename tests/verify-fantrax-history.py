#!/usr/bin/env python3
"""Read-only, fail-closed check of BHL closed seasons against a trusted frozen baseline."""
import argparse, hashlib, json, pathlib, sys

SEASONS = tuple(f"{y}-{str(y+1)[-2:]}" for y in range(2018, 2026))
SEASON_SET = set(SEASONS)
CURRENT = "2026-27"
ROW_FIELDS = {
    "data/production/starts.json": ("rows",),
    "data/production/scorers.json": ("rows", "coverage"),
    "data/production/diagnostics.json": ("seasons", "mismatches"),
    "data/ownership/index.json": ("seasons",),
    "data/playoffs.json": ("seasons",),
}
EXACT = [f"data/ownership/{s}.json" for s in SEASONS] + [
    "data/historical-player-identities.json",
    "data/ownership/production-audit-2025-26.json",
]

def sha(b): return hashlib.sha256(b).hexdigest()
def canonical(v): return json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
def load(p): return json.loads(p.read_text(encoding="utf-8"))
def frozen(root):
    result = {}
    for name in EXACT:
        p = root / name
        result[name] = {"sha256":sha(p.read_bytes())}
    for name, fields in ROW_FIELDS.items():
        data = load(root / name)
        for field in fields:
            rows = data[field]
            if not isinstance(rows,list): raise ValueError(f"{name}:{field} malformed")
            for r in rows:
                if not isinstance(r,dict) or r.get("season") not in SEASON_SET | {CURRENT}:
                    raise ValueError(f"{name}:{field} unknown season")
            for season in SEASONS:
                subset = sorted(canonical(r) for r in rows if r["season"]==season)
                result[f"{name}:{field}:{season}"] = {"count":len(subset),"sha256":sha(b"\n".join(subset))}
    name = "data/production/period-durations.json"
    data = load(root/name)["seasons"]
    for season in SEASONS:
        result[f"{name}:{season}"] = {"sha256":sha(canonical(data[season]))}
    return result

def verify(root, baseline):
    current = frozen(root)
    expected=baseline["sections"]
    if baseline["closed_seasons"]!=list(SEASONS) or baseline["current_season"]!=CURRENT:
        raise ValueError("Wrong baseline season definition")
    return [k for k in sorted(set(current)|set(expected)) if current.get(k)!=expected.get(k)]

def main():
    p=argparse.ArgumentParser()
    p.add_argument("root",type=pathlib.Path)
    p.add_argument("baseline",type=pathlib.Path)
    p.add_argument("--capture",action="store_true",help="Only for a separately reviewed trusted snapshot; refuses overwrite")
    args=p.parse_args()
    try:
        if args.capture:
            manifest={"closed_seasons":list(SEASONS),"current_season":CURRENT,"sections":frozen(args.root)}
            with args.baseline.open("x",encoding="utf-8") as f:json.dump(manifest,f,indent=2,ensure_ascii=False)
            print(f"Captured {len(manifest['sections'])} protected sections.")
        else:
            diffs=verify(args.root,load(args.baseline))
            if diffs:
                print("REFUSED — historical content changed:",*diffs,sep="\n",file=sys.stderr);return 1
            print("PASS — closed-season historical content unchanged.")
    except (OSError,ValueError,KeyError,TypeError) as e:
        print(f"REFUSED — {e}",file=sys.stderr);return 2
    return 0

if __name__=="__main__":sys.exit(main())

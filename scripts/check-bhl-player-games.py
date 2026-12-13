"""Compare NHL player game logs against reconstructed BHL starting-lineup GP.

Diagnostic only: never changes published player statistics.
"""
import collections
import datetime as dt
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAYERS = {'02un4': 8478402, '04lc0': 8480803}


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'BHL-Stats/1.0', 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=35) as response:
        return json.load(response)


def main():
    archive = json.loads((ROOT / 'data/ownership/2026-27.json').read_text())
    starts = json.loads((ROOT / 'data/production/starts.json').read_text())['rows']
    live = json.loads((ROOT / 'data/production/current-period.json').read_text())
    for pid, nhl_id in PLAYERS.items():
        spans = archive['lineups'].get(pid, [])
        periods = [p for p in archive['periods']
                   if any(s[0] <= p['number'] <= s[1] and s[3] == 'ACTIVE' for s in spans)]
        games = fetch(f'https://api-web.nhle.com/v1/player/{nhl_id}/game-log/20262027/2').get('gameLog', [])
        by_period = collections.defaultdict(list)
        outside = []
        for game in games:
            day = game.get('gameDate')
            matched = [p['number'] for p in periods if p['start'][:10] <= day <= p['end'][:10]]
            if matched:
                for n in matched:
                    by_period[n].append({'date': day, 'gameId': game.get('gameId')})
            else:
                outside.append({'date': day, 'gameId': game.get('gameId')})
        historical = [r for r in starts if r.get('season') == '2026-27' and r.get('id') == pid]
        published = {int(r['period']): r.get('gp', 0) for r in historical}
        provisional = [r for r in live.get('players', []) if r.get('id') == pid]
        details = []
        for p in periods:
            n = p['number']
            expected = by_period.get(n, [])
            actual = published.get(n)
            details.append({'period': n, 'start': p['start'], 'end': p['end'],
                            'calendarGames': len(expected), 'publishedGP': actual,
                            'difference': None if actual is None else len(expected) - actual,
                            'gameIds': expected,
                            'status': 'not_published' if actual is None else
                                      'mismatch' if len(expected) != actual else 'match'})
        print('BHL_GAME_AUDIT', json.dumps({
            'fantraxId': pid, 'nhlId': nhl_id, 'nhlGames': len(games),
            'historicalGP': sum(r.get('gp', 0) for r in historical),
            'liveGP': sum(r.get('gp', 0) for r in provisional),
            'calendarEligibleGP': sum(len(v) for v in by_period.values()),
            'outsideCalendar': outside, 'periodDetails': details
        }, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()

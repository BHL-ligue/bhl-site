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
        # Match games to BHL periods by actual UTC puck-drop time, not by
        # gameDate. A Monday game can otherwise be counted in two periods.
        schedule = {}
        for p in periods:
            begin = dt.datetime.fromisoformat(p['start']).astimezone(dt.timezone.utc)
            finish = dt.datetime.fromisoformat(p['end']).astimezone(dt.timezone.utc)
            for offset in range((finish.date() - begin.date()).days + 2):
                date = (begin.date() + dt.timedelta(days=offset)).isoformat()
                if date not in schedule:
                    schedule[date] = fetch('https://api-web.nhle.com/v1/schedule/' + date)
        scheduled = {}
        for response in schedule.values():
            for day in response.get('gameWeek', []):
                for game in day.get('games', []):
                    if game.get('gameType') == 2 and game.get('id') and game.get('startTimeUTC'):
                        scheduled[str(game['id'])] = dt.datetime.fromisoformat(
                            game['startTimeUTC'].replace('Z', '+00:00'))
        by_period = collections.defaultdict(list)
        outside = []
        for game in games:
            day = game.get('gameDate')
            start_time = scheduled.get(str(game.get('gameId')))
            matched = [p['number'] for p in periods
                       if start_time is not None
                       and dt.datetime.fromisoformat(p['start']).astimezone(dt.timezone.utc)
                       <= start_time <= dt.datetime.fromisoformat(p['end']).astimezone(dt.timezone.utc)]
            if matched:
                for n in matched:
                    by_period[n].append({'date': day, 'gameId': game.get('gameId')})
            else:
                outside.append({'date': day, 'gameId': game.get('gameId'), 'scheduledStartUTC': start_time.isoformat() if start_time else None})
        historical = [r for r in starts if r.get('season') == '2026-27' and r.get('id') == pid]
        published = {int(r['period']): r.get('gp', 0) for r in historical}
        provisional = [r for r in live.get('players', []) if r.get('id') == pid]
        current_period = int(live.get('period') or 0)
        live_gp = sum(int(r.get('gp') or 0) for r in provisional)
        # Current-period data are provisional; do not mistake an absent
        # historical period (such as period 10) for zero NHL games.
        duplicated = {str(g['gameId']): sorted({n for n, entries in by_period.items()
                       for entry in entries if str(entry['gameId']) == str(g['gameId'])})
                      for g in games}
        duplicated = {gid: periods for gid, periods in duplicated.items() if len(periods) > 1}
        details = []
        for p in periods:
            n = p['number']
            expected = by_period.get(n, [])
            actual = published.get(n)
            if actual is None and n == current_period:
                actual = live_gp
                source = 'current_period_provisional'
            else:
                source = 'historical' if actual is not None else 'missing_period'
            details.append({'period': n, 'start': p['start'], 'end': p['end'],
                            'calendarGames': len(expected), 'publishedGP': actual,
                            'source': source,
                            'difference': None if actual is None else len(expected) - actual,
                            'gameIds': expected,
                            'status': 'not_published' if actual is None else
                                      'mismatch' if len(expected) != actual else 'match'})
        print('BHL_GAME_AUDIT', json.dumps({
            'fantraxId': pid, 'nhlId': nhl_id, 'nhlGames': len(games),
            'historicalGP': sum(r.get('gp', 0) for r in historical),
            'liveGP': sum(r.get('gp', 0) for r in provisional),
            'calendarEligibleGP': sum(len(v) for v in by_period.values()),
            'outsideCalendar': outside, 'duplicateGameAssignments': duplicated,
            'missingHistoricalPeriods': [d['period'] for d in details if d['source'] == 'missing_period'],
            'periodDetails': details
        }, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()

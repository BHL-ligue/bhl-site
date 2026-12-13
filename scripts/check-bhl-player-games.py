"""Diagnostic NHL game logs versus BHL lineup periods (no published data changes)."""
import json
import urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
PLAYERS={'02un4':8478402,'04lc0':8480803}
def fetch(url):
 req=urllib.request.Request(url,headers={'User-Agent':'BHL-Stats/1.0','Accept':'application/json'})
 with urllib.request.urlopen(req,timeout=35) as response:return json.load(response)
def main():
 archive=json.loads((ROOT/'data/ownership/2026-27.json').read_text())
 starts=json.loads((ROOT/'data/production/starts.json').read_text())['rows']
 live=json.loads((ROOT/'data/production/current-period.json').read_text())
 for pid,nhl_id in PLAYERS.items():
  spans=archive['lineups'].get(pid,[])
  periods=[p for p in archive['periods'] if any(s[0]<=p['number']<=s[1] and s[3]=='ACTIVE' for s in spans)]
  games=fetch(f'https://api-web.nhle.com/v1/player/{nhl_id}/game-log/20262027/2').get('gameLog',[])
  eligible=[];outside=[]
  for game in games:
   day=game.get('gameDate')
   matches=[p['number'] for p in periods if p['start'][:10]<=day<=p['end'][:10]]
   (eligible if matches else outside).append({'date':day,'gameId':game.get('gameId'),'periods':matches})
  historical=[r for r in starts if r.get('season')=='2026-27' and r.get('id')==pid]
  provisional=[r for r in live.get('players',[]) if r.get('id')==pid]
  print('BHL_GAME_AUDIT',json.dumps({'fantraxId':pid,'nhlId':nhl_id,'nhlGames':len(games),
    'bhlPeriods':[p['number'] for p in periods],
    'historicalGP':sum(r.get('gp',0) for r in historical),
    'liveGP':sum(r.get('gp',0) for r in provisional),
    'calendarEligibleGP':len(eligible),'outsideCalendar':outside,
    'calendarEligibleGames':eligible},ensure_ascii=False),flush=True)
if __name__=='__main__':main()

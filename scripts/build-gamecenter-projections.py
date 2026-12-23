"""Read-only inputs; publish only data/gamecenter/projections.json.
Archived NHL boxscores + play-by-play (SportsDataverse), Fantrax active roster.
All projections are estimates; never write production/ or historical data.
"""
import argparse, datetime as dt, json, tempfile, urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo
import numpy as np
import pandas as pd
ROOT=Path(__file__).resolve().parents[1]
BASE='https://github.com/sportsdataverse/sportsdataverse-data/releases/download/'
TZ=ZoneInfo('America/Toronto')
N=3000
WEIGHTS=(.30,.50,.20)

def fetch(cache, name, url):
    file=cache/name
    if not file.exists():
        with urllib.request.urlopen(url,timeout=90) as r: file.write_bytes(r.read())
    return file

def load_games(cache,year):
    b=pd.read_parquet(fetch(cache,f'box{year}',BASE+f'nhl_player_boxscores/player_box_{year}.parquet'))
    pb=pd.read_parquet(fetch(cache,f'pbp{year}',BASE+f'source_nhl_pbp/play_by_play_{year}.parquet'),columns=['source_game_id','typeDescKey','periodDescriptor.periodType','details.winningPlayerId','details.scoringPlayerId','details.assist1PlayerId','details.assist2PlayerId'])
    pb['game_id']=pb.source_game_id.astype(int)
    reg=b[(b.game_id//10000)%100==2].copy()
    good=set(pb.loc[pb.typeDescKey=='faceoff','game_id'])
    missing=set(reg.game_id)-good
    # Don't treat incomplete play-by-play as zero faceoffs or a missed NHL appearance.
    reg=reg[reg.game_id.isin(good)&reg.toi.notna()&~reg.toi.isin(['00:00','0:00'])].copy()
    reg['goalie']=reg.position.isna()
    reg['base']=reg.goals*3+reg.assists*2.5+reg.shots_on_goal*.3+reg.hits*.1+reg.blocked_shots*.2+reg.takeaways*.1
    def count(rows,key,name):
        a=rows.groupby(['game_id',key]).size();a.index.names=['game_id','player_id']; return a.rename(name)
    reg=reg.join(count(pb[pb.typeDescKey=='faceoff'],'details.winningPlayerId','fow'),on=['game_id','player_id']);reg.fow=reg.fow.fillna(0)
    goals=pb[(pb.typeDescKey=='goal')&(pb['periodDescriptor.periodType']!='SO')]
    for k,n in [('details.scoringPlayerId','gg'),('details.assist1PlayerId','ga1'),('details.assist2PlayerId','ga2')]:
        reg=reg.join(count(goals,k,n),on=['game_id','player_id']);reg[n]=reg[n].fillna(0)
    g=reg.goalie
    reg.loc[g,'base']=4*(reg.decision=='W').astype(int)-reg.goals_against+.2*reg.saves+4*((reg.goals_against==0)&(reg.saves>0)&(reg.decision=='W')).astype(int)+3*reg.gg+2.5*(reg.ga1+reg.ga2)
    reg['year']=year
    if reg.base.isna().any() or reg.duplicated(['game_id','player_id']).any():raise ValueError('Incomplete or duplicate NHL player game')
    return reg[['player_id','game_id','game_date','team_abbrev','goalie','starter','position','base','fow','year']],missing

def rate_for(h,year,position,league_mean):
    points=h.base.to_numpy()+(.05*h.fow.to_numpy() if position=='C' else 0)
    season=points[h.year.to_numpy()==year]
    if not len(points):return float(league_mean),np.array([league_mean]),'position',0,0
    avg=points.mean();current=season.mean() if len(season) else avg
    recent=points[-20:].mean(); rate=.3*current+.5*recent+.2*avg
    # Small samples: shrink toward the positional prior instead of exaggerating a rookie's form.
    if len(points)<20:rate=(len(points)*rate+(20-len(points))*league_mean)/20
    sample=points[-60:];return float(rate),sample,'standard' if len(points)>=20 and len(season) else 'historique limité',len(season),len(points)

def availability(box, schedule, final_ids):
    """Use actual boxscore appearances independently of scoring/PBP coverage."""
    box=box[box.game_id.isin(final_ids)].copy()
    box=box[box.toi.notna() & ~box.toi.isin(['00:00','0:00'])].copy()
    box['goalie']=box.position.isna()
    counts=box.groupby(['team_abbrev','game_id']).goalie.agg(['size','sum'])
    # An incomplete team box must never count as a missed appearance.
    verified=counts[(counts['size']-counts['sum']>=16)&(counts['sum']>=1)].index
    appearances={}
    for (club,gid),rows in box.groupby(['team_abbrev','game_id']):
        if (club,gid) in verified:
            appearances.setdefault(club,{})[gid]=(set(rows.player_id),set(rows.loc[rows.starter.eq(True),'player_id']))
    recent={}
    for club,by_game in appearances.items():
        ordered=schedule[schedule.game_id.isin(by_game)].sort_values('at').tail(10).game_id
        recent[club]=[by_game[gid] for gid in ordered]
    return recent

def participation(recent,nid,pos):
    if not recent:return None,'participation inconnue'
    if pos=='G':
        return sum(nid in starts for _,starts in recent)/len(recent),'départs récents'
    if nid in recent[-1][0]:
        # A documented return resets the absence penalty immediately.
        return 1.0,('retour au jeu' if len(recent)>1 and nid not in recent[-2][0] else 'présumé en jeu')
    window=recent[-5:]
    return sum(nid in played for played,_ in window)/len(window),'participation incertaine'

def main(cache, now):
    snap=json.loads((ROOT/'data/fantrax.json').read_text()); identities=json.loads((ROOT/'data/player-identity-map.json').read_text())['players']
    year=int(snap['season'])+1; period=int(snap['scoringPeriod'])
    if period!=snap['rosterPeriod']:raise ValueError('Roster period mismatch')
    begin=dt.datetime.fromisoformat(snap['periodDates']['startDate']).astimezone(TZ).date()
    end=dt.datetime.fromisoformat(snap['periodDates']['endDate']).astimezone(TZ).date()-dt.timedelta(days=1)
    if not begin<=now.astimezone(TZ).date()<=end:raise ValueError('Fantrax period is stale')
    games=[];missing=set()
    for y in range(year-2,year+1):
        g,m=load_games(cache,y);games.append(g);missing.update(m)
    games=pd.concat(games,ignore_index=True).sort_values(['game_date','game_id'])
    # Future results never used, including test runs with --as-of.
    today=now.astimezone(TZ).date().isoformat();games=games[games.game_date<=today]
    schedule=pd.read_parquet(fetch(cache,f'schedule{year}',BASE+f'nhl_schedules/nhl_schedule_{year}.parquet'))
    schedule=schedule[(schedule.game_id//10000)%100==2].copy();schedule['at']=pd.to_datetime(schedule.game_time,utc=True)
    if schedule.game_id.duplicated().any() or schedule.game_date.max()<end.isoformat():raise ValueError('Incomplete NHL schedule')
    # Only final games can contribute to historical rates, even if a box exists during play.
    final_ids=set(schedule.loc[(schedule.game_state.isin(['OFF','FINAL']))&(schedule['at']<now),'game_id'])
    games=games[(games.year<year)|games.game_id.isin(final_ids)]
    past=games[games.year==year];covered=set(past.game_id)
    if not len(past) or (now.astimezone(TZ).date()-dt.date.fromisoformat(past.game_date.max())).days>4:raise ValueError('Game reports stale')
    future=schedule[schedule.game_date.between(begin.isoformat(),end.isoformat()) & schedule.game_state.isin(['FUT','PRE']) & (schedule['at']>now)]
    unresolved=schedule[schedule.game_date.between(begin.isoformat(),end.isoformat()) & ~schedule.game_state.isin(['OFF','FINAL','FUT','PRE'])]
    # Past scheduled games without a final status are ambiguous; no projections for affected teams.
    unresolved=pd.concat([unresolved,schedule[schedule.game_date.between(begin.isoformat(),end.isoformat())&schedule.game_state.isin(['FUT','PRE'])&(schedule['at']<=now)]])
    club_games={}
    rawbox=pd.read_parquet(fetch(cache,f'box{year}',BASE+f'nhl_player_boxscores/player_box_{year}.parquet'),columns=['game_id','team_abbrev','player_id','position','toi','starter'])
    club_past=availability(rawbox,schedule,final_ids)
    for club in set(schedule.home_team_abbr)|set(schedule.away_team_abbr):
        club_games[club]=future[(future.home_team_abbr==club)|(future.away_team_abbr==club)].sort_values('at')
    by={int(i):v for i,v in games.groupby('player_id')};empty=games.iloc[:0]
    position_map={'LW':'L','RW':'R','C':'C','D':'D'}
    priors={pos:float((games.loc[games.position==p,'base']+(.05*games.loc[games.position==p,'fow'] if pos=='C' else 0)).mean()) for pos,p in position_map.items()};priors['G']=float(games.loc[games.goalie,'base'].mean())
    rng=np.random.default_rng(20261223+period); teams={};draws={}; goalie_draws={};player_rows={}
    for t in snap['teams']:
        tid=t['id'];draws[tid]=np.zeros(N); rows=[];teams[tid]=rows
        for player in t['players']:
            if player['status']!='ACTIVE':continue
            fid=player['id'];pos=player['position'];ident=identities.get(fid,{});nid=ident.get('nhlId') if ident.get('status')=='confirmed' else None;h=by.get(nid,empty)
            last=h[h.year==year].tail(1);club=(last.team_abbrev.iloc[0] if len(last) else ident.get('nhlTeam'))
            if club not in club_games:club=None
            rate,samples,quality,sg,hg=rate_for(h,year,pos,priors[pos]);
            # Unknown NHL affiliation is not the same as no scheduled games.
            if not club or not nid:rows.append({'id':fid,'position':pos,'rate':None,'games':None,'expectedGames':None,'remaining':None,'quality':'identité ou club non confirmé','dates':[]});continue
            prob,availability_status=participation(club_past.get(club,[]),nid,pos)
            # Expected availability is not a confirmation of future NHL lineup or health.
            if prob is None:rows.append({'id':fid,'position':pos,'rate':round(rate,3),'games':None,'expectedGames':None,'remaining':None,'quality':'participation inconnue','dates':[]});continue
            sched=club_games[club];dates=[{'at':r['at'].isoformat(),'opponent':r.away_team_abbr if r.home_team_abbr==club else r.home_team_abbr} for _,r in sched.iterrows()]
            blocked=bool(((unresolved.home_team_abbr==club)|(unresolved.away_team_abbr==club)).any())
            row={'id':fid,'position':pos,'nhlTeam':club,'rate':round(rate,3),'games':len(sched),'expectedGames':round(len(sched)*prob,3),'probability':round(prob,3),'availability':availability_status,'remaining':round(rate*len(sched)*prob,3),'quality':quality,'seasonGP':sg,'historyGP':hg,'dates':dates,'inProgress':blocked};rows.append(row)
            residual=samples-samples.mean();player_rows[fid]=(tid,row,rate,residual)
            for _,game in sched.iterrows():
                vals=rate+rng.choice(residual,size=N,replace=True)
                if pos=='G':goalie_draws.setdefault((club,int(game.game_id)),[]).append((tid,prob,vals))
                else:draws[tid]+=vals*(rng.random(N)<prob)
    # Mutually exclusive goalie starts on the same NHL team and game.
    for group in goalie_draws.values():
        total=sum(p for _,p,_ in group);u=rng.random(N);low=0
        for tid,prob,vals in group:
            high=low+prob/max(1,total);draws[tid]+=vals*((u>=low)&(u<high));low=high
    result_teams={}
    for tid,rows in teams.items():
        complete=all(r['remaining'] is not None for r in rows) and not any(r.get('inProgress') for r in rows)
        result_teams[tid]={'players':rows,'complete':complete,'remaining':round(sum(r['remaining'] for r in rows),2) if complete else None,'games':sum(r['games'] for r in rows) if all(r['games'] is not None for r in rows) else None,'expectedGames':round(sum(r['expectedGames'] for r in rows),2) if complete else None}
    matchups={}
    for m in snap['matchups']:
        a,b=m['away']['teamId'],m['home']['teamId'];key='|'.join(sorted([a,b]));
        if key in matchups or not(result_teams[a]['complete'] and result_teams[b]['complete']):continue
        first,second=sorted([a,b]);diff=draws[first]-draws[second]; bins,counts=np.unique(np.rint(diff*2).astype(int),return_counts=True)
        matchups[key]={'first':first,'histogram':[[int(k),int(v)] for k,v in zip(bins,counts)]}
    # Display only while the roster and schedule snapshot are current; no past projection edits.
    result={'schemaVersion':1,'availabilityVersion':2,'season':year-1,'period':period,'generatedAt':now.isoformat(),'periodEnd':dt.datetime.combine(end+dt.timedelta(days=1),dt.time.min,TZ).isoformat(),'rosterUpdatedAt':snap['updatedAt'],'historyThrough':past.game_date.max(),'missingGameReports':len(missing),'validUntil':min([now+dt.timedelta(hours=3)]+[r.to_pydatetime() for r in future['at']]).isoformat(),'samples':N,'teams':result_teams,'matchups':matchups,'source':'NHL archived boxscore, play-by-play and schedule (SportsDataverse); Fantrax starter roster'}
    target=ROOT/'data/gamecenter/projections.json'; temp=target.with_suffix('.tmp');temp.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n');temp.replace(target)
    print('Projection',period,'players',sum(len(r) for r in teams.values()),'complete teams',sum(t['complete'] for t in result_teams.values()),'matchups',len(matchups),'history through',result['historyThrough'],'missing',len(missing))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--cache',type=Path);parser.add_argument('--as-of');args=parser.parse_args(); now=dt.datetime.fromisoformat(args.as_of) if args.as_of else dt.datetime.now(dt.timezone.utc)
    if args.cache: main(args.cache,now)
    else:
        with tempfile.TemporaryDirectory() as tmp:main(Path(tmp),now)

// Data helpers shared by the page and tests. Never infer a missing score.
export const finite=v=>typeof v==='number'&&Number.isFinite(v);
export const pairKey=m=>[m.away.teamId,m.home.teamId].sort().join('|');
export const gameKey=m=>[m.away.teamId,m.home.teamId].join('|');
export function periodList(s){
 const list=new Map((s.schedule||[]).filter(p=>Number.isInteger(p.period)).map(p=>[p.period,p]));
 if(Number.isInteger(s.scoringPeriod)){
  const p=list.get(s.scoringPeriod)||{period:s.scoringPeriod,startDate:s.periodDates?.startDate,endDate:s.periodDates?.endDate};
  list.set(s.scoringPeriod,{...p,matchups:s.matchups?.length?s.matchups:p.matchups||[]});
 }
 return [...list.values()].sort((a,b)=>a.period-b.period);
}
export function matchGroups(matchups,teamCount){
 const size=teamCount/2;
 if(!Number.isInteger(size)||!size||!matchups.length||matchups.length%size)return [matchups];
 const groups=[];
 for(let i=0;i<matchups.length;i+=size){
  const batch=matchups.slice(i,i+size),ids=new Set(batch.flatMap(m=>[m.away.teamId,m.home.teamId]));
  if(ids.size!==teamCount)return [matchups];
  groups.push(batch);
 }
 return groups;
}
export function statusFor(period,snapshot){
 if(period>snapshot.scoringPeriod)return 'À venir';
 if(period<snapshot.scoringPeriod)return 'Terminé';
 return 'En cours';
}
export const groupOf=position=>position==='G'?'goalie':position==='D'?'defense':'forward';
export function currentRows(snapshot,production,period,team){
 if(period!==snapshot.rosterPeriod)return [];
 const valid=production?.period===period;
 const stats=new Map((valid?production.players:[]).filter(p=>p.team===team.name).map(p=>[p.id,p]));
 return (team.players||[]).filter(p=>p.status==='ACTIVE').map(p=>{
  const row=stats.get(p.id);
  return {id:p.id,name:p.name,position:p.position,positionGroup:row?.positionGroup||groupOf(p.position),fpts:row?.fpts??null,gp:row?.gp??null,stats:row?.stats??null};
 });
}
export function historicalRows(archive,season,period,team){
 return (archive?.rows||[]).filter(r=>r.season===season&&r.phase==='regular'&&r.period===period&&r.team===team).map(r=>({...r,positionGroup:groupOf(r.position)}));
}
export function meetings(periods,match,excludePeriod,currentPeriod){
 return periods.filter(p=>p.period<currentPeriod&&p.period!==excludePeriod).flatMap(p=>(p.matchups||[]).filter(m=>pairKey(m)===pairKey(match)&&finite(m.away.score)&&finite(m.home.score)).map(m=>({...m,period:p.period}))).sort((a,b)=>b.period-a.period);
}
export function scoreSeries(history,match,period){
 if(history?.period!==period)return [];
 return (history.samples||[]).map(s=>({at:s.at,a:s.scores?.[match.away.teamId],b:s.scores?.[match.home.teamId]})).filter(s=>finite(s.a)&&finite(s.b)&&Number.isFinite(Date.parse(s.at))).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}


// One chronological series: official samples outside the daily coverage only,
// and the official final result at the last day of a completed period.
export function chartSeries(official,daily,final=null,complete=false){
 const clean=(rows,source)=>rows.map(p=>({...p,source})).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 let points=clean(official,'official'),days=clean(daily,'daily');
 if(days.length){
  const first=Date.parse(days[0].at),last=Date.parse(days.at(-1).at);
  const before=points.filter(p=>Date.parse(p.at)<first);
  const after=points.filter(p=>Date.parse(p.at)>last);
  points=[...before,...days,...(!complete&&after.length?[after.at(-1)]:[])];
 }
 if(final&&points.length){
  // The final result belongs to the end of the period, not a timestamped
  // Fantrax sample. Do not display the provisional and official final twice.
  const last=points.at(-1);
  const at=!(days.length&&complete)&&Date.parse(final.at)>Date.parse(last.at)?final.at:last.at;
  const point={at,a:final.a,b:final.b,source:'final'};
  if(at===last.at)points[points.length-1]=point;
  else points.push(point);
 }
 return points;
}

export const lineupColumns = group => group==='goalie' ?
 [['W','V','Victoires'],['GA','BA','Buts accordés'],['SV','ARR','Arrêts'],['SHO','BL','Blanchissages']] :
 [['G','B','Buts'],['A','A','Passes'],['PTS','PTS','Points LNH (buts et passes)'],['SOG','TIR','Tirs au but'],['Hit','ME','Mises en échec'],['Blk','TB','Tirs bloqués'],['Tk','RP','Rondelles récupérées (takeaways)'],['FOW','MJG','Mises en jeu gagnées']];
export function lineupValue(row,key){
 if(key==='PTS')return finite(row.stats?.G)&&finite(row.stats?.A)?row.stats.G+row.stats.A:null;
 const v=row.stats?.[key];return finite(v)?v:null;
}

// Per-game production is meaningful only when a positive GP count is known.
export function fpPerGame(row){return finite(row?.fpts)&&finite(row?.gp)&&row.gp>0?row.fpts/row.gp:null;}


// Franchise aliases maintained consistently with the BHL team pages.
// Names from the historical season remain visible in the detailed records.
const franchiseNames={
 ANA:['Anaheim','Anaheim Mighty Ducks'],ATL:['Atlanta','Atlanta Thrashers'],
 BOS:['Boston','Boston Bruins','Cleveland','Cleveland Barons'],
 CAL:['Californie','California','California Golden Seals'],
 CHI:['Chicago','Chicago Blackhawks'],COL:['Colorado','Colorado Avalanche','Winnipeg','Winnipeg Jets'],
 DET:['Detroit','Detroit Red Wings','Detroit Cougars'],FLA:['Floride','Florida','Florida Panthers','Vegas','Vegas Golden Knights'],
 HAR:['Hartford','Hartford Whalers'],MIN:['Minnesota','Minnesota North Stars'],
 MTL:['Montréal','Montréal Canadiens','Montréal Maroons'],NSH:['Nashville','Nashville Predators'],
 NYR:['New York','New York Rangers'],OTT:['Ottawa','Ottawa Senators','Edmonton','Edmonton Oilers'],
 QUE:['Québec','Québec Nordiques'],TOR:['Toronto','Toronto Maple Leafs']
};
const normalizeFranchise=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const franchiseMap=new Map(Object.entries(franchiseNames).flatMap(([code,names])=>names.map(n=>[normalizeFranchise(n),code])));
export const franchiseKey=name=>franchiseMap.get(normalizeFranchise(name))||null;
export const franchiseAliases=name=>(franchiseNames[franchiseKey(name)]||[]).filter(n=>n.includes(' '));
export function historicalMeetings(periods,match,currentPeriod,currentSeason,playoffs,regularArchive){
 const aId=franchiseKey(match.away.teamName),bId=franchiseKey(match.home.teamName);
 if(!aId||!bId||aId===bId)return [];
 const result=new Map(),conflicts=new Set();
 function add(season,period,phase,round,one,two,winner=null){
  if(!/^\d{4}-\d{2}$/.test(season)||!Number.isInteger(period)||!finite(one?.score)||!finite(two?.score))return;
  const oneKey=franchiseKey(one.name),twoKey=franchiseKey(two.name);
  if(!((oneKey===aId&&twoKey===bId)||(oneKey===bId&&twoKey===aId)))return;
  const [a,b]=oneKey===aId?[one,two]:[two,one],diff=Math.round(Math.abs(a.score-b.score)*100)/100;
  const winning=winner===a.id?'a':winner===b.id?'b':a.score>b.score?'a':b.score>a.score?'b':null;
  const key=[season,period,phase,aId,bId].join('|');
  const row={season,period,phase,round,a,b,diff,winner:winning};
  const prev=result.get(key);
  if(prev&&(prev.a.score!==a.score||prev.b.score!==b.score||prev.winner!==winning)){conflicts.add(key);result.delete(key);return}
  if(!conflicts.has(key))result.set(key,row);
 }
 for(const p of periods||[])if(p.period<currentPeriod){
  for(const g of p.matchups||[])add(currentSeason,p.period,'regular',null,{id:g.away.teamId,name:g.away.teamName,score:g.away.score},{id:g.home.teamId,name:g.home.teamName,score:g.home.score});
 }
 for(const s of regularArchive?.seasons||[]){
  if(s.season>=currentSeason)continue;
  for(const p of s.periods||[])for(const g of p.matchups||[])add(s.season,p.period,'regular',null,{id:g.away.teamId,name:g.away.teamName,score:g.away.score},{id:g.home.teamId,name:g.home.teamName,score:g.home.score},g.winner??null);
 }
 for(const s of playoffs?.seasons||[])for(const r of s.rounds||[]){
  if(r.interrupted)continue;
  for(const g of r.matches||[])if(g.teams?.length===2)add(s.season,r.period,'playoff',r.number,g.teams[0],g.teams[1],g.winner);
 }
 return [...result.values()].sort((a,b)=>b.season.localeCompare(a.season)||b.period-a.period);
}
export function closestMeetings(list){return [...list].sort((a,b)=>a.diff-b.diff||b.season.localeCompare(a.season)||b.period-a.period).slice(0,5)}
export function meetingRecord(list){
 let wins=0,losses=0,ties=0,aPoints=0,bPoints=0;
 for(const m of list){if(m.winner==='a')wins++;else if(m.winner==='b')losses++;else ties++;aPoints+=m.a.score;bPoints+=m.b.score}
 return {wins,losses,ties,games:list.length,aAvg:list.length?aPoints/list.length:null,bAvg:list.length?bPoints/list.length:null};
}

/** Descriptive rivalry metrics for documented completed games only. Ties
 * break winning streaks, and a missing matchup never becomes a zero score. */
export function rivalryStats(games,closeThreshold=5){
 const list=[...games].sort((a,b)=>b.season.localeCompare(a.season)||b.period-a.period||(a.phase===b.phase?0:a.phase==='playoff'?-1:1));
 const phases={regular:meetingRecord(list.filter(g=>g.phase==='regular')),playoff:meetingRecord(list.filter(g=>g.phase==='playoff'))};
 const bySeason=new Map(),longest={a:0,b:0};
 let streakSide=null,streakLength=0;
 for(const g of [...list].reverse()){
  if(g.winner==='a'||g.winner==='b'){
   streakLength=g.winner===streakSide?streakLength+1:1;streakSide=g.winner;
   longest[streakSide]=Math.max(longest[streakSide],streakLength);
  }else{streakSide=null;streakLength=0}
 }
 for(const g of list){if(!bySeason.has(g.season))bySeason.set(g.season,[]);bySeason.get(g.season).push(g)}
 const maxWin=side=>list.filter(g=>g.winner===side).sort((a,b)=>b.diff-a.diff)[0]||null;
 return {record:meetingRecord(list),phases,closeThreshold,closeCount:list.filter(g=>g.diff<=closeThreshold).length,
  avgDiff:list.length?list.reduce((n,g)=>n+g.diff,0)/list.length:null,
  currentStreak:{side:streakSide,count:streakLength},longest,largest:{a:maxWin('a'),b:maxWin('b')},
  recent:list.slice(0,5),closest:closestMeetings(list),playoffs:list.filter(g=>g.phase==='playoff'),
  finals:list.filter(g=>g.phase==='playoff'&&g.round===3).length,
  seasons:[...bySeason].map(([season,rows])=>({season,...meetingRecord(rows)}))};
}

export function parseFranchiseRecord(payload,opponent){
 if(!payload?.ok||!Array.isArray(payload.data?.rows))return null;
 const target=franchiseKey(opponent);
 if(!target)return null;
 const row=payload.data.rows.find(r=>franchiseKey(r[2])===target);
 if(!row||[row[3],row[4],row[6]].some(v=>v==null||String(v).trim()===''))return null;
 const [wins,losses,games]=[row[3],row[4],row[6]].map(Number);
 if(![wins,losses,games].every(v=>Number.isInteger(v)&&v>=0)||wins+losses>games)return null;
 return {wins,losses,games,ties:games-wins-losses};
}

// Use only a confirmed NHL ID; a missing club must not prevent a portrait.
export function portraitSources(identity,season,projectedClub){
 const id=Number(identity?.nhlId),year=Number(season);
 if(identity?.status!=='confirmed'||!Number.isSafeInteger(id)||id<=0||!Number.isInteger(year)||year<2000)return null;
 const clubs=[...new Set([projectedClub,identity.nhlTeam].map(v=>String(v||'').toUpperCase()).filter(v=>/^[A-Z]{2,3}$/.test(v)&&v!=='NHL'))];
 const url=(y,team)=>'https://assets.nhle.com/mugs/nhl/'+y+String(y+1)+'/'+team+'/'+id+'.png';
 return {id,primary:clubs.map(c=>url(year,c)),fallback:[...new Set([year,year-1,year-2].flatMap(y=>[...clubs.map(c=>url(y,c)),url(y,'NHL')]))]};
}

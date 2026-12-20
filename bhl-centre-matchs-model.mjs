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

export const lineupColumns = group => group==='goalie' ?
 [['W','V','Victoires'],['GA','BA','Buts accordés'],['SV','ARR','Arrêts'],['SHO','BL','Blanchissages']] :
 [['G','B','Buts'],['A','A','Passes'],['PTS','PTS','Points LNH (buts et passes)'],['SOG','TIR','Tirs au but'],['Hit','ME','Mises en échec'],['Blk','TB','Tirs bloqués'],['Tk','RP','Rondelles récupérées (takeaways)'],['FOW','MJG','Mises en jeu gagnées']];
export function lineupValue(row,key){
 if(key==='PTS')return finite(row.stats?.G)&&finite(row.stats?.A)?row.stats.G+row.stats.A:null;
 const v=row.stats?.[key];return finite(v)?v:null;
}

// Per-game production is meaningful only when a positive GP count is known.
export function fpPerGame(row){return finite(row?.fpts)&&finite(row?.gp)&&row.gp>0?row.fpts/row.gp:null;}

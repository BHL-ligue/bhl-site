// Read-only projections, separate from the official Fantrax results.
const number=v=>typeof v==='number'&&Number.isFinite(v);
export function projectionFor(snapshot,match,data,now=Date.now()){
 if(!data||data.schemaVersion!==1||data.season!==snapshot.season||data.period!==snapshot.scoringPeriod||snapshot.rosterPeriod!==data.period)return null;
 if(!Number.isFinite(Date.parse(data.validUntil))||now>=Date.parse(data.validUntil)||now<Date.parse(data.generatedAt)-5*60000)return null;
 // Refuse to add pre-game points to a score snapshot taken before a completed NHL game.
 if(!Number.isFinite(Date.parse(snapshot.updatedAt))||now-Date.parse(snapshot.updatedAt)>90*60000)return null;
 const teams=[match.away,match.home];const rows=teams.map(t=>data.teams?.[t.teamId]);
 if(rows.some(r=>!r||!Array.isArray(r.players)))return null;
 for(let i=0;i<2;i++){
  const roster=snapshot.teams.find(t=>t.id===teams[i].teamId)?.players?.filter(p=>p.status==='ACTIVE');
  const stored=rows[i].players;
  if(!roster||roster.length!==stored.length||roster.some(p=>!stored.some(r=>r.id===p.id&&r.position===p.position)))return null;
 }
 const finals=rows.map((r,i)=>r.complete&&number(r.remaining)&&number(teams[i].score)?teams[i].score+r.remaining:null);
 let odds=null;
 const hist=data.matchups?.[teams.map(t=>t.teamId).sort().join('|')];
 if(finals.every(number)&&hist&&Array.isArray(hist.histogram)){
  const sign=hist.first===teams[0].teamId?1:-1;const lead=teams[0].score-teams[1].score;let win=0,loss=0,tie=0;
  for(const [v,n] of hist.histogram){if(!number(v)||!number(n)||n<0)continue;const d=lead+sign*v/2;if(Math.abs(d)<.000001)tie+=n;else if(d>0)win+=n;else loss+=n}
  const total=win+loss+tie;if(total>0)odds=[(win+tie/2)/total,(loss+tie/2)/total];
 }
 return {rows,finals,odds,generatedAt:data.generatedAt,historyThrough:data.historyThrough,periodEnd:data.periodEnd,missingGameReports:data.missingGameReports,samples:data.samples};
}

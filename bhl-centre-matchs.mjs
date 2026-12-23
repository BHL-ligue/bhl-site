import {projectionFor} from './bhl-gamecenter-projections.mjs?v=1';
import {finite,gameKey,periodList,matchGroups,statusFor,currentRows,historicalRows,historicalMeetings,closestMeetings,meetingRecord,rivalryStats,franchiseKey,franchiseAliases,parseFranchiseRecord,scoreSeries,chartSeries,portraitSources,lineupColumns,lineupValue,fpPerGame} from './bhl-centre-matchs-model.mjs?v=10';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>finite(v)?v.toLocaleString('fr-CA',{maximumFractionDigits:2}):'—';
const key=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const CLUBS={
 'anaheim mighty ducks':['Anaheim','anaheim-mightyducks.png','#532a44','#173c4b'],
 'atlanta thrashers':['Atlanta','atlanta-thrashers.png','#5c88da','#172c4b'],
 'boston bruins':['Boston','boston-bruins.png','#ffb81c','#171717'],
 'california golden seals':['Californie','california-goldenseals.png','#007f00','#665010'],
 'chicago blackhawks':['Chicago','chicago-blackhawks.png','#cf0a2c','#171717'],
 'colorado avalanche':['Colorado','colorado-avalanche.png','#6f263d','#236192'],
 'detroit red wings':['Detroit','detroit-redwings.png','#ce1126','#881426'],
 'florida panthers':['Floride','florida-panthers.png','#c8102e','#041e42'],
 'hartford whalers':['Hartford','hartford-whalers.png','#046a38','#12418d'],
 'minnesota north stars':['Minnesota','minnesota-northstars.png','#009639','#65511b'],
 'montreal canadiens':['Montréal','montreal-canadiens.png','#af1e2d','#192f6b'],
 'nashville predators':['Nashville','nashville-predators.png','#ffb81c','#041e42'],
 'new york rangers':['New York','newyork-rangers.png','#0038a8','#ce1126'],
 'ottawa senators':['Ottawa','ottawa-senators.png','#da1a32','#181818'],
 'quebec nordiques':['Québec','quebec-nordiques.png','#005eb8','#173c68'],
 'toronto maple leafs':['Toronto','toronto-mapleleafs.png','#00205b','#092347'],
 'cleveland barons':['Cleveland','cleveland-barons.png','#b5a36a','#282519'],
 'edmonton oilers':['Edmonton','edmonton-oilers.png','#ff4c00','#003266'],
 'detroit cougars':['Detroit','detroit-cougars.png','#ce1126','#881426'],
 'winnipeg jets':['Winnipeg','winnipeg-jets.png','#041e42','#566b80'],
 'vegas golden knights':['Vegas','vegas-golden-knights.png','#b4975a','#333f48'],
 'montreal maroons':['Montréal','montreal-maroons.png','#6d1f2a','#292429']
};
const club=n=>CLUBS[key(n)]||[n,'BHLlogo.png','#667382','#172c45'];
const style=n=>'--club:'+club(n)[2]+';--secondary:'+club(n)[3];
const heroLogo=n=>key(n)==='toronto maple leafs'?'toronto-maple-leafs-white.png':club(n)[1];
const logo=(n,darkBanner=false)=>'<img class="gc-logo" src="logos/'+(darkBanner?heroLogo(n):club(n)[1])+'" alt="" loading="lazy">';
const statusClass=s=>s==='En cours'?'live':s==='Terminé'?'final':'upcoming';
const statusLabel=s=>'<span class="gc-status gc-status-'+statusClass(s)+'"><i aria-hidden="true"></i>'+esc(s)+'</span>';
const teamHeading=t=>'<div class="gc-team-heading" style="'+style(t.teamName)+'">'+logo(t.teamName)+'<h2>'+esc(t.teamName)+'</h2></div>';
function playerPhoto(r){
 const initials=String(r.name||'').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('');
 return '<div class="gc-star-photo" style="'+style(r.team)+'"><span class="gc-photo-fallback">'+esc(initials)+'</span><img class="gc-headshot" data-player-id="'+esc(r.id)+'" alt="" hidden><span class="gc-star-logo">'+logo(r.team)+'</span></div>';
}
const portraitCache=new Map();
async function profilePortrait(id,name,nhlId){
 if(!portraitCache.has(nhlId)){
  const lookup=window.BHLPlayerStats?.officialIdentity;
  if(typeof lookup!=='function')return null;
  const promise=Promise.resolve().then(()=>lookup(id,name)).then(profile=>{
   if(Number(profile?.nhlId)!==nhlId)return null;
   const url=new URL(profile.headshot);
   return url.protocol==='https:'&&url.hostname==='assets.nhle.com'?url.href:null;
  }).catch(()=>null);
  portraitCache.set(nhlId,promise);
  promise.then(url=>{if(!url)portraitCache.delete(nhlId)});
 }
 return portraitCache.get(nhlId);
}
function loadStarPhotos(stars){
 const currentClubs=new Map(projections?.season===snap.season&&projections?.period===snap.scoringPeriod?Object.values(projections.teams||{}).flatMap(t=>(t.players||[]).map(p=>[p.id,p.nhlTeam])):[]);
 const byId=new Map(stars.map(r=>[String(r.id),r]));
 for(const img of $('gc-content').querySelectorAll('.gc-headshot')){
  const r=byId.get(img.dataset.playerId);if(!r)continue;
  const sources=portraitSources(identities[r.id],snap.season,currentClubs.get(r.id));if(!sources)continue;
  const tried=new Set(),queue=[...sources.primary];let profileTried=false;
  const next=async()=>{
   if(!img.isConnected)return;
   let url=queue.shift();
   while(url&&tried.has(url))url=queue.shift();
   if(!url&&!profileTried){
    profileTried=true;
    const official=await profilePortrait(r.id,r.name,sources.id);
    if(!img.isConnected)return;
    queue.push(...(official?[official]:[]),...sources.fallback);
    return next();
   }
   if(!url){img.hidden=true;return}
   tried.add(url);img.src=url;
  };
  img.onload=()=>{if(img.isConnected)img.hidden=false};
  img.onerror=()=>{img.hidden=true;void next()};
  void next();
 }
}
const fmtDate=v=>Number.isFinite(Date.parse(v))?new Date(v).toLocaleDateString('fr-CA',{month:'short',day:'numeric',timeZone:'America/Toronto'}):'';
const fmtTime=v=>new Date(v).toLocaleString('fr-CA',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'America/Toronto'});
const get=async(path,optional=false)=>{try{const res=await fetch(path,{cache:'no-cache'});if(!res.ok)throw Error('HTTP '+res.status);return await res.json()}catch(e){if(optional)return null;throw e}};
let snap,production,projections,identities={},playoffPromise=null,regularHistoryPromise=null,recordCache=new Map(),periods=[],period,round=0,filter='',selected=null,tab='summary',archivePromise=null,historyCache=new Map(),productionCache=new Map(),token=0;
const groups=[['forward','Attaquants'],['defense','Défenseurs'],['goalie','Gardiens']];
const season=()=>snap.season+'-'+String(snap.season+1).slice(-2);
const dataPeriod=()=>periods.find(p=>p.period===period);
const currentStatus=()=>statusFor(period,snap);
function short(n){return club(n)[0]}
function score(t){return currentStatus()==='À venir'?'—':num(t.score)}
function matchups(){return dataPeriod()?.matchups||[]}
function visibleMatches(){
 const all=matchups();
 if(filter)return all.filter(m=>[m.away.teamId,m.home.teamId].includes(filter));
 const sets=matchGroups(all,snap.teams.length);
 return sets[round]||sets[0]||[];
}
function setPeriod(n){if(!periods.some(p=>p.period===n))return;period=n;round=0;selected=null;draw()}
function card(m){
 const id=gameKey(m),status=currentStatus(),ready=finite(m.away.score)&&finite(m.home.score)&&status!=='À venir';
 return '<button type="button" class="gc-card" aria-pressed="'+(selected&&gameKey(selected)===id?'true':'false')+'" data-game="'+esc(id)+'"><div class="gc-card-top">'+statusLabel(status)+'<span class="gc-unit">FPTS</span></div>'+[m.away,m.home].map((t,i)=>{
  const lead=ready&&t.score>[m.home,m.away][i].score;
  return '<div class="gc-row '+(lead?'gc-leading':'')+'" style="'+style(t.teamName)+'">'+logo(t.teamName)+'<span class="gc-team-name" title="'+esc(t.teamName)+'">'+esc(short(t.teamName))+'</span><strong class="gc-number" '+(lead?'aria-label="'+esc(score(t)+' FPTS, '+(status==='Terminé'?'gagnant':'en tête'))+'"':'')+'>'+score(t)+'</strong></div>';
 }).join('')+'</button>';
}
function draw(){
 const p=dataPeriod(),idx=periods.findIndex(x=>x.period===period);
 $('gc-period').value=String(period);$('gc-prev').disabled=idx<=0;$('gc-next').disabled=idx>=periods.length-1;
 $('gc-dates').textContent=[fmtDate(p?.startDate),fmtDate(p?.endDate)].filter(Boolean).join(' – ');
 const sets=matchGroups(matchups(),snap.teams.length);
 $('gc-rounds').innerHTML=!filter&&sets.length>1?sets.map((g,i)=>'<button data-round="'+i+'" aria-pressed="'+(i===round)+'">Série '+(i+1)+' · '+g.length+' matchs</button>').join(''):filter?'<span class="gc-note">'+visibleMatches().length+' affrontement(s)</span>':'';
 const games=visibleMatches();if(!selected||!games.some(m=>gameKey(m)===gameKey(selected)))selected=games[0]||null;else selected=games.find(m=>gameKey(m)===gameKey(selected));
 $('gc-games').innerHTML=games.length?games.map(card).join(''):'<p class="gc-empty">Aucun affrontement publié pour cette période.</p>';
 $('gc-detail').hidden=!selected;if(selected)renderDetail();else ++token;
}
function hero(){
 const a=selected.away,b=selected.home,status=currentStatus();
 const ready=status!=='À venir'&&finite(a.score)&&finite(b.score);
 const diff=ready?Math.abs(a.score-b.score):null;
 const leader=ready&&diff>0?(a.score>b.score?a:b):null;
 const middle=ready?(diff===0?'Égalité':num(diff)+' FPTS d’écart'):'Pointages à venir';
 return '<div class="gc-hero">'+[a,b].map((t,i)=>(i===1?'<div class="gc-hero-center">'+statusLabel(status)+'<span class="gc-hero-period">Période '+period+'</span><span class="gc-hero-versus">VS</span><strong class="gc-gap">'+esc(middle)+'</strong></div>':'')+'<div class="gc-hero-team '+(i?'gc-home':'gc-away')+'" style="'+style(t.teamName)+'"><img class="gc-watermark" src="logos/'+heroLogo(t.teamName)+'" alt="" aria-hidden="true">'+logo(t.teamName,true)+'<div class="gc-hero-info"><h2>'+esc(t.teamName)+'</h2><div class="gc-score">'+score(t)+'</div><small>'+((status!=='À venir'&&finite(t.gamesPlayed))?num(t.gamesPlayed)+' PJ · ':'')+'FPTS</small>'+(leader===t?'<span class="gc-lead">'+(status==='Terminé'?'Gagnant':'En tête')+'</span>':'')+'</div></div>').join('')+'</div>';
}
async function productionFor(p){
 if(production?.period===p&&p===snap.scoringPeriod)return production;
 if(!productionCache.has(p))productionCache.set(p,get('data/production/periods/'+season()+'/period-'+p+'.json',true).then(d=>d||get('data/gamecenter/'+season()+'/production-'+p+'.json',true)));
 const archived=await productionCache.get(p);
 return archived?.season===snap.season&&archived.period===p&&Array.isArray(archived.players)?archived:null;
}
async function details(){
 const a=selected.away,b=selected.home,p=period;
 if(p>snap.scoringPeriod)return {rows:[[],[]],type:'future'};
 if(p===snap.scoringPeriod){
  const rows=[a,b].map(t=>{const team=snap.teams.find(x=>x.id===t.teamId);return team?currentRows(snap,production,p,team):[]});
  return {rows,type:'current'};
 }
 const archivedProduction=await productionFor(p);
 if(archivedProduction?.players.length){
  return {rows:[a,b].map(t=>archivedProduction.players.filter(r=>r.team===t.teamName)),type:'period-archive',production:archivedProduction};
 }
 // The archive is read only, loaded lazily and never rewritten by this page.
 archivePromise??=get('data/production/starts.json',true);
 const archive=await archivePromise;
 return {rows:[a,b].map(t=>historicalRows(archive,season(),p,t.teamName)),type:'archive'};
}
function note(type,periodProduction=null){
 if(type==='future')return '<p class="gc-alert">Les alignements et statistiques de cette période ne sont pas encore publiés.</p>';
 if(type==='period-archive')return '<p class="gc-alert">Pointage final officiel Fantrax. Production individuelle et évolution quotidienne reconstituées à partir des matchs LNH terminés au '+esc(fmtTime(periodProduction.updatedAt))+' ('+num(periodProduction.gamesChecked)+' matchs LNH traités). '+(periodProduction.recalculatedThroughPeriodEnd?'Recalcul jusqu’au '+esc(periodProduction.throughDate)+' inclus.':'Le relevé peut précéder la fin de la période.')+' Les FPTS individuels restent provisoires.</p>';
 if(type==='current')return '<p class="gc-alert">Pointages officiels Fantrax ci-dessus. Les FPTS et PJ individuels sont provisoires, reconstitués à partir des matchs LNH; ils peuvent différer du pointage officiel. Les données manquantes restent vides.</p>';
 return '<p class="gc-alert">Alignements et statistiques issus des archives BHL reconstituées, non des pointages officiels Fantrax. Les lignes annotées peuvent nécessiter une vérification.</p>';
}
function metric(v){return v&&typeof v==='object'?num(v.value)+(v.partial?' <abbr title="Total partiel : '+v.known+' sur '+v.total+' joueurs">✱</abbr>':''):num(v)}
function comparison(label,a,b){
 const av=typeof a==='object'&&a!==null?a.value:a,bv=typeof b==='object'&&b!==null?b.value:b;
 const comparable=finite(av)&&finite(bv)&&av>=0&&bv>=0&&av+bv>0&&!a?.partial&&!b?.partial;
 const left=selected?.away.teamName,right=selected?.home.teamName;
 return '<div class="gc-compare" style="--left:'+club(left)[2]+';--right:'+club(right)[2]+'"><strong>'+metric(a)+'</strong><span>'+esc(label)+'</span><strong>'+metric(b)+'</strong>'+(comparable?'<div class="gc-compare-bar" aria-hidden="true"><i style="width:'+(100*av/(av+bv)).toFixed(2)+'%"></i><i style="width:'+(100*bv/(av+bv)).toFixed(2)+'%"></i></div>':'')+'</div>';
}
function sumKnown(rows,getValue){const known=rows.map(getValue).filter(finite);return known.length?{value:Math.round(known.reduce((s,x)=>s+x,0)*100)/100,partial:known.length<rows.length,known:known.length,total:rows.length}:null}
function teamTotals(rows,g){return sumKnown(rows.filter(p=>p.positionGroup===g),x=>x.fpts)}
function chart(history,match,p,periodProduction,forecast=null){
 const series=scoreSeries(history,match,p);
 const daily=periodProduction?.period===p?scoreSeries({period:p,samples:periodProduction.dailyScores||[]},match,p):[];
 if(!series.length&&!daily.length)return '<p class="gc-note">Aucun pointage intermédiaire enregistré pour cette période.</p>';
 const final=p<snap.scoringPeriod&&finite(match.away.score)&&finite(match.home.score);
 const finalScore=final?{a:match.away.score,b:match.home.score,at:periods.find(row=>row.period===p)?.endDate}:null;
 const all=chartSeries(series,daily,finalScore,periodProduction?.complete===true);
 // A readable scale, always including zero and allowing negative totals.
 const prediction=forecast?.finals.every(finite)&&Date.parse(forecast.periodEnd)>Date.parse(all.at(-1).at)?{at:forecast.periodEnd,a:forecast.finals[0],b:forecast.finals[1]}:null;
 const domain=prediction?[...all,prediction]:all;
 const rawMin=Math.min(0,...domain.flatMap(s=>[s.a,s.b]),...(prediction?[match.away.score,match.home.score]:[])),rawMax=Math.max(1,...domain.flatMap(s=>[s.a,s.b]),...(prediction?[match.away.score,match.home.score]:[]));
 const rough=(rawMax-rawMin)/4,mag=10**Math.floor(Math.log10(rough));
 const step=([1,2,2.5,5,10].find(n=>n*mag>=rough)||10)*mag;
 const low=Math.floor(rawMin/step)*step,high=Math.ceil(rawMax/step)*step;
 const min=Date.parse(all[0].at),max=Date.parse(domain.at(-1).at),span=max-min;
 const w=680,h=286,left=48,right=24,top=23,bottom=42;
 const width=w-left-right,height=h-top-bottom;
 const x=s=>left+(span?(Date.parse(s.at)-min)/span:.5)*width,y=v=>top+(high-v)/(high-low)*height;
 const coords=(s,k)=>x(s).toFixed(2)+','+y(s[k]).toFixed(2);
 const teams=[['a',match.away.teamName],['b',match.home.teamName]];
 const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
 const similarity=(a,b)=>Math.hypot(...rgb(a).map((v,i)=>v-rgb(b)[i]));
 const readable=c=>{const [r,g,b]=rgb(c);return .2126*r+.7152*g+.0722*b>188?'#'+[r,g,b].map(v=>Math.round(v*.68).toString(16).padStart(2,'0')).join(''):c};
 const colors=teams.map(([,n],i)=>readable(i&&similarity(club(n)[2],club(teams[0][1])[2])<65?club(n)[3]:club(n)[2]));
 const defs='<defs>'+colors.map((color,i)=>'<linearGradient id="gc-area-'+i+'" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="'+color+'" stop-opacity=".13"/><stop offset="100%" stop-color="'+color+'" stop-opacity=".015"/></linearGradient>').join('')+'</defs>';
 // Render a single chronological path per team. The source determines the
 // line style, never a second overlapping curve.
 const areas=teams.map(([k],i)=>daily.length&&all.length>1&&low>=0?'<polygon fill="url(#gc-area-'+i+')" points="'+x(all[0]).toFixed(2)+','+y(0).toFixed(2)+' '+all.map(s=>coords(s,k)).join(' ')+' '+x(all.at(-1)).toFixed(2)+','+y(0).toFixed(2)+'"/>':'').join('');
 const lines=teams.map(([k,n],i)=>{
  const color=colors[i];
  const segments=all.slice(1).map((s,j)=>{
   const prev=all[j],reconstructed=s.source==='daily'||prev.source==='daily';
   if(Date.parse(s.at)-Date.parse(prev.at)>36*3600000&&!reconstructed)return '';
   return '<polyline class="'+(reconstructed?'gc-chart-reconstructed':'gc-chart-official')+'" fill="none" stroke="'+color+'" stroke-width="'+(reconstructed?'2.7':'3.6')+'" '+(reconstructed?'stroke-dasharray="6 5" ':'')+'stroke-linecap="round" stroke-linejoin="round" points="'+coords(prev,k)+' '+coords(s,k)+'"/>';
  }).join('');
  const point=(s,j)=>{
   const official=s.source!=='daily',last=s.source==='final';
   return '<circle class="gc-chart-point '+(official?'gc-point-official':'gc-point-daily')+'" cx="'+x(s).toFixed(2)+'" cy="'+y(s[k]).toFixed(2)+'" r="'+(official?(j===all.length-1?4.8:3.4):3.7)+'" fill="'+(official?color:'white')+'" stroke="'+(official?'white':color)+'" stroke-width="'+(official?'1.2':'1.8')+'"><title>'+esc(short(n)+' · '+(last?'Résultat final officiel Fantrax':official?fmtTime(s.at):fmtDate(s.at))+' : '+num(s[k])+(last?' FPTS':official?' FPTS (Fantrax)':' FPTS provisoires LNH'))+'</title></circle>';
  };
  const anchor=prediction?{at:all.at(-1).at,a:match.away.score,b:match.home.score}:null;
  const extension=prediction?'<polyline fill="none" stroke="'+color+'" stroke-width="2.8" stroke-dasharray="3 6" stroke-linecap="round" points="'+coords(anchor,k)+' '+coords(prediction,k)+'"/><circle cx="'+x(prediction)+'" cy="'+y(prediction[k])+'" r="4.5" fill="white" stroke="'+color+'" stroke-width="2"><title>Projection finale : '+num(prediction[k])+' FPTS</title></circle>':'';
  return segments+all.map(point).join('')+extension;
 }).join('');
 const grid=Array.from({length:Math.round((high-low)/step)+1},(_,i)=>low+i*step).map(v=>{const yy=y(v);return '<line x1="'+left+'" y1="'+yy+'" x2="'+(w-right)+'" y2="'+yy+'" stroke="'+(v===0?'#a9b8c8':'#e3e9f0')+'" stroke-width="'+(v===0?'1.3':'1')+'"/><text x="'+(left-10)+'" y="'+(yy+4)+'" text-anchor="end" font-size="12" fill="#596b80">'+num(Math.round(v*100)/100)+'</text>'}).join('');
 const tickCount=span>24*3600000?Math.min(7,Math.ceil(span/(24*3600000))+1):span>0?3:1;
 const tickData=Array.from({length:tickCount},(_,i)=>{const t=min+span*i/Math.max(1,tickCount-1);return {at:new Date(t).toISOString(),label:span>24*3600000?fmtDate(new Date(t).toISOString()):new Date(t).toLocaleTimeString('fr-CA',{hour:'2-digit',minute:'2-digit',timeZone:'America/Toronto'})}}).filter((t,i,arr)=>i===0||t.label!==arr[i-1].label);
 const ticks=tickData.map((t,i)=>'<g class="gc-chart-tick"><line x1="'+x(t).toFixed(2)+'" y1="'+top+'" x2="'+x(t).toFixed(2)+'" y2="'+(h-bottom)+'" stroke="#e7ecf2"/><text x="'+x(t).toFixed(2)+'" y="'+(h-bottom+22)+'" text-anchor="'+(i===0&&tickData.length>1?'start':i===tickData.length-1&&tickData.length>1?'end':'middle')+'" font-size="12" fill="#596b80">'+esc(t.label)+'</text></g>').join('');
 const official=series.length?series.length+' relevés officiels Fantrax · '+esc(fmtTime(series[0].at))+' → '+esc(fmtTime(series.at(-1).at)):'Aucun relevé officiel.';
 const partial=(periodProduction?.unresolved||[]).filter(r=>[match.away.teamName,match.home.teamName].includes(r.team));
 const last=final?{a:match.away.score,b:match.home.score}:series.at(-1)||daily.at(-1);
 const legend='<p class="gc-chart-last">'+(final?'Pointage final officiel Fantrax':series.length?'Dernier relevé Fantrax':'Dernier total provisoire LNH')+'</p><div class="gc-chart-teams">'+teams.map(([k,n],i)=>'<div class="gc-chart-team" style="--chart-team:'+colors[i]+'">'+logo(n)+'<strong>'+esc(short(n))+'</strong><span>'+num(last[k])+' <small>'+ (final||series.length?'FPTS':'FPTS prov.')+'</small></span></div>').join('')+'</div>';
 return legend+'<div class="gc-chart-frame"><svg class="gc-chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Évolution des FPTS : relevés officiels et reconstitution quotidienne si disponible">'+defs+'<rect x="'+left+'" y="'+top+'" width="'+width+'" height="'+height+'" rx="4" fill="#fbfcfe"/>'+ticks+grid+areas+lines+'</svg></div><div class="gc-chart-keys"><span><i class="gc-key-official"></i> Relevé Fantrax</span>'+(daily.length?'<span><i class="gc-key-daily"></i> Reconstitution LNH</span>':'')+(prediction?'<span><i class="gc-key-projection"></i> Projection finale estimée</span>':'')+'</div><p class="gc-note">'+official+'. Les relevés qui chevauchent la reconstruction ne sont pas tracés en double.</p>'+(daily.length?'<p class="gc-note">Pointillés : reconstitution quotidienne provisoire LNH, selon l’alignement enregistré pour cette période et les matchs terminés. Le point final d’une période terminée est le résultat officiel Fantrax.'+(partial.length?' Joueurs non identifiés : '+esc(partial.map(r=>r.player).join(', '))+'.':'')+' Elle peut différer de Fantrax.</p>':'');
}
async function historyFor(p){if(!historyCache.has(p))historyCache.set(p, get('data/gamecenter/'+season()+'/period-'+p+'.json',true));return historyCache.get(p)}
function table(rows,group,label){
 if(!rows.length)return '<p class="gc-note">Aucune donnée disponible.</p>';
 const cols=lineupColumns(group);
 const head=cols.map(([,short,full])=>'<th scope="col" class="num"><abbr title="'+esc(full)+'">'+esc(short)+'</abbr></th>').join('');
 const body=rows.slice().sort((a,b)=>(b.fpts??-Infinity)-(a.fpts??-Infinity)||String(a.name).localeCompare(String(b.name),'fr')).map(p=>'<tr><td class="gc-pos">'+esc(p.position||'—')+'</td><td class="gc-player">'+esc(p.name)+(p.review?' *':'')+'</td><td class="num gc-fpts">'+num(p.fpts)+'</td><td class="num gc-fpgp">'+num(fpPerGame(p))+'</td><td class="num">'+num(p.gp)+'</td>'+cols.map(([k])=>'<td class="num">'+num(lineupValue(p,k))+'</td>').join('')+'</tr>').join('');
 return '<div class="gc-table-wrap gc-lineup-scroll" tabindex="0" role="region" aria-label="'+esc(label)+' — statistiques des joueurs"><table class="gc-table gc-lineup-table '+(group==='goalie'?'gc-goalie-table':'gc-skater-table')+'" data-bhl-table-skip><thead><tr><th scope="col">Pos.</th><th scope="col">Joueur</th><th scope="col" class="num gc-fpts">FPTS</th><th scope="col" class="num gc-fpgp"><abbr title="Points BHL par match joué">FP/GP</abbr></th><th scope="col" class="num">PJ</th>'+head+'</tr></thead><tbody>'+body+'</tbody></table></div>';
}
function lineup(d,m){return note(d.type,d.production)+'<p class="gc-note gc-lineup-legend"><strong>Patineurs :</strong> B = buts, A = passes, PTS = points LNH, TIR = tirs au but, ME = mises en échec, TB = tirs bloqués, RP = rondelles récupérées, MJG = mises en jeu gagnées. <strong>Gardiens :</strong> V = victoires, BA = buts accordés, ARR = arrêts, BL = blanchissages. — = donnée indisponible.</p><div class="gc-grid gc-lineups">'+[m.away,m.home].map((t,i)=>'<section class="gc-box gc-lineup-box" style="'+style(t.teamName)+'">'+teamHeading(t)+groups.map(([g,label])=>'<div class="gc-group"><h3>'+label+' <span>'+d.rows[i].filter(x=>x.positionGroup===g).length+'</span></h3>'+table(d.rows[i].filter(x=>x.positionGroup===g),g,t.teamName+' · '+label)+'</div>').join('')+'</section>').join('')+'</div>'}
function categories(rows,k,goalie=false){
 const eligible=rows.filter(r=>(r.positionGroup==='goalie')===goalie);
 return sumKnown(eligible,r=>r.stats?.[k]);
}
function stats(d,m){
 const [a,b]=d.rows;
 const metrics=[['Buts','G'],['Passes','A'],['Tirs','SOG'],['Mises en échec','Hit'],['Tirs bloqués','Blk'],['Revirements provoqués','Tk'],['Mises en jeu gagnées','FOW'],['Victoires gardiens','W',true],['Buts accordés','GA',true],['Arrêts','SV',true],['Blanchissages','SHO',true]];
 return note(d.type,d.production)+'<div class="gc-grid"><section class="gc-box gc-stat-box"><h2>Production par position</h2>'+'<div class="gc-compare"><strong>'+esc(short(m.away.teamName))+'</strong><span>FPTS</span><strong>'+esc(short(m.home.teamName))+'</strong></div>'+groups.map(([g,label])=>comparison(label,teamTotals(a,g),teamTotals(b,g))).join('')+'<p class="gc-note">✱ Total partiel : production des joueurs identifiés seulement.</p></section><section class="gc-box gc-stat-box gc-category-box"><h2>Catégories statistiques</h2><div class="gc-compare"><strong>'+esc(short(m.away.teamName))+'</strong><span>Catégorie</span><strong>'+esc(short(m.home.teamName))+'</strong></div>'+metrics.map(([label,k,g])=>comparison(label,categories(a,k,!!g),categories(b,k,!!g))).join('')+'<p class="gc-note">✱ Total partiel : au moins un joueur n’a pas de donnée pour cette catégorie. Les tirets signalent une donnée indisponible, pas un zéro. Les statistiques LNH de la période sont provisoires.</p></section></div>';
}
const MATCHUP_RECORD_API='https://script.google.com/macros/s/AKfycbxPZkzRtbhtS3l-p52_40Qk2KhaRPQh9c52KXlmgONZDt73KNTIGupa7kHSffEuiNH5Nw/exec';
function archivedPlayoffs(){return playoffPromise??=get('data/playoffs.json',true)}
function archivedRegular(){return regularHistoryPromise??=get('data/gamecenter/historical-regular.json',true)}
function franchiseRecord(m){
 const code=franchiseKey(m.away.teamName);
 if(!code)return Promise.resolve(null);
 if(!recordCache.has(code)){
  const promise=new Promise(resolve=>{
   const cb='bhlGcRecord_'+Date.now()+'_'+Math.random().toString(36).slice(2),script=document.createElement('script');
   const finish=payload=>{clearTimeout(timer);delete window[cb];script.remove();resolve(payload)};
   const timer=setTimeout(()=>finish(null),15000);
   window[cb]=finish;script.onerror=()=>finish(null);
   script.src=MATCHUP_RECORD_API+'?sheet='+encodeURIComponent(code)+'&callback='+encodeURIComponent(cb);
   document.body.appendChild(script);
  });
  recordCache.set(code,promise);promise.then(payload=>{if(!payload?.ok)recordCache.delete(code)}).catch(()=>recordCache.delete(code));
 }
 return recordCache.get(code).then(payload=>parseFranchiseRecord(payload,m.home.teamName)).catch(()=>null);
}
function gameLabel(g){return g.phase==='playoff'?(g.round===3?'Finale':'Séries · ronde '+g.round):'Période '+g.period}
function historicalCard(g,i,ranked=false){
 const side=(t,k)=>'<div class="gc-h2h-side '+(g.winner===k?'gc-h2h-winner':'')+'" style="'+style(t.name)+'">'+logo(t.name)+'<div class="gc-h2h-name">'+esc(t.name)+'</div><strong>'+num(t.score)+'</strong></div>';
 return '<article class="gc-h2h-game"><div class="gc-h2h-info">'+(ranked?'<span class="gc-h2h-rank">'+(i+1)+'</span>':'')+'<div><strong>'+esc(g.season)+'</strong><small>'+esc(gameLabel(g))+'</small></div><span class="gc-h2h-diff"><strong>'+num(g.diff)+'</strong><small>FPTS d’écart</small></span></div><div class="gc-h2h-scoreline">'+side(g.a,'a')+side(g.b,'b')+'</div></article>';
}
function h2hTeamCards(m,r,label){
 const stats=[{wins:r.wins,losses:r.losses,avg:r.aAvg},{wins:r.losses,losses:r.wins,avg:r.bAvg}];
 return '<div class="gc-h2h-record-label">'+esc(label)+'</div><div class="gc-h2h-teams">'+[m.away,m.home].map((t,i)=>'<article class="gc-h2h-team" style="'+style(t.teamName)+'"><div class="gc-h2h-team-head">'+logo(t.teamName)+'<div><strong>'+esc(t.teamName)+'</strong><small>'+esc(franchiseAliases(t.teamName).filter(n=>n!==t.teamName&&n!==short(t.teamName)&&n!=='New York').join(' · '))+'</small></div></div><div class="gc-h2h-record"><div><strong>'+stats[i].wins+'</strong><small>V</small></div><div><strong>'+stats[i].losses+'</strong><small>D</small></div><div><strong>'+r.ties+'</strong><small>N</small></div><div><strong>'+ (r.games?num(stats[i].wins/r.games*100)+' %':'—')+'</strong><small>VIC.</small></div></div>'+(finite(stats[i].avg)?'<div class="gc-h2h-average"><strong>'+num(stats[i].avg)+'</strong> FPTS / duel documenté</div>':'')+'</article>').join('')+'</div>';
}
function historicalCoverage(archive){
 const complete=(archive?.seasons||[]).filter(s=>s.status==='complete').map(s=>s.season),partial=(archive?.seasons||[]).filter(s=>s.status==='partial'&&s.periods?.length).map(s=>s.season+' ('+s.periods.length+'/'+s.expectedPeriods+' périodes)');
 return 'Sources : Fantrax et registre historique BHL. Saison régulière '+season()+' (périodes terminées), séries 2018-19 à 2025-26'+(complete.length===8?' et toutes les saisons régulières de 2018-19 à 2025-26':complete.length?' et saisons régulières complètes : '+complete.join(', '):'')+'. '+(partial.length?'Archives partielles : '+partial.join(', ')+'. ':'')+(complete.length<8?'Les duels sans pointage officiel ne figurent pas au classement des écarts. ':'')+'Ronde 2019-20 interrompue exclue.';
}
function past(m,list,archive){
 const top=closestMeetings(list),r=rivalryStats(list);
 return '<section class="gc-box gc-history-box"><h2>Face à face · Duels les plus serrés</h2><div class="gc-h2h-summary"><span>Top 5 des duels documentés · '+top.length+'/5</span><button type="button" class="gc-history-link" data-open-history>Voir l’historique ›</button></div>'+(r.record.games?'<div class="gc-rival-quick"><div>'+logo(m.away.teamName)+'<strong>'+r.record.wins+' V</strong></div><span>'+r.record.ties+' N</span><div><strong>'+r.record.losses+' V</strong>'+logo(m.home.teamName)+'</div></div><p class="gc-rival-quick-streak">'+esc(rivalStreak(m,r))+' · '+r.closeCount+' duel'+(r.closeCount!==1?'s':'')+' à 5 FPTS ou moins</p>':'')+((archive?.seasons||[]).filter(s=>s.status==='complete').length<8?'<p id="gc-h2h-summary-record" class="gc-note" role="status">Chargement du bilan historique BHL…</p>':'')+(top.length?'<div class="gc-h2h-list">'+top.map((g,i)=>historicalCard(g,i,true)).join('')+'</div>':'<p class="gc-note">Aucun duel terminé avec pointage disponible.</p>')+'<p class="gc-note">'+esc(historicalCoverage(archive))+'</p></section>';
}

const rivalSide=(m,side)=>side==='a'?m.away.teamName:side==='b'?m.home.teamName:null;
function rivalStreak(m,r){
 const side=r.currentStreak.side,count=r.currentStreak.count;
 return side&&count?short(rivalSide(m,side))+' · '+count+' victoire'+(count>1?'s':'')+' de suite':r.record.games?'Aucune série de victoires':'—';
}
function rivalBalance(m,r,label){
 const pct=n=>r.games?100*n/r.games:0;
 const bar=r.games?'<div class="gc-rival-bar" aria-hidden="true"><i style="width:'+pct(r.wins)+'%;background:'+club(m.away.teamName)[2]+'"></i><i class="gc-rival-tie" style="width:'+pct(r.ties)+'%"></i><i style="width:'+pct(r.losses)+'%;background:'+club(m.home.teamName)[2]+'"></i></div>':'';
 return '<div class="gc-rival-balance"><div class="gc-rival-balance-label"><strong>'+esc(label)+'</strong><small>'+r.games+' duel'+(r.games!==1?'s':'')+'</small></div><div class="gc-rival-balance-score"><strong>'+r.wins+' V</strong><span>'+r.ties+' N</span><strong>'+r.losses+' V</strong></div>'+bar+'</div>';
}
function rivalRecent(m,r){
 return '<div class="gc-rival-recent">'+r.recent.map(g=>{
  const winner=rivalSide(m,g.winner);
  return '<div class="gc-rival-recent-game" style="--rival-color:'+(winner?club(winner)[2]:'#758292')+'"><small>'+esc(g.season)+' · '+esc(gameLabel(g))+'</small><div>'+ (winner?logo(winner):'<span class="gc-rival-draw">N</span>')+'<strong>'+esc(winner?short(winner):'Nul')+'</strong></div><span>'+num(g.a.score)+' – '+num(g.b.score)+'</span></div>';
 }).join('')+'</div>';
}
function rivalOverview(m,r){
 if(!r.record.games)return '';
 const tile=(value,label,detail='')=>'<div class="gc-rival-stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</div>';
 return '<section class="gc-box gc-rival-overview"><h2>Les chiffres de la rivalité</h2><div class="gc-rival-stats">'+tile(r.record.games,'Affrontements documentés')+tile(r.closeCount,'Duels serrés','Écart de 5 FPTS ou moins')+tile(num(r.avgDiff),'FPTS d’écart moyen')+tile(r.phases.playoff.games,'Duels en séries',r.finals+' finale'+(r.finals!==1?'s':''))+'</div><div class="gc-rival-context"><div><h3>Domination historique</h3><div class="gc-rival-team-labels"><span>'+logo(m.away.teamName)+esc(short(m.away.teamName))+'</span><span>'+logo(m.home.teamName)+esc(short(m.home.teamName))+'</span></div>'+rivalBalance(m,r.phases.regular,'Saison régulière')+rivalBalance(m,r.phases.playoff,'Séries éliminatoires')+'</div><div><h3>Séries de victoires</h3><div class="gc-rival-current"><small>Série actuelle</small><strong>'+esc(rivalStreak(m,r))+'</strong></div><div class="gc-rival-streaks">'+['a','b'].map(side=>'<div style="--rival-color:'+club(rivalSide(m,side))[2]+'">'+logo(rivalSide(m,side))+'<span>'+esc(short(rivalSide(m,side)))+'<small>Record consécutif</small></span><strong>'+r.longest[side]+' V</strong></div>').join('')+'</div></div></div><h3>Cinq derniers affrontements</h3><p class="gc-note">Pointages dans l’ordre '+esc(short(m.away.teamName))+' – '+esc(short(m.home.teamName))+'.</p>'+rivalRecent(m,r)+'</section>';
}
function rivalHighlights(m,r){
 if(!r.record.games)return '';
 const biggest=['a','b'].map(side=>'<div><h3>'+logo(rivalSide(m,side))+' '+esc(short(rivalSide(m,side)))+'</h3>'+(r.largest[side]?historicalCard(r.largest[side],0):'<p class="gc-note">Aucune victoire documentée.</p>')+'</div>').join('');
 const playoff=r.playoffs.length?'<div class="gc-h2h-list gc-h2h-full">'+r.playoffs.map((g,i)=>historicalCard(g,i)).join('')+'</div>':'<p class="gc-note">Aucun affrontement en séries éliminatoires documenté.</p>';
 return '<div class="gc-rival-section-grid"><section class="gc-box gc-rival-highlights"><h2>Plus grandes victoires</h2><div class="gc-rival-biggest">'+biggest+'</div></section><section class="gc-box gc-rival-season"><h2>Bilan par saison</h2><div class="gc-rival-team-labels"><span>'+logo(m.away.teamName)+esc(short(m.away.teamName))+'</span><span>'+logo(m.home.teamName)+esc(short(m.home.teamName))+'</span></div><div class="gc-rival-seasons">'+r.seasons.map(row=>rivalBalance(m,row,row.season)).join('')+'</div></section></div><section class="gc-box gc-rival-playoff"><h2>Historique en séries éliminatoires · '+r.playoffs.length+'</h2>'+playoff+'</section>';
}
let activeHistoryList=[],activeHistoryKey='';
const historySelections=new Map();
function historyFilters(list){
 const seasons=[...new Set(list.map(g=>g.season))].sort().reverse();
 return '<div class="gc-rival-filters"><label>Saison<select id="gc-history-season"><option value="">Toutes les saisons</option>'+seasons.map(year=>'<option value="'+esc(year)+'">'+esc(year)+'</option>').join('')+'</select></label><label>Phase<select id="gc-history-phase"><option value="">Toutes les phases</option><option value="regular">Saison régulière</option><option value="playoff">Séries éliminatoires</option></select></label><label>Trier par<select id="gc-history-sort"><option value="recent">Les plus récents</option><option value="close">Les plus serrés</option><option value="wide">Les plus grands écarts</option></select></label><p id="gc-history-count" class="gc-note" role="status">'+list.length+' affrontements</p></div>';
}
function historyListCards(list){
 return list.length?'<div class="gc-h2h-list gc-h2h-full">'+list.map((g,i)=>historicalCard(g,i)).join('')+'</div>':'<p class="gc-note">Aucun duel terminé avec pointage disponible pour ces filtres.</p>';
}
function updateHistoryList(){
 const container=$('gc-history-results');if(!container)return;
 const yr=$('gc-history-season').value,phase=$('gc-history-phase').value,sort=$('gc-history-sort').value;
 historySelections.set(activeHistoryKey,{yr,phase,sort});
 const rows=activeHistoryList.filter(g=>(!yr||g.season===yr)&&(!phase||g.phase===phase));
 if(sort==='close')rows.sort((a,b)=>a.diff-b.diff);
 if(sort==='wide')rows.sort((a,b)=>b.diff-a.diff);
 $('gc-history-count').textContent=rows.length+' affrontement'+(rows.length===1?'':'s');
 container.innerHTML=historyListCards(rows);
}

function historyDetail(m,list,archive){
 const r=rivalryStats(list);activeHistoryList=list;activeHistoryKey=gameKey(m);
 return '<section class="gc-box gc-history-box gc-h2h-profile"><h2>Historique des franchises</h2>'+((archive?.seasons||[]).filter(s=>s.status==='complete').length<8?'<div id="gc-h2h-official" aria-live="polite"><p class="gc-note">Chargement du bilan historique BHL…</p></div>':'')+h2hTeamCards(m,r.record,'Bilan des '+list.length+' duels dont les pointages sont disponibles')+'<p class="gc-note">'+esc(historicalCoverage(archive))+'</p></section>'+rivalOverview(m,r)+rivalHighlights(m,r)+'<section class="gc-box gc-history-box gc-h2h-detail"><h2>Liste des affrontements documentés · '+list.length+'</h2>'+historyFilters(list)+'<div id="gc-history-results">'+historyListCards(list)+'</div></section>';
}
function projectionPanel(f,m,d){
 if(!f)return '<section class="gc-box gc-projection gc-projection-unavailable"><h2>Projection BHL</h2><p class="gc-note">Projection temporairement indisponible : les données du calendrier ou des alignements doivent être actualisées.</p></section>';
 const teams=[m.away,m.home],today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Toronto'});
 const day=at=>new Date(at).toLocaleDateString('en-CA',{timeZone:'America/Toronto'});
 const percent=v=>finite(v)?Math.round(v*100)+' %':'—';
 const scorePanels=teams.map((t,i)=>'<div class="gc-proj-team" style="'+style(t.teamName)+'"><div class="gc-proj-name">'+logo(t.teamName)+'<strong>'+esc(short(t.teamName))+'</strong></div><small>Pointage final projeté</small><strong class="gc-proj-number">'+num(f.finals[i])+'</strong><div class="gc-proj-meta"><span>FPTS actuels <b>'+num(t.score)+'</b></span><span>FPTS restants estimés <b>'+num(f.rows[i].remaining)+'</b></span><span>Matchs programmés (joueurs) <b>'+num(f.rows[i].games)+'</b></span><span>Participations estimées <b>'+num(f.rows[i].expectedGames)+'</b></span></div></div>').join('');
 const odds=f.odds?'<div class="gc-proj-odds"><div class="gc-proj-odds-label"><strong>'+esc(short(teams[0].teamName))+' · '+percent(f.odds[0])+'</strong><span>Probabilité de victoire estimée</span><strong>'+percent(f.odds[1])+' · '+esc(short(teams[1].teamName))+'</strong></div><div class="gc-proj-bar" role="img" aria-label="Probabilité estimée '+percent(f.odds[0])+' contre '+percent(f.odds[1])+'"><span style="width:'+f.odds[0]*100+'%;background:'+club(teams[0].teamName)[2]+'"></span><span style="width:'+f.odds[1]*100+'%;background:'+club(teams[1].teamName)[2]+'"></span></div></div>':'<p class="gc-note">Probabilités non calculées : données incomplètes ou match LNH en cours.</p>';
 const todayRows=f.rows.flatMap((r,i)=>r.players.flatMap(p=>p.dates.filter(g=>day(g.at)===today).map(g=>({p,g,i,name:d.rows[i].find(x=>x.id===p.id)?.name||p.id}))));
 const todayHtml=todayRows.length?'<div class="gc-proj-today-list">'+todayRows.sort((a,b)=>Date.parse(a.g.at)-Date.parse(b.g.at)).map(({p,g,i,name})=>'<div style="'+style(teams[i].teamName)+'"><strong>'+esc(name)+'</strong><small>'+esc(p.nhlTeam)+' – '+esc(g.opponent)+' · '+esc(new Date(g.at).toLocaleTimeString('fr-CA',{hour:'2-digit',minute:'2-digit',timeZone:'America/Toronto'}))+'</small></div>').join('')+'</div>':'<p class="gc-note">Aucun match LNH restant aujourd’hui pour ces alignements.</p>';
 const tables=teams.map((t,i)=>'<div class="gc-proj-table"><h3>'+esc(short(t.teamName))+'</h3><div class="gc-table-wrap"><table class="gc-table" data-bhl-table-skip><thead><tr><th>Joueur</th><th>FP/GP proj.</th><th>Matchs rest.</th><th>PJ estimés</th><th>FPTS rest.</th></tr></thead><tbody>'+f.rows[i].players.slice().sort((a,b)=>(b.remaining??-Infinity)-(a.remaining??-Infinity)).map(p=>'<tr><td>'+esc(d.rows[i].find(x=>x.id===p.id)?.name||p.id)+'<small>'+esc(p.position)+' · '+esc(p.nhlTeam||'—')+(p.quality!=='standard'?' · '+esc(p.quality):'')+(p.availability==='retour au jeu'||p.availability==='participation incertaine'?' · '+esc(p.availability):'')+'</small></td><td class="num">'+num(p.rate)+'</td><td class="num">'+num(p.games)+'</td><td class="num">'+num(p.expectedGames)+'</td><td class="num"><strong>'+num(p.remaining)+'</strong></td></tr>').join('')+'</tbody></table></div></div>').join('');
 return '<section class="gc-box gc-projection"><h2>Projection BHL <span>Estimations</span></h2><div class="gc-proj-grid">'+scorePanels+'</div>'+odds+'<div class="gc-proj-today"><h3>Joueurs en action aujourd’hui</h3>'+todayHtml+'</div><details class="gc-proj-details"><summary>Voir la projection de chaque joueur</summary><div class="gc-proj-grid">'+tables+'</div></details><p class="gc-note">Modèle 30 % saison · 50 % 20 derniers matchs · 20 % trois saisons. Patineurs : participation présumée au calendrier s’ils ont joué le dernier match LNH documenté, sinon fréquence des 5 derniers matchs documentés. Gardiens : fréquence des départs sur 10 matchs documentés. '+f.samples+' simulations indicatives, égalités réparties à parts égales. Les blessures et les départs ne sont pas confirmés. Historique jusqu’au '+esc(f.historyThrough)+' ; calcul '+esc(fmtTime(f.generatedAt))+'.'+(f.missingGameReports?' Certains relevés LNH plus récents sont encore incomplets.':'')+'</p></section>';
}
async function renderDetail(){
 const request=++token,m=selected,p=period,t=tab;
 $('gc-match').innerHTML=hero();document.querySelectorAll('#gc-tabs button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.tab===t)));
 $('gc-content').innerHTML='<p class="gc-note">Chargement…</p>';
 try{
  if(t==='history'){
   const [playoffs,archive]=await Promise.all([archivedPlayoffs(),archivedRegular()]);if(request!==token)return;
   const list=historicalMeetings(periods,m,snap.scoringPeriod,season(),playoffs,archive);
   $('gc-content').innerHTML=historyDetail(m,list,archive);
   const saved=historySelections.get(activeHistoryKey);if(saved){$('gc-history-season').value=saved.yr;$('gc-history-phase').value=saved.phase;$('gc-history-sort').value=saved.sort;updateHistoryList()}
   // Historical aggregate remains distinct: its cutoff and regular/playoff scope are not inferred.
   if($('gc-h2h-official'))franchiseRecord(m).then(r=>{if(request!==token)return;const target=$('gc-h2h-official');if(target)target.innerHTML=r?h2hTeamCards(m,r,'Bilan historique officiel du site BHL · '+r.games+' matchs')+'<p class="gc-note">Source : classeur des affrontements BHL; bilan agrégé, sans pointages individuels ni date de couverture confirmée.</p>':'<p class="gc-note">Bilan historique agrégé temporairement indisponible.</p>';});
   return;
  }
  const [d,h,playoffs,archive]=await Promise.all([details(),t==='summary'?historyFor(p):null,t==='summary'?archivedPlayoffs():null,t==='summary'?archivedRegular():null]);if(request!==token)return;
  if(t==='lineups')$('gc-content').innerHTML=lineup(d,m);
  else if(t==='stats')$('gc-content').innerHTML=stats(d,m);
  else{
   const forecast=p===snap.scoringPeriod?projectionFor(snap,m,projections):null;
   const stars=d.rows.flatMap((rows,i)=>rows.filter(r=>finite(r.fpts)).map(r=>({...r,team:[m.away,m.home][i].teamName}))).sort((a,b)=>b.fpts-a.fpts||String(a.name).localeCompare(String(b.name),'fr')).slice(0,3);
   $('gc-content').innerHTML=note(d.type,d.production)+(p===snap.scoringPeriod?projectionPanel(forecast,m,d):'')+'<div class="gc-grid"><section class="gc-box gc-trend-box"><h2>Évolution du pointage</h2>'+chart(h,m,p,d.production|| (production?.period===p?production:null),forecast)+'</section><section class="gc-box gc-stars-box"><h2>Trois étoiles provisoires</h2>'+(stars.length?'<ol class="gc-stars">'+stars.map((r,i)=>'<li style="'+style(r.team)+'"><span class="gc-star-rank" aria-label="Étoile '+(i+1)+'">'+(i+1)+'</span>'+playerPhoto(r)+'<div class="gc-star-info"><strong>'+esc(r.name)+'</strong><small>'+esc(short(r.team))+' · '+esc(r.position||'')+'</small></div><div class="gc-star-points"><strong>'+num(r.fpts)+'</strong><small>FPTS</small></div></li>').join('')+'</ol>':'<p class="gc-note">Production individuelle indisponible.</p>')+'</section><section class="gc-box gc-comparison-box"><h2>Comparaison officielle</h2><div class="gc-compare"><strong>'+esc(short(m.away.teamName))+'</strong><span></span><strong>'+esc(short(m.home.teamName))+'</strong></div>'+comparison('FPTS',p>snap.scoringPeriod?null:m.away.score,p>snap.scoringPeriod?null:m.home.score)+comparison('PJ',p>snap.scoringPeriod?null:m.away.gamesPlayed,p>snap.scoringPeriod?null:m.home.gamesPlayed)+'</section>'+past(m,historicalMeetings(periods,m,snap.scoringPeriod,season(),playoffs,archive),archive)+'</div>';
   loadStarPhotos(stars);
   if($('gc-h2h-summary-record'))franchiseRecord(m).then(r=>{if(request!==token)return;const target=$('gc-h2h-summary-record');if(target)target.innerHTML=r?'<strong>Bilan historique BHL · '+r.games+' matchs</strong> — '+esc(short(m.away.teamName))+' '+r.wins+' V · '+esc(short(m.home.teamName))+' '+r.losses+' V'+(r.ties?' · '+r.ties+' N':'')+'. Pointages individuels incomplets.':'Bilan historique BHL temporairement indisponible.';});
  }
 }catch(e){if(request===token)$('gc-content').innerHTML='<p class="gc-alert">Certaines données ne sont pas disponibles. Réessayez plus tard.</p>'}
}
async function init(refresh=false){
 try{
  const [s,pr,ids,proj]=await Promise.all([get('data/fantrax.json'),get('data/production/current-period.json',true),get('data/player-identity-map.json',true),get('data/gamecenter/projections.json',true)]);
  identities=ids?.players||{};
  if(!Array.isArray(s.teams)||!Number.isInteger(s.scoringPeriod))throw Error('snapshot invalide');
  snap=s;production=pr;projections=proj;periods=periodList(s);historyCache.clear();productionCache.clear();archivePromise=null;regularHistoryPromise=null;
  if(!refresh||!periods.some(p=>p.period===period))period=s.scoringPeriod;
  $('gc-season').textContent='Saison '+season();
  $('gc-period').innerHTML=periods.map(p=>'<option value="'+p.period+'">Période '+p.period+'</option>').join('');
  $('gc-filter').innerHTML='<option value="">Toutes les équipes</option>'+s.teams.slice().sort((a,b)=>short(a.name).localeCompare(short(b.name),'fr')).map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+'</option>').join('');
  $('gc-filter').value=filter;
  const stale=Date.now()-Date.parse(s.updatedAt)>60*60000;
  $('gc-update').classList.toggle('stale',stale);
  $('gc-update').textContent='Fantrax · '+fmtTime(s.updatedAt)+(stale?' · Dernier relevé disponible':'');
  draw();
 }catch(e){$('gc-update').textContent='Données temporairement indisponibles';if(!snap)$('gc-games').innerHTML='<p class="gc-empty">Impossible de charger le calendrier. Réessayez plus tard.</p>'}
}
$('gc-period').addEventListener('change',e=>setPeriod(Number(e.target.value)));
$('gc-prev').addEventListener('click',()=>setPeriod(periods[periods.findIndex(p=>p.period===period)-1]?.period));
$('gc-next').addEventListener('click',()=>setPeriod(periods[periods.findIndex(p=>p.period===period)+1]?.period));
$('gc-today').addEventListener('click',()=>{if(snap)setPeriod(snap.scoringPeriod)});
$('gc-filter').addEventListener('change',e=>{filter=e.target.value;round=0;selected=null;draw()});
$('gc-rounds').addEventListener('click',e=>{const b=e.target.closest('[data-round]');if(b){round=Number(b.dataset.round);selected=null;draw()}});
$('gc-games').addEventListener('click',e=>{const b=e.target.closest('[data-game]');if(!b)return;selected=visibleMatches().find(m=>gameKey(m)===b.dataset.game);draw();$('gc-detail').scrollIntoView({block:'start',behavior:'smooth'})});
$('gc-content').addEventListener('click',e=>{if(e.target.closest('[data-open-history]')&&selected){tab='history';renderDetail();$('gc-detail').scrollIntoView({block:'start',behavior:'smooth'})}});
$('gc-content').addEventListener('change',e=>{if(['gc-history-season','gc-history-phase','gc-history-sort'].includes(e.target.id))updateHistoryList()});
$('gc-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b&&selected){tab=b.dataset.tab;renderDetail()}});
init();setInterval(()=>init(true),15*60*1000);





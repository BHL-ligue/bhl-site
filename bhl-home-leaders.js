const seasonLabel=season=>String(season||'').replace('-', '–');
const imageSeasons=season=>{const [year,end]=String(season||'').split('-');if(!year||!end)return ['20252026'];const prior=String(Number(year)-1);return [year+'20'+end,prior+'20'+year.slice(-2)]};
const number=value=>Number(value||0).toLocaleString('fr-CA',{minimumFractionDigits:1,maximumFractionDigits:2});
const groups=[['forward','Attaquants'],['defense','Défenseurs'],['goalie','Gardiens']];
function groupFor(player){
 const group=String(player.positionGroup||'').toLowerCase();
 if(group==='goalie')return 'goalie';
 if(group==='defense')return 'defense';
 return 'forward';
}
async function liveLeaders(data){
 try{
  const response=await fetch('data/production/current-period.json',{cache:'no-store'});
  if(!response.ok)return data;
  const live=await response.json();
  if(!Number.isInteger(data.completedThroughPeriod)||Number(live.period)!==data.completedThroughPeriod+1)return data;
  const leaders={forward:[],defense:[],goalie:[]};
  const byId=new Map();
  for(const p of data.players||groups.flatMap(([g])=>data.leaders?.[g]||[])){
   const group=groupFor(p);const copy={...p,_group:group};byId.set(String(p.id)+"|"+group,copy);
  }
  for(const p of live.players||[]){
   const id=String(p.id||'');if(!id)continue;
   const key=id+"|"+groupFor(p);let player=byId.get(key);
   if(!player){
    player={id:p.id,name:p.name,fpts:0,positionGroup:p.positionGroup,nhlId:p.nhlId};
    byId.set(key,player);
   }
   player.fpts=Number(player.fpts||0)+Number(p.fpts||0);
   player._group=player._group||groupFor(p);
  }
  for(const player of byId.values())leaders[player._group||groupFor(player)].push(player);
  for(const [group] of groups)leaders[group].sort((a,b)=>Number(b.fpts||0)-Number(a.fpts||0)).splice(10);
  return {...data,leaders,liveUpdatedAt:live.updatedAt||null};
 }catch(error){console.warn('Meneurs courants indisponibles',error);return data}
}
const initials=name=>String(name||'').split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toLocaleUpperCase('fr');
const teamColors={'Nashville Predators':'#b68b16','Toronto Maple Leafs':'#003e7e','Ottawa Senators':'#c52032','Minnesota North Stars':'#00843d','Detroit Red Wings':'#ce1126','Chicago Blackhawks':'#cf0a2c','California Golden Seals':'#008c95','Montréal Canadiens':'#af1e2d','New York Rangers':'#0038a8','Québec Nordiques':'#0072bc','Boston Bruins':'#a77b12','Atlanta Thrashers':'#245b85','Florida Panthers':'#c8102e','Hartford Whalers':'#0e7b3e','Colorado Avalanche':'#6f263d','Anaheim Mighty Ducks':'#00685e'};
async function currentOwnership(){
 try{const r=await fetch('data/fantrax.json',{cache:'no-cache'});if(!r.ok)throw Error('Fantrax');return (await r.json()).currentOwnership||null}catch(e){console.warn('Identités BHL indisponibles',e);return null}
}
function renderPlayer(player,rank,season,ownership){
 const row=document.createElement('li');row.className='home-leader-row';
 const place=document.createElement('span');place.className='home-leader-rank';place.textContent=String(rank).padStart(2,'0');
 const photo=document.createElement('span');photo.className='home-leader-photo';photo.setAttribute('aria-hidden','true');photo.textContent=initials(player.name);
 if(player.nhlId){
  const image=document.createElement('img');image.alt='';image.loading='lazy';image.decoding='async';
  const team=String(player.nhlTeam||'NHL').toUpperCase();
  const seasons=imageSeasons(season),sources=[...seasons.map(year=>`https://assets.nhle.com/mugs/nhl/${year}/${team}/${player.nhlId}.png`),`https://assets.nhle.com/mugs/nhl/${seasons.at(-1)}/NHL/${player.nhlId}.png`];
  let source=0;image.onload=()=>{photo.childNodes.forEach(node=>{if(node.nodeType===Node.TEXT_NODE)node.remove()})};image.onerror=()=>{source++;if(source<sources.length)image.src=sources[source];else image.remove()};photo.append(image);image.src=sources[0];
 }
 const name=document.createElement('button');name.type='button';name.className='home-leader-name bhl-player-inline-link';name.dataset.bhlPlayerId=player.id;name.dataset.bhlPlayerName=player.name;name.setAttribute('aria-label','Ouvrir la fiche de '+player.name);name.title='Ouvrir la fiche de '+player.name;name.textContent=player.name;
 const info=document.createElement('div');info.className='home-leader-person';info.append(photo,name);
 const points=document.createElement('span');points.className='home-leader-points';points.innerHTML='<strong>'+number(player.fpts)+'</strong><small>FPTS</small>';
 const teamName=ownership?.[String(player.id)]?.teamName;
 const logo=document.createElement('span');logo.className='home-leader-team';
 if(teamName){logo.innerHTML=window.BHLScoreUI?.logo(teamName)||'';logo.title=teamName;logo.setAttribute('aria-label',teamName)}
 else if(ownership){const img=document.createElement('img');img.src='logos/BHLlogo.png';img.alt='Agent libre BHL';img.loading='lazy';logo.append(img)}
 row.style.setProperty('--leader-team',teamColors[teamName]||'#cc0000');
 row.append(place,info,logo,points);return row;
}
async function load(){
 const status=document.getElementById('home-leaders-status'),grid=document.getElementById('home-leaders-grid');
 try{
  const response=await fetch('data/home-top-scorers.json',{cache:'no-cache'});if(!response.ok)throw Error('Classements indisponibles');
  const [data,ownership]=await Promise.all([liveLeaders(await response.json()),currentOwnership()]);document.getElementById('home-leaders-season').textContent='Saison régulière '+seasonLabel(data.season)+' · FPTS produits pendant les présences dans les alignements BHL · données provisoires';
  for(const [key,title] of groups){
   const card=document.createElement('section');card.className='home-leader-card';card.setAttribute('aria-labelledby','home-leader-'+key);
   const heading=document.createElement('h3');heading.id='home-leader-'+key;heading.textContent=title;
   const list=document.createElement('ol');list.className='home-leader-list';
   (data.leaders?.[key]||[]).forEach((player,index)=>list.append(renderPlayer(player,index+1,data.season,ownership)));
   if(!list.children.length){const empty=document.createElement('li');empty.className='home-leader-empty';empty.textContent='Aucune donnée disponible.';list.append(empty)}
   card.append(heading,list);grid.append(card);
  }
  grid.hidden=false;status.hidden=true;
 }catch(error){status.textContent='Les classements FPTS ne sont pas disponibles pour le moment.';console.warn(error)}
}
load();setInterval(()=>location.reload(),300000);

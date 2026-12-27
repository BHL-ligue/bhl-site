'use strict';
let DATA,year,tab='standings',selectedTeam=null;
let publicDraft=null,lastLiveCheck=null;
let rosterGalleryTeam='',rosterGalleryQuery='';
let liveEdition={year:2027,teams:[]},liveUpdatedAt=null,liveLoadError='',liveLoading=false;
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const edition=()=>year===2027?liveEdition:DATA.editions.find(e=>e.year===year);
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const logo=t=>`<img src="${esc(t.logo)}" alt="${esc(t.name)}">`;
const teamLink=t=>`<button class="team-link" data-team="${t.id}">${logo(t)}<span>${esc(t.name)}</span></button>`;
const playerLink=p=>`<button class="player-link" data-player="${esc(p.name)}">${esc(p.name)}</button>`;
const icon=(p,k)=>p[k]?`<img class="cell-icon" src="${DATA.images[p[k]]}" alt="${k==='countryImage'?'Pays':'Organisation LNH'} indiqué dans le PDF">`:'—';
const table=(headers,rows,cls='')=>`<div class="panel table-scroll"><table class="${cls}"><thead><tr>${headers.map(h=>`<th class="${h[1]||''}" scope="col">${h[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const head=(title,note)=>`<div class="section-head"><div><h2>${title}</h2><p>${note}</p></div></div>`;
function render(){
 const e=edition();$('#status').textContent=`Édition ${year} · 9 équipes · 90 joueurs · Archives des documents BHL`;
 $('#podium').innerHTML=e.teams.slice(0,3).map((t,i)=>`<article class="podium-card ${i===0?'gold':''}">${logo(t)}<div><span class="medal">${['OR · CHAMPION','ARGENT','BRONZE'][i]}</span><h2>${esc(t.name)}</h2><p>${esc(t.manager)}</p><div class="score">${t.points} <small>POINTS</small></div></div></article>`).join('');
 document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-pressed',String(b.dataset.tab===tab));});
 const c=$('#content');
 if(tab==='standings')c.innerHTML=head('Le classement',`Résultats de l’édition ${year}. L’ordre des égalités respecte le PDF.`)+table([['Rang'],['Équipe','team-col'],['Directeur général','manager-col'],['PJ cumulés'],['Points']],e.teams.map(t=>`<tr><td class="rank">${String(t.rank).padStart(2,'0')}${t.rank<4?'<i class="medal-dot"></i>':''}</td><td class="team-col">${teamLink(t)}</td><td class="manager manager-col">${esc(t.manager)}</td><td>${t.gp}</td><td class="pts">${t.points}</td></tr>`))+`<p class="note">PJ cumulés : somme des matchs joués par les dix joueurs de l’effectif. Source : PDF ${year}, page 3.</p>`;
 if(tab==='teams')selectedTeam?renderTeam(selectedTeam):c.innerHTML=head('Les neuf nations',`Découvrez les effectifs de ${year}.`)+`<div class="team-grid">${e.teams.map(t=>`<button class="team-card" data-team="${t.id}">${logo(t)}<div><h3>${esc(t.name)}</h3><p>${esc(t.manager)}</p><b>${t.rank}${t.rank===1?'er':'e'} · ${t.points} points →</b></div></button>`).join('')}</div>`;
 if(tab==='players'){c.innerHTML=head('Les pointeurs',`Les 90 joueurs de l’édition ${year}, gardiens inclus.`)+`<div class="filters"><label>Recherche<input id="player-search" type="search" placeholder="Nom du joueur"></label><label>Équipe<select id="team-filter"><option value="">Toutes les équipes</option>${e.teams.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label><label>Position<select id="role-filter"><option value="">Toutes</option><option value="ATT">Attaquants</option><option value="DEF">Défenseurs</option><option value="GAR">Gardiens</option></select></label><label>Classer par<select id="sort-filter"><option value="points">Points</option><option value="gp">Matchs joués</option><option value="name">Nom</option></select></label></div><div id="player-results"></div>`;renderPlayers();}
 if(tab==='history')renderHistory();
 if(tab==='rules')c.innerHTML=head('Le fonctionnement du pool','Règles communes et précisions propres aux éditions.')+`<div class="rules-grid"><article class="rule"><span class="number">01 · EFFECTIF</span><h3>Dix joueurs, tous comptent.</h3><p><strong>6 attaquants, 3 défenseurs et 1 gardien</strong> par équipe. Tous les joueurs contribuent au total.</p></article><article class="rule"><span class="number">02 · POINTAGE</span><h3>Le format traditionnel.</h3><p>Un point de joueur = <strong>1 point au pool</strong>, pour les patineurs comme les gardiens.</p><p>Victoire d’un gardien : <strong>2 points</strong>.<br>Blanchissage : <strong>3 points</strong>.</p><p>Les PTS du document sont conservés, notamment les éventuels points offensifs des gardiens.</p></article><article class="rule"><span class="number">03 · CONTINUITÉ</span><h3>Un pool « full keeper ».</h3><p>Tous les joueurs sont conservés. Les documents 2025 et 2026 précisent qu’un joueur peut être libéré avant le repêchage.</p></article><article class="rule"><span class="number">04 · REPÊCHAGE</span><h3>Une relève chaque année.</h3><p>Le repêchage annuel comble les places disponibles. L’ordre suit le <strong>classement inversé de l’année précédente</strong>.</p><p>Les documents 2025 et 2026 mentionnent un « slow draft ». La fin de ce paragraphe est partiellement masquée dans les PDF.</p></article><article class="rule"><span class="number">05 · HONNEURS</span><h3>Trois marches sur le podium.</h3><p>Les trois premières équipes reçoivent l’or, l’argent et le bronze. Ces honneurs comptent dans les trophées, les finalistes et le classement du Prestige BHL.</p></article><article class="rule"><span class="number">06 · ARCHIVES</span><h3>Les résultats du pool font foi.</h3><p>Les classements et statistiques proviennent exclusivement des PDF transmis par la ligue. Les totaux ne sont pas remplacés par ceux d’une autre compétition ou d’une base LNH.</p></article></div>`;
 if(tab==='sources')c.innerHTML=head('Les documents de référence','Trois éditions intégrées. Chaque effectif conserve sa page source.')+`<div class="documents">${DATA.editions.map(e=>`<article class="document"><h3>Édition ${e.year}</h3><p>${esc(e.sourceFile)}</p><p>12 pages · Règlements : page 2 · Classement : page 3 · Effectifs : pages 4 à 12.</p><p>90 joueurs importés. Sommes des PJ et des points vérifiées pour les neuf équipes.</p>${e.documentUrl?`<a class="back" href="${esc(e.documentUrl)}" download="${esc(e.sourceFile)}">Télécharger le PDF original ↓</a>`:''}</article>`).join('')}</div><p class="note">Les drapeaux et les logos LNH des fiches sont repris des PDF et représentent l’information au moment du document. Les logos des équipes du pool proviennent du dossier logos du site BHL.</p>`;
}
function roster(players,goalie){return table([['Joueur','name-col'],['Pays'],['Position'],['PJ'],[goalie?'V':'B'],[goalie?'BL':'P'],['PTS'],['Naissance'],['Taille'],['Poids (lb)'],['LNH']],players.map(p=>`<tr><td class="name-col">${playerLink(p)}</td><td>${icon(p,'countryImage')}</td><td>${esc(p.position)}</td><td>${p.gp}</td><td>${goalie?p.wins:p.goals}</td><td>${goalie?p.shutouts:p.assists}</td><td class="pts">${p.points}</td><td>${p.birthYear}</td><td>${esc(p.height)}</td><td>${p.weight}</td><td>${icon(p,'nhlImage')}</td></tr>`),'roster');}
function renderTeam(id){const t=edition().teams.find(t=>t.id===id);if(!t)return;const m=t.medalsAsPrinted;$('#content').innerHTML=`<button class="back" data-back>← Les neuf équipes</button><header class="team-hero">${logo(t)}<div><p class="eyebrow">ÉDITION ${year} · ${t.rank}${t.rank===1?'ER':'E'} AU CLASSEMENT</p><h2>${esc(t.name)}</h2><p>${esc(t.manager)}</p><div class="chips"><span class="chip">${t.points} points</span><span class="chip">${t.gp} PJ cumulés</span><span class="chip">10 joueurs</span></div></div></header><h3 class="subhead">Patineurs</h3>${roster(t.players.filter(p=>p.role!=='GAR'),false)}<h3 class="subhead">Gardien</h3>${roster(t.players.filter(p=>p.role==='GAR'),true)}<p class="note">Source : document ${year}, page ${t.sourcePage}. « AGE » dans le PDF correspond à l’année de naissance.</p><p class="note">Médailles indiquées dans cette fiche : ${m.gold} or · ${m.silver} argent · ${m.bronze} bronze · ${m.total} au total. Ce relevé est conservé tel qu’imprimé; le palmarès de cette section est calculé séparément à partir des classements 2024–2026.</p>`;}
function renderPlayers(){const q=norm($('#player-search').value),team=$('#team-filter').value,role=$('#role-filter').value,sort=$('#sort-filter').value;let rows=edition().teams.flatMap(t=>t.players.map(p=>({...p,team:t}))).filter(p=>(!q||norm(p.name).includes(q))&&(!team||p.team.id===team)&&(!role||p.role===role));rows.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name,'fr'):b[sort]-a[sort]||a.name.localeCompare(b.name,'fr'));$('#player-results').innerHTML=`<p class="note">${rows.length} joueur${rows.length>1?'s':''} · Classement par ${sort==='gp'?'PJ':sort==='name'?'nom':'points'}</p>`+table([['Rang'],['Joueur','name-col'],['Équipe','team-col'],['Pos.'],['PJ'],['PTS']],rows.map((p,i)=>`<tr><td class="rank">${i+1}</td><td class="name-col">${playerLink(p)}</td><td class="team-col">${teamLink(p.team)}</td><td>${p.role}</td><td>${p.gp}</td><td class="pts">${p.points}</td></tr>`))+(!rows.length?'<p class="empty">Aucun joueur pour ces filtres.</p>':'');}
function renderHistory(){let totals=new Map();for(const e of DATA.editions)for(const t of e.teams){if(!totals.has(t.id))totals.set(t.id,{...t,gold:0,silver:0,bronze:0,total:0,totalPoints:0});let r=totals.get(t.id);r.totalPoints+=t.points;if(t.rank<=3){r[['gold','silver','bronze'][t.rank-1]]++;r.total++;}}const ranks=[...totals.values()].sort((a,b)=>b.gold-a.gold||b.silver-a.silver||b.bronze-a.bronze||b.totalPoints-a.totalPoints);$('#content').innerHTML=head('Les éditions, les champions','Palmarès calculé uniquement sur les trois éditions transmises : 2024, 2025 et 2026.')+`<div class="history-grid">${DATA.editions.map(e=>`<article class="year-card"><p class="eyebrow">LE PODIUM</p><h3>${e.year}</h3>${e.teams.slice(0,3).map((t,i)=>`<div class="team-link">${logo(t)}<span>${['🥇','🥈','🥉'][i]} ${esc(t.name)}</span><small>${t.points} pts</small></div>`).join('')}</article>`).join('')}</div><h3 class="subhead">Le tableau des médailles · 2024–2026</h3>`+table([['Équipe','team-col'],['Or'],['Argent'],['Bronze'],['Total'],['Points cumulés']],ranks.map(t=>`<tr><td class="team-col">${teamLink(t)}</td><td>${t.gold}</td><td>${t.silver}</td><td>${t.bronze}</td><td class="pts">${t.total}</td><td>${t.totalPoints}</td></tr>`))+`<p class="note">Les compteurs présents dans les fiches PDF peuvent refléter une mise à jour différente. Ici, chaque médaille est attribuée au podium du classement final de son édition.</p>`;}
function showPlayer(name){const appearances=DATA.editions.flatMap(e=>e.teams.flatMap(t=>t.players.filter(p=>norm(p.name)===norm(name)).map(p=>({p,t,year:e.year}))));$('#player-detail').innerHTML=`<p class="eyebrow">FICHE MONDIAL JUNIOR</p><h2>${esc(name)}</h2><p class="note">Présences sous ce nom dans les trois documents fournis.</p><div class="profile-years">${appearances.map(({p,t,year})=>`<article class="profile-year"><strong>${year} · ${esc(t.name)}</strong><p>${esc(p.position)} · ${p.birthYear} · ${esc(p.height)} · ${p.weight} lb</p><p>${p.gp} PJ · ${p.role==='GAR'?`${p.wins} victoires · ${p.shutouts} blanchissages`:`${p.goals} buts · ${p.assists} passes`}</p><b>${p.points} points au pool</b><p>PDF ${year} · page ${p.sourcePage}</p></article>`).join('')}</div>`;$('#player-dialog').showModal();}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!DATA)return;if(b.dataset.tab){tab=b.dataset.tab;selectedTeam=null;render();}else if(b.dataset.team){selectedTeam=b.dataset.team;tab='teams';render();}else if(b.hasAttribute('data-back')){selectedTeam=null;render();}else if(b.dataset.player)showPlayer(b.dataset.player);else if(b.classList.contains('close'))$('#player-dialog').close();});
document.addEventListener('input',e=>{if(e.target.id==='player-search')renderPlayers();});document.addEventListener('change',e=>{if(e.target.id==='year'){year=Number(e.target.value);selectedTeam=null;render();}else if(['team-filter','role-filter','sort-filter'].includes(e.target.id))renderPlayers();});
(async()=>{try{DATA=window.WJC_DRAFT_DATA||await fetch('data/wjc.json').then(r=>{if(!r.ok)throw Error();return r.json();});year=2027;tab='teams';$('#year').innerHTML=[{year:2027},...DATA.editions].map(e=>`<option value="${e.year}">${e.year}</option>`).join('');setupEditionTabs();prepareLiveEdition([]);render();refreshPublicRosters();}catch(e){$('#status').textContent='Les archives ne peuvent pas être chargées. Utilisez l’aperçu autonome ou un serveur local.';console.error(e);}})();


const allAppearances=()=>DATA.editions.flatMap(e=>e.teams.flatMap(t=>t.players.map(p=>({...p,team:t,year:e.year}))));
const playerKey=p=>norm(p.name).replace(/[^a-z0-9]/g,'')+'|'+p.birthYear;
const cumulative=()=>{const m=new Map();for(const p of allAppearances()){const k=playerKey(p);if(!m.has(k))m.set(k,{...p,gp:0,points:0,appearances:0});const r=m.get(k);r.gp+=p.gp;r.points+=p.points;r.appearances++;}return [...m.values()].sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,'fr'));};
const baseRender=render;
let restoredInitialState=false;
render=function(){if(!restoredInitialState){restoredInitialState=true;const params=new URLSearchParams(location.hash.slice(1));const y=Number(params.get('edition'));if(y===2027||DATA.editions.some(e=>e.year===y)){year=y;$('#year').value=y;}const section=params.get('section');if(['standings','teams','players','history','records','rules','sources','draft','bracket','live-standings','schedule'].includes(section))tab=section;const id=params.get('equipe');if(id&&edition().teams.some(t=>t.id===id)){selectedTeam=id;tab='teams';}}const draftButton=$('[data-tab="draft"]');if(draftButton)draftButton.hidden=year!==2027;const bracketButton=$('[data-tab="bracket"]');if(bracketButton)bracketButton.hidden=year!==2027;if(year!==2027&&(tab==='draft'||tab==='bracket'||tab==='live-standings'||tab==='schedule'))tab='teams';if(year===2027){renderUpcoming();syncPublicHash();return;}$('#podium').hidden=false;document.querySelectorAll('[data-tab]').forEach(b=>{if(b.dataset.tab==='standings')b.textContent='Classement';if(b.dataset.tab==='players')b.textContent='Pointeurs';});baseRender();updateEditionTabs();const e=edition();
 $('#status').textContent=`Édition ${year} · ${e.teams.length} équipes · ${e.teams.reduce((n,t)=>n+t.players.length,0)} joueurs`;
 document.querySelectorAll('.podium-card h2').forEach((h,i)=>{h.innerHTML=`<button data-team="${e.teams[i].id}">${esc(e.teams[i].name)}</button>`;});
 let summary=$('#edition-summary');if(!summary){summary=document.createElement('section');summary.id='edition-summary';summary.className='summary-grid';summary.setAttribute('aria-label','Faits saillants de l’édition');$('#podium').after(summary);}
 const players=e.teams.flatMap(t=>t.players.map(p=>({...p,team:t}))).sort((a,b)=>b.points-a.points);const leaders=players.filter(p=>p.points===players[0].points);const gap=e.teams[0].points-e.teams[1].points;
 summary.innerHTML=`<article class="summary-card"><small>En tête des pointeurs</small><strong>${leaders.map(p=>playerLink(p)).join(' · ')}</strong><span>${players[0].points} points${leaders.length===1?' · '+esc(players[0].team.name):' · '+leaders.length+' joueurs à égalité'}</span></article><article class="summary-card"><small>Course au titre</small><strong>${gap} point${gap>1?'s':''}</strong><span>Écart entre la première et la deuxième place</span></article><article class="summary-card"><small>Points du pool</small><strong>${e.teams.reduce((n,t)=>n+t.points,0)}</strong><span>Total des neuf équipes · ${year}</span></article>`;
 if(tab==='standings'){const tr=$('#content thead tr');tr.insertAdjacentHTML('beforeend','<th scope="col">Écart</th>');$('#content tbody').querySelectorAll('tr').forEach((row,i)=>{row.insertAdjacentHTML('beforeend',`<td>${i?'−'+(e.teams[0].points-e.teams[i].points):'—'}</td>`);row.querySelector('.pts').insertAdjacentHTML('beforeend',`<div class="bar-track" aria-hidden="true"><i style="width:${100*e.teams[i].points/e.teams[0].points}%"></i></div>`);});}
 if(tab==='records')renderRecords();
 try{history.replaceState(null,'','#edition='+year+'&section='+tab+(selectedTeam?'&equipe='+selectedTeam:''));}catch{}
};
function renderRecords(){const single=allAppearances().sort((a,b)=>b.points-a.points||b.year-a.year);const totals=cumulative();const block=(title,note,rows,total)=>`<section class="record-block"><h3>${title}</h3><p>${note}</p>`+table([['Rang'],['Joueur','name-col'],[total?'Éditions':'Édition'],['PJ'],['PTS']],rows.slice(0,10).map((p,i)=>`<tr><td class="rank">${i+1}</td><td class="name-col">${playerLink(p)}</td><td>${total?p.appearances:p.year}</td><td>${p.gp}</td><td class="pts">${p.points}</td></tr>`))+'</section>';
 $('#content').innerHTML=head('Les records du Mondial junior','Top 10 calculés sur les éditions 2024 à 2026 uniquement. Les points sont ceux du pool BHL, gardiens inclus.')+'<div class="records-grid">'+block('Une édition, une performance','Les meilleures récoltes individuelles dans une seule édition.',single,false)+block('Les pointeurs cumulés','Les points additionnés sur les trois éditions disponibles.',totals,true)+'</div><p class="note">Les noms sont regroupés sans tenir compte des accents, avec vérification de l’année de naissance. Les égalités de points sont affichées sans départage sportif supplémentaire.</p>';
}
showPlayer=function(name){if(year===2027){showUpcomingPlayer(name);return;}const seed=allAppearances().find(p=>norm(p.name)===norm(name));if(!seed)return;const appearances=allAppearances().filter(p=>playerKey(p)===playerKey(seed));const pts=appearances.reduce((n,p)=>n+p.points,0),gp=appearances.reduce((n,p)=>n+p.gp,0);
 $('#player-detail').innerHTML=`<header class="profile-header">${logo(seed.team)}<div><p class="eyebrow">FICHE MONDIAL JUNIOR BHL</p><h2 id="profile-title">${esc(seed.name)}</h2></div></header><div class="chips"><span class="chip">${appearances.length} édition${appearances.length>1?'s':''}</span><span class="chip">${gp} PJ</span><span class="chip">${pts} points cumulés</span></div><h3 class="subhead">Parcours dans le pool</h3><div class="profile-years">${appearances.map(p=>`<article class="profile-year"><strong>${logo(p.team)}${p.year} · ${esc(p.team.name)}</strong><p>${esc(p.position)} · Né en ${p.birthYear} · ${esc(p.height)} · ${p.weight} lb</p><p>${p.gp} PJ · ${p.role==='GAR'?`${p.wins} victoires · ${p.shutouts} blanchissages`:`${p.goals} buts · ${p.assists} passes`}</p><b>${p.points} points au pool</b><p>Équipe : ${p.team.rank}${p.team.rank===1?'re':'e'} place${p.team.rank<=3?' · '+['Or','Argent','Bronze'][p.team.rank-1]:''} · PDF ${p.year}, page ${p.sourcePage}</p></article>`).join('')}</div>`;
 $('#player-dialog').setAttribute('aria-labelledby','profile-title');$('#player-dialog').showModal();
};
$('#player-dialog').addEventListener('click',e=>{if(e.target===$('#player-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
const initialParams=new URLSearchParams(location.hash.slice(1));
if(DATA){const initialYear=Number(initialParams.get('edition'));if(initialYear===2027||DATA.editions.some(e=>e.year===initialYear)){year=initialYear;$('#year').value=year;}const initialTab=initialParams.get('section');if(['standings','teams','players','history','records','rules','sources','draft','bracket','live-standings','schedule'].includes(initialTab))tab=initialTab;const initialTeam=initialParams.get('equipe');if(initialTeam&&edition().teams.some(t=>t.id===initialTeam)){selectedTeam=initialTeam;tab='teams';}render();}


function setupEditionTabs(){
 const nav=document.createElement('nav');
 nav.className='edition-tabs';nav.setAttribute('aria-label','Éditions du Mondial junior');
 nav.innerHTML=[2027,...DATA.editions.map(e=>e.year)].map(value=>'<button type="button" data-edition="'+value+'">'+value+'</button>').join('');
 $('.heading').after(nav);
 nav.addEventListener('click',event=>{
  const button=event.target.closest('[data-edition]');if(!button)return;
  year=Number(button.dataset.edition);$('#year').value=year;selectedTeam=null;
  if(year===2027)tab='teams';render();
 });
}
function updateEditionTabs(){
 document.querySelectorAll('[data-tab="live-standings"],[data-tab="schedule"]').forEach(b=>{b.hidden=year!==2027;b.style.display=year!==2027?'none':''});
 document.querySelectorAll('[data-tab="teams"]').forEach(b=>{b.hidden=year===2027;b.style.display=year===2027?'none':''});
 document.querySelectorAll('[data-edition]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.edition)===year)));
}
function syncPublicHash(){
 history.replaceState(null,'','#edition='+year+'&section='+tab+(selectedTeam?'&equipe='+selectedTeam:''));
}
function prepareLiveEdition(published){
 const previous=DATA.editions.find(e=>e.year===2026);
 const known=previous.teams.flatMap(t=>t.players);
 const findOriginal=t=>previous.teams.find(old=>old.id===(t.archiveId||t.id)||norm(old.name)===norm(t.name));
 const merged=previous.teams.map(old=>published.find(t=>findOriginal(t)?.id===old.id)||{id:old.id,name:old.name,capacity:old.players.length,players:[]});
 merged.push(...published.filter(t=>!findOriginal(t)));
 liveEdition={year:2027,teams:merged.sort((a,b)=>a.name.localeCompare(b.name,'fr')).map(t=>{
  const old=findOriginal(t);
  return {...t,logo:t.id==='danglemark'?'logos/danglemark.png':old?.logo||'logos/BHLlogo.png',players:(t.players||[]).map(p=>{
   const original=known.find(x=>norm(x.name)===norm(p.name));
   return {...p,birthYear:p.birthYear||original?.birthYear||null,position:p.position||original?.position||'—',countryImage:original?.countryImage,role:p.position==='G'?'GAR':p.position==='D'?'DEF':'ATT'};
  })};
 })};
}
async function refreshPublicRosters(){
 if(liveLoading||!DATA)return;liveLoading=true;
 try{
  const {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}=await import('./bhl-supabase.js');
  const response=await fetch(SUPABASE_URL+'/rest/v1/bhl_wjc_public_rosters?year=eq.2027&select=payload,updated_at',{cache:'no-store',headers:{apikey:SUPABASE_PUBLISHABLE_KEY}});
  if(!response.ok)throw Error('Alignements temporairement indisponibles');
  const rows=await response.json();if(!rows[0])throw Error('Édition 2027 en préparation');
  const changed=liveUpdatedAt!==rows[0].updated_at||!!liveLoadError;
  lastLiveCheck=new Date();publicDraft=rows[0].payload.draft||null;publicMatchStats=rows[0].payload.matchStats||{};liveUpdatedAt=rows[0].updated_at;liveLoadError='';prepareLiveEdition(rows[0].payload.teams||[]);
  if(year===2027&&(changed||tab==='draft')){if(tab==='draft'&&draftView==='players'&&document.querySelector('#public-draft-list')){if(changed)drawPublicDraftList()}else render();}
 }catch(error){liveLoadError=error.message;if(year===2027)render();}
 finally{liveLoading=false;}
}
function upcomingRoster(players){
 if(!players.length)return '<p class="empty">Aucun joueur prévu pour le moment.</p>';
 return table([['Joueur','name-col'],['Position'],['Naissance'],['Pays'],['Statut']],players.map(p=>'<tr><td class="name-col">'+(epUrl(p)?'<a class="player-link wjc-ep-player" href="'+esc(epUrl(p))+'" target="_blank" rel="noopener noreferrer" title="Ouvrir la fiche Elite Prospects">'+esc(p.name)+'</a>':'<strong>'+esc(p.name)+'</strong>')+'</td><td>'+esc(p.position)+'</td><td>'+esc(p.birthYear||'—')+'</td><td>'+(p.country?esc(p.country):icon(p,'countryImage'))+'</td><td><span class="presence-badge">'+(p.source==='draft'?'Repêché en 2027':'Retour probable')+'</span></td></tr>'),'roster');
}
function renderUpcoming(){
 if(tab==='teams'){tab='players';selectedTeam=null;}
 const teams=liveEdition.teams,players=teams.flatMap(t=>t.players),capacity=teams.reduce((n,t)=>n+t.capacity,0);
 $('#podium').hidden=true;
 let summary=$('#edition-summary');if(!summary){summary=document.createElement('section');summary.id='edition-summary';summary.className='summary-grid';$('#podium').after(summary);}
 summary.innerHTML='<article class="summary-card"><small>Édition en préparation</small><strong>2027</strong><span>Effectifs prévisionnels de la BHL</span></article><article class="summary-card"><small>Joueurs prévus</small><strong>'+players.length+' / '+capacity+'</strong><span>'+teams.length+' équipes</span></article><article class="summary-card"><small>Places à combler</small><strong>'+Math.max(0,capacity-players.length)+'</strong><span>À compléter au repêchage</span></article>';
 $('#status').textContent=liveLoadError?'2027 · '+liveLoadError:liveUpdatedAt?'2027 · Alignements enregistrés dans le Portail Admin · actualisation automatique':'2027 · Chargement des alignements prévisionnels…';
 document.querySelectorAll('[data-tab]').forEach(b=>{
  if(b.dataset.tab==='standings')b.textContent='Vue d’ensemble';
  if(b.dataset.tab==='players')b.textContent='Équipes';
  b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
 });
 const c=$('#content');
 if(tab==='live-standings'){renderLiveStandings(c,teams);}else if(tab==='schedule'){renderTournamentSchedule(c);}else if(tab==='bracket'){if(!c.querySelector('#bracket-frame'))c.innerHTML='<iframe id="bracket-frame" title="Bracket Maker WJC 2027" src="bhl-wjc-bracket.html?v=format-labels-20261215" style="width:100%;height:85vh;border:0;border-radius:12px"></iframe>'; }else if(tab==='draft'){renderPublicDraft();
 }else if(tab==='teams'&&selectedTeam){
  const t=teams.find(t=>t.id===selectedTeam);
  if(!t){selectedTeam=null;renderUpcoming();return;}
  c.innerHTML='<div class="wjc-nation-team" data-nation="'+esc(t.id)+'"><button class="back" data-back>← Les équipes 2027</button><header class="team-hero">'+logo(t)+'<div><p class="eyebrow">ÉDITION 2027 · EFFECTIF EN PRÉPARATION</p><h2>'+esc(t.name)+'</h2><div class="chips"><span class="chip">'+t.players.length+' / '+t.capacity+' joueurs</span><span class="chip">'+Math.max(0,t.capacity-t.players.length)+' places à combler</span></div></div></header><h3 class="subhead">Patineurs</h3>'+upcomingRoster(t.players.filter(p=>p.role!=='GAR'))+'<h3 class="subhead">Gardiens</h3>'+upcomingRoster(t.players.filter(p=>p.role==='GAR'))+'</div>';
 }else if(tab==='teams'){
  c.innerHTML=head('Les équipes · 2027','Les joueurs présents sont ajoutés après enregistrement dans le Portail Admin.')+'<div class="team-grid">'+teams.map(t=>'<button class="team-card" data-team="'+esc(t.id)+'">'+logo(t)+'<div><h3>'+esc(t.name)+'</h3><p>'+t.players.length+' / '+t.capacity+' joueurs prévus</p><b>'+Math.max(0,t.capacity-t.players.length)+' places à combler →</b></div></button>').join('')+'</div>';
 }else if(tab==='players'){
  renderRosterGallery(c,teams);
 }else if(tab==='standings'){
  c.innerHTML=head('Les effectifs se construisent','Édition 2027 en préparation.')+table([['Équipe','team-col'],['Joueurs prévus'],['Places à combler']],teams.map(t=>'<tr><td class="team-col">'+teamLink(t)+'</td><td>'+t.players.length+' / '+t.capacity+'</td><td>'+Math.max(0,t.capacity-t.players.length)+'</td></tr>'));
 }else{
  baseRender();$('#podium').hidden=true;
  document.querySelectorAll('[data-tab]').forEach(b=>{if(b.dataset.tab==='standings')b.textContent='Vue d’ensemble';if(b.dataset.tab==='players')b.textContent='Équipes';});
  if(tab==='records')renderRecords();
  $('#status').textContent='Édition 2027 · Alignements en préparation';
 }
 updateEditionTabs();
}
function showUpcomingPlayer(name){
 const t=liveEdition.teams.find(t=>t.players.some(p=>p.name===name)),p=t?.players.find(p=>p.name===name);if(!p)return;
 $('#player-detail').innerHTML='<p class="eyebrow">ÉDITION 2027 · EFFECTIF PRÉVISIONNEL</p><h2 id="profile-title">'+esc(p.name)+'</h2><div class="profile-header">'+logo(t)+'<div><strong>'+esc(t.name)+'</strong><p>'+esc(p.position)+' · Naissance '+esc(p.birthYear||'non renseignée')+'</p><span class="presence-badge">'+(p.source==='draft'?'Repêché en 2027':'Retour probable')+'</span></div></div>';
 $('#player-dialog').setAttribute('aria-labelledby','profile-title');$('#player-dialog').showModal();
}
setInterval(()=>{if(!document.hidden)refreshPublicRosters();},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPublicRosters();});

let draftView='order',draftQuery='',draftPos='',draftSort=0,draftDir=1;
function renderPublicDraft(){
 const board=publicDraft,picks=board?.picks||[],done=board?.completed||0;
 const states={setup:'En préparation',open:'En cours',paused:'En pause',complete:'Terminé'};
 const current=picks[done],team=id=>liveEdition.teams.find(t=>t.id===id);
 const nextTeam=team(current?.teamId);
 const label=states[board?.status]||'Chargement';
 const headline=liveLoadError?'Connexion interrompue':board?.status==='open'&&current?'Au tour de '+(nextTeam?.name||'l’équipe suivante'):label;
 $('#content').innerHTML=head('Repêchage · 2027','Ordre officiel et sélections du pool du Championnat mondial junior.')+
 '<section class="draft-live-card"><div><span class="presence-badge">'+esc(label)+'</span><h3>'+esc(headline)+'</h3><p>'+
 (board?.status==='complete'?'Toutes les sélections ont été effectuées.':current?'Prochain choix : nº '+current.number:'L’ordre sera affiché après son enregistrement par l’administration.')+
 '</p></div><a class="draft-room-link" href="bhl-mondial-repechage.html?v=access-repair4">Accès des DG →</a></section>'+
 '<div class="draft-progress"><strong>'+done+' / '+picks.length+' choix effectués</strong><progress value="'+done+'" max="'+(picks.length||1)+'" aria-label="Progression du repêchage"></progress></div>'+
 (liveLoadError?'<p class="note" role="status">Actualisation interrompue. Les dernières données reçues restent affichées; nouvelle tentative automatique.</p>':'<p class="note">Actualisation automatique toutes les 5 secondes'+(lastLiveCheck?' · Vérifié à '+lastLiveCheck.toLocaleTimeString('fr-CA'):'')+'</p>')+
 (picks.length?table([['Choix'],['Équipe','team-col'],['Joueur','name-col'],['Position'],['Naissance'],['Pays'],['Statut']],picks.map((pick,i)=>{
 const t=team(pick.teamId),p=pick.player,isCurrent=i===done&&board.status!=='complete';
 return '<tr class="'+(isCurrent?'draft-current':'')+'"><td class="rank">'+pick.number+'</td><td class="team-col">'+(t?teamLink(t):esc(pick.teamId))+'</td><td class="name-col">'+(p?playerLink(p):'<span class="note">'+(isCurrent&&board.status==='open'?'Sélection en attente':'À venir')+'</span>')+'</td><td>'+esc(p?.position||'—')+'</td><td>'+esc(p?.birthYear||'—')+'</td><td>'+esc(p?.country||'—')+'</td><td><span class="presence-badge">'+(p?'Sélectionné':isCurrent?(board.status==='open'?'Au tour actuel':'Prochain choix'):'À venir')+'</span></td></tr>';
 })):'<p class="empty">'+(liveLoadError?'Le repêchage est temporairement indisponible.':board?'Aucun choix enregistré pour le moment.':'Chargement du repêchage…')+'</p>');
 const c=$('#content');const nav='<div class="public-draft-nav"><button data-draft-view="order" aria-pressed="'+(draftView==='order')+'">Ordre</button><button data-draft-view="players" aria-pressed="'+(draftView==='players')+'">Joueurs disponibles</button></div>';
 c.insertAdjacentHTML('afterbegin',nav);
 if(draftView==='players'){c.innerHTML=nav+'<div class="public-draft-filters"><label>Rechercher <input id="draft-search" placeholder="Nom, pays ou année" value="'+esc(draftQuery)+'"></label><label>Position <select id="draft-pos">'+[['','Toutes les positions'],['F','Attaquants'],['D','Défenseurs'],['G','Gardiens']].map(([v,l])=>'<option value="'+v+'" '+(draftPos===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label></div><div id="public-draft-list"></div>';drawPublicDraftList();c.querySelector('#draft-search').oninput=e=>{draftQuery=e.target.value;drawPublicDraftList()};c.querySelector('#draft-pos').onchange=e=>{draftPos=e.target.value;drawPublicDraftList()};}
 c.querySelectorAll('[data-draft-view]').forEach(b=>b.onclick=()=>{draftView=b.dataset.draftView;renderPublicDraft()});
}

function epUrl(p){try{const u=new URL(p?.epUrl||'');return u.protocol==='https:'&&['eliteprospects.com','www.eliteprospects.com'].includes(u.hostname)&&/^\/player\/\d+(?:\/|$)/.test(u.pathname)?u.href:'';}catch{return '';}}
function publicDraftCandidates(board){
 if(!board)return '';
 const block=(title,note,rows,pending)=>head(title,note)+(rows.length?table([['Joueur','name-col'],['Position'],['Naissance'],['Pays'],['Lien EP'],['Statut']],rows.map(p=>'<tr><td class="name-col"><strong>'+esc(p.name)+'</strong></td><td>'+esc(p.position||'—')+'</td><td>'+esc(p.birthYear||'—')+'</td><td>'+esc(p.country||'—')+'</td><td>'+(epUrl(p)?'<a href="'+esc(epUrl(p))+'" target="_blank" rel="noopener noreferrer">Profil EP ↗</a>':'—')+'</td><td><span class="'+(pending?'potential-badge':'presence-badge')+'">'+(pending?'Présence à confirmer':'Disponible au repêchage')+'</span></td></tr>')):'<p class="empty">'+(pending?'Les cibles seront affichées dès leur ajout par l’administration.':'La liste des joueurs disponibles sera ajoutée par l’administration.')+'</p>');
 return '<section class="draft-candidates">'+block('Cibles potentielles','Liste préliminaire · Ces présences restent à confirmer.',board.targets||[],true)+block('Joueurs disponibles','Banque de joueurs rendus disponibles par l’administration.',board.available||[],false)+'</section>';
}


function renderRosterGallery(c,teams){
 const flags={'canada':'ca','finlande':'fi','finland':'fi','tchequie':'cz','czechia':'cz','suede':'se','sweden':'se','etats-unis':'us','usa':'us','slovaquie':'sk','slovakia':'sk','suisse':'ch','switzerland':'ch','allemagne':'de','germany':'de','lettonie':'lv','latvia':'lv','norvege':'no','norway':'no'};
 const flag=p=>{const k=flags[norm(String(p.country||''))];return k?'<img class="gallery-flag" src="https://flagcdn.com/w80/'+k+'.png" alt="">': '';};
 const role=p=>{const pos=String(p.position||'').toUpperCase().split(/[ /,]+/);return pos.includes('G')||p.role==='GAR'?'GAR':pos.some(x=>['D','LD','RD'].includes(x))||p.role==='DEF'?'DEF':'ATT';};
 const playerCard=p=>{
 const names=String(p.name||'').trim().split(/\s+/),last=names.pop()||'',first=names.join(' ');
 const name='<span class="scout-first">'+esc(first)+'</span><strong class="scout-last">'+esc(last)+'</strong>';
 const st=p.tournamentStats||{},draft=p.nhlDraftLabel||[p.nhlDraftYear,p.nhlDraftRound?'R'+p.nhlDraftRound:'',p.nhlDraftOverall?'#'+p.nhlDraftOverall:''].filter(Boolean).join(' · ');
 const metrics=role(p)==='GAR'?[['PJ','gp'],['V','wins'],['ARR','saves'],['BL','shutouts'],['PTS BHL','poolPoints']]:[['PJ','gp'],['B','g'],['A','a'],['PTS','points'],['PTS BHL','poolPoints']];
 return '<div class="gallery-player scout-card"><div class="scout-head">'+flag(p)+'<div class="scout-name">'+(epUrl(p)?'<a href="'+esc(epUrl(p))+'" target="_blank" rel="noopener noreferrer">'+name+'</a>':name)+'</div><div class="scout-pos"><b>'+esc(p.position||'—')+'</b><small>'+esc(p.birthYear||'—')+'</small></div></div><div class="scout-bio" style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 10px"><div style="min-width:0">'+((draft||p.nhlOrganization)?'<div class="scout-draft-line" style="display:flex;align-items:center;gap:7px;padding:0;font-size:11px;grid-column:1/-1;min-height:26px">'+(/^[A-Z]{2,3}$/.test(String(p.nhlDraftTeam||'').toUpperCase())?'<img loading="lazy" src="logos/logos-nhl/'+esc(String(p.nhlDraftTeam).toUpperCase())+'.png" alt="'+esc(p.nhlOrganization||p.nhlDraftTeam)+'" style="width:26px;height:26px;object-fit:contain;flex-shrink:0" onerror="this.replaceWith(document.createTextNode(this.alt))">':'<b>'+esc(p.nhlOrganization||p.nhlDraftTeam||'')+'</b>')+'<span>'+esc(draft)+'</span></div>':'')+'</div><span style="white-space:nowrap;margin-left:auto">'+esc([p.height,p.weight].filter(Boolean).join(' · '))+'</span></div>'+(metrics.some(([l,k])=>st[k]!=null)?'<div class="scout-season" style="display:flex;justify-content:space-between;gap:5px;align-items:baseline"><span style="font-size:11px;letter-spacing:0;font-weight:600;text-transform:none">'+'Statistiques du tournoi'+'</span><span>'+'MONDIAL 2027'+'</span></div><div class="scout-stats">'+metrics.map(([l,k])=>'<div><b>'+esc(st[k]??'—')+'</b><small>'+l+'</small></div>').join('')+'</div>':'<div class="scout-season">Statistiques du tournoi en attente</div>')+'</div>';
 };
 const teamCard=(t,q)=>{const rows=t.players.filter(p=>norm(p.name+' '+p.position+' '+(p.country||'')).includes(q));if(q&&!rows.length)return '';const cap=Number(t.capacity)||10;return '<article class="wjc-nation-team gallery-team" data-nation="'+esc(t.id)+'"><header class="gallery-hero">'+logo(t)+'<div class="gallery-title"><small>MONDIAL JUNIOR · 2027</small><h2>'+esc(t.name)+'</h2><span>'+t.players.filter(p=>p.source==='draft').length+' repêchés · '+t.players.filter(p=>p.source!=='draft').length+' retours prévus</span></div><div class="gallery-count"><strong>'+t.players.length+' / '+cap+'</strong><span>joueurs</span><progress max="'+cap+'" value="'+t.players.length+'"></progress></div></header><div class="gallery-positions">'+[['ATT','Attaquants'],['DEF','Défenseurs'],['GAR','Gardiens']].map(([key,label])=>{const members=rows.filter(p=>role(p)===key);return '<section><h3>'+label+' <span>'+members.length+'</span></h3>'+ (members.length?members.map(p=>playerCard(p)).join(''):'<p class="gallery-empty">Aucun joueur</p>')+'</section>';}).join('')+'</div></article>';};
 c.innerHTML=head('Les alignements · 2027','')+'<div class="gallery-nav"><button type="button" data-gallery-team="">Toutes les équipes</button>'+teams.map(t=>'<button type="button" data-gallery-team="'+esc(t.id)+'" title="'+esc(t.name)+'">'+logo(t)+'<span>'+esc(t.name)+'</span></button>').join('')+'</div><div class="filters"><label>Recherche<input id="live-player-search" type="search" placeholder="Nom, position ou pays" value="'+esc(rosterGalleryQuery)+'"></label></div><div id="live-players" class="gallery-list"></div>';
 const filter=()=>{const q=norm(rosterGalleryQuery.trim());c.querySelectorAll('[data-gallery-team]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.galleryTeam===rosterGalleryTeam)));$('#live-players').innerHTML=teams.filter(t=>!rosterGalleryTeam||t.id===rosterGalleryTeam).map(t=>teamCard(t,q)).join('')||'<p class="empty">Aucun joueur pour cette recherche.</p>';};
 c.querySelectorAll('[data-gallery-team]').forEach(b=>b.onclick=()=>{rosterGalleryTeam=b.dataset.galleryTeam;filter();});$('#live-player-search').oninput=e=>{rosterGalleryQuery=e.target.value;filter();};filter();
}

function drawPublicDraftList(){
 const el=document.querySelector('#public-draft-list');if(!el)return;
 const flags={'canada':'ca','finlande':'fi','tchequie':'cz','suede':'se','etats-unis':'us','slovaquie':'sk','suisse':'ch','allemagne':'de','lettonie':'lv','norvege':'no'};
 const role=p=>/^(G|GK)$/.test(p.position)?'G':/^(D|LD|RD)/.test(p.position)?'D':'F';
 const rows=(publicDraft?.available||[]).filter(p=>(!draftPos||role(p)===draftPos)&&norm([p.name,p.country,p.birthYear].join(' ')).includes(norm(draftQuery)));
 const cols=[['Joueur',p=>p.name],['POS',p=>p.position],['Né',p=>p.birthYear],['Taille',p=>p.height],['Poids',p=>p.weight],['Repêchage',p=>p.nhlDraftLabel||[p.nhlDraftYear,p.nhlDraftRound&&p.nhlDraftOverall?p.nhlDraftRound+'-'+p.nhlDraftOverall:'',p.nhlDraftTeam].filter(Boolean).join(' ')],['Org.',p=>p.nhlOrganization],['Club',p=>p.club],['Ligue',p=>p.league],['PJ',p=>p.clubStats?.gp],...(draftPos==='G'?[['V',p=>p.clubStats?.wins],['MBA',p=>p.clubStats?.gaa],['%ARR',p=>p.clubStats?.savePct],['BL',p=>p.clubStats?.shutouts]]:[['B',p=>p.clubStats?.goals],['A',p=>p.clubStats?.assists],['PTS',p=>p.clubStats?.points],['PTS/PJ',p=>p.clubStats?.pointsPerGame]])];
 const get=cols[draftSort]?.[1]||cols[0][1];rows.sort((a,b)=>{let x=get(a),y=get(b);return x==null?y==null?0:1:y==null?-1:String(x).localeCompare(String(y),'fr',{numeric:true})*draftDir});
 el.innerHTML='<div class="public-draft-count"><strong>'+rows.length+' joueurs disponibles</strong><small>STATISTIQUES EN CLUB · 2026-2027</small></div><div class="public-draft-scroll"><table><thead><tr><th colspan="5" class="identity">IDENTITÉ</th><th colspan="2" class="nhl">LNH</th><th colspan="'+(cols.length-7)+'" class="stats">STATISTIQUES 2026-2027</th></tr><tr>'+cols.map(([l],i)=>'<th class="'+(i<5?'identity':i<7?'nhl':'stats')+'"><button data-draft-sort="'+i+'">'+l+(draftSort===i?(draftDir===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+rows.map(p=>'<tr>'+cols.map(([l,get],i)=>'<td>'+ (i===0?((flags[norm(p.country||'')]?'<img width="22" src="https://flagcdn.com/w80/'+flags[norm(p.country||'')]+'.png" alt=""> ':'')+(epUrl(p)?'<a href="'+esc(epUrl(p))+'" target="_blank" rel="noopener noreferrer">'+esc(p.name)+'</a>':esc(p.name))):esc(get(p)??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 el.querySelectorAll('[data-draft-sort]').forEach(b=>b.onclick=()=>{let i=Number(b.dataset.draftSort);draftDir=i===draftSort?-draftDir:1;draftSort=i;drawPublicDraftList()});
}

function renderLiveStandings(c,teams){
 const rows=teams.map(t=>({t,stats:t.players.map(p=>p.tournamentStats).filter(Boolean)}));
 const ready=rows.some(r=>r.stats.some(p=>Number.isFinite(p.poolPoints)));
 if(ready)rows.sort((a,b)=>b.stats.reduce((n,p)=>n+p.poolPoints,0)-a.stats.reduce((n,p)=>n+p.poolPoints,0));
 let last=null,rank=0;
 c.innerHTML=head('Classement · 2027',ready?'Points cumulés du tournoi · provisoire':'En attente des statistiques officielles du tournoi')+table([['Rang'],['Équipe','team-col'],['PJ cumulés'],['Points']],rows.map((r,i)=>{const pts=r.stats.reduce((n,p)=>n+p.poolPoints,0);if(pts!==last)rank=i+1;last=pts;return '<tr><td class="rank">'+(ready?rank:'—')+'</td><td class="team-col">'+logo(r.t)+' '+esc(r.t.name)+'</td><td>'+(ready?r.stats.reduce((n,p)=>n+p.gp,0):'—')+'</td><td class="pts">'+(ready?pts:'—')+'</td></tr>';}))+'<p class="note">Barème BHL : 1 point par point offensif, 2 par victoire de gardien, 3 par blanchissage. '+(ready?'Les données manquantes ne sont pas comptabilisées. '+rows.reduce((n,r)=>n+r.stats.length,0)+'/'+rows.reduce((n,r)=>n+r.t.players.length,0)+' joueurs renseignés.':'Les statistiques en club ne sont pas utilisées.')+'</p>';
}
let scheduleOpenGame=null;
let publicMatchStats={};
function schedulePlayers(a,b,countries,country,n){
 const match=publicMatchStats[n], teams=liveEdition?.teams||[];
 const list=teams.flatMap(t=>(t.players||[]).map(p=>({p,t})));
 const key=s=>norm(String(s||'')).replace(/[^a-z0-9]/g,'');
 const matches=(p,k)=>countries[k]&&[k,countries[k][0]].some(x=>key(x)===key(p.country));
 const owner=p=>list.find(x=>key(x.p.name)===key(p.name)&&key(x.p.country)===key(p.country));
 const miniLogo=t=>'<img class="wjc-match-logo" src="'+esc(t.logo)+'" alt="" width="32" height="20">';
 const val=v=>esc(String(v??'—'));
 const players=match?.players||[];
 const owned=players.filter(p=>owner(p));
 const cols=[['#','jerseyNumber'],['POS','position'],['PJ','gp'],['B','g'],['A','a'],['PTS','points'],['PTS BHL','poolPoints'],['Tirs','sog'],['+/-','plusMinus'],['PUN','pim'],['TG','toi'],['V','wins'],['BL','shutouts'],['ARR','saves'],['BC','ga']];
 const grid=(rows,withOwner)=>table([['Joueur','name-col'],...(withOwner?[['Équipe BHL']]:[]),...cols.map(x=>[x[0]])],rows.slice().sort((x,y)=>(y.poolPoints||0)-(x.poolPoints||0)||x.name.localeCompare(y.name,'fr')).map(p=>{const o=owner(p);return '<tr><td class="name-col"><strong>'+esc(p.name)+'</strong></td>'+(withOwner?'<td>'+(o?miniLogo(o.t)+' '+esc(o.t.name):'—')+'</td>':'')+cols.map(([l,k])=>'<td'+(k==='poolPoints'?' class="pts"':'')+'>'+val(p[k]??(k==='position'?o?.p.position:k==='jerseyNumber'?o?.p.jerseyNumber:null))+'</td>').join('')+'</tr>';}));
 const top=players.filter(p=>p.points>0).sort((x,y)=>y.points-x.points||y.g-x.g).slice(0,5);
 const totals=teams.map(t=>({t,pts:owned.filter(p=>owner(p)?.t.id===t.id).reduce((s,p)=>s+(p.poolPoints||0),0)})).filter(x=>owned.some(p=>owner(p)?.t.id===x.t.id)).sort((x,y)=>y.pts-x.pts);
 const roster=[a,b].map(k=>'<h3 class="subhead">'+country(k)+'</h3>'+table([['Joueur'],['Équipe BHL'],['POS']],list.filter(x=>matches(x.p,k)).map(({p,t})=>'<tr><td>'+esc(p.name)+'</td><td>'+miniLogo(t)+' '+esc(t.name)+'</td><td>'+val(p.position)+'</td></tr>'))).join('');
 if(!match)return '<div class="wjc-match-detail">'+roster+'<p class="note">Statistiques du match en attente.</p></div>';
 return '<div class="wjc-match-detail"><div class="wjc-scoreboard">'+country(a)+' <span style="font-size:30px">'+val(match.score?.[0])+' – '+val(match.score?.[1])+'</span> '+country(b)+'</div><div class="chips" style="justify-content:center"><span class="chip">Final</span><span class="chip">Match '+n+'</span></div><h3 class="subhead">Meilleurs pointeurs</h3>'+table([['Joueur'],['Pays'],['B'],['A'],['PTS']],top.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+esc(p.country)+'</td><td>'+p.g+'</td><td>'+p.a+'</td><td class="pts">'+p.points+'</td></tr>'))+'<h3 class="subhead">Production des équipes BHL</h3><div class="wjc-production">'+totals.map(({t,pts})=>'<span class="wjc-production-item">'+miniLogo(t)+'<span>'+esc(t.name)+'</span><b>'+pts+'</b></span>').join('')+'</div><details open><summary style="padding:12px 0;font-weight:700">Joueurs BHL · '+owned.length+'</summary>'+grid(owned,true)+'</details><details><summary style="padding:12px 0;font-weight:700">Statistiques du match</summary>'+[a,b].map(k=>'<h3 class="subhead">'+country(k)+'</h3>'+grid(players.filter(p=>matches(p,k)),false)).join('')+'</details><p class="note">Les tirets indiquent des statistiques non importées. Les meilleurs pointeurs ne sont pas des étoiles officielles.</p></div>';
}
function renderTournamentSchedule(c){
 const days=[
 ['2026-12-26','12:00 CZE NOR B;14:30 SWE FIN A;17:00 CAN SUI B;19:30 USA GER A'],
 ['2026-12-27','12:00 LAT CZE B;14:30 SVK SWE A;17:00 SUI NOR B;19:30 GER FIN A'],
 ['2026-12-28','14:30 SVK USA A;17:00 CAN LAT B'],
 ['2026-12-29','12:00 SUI CZE B;14:30 FIN USA A;17:00 NOR CAN B;19:30 SWE GER A'],
 ['2026-12-30','13:00 NOR LAT B;16:30 GER SVK A'],
 ['2026-12-31','12:00 LAT SUI B;14:30 FIN SVK A;17:00 CZE CAN B;19:30 USA SWE A'],
 ['2027-01-02','10:00 A5 B5 R;12:00 TBD TBD Q;14:30 TBD TBD Q;17:00 TBD TBD Q;19:30 TBD TBD Q'],
 ['2027-01-04','15:30 TBD TBD D;19:30 TBD TBD D'],
 ['2027-01-05','15:30 TBD TBD M;19:30 TBD TBD F']];
 const finalScores={1:[8,3],2:[2,5],3:[7,3],4:[6,3]};
 let gameNo=0;
 const countries={CZE:['Tchéquie','cz'],NOR:['Norvège','no'],SWE:['Suède','se'],FIN:['Finlande','fi'],CAN:['Canada','ca'],SUI:['Suisse','ch'],USA:['États-Unis','us'],GER:['Allemagne','de'],LAT:['Lettonie','lv'],SVK:['Slovaquie','sk']};
 const country=k=>countries[k]?'<img width="24" style="vertical-align:middle;margin-right:6px" src="https://flagcdn.com/w80/'+countries[k][1]+'.png" alt="">'+countries[k][0]:k==='TBD'?'À déterminer':k;
 const phase={A:'Groupe A',B:'Groupe B',R:'Relégation',Q:'Quart de finale',D:'Demi-finale',M:'Bronze',F:'Finale'};
 c.innerHTML='<style>.wjc-schedule{display:grid;gap:10px;min-width:0}.wjc-day{margin:12px 0 0;font-size:15px;font-weight:800;text-transform:capitalize}.wjc-game{border:1px solid #d9dee5;border-radius:10px;background:#fff;overflow:hidden;color:#182230}.wjc-game-button{width:100%;display:grid;grid-template-columns:76px minmax(0,1fr) 84px minmax(0,1fr) 90px;align-items:center;gap:10px;padding:12px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit}.wjc-game-button:hover{background:#f3f5f7}.wjc-game-button[aria-expanded=true]{background:#f2f4f7}.wjc-game-side{display:flex;align-items:center;gap:7px;min-width:0;font-weight:700}.wjc-game-side.away{justify-content:flex-end;text-align:right}.wjc-game-side img,.wjc-scoreboard img{width:30px!important;height:20px!important;object-fit:contain;flex-shrink:0;margin:0!important}.wjc-game-score{text-align:center;font-size:20px;font-weight:850;font-variant-numeric:tabular-nums}.wjc-game-meta{font-size:11px;color:#64748b}.wjc-game-status{text-align:right;font-size:11px;color:#64748b}.wjc-match-detail{padding:14px;min-width:0;white-space:normal;text-align:left;background:#f8fafc;border-top:1px solid #d9dee5}.wjc-match-detail .wjc-match-logo{width:32px!important;height:20px!important;max-width:32px!important;object-fit:contain;vertical-align:middle;flex-shrink:0}.wjc-scoreboard{display:flex;align-items:center;justify-content:center;gap:12px;padding:18px 8px;background:#fff;border:1px solid #e0e4ea;border-radius:10px;font-weight:800;flex-wrap:wrap}.wjc-production{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:6px}.wjc-production-item{display:flex;align-items:center;gap:8px;background:white;border:1px solid #e0e4ea;border-radius:7px;padding:7px 9px;font-size:12px}.wjc-production-item b{margin-left:auto;font-size:16px;color:#c00}.wjc-match-detail details{margin-top:10px;border:1px solid #e0e4ea;border-radius:8px;padding:0 10px;background:white;min-width:0}.wjc-match-detail summary{cursor:pointer}.wjc-match-detail table{font-size:12px}.wjc-match-detail td,.wjc-match-detail th{padding:6px 8px!important}.wjc-match-detail .subhead{margin:16px 0 8px}.wjc-game-panel[hidden]{display:none!important}@media(max-width:600px){.wjc-game-button{grid-template-columns:44px minmax(0,1fr) 56px minmax(0,1fr);gap:5px;padding:9px 6px;font-size:11px}.wjc-game-status{display:none}.wjc-game-side{gap:4px;flex-wrap:wrap}.wjc-game-side img{width:22px!important;height:15px!important}.wjc-game-score{font-size:16px}.wjc-match-detail{padding:8px}.wjc-production{grid-template-columns:repeat(auto-fit,minmax(140px,1fr))}.wjc-scoreboard{font-size:12px}}</style>'+head('Horaire · 2027','29 matchs · Heure du Québec (HE)')+'<div class="wjc-schedule">'+days.map(([day,games])=>'<h3 class="wjc-day">'+new Date(day+'T12:00:00Z').toLocaleDateString('fr-CA',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})+'</h3>'+games.split(';').map(g=>{const [time,a,b,p]=g.split(' ');const n=++gameNo;const score=publicMatchStats[n]?.score||finalScores[n];const dt=new Date(day+'T'+time+':00-06:00');return '<article class="wjc-game"><button type="button" class="wjc-game-button" data-schedule-game="'+n+'" aria-expanded="'+(scheduleOpenGame===n)+'"><span class="wjc-game-meta">#'+n+'<br>'+dt.toLocaleTimeString('fr-CA',{hour:'2-digit',minute:'2-digit',timeZone:'America/Toronto'})+'</span><span class="wjc-game-side away">'+country(a)+'</span><span class="wjc-game-score">'+(score?score.join(' – '):'–')+'</span><span class="wjc-game-side">'+country(b)+'</span><span class="wjc-game-status">'+(score?'Final':phase[p])+' · ▾</span></button><div class="wjc-game-panel" data-schedule-detail="'+n+'" '+(scheduleOpenGame===n?'':'hidden')+'>'+schedulePlayers(a,b,countries,country,n)+'</div></article>';}).join('')).join('')+'</div>'+'<p class="note"><a href="https://www.iihf.com/tournaments/2027/iihf-world-junior-championship-2027/games" target="_blank" rel="noopener">Horaire officiel et résultats IIHF ↗</a> · Les adversaires des séries seront confirmés par l’IIHF.</p>';
 c.querySelectorAll('[data-schedule-game]').forEach(btn=>btn.addEventListener('click',()=>{const n=Number(btn.dataset.scheduleGame);scheduleOpenGame=scheduleOpenGame===n?null:n;c.querySelectorAll('[data-schedule-detail]').forEach(row=>row.hidden=Number(row.dataset.scheduleDetail)!==scheduleOpenGame);c.querySelectorAll('[data-schedule-game]').forEach(b=>{const open=Number(b.dataset.scheduleGame)===scheduleOpenGame;b.setAttribute('aria-expanded',String(open));});}));
}

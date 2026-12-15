import {YEAR,available,summary,slug} from './bhl-wjc-draft-model.mjs?v=1';
export function initWjcDraftRoom(db,root){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=null,user=null,admin=false,channel=null,loading=false,busy=false,pending=null,view='available',query='',position='',country='',targetGroup='all',watchGroup='all',rosterId='',message='',messageError=false,bootId=0;
let archive=null,watchIds=[],watchVersion=null,watchSaving=false,watchDirty=false,watchNotice='';
const watchKey=()=>user?'bhl-wjc-watchlist-'+YEAR+'-'+user.id:'';
function loadWatchLocal(){try{const ids=JSON.parse(localStorage.getItem(watchKey())||'[]');return Array.isArray(ids)?[...new Set(ids.filter(x=>typeof x==='string'))].slice(0,250):[];}catch{return [];}}
function saveWatchLocal(){try{localStorage.setItem(watchKey(),JSON.stringify(watchIds));}catch{}}
async function loadWatch(){
 const local=loadWatchLocal();watchIds=local;watchNotice='';
 const uid=user?.id;if(!uid)return;
 const {data,error}=await db.from('bhl_wjc_watchlists').select('player_ids,updated_at').eq('user_id',uid).eq('year',YEAR).maybeSingle();
 if(user?.id!==uid)return;
 if(error){watchNotice='Synchronisation indisponible. Les modifications restent dans ce navigateur.';return;}
 if(data){watchIds=Array.isArray(data.player_ids)?data.player_ids.filter(x=>typeof x==='string').slice(0,250):[];watchVersion=data.updated_at;saveWatchLocal();}
 else if(local.length){watchIds=local;watchDirty=true;watchVersion=null;await syncWatch();}
 else {watchIds=[];watchVersion=null;}
}
async function syncWatch(){
 if(watchSaving||!user||!watchDirty)return;
 watchSaving=true;const uid=user.id;const snapshot=JSON.stringify(watchIds);watchDirty=false;
 try{
  let result;
  if(watchVersion){
   result=await db.from('bhl_wjc_watchlists').update({player_ids:JSON.parse(snapshot),updated_at:new Date().toISOString()}).eq('user_id',uid).eq('year',YEAR).eq('updated_at',watchVersion).select('updated_at').maybeSingle();
   if(!result.error&&!result.data){watchDirty=true;watchNotice='Ta liste a été modifiée sur un autre appareil. Recharge la page avant de continuer.';return;}
  }else{
   result=await db.from('bhl_wjc_watchlists').insert({user_id:uid,year:YEAR,player_ids:JSON.parse(snapshot)}).select('updated_at').single();
  }
  if(result.error)throw result.error;
  watchVersion=result.data.updated_at;if(JSON.stringify(watchIds)!==snapshot)watchDirty=true;watchNotice='';
 }catch(error){watchDirty=true;watchNotice='Synchronisation impossible : modifications conservées dans ce navigateur. Réessaie en actualisant la page.';}
 finally{watchSaving=false;if(watchDirty&&watchNotice==='')void syncWatch();if(user?.id===uid&&state)renderContent();}
}
function saveWatch(){saveWatchLocal();watchDirty=true;watchNotice='Enregistrement…';void syncWatch();return true;}
function watchButton(p,compact=false){const selected=watchIds.includes(p.id);return '<button type="button" class="wjc-watch-btn '+(selected?'is-watched':'')+'" data-watch-id="'+esc(p.id)+'" aria-pressed="'+selected+'" title="'+(selected?'Retirer de ma liste':'Ajouter à ma liste des cibles')+'">'+(compact?(selected?'★':'☆'):(selected?'★ Retirer':'☆ Ajouter'))+'</button>';}
const positionGroup=p=>{const positions=String(p?.position||'').toUpperCase().replaceAll('/',' ').split(/[,;\s]+/).filter(Boolean);return positions.some(x=>x==='G'||x==='GK'||x==='GOALIE')?'G':positions.some(x=>x==='D'||x==='LD'||x==='RD'||x==='DEF')?'D':'F';};
const groupFilter=(kind,value)=>'<div class="wjc-group-filter" role="group" aria-label="Filtrer par position">'+[['all','Tous'],['F','Attaquants'],['D','Défenseurs'],['G','Gardiens']].map(([id,label])=>'<button type="button" class="secondary '+(value===id?'is-active':'')+'" data-group-filter="'+kind+'" data-group-value="'+id+'" aria-pressed="'+(value===id)+'">'+label+'</button>').join('')+'</div>';
root.addEventListener('click',e=>{const btn=e.target.closest('[data-group-filter]');if(!btn||!root.contains(btn))return;const value=btn.dataset.groupValue;if(btn.dataset.groupFilter==='watch')watchGroup=value;else targetGroup=value;renderContent();});
const directEpName=p=>{const url=epLink(p);return url?'<a class="wjc-direct-ep" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" title="Ouvrir le profil Elite Prospects">'+esc(p.name)+' <span aria-hidden="true">↗</span></a>':'<strong>'+esc(p.name)+'</strong>';};
root.addEventListener('click',e=>{const b=e.target.closest('[data-watch-move]');if(!b||!root.contains(b)||!user)return;const index=watchIds.indexOf(b.dataset.watchMove);const delta=b.dataset.direction==='up'?-1:1;const next=index+delta;if(index<0||next<0||next>=watchIds.length)return;[watchIds[index],watchIds[next]]=[watchIds[next],watchIds[index]];saveWatch();renderContent();});
root.addEventListener('click',e=>{const btn=e.target.closest('[data-watch-id]');if(!btn||!root.contains(btn)||!user)return;const id=btn.dataset.watchId;if(watchIds.includes(id))watchIds=watchIds.filter(x=>x!==id);else watchIds.push(id);saveWatch();renderContent();const tab=root.querySelector('[data-view="watch"]');if(tab)tab.textContent='★ Ma liste des cibles ('+watchIds.length+')';});

const archiveRequest=fetch('data/wjc.json').then(response=>response.ok?response.json():null).then(data=>data?.editions?.find(edition=>edition.year===2026)).catch(()=>null);
const fields='year,status,config,selections,revision,updated_at';
const team=id=>state.config.teams.find(t=>t.id===id),player=id=>state.config.players.find(p=>p.id===id);
const current=()=>team(state.config.order[state.selections.length]);
const epLink=p=>{try{const u=new URL(p?.epUrl||'');return u.protocol==='https:'&&['eliteprospects.com','www.eliteprospects.com'].includes(u.hostname)&&/^\/player\/\d+(?:\/|$)/.test(u.pathname)?u.href:'';}catch{return '';}};
const profileName=p=>{const ep=epLink(p);return ep?'<a class="wjc-draft-ep-name" href="'+esc(ep)+'" target="_blank" rel="noopener noreferrer">'+esc(p.name)+'</a>':'<span class="wjc-draft-ep-name wjc-draft-name-static">'+esc(p.name)+'</span>';};
// WJC-only: EP links must win over any global BHL player-profile click handler, including mobile taps.
root.addEventListener('click',e=>{const a=e.target.closest('a.wjc-draft-ep-name,a.wjc-direct-ep');if(!a||!root.contains(a))return;const href=a.href;if(!href)return;e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();window.open(href,'_blank','noopener,noreferrer');},true);
root.addEventListener('touchend',e=>{const a=e.target.closest('a.wjc-draft-ep-name,a.wjc-direct-ep');if(!a||!root.contains(a))return;e.stopPropagation();},true);

const mine=t=>t?.dgIds.includes(user.id);
const myTurn=()=>state?.status==='open'&&current()&&(admin||mine(current()));
function stopChannel(){if(channel){db.removeChannel(channel);channel=null;}}
function tell(text,error=false){message=text;messageError=error;const el=root.querySelector('#wjc-room-status');if(el){el.textContent=text;el.className='wjc-status '+(error?'error':'ok');}}
async function boot(){const id=++bootId;stopChannel();state=null;user=null;pending=null;
 const {data:{user:me}}=await db.auth.getUser();if(id!==bootId)return;
 if(!me){root.innerHTML='<section class="wjc-card wjc-login"><h2>Connexion au portail DG</h2><p>Utilise ton compte BHL habituel.</p><form id="wjc-login"><label>Courriel<input name="email" type="email" autocomplete="email" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button>Se connecter</button></form><p id="wjc-room-status" class="wjc-status" role="status"></p><a href="bhl-espace-dg.html">Compte ou mot de passe oublié →</a></section>';root.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;const f=new FormData(e.currentTarget);const {error}=await db.auth.signInWithPassword({email:String(f.get('email')).trim(),password:f.get('password')});if(error){tell(error.message,true);b.disabled=false;}else await boot();};return;}
 const {data:p,error}=await db.from('bhl_profiles').select('role').eq('user_id',me.id).maybeSingle();if(id!==bootId)return;
 if(error||!['dg','admin'].includes(p?.role)){root.innerHTML='<div class="wjc-card">Accès réservé aux DG approuvés. <a href="bhl-espace-dg.html">Retour au portail</a></div>';return;}
 user=me;admin=p.role==='admin';archive=await archiveRequest;await refresh(true);void loadWatch().then(()=>{if(id===bootId&&state)render();}).catch(()=>{});if(id!==bootId||!state)return;
 channel=db.channel('wjc-room-'+YEAR).on('postgres_changes',{event:'UPDATE',schema:'public',table:'bhl_wjc_drafts',filter:'year=eq.'+YEAR},()=>refresh()).subscribe();
}
async function refresh(force=false){if(!user||loading)return;loading=true;const activeUser=user.id;
 try{const {data,error}=await db.from('bhl_wjc_drafts').select(fields).eq('year',YEAR).maybeSingle();if(error)throw error;if(user?.id!==activeUser)return;
  if(!data){state=null;root.innerHTML='<div class="wjc-card"><h2>Participation à confirmer</h2><p>Ton compte n’est pas encore associé à une équipe pour le Mondial junior 2027. L’administrateur peut t’ajouter dans la préparation du repêchage.</p><button class="secondary" id="wjc-recheck">Vérifier mon accès</button></div>';root.querySelector('button').onclick=()=>boot();return;}
  const changed=state&&data.revision!==state.revision;if(!force&&state?.revision===data.revision){syncStamp();return;}
  if(changed&&pending){pending=null;message='Le repêchage a changé : vérifie les disponibilités avant de confirmer un nouveau choix.';messageError=false;}
  state=data;render();
 }catch(error){tell('Actualisation impossible : '+error.message+'. Réessaie avant de choisir.',true);if(!state)root.innerHTML='<div class="wjc-card"><p>Chargement impossible. Réessaie depuis ton portail DG.</p><a href="bhl-espace-dg.html">Retour au portail</a></div>';}
 finally{loading=false;}
}
function syncStamp(){const el=root.querySelector('#wjc-sync');if(el)el.textContent='Actualisé à '+new Date().toLocaleTimeString('fr-CA',{timeZone:'America/Toronto'})+' · mises à jour automatiques';}
function teamIdentity(t){
 if(!t)return '';
 const original=archive?.teams.find(x=>x.id===(t.archiveId||t.id)||slug(x.name)===slug(t.name));
 const logo=original?.logo;
 return (logo&&/^logos\/[a-z0-9_-]+\.(png|webp)$/i.test(logo)?'<img class="wjc-logo" src="'+esc(logo)+'" alt="">':'')+'<span>'+esc(t.name)+'</span>';
}
function birthYear(p){
 return p.birthYear||archive?.teams.flatMap(t=>t.players).find(x=>slug(x.name)===slug(p.name))?.birthYear||'—';
}
function renderDashboard(){
 const own=summary(state.config,state.selections).filter(mine);
 const completed=state.selections.length;
 const percent=state.config.order.length?Math.round(completed/state.config.order.length*100):0;
 const upcoming=state.config.order.slice(completed,completed+5);
 const recent=state.selections.slice(-3).reverse();
 const cards=own.map(t=>{
  const index=state.config.order.findIndex((id,i)=>i>=completed&&id===t.id);
  const next=index<0?'Tous tes choix sont effectués':index===completed?'Ton équipe est la prochaine à choisir':'Prochain choix n° '+(index+1)+' · dans '+(index-completed)+' choix';
  return `<article class="wjc-own-card"><div class="wjc-team-identity">${teamIdentity(t)}</div><strong class="wjc-own-total">${t.capacity-t.remaining}<small> / ${t.capacity} joueurs</small></strong><p>${t.keepers.length} conservés · ${t.drafted.length} repêchés · <b>${t.remaining} à combler</b></p><span class="wjc-next-pick">${esc(next)}</span></article>`;
 }).join('');
 const queue=upcoming.map((id,i)=>'<li class="'+(i===0?'current':'')+'"><span class="wjc-pick-number">'+(completed+i+1)+'</span><span class="wjc-team-identity">'+teamIdentity(team(id))+'</span></li>').join('');
 const last=recent.map(p=>'<li><span class="wjc-pick-number">'+p.pick+'</span><div><strong>'+esc(player(p.playerId)?.name)+'</strong><small>'+esc(team(p.teamId)?.name)+'</small></div></li>').join('');
 return '<div class="wjc-draft-progress"><div><b>'+completed+' / '+state.config.order.length+' choix</b><span>'+percent+' %</span></div><progress value="'+completed+'" max="'+(state.config.order.length||1)+'" aria-label="Progression du repêchage"></progress></div>'+
 '<div class="wjc-room-dashboard">'+(cards?'<div class="wjc-own-teams">'+cards+'</div>':'')+'<section class="wjc-queue"><h3>Prochains choix</h3><ol>'+ (queue||'<li>Ordre complété ou en préparation.</li>')+'</ol></section><section class="wjc-recent"><h3>Dernières sélections</h3><ol>'+(last||'<li>La première sélection apparaîtra ici.</li>')+'</ol></section></div>';
}
function render(){
 const active=document.activeElement;
 const focusedId=root.contains(active)?active.id:'';
 const caret=focusedId==='wjc-search'?active.selectionStart:null;
 const scrolls=Array.from(root.querySelectorAll('.wjc-scroll'),el=>el.scrollTop);
 const c=state.config,next=current(),done=state.selections.length,own=c.teams.filter(mine),names={setup:'En préparation',open:'En cours',paused:'En pause',complete:'Terminé'};
 root.innerHTML=`<div class="wjc-hero"><span class="wjc-kicker">POOL BHL · ${YEAR}</span><h2>${state.status==='open'?(myTurn()?'C’est à toi de choisir':'Au tour de '+esc(next?.name||'l’équipe suivante')):names[state.status]}</h2><p>${state.status==='open'?'Choix '+(done+1)+' sur '+c.order.length+' · '+esc(next?.name):state.status==='complete'?'Toutes les sélections ont été enregistrées.':state.status==='paused'?'Les sélections reprendront lorsque l’administration rouvrira le repêchage.':'L’administration prépare les effectifs et l’ordre des choix.'}</p></div><div class="wjc-row" style="margin:16px 0"><span>${admin?'Administration · tu peux choisir pour l’équipe au tour actuel.':own.length?'Mon équipe : '+esc(own.map(t=>t.name).join(' · ')):''}</span><button class="secondary" id="wjc-refresh">Actualiser</button>${admin?'<a class="wjc-link" href="bhl-admin-dg.html#mondial">Gérer le repêchage</a>':''}</div>${renderDashboard()}<div class="wjc-pills"><span><b>${done} / ${c.order.length}</b> choix faits</span><span><b>${available(c,state.selections).length}</b> joueurs disponibles</span><span><b>${c.players.filter(p=>p.keeperTeamId).length}</b> joueurs conservés</span></div><p id="wjc-room-status" role="status" class="wjc-status ${messageError?'error':''}">${esc(message||'Choisis un joueur dans la liste, puis confirme sa sélection. Les effectifs et l’ordre se mettent à jour automatiquement.')}</p><div id="wjc-confirm-area"></div><div class="wjc-tabs" aria-label="Sections du repêchage"><button data-view="available" class="secondary" aria-pressed="${view==='available'}">Joueurs disponibles</button><button data-view="watch" class="secondary" aria-pressed="${view==='watch'}">★ Ma liste des cibles (${watchIds.length})</button><button data-view="order" class="secondary" aria-pressed="${view==='order'}">Ordre et sélections</button><button data-view="rosters" class="secondary" aria-pressed="${view==='rosters'}">Effectifs des équipes</button></div><div id="wjc-room-content" class="wjc-card"></div><p id="wjc-sync" class="muted"></p>`;
 root.querySelector('#wjc-refresh').onclick=()=>refresh(true);root.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render();});renderContent();renderConfirm();syncStamp();
 root.querySelectorAll('.wjc-scroll').forEach((el,i)=>{el.scrollTop=scrolls[i]||0;});
 const replacement=focusedId&&root.querySelector('#'+CSS.escape(focusedId));
 if(replacement){replacement.focus({preventScroll:true});if(caret!==null)replacement.setSelectionRange(caret,caret);}
}
function renderContent(){const el=root.querySelector('#wjc-room-content'),c=state.config;
 if(view==='available'){
  el.innerHTML='<div class="wjc-row"><label>Rechercher<input id="wjc-search" type="search" placeholder="Nom, pays ou année" value="'+esc(query)+'"></label><label>Position<select id="wjc-position"><option value="">Toutes les positions</option><option value="F" '+(position==="F"?"selected":"")+'>Attaquants</option><option value="D" '+(position==="D"?"selected":"")+'>Défenseurs</option><option value="G" '+(position==="G"?"selected":"")+'>Gardiens</option></select></label><label>Pays<select id="wjc-country"><option value="">Tous les pays</option>'+[...new Set(available(c,state.selections).map(p=>String(p.country||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr')).map(v=>'<option value="'+esc(v)+'" '+(country===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label></div><div id="wjc-available-table"></div>';
  el.querySelector('#wjc-search').oninput=e=>{query=e.target.value;renderAvailable();};el.querySelector('#wjc-position').onchange=e=>{position=e.target.value;renderAvailable();};el.querySelector('#wjc-country').onchange=e=>{country=e.target.value;renderAvailable();};renderAvailable();
 }else if(view==='watch'){
  el.innerHTML='<h3>★ Ma liste des cibles</h3><p class="muted">Ta liste et son ordre sont liés à ton compte DG et synchronisés entre tes appareils. Les joueurs repêchés restent visibles avec leur statut.</p>'+groupFilter('watch',watchGroup)+'<button type="button" class="secondary" id="watch-rank">Ordre de préférence</button><div id="wjc-available-table"></div>';renderAvailable();
 }else if(view==='targets'){
  const targets=(c.targets||[]).filter(p=>targetGroup==='all'||positionGroup(p)===targetGroup);
  el.innerHTML='<h3>Cibles potentielles</h3><p class="muted">Liste préliminaire fournie par l’administration. Ces joueurs ne sont pas encore disponibles pour une sélection.</p>'+groupFilter('targets',targetGroup)+(targets.length?'<div class="wjc-scroll"><table><thead><tr><th>Joueur</th><th>Position</th><th>Naissance</th><th>Pays</th><th>Statut</th><th>Ma liste</th></tr></thead><tbody>'+targets.map(p=>'<tr><td>'+directEpName(p)+'</td><td>'+esc(p.position||'—')+'</td><td>'+esc(p.birthYear||'—')+'</td><td>'+esc(p.country||'—')+'</td><td><span class="wjc-probable-badge">Présence à confirmer</span></td><td>'+watchButton(p)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="wjc-empty">Aucun joueur pour ce filtre.</p>');
 }else if(view==='order')el.innerHTML='<h3>Ordre du repêchage</h3><div class="wjc-scroll"><table><thead><tr><th>Choix</th><th>Équipe</th><th>Joueur</th><th>Position</th><th>Pays</th></tr></thead><tbody>'+c.order.map((id,i)=>{const p=player(state.selections[i]?.playerId);return `<tr class="${i===state.selections.length&&state.status!=='complete'?'current':mine(team(id))?'mine':''}"><td>${i+1}</td><td><span class="wjc-team-identity">${teamIdentity(team(id))}</span></td><td>${p?profileName(p):i===state.selections.length&&state.status==='open'?'Au tour actuel':'À venir'}</td><td>${esc(p?.position||'—')}</td><td>${esc(p?.country||'—')}</td></tr>`;}).join('')+'</tbody></table></div>';
 else{
  if(!c.teams.some(t=>t.id===rosterId))rosterId=c.teams.find(mine)?.id||c.teams[0]?.id||'';
  el.innerHTML='<label>Équipe<select id="wjc-roster-team">'+c.teams.map(t=>`<option value="${esc(t.id)}" ${rosterId===t.id?'selected':''}>${esc(t.name)}</option>`).join('')+'</select></label><div id="wjc-roster"></div>';
  el.querySelector('select').onchange=e=>{rosterId=e.target.value;renderRoster();};renderRoster();
 }
}
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const draftFlag=country=>{const codes={'canada':'ca','finlande':'fi','finland':'fi','tchequie':'cz','czechia':'cz','suede':'se','sweden':'se','etats-unis':'us','usa':'us','slovaquie':'sk','slovakia':'sk','suisse':'ch','switzerland':'ch','allemagne':'de','germany':'de','lettonie':'lv','latvia':'lv','norvege':'no','norway':'no'};const key=slug(country||'');const code=codes[key]||({'republique-tcheque':'cz','united-states':'us','danemark':'dk','denmark':'dk','autriche':'at','austria':'at','ca':'ca','fi':'fi','cz':'cz','se':'se','us':'us','sk':'sk','ch':'ch','de':'de','lv':'lv','no':'no','dk':'dk','at':'at'})[key];return code?'<img class="wjc-country-flag" style="display:inline-block;width:20px;height:auto;vertical-align:middle" src="https://flagcdn.com/24x18/'+code+'.png" alt="">':'<span class="wjc-country-flag-fallback">•</span>';};
const nhlDraft=p=>p.nhlDraftLabel||((p.nhlDraftYear&&p.nhlDraftRound&&p.nhlDraftOverall&&p.nhlDraftTeam)?[p.nhlDraftYear,p.nhlDraftRound+'-'+p.nhlDraftOverall,p.nhlDraftTeam].join(' '):'—');
let sortKey='',sortDirection=1;
function renderAvailable(){
 const watching=view==='watch', eligible=new Set(available(state.config,state.selections).map(p=>p.id)), picked=new Set(state.selections.map(p=>p.playerId));
 const list=watching?watchIds.map(id=>player(id)||(state.config.targets||[]).find(p=>p.id===id)).filter(p=>p&&(watchGroup==='all'||positionGroup(p)===watchGroup)):available(state.config,state.selections).filter(p=>(!position||positionGroup(p)===position)&&(!country||String(p.country||'').trim()===country)&&norm(p.name+' '+p.country+' '+birthYear(p)+' '+nhlDraft(p)+' '+(p.nhlOrganization||'')+' '+(p.club||'')+' '+(p.league||'')).includes(norm(query)));
 const reorder=watching&&watchGroup==='all'&&(!sortKey||(sortKey==='rank'&&sortDirection===1));
 const goalie=watching?watchGroup==='G':position==='G';
 const cols=[['name','Joueur',p=>p.name],['position','POS',p=>p.position],['birth','Né',birthYear],['height','Taille',p=>p.height],['weight','Poids',p=>p.weight],['draft','Repêchage',nhlDraft],['org','Org.',p=>p.nhlOrganization],['club','Club',p=>p.club],['league','Ligue',p=>p.league],['gp','PJ',p=>p.clubStats?.gp],...(goalie?[['wins','V',p=>p.clubStats?.wins],['losses','D',p=>p.clubStats?.losses],['gaa','MBA',p=>p.clubStats?.gaa],['sv','%ARR',p=>p.clubStats?.savePct],['so','BL',p=>p.clubStats?.shutouts]]:[['g','B',p=>p.clubStats?.goals],['a','A',p=>p.clubStats?.assists],['pts','PTS',p=>p.clubStats?.points],['ppg','PTS/PJ',p=>p.clubStats?.pointsPerGame]])];
 if(watching)cols.push(['status','Statut',p=>picked.has(p.id)?'Déjà repêché':p.keeperTeamId?'Conservé':eligible.has(p.id)?'Disponible':'Présence à confirmer'],['rank','Rang',p=>watchIds.indexOf(p.id)+1],['order','Ordre',p=>watchIds.indexOf(p.id)+1]);
 const col=cols.find(c=>c[0]===sortKey);if(col)list.sort((a,b)=>{const x=col[2](a),y=col[2](b);if(x==null||x==='—')return y==null||y==='—'?0:1;if(y==null||y==='—')return -1;return String(x).localeCompare(String(y),'fr',{numeric:true})*sortDirection;});
 const el=root.querySelector('#wjc-available-table'), statCount=cols.length-7;
 el.innerHTML='<style>.wjc-rich-scroll{overflow:auto;max-height:70vh;isolation:isolate}.wjc-rich-scroll table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font-size:12px}.wjc-rich-scroll th,.wjc-rich-scroll td{white-space:nowrap;padding:8px 10px;text-align:center}.wjc-rich-scroll thead th{position:sticky;top:0;background:#333;color:white;z-index:3}.wjc-rich-scroll thead tr:nth-child(2) th{top:33px}.wjc-rich-scroll th button{background:transparent;color:inherit;border:0;padding:0;font:inherit;cursor:pointer}.wjc-rich-scroll .wjc-rich-name{position:sticky;left:0;background:#fff;text-align:left;z-index:2;box-shadow:2px 0 4px #0001}.wjc-rich-scroll thead .wjc-rich-name{background:#cc0000;z-index:4}.wjc-rich-scroll tbody tr:nth-child(even) td{background:#f5f5f5}.wjc-rich-scroll tbody td{color:#222;background:#fff}.wjc-rich-scroll .wjc-country-flag{width:20px;height:auto;vertical-align:middle}.wjc-rich-scroll .wjc-draft-btn{font-size:10px;padding:6px}.wjc-rich-scroll .wjc-watch-btn{font-size:10px}.wjc-inline-actions{display:inline-flex;gap:4px;align-items:center;margin-right:6px;vertical-align:middle}.wjc-rich-scroll .wjc-inline-actions button{box-sizing:border-box!important;width:26px!important;min-width:26px!important;max-width:26px!important;height:26px!important;min-height:26px!important;flex:0 0 26px!important;padding:0!important;margin:0!important;border-radius:5px!important;font-size:18px!important;letter-spacing:0!important;line-height:1!important;display:inline-flex;align-items:center;justify-content:center}.wjc-rich-scroll .wjc-inline-actions .wjc-watch-btn{background:#f1f1f1!important;color:#777!important;border:1px solid #ddd!important;box-shadow:none!important}.wjc-rich-scroll .wjc-inline-actions .wjc-watch-btn.is-watched{background:#fff4cf!important;color:#eab308!important;border-color:#eab308!important}@media(max-width:600px){.wjc-rich-scroll tbody td.wjc-rich-name{width:auto!important;max-width:none!important;min-width:0!important;font-size:12px!important;padding:7px 5px!important;white-space:nowrap!important}.wjc-rich-scroll td.wjc-rich-name .wjc-draft-ep-name{display:inline-block!important;vertical-align:middle;box-sizing:border-box;width:88px!important;max-width:88px!important;font-size:12px!important;line-height:1.2!important;white-space:normal!important;overflow-wrap:anywhere!important;text-align:left}.wjc-rich-scroll td.wjc-rich-name{overflow:visible!important}.wjc-rich-scroll .wjc-inline-actions{gap:3px;margin-right:4px}.wjc-rich-scroll .wjc-inline-actions button{width:23px!important;min-width:23px!important;max-width:23px!important;height:23px!important;min-height:23px!important;flex-basis:23px!important}.wjc-rich-scroll td.wjc-rich-name .wjc-country-flag{width:17px!important}} .wjc-favorite-after{margin-left:6px!important;margin-right:0!important}@media(max-width:600px){.wjc-rich-scroll tbody td{height:48px;box-sizing:border-box}.wjc-rich-scroll .wjc-inline-actions button{width:34px!important;min-width:34px!important;max-width:34px!important;height:34px!important;min-height:34px!important;flex-basis:34px!important;font-size:21px!important}.wjc-rich-scroll td.wjc-rich-name{padding:6px 5px!important}}@media(min-width:601px){.wjc-rich-scroll table{font-size:14px!important}.wjc-rich-scroll th,.wjc-rich-scroll td{font-size:14px!important;padding:9px 7px!important}.wjc-rich-scroll thead tr:nth-child(2) th{top:36px}.wjc-rich-scroll td.wjc-rich-name{width:1%!important;min-width:0!important;text-align:left!important}.wjc-rich-scroll td.wjc-rich-name .wjc-draft-ep-name{display:inline-block!important;vertical-align:middle;font-size:16px!important;max-width:none!important;width:auto!important;white-space:nowrap!important}.wjc-rich-scroll .wjc-inline-actions button{width:28px!important;min-width:28px!important;max-width:28px!important;height:28px!important;min-height:28px!important;flex-basis:28px!important}}</style><div class="wjc-player-list-head"><strong>'+list.length+' joueurs disponibles</strong><span>Statistiques en club · 2026-2027</span></div>'+(list.length?'<div class="wjc-scroll wjc-rich-scroll"><table><thead><tr><th colspan="5" style="background:#cc0000">IDENTITÉ</th><th colspan="2" style="background:#333">LNH</th><th colspan="'+statCount+'" style="background:#013254">STATISTIQUES 2026-2027</th></tr><tr>'+cols.map((c,i)=>'<th class="'+(i===0?'wjc-rich-name':'')+'" style="background:'+(i<5?'#cc0000':i<7?'#333':'#013254')+'"><button data-sort="'+c[0]+'">'+c[1]+(sortKey===c[0]?(sortDirection===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+list.map(p=>'<tr data-watch-row="'+esc(p.id)+'">'+cols.map((c,i)=>'<td class="'+(i===0?'wjc-rich-name':'')+'">'+(i===0?(reorder?'<button type="button" class="wjc-grip" data-grip="'+esc(p.id)+'" aria-label="Déplacer '+esc(p.name)+'" title="Glisser pour déplacer" style="touch-action:none;cursor:grab;background:#e8edf2;color:#243e53;border:0;border-radius:5px;padding:8px;vertical-align:middle">⠿</button> ':'')+'<span class="wjc-inline-actions"><button type="button" class="wjc-draft-btn" data-player="'+esc(p.id)+'" title="Repêcher" aria-label="Repêcher '+esc(p.name)+'" '+(!myTurn()||busy||!eligible.has(p.id)?'disabled':'')+'>+</button></span>'+draftFlag(p.country)+' '+profileName(p)+'<span class="wjc-inline-actions wjc-favorite-after">'+watchButton(p,true)+'</span>':watching&&c[0]==='order'?'<div class="wjc-watch-order">'+['up','down'].map(dir=>'<button type="button" data-watch-move="'+esc(p.id)+'" data-direction="'+dir+'" '+((dir==='up'?watchIds.indexOf(p.id)===0:watchIds.indexOf(p.id)===watchIds.length-1)?'disabled':'')+'>'+ (dir==='up'?'↑':'↓')+'</button>').join('')+'</div>':esc(c[2](p)??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="wjc-empty">Aucun joueur disponible pour ces filtres.</p>');
 const rankButton=root.querySelector('#watch-rank');if(rankButton)rankButton.onclick=()=>{sortKey='';sortDirection=1;watchGroup='all';renderContent();};
 if(reorder)el.querySelectorAll('[data-grip]').forEach(handle=>{handle.onpointerdown=e=>{
 if(e.button!==0||!user)return;e.preventDefault();const id=handle.dataset.grip,source=handle.closest('tr'),scroll=el.querySelector('.wjc-rich-scroll');let target=null,after=false,raf=0,y=e.clientY;
 handle.setPointerCapture(e.pointerId);source.style.opacity='.45';
 const ghost=document.createElement('div');ghost.setAttribute('aria-hidden','true');ghost.textContent='⠿ '+(list.find(p=>p.id===id)?.name||'');Object.assign(ghost.style,{position:'fixed',zIndex:'2147483647',pointerEvents:'none',background:'#013254',color:'white',border:'2px solid white',borderRadius:'9px',padding:'10px 15px',font:'700 15px Arial,sans-serif',boxShadow:'0 5px 18px #0004',maxWidth:'calc(100vw - 24px)',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'});document.body.appendChild(ghost);
 const moveGhost=(x,y)=>{const b=ghost.getBoundingClientRect();ghost.style.left=Math.max(8,Math.min(x+14,innerWidth-b.width-8))+'px';ghost.style.top=Math.max(8,Math.min(y-b.height-12,innerHeight-b.height-8))+'px';};moveGhost(e.clientX,e.clientY);
 const clear=()=>{if(target)target.style.outline='';};
 const locate=()=>{clear();target=[...el.querySelectorAll('tbody tr')].find(row=>{const b=row.getBoundingClientRect();return y>=b.top&&y<b.bottom;})||null;if(target===source)target=null;if(target){after=watchIds.indexOf(target.dataset.watchRow)>watchIds.indexOf(id);target.style.outline='2px solid #cc0000';target.style.outlineOffset='-2px';}};
 const tick=()=>{if(!handle.isConnected){finish(false);return;}const b=scroll.getBoundingClientRect();if(y<b.top+45)scroll.scrollTop-=10;else if(y>b.bottom-45)scroll.scrollTop+=10;locate();raf=requestAnimationFrame(tick);};
 const finish=commit=>{cancelAnimationFrame(raf);ghost.remove();clear();source.style.opacity='';handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;if(commit&&target&&handle.isConnected&&view==='watch'){const dest=target.dataset.watchRow;if(watchIds.includes(id)&&watchIds.includes(dest)){const next=watchIds.filter(x=>x!==id);next.splice(next.indexOf(dest)+(after?1:0),0,id);watchIds=next;saveWatch();renderContent();}}};
 handle.onpointermove=ev=>{y=ev.clientY;moveGhost(ev.clientX,y);locate();};handle.onpointerup=ev=>{y=ev.clientY;locate();finish(true);};handle.onpointercancel=handle.onlostpointercapture=()=>finish(false);raf=requestAnimationFrame(tick);
 };});
 el.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{if(sortKey===b.dataset.sort)sortDirection*=-1;else{sortKey=b.dataset.sort;sortDirection=1;}renderAvailable();});
 el.querySelectorAll('[data-player]').forEach(b=>b.onclick=()=>{if(!myTurn()||busy||!eligible.has(b.dataset.player))return;pending={playerId:b.dataset.player,revision:state.revision};renderConfirm();root.querySelector('#wjc-confirm').focus({preventScroll:true});});
}
function renderConfirm(){const el=root.querySelector('#wjc-confirm-area');if(!pending){el.replaceChildren();return;}const p=player(pending.playerId);el.innerHTML=`<div style="position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px"><div class="wjc-confirm" role="dialog" aria-modal="true" aria-labelledby="wjc-confirm-title" style="background:#fff;color:#222;width:min(100%,440px);max-height:90vh;overflow:auto;padding:24px;border-radius:12px;box-shadow:0 12px 40px #0005"><h3 id="wjc-confirm-title">Confirmer la sélection</h3><p>Êtes-vous certain de vouloir repêcher <b>${esc(p.name)}</b> ?</p><p> · ${esc(p.position)} · ${esc(p.country||'Pays non indiqué')}<br>Choix ${state.selections.length+1} pour <b>${esc(current()?.name)}</b>.</p><div class="wjc-row"><button id="wjc-confirm" style="background:#cc0000;color:white" ${busy?'disabled':''}>Confirmer la sélection</button><button id="wjc-cancel" class="secondary" ${busy?'disabled':''}>Annuler</button></div></div></div>`;
 el.querySelector('#wjc-cancel').onclick=()=>{pending=null;renderConfirm();};el.querySelector('#wjc-confirm').onclick=async()=>{if(busy||!pending)return;busy=true;const choice={...pending};renderConfirm();
  try{const {error}=await db.rpc('bhl_wjc_action',{p_year:YEAR,p_action:'pick',p_payload:{playerId:choice.playerId},p_revision:choice.revision});if(error)throw error;pending=null;tell('Sélection enregistrée : '+p.name+'.');await refresh(true);}
  catch(error){pending=null;tell('Sélection non confirmée : '+error.message,true);await refresh(true);}
  finally{busy=false;if(state)render();}
 };
}
function renderRoster(){
 const el=root.querySelector('#wjc-roster');
 const t=summary(state.config,state.selections).find(x=>x.id===rosterId);
 if(!t){el.textContent='Aucune équipe préparée.';return;}
 const keepers=t.keepers||[];
 const picks=t.drafted.map(x=>({...player(x.playerId),pick:x.pick})).filter(p=>p.id);
 const all=[...keepers,...picks];
 const group=p=>{const pos=String(p.position||'').toUpperCase().split(/[\\/ ,]+/);return pos.some(x=>['G','GK','GOALIE'].includes(x))?'G':pos.some(x=>['D','LD','RD'].includes(x))?'D':'F';};
 const playerCard=p=>{
 const names=String(p.name||'').trim().split(/\s+/),last=names.pop()||'',first=names.join(' ');
 const name='<span class="scout-first">'+esc(first)+'</span><strong class="scout-last">'+esc(last)+'</strong>';
 const st=p.clubStats||{},draft=p.nhlDraftLabel||[p.nhlDraftYear,p.nhlDraftRound?'R'+p.nhlDraftRound:'',p.nhlDraftOverall?'#'+p.nhlDraftOverall:''].filter(Boolean).join(' · ');
 const metrics=group(p)==='G'?[['PJ','gp'],['V','wins'],['MBA','gaa'],['%ARR','savePct'],['BL','shutouts']]:[['PJ','gp'],['B','goals'],['A','assists'],['PTS','points'],['PTS/PJ','pointsPerGame']];
 return '<div class="gallery-player scout-card"><div class="scout-head">'+draftFlag(p.country).replace('wjc-country-flag','gallery-flag').replace('24x18/','w80/')+'<div class="scout-name">'+(epLink(p)?'<a href="'+esc(epLink(p))+'" target="_blank" rel="noopener noreferrer">'+name+'</a>':name)+'</div><div class="scout-pos"><b>'+esc(p.position||'—')+'</b><small>'+esc(p.birthYear||'—')+'</small></div></div><div class="scout-bio" style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 10px"><div style="min-width:0">'+((draft||p.nhlOrganization)?'<div class="scout-draft-line" style="display:flex;align-items:center;gap:7px;padding:0;font-size:11px;grid-column:1/-1;min-height:26px">'+(/^[A-Z]{2,3}$/.test(String(p.nhlDraftTeam||'').toUpperCase())?'<img loading="lazy" src="logos/logos-nhl/'+esc(String(p.nhlDraftTeam).toUpperCase())+'.png" alt="'+esc(p.nhlOrganization||p.nhlDraftTeam)+'" style="width:26px;height:26px;object-fit:contain;flex-shrink:0" onerror="this.replaceWith(document.createTextNode(this.alt))">':'<b>'+esc(p.nhlOrganization||p.nhlDraftTeam||'')+'</b>')+'<span>'+esc(draft)+'</span></div>':'')+'</div><span style="white-space:nowrap;margin-left:auto">'+esc([p.height,p.weight].filter(Boolean).join(' · '))+'</span></div>'+(metrics.some(([l,k])=>st[k]!=null)?'<div class="scout-season" style="display:flex;justify-content:space-between;gap:5px;align-items:baseline"><span style="font-size:11px;letter-spacing:0;font-weight:600;text-transform:none">'+esc([p.club,p.league].filter(Boolean).join(' · '))+'</span><span>'+esc(st.season||'2026-27')+'</span></div><div class="scout-stats">'+metrics.map(([l,k])=>'<div><b>'+esc(st[k]??'—')+'</b><small>'+l+'</small></div>').join('')+'</div>':(p.club?'<div class="scout-season">'+esc([p.club,p.league].filter(Boolean).join(' · '))+'</div>':''))+'</div>';
 };

 const groups=[['F','Attaquants'],['D','Défenseurs'],['G','Gardiens']];
 const sections=groups.map(([key,label])=>{const members=all.filter(p=>group(p)===key);return '<section><h3>'+label+' <span>'+members.length+'</span></h3>'+(members.length?members.map(playerCard).join(''):'<p class="gallery-empty">Aucun joueur</p>')+'</section>';}).join('');
 el.innerHTML='<div class="wjc-roster-themed wjc-nation-team gallery-team" data-nation="'+esc(t.id)+'" data-team="'+esc(t.id)+'"><div class="wjc-roster-overview"><h3 class="wjc-team-identity">'+teamIdentity(t)+'</h3><div class="wjc-roster-totals"><strong>'+(t.capacity-t.remaining)+' / '+t.capacity+'</strong><span>'+keepers.length+' conservés</span><span>'+picks.length+' repêchés</span><span>'+t.remaining+' places libres</span></div></div><div class="gallery-positions">'+sections+'</div>';
}
const timer=setInterval(()=>{if(!document.hidden&&user)refresh();},5000);
const visibility=()=>{if(!document.hidden&&user)refresh();};document.addEventListener('visibilitychange',visibility);
const authListener=db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')setTimeout(()=>boot(),0);});
boot().catch(error=>{root.textContent='Chargement impossible : '+error.message;});

return {destroy(){clearInterval(timer);stopChannel();document.removeEventListener('visibilitychange',visibility);authListener.data.subscription.unsubscribe();}};
}

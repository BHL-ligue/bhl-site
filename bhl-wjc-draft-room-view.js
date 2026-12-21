import {lineupGroups,lineupSlotKey,validateLineup} from './bhl-wjc-lineups.mjs?v=extra-trio-20261220-1';
import {YEAR,available,summary,slug} from './bhl-wjc-draft-model.mjs?v=1';
export function initWjcDraftRoom(db,root){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=null,user=null,admin=false,channel=null,loading=false,busy=false,pending=null,view=location.hash==='#alignements'?'lineups':'available',query='',position='',country='',targetGroup='all',watchGroup='all',rosterId='',message='',messageError=false,bootId=0;
let simulation=false,liveSnapshot=null,adminMode=false;
let archive=null,watchIds=[],watchVersion=null,watchSaving=false,watchDirty=false,watchNotice='';
const watchNation=()=>state?.config?.teams?.find(t=>t.dgIds.includes(user?.id))?.id;
const watchKey=()=>user?'bhl-wjc-watchlist-'+YEAR+'-'+(watchNation()||user.id):'';
const watchTable=()=>watchNation()?'bhl_wjc_nation_watchlists':'bhl_wjc_watchlists';
const watchColumn=()=>watchNation()?'nation_id':'user_id';
const watchOwner=()=>watchNation()||user?.id;
function loadWatchLocal(){try{const ids=JSON.parse(localStorage.getItem(watchKey())||'[]');return Array.isArray(ids)?[...new Set(ids.filter(x=>typeof x==='string'))].slice(0,250):[];}catch{return [];}}
function saveWatchLocal(){try{localStorage.setItem(watchKey(),JSON.stringify(watchIds));}catch{}}
async function loadWatch(){
 const local=loadWatchLocal();watchIds=local;watchNotice='';
 const uid=user?.id;if(!uid)return;
 const {data,error}=await db.from(watchTable()).select('player_ids,updated_at').eq(watchColumn(),watchOwner()).eq('year',YEAR).maybeSingle();
 if(user?.id!==uid)return;
 if(error){watchNotice='Synchronisation indisponible. Les modifications restent dans ce navigateur.';return;}
 if(data){watchIds=Array.isArray(data.player_ids)?data.player_ids.filter(x=>typeof x==='string').slice(0,250):[];watchVersion=data.updated_at;saveWatchLocal();}
 else if(local.length&&!watchNation()){watchIds=local;watchDirty=true;watchVersion=null;await syncWatch();}
 else {watchIds=[];watchVersion=null;}
}
async function syncWatch(){
 if(watchSaving||!user||!watchDirty)return;
 watchSaving=true;const uid=user.id;const snapshot=JSON.stringify(watchIds);watchDirty=false;
 try{
  let result;
  if(watchVersion){
   result=await db.from(watchTable()).update({player_ids:JSON.parse(snapshot),updated_at:new Date().toISOString()}).eq(watchColumn(),watchOwner()).eq('year',YEAR).eq('updated_at',watchVersion).select('updated_at').maybeSingle();
   if(!result.error&&!result.data){watchDirty=true;watchNotice='Ta liste a été modifiée sur un autre appareil. Recharge la page avant de continuer.';return;}
  }else{
   result=await db.from(watchTable()).insert({[watchColumn()]:watchOwner(),year:YEAR,player_ids:JSON.parse(snapshot)}).select('updated_at').single();
  }
  if(result.error)throw result.error;
  watchVersion=result.data.updated_at;if(JSON.stringify(watchIds)!==snapshot)watchDirty=true;watchNotice='';
 }catch(error){watchDirty=true;watchNotice='Synchronisation impossible : modifications conservées dans ce navigateur. Réessaie en actualisant la page.';}
 finally{watchSaving=false;if(watchDirty&&watchNotice==='')void syncWatch();if(user?.id===uid&&state)renderContent();}
}
function saveWatch(){if(simulation)return true;saveWatchLocal();watchDirty=true;watchNotice='Enregistrement…';void syncWatch();return true;}
function watchButton(p,compact=false){const selected=watchIds.includes(p.id);return '<button type="button" class="wjc-watch-btn '+(selected?'is-watched':'')+'" data-watch-id="'+esc(p.id)+'" aria-pressed="'+selected+'" title="'+(selected?'Retirer de ma liste':'Ajouter à ma liste des cibles')+'">'+(compact?(selected?'★':'☆'):(selected?'★ Retirer':'☆ Ajouter'))+'</button>';}
const positionGroup=p=>{const positions=String(p?.position||'').toUpperCase().replaceAll('/',' ').split(/[,;\s]+/).filter(Boolean);return positions.some(x=>x==='G'||x==='GK'||x==='GOALIE')?'G':positions.some(x=>x==='D'||x==='LD'||x==='RD'||x==='DEF')?'D':'F';};
const visibleWatchIds=()=>watchIds.filter(id=>!state?.selections.some(p=>p.playerId===id));
function positionLimit(p){const t=current();if(!t||!p)return '';const g=positionGroup(p),max={F:6,D:3,G:1}[g],ids=new Set(state.selections.filter(x=>x.teamId===t.id).map(x=>x.playerId));const count=state.config.players.filter(x=>(x.keeperTeamId===t.id||ids.has(x.id))&&positionGroup(x)===g).length;return count>=max?({F:"Limite d’attaquants atteinte",D:"Limite de défenseurs atteinte",G:"Limite de gardiens atteinte"}[g]):'';}
const groupFilter=(kind,value)=>'<div class="wjc-group-filter" role="group" aria-label="Filtrer par position">'+[['all','Tous'],['F','Attaquants'],['D','Défenseurs'],['G','Gardiens']].map(([id,label])=>'<button type="button" class="secondary '+(value===id?'is-active':'')+'" data-group-filter="'+kind+'" data-group-value="'+id+'" aria-pressed="'+(value===id)+'">'+label+'</button>').join('')+'</div>';
root.addEventListener('click',e=>{const btn=e.target.closest('[data-group-filter]');if(!btn||!root.contains(btn))return;const value=btn.dataset.groupValue;if(btn.dataset.groupFilter==='watch')watchGroup=value;else targetGroup=value;renderContent();});
const directEpName=p=>{const url=epLink(p);return url?'<a class="wjc-direct-ep" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" title="Ouvrir le profil Elite Prospects">'+esc(p.name)+' <span aria-hidden="true">↗</span></a>':'<strong>'+esc(p.name)+'</strong>';};
root.addEventListener('click',e=>{const b=e.target.closest('[data-watch-move]');if(!b||!root.contains(b)||!user)return;const index=watchIds.indexOf(b.dataset.watchMove);const delta=b.dataset.direction==='up'?-1:1;const next=index+delta;if(index<0||next<0||next>=watchIds.length)return;[watchIds[index],watchIds[next]]=[watchIds[next],watchIds[index]];saveWatch();renderContent();});
root.addEventListener('click',e=>{const btn=e.target.closest('[data-watch-id]');if(!btn||!root.contains(btn)||!user)return;const id=btn.dataset.watchId;if(watchIds.includes(id))watchIds=watchIds.filter(x=>x!==id);else watchIds.push(id);saveWatch();renderContent();const tab=root.querySelector('[data-view="watch"]');if(tab)tab.textContent='★ Ma liste des cibles ('+visibleWatchIds().length+')';});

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
const myTurn=()=>!!(state&&current()&&((state.status==='open'&&(mine(current())||(admin&&(adminMode||simulation))))||(state.status==='paused'&&admin&&adminMode&&!simulation)));
function stopChannel(){if(channel){db.removeChannel(channel);channel=null;}}
function tell(text,error=false){message=text;messageError=error;const el=root.querySelector('#wjc-room-status');if(el){el.textContent=text;el.className='wjc-status '+(error?'error':'ok');}}
async function boot(){const id=++bootId;stopChannel();state=null;user=null;adminMode=false;pending=null;rosterId='';lineups={};lineupEdit=null;lineupError='';lineupLoaded=false;
 const {data:{user:me}}=await db.auth.getUser();if(id!==bootId)return;
 if(!me){root.innerHTML='<section class="wjc-card wjc-login"><h2>Connexion au portail DG</h2><p>Utilise ton compte BHL ou Invité CMJ.</p><form id="wjc-login"><label>Courriel<input name="email" type="email" autocomplete="email" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button>Se connecter</button></form><p id="wjc-room-status" class="wjc-status" role="status"></p><a href="bhl-espace-dg.html">Compte ou mot de passe oublié →</a></section>';root.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;const f=new FormData(e.currentTarget);const {error}=await db.auth.signInWithPassword({email:String(f.get('email')).trim(),password:f.get('password')});if(error){tell(error.message,true);b.disabled=false;}else await boot();};return;}
 const {data:p,error}=await db.from('bhl_profiles').select('role').eq('user_id',me.id).maybeSingle();if(id!==bootId)return;
 if(error||!['dg','admin','wjc_guest'].includes(p?.role)){root.innerHTML='<div class="wjc-card">Accès réservé aux DG approuvés. <a href="bhl-espace-dg.html">Retour au portail</a></div>';return;}
 user=me;admin=p.role==='admin';archive=await archiveRequest;await refresh(true);void loadLineups();void loadWatch().then(()=>{if(id===bootId&&state)render();}).catch(()=>{});if(id!==bootId||!state)return;
 channel=db.channel('wjc-room-'+YEAR).on('postgres_changes',{event:'UPDATE',schema:'public',table:'bhl_wjc_drafts',filter:'year=eq.'+YEAR},()=>refresh()).subscribe();
}
async function refresh(force=false){if(simulation){if(force)render();return;}if(!user||loading)return;loading=true;const activeUser=user.id;
 try{const {data,error}=await db.from('bhl_wjc_drafts').select(fields).eq('year',YEAR).maybeSingle();if(error)throw error;if(user?.id!==activeUser||simulation)return;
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
 const logo=t?.id==='danglemark'?'logos/danglemark.png':original?.logo;
 return (logo&&/^logos\/[a-z0-9_-]+\.(png|webp)$/i.test(logo)?'<img class="wjc-logo" src="'+esc(logo)+'" alt="">':'')+'<span>'+esc(t.name)+'</span>';
}
function birthYear(p){
 return p.birthYear||archive?.teams.flatMap(t=>t.players).find(x=>slug(x.name)===slug(p.name))?.birthYear||'—';
}
const nationPalette={'danglemark':['#b84b00','#ed781c'],'toedrago':['#00778c','#00a6bf'],'saucer-kingdom':['#1e3b72','#c62828'],'slapzerland':['#a91119','#e11b22'],'republihp-check':['#174b89','#d32132'],'republhip-check':['#174b89','#d32132'],'united-skates':['#134b86','#1465b8'],'goalivie':['#16713c','#279c4d'],'dekearagua':['#125c98','#177bc2'],'scoreway':['#a9252d','#e63a35'],'south-hatricka':['#145b3a','#1d914c']};
const nationFor=t=>t?.id==='danglemark'?{id:'danglemark',logo:'logos/danglemark.png'}:archive?.teams.find(x=>x.id===(t?.archiveId||t?.id)||slug(x.name)===slug(t?.name||''));
const nationColors=t=>nationPalette[nationFor(t)?.id||t?.id]||['#172b40','#344b62'];
const rowStyle=t=>{const [dark,light]=nationColors(t);return 'background:linear-gradient(110deg,'+dark+','+light+');border-left:4px solid '+dark+';color:#fff';};
function renderDashboard(){

 const completed=state.selections.length;
 const percent=state.config.order.length?Math.round(completed/state.config.order.length*100):0;
 const upcoming=state.config.order.slice(completed,completed+5);
 const recent=state.selections.slice(-5).reverse();
 const queue=upcoming.map((id,i)=>'<li class="'+(i===0?'current':'')+'" style="'+rowStyle(team(id))+'"><span class="wjc-pick-number">'+(completed+i+1)+'</span><span class="wjc-team-identity">'+teamIdentity(team(id))+'</span></li>').join('');
 const last=recent.map(p=>'<li style="'+rowStyle(team(p.teamId))+'"><span class="wjc-pick-number">'+p.pick+'</span><div><strong>'+esc(player(p.playerId)?.name)+'</strong><small class="wjc-team-identity">'+teamIdentity(team(p.teamId))+'</small></div></li>').join('');
 return '<div class="wjc-draft-progress"><div><b>'+completed+' / '+state.config.order.length+' choix</b><span>'+percent+' %</span></div><progress value="'+completed+'" max="'+(state.config.order.length||1)+'" aria-label="Progression du repêchage"></progress></div>'+
 '<div class="wjc-room-dashboard wjc-live-panels">'+'<section class="wjc-queue"><h3>Prochains choix</h3><ol>'+ (queue||'<li>Ordre complété ou en préparation.</li>')+'</ol></section><section class="wjc-recent"><h3>Dernières sélections</h3><ol>'+(last||'<li>La première sélection apparaîtra ici.</li>')+'</ol></section></div>';
}
function adminLimit(p,t,excluding=''){
 if(!t||!p)return 'Choix introuvable';
 const g=positionGroup(p),max={F:6,D:3,G:1}[g];
 const ids=new Set(state.selections.filter(s=>s.teamId===t.id&&s.playerId!==excluding).map(s=>s.playerId));
 const count=state.config.players.filter(x=>(x.keeperTeamId===t.id||ids.has(x.id))&&positionGroup(x)===g).length;
 return count>=max?({F:'Limite d’attaquants atteinte',D:'Limite de défenseurs atteinte',G:'Limite de gardiens atteinte'}[g]):'';
}
function adminPlayers(t,excluding){
 return available(state.config,state.selections).filter(p=>!adminLimit(p,t,excluding)).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
}
function adminOptions(players,selected){
 return '<option value="">Choisir un joueur…</option>'+players.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===selected?'selected':'')+'>'+esc(p.name+' · '+p.position+(p.country?' · '+p.country:''))+'</option>').join('');
}
function adminToggle(id){
 return admin&&!simulation?'<label class="wjc-admin-toggle" for="'+id+'"><input type="checkbox" id="'+id+'" data-admin-mode '+(adminMode?'checked':'')+(busy?' disabled':'')+'> <span>Mode admin</span></label>':'';
}
function adminPanel(){
 if(!admin||simulation)return '';
 const status=state.status,next=current(),n=state.selections.length,canCorrect=['paused','complete'].includes(status);
 const button=(id,label,enabled,primary=false)=>'<button type="button" id="'+id+'" class="'+(primary?'':'secondary')+'"'+(!enabled||busy?' disabled':'')+'>'+label+'</button>';
 return '<section class="wjc-admin-strip'+(adminMode?' is-active':'')+'" aria-label="Administration du repêchage">'+adminToggle('wjc-admin-mode')+(adminMode?'<div class="wjc-room-admin-actions">'+(['setup','paused'].includes(status)?button('wjc-admin-open',status==='paused'?'Reprendre':'Démarrer le repêchage',!!next,true):status==='open'?button('wjc-admin-pause','Mettre en pause',true,true):'')+button('wjc-admin-undo','Annuler le dernier choix',canCorrect&&n>0)+button('wjc-sim-start','Simuler',true)+'</div><small class="wjc-admin-hint">'+(next&&['open','paused'].includes(status)?'Le + rouge sélectionne pour '+esc(next.name)+' · choix '+(n+1):status==='setup'?'Démarre le repêchage pour sélectionner.':'Repêchage terminé.')+'</small>':'')+'</section>';
}
async function adminAction(action,payload,question,expectedRevision=state?.revision){
 if(!admin||!adminMode||simulation||busy||loading||!state)return;
 const revision=expectedRevision,uid=user?.id;
 if(state.revision!==revision){tell('Le repêchage a changé. Réessaie avec les données actualisées.',true);return;}
 if(question&&!window.confirm(question))return;
 if(!admin||!adminMode||simulation||busy||user?.id!==uid||state.revision!==revision)return;
 busy=true;pending=null;render();
 try{
  const {error}=await db.rpc('bhl_wjc_action',{p_year:YEAR,p_action:action,p_payload:payload,p_revision:revision});if(error)throw error;
  tell({open:'Repêchage ouvert.',pause:'Repêchage mis en pause.',undo:'Dernier choix annulé.',replace_pick:'Sélection corrigée.'}[action]||'Action enregistrée.');
 }catch(error){tell('Action impossible : '+error.message,true);}
 finally{while(loading)await new Promise(resolve=>setTimeout(resolve,50));await refresh(true);busy=false;if(state)render();}
}
function bindAdminPanel(){
 if(!admin||simulation)return;
 const set=(id,fn)=>{const el=root.querySelector('#'+id);if(el)el.onclick=fn;};
 set('wjc-admin-open',()=>adminAction('open',{},state.status==='paused'?'Reprendre le repêchage officiel ?':'Démarrer le repêchage officiel pour tous les DG ?'));
 set('wjc-admin-pause',()=>adminAction('pause',{},'Mettre le repêchage officiel en pause ?'));
 set('wjc-admin-undo',()=>{const s=state.selections.at(-1);if(s)adminAction('undo',{},'Annuler le dernier choix (#'+s.pick+' · '+player(s.playerId)?.name+') ? Le joueur redeviendra disponible.');});
}
root.addEventListener('change',e=>{
 if(!e.target.matches('[data-admin-mode]')||!admin||simulation||busy)return;
 adminMode=e.target.checked;pending=null;render();
});
root.addEventListener('click',e=>{
 const btn=e.target.closest('[data-admin-replace-pick]');
 if(!btn||!root.contains(btn)||!admin||!adminMode||simulation||busy||loading||!['paused','complete'].includes(state.status))return;
 const s=state.selections.find(x=>String(x.pick)===btn.dataset.adminReplacePick);
 if(!s)return;
 const t=team(s.teamId),old=player(s.playerId),revision=state.revision,uid=user?.id;
 if(!t||!old)return;
 const candidates=adminPlayers(t,s.playerId),dialog=document.createElement('dialog');
 dialog.className='wjc-release-dialog wjc-admin-correction-dialog';
 dialog.setAttribute('aria-labelledby','wjc-correction-title');
 dialog.innerHTML='<form method="dialog"><h2 id="wjc-correction-title">Modifier le choix #'+esc(s.pick)+'</h2><p><b>'+esc(t.name)+'</b><br>Joueur actuel : '+esc(old.name)+'</p><label for="wjc-correction-search">Rechercher un joueur</label><input id="wjc-correction-search" type="search" placeholder="Nom du joueur" autocomplete="off"><label for="wjc-correction-player">Nouveau joueur</label><select id="wjc-correction-player">'+adminOptions(candidates,'')+'</select><p class="wjc-correction-note">Le joueur remplacé redeviendra disponible.</p><div class="wjc-release-buttons"><button type="submit" value="cancel">Annuler</button><button type="submit" value="confirm" class="wjc-release-confirm" disabled>Confirmer le remplacement</button></div></form>';
 const search=dialog.querySelector('input'),select=dialog.querySelector('select'),confirm=dialog.querySelector('[value="confirm"]');
 search.oninput=()=>{const selected=select.value;select.innerHTML=adminOptions(candidates.filter(p=>norm(p.name).includes(norm(search.value))),selected);confirm.disabled=!select.value;};
 select.onchange=()=>{confirm.disabled=!select.value;};
 dialog.addEventListener('close',()=>{
  const p=player(select.value),confirmed=dialog.returnValue==='confirm';dialog.remove();
  if(btn.isConnected)btn.focus({preventScroll:true});
  if(!confirmed)return;
  if(!admin||!adminMode||simulation||busy||loading||user?.id!==uid||state.revision!==revision||!['paused','complete'].includes(state.status)){tell('Le repêchage a changé. Réessaie avec les données actualisées.',true);return;}
  if(!p||adminLimit(p,t,s.playerId)||!available(state.config,state.selections).some(x=>x.id===p.id))return;
  void adminAction('replace_pick',{pick:s.pick,oldPlayerId:s.playerId,playerId:p.id},null,revision);
 },{once:true});
 document.body.append(dialog);dialog.showModal();search.focus();
});
function render(){
 const active=document.activeElement;
 const focusedId=root.contains(active)?active.id:'';
 const caret=focusedId==='wjc-search'?active.selectionStart:null;
 const scrolls=Array.from(root.querySelectorAll('.wjc-scroll'),el=>({top:el.scrollTop,left:el.scrollLeft}));
 const c=state.config,next=current(),done=state.selections.length,own=c.teams.filter(mine),names={setup:'En préparation',open:'En cours',paused:'En pause',complete:'Terminé'};
 const colors=nationColors(next),logo=nationFor(next)?.logo,showTeam=state.status==='open'&&next;
 root.innerHTML=`<style>.wjc-live-banner{display:flex;align-items:center;gap:20px;padding:20px 24px;border-radius:14px;color:white;min-height:100px}.wjc-live-banner img{width:105px;max-width:22%;height:auto;object-fit:contain}.wjc-live-banner .wjc-kicker{color:#fff!important}.wjc-live-banner h2{color:white;margin:4px 0;font-size:clamp(20px,3vw,32px)}.wjc-live-banner p{margin:0;color:white}.wjc-live-number{margin-left:auto;text-align:right;white-space:nowrap}.wjc-live-number strong{font-size:30px}.wjc-live-panels{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px}.wjc-live-panels .wjc-queue,.wjc-live-panels .wjc-recent{min-height:0;padding:0;background:#e5ebf1;overflow:hidden}.wjc-live-panels h3{background:#172b40;color:white!important;padding:12px 15px;margin:0!important}.wjc-live-panels ol{padding:10px!important;margin:0!important}.wjc-live-panels li{padding:7px 9px;margin-bottom:5px;border-radius:5px}.wjc-live-panels .wjc-recent small img{width:24px;height:auto}@media(max-width:600px){.wjc-live-banner{gap:10px;padding:14px}.wjc-live-number strong{font-size:23px}.wjc-live-panels{grid-template-columns:1fr!important}}.wjc-live-panels{align-items:start!important;gap:14px!important}.wjc-live-panels .wjc-queue,.wjc-live-panels .wjc-recent{padding:0!important;background:#172b40!important;border:0!important;border-radius:12px!important;min-height:0!important;box-shadow:0 5px 14px #172b4020}.wjc-live-panels h3{padding:14px 16px!important;letter-spacing:1px;border-bottom:2px solid #cc0000}.wjc-live-panels ol{padding:8px!important;display:grid;gap:5px}.wjc-live-panels li{display:flex!important;align-items:center;gap:12px!important;margin:0!important;padding:8px 12px!important;border-radius:5px!important;min-height:44px;color:white!important}.wjc-live-panels li.current{outline:2px solid #eac54c;outline-offset:-2px}.wjc-live-panels .wjc-pick-number{background:#0004!important;color:white!important;font-size:19px!important;font-weight:800!important;min-width:36px;height:36px;display:grid;place-items:center}.wjc-live-panels .wjc-team-identity{color:white!important;gap:10px!important;font-size:15px!important;font-weight:700}.wjc-live-panels .wjc-team-identity img{width:43px!important;height:27px!important;object-fit:contain}.wjc-live-panels .wjc-recent li strong,.wjc-live-panels .wjc-recent li a{font-size:18px!important;color:white!important}.wjc-live-panels .wjc-recent li small{color:white!important;font-size:12px!important}.wjc-live-panels .wjc-recent li{min-height:76px}.wjc-live-panels .wjc-queue li,.wjc-live-panels .wjc-recent li{height:76px!important;min-height:76px!important;box-sizing:border-box!important}.wjc-live-panels .wjc-recent li strong,.wjc-live-panels .wjc-recent li strong *,.wjc-live-panels .wjc-recent li a,.wjc-live-panels .wjc-recent li .wjc-draft-ep-name{color:#fff!important;-webkit-text-fill-color:#fff!important;text-decoration-color:#fff!important}.wjc-live-panels .wjc-queue .wjc-team-identity,.wjc-live-panels .wjc-recent li strong{font-size:17px!important}.wjc-live-panels .wjc-queue li img,.wjc-live-panels .wjc-recent li img{width:43px!important;height:27px!important;object-fit:contain!important}.wjc-live-banner img,.wjc-live-panels .wjc-team-identity img,.wjc-live-panels li img{filter:drop-shadow(0 1px 2px rgba(0,0,0,.55)) drop-shadow(0 0 1px rgba(0,0,0,.35))!important}#wjc-room-status:empty{display:none!important}#wjc-room .wjc-draft-roster-hero{display:flex;align-items:center;gap:20px;padding:28px 26px;min-height:144px;box-sizing:border-box;color:#fff;border-bottom:4px solid var(--accent,var(--nation,#344b62))}#wjc-room .wjc-draft-roster-hero>img{width:132px;height:76px;object-fit:contain;filter:drop-shadow(0 2px 3px #0005)}#wjc-room .wjc-draft-roster-hero .gallery-title{flex:1}#wjc-room .wjc-draft-roster-hero small{color:white;font-weight:800;letter-spacing:1px}#wjc-room .wjc-draft-roster-hero h2{color:white;font-size:30px;margin:10px 0 0}#wjc-room .wjc-draft-roster-hero .gallery-count{display:grid;gap:7px;text-align:right;color:white}#wjc-room .wjc-draft-roster-hero .gallery-count strong{font-size:28px;color:white}#wjc-room .wjc-draft-roster-hero progress{width:100px;height:5px;accent-color:white}@media(max-width:600px){#wjc-room .wjc-draft-roster-hero{padding:16px 12px;gap:10px;min-height:100px}#wjc-room .wjc-draft-roster-hero>img{width:65px;height:42px}#wjc-room .wjc-draft-roster-hero h2{font-size:20px}#wjc-room .wjc-draft-roster-hero .gallery-count strong{font-size:20px}#wjc-room .wjc-draft-roster-hero progress{width:55px}}</style><div class="wjc-live-banner" style="background:linear-gradient(110deg,${colors[0]},${colors[1]})">${showTeam&&logo?'<img src="'+esc(logo)+'" alt="">':''}<div><span class="wjc-kicker">MONDIAL JUNIOR · ${YEAR}</span><h2>${showTeam?esc(next.name):names[state.status]}</h2><p>${showTeam?(mine(next)?'C’est à toi de choisir':'Au tour de choisir'):state.status==='complete'?'Toutes les sélections ont été enregistrées.':'Repêchage '+names[state.status].toLowerCase()}</p></div><div class="wjc-live-number"><strong>${showTeam?done+1:done} / ${c.order.length}</strong><p>${showTeam?'Choix actuel':'Choix faits'}</p></div></div><div class="wjc-row" style="margin:16px 0"><span>${admin?'Administration · tu peux choisir pour l’équipe au tour actuel.':own.length?'Mon équipe : '+esc(own.map(t=>t.name).join(' · ')):''}</span><button class="secondary" id="wjc-refresh">Actualiser</button>${admin?'<a class="wjc-link" href="bhl-admin-dg.html#mondial">Gérer le repêchage</a>':''}</div>${adminPanel()}<p id="wjc-room-status" role="status" class="wjc-status ${messageError?'error':''}">${esc(message||'')}</p>${renderDashboard()}<div id="wjc-confirm-area"></div><div class="wjc-tabs" aria-label="Sections du repêchage"><button data-view="available" class="secondary" aria-pressed="${view==='available'}">Joueurs disponibles</button><button data-view="watch" class="secondary" aria-pressed="${view==='watch'}">★ Ma liste des cibles (${visibleWatchIds().length})</button><button data-view="order" class="secondary" aria-pressed="${view==='order'}">Ordre et sélections</button><button data-view="rosters" class="secondary" aria-pressed="${view==='rosters'}">Effectif</button><button data-view="lineups" class="secondary" aria-pressed="${view==='lineups'}">Outil alignement</button></div><div id="wjc-room-content" class="wjc-card"></div><p id="wjc-sync" class="muted"></p>`;
 if(admin){
  const reset=()=>{state=structuredClone(liveSnapshot);state.selections=[];state.status=state.config.order.length?'open':'complete';pending=null;message='Simulation locale uniquement.';render();};
  if(simulation){
   const bar=document.createElement('div');bar.className='wjc-room-admin-simulation';bar.innerHTML='<strong>MODE SIMULATION — aucune sélection officielle</strong> <button id="wjc-sim-reset">Recommencer</button> <button id="wjc-sim-exit">Quitter</button>';root.prepend(bar);
   bar.querySelector('#wjc-sim-reset').onclick=()=>{if(!busy)reset();};
   bar.querySelector('#wjc-sim-exit').onclick=()=>{if(busy)return;simulation=false;state=liveSnapshot;liveSnapshot=null;pending=null;message='';watchIds=loadWatchLocal();render();void refresh(true);};
  }else{
   bindAdminPanel();
   const simStart=root.querySelector('#wjc-sim-start');if(simStart)simStart.onclick=()=>{if(!adminMode||busy||loading||watchSaving||watchDirty)return;liveSnapshot=structuredClone(state);simulation=true;adminMode=false;reset();};
  }
 }
 root.querySelector('#wjc-refresh').onclick=()=>refresh(true);root.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if(b.dataset.view==='rosters'&&view!=='rosters')rosterId='';view=b.dataset.view;render();});renderContent();renderConfirm();syncStamp();
 root.querySelectorAll('.wjc-scroll').forEach((el,i)=>{el.scrollTop=scrolls[i]?.top||0;el.scrollLeft=scrolls[i]?.left||0;});
 const replacement=focusedId&&root.querySelector('#'+CSS.escape(focusedId));
 if(replacement){replacement.focus({preventScroll:true});if(caret!==null)replacement.setSelectionRange(caret,caret);}
}
let lineups={},lineupCountry='',lineupEdit=null,lineupBusy=false,lineupFetching=false,lineupError='',lineupNotice='',lineupLoaded=false;
const lineupTable='bhl_wjc_lineups';
const countryColors={canada:'#b40018','etats-unis':'#194582',finlande:'#174b89',lettonie:'#8b2635',norvege:'#b71930',slovaquie:'#1750a0',suede:'#07569c',suisse:'#c51c27',tchequie:'#164781',allemagne:'#282828'};
const lineupPlayers=()=>[...state.config.players,...(state.config.targets||[]).filter(p=>!player(p.id))];
const lineupCountries=()=>[...new Set(lineupPlayers().map(p=>String(p.country||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
async function loadLineups(){
 if(!user||!state||lineupFetching||lineupBusy||simulation)return;
 lineupFetching=true;const uid=user.id;
 try{
  const {data,error}=await db.from(lineupTable).select('country,slots,status,source,updated_at').eq('year',YEAR);
  if(error)throw error;if(user?.id!==uid||lineupBusy)return;
  const next=Object.fromEntries((data||[]).map(x=>[x.country,x]));
  const changed=!lineupLoaded||JSON.stringify(next)!==JSON.stringify(lineups)||!!lineupError;lineupLoaded=true;
  lineups=next;lineupError='';
  if(changed&&!lineupEdit&&['lineups','available','watch'].includes(view))renderContent();
 }catch(e){if(user?.id===uid){const changed=!lineupError;lineupError='Alignements non accessibles : '+e.message;if(changed&&view==='lineups'&&!lineupEdit)renderContent();}}
 finally{lineupFetching=false;}
}
function beginPick(id){
 if(!myTurn()||busy||!available(state.config,state.selections).some(p=>p.id===id))return;
 const limit=positionLimit(player(id));if(limit){window.alert(limit);return;}
 pending={playerId:id,revision:state.revision,action:state.status==='paused'?'admin_pick':'pick'};renderConfirm();root.querySelector('#wjc-confirm').focus({preventScroll:true});
}
function renderLineups(el){
 const countries=lineupCountries();if(!countries.includes(lineupCountry))lineupCountry=countries[0]||'';
 const key=slug(lineupCountry),roster=lineupPlayers().filter(p=>slug(p.country||'')===key).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
 const saved=lineups[key],edit=admin&&!simulation&&lineupEdit?.country===key?lineupEdit:null;
 const slots=edit?.slots||saved?.slots||{},color=countryColors[key]||'#172b40';
 const eligible=new Set(available(state.config,state.selections).map(p=>p.id));
 const cell=(row,i)=>{
  const k=lineupSlotKey(row,i),id=slots[k],p=roster.find(x=>x.id===id),g=row.groups?.[i]||row.group;
  if(edit){const options=roster.filter(p=>g==='S'?positionGroup(p)!=='G':positionGroup(p)===g);return '<label class="wjc-line-slot"><small>'+esc(row.positions[i])+'</small><select data-line-slot="'+k+'" aria-label="'+esc(row.label+' '+row.positions[i])+'"><option value="">À déterminer</option>'+options.map(p=>'<option value="'+esc(p.id)+'" '+(id===p.id?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>';}
  const owner=p&&team(p.keeperTeamId||state.selections.find(s=>s.playerId===p.id)?.teamId);
  return '<div class="wjc-line-slot"><small>'+esc(row.positions[i])+'</small>'+(p?'<div class="wjc-line-name">'+profileName(p)+'</div>'+(owner?'<span class="wjc-line-owner">'+teamIdentity(owner)+'</span>':'<div class="wjc-line-actions">'+(eligible.has(p.id)?'<button type="button" class="wjc-draft-btn" data-line-pick="'+esc(p.id)+'" aria-label="Repêcher '+esc(p.name)+'" '+(!myTurn()||busy?'disabled':'')+'>+</button>':'')+watchButton(p,true)+'</div>'):'<span class="muted">À déterminer</span>')+'</div>';
 };
 el.innerHTML='<div class="wjc-line-toolbar"><label>Nation<select id="wjc-line-country" '+(edit?'disabled':'')+'>'+countries.map(x=>'<option '+(x===lineupCountry?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>'+(admin&&!simulation&&!edit?'<button id="wjc-line-edit" '+(lineupError||!lineupLoaded?'disabled':'')+'>Modifier les alignements</button>':'')+'</div><header class="wjc-line-banner" style="background:'+color+'">'+draftFlag(lineupCountry).replace('24x18/','w160/')+'<div><h2>'+esc(lineupCountry)+'</h2><span>'+(!saved?'Alignement non renseigné':saved.status==='confirmed'?'Confirmé':'Projeté')+'</span></div></header>'+(lineupError?'<p class="wjc-status error">'+esc(lineupError)+'</p>':'')+(lineupNotice?'<p class="wjc-status">'+esc(lineupNotice)+'</p>':'')+(edit?'<div class="wjc-line-toolbar"><label>Statut<select id="wjc-line-status"><option value="projected" '+(edit.status==='projected'?'selected':'')+'>Projeté</option><option value="confirmed" '+(edit.status==='confirmed'?'selected':'')+'>Confirmé</option></select></label><label>Source<input id="wjc-line-source" maxlength="500" placeholder="Lien ou référence" value="'+esc(edit.source)+'"></label></div>':saved?'<p class="muted">Mis à jour le '+esc(new Date(saved.updated_at).toLocaleString('fr-CA',{timeZone:'America/Toronto'}))+(saved.source?' · Source : '+esc(saved.source):'')+'</p>':'')+lineupGroups.map(section=>'<section class="wjc-line-section"><h3 style="background:'+color+'">'+section.title+'</h3>'+section.rows.filter(row=>!row.optional||edit||row.positions.some((_,i)=>slots[lineupSlotKey(row,i)])).map(row=>'<div class="wjc-line-row"><b>'+row.label+'</b><div class="wjc-line-grid" style="--slots:'+(row.gridSlots||row.positions.length)+'">'+row.positions.map((_,i)=>cell(row,i)).join('')+'</div></div>').join('')+'</section>').join('')+(edit?'<div class="wjc-line-toolbar"><button id="wjc-line-save" '+(lineupBusy?'disabled':'')+'>Enregistrer et partager</button><button class="secondary" id="wjc-line-cancel" '+(lineupBusy?'disabled':'')+'>Annuler</button></div>':'');
 el.querySelector('#wjc-line-country').onchange=e=>{lineupCountry=e.target.value;lineupNotice='';renderContent();};
 el.querySelectorAll('[data-line-pick]').forEach(b=>b.onclick=()=>beginPick(b.dataset.linePick));
 if(!edit){const btn=el.querySelector('#wjc-line-edit');if(btn)btn.onclick=()=>{lineupNotice='';lineupEdit={country:key,slots:{...slots},status:saved?.status||'projected',source:saved?.source||'',version:saved?.updated_at||null};renderContent();};return;}
 el.querySelectorAll('[data-line-slot]').forEach(s=>s.onchange=()=>{edit.slots[s.dataset.lineSlot]=s.value;});
 el.querySelector('#wjc-line-status').onchange=e=>{edit.status=e.target.value;};
 el.querySelector('#wjc-line-source').oninput=e=>{edit.source=e.target.value;};
 el.querySelector('#wjc-line-cancel').onclick=()=>{lineupEdit=null;lineupNotice='';renderContent();};
 el.querySelector('#wjc-line-save').onclick=async()=>{
  if(lineupBusy||!admin||simulation)return;
  lineupBusy=true;lineupNotice='';renderContent();
  try{
   const clean=validateLineup(edit.slots,roster,positionGroup),payload={slots:clean,status:edit.status,source:edit.source.trim(),updated_at:new Date().toISOString()};
   const result=edit.version?await db.from(lineupTable).update(payload).eq('year',YEAR).eq('country',key).eq('updated_at',edit.version).select('country,slots,status,source,updated_at').maybeSingle():await db.from(lineupTable).insert({year:YEAR,country:key,...payload}).select('country,slots,status,source,updated_at').single();
   if(result.error)throw result.error;if(!result.data)throw Error('Une autre modification a été enregistrée. Annule et ouvre de nouveau l’éditeur.');
   lineups[key]=result.data;lineupEdit=null;lineupNotice='Alignement enregistré et partagé.';
  }catch(e){lineupNotice='Enregistrement impossible : '+e.message;}
  finally{lineupBusy=false;renderContent();void loadLineups();}
 };
}

function renderContent(){const el=root.querySelector('#wjc-room-content'),c=state.config;
 const previous=el.querySelector('.wjc-rich-scroll');const saved=previous?{top:previous.scrollTop,left:previous.scrollLeft}:null;
 el.style.setProperty('background','#edf1f4','important');
 if(view==='lineups'){renderLineups(el);return;}
 if(view==='available'){
  el.innerHTML='<div class="wjc-row"><label>Rechercher<input id="wjc-search" type="search" placeholder="Nom, pays ou année" value="'+esc(query)+'"></label><label>Position<select id="wjc-position"><option value="">Toutes les positions</option><option value="F" '+(position==="F"?"selected":"")+'>Attaquants</option><option value="D" '+(position==="D"?"selected":"")+'>Défenseurs</option><option value="G" '+(position==="G"?"selected":"")+'>Gardiens</option></select></label><label>Pays<select id="wjc-country"><option value="">Tous les pays</option>'+[...new Set(available(c,state.selections).map(p=>String(p.country||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr')).map(v=>'<option value="'+esc(v)+'" '+(country===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label></div><div id="wjc-available-table"></div>';
  el.querySelector('#wjc-search').oninput=e=>{query=e.target.value;renderAvailable();};el.querySelector('#wjc-position').onchange=e=>{position=e.target.value;renderAvailable();};el.querySelector('#wjc-country').onchange=e=>{country=e.target.value;renderAvailable();};renderAvailable(false,saved);
 }else if(view==='watch'){
  el.innerHTML='<h3>★ Ma liste des cibles</h3><p class="muted">Ta liste et son ordre sont liés à ton compte DG et synchronisés entre tes appareils. Les joueurs repêchés disparaissent automatiquement de cette liste.</p>'+groupFilter('watch',watchGroup)+'<button type="button" class="secondary" id="watch-rank">Ordre de préférence</button><div id="wjc-available-table"></div>';renderAvailable(false,saved);
 }else if(view==='targets'){
  const targets=(c.targets||[]).filter(p=>targetGroup==='all'||positionGroup(p)===targetGroup);
  el.innerHTML='<h3>Cibles potentielles</h3><p class="muted">Liste préliminaire fournie par l’administration. Ces joueurs ne sont pas encore disponibles pour une sélection.</p>'+groupFilter('targets',targetGroup)+(targets.length?'<div class="wjc-scroll"><table><thead><tr><th>Joueur</th><th>Position</th><th>Naissance</th><th>Pays</th><th>Statut</th><th>Ma liste</th></tr></thead><tbody>'+targets.map(p=>'<tr><td>'+directEpName(p)+'</td><td>'+esc(p.position||'—')+'</td><td>'+esc(p.birthYear||'—')+'</td><td>'+esc(p.country||'—')+'</td><td><span class="wjc-probable-badge">Présence à confirmer</span></td><td>'+watchButton(p)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="wjc-empty">Aucun joueur pour ce filtre.</p>');
 }else if(view==='order')el.innerHTML='<style>.wjc-order-board{border-radius:10px;overflow:auto}.wjc-order-board table{border-collapse:separate;border-spacing:0;width:100%;min-width:540px}.wjc-order-board th{background:#172b40!important;color:white!important;position:sticky;top:0;z-index:2;padding:12px!important}.wjc-order-board td{padding:8px 12px!important;border-bottom:3px solid white!important;color:#172b40!important;background:var(--row-tint)!important}.wjc-order-board td:first-child{border-left:4px solid var(--nation-dark);width:65px;text-align:center}.wjc-order-board .order-number{display:inline-grid;place-items:center;min-width:34px;height:32px;background:var(--nation-dark);color:white;border-radius:5px;font-size:16px;font-weight:800}.wjc-order-board .wjc-team-identity{font-weight:750;gap:9px}.wjc-order-board .wjc-team-identity img{width:42px;height:26px;object-fit:contain}.wjc-order-board .order-player a,.wjc-order-board .order-player span.wjc-draft-name-static{font-weight:750!important;color:#172b40!important;text-decoration:none!important;font-size:15px!important}.wjc-order-board .order-player a:hover{text-decoration:underline!important}.wjc-order-board .wjc-country-flag{width:22px;vertical-align:middle;margin-right:6px}.wjc-order-board .order-current td{background:var(--nation-dark)!important;color:white!important}.wjc-order-board .order-current .order-number{background:#ffffff25}.wjc-order-board .order-current .wjc-team-identity{color:white!important}.wjc-order-board .order-status{font-size:12px;font-weight:700;opacity:.8}.wjc-order-board .order-current .order-status{opacity:1;text-transform:uppercase}@media(max-width:600px){.wjc-order-board td{padding:7px!important}.wjc-order-board .wjc-team-identity img{width:30px}.wjc-order-board .order-player a,.wjc-order-board .order-player span.wjc-draft-name-static{font-size:13px!important}}</style><div class="wjc-order-header"><h3>Ordre du repêchage</h3>'+adminToggle('wjc-admin-order-mode')+'</div>'+(admin&&adminMode&&!simulation&&state.status==='open'?'<p class="wjc-admin-order-note">Mets le repêchage en pause pour modifier une sélection.</p>':'')+'<div class="wjc-scroll wjc-order-board"><table><thead><tr><th>Choix</th><th>Équipe</th><th>Joueur</th><th>Position</th><th>Pays</th></tr></thead><tbody>'+c.order.map((id,i)=>{const p=player(state.selections[i]?.playerId),t=team(id),[dark,light]=nationColors(t),active=i===state.selections.length&&state.status==='open';return `<tr class="${active?'order-current':''}" style="--nation-dark:${dark};--row-tint:${light}16"><td><span class="order-number">${i+1}</span></td><td><span class="wjc-team-identity">${teamIdentity(t)}</span></td><td class="order-player">${p?profileName(p)+(admin&&adminMode&&!simulation?'<button type="button" class="wjc-admin-edit-pick secondary" data-admin-replace-pick="'+(i+1)+'" '+(!['paused','complete'].includes(state.status)||busy?'disabled':'')+'>Modifier</button>':''):'<span class="order-status">'+(active?'● Au tour actuel':'À venir')+'</span>'}</td><td>${esc(p?.position||'—')}</td><td>${p?draftFlag(p.country)+esc(p.country||'—'):'—'}</td></tr>`;}).join('')+'</tbody></table></div>';
 else{
  const rosterTeams=[...c.teams].sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  if(!rosterTeams.some(t=>t.id===rosterId))rosterId=rosterTeams.find(mine)?.id||rosterTeams[0]?.id||'';
  el.innerHTML='<label>Équipe<select id="wjc-roster-team">'+rosterTeams.map(t=>`<option value="${esc(t.id)}" ${rosterId===t.id?'selected':''}>${esc(t.name)}</option>`).join('')+'</select></label><div id="wjc-roster"></div>';
  el.querySelector('select').onchange=e=>{rosterId=e.target.value;renderRoster();};renderRoster();
 }
}
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const draftFlag=country=>{const codes={'canada':'ca','finlande':'fi','finland':'fi','tchequie':'cz','czechia':'cz','suede':'se','sweden':'se','etats-unis':'us','usa':'us','slovaquie':'sk','slovakia':'sk','suisse':'ch','switzerland':'ch','allemagne':'de','germany':'de','lettonie':'lv','latvia':'lv','norvege':'no','norway':'no'};const key=slug(country||'');const code=codes[key]||({'republique-tcheque':'cz','united-states':'us','danemark':'dk','denmark':'dk','autriche':'at','austria':'at','ca':'ca','fi':'fi','cz':'cz','se':'se','us':'us','sk':'sk','ch':'ch','de':'de','lv':'lv','no':'no','dk':'dk','at':'at'})[key];return code?'<img class="wjc-country-flag" style="display:inline-block;width:20px;height:auto;vertical-align:middle" src="https://flagcdn.com/24x18/'+code+'.png" alt="">':'<span class="wjc-country-flag-fallback">•</span>';};
const nhlDraft=p=>p.nhlDraftLabel||((p.nhlDraftYear&&p.nhlDraftRound&&p.nhlDraftOverall&&p.nhlDraftTeam)?[p.nhlDraftYear,p.nhlDraftRound+'-'+p.nhlDraftOverall,p.nhlDraftTeam].join(' '):'—');
let sortKey='',sortDirection=1;
function renderAvailable(resetTop=false,saved=null){
 const previous=root.querySelector('.wjc-rich-scroll');const offset=saved||(previous?{top:previous.scrollTop,left:previous.scrollLeft}:null);
 const watching=view==='watch', eligible=new Set(available(state.config,state.selections).map(p=>p.id)), picked=new Set(state.selections.map(p=>p.playerId));
 const list=watching?visibleWatchIds().map(id=>player(id)||(state.config.targets||[]).find(p=>p.id===id)).filter(p=>p&&(watchGroup==='all'||positionGroup(p)===watchGroup)):available(state.config,state.selections).filter(p=>(!position||positionGroup(p)===position)&&(!country||String(p.country||'').trim()===country)&&norm(p.name+' '+p.country+' '+birthYear(p)+' '+nhlDraft(p)+' '+(p.nhlOrganization||'')+' '+(p.club||'')+' '+(p.league||'')).includes(norm(query)));
 const reorder=watching&&watchGroup==='all'&&(!sortKey||(sortKey==='rank'&&sortDirection===1));
 const goalie=watching?watchGroup==='G':position==='G';
 const cols=[['name','Joueur',p=>p.name],['position','POS',p=>p.position],['birth','Né',birthYear],['height','Taille',p=>p.height],['weight','Poids',p=>p.weight],['draft','Repêchage',nhlDraft],['org','Org.',p=>({'Toronto Maple Leafs':'TOR','Edmonton Oilers':'EDM'}[p.nhlOrganization]||p.nhlOrganization)],['club','Club',p=>p.club],['league','Ligue',p=>p.league],['gp','PJ',p=>p.clubStats?.gp],...(goalie?[['wins','V',p=>p.clubStats?.wins],['losses','D',p=>p.clubStats?.losses],['gaa','MBA',p=>p.clubStats?.gaa],['sv','%ARR',p=>p.clubStats?.savePct],['so','BL',p=>p.clubStats?.shutouts]]:[['g','B',p=>p.clubStats?.goals],['a','A',p=>p.clubStats?.assists],['pts','PTS',p=>p.clubStats?.points],['ppg','PTS/PJ',p=>p.clubStats?.pointsPerGame]])];
 cols.push(...cols.splice(5,2));
 const statCount=cols.length-7;
 if(watching)cols.push(['status','Statut',p=>picked.has(p.id)?'Déjà repêché':p.keeperTeamId?'Conservé':eligible.has(p.id)?'Disponible':'Présence à confirmer'],['rank','Rang',p=>watchIds.indexOf(p.id)+1],['order','Ordre',p=>watchIds.indexOf(p.id)+1]);
 const col=cols.find(c=>c[0]===sortKey);if(col)list.sort((a,b)=>{const x=col[2](a),y=col[2](b);if(x==null||x==='—')return y==null||y==='—'?0:1;if(y==null||y==='—')return -1;return String(x).localeCompare(String(y),'fr',{numeric:true})*sortDirection;});
 const el=root.querySelector('#wjc-available-table');
 el.innerHTML='<style>.wjc-rich-scroll{overflow:auto;max-height:70vh;isolation:isolate}.wjc-rich-scroll table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font-size:12px}.wjc-rich-scroll th,.wjc-rich-scroll td{white-space:nowrap;padding:8px 10px;text-align:center}.wjc-rich-scroll thead th{position:sticky;top:0;background:#333;color:white;z-index:3}.wjc-rich-scroll thead tr:nth-child(2) th{top:33px}.wjc-rich-scroll th button{background:transparent;color:inherit;border:0;padding:0;font:inherit;cursor:pointer}.wjc-rich-scroll .wjc-rich-name{position:sticky;left:0;background:#fff;text-align:left;z-index:2;box-shadow:2px 0 4px #0001}.wjc-rich-scroll thead .wjc-rich-name{background:#cc0000;z-index:4}.wjc-rich-scroll tbody tr:nth-child(even) td{background:#f5f5f5}.wjc-rich-scroll tbody td{color:#222;background:#fff}.wjc-rich-scroll .wjc-country-flag{width:20px;height:auto;vertical-align:middle}.wjc-rich-scroll .wjc-draft-btn{font-size:10px;padding:6px}.wjc-rich-scroll .wjc-watch-btn{font-size:10px}.wjc-inline-actions{display:inline-flex;gap:4px;align-items:center;margin-right:6px;vertical-align:middle}.wjc-rich-scroll .wjc-inline-actions button{box-sizing:border-box!important;width:26px!important;min-width:26px!important;max-width:26px!important;height:26px!important;min-height:26px!important;flex:0 0 26px!important;padding:0!important;margin:0!important;border-radius:5px!important;font-size:18px!important;letter-spacing:0!important;line-height:1!important;display:inline-flex;align-items:center;justify-content:center}.wjc-rich-scroll .wjc-inline-actions .wjc-watch-btn{background:#f1f1f1!important;color:#777!important;border:1px solid #ddd!important;box-shadow:none!important}.wjc-rich-scroll .wjc-inline-actions .wjc-watch-btn.is-watched{background:#fff4cf!important;color:#eab308!important;border-color:#eab308!important}@media(max-width:600px){.wjc-rich-scroll tbody td.wjc-rich-name{width:auto!important;max-width:none!important;min-width:0!important;font-size:12px!important;padding:7px 5px!important;white-space:nowrap!important}.wjc-rich-scroll td.wjc-rich-name .wjc-draft-ep-name{display:inline-block!important;vertical-align:middle;box-sizing:border-box;width:88px!important;max-width:88px!important;font-size:12px!important;line-height:1.2!important;white-space:normal!important;overflow-wrap:anywhere!important;text-align:left}.wjc-rich-scroll td.wjc-rich-name{overflow:visible!important}.wjc-rich-scroll .wjc-inline-actions{gap:3px;margin-right:4px}.wjc-rich-scroll .wjc-inline-actions button{width:23px!important;min-width:23px!important;max-width:23px!important;height:23px!important;min-height:23px!important;flex-basis:23px!important}.wjc-rich-scroll td.wjc-rich-name .wjc-country-flag{width:17px!important}} .wjc-favorite-after{margin-left:6px!important;margin-right:0!important}@media(max-width:600px){.wjc-rich-scroll tbody td{height:48px;box-sizing:border-box}.wjc-rich-scroll .wjc-inline-actions button{width:34px!important;min-width:34px!important;max-width:34px!important;height:34px!important;min-height:34px!important;flex-basis:34px!important;font-size:21px!important}.wjc-rich-scroll td.wjc-rich-name{padding:6px 5px!important}}@media(min-width:601px){.wjc-rich-scroll table{font-size:14px!important}.wjc-rich-scroll th,.wjc-rich-scroll td{font-size:14px!important;padding:9px 7px!important}.wjc-rich-scroll thead tr:nth-child(2) th{top:36px}.wjc-rich-scroll td.wjc-rich-name{width:1%!important;min-width:0!important;text-align:left!important}.wjc-rich-scroll td.wjc-rich-name .wjc-draft-ep-name{display:inline-block!important;vertical-align:middle;font-size:16px!important;max-width:none!important;width:auto!important;white-space:nowrap!important}.wjc-rich-scroll .wjc-inline-actions button{width:28px!important;min-width:28px!important;max-width:28px!important;height:28px!important;min-height:28px!important;flex-basis:28px!important}}</style><div class="wjc-player-list-head"><strong>'+list.length+' joueurs disponibles</strong><span>Statistiques en club · 2026-2027</span></div>'+(list.length?'<div class="wjc-scroll wjc-rich-scroll"><table><thead><tr><th colspan="5" style="background:#cc0000">IDENTITÉ</th><th colspan="'+statCount+'" style="background:#013254">STATISTIQUES 2026-2027</th><th colspan="2" style="background:#333">LNH</th>'+(watching?'<th colspan="3" style="background:#333">MA LISTE</th>':'')+'</tr><tr>'+cols.map((c,i)=>'<th class="'+(i===0?'wjc-rich-name':'')+'" style="background:'+(i<5?'#cc0000':i<5+statCount?'#013254':'#333')+'"><button data-sort="'+c[0]+'">'+c[1]+(sortKey===c[0]?(sortDirection===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+list.map(p=>'<tr data-watch-row="'+esc(p.id)+'">'+cols.map((c,i)=>'<td class="'+(i===0?'wjc-rich-name':'')+'">'+(i===0?(reorder?'<button type="button" class="wjc-grip" data-grip="'+esc(p.id)+'" aria-label="Déplacer '+esc(p.name)+'" title="Glisser pour déplacer" style="touch-action:none;cursor:grab;background:#e8edf2;color:#243e53;border:0;border-radius:5px;padding:8px;vertical-align:middle">⠿</button> ':'')+'<span class="wjc-inline-actions"><button type="button" class="wjc-draft-btn" data-player="'+esc(p.id)+'" title="Repêcher" aria-label="Repêcher '+esc(p.name)+'" '+(!myTurn()||busy||!eligible.has(p.id)?'disabled':'')+'>+</button></span>'+draftFlag(p.country)+' '+profileName(p)+'<span class="wjc-inline-actions wjc-favorite-after">'+watchButton(p,true)+'</span>':watching&&c[0]==='order'?'<div class="wjc-watch-order">'+['up','down'].map(dir=>'<button type="button" data-watch-move="'+esc(p.id)+'" data-direction="'+dir+'" '+((dir==='up'?watchIds.indexOf(p.id)===0:watchIds.indexOf(p.id)===watchIds.length-1)?'disabled':'')+'>'+ (dir==='up'?'↑':'↓')+'</button>').join('')+'</div>':i===1?'<span class="wjc-position-chip" style="display:inline-block;min-width:24px;padding:3px 6px;border-radius:5px;font-weight:700;background:'+({F:'#e0efff',D:'#ffe2e2',G:'#fff0b3'}[positionGroup(p)]||'#eee')+';color:'+({F:'#174b89',D:'#a91d28',G:'#795900'}[positionGroup(p)]||'#333')+'">'+esc(c[2](p)??'—')+'</span>':esc(c[2](p)??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="wjc-empty">Aucun joueur disponible pour ces filtres.</p>');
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
 const restored=el.querySelector('.wjc-rich-scroll');if(restored&&offset){restored.scrollLeft=offset.left;restored.scrollTop=resetTop?0:offset.top;}
 el.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{if(sortKey===b.dataset.sort)sortDirection*=-1;else{sortKey=b.dataset.sort;sortDirection=1;}renderAvailable(true);});
 el.querySelectorAll('[data-player]').forEach(b=>b.onclick=()=>beginPick(b.dataset.player));
}
function renderConfirm(){const el=root.querySelector('#wjc-confirm-area');if(!pending){el.replaceChildren();return;}const p=player(pending.playerId);el.innerHTML=`<div style="position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px"><div class="wjc-confirm" role="dialog" aria-modal="true" aria-labelledby="wjc-confirm-title" style="background:#fff;color:#222;width:min(100%,440px);max-height:90vh;overflow:auto;padding:24px;border-radius:12px;box-shadow:0 12px 40px #0005"><h3 id="wjc-confirm-title">Confirmer la sélection</h3><p>Êtes-vous certain de vouloir repêcher <b>${esc(p.name)}</b> ?</p><p> · ${esc(p.position)} · ${esc(p.country||'Pays non indiqué')}<br>Choix ${state.selections.length+1} pour <b>${esc(current()?.name)}</b>.</p><div class="wjc-row"><button id="wjc-confirm" style="background:#cc0000;color:white" ${busy?'disabled':''}>Confirmer la sélection</button><button id="wjc-cancel" class="secondary" ${busy?'disabled':''}>Annuler</button></div></div></div>`;
 el.querySelector('#wjc-cancel').onclick=()=>{pending=null;renderConfirm();};el.querySelector('#wjc-confirm').onclick=async()=>{if(busy||!pending||!myTurn()||state.revision!==pending.revision)return;const limit=positionLimit(player(pending.playerId));if(limit){pending=null;renderConfirm();window.alert(limit);return;}busy=true;const choice={...pending};renderConfirm();
  try{if(simulation){if(!myTurn()||!available(state.config,state.selections).some(x=>x.id===choice.playerId))throw Error('Choix indisponible');state.selections.push({playerId:choice.playerId,teamId:current().id,pick:state.selections.length+1});state.revision++;if(state.selections.length>=state.config.order.length)state.status='complete';pending=null;tell('Sélection simulée : '+p.name+'.');return;}const {error}=await db.rpc('bhl_wjc_action',{p_year:YEAR,p_action:choice.action,p_payload:{playerId:choice.playerId},p_revision:choice.revision});if(error)throw error;pending=null;tell('Sélection enregistrée : '+p.name+'.');await refresh(true);}
  catch(error){pending=null;tell('Sélection non confirmée : '+error.message,true);await refresh(true);}
  finally{busy=false;if(state)render();}
 };
}
const canRelease=(p,t)=>!!(p&&t&&user&&state?.status==='setup'&&state.selections.length===0&&!simulation&&p?.keeperTeamId===t?.id&&(admin||mine(t)));
let releasePromptOpen=false;
function confirmKeeperRelease(p,t){
 const question='Êtes-vous sûr de vouloir libérer « '+p.name+' » ?';
 const detail='Le joueur redeviendra disponible au repêchage et '+t.name+' recevra un choix supplémentaire.';
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');
  if(typeof dialog.showModal!=='function'){resolve(window.confirm(question+'\n\n'+detail));return;}
  dialog.className='wjc-release-dialog';dialog.setAttribute('aria-labelledby','wjc-release-title');dialog.setAttribute('aria-describedby','wjc-release-detail');
  dialog.innerHTML='<form method="dialog"><h2 id="wjc-release-title">'+esc(question)+'</h2><p id="wjc-release-detail">'+esc(detail)+'</p><div class="wjc-release-buttons"><button type="submit" value="cancel" autofocus>Annuler</button><button type="submit" value="confirm" class="wjc-release-confirm">Libérer le joueur</button></div></form>';
  const previous=document.activeElement;document.body.append(dialog);
  dialog.addEventListener('close',()=>{const accepted=dialog.returnValue==='confirm';dialog.remove();if(previous?.isConnected)previous.focus({preventScroll:true});resolve(accepted);},{once:true});
  try{dialog.showModal();}catch{dialog.remove();resolve(window.confirm(question+'\n\n'+detail));}
 });
}
root.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-release-keeper]');if(!btn||!root.contains(btn)||busy||loading||releasePromptOpen)return;
 const p=player(btn.dataset.releaseKeeper),t=team(p?.keeperTeamId);
 if(!canRelease(p,t))return;
 const revision=state.revision;
 releasePromptOpen=true;let confirmed=false;
 try{confirmed=await confirmKeeperRelease(p,t);}finally{releasePromptOpen=false;}
 if(!confirmed)return;
 while(loading)await new Promise(resolve=>setTimeout(resolve,50));
 if(busy||state?.revision!==revision||!canRelease(player(p.id),team(t.id))){tell('Le repêchage a changé. Vérifie l’effectif avant de confirmer une nouvelle libération.',true);return;}
 busy=true;renderRoster();
 try{
  const {error}=await db.rpc('bhl_wjc_action',{p_year:YEAR,p_action:'release_keeper',p_payload:{playerId:p.id},p_revision:revision});if(error)throw error;
  tell(p.name+' a été libéré : un choix supplémentaire est ajouté à '+t.name+'.');
  while(loading)await new Promise(resolve=>setTimeout(resolve,50));
  await refresh(true);
 }catch(error){tell('Libération impossible : '+error.message,true);while(loading)await new Promise(resolve=>setTimeout(resolve,50));await refresh(true);}
 finally{busy=false;if(state)render();}
});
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
 return '<div class="gallery-player scout-card"><div class="scout-head">'+draftFlag(p.country).replace('wjc-country-flag','gallery-flag').replace('24x18/','w80/')+'<div class="scout-name">'+(epLink(p)?'<a href="'+esc(epLink(p))+'" target="_blank" rel="noopener noreferrer">'+name+'</a>':name)+'</div><div class="scout-pos"><b>'+esc(p.position||'—')+'</b><small>'+esc(p.birthYear||'—')+'</small></div></div><div class="scout-bio" style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 10px"><div style="min-width:0">'+((draft||p.nhlOrganization)?'<div class="scout-draft-line" style="display:flex;align-items:center;gap:7px;padding:0;font-size:11px;grid-column:1/-1;min-height:26px">'+(/^[A-Z]{2,3}$/.test(String(p.nhlDraftTeam||'').toUpperCase())?'<img loading="lazy" src="logos/logos-nhl/'+esc(String(p.nhlDraftTeam).toUpperCase())+'.png" alt="'+esc(p.nhlOrganization||p.nhlDraftTeam)+'" style="width:26px;height:26px;object-fit:contain;flex-shrink:0" onerror="this.replaceWith(document.createTextNode(this.alt))">':'<b>'+esc(p.nhlOrganization||p.nhlDraftTeam||'')+'</b>')+'<span>'+esc(draft)+'</span></div>':'')+'</div><span style="white-space:nowrap;margin-left:auto">'+esc([p.height,p.weight].filter(Boolean).join(' · '))+'</span></div>'+(metrics.some(([l,k])=>st[k]!=null)?'<div class="scout-season" style="display:flex;justify-content:space-between;gap:5px;align-items:baseline"><span style="font-size:11px;letter-spacing:0;font-weight:600;text-transform:none">'+esc([p.club,p.league].filter(Boolean).join(' · '))+'</span><span>'+esc(st.season||'2026-27')+'</span></div><div class="scout-stats">'+metrics.map(([l,k])=>'<div><b>'+esc(st[k]??'—')+'</b><small>'+l+'</small></div>').join('')+'</div>':(p.club?'<div class="scout-season">'+esc([p.club,p.league].filter(Boolean).join(' · '))+'</div>':''))+(canRelease(p,t)?'<div style="padding:6px 10px"><button type="button" class="secondary" style="width:100%;color:#a00;border:1px solid #c00;font-size:12px;padding:6px" data-release-keeper="'+esc(p.id)+'" aria-label="Libérer '+esc(p.name)+'" '+(busy?'disabled':'')+'>Libérer</button></div>':'')+'</div>';
 };

 const groups=[['F','Attaquants'],['D','Défenseurs'],['G','Gardiens']];
 const sections=groups.map(([key,label])=>{const members=all.filter(p=>group(p)===key);return '<section><h3>'+label+' <span>'+members.length+'</span></h3>'+(members.length?members.map(playerCard).join(''):'<p class="gallery-empty">Aucun joueur</p>')+'</section>';}).join('');
 el.innerHTML='<div class="wjc-roster-themed wjc-nation-team gallery-team" data-nation="'+esc(t.id)+'" data-team="'+esc(t.id)+'"><header class="gallery-hero wjc-draft-roster-hero" style="background:linear-gradient(110deg,'+nationColors(t).join(',')+')">'+(nationFor(t)?.logo?'<img src="'+esc(nationFor(t).logo)+'" alt="">':'')+'<div class="gallery-title"><small>MONDIAL JUNIOR · 2027</small><h2>'+esc(t.name)+'</h2></div><div class="gallery-count"><strong>'+(t.capacity-t.remaining)+' / '+t.capacity+'</strong><span>joueurs</span><progress max="'+t.capacity+'" value="'+(t.capacity-t.remaining)+'"></progress></div></header><div class="gallery-positions">'+sections+'</div>';
}
const timer=setInterval(()=>{if(!document.hidden&&user){refresh();void loadLineups();if(state&&watchNation()&&!watchSaving&&!watchDirty&&!simulation){const previous=JSON.stringify(watchIds);void loadWatch().then(()=>{if(state&&previous!==JSON.stringify(watchIds))renderContent();});}}},5000);
const visibility=()=>{if(!document.hidden&&user)refresh();};document.addEventListener('visibilitychange',visibility);
const authListener=db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')setTimeout(()=>boot(),0);});
boot().catch(error=>{root.textContent='Chargement impossible : '+error.message;});

return {destroy(){clearInterval(timer);stopChannel();document.removeEventListener('visibilitychange',visibility);authListener.data.subscription.unsubscribe();}};
}


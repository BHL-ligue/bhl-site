import {createTreeIndex,buildTree} from './bhl-trade-tree-model.mjs?v=20261223-tree1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const formatDate=s=>s?new Date(s+'T12:00:00').toLocaleDateString('fr-CA',{day:'numeric',month:'short',year:'numeric'}):'Date inconnue';
export async function mountTree(el,initialId){
 el.innerHTML='<div class="tt-shell"><p>Chargement des archives BHL…</p></div>';
 const [trades,drafts]=await Promise.all([BHLTrades.load(),fetch('bhl-trade-draft-index.json').then(r=>{if(!r.ok)throw Error('Repêchages indisponibles');return r.json()}).then(d=>d.picks).catch(()=>null)]);
 const teams=new Map(BHLTrades.teams.map(t=>[t[0],t]));
 const orgFor=name=>BHLTrades.identity(name)?.[0]||'';
 const ix=createTreeIndex(trades,drafts||[],orgFor);
 const teamName=id=>teams.get(id)?.[1]||id;
 const logo=id=>teams.has(id)?'<img src="logos/'+esc(teams.get(id)[2])+'" alt="" loading="lazy">':'';
 const ids=t=>[...new Set(t.moves.flatMap(m=>[m.fromOrg,m.toOrg]).filter(Boolean))];
 const tradeTitle=t=>'Nº '+t.id+' · '+ids(t).map(teamName).join(' / ')+' · '+formatDate(t.date);
 const lookup=new Map(trades.map(t=>[String(t.id),t]));
 let chosen=lookup.get(String(initialId))||trades[0],org='',depth=4;
 const labels={end:'Aucun échange ultérieur documenté',gap:'Parcours interrompu : changement de détenteur non documenté',ambiguous:'Ordre des échanges non vérifiable',originUnknown:'Rang exact du choix non documenté',pickUnknown:'Sélection non reliée dans les archives',draftMismatch:'Équipe au repêchage différente : lien non confirmé',unknown:'Actif non identifié avec certitude',limit:'Branche limitée — augmenter la profondeur'};
 const asset=m=>'<strong>'+esc(m.asset)+'</strong>'+(m.position?'<small>'+esc(m.position)+'</small>':'');
 el.innerHTML='<div class="tt-shell"><header class="tt-heading"><h2>Arbres de transactions</h2><p>Suivez ce qu’une franchise a reçu, les échanges suivants et les joueurs choisis au repêchage.</p></header><div class="tt-controls"><label>Rechercher un échange<input type="search" placeholder="Joueur, équipe, numéro…"></label><label>Transaction de départ<select class="tt-select"></select></label><label>Profondeur<select class="tt-depth"><option value="4">4 étapes</option><option value="7">7 étapes</option><option value="12">12 étapes</option></select></label></div><div class="tt-perspectives" aria-label="Franchise suivie"></div><div class="tt-content"></div></div>';
 const select=el.querySelector('.tt-select'),search=el.querySelector('input'),perspectives=el.querySelector('.tt-perspectives'),content=el.querySelector('.tt-content');
 function options(){
  const q=norm(search.value.trim());
  const filtered=trades.filter(t=>!q||norm([t.id,t.season,...t.moves.flatMap(m=>[m.asset,m.from,m.to])].join(' ')).includes(q));
  if(!filtered.includes(chosen))chosen=filtered[0];
  select.innerHTML=filtered.map(t=>'<option value="'+esc(t.id)+'">'+esc(tradeTitle(t))+'</option>').join('');
  if(chosen)select.value=chosen.id;
  select.disabled=!filtered.length;draw();
 }
 function nodeHTML(n){
  let event='';
  if(n.status==='trade'){
   event='<div class="tt-event" id="tt-event-'+esc(n.trade.id)+'"><button class="tt-trade-link" data-jump="'+esc(n.trade.id)+'">Transaction nº '+esc(n.trade.id)+' ›</button><span>'+esc(formatDate(n.trade.date))+'</span><p>Cédé'+(n.sent.length>1?'s':'')+' : '+n.sent.map(m=>esc(m.asset)).join(' · ')+'</p>'+(n.sent.length>1?'<p class="tt-note">Les actifs reçus appartiennent à l’échange complet, pas à un joueur isolé.</p>':'')+'</div>';
  }else if(n.status==='reference'){
   event='<div class="tt-event"><a href="#tt-event-'+esc(n.trade.id)+'">Déjà représenté : transaction nº '+esc(n.trade.id)+'</a></div>';
  }else if(n.status==='draft'){
   event='<div class="tt-event tt-draft"><b>Repêchage '+esc(n.draft.year)+'</b><span>'+esc(n.draft.round)+'e ronde · choix '+esc(n.draft.overall)+' au total</span><p>'+esc(formatDate(n.draft.date))+' · '+esc(n.draft.team)+'</p></div>';
  }else event='<div class="tt-status">'+esc(labels[n.status]||'')+'</div>';
  return '<li><div class="tt-node">'+asset(n.move)+'</div>'+event+(n.children.length?'<ul class="tt-branches">'+n.children.map(nodeHTML).join('')+'</ul>':'')+'</li>';
 }
 function draw(){
  if(!chosen){perspectives.innerHTML='';content.innerHTML='<p>Aucun échange trouvé.</p>';return;}
  const clubs=ids(chosen);if(!clubs.includes(org))org=clubs[0];
  perspectives.innerHTML=clubs.map(id=>'<button type="button" data-org="'+esc(id)+'" aria-pressed="'+(id===org)+'">'+logo(id)+esc(teamName(id))+'</button>').join('');
  const graph=buildTree(ix,chosen,org,depth);
  content.innerHTML='<div class="tt-summary"><div class="tt-summary-title">'+logo(org)+'<div><b>'+esc(teamName(org))+'</b><span>Transaction nº '+esc(chosen.id)+' · '+esc(formatDate(chosen.date))+'</span></div></div><div class="tt-summary-grid"><div><h3>Actifs reçus</h3>'+graph.roots.map(n=>'<div>'+asset(n.move)+'</div>').join('')+'</div><div><h3>Actifs cédés</h3>'+graph.sent.map(m=>'<div>'+asset(m)+'</div>').join('')+'</div></div></div><div class="tt-flow"><h3>Parcours des actifs reçus</h3><p class="tt-note">'+graph.transactions+' échange(s) ultérieur(s) représenté(s). L’absence d’échange ne confirme pas que le joueur est toujours dans l’équipe.</p>'+(graph.roots.length?'<ul class="tt-branches tt-roots">'+graph.roots.map(nodeHTML).join('')+'</ul>':'<p>Aucun actif reçu documenté.</p>')+(graph.truncated?'<p class="tt-note">Certaines branches sont limitées pour garder l’arbre lisible.</p>':'')+'</div><p class="tt-note">Sources : transactions BHL validées et repêchages officiels. '+(drafts?'Seuls les choix de ronde et de rang exacts reliés à la franchise sont convertis en joueurs.':'Le registre des choix est temporairement indisponible.')+'</p>';
 }
 search.oninput=options;select.onchange=()=>{chosen=lookup.get(select.value);draw()};
 el.querySelector('.tt-depth').onchange=e=>{depth=Number(e.target.value);draw()};
 perspectives.onclick=e=>{const b=e.target.closest('[data-org]');if(b){org=b.dataset.org;draw()}};
 content.onclick=e=>{const b=e.target.closest('[data-jump]');if(b){open(b.dataset.jump);el.scrollIntoView({block:'start',behavior:'smooth'})}};
 function open(id){if(lookup.has(String(id))){chosen=lookup.get(String(id));search.value='';options()}}
 options();return {open};
}

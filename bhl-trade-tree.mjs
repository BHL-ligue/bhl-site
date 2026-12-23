import {createTreeIndex,buildTree,selectionFor,groupFlow} from './bhl-trade-tree-model.mjs?v=20261223-tree2';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const formatDate=s=>s?new Date(s+'T12:00:00').toLocaleDateString('fr-CA',{day:'numeric',month:'short',year:'numeric'}):'Date inconnue';
export async function mountTree(el,initialId){
 el.innerHTML='<div class="tt-shell"><p>Chargement des archives BHL…</p></div>';
 const [trades,drafts,linkData]=await Promise.all([BHLTrades.load(),fetch('bhl-trade-draft-index.json').then(r=>{if(!r.ok)throw Error('Repêchages indisponibles');return r.json()}).then(d=>d.picks).catch(()=>null),fetch('bhl-trade-pick-links.json?v=20261223-tree2').then(r=>{if(!r.ok)throw Error('Rangs indisponibles');return r.json()}).catch(()=>({links:{}}))]);
 const teams=new Map(BHLTrades.teams.map(t=>[t[0],t]));
 const orgFor=name=>BHLTrades.identity(name)?.[0]||'';
 const ix=createTreeIndex(trades,drafts||[],orgFor,linkData.links||{});
 const teamName=id=>teams.get(id)?.[1]||id;
 const logo=id=>teams.has(id)?'<img src="logos/'+esc(teams.get(id)[2])+'" alt="" loading="lazy">':'';
 const ids=t=>[...new Set(t.moves.flatMap(m=>[m.fromOrg,m.toOrg]).filter(Boolean))];
 const tradeTitle=t=>'Nº '+t.id+' · '+ids(t).map(teamName).join(' / ')+' · '+formatDate(t.date);
 const lookup=new Map(trades.map(t=>[String(t.id),t]));
 let chosen=lookup.get(String(initialId))||trades[0],org='',depth=4;
 const labels={end:'Aucun échange ultérieur documenté',gap:'Parcours interrompu : changement de détenteur non documenté',ambiguous:'Ordre des échanges non vérifiable',originUnknown:'Rang exact du choix non documenté',pickUnknown:'Sélection non reliée dans les archives',draftMismatch:'Équipe au repêchage différente : lien non confirmé',unknown:'Actif non identifié avec certitude',limit:'Branche limitée — augmenter la profondeur'};
 const isPick=m=>/draft pick/i.test(m.asset||'');
 const pickName=m=>{const p=m.asset.match(/^\*?(\d{4}) Draft Pick, Round (\d+) (?:Pick (\d+)|\((.+)\))\*?$/i);return p?p[1]+' · '+p[2]+'e ronde'+(p[3]?' · choix '+p[3]: ' · '+p[4]):m.asset};
 const asset=(m,n=null)=>{
  const d=selectionFor(ix,m),is=isPick(m);
  let follow='';
  if(n){
   if(n.status==='trade'||n.status==='reference')follow='<a class="tt-follow" href="#tt-event-t'+esc(n.trade.id)+'">→ Transaction nº '+esc(n.trade.id)+'</a>';
   else if(n.status==='draft')follow='<a class="tt-follow" href="#tt-event-d'+esc(n.draft.year)+'-'+esc(n.draft.overall)+'">→ Repêchage '+esc(n.draft.year)+'</a>';
   else if(n.status==='end')follow='<span class="tt-quiet">Aucun autre échange documenté</span>';
   else follow='<span class="tt-quiet">'+esc(labels[n.status]||'')+'</span>';
  }
  return '<div class="tt-asset '+(is?'tt-pick':'')+'"><div class="tt-asset-name"><strong>'+esc(is?pickName(m):m.asset)+'</strong>'+(m.position?'<span class="tt-pos">'+esc(m.position)+'</span>':'')+'</div>'+(d?'<div class="tt-selected"><span>CHOIX DEVENU</span><b>'+esc(d.name)+'</b><small>'+esc(d.overall)+'e au total · '+esc(d.team)+'</small>'+(d.reconstructed?'<small class="tt-evidence">Rang reconstitué · '+esc(d.evidence.support)+'/'+esc(d.evidence.rounds)+' rondes concordantes</small>':'')+(d.manual?'<small>2019 : ronde '+esc(d.fantraxRound)+' Fantrax = ronde '+esc(d.round)+' des archives.</small>':'')+'</div>':is?'<small class="tt-quiet">Sélection non confirmée</small>':'')+follow+'</div>';
 };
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
 function sourceName(source,events){
  if(source==='root')return 'Transaction nº '+chosen.id;
  const e=events.find(x=>x.key===source);
  return e?.type==='draft'?'Repêchage '+e.draft.year+' · '+e.draft.overall+'e choix':e?.trade?'Transaction nº '+e.trade.id:'Étape précédente';
 }
 function eventHTML(e,events){
  const sources=[...new Set(e.inputs.map(i=>i.source))];
  const incoming=new Set(e.inputs.map(i=>ix.canonical(i.move)));
  const inputs=e.inputs.map(i=>'<div class="tt-input"><b>'+esc(isPick(i.move)?pickName(i.move):i.move.asset)+'</b><a href="#tt-event-'+esc(i.source)+'">'+esc(sourceName(i.source,events))+'</a></div>').join('');
  const extras=(e.sent||[]).filter(m=>!incoming.has(ix.canonical(m)));
  const header=e.type==='trade'?'<button class="tt-trade-link" data-jump="'+esc(e.trade.id)+'">Transaction nº '+esc(e.trade.id)+' ›</button><span>'+esc(formatDate(e.date))+'</span>':'<b>Repêchage '+esc(e.draft.year)+'</b><span>'+esc(e.draft.overall)+'e choix au total · '+esc(e.draft.team)+'</span>';
  return '<article id="tt-event-'+esc(e.key)+'" class="tt-stage '+(e.type==='draft'?'tt-stage-draft':'')+'"><header class="tt-stage-header">'+header+'</header><div class="tt-stage-body"><div class="tt-stage-input"><h4>'+(e.type==='trade'?'Actifs suivis cédés':'Choix utilisé')+'</h4>'+inputs+(extras.length?'<details class="tt-extra"><summary>'+extras.length+' autre(s) actif(s) cédé(s) dans cet échange</summary>'+extras.map(m=>asset(m)).join('')+'</details>':'')+'</div><div class="tt-stage-arrow" aria-hidden="true">→</div><div class="tt-stage-output"><h4>'+(e.type==='trade'?'Actifs reçus dans l’échange':'Joueur sélectionné')+'</h4>'+(e.outputs.length?e.outputs.map(n=>asset(n.move,n)).join(''):(e.type==='draft'?asset({asset:e.draft.name,position:e.draft.position}):'<p>Aucun actif reçu documenté.</p>'))+'</div></div>'+(e.type==='trade'&&(e.inputs.length>1||extras.length)?'<p class="tt-stage-foot">Tous les actifs reçus sont associés à l’échange complet.</p>':'')+'</article>';
 }
 function draw(){
  if(!chosen){perspectives.innerHTML='';content.innerHTML='<p>Aucun échange trouvé.</p>';return;}
  const clubs=ids(chosen);if(!clubs.includes(org))org=clubs[0];
  perspectives.innerHTML=clubs.map(id=>'<button type="button" data-org="'+esc(id)+'" aria-pressed="'+(id===org)+'">'+logo(id)+esc(teamName(id))+'</button>').join('');
  const graph=buildTree(ix,chosen,org,depth),events=groupFlow(graph,chosen);
  content.innerHTML='<div id="tt-event-root" class="tt-summary"><div class="tt-summary-title">'+logo(org)+'<div><b>'+esc(teamName(org))+'</b><span>Transaction nº '+esc(chosen.id)+' · '+esc(formatDate(chosen.date))+'</span></div></div><div class="tt-summary-grid"><div class="tt-sent"><h3>Actifs cédés</h3>'+graph.sent.map(m=>asset(m)).join('')+'</div><div class="tt-received-panel"><h3>Actifs reçus</h3>'+graph.roots.map(n=>asset(n.move,n)).join('')+'</div></div></div><div class="tt-flow"><div class="tt-flow-title"><h3>Parcours des actifs reçus</h3><span>'+graph.transactions+' échange(s) · '+events.filter(e=>e.type==='draft').length+' sélection(s)</span></div><p class="tt-note">Chaque échange est regroupé en une seule carte. Les liens indiquent l’étape suivante ou la provenance des actifs.</p>'+(events.length?'<div class="tt-timeline">'+events.map(e=>eventHTML(e,events)).join('')+'</div>':'<p class="tt-no-follow">Aucune étape ultérieure documentée pour ces actifs.</p>')+(graph.truncated?'<p class="tt-note">Certaines branches sont limitées pour garder l’arbre lisible.</p>':'')+'</div><p class="tt-note">Sources : transactions BHL et repêchages officiels. Les rangs reconstitués sont distingués des rangs explicites. En 2019, la ronde amateur ajoutée manuellement décale les rondes Fantrax d’un rang. L’absence d’échange ne prouve pas qu’un joueur est encore détenu.</p>';
 }
 search.oninput=options;select.onchange=()=>{chosen=lookup.get(select.value);draw()};
 el.querySelector('.tt-depth').onchange=e=>{depth=Number(e.target.value);draw()};
 perspectives.onclick=e=>{const b=e.target.closest('[data-org]');if(b){org=b.dataset.org;draw()}};
 content.onclick=e=>{const b=e.target.closest('[data-jump]');if(b){open(b.dataset.jump);el.scrollIntoView({block:'start',behavior:'smooth'})}};
 function open(id){if(lookup.has(String(id))){chosen=lookup.get(String(id));search.value='';options()}}
 options();return {open};
}

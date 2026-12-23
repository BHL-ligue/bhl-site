import {createTreeIndex,buildTree,selectionFor,groupFlow,layoutFlow,focusFlow} from './bhl-trade-tree-model.mjs?v=20261223-history-complete';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const formatDate=s=>s?new Date(s+'T12:00:00').toLocaleDateString('fr-CA',{day:'numeric',month:'short',year:'numeric'}):'Date inconnue';
export async function mountTree(el,initialId){
 el.innerHTML='<div class="tt-shell"><p>Chargement des archives BHL…</p></div>';
 const [trades,drafts,linkData]=await Promise.all([BHLTrades.load(),fetch('bhl-trade-draft-index.json').then(r=>{if(!r.ok)throw Error('Repêchages indisponibles');return r.json()}).then(d=>d.picks).catch(()=>null),fetch('bhl-trade-pick-links.json?v=20261223-history-complete').then(r=>{if(!r.ok)throw Error('Rangs indisponibles');return r.json()}).catch(()=>({links:{}}))]);
 const teams=new Map(BHLTrades.teams.map(t=>[t[0],t]));
 const orgFor=name=>BHLTrades.identity(name)?.[0]||'';
 const ix=createTreeIndex(trades,drafts||[],orgFor,linkData.links||{});
 const teamName=id=>teams.get(id)?.[1]||id;
 const logo=id=>teams.has(id)?'<img src="logos/'+esc(teams.get(id)[2])+'" alt="" loading="lazy">':'';
 const ids=t=>[...new Set(t.moves.flatMap(m=>[m.fromOrg,m.toOrg]).filter(Boolean))];
 const tradeTitle=t=>'Nº '+t.id+' · '+ids(t).map(teamName).join(' / ')+' · '+formatDate(t.date);
 const lookup=new Map(trades.map(t=>[String(t.id),t]));
 let chosen=lookup.get(String(initialId))||trades[0],org='',depth=4,view='tree',observer=null;
 const portraitDirectory=fetch('data/nhl-player-directory.json').then(r=>r.ok?r.json():null).then(d=>{const map=new Map();for(const [id,p] of Object.entries(d?.players||{})){const key=norm(p.name).replace(/[^a-z0-9]/g,'');(map.get(key)||map.set(key,[]).get(key)).push({...p,id});}return map;}).catch(()=>new Map());
 const headshot=(name,position)=>'<span class="tt-portrait" data-photo-name="'+esc(name)+'" data-photo-position="'+esc(position||'')+'"><span>'+esc(name.split(/\s+/).map(n=>n[0]).filter(Boolean).slice(0,2).join(''))+'</span></span>';
 function hydratePhotos(){const targets=[...content.querySelectorAll('[data-photo-name]')];portraitDirectory.then(map=>{for(const box of targets){if(!box.isConnected)continue;const key=norm(box.dataset.photoName).replace(/[^a-z0-9]/g,'');const group=p=>p==='G'?'G':p==='D'?'D':'F';const matches=(map.get(key)||[]).filter(p=>group(p.position)===group(box.dataset.photoPosition));if(matches.length!==1||!matches[0].team||!/^\d+$/.test(matches[0].id))continue;const p=matches[0],img=new Image();img.alt='';img.loading='lazy';img.decoding='async';img.onload=()=>box.classList.add('tt-photo-loaded');img.onerror=()=>img.remove();img.src='https://assets.nhle.com/mugs/nhl/20262027/'+encodeURIComponent(p.team)+'/'+p.id+'.png';box.append(img);}});}
 const historicLogo=name=>{const i=BHLTrades.identity(name);return i?'<img src="logos/'+esc(i[1])+'" alt="" loading="lazy">':'';};
 const actualName=(t,id)=>t.moves.find(m=>m.fromOrg===id)?.from||t.moves.find(m=>m.toOrg===id)?.to||teamName(id);
 const teamColor=(name,id)=>{const color=BHLTrades.colorFor?.(name,id);return /^#[0-9a-f]{6}$/i.test(color||'')?color:'#153148'};
 const teamGradient=(t)=>{const other=ids(t).find(id=>id!==org);return 'linear-gradient(115deg,'+teamColor(actualName(t,org),org)+' 0%, '+teamColor(actualName(t,org),org)+' 52%, '+(other?teamColor(actualName(t,other),other):'#153148')+' 100%)'};
 const participantLogos=t=>'<span class="tt-match-logos">'+ids(t).map(id=>'<span title="'+esc(actualName(t,id))+'">'+historicLogo(actualName(t,id))+'</span>').join('')+'</span>';
 const labels={end:'Aucun échange ultérieur documenté',gap:'Parcours interrompu : changement de détenteur non documenté',ambiguous:'Ordre des échanges non vérifiable',originUnknown:'Rang exact du choix non documenté',pickUnknown:'Sélection non reliée dans les archives',draftMismatch:'Équipe au repêchage différente : lien non confirmé',unknown:'Actif non identifié avec certitude',limit:'Branche limitée — augmenter la profondeur'};
 const isPick=m=>/draft pick/i.test(m.asset||'');
 const latestYear=Math.max(0,...(drafts||[]).map(d=>d.year));
 const futurePick=m=>latestYear>0&&Number(String(m.asset).match(/^\*?(\d{4}) Draft Pick/i)?.[1])>latestYear;
 const pickName=m=>{const p=m.asset.match(/^\*?(\d{4}) Draft Pick, Round (\d+)( Cond\.)? (?:Pick (\d+)|\((.+)\))\*?$/i);return p?p[1]+' · '+p[2]+'e ronde'+(p[4]?' · choix '+p[4]: ' · '+p[5])+(p[3]?' · conditionnel':''):m.asset};
 const asset=(m,n=null)=>{
  const d=selectionFor(ix,m),is=isPick(m);
  let follow='';
  if(n){
   if(n.status==='trade'||n.status==='reference')follow='<a class="tt-follow" href="#tt-event-t'+esc(n.trade.id)+'">→ Transaction nº '+esc(n.trade.id)+'</a>';
   else if(n.status==='draft')follow='<a class="tt-follow" href="#tt-event-d'+esc(n.draft.year)+'-'+esc(n.draft.overall)+'">→ Repêchage '+esc(n.draft.year)+'</a>';
   else if(n.status==='end')follow='<span class="tt-quiet">Aucun autre échange documenté</span>';
   else if(!futurePick(m))follow='<span class="tt-quiet">'+esc(labels[n.status]||'')+'</span>';
  }
  return '<div class="tt-asset '+(is?'tt-pick':'')+'"><div class="tt-asset-name">'+(is?'<span class="tt-pick-icon" aria-hidden="true">R</span>':headshot(m.asset,m.position))+'<strong>'+esc(is?pickName(m):m.asset)+'</strong>'+(m.position?'<span class="tt-pos">'+esc(m.position)+'</span>':'')+'</div>'+(d?'<div class="tt-selected">'+headshot(d.name,d.position)+'<div><span>CHOIX DEVENU</span><b>'+esc(d.name)+'</b><small>'+esc(d.overall)+'e au total · '+esc(d.team)+'</small>'+(d.reconstructed?'<small class="tt-evidence">Rang reconstitué · '+(d.evidence.method==='2019-lottery-champion'?'loterie 2019 et détenteurs Fantrax':d.evidence.method==='2020-lottery-trade-chain'?'loterie 2020 et chaîne des transactions':d.evidence.method==='2021-playoff-order'?'ordre des séries 2021 et détenteurs Fantrax':d.evidence.method==='2022-playoff-order'?'loterie, séries 2022 et chaîne des transactions':d.evidence.method==='historical-chain'?'archives du repêchage et chaîne des transactions':esc(d.evidence.support)+'/'+esc(d.evidence.rounds)+' rondes concordantes')+'</small>':'')+(d.manual?'<small>2019 : ronde '+esc(d.fantraxRound)+' Fantrax = ronde '+esc(d.round)+' des archives.</small>':'')+'</div></div>':is?'<small class="tt-quiet">'+(futurePick(m)?'Repêchage à venir':'Sélection non confirmée')+'</small>':'')+follow+'</div>';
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
  
  const incoming=new Set(e.inputs.map(i=>ix.canonical(i.move)));
  const inputs=e.inputs.map(i=>'<div class="tt-input"><b>'+esc(isPick(i.move)?pickName(i.move):i.move.asset)+'</b><a href="#tt-event-'+esc(i.source)+'">'+esc(sourceName(i.source,events))+'</a></div>').join('');
  const extras=(e.sent||[]).filter(m=>!incoming.has(ix.canonical(m)));
  const header=e.type==='trade'?participantLogos(e.trade)+'<button class="tt-trade-link" data-jump="'+esc(e.trade.id)+'">Transaction nº '+esc(e.trade.id)+' ›</button><span>'+esc(formatDate(e.date))+'</span>':historicLogo(e.draft.team)+'<b>Repêchage '+esc(e.draft.year)+'</b><span>'+esc(e.draft.overall)+'e choix au total · '+esc(e.draft.team)+'</span>';
  return '<article id="tt-event-'+esc(e.key)+'" class="tt-stage '+(e.type==='draft'?'tt-stage-draft':'')+'"><header class="tt-stage-header"'+(e.type==='trade'?' style="--tt-team-bg:'+esc(teamGradient(e.trade))+'"':'')+'>'+header+'</header><div class="tt-stage-body"><div class="tt-stage-input"><h4>'+(e.type==='trade'?'Actifs suivis cédés':'Choix utilisé')+'</h4>'+inputs+(extras.length?'<details class="tt-extra"><summary>'+extras.length+' autre(s) actif(s) cédé(s) dans cet échange</summary>'+extras.map(m=>asset(m)).join('')+'</details>':'')+'</div><div class="tt-stage-arrow" aria-hidden="true">→</div><div class="tt-stage-output"><h4>'+(e.type==='trade'?'Actifs reçus dans l’échange':'Joueur sélectionné')+'</h4>'+(e.outputs.length?e.outputs.map(n=>asset(n.move,n)).join(''):(e.type==='draft'?asset({asset:e.draft.name,position:e.draft.position}):'<p>Aucun actif reçu documenté.</p>'))+'</div></div>'+(e.type==='trade'&&(e.inputs.length>1||extras.length)?'<p class="tt-stage-foot">Tous les actifs reçus sont associés à l’échange complet.</p>':'')+'</article>';
 }
 function rootHTML(graph){
  const clubs=ids(chosen),name=actualName(chosen,org),others=clubs.filter(id=>id!==org);
  return '<article id="tt-event-root" class="tt-summary tt-root" data-node="root"><div class="tt-summary-title" style="--tt-team-bg:'+esc(teamGradient(chosen))+'">'+historicLogo(name)+'<div><b>'+esc(name)+'</b><span>Transaction nº '+esc(chosen.id)+' · '+esc(formatDate(chosen.date))+'</span></div><div class="tt-root-counterparts"><small>Avec</small>'+others.map(id=>'<span title="'+esc(actualName(chosen,id))+'">'+historicLogo(actualName(chosen,id))+'</span>').join('')+'</div></div><div class="tt-summary-grid"><div class="tt-sent"><h3>Actifs cédés <span>'+graph.sent.length+'</span></h3>'+graph.sent.map(m=>asset(m)).join('')+'</div><div class="tt-received-panel"><h3>Actifs reçus <span>'+graph.roots.length+'</span></h3>'+graph.roots.map(n=>asset(n.move,n)).join('')+'</div></div></article>';
 }
 function drawConnections(board,edges,levels,zoom=1,focus=null){
  const canvas=board.querySelector('.tt-lines');if(!canvas||!board.isConnected)return;
  const bounds=board.getBoundingClientRect(),width=board.offsetWidth,height=board.offsetHeight;
  if(!width||!height)return;
  const scale=Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(12000000/(width*height)),16000/Math.max(width,height));
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(scale,scale);ctx.lineWidth=2.2;ctx.lineJoin='round';ctx.lineCap='round';
  const cards=new Map([...board.querySelectorAll('[data-node]')].map(x=>[x.dataset.node,x]));
  for(const edge of edges){
   const from=cards.get(edge.source),to=cards.get(edge.target);if(!from||!to)continue;
   const a=from.getBoundingClientRect(),b=to.getBoundingClientRect();
   const x1=(a.left+a.width/2-bounds.left)/zoom,y1=(a.bottom-bounds.top)/zoom,x2=(b.left+b.width/2-bounds.left)/zoom,y2=(b.top-bounds.top)/zoom;
   const middle=y1+Math.min(34,Math.max(8,(y2-y1)/2));
   const skip=(levels.get(edge.target)||1)-(levels.get(edge.source)||0)>1;
   const color=focus?(focus.edges.has(edge)?'#cc0000':'#c9d3da'):(edge.type==='draft'?'#19906d':'#668ba8');ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=focus?.edges.has(edge)?3.5:2;
   ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x1,middle);if(skip){const rail=(x1+x2)/2<width/2?12:width-12;ctx.setLineDash([5,4]);ctx.lineTo(rail,middle);ctx.lineTo(rail,y2-20);ctx.lineTo(x2,y2-20);}else ctx.lineTo(x2,middle);ctx.lineTo(x2,y2-4);ctx.stroke();ctx.setLineDash([]);
   ctx.beginPath();ctx.moveTo(x2,y2);ctx.lineTo(x2-4,y2-8);ctx.lineTo(x2+4,y2-8);ctx.closePath();ctx.fill();
  }
 }
 function draw(){
  if(observer){observer.disconnect();observer=null;}
  if(!chosen){perspectives.innerHTML='';content.innerHTML='<p>Aucun échange trouvé.</p>';return;}
  const clubs=ids(chosen);if(!clubs.includes(org))org=clubs[0];
  perspectives.innerHTML=clubs.map(id=>'<button type="button" data-org="'+esc(id)+'" aria-pressed="'+(id===org)+'">'+historicLogo(actualName(chosen,id))+esc(actualName(chosen,id))+'</button>').join('');
  const graph=buildTree(ix,chosen,org,depth),events=groupFlow(graph,chosen),layout=layoutFlow(events);
  const widest=Math.max(1,...layout.rows.map(r=>r.length)),canGraph=events.length<=120&&widest<=24;
  const graphical=view==='tree'&&canGraph;
  const toggle='<div class="tt-view-toggle" role="group" aria-label="Présentation"><button type="button" data-view="tree" aria-pressed="'+graphical+'" '+(!canGraph?'disabled':'')+'>Arbre visuel</button><button type="button" data-view="list" aria-pressed="'+(!graphical)+'">Liste détaillée</button></div>';
  const header='<div class="tt-graph-toolbar"><div><h3>Parcours des actifs reçus</h3><span>'+graph.transactions+' échange(s) ultérieur(s) · '+events.filter(e=>e.type==='draft').length+' sélection(s)</span></div>'+toggle+'</div>';
  const card=e=>eventHTML(e,events).replace('class="tt-stage ', 'data-node="'+esc(e.key)+'" class="tt-stage ');
  const navigation='<div class="tt-map-tools" role="group" aria-label="Navigation de l’arbre"><div class="tt-map-buttons"><button type="button" data-map="minus" aria-label="Zoom arrière">−</button><output class="tt-zoom" aria-live="polite">100 %</output><button type="button" data-map="plus" aria-label="Zoom avant">+</button><button type="button" data-map="width">Ajuster à la largeur</button><button type="button" data-map="fit">Vue d’ensemble</button><button type="button" data-map="reset">100 %</button><button type="button" data-map="clear" hidden>Effacer le surlignage</button></div><p>Glissez pour déplacer l’arbre · Ctrl + molette pour zoomer · Cliquez sur une carte en vue d’ensemble ou sur un lien pour suivre sa branche.</p></div>';
  const tree=graphical?navigation+'<div class="tt-graph-scroll tt-map" tabindex="0" aria-label="Arbre de transactions interactif"><div class="tt-map-space"><div class="tt-board" style="--tt-columns:'+widest+'"><canvas class="tt-lines" aria-hidden="true"></canvas><div class="tt-level tt-level-root">'+rootHTML(graph)+'</div>'+layout.rows.map((row,i)=>'<section class="tt-level" aria-label="Étape '+(i+1)+'">'+row.map(card).join('')+'</section>').join('')+'</div></div></div>':rootHTML(graph)+(events.length?'<div class="tt-timeline">'+events.map(card).join('')+'</div>':'');
  content.innerHTML='<div class="tt-flow tt-flow-v3">'+header+(!canGraph&&view==='tree'?'<p class="tt-note">Arbre volumineux : la liste est utilisée pour garder toutes les étapes lisibles.</p>':'')+tree+(!events.length?'<p class="tt-no-follow">Aucune étape ultérieure documentée pour ces actifs.</p>':'')+(graph.truncated?'<p class="tt-note">Certaines branches sont limitées. Augmentez la profondeur pour les explorer.</p>':'')+'</div><p class="tt-note">Chaque carte représente un échange complet. Les rangs reconstitués sont distingués des rangs explicites. En 2019, la ronde amateur ajoutée manuellement décale les rondes Fantrax d’un rang. L’absence d’échange ne prouve pas qu’un joueur est encore détenu.</p>';
  hydratePhotos();
  if(graphical){
   const board=content.querySelector('.tt-board'),scroller=content.querySelector('.tt-graph-scroll'),space=content.querySelector('.tt-map-space');
   const tools=content.querySelector('.tt-map-tools'),zoomLabel=tools.querySelector('.tt-zoom'),clear=tools.querySelector('[data-map="clear"]');
   const cards=[...board.querySelectorAll('[data-node]')];let zoom=1,focus=null,pending=false,initialized=false,drag=null,suppressClick=false,naturalWidth=0;
   function sizeBoard(){
    if(!scroller.clientWidth)return false;
    const style=getComputedStyle(board),node=parseFloat(style.getPropertyValue('--tt-node-width')),gap=parseFloat(style.getPropertyValue('--tt-gap'));
    const minWidth=widest*node+(widest-1)*gap+parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
    const width=Math.max(scroller.clientWidth,minWidth,Math.min(680,scroller.clientWidth+180));
    if(width!==naturalWidth){naturalWidth=width;board.style.width=width+'px'}
    return true;
   }
   function resizeSpace(){
    space.style.width=Math.ceil(board.offsetWidth*zoom)+'px';space.style.height=Math.ceil(board.offsetHeight*zoom)+'px';
    board.style.transform='scale('+zoom+')';
    zoomLabel.textContent=Math.round(zoom*100)+' %';
    tools.querySelector('[data-map="minus"]').disabled=zoom<=.015;
    tools.querySelector('[data-map="plus"]').disabled=zoom>=1.6;
   }
   function render(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;if(!board.isConnected||!sizeBoard())return;
    if(!initialized){initialized=true;zoom=Math.min(1,Math.max(.6,scroller.clientWidth/board.offsetWidth));resizeSpace();scroller.scrollLeft=Math.max(0,(space.offsetWidth-scroller.clientWidth)/2);}
    else resizeSpace();
    drawConnections(board,layout.edges,layout.levels,zoom,focus);
   });}
   function setZoom(value,x=scroller.clientWidth/2,y=scroller.clientHeight/2){
    const old=zoom;zoom=Math.min(1.6,Math.max(.015,value));
    const left=(scroller.scrollLeft+x)/old,top=(scroller.scrollTop+y)/old;resizeSpace();
    scroller.scrollLeft=left*zoom-x;scroller.scrollTop=top*zoom-y;render();
   }
   function centre(node){
    const a=node.getBoundingClientRect(),b=scroller.getBoundingClientRect();
    scroller.scrollTo({left:scroller.scrollLeft+a.left-b.left+(a.width-scroller.clientWidth)/2,top:scroller.scrollTop+a.top-b.top-16,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
   }
   function setFocus(source,target,asset){
    focus=focusFlow(layout.edges,source,target);
    cards.forEach(c=>{c.classList.toggle('tt-muted',!focus.nodes.has(c.dataset.node));c.classList.toggle('tt-focused',c.dataset.node===target);});
    board.querySelectorAll('.tt-asset-active').forEach(a=>a.classList.remove('tt-asset-active'));asset?.classList.add('tt-asset-active');
    clear.hidden=false;render();
   }
   function clearFocus(){focus=null;cards.forEach(c=>c.classList.remove('tt-muted','tt-focused'));board.querySelectorAll('.tt-asset-active').forEach(a=>a.classList.remove('tt-asset-active'));clear.hidden=true;render();}
   tools.addEventListener('click',e=>{const action=e.target.closest('[data-map]')?.dataset.map;
    if(action==='plus')setZoom(zoom*1.2);if(action==='minus')setZoom(zoom/1.2);
    if(action==='reset'||action==='fit'||action==='width'){
     setZoom(action==='reset'?1:Math.min(1,scroller.clientWidth/board.offsetWidth,action==='fit'?scroller.clientHeight/board.offsetHeight:1),0,0);
     scroller.scrollTop=0;scroller.scrollLeft=Math.max(0,(space.offsetWidth-scroller.clientWidth)/2);
    }
    if(action==='clear')clearFocus();
   });
   scroller.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const r=scroller.getBoundingClientRect();setZoom(zoom*Math.exp(-e.deltaY*.002),e.clientX-r.left,e.clientY-r.top);},{passive:false});
   scroller.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'||e.button!==0||e.target.closest('button,a,summary,input,select,.tt-extra'))return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:scroller.scrollLeft,top:scroller.scrollTop,moved:false};
   });
   scroller.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
    if(!drag.moved){drag.moved=true;scroller.setPointerCapture(e.pointerId);scroller.classList.add('tt-dragging');}
    scroller.scrollLeft=drag.left+drag.x-e.clientX;scroller.scrollTop=drag.top+drag.y-e.clientY;e.preventDefault();
   });
   function stopDrag(){if(drag?.moved){suppressClick=true;setTimeout(()=>suppressClick=false,0)}drag=null;scroller.classList.remove('tt-dragging')}
   scroller.addEventListener('pointerup',stopDrag);scroller.addEventListener('pointercancel',stopDrag);scroller.addEventListener('lostpointercapture',stopDrag);scroller.addEventListener('pointerleave',()=>{if(drag&&!drag.moved)stopDrag()});
   board.addEventListener('click',e=>{
    if(suppressClick){e.preventDefault();e.stopPropagation();return;}
    const link=e.target.closest('a[href^="#tt-event-"]');if(!link){
     const card=e.target.closest('[data-node]');
     if(zoom<.65&&card&&!e.target.closest('button,a,summary,details')){
      const key=card.dataset.node;setFocus(key,key,null);setZoom(.85);centre(card);
     }
     return;
    }
    const targetKey=link.getAttribute('href').slice('#tt-event-'.length),target=cards.find(c=>c.dataset.node===targetKey),from=link.closest('[data-node]');
    if(!target||!from)return;e.preventDefault();
    const forward=link.classList.contains('tt-follow');
    setFocus(forward?from.dataset.node:targetKey,forward?targetKey:from.dataset.node,link.closest('.tt-asset'));
    if(zoom<.65)setZoom(.85);centre(target);
   });
   observer=new ResizeObserver(render);observer.observe(scroller);observer.observe(board);cards.forEach(c=>observer.observe(c));
   render();
  }
 }
 search.oninput=options;select.onchange=()=>{chosen=lookup.get(select.value);draw()};
 el.querySelector('.tt-depth').onchange=e=>{depth=Number(e.target.value);draw()};
 perspectives.onclick=e=>{const b=e.target.closest('[data-org]');if(b){org=b.dataset.org;draw()}};
 content.onclick=e=>{const v=e.target.closest('[data-view]');if(v){view=v.dataset.view;draw();return;}const b=e.target.closest('[data-jump]');if(b){open(b.dataset.jump);el.scrollIntoView({block:'start',behavior:'smooth'})}};
 function open(id){const reset=view!=='tree';view='tree';if(lookup.has(String(id))){chosen=lookup.get(String(id));search.value='';options()}else if(reset){draw()}}
 options();return {open};
}



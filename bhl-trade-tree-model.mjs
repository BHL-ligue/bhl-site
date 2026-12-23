// Une branche suit un actif reçu par une franchise, et non la carrière entière du joueur.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const posGroup=p=>p==='G'?'G':p==='D'?'D':p?'F':'';
export function assetKey(m,orgFor){
 const label=String(m.asset||'').trim();
 const slot=label.match(/^\*?(\d{4}) Draft Pick, Round (\d+) Pick (\d+)\*?$/i);
 if(slot)return 'pick:'+slot.slice(1).map(Number).join(':');
 const conditional=label.match(/^\*?(\d{4}) Draft Pick, Round (\d+) Cond\. \((.+)\)\*?$/i);
 if(conditional){const org=orgFor(conditional[3]);return org?'conditional:'+conditional[1]+':'+conditional[2]+':'+org:''}
 const origin=label.match(/^\*?(\d{4}) Draft Pick, Round (\d+) \((.+)\)\*?$/i);
 if(origin){const org=orgFor(origin[3]);return org?'origin:'+origin[1]+':'+origin[2]+':'+org:''}
 if(/draft pick/i.test(label)||!m.position)return '';
 return 'player:'+norm(label)+':'+posGroup(m.position);
}
// Fantrax peut enregistrer les transactions dans un ordre différent de leur numéro.
const tradeMinute=t=>{const m=String(t.dateText||'').match(/\b(\d{1,2}):(\d{2})\s*(AM|PM)\b/i);return m?(Number(m[1])%12+(m[3].toUpperCase()==='PM'?12:0))*60+Number(m[2]):null;};
const tradeOrder=(a,b)=>a.date.localeCompare(b.date)||(tradeMinute(a)??-1)-(tradeMinute(b)??-1)||Number(a.id)-Number(b.id);
const sameInstant=(a,b)=>a.date===b.date&&(tradeMinute(a)==null||tradeMinute(b)==null||tradeMinute(a)===tradeMinute(b));
export function createTreeIndex(trades,drafts,orgFor,links={}){
 const canonical=m=>{const key=assetKey(m,orgFor);const link=links[key];return link ? "pick:"+key.split(":").slice(1,3).join(":")+":"+link.slot : key;};
 const ordered=[...trades].sort(tradeOrder);
 const order=new Map(ordered.map((t,i)=>[String(t.id),i])), byAsset=new Map();
 for(const t of ordered)for(const m of t.moves){
  const key=canonical(m);if(!key)continue;
  if(!byAsset.has(key))byAsset.set(key,[]);
  byAsset.get(key).push({t,m,i:order.get(String(t.id))});
 }
 const picks=new Map();
 for(const d of drafts){const round=d.year===2019?d.round-1:d.round;if(round<1)continue;const k='pick:'+d.year+':'+round+':'+d.slot;if(picks.has(k))picks.set(k,null);else picks.set(k,d);}
 return {ordered,order,byAsset,picks,orgFor,links,canonical};
}
export function buildTree(index,root,org,maxDepth=4,maxNodes=300){
 const seen=new Set([String(root.id)]);let nodes=0, truncated=false;
 function visit(m,t,depth,afterDate=null){
  const key=index.canonical(m),node={move:m,children:[]};
  if(++nodes>maxNodes||depth>=maxDepth){truncated=true;node.status='limit';return node;}
  if(!key){node.status='unknown';return node;}
  const later=(index.byAsset.get(key)||[]).filter(e=>e.i>index.order.get(String(t.id))&&(!afterDate||e.t.date>=afterDate));
  const next=later[0],draft=index.picks.get(key);
  // A selection is accepted only for the documented exact slot and same franchise.
  if(draft&&draft.date&&draft.date>=t.date&&(!next||next.t.date>draft.date)){
   if(index.orgFor(draft.team)!==org){node.status='draftMismatch';return node;}
   node.status='draft';node.draft=draft;
   node.children=[visit({asset:draft.name,position:draft.position,from:draft.team,to:draft.team,toOrg:org,fromOrg:org},t,depth+1,draft.date)];
   return node;
  }
  if(!next&&draft&&!draft.date&&index.orgFor(draft.team)===org){node.status='draft';node.draft=draft;return node;}
  if(!next){node.status=(key.startsWith('origin:')||key.startsWith('conditional:'))?'originUnknown':key.startsWith('pick:')?'pickUnknown':'end';return node;}
  if(next.m.fromOrg!==org){node.status='gap';return node;}
  // Distinct exchanges recorded in the same instant cannot establish a custody order.
  if(sameInstant(next.t,t)||later.some(e=>e!==next&&e.t.id!==next.t.id&&sameInstant(e.t,next.t))){
   node.status='ambiguous';return node;
  }
  node.trade=next.t;
  if(seen.has(String(next.t.id))){node.status='reference';return node;}
  seen.add(String(next.t.id));node.status='trade';
  node.sent=next.t.moves.filter(x=>x.fromOrg===org);
  node.children=next.t.moves.filter(x=>x.toOrg===org).map(x=>visit(x,next.t,depth+1));
  return node;
 }
 return {roots:root.moves.filter(x=>x.toOrg===org).map(m=>visit(m,root,0)),sent:root.moves.filter(x=>x.fromOrg===org),truncated,transactions:seen.size-1};
}

// Selection officielle ; le rang d’origine peut être reconstitué séparément.
export function selectionFor(index,m){
 const raw=assetKey(m,index.orgFor),key=index.canonical(m),draft=index.picks.get(key);
 return draft?{...draft,fantraxRound:draft.year===2019?draft.round-1:draft.round,reconstructed:!!index.links[raw],evidence:index.links[raw]||null,manual:draft.year===2019}:null;
}
// Turn the per-asset walk into a transaction-centred DAG. Each exchange
// appears once and incoming paths are explicitly grouped, not attributed
// individually to its returns.
export function groupFlow(graph,root){
 const events=new Map();
 function walk(nodes,source){
  for(const n of nodes){
   if(n.status==='trade'||n.status==='reference'){
    const key='t'+n.trade.id;
    let event=events.get(key);
    if(!event){event={key,type:'trade',trade:n.trade,date:n.trade.date,inputs:[],outputs:[],sent:[]};events.set(key,event);}
    event.inputs.push({move:n.move,source});
    if(n.status==='trade'){event.outputs=n.children;event.sent=n.sent;walk(n.children,key);}
   }else if(n.status==='draft'){
    const key='d'+n.draft.year+'-'+n.draft.overall;
    let event=events.get(key);
    if(!event){event={key,type:'draft',draft:n.draft,date:n.draft.date,inputs:[],outputs:n.children};events.set(key,event);walk(n.children,key);}
    event.inputs.push({move:n.move,source});
   }
  }
 }
 walk(graph.roots,'root');
 return [...events.values()].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||(a.type==='trade'&&b.type==='trade'?tradeOrder(a.trade,b.trade):0));
}


// Layer the transaction DAG by its longest documented dependency path.
// One card per exchange; multiple preceding assets share a single connection.
export function layoutFlow(events){
 const index=new Map(events.map(e=>[e.key,e]));
 const levels=new Map([['root',0]]),visiting=new Set();
 function level(key){
  if(levels.has(key))return levels.get(key);
  if(!index.has(key)||visiting.has(key))return 0;
  visiting.add(key);
  const n=1+Math.max(0,...index.get(key).inputs.map(i=>level(i.source)));
  visiting.delete(key);levels.set(key,n);return n;
 }
 const rows=[],edges=[];
 for(const e of events){
  const n=level(e.key);(rows[n-1]??=[]).push(e);
  for(const source of new Set(e.inputs.map(i=>i.source))){
   if(source==='root'||index.has(source))edges.push({source,target:e.key,type:e.type});
  }
 }
 const order=new Map([['root',0]]);
 for(const row of rows){
  if(!row)continue;
  const rank=e=>{const parents=[...new Set(e.inputs.map(i=>i.source))].map(k=>order.get(k)??0);return parents.reduce((a,b)=>a+b,0)/Math.max(1,parents.length);};
  row.sort((a,b)=>rank(a)-rank(b)||(a.date||'9999').localeCompare(b.date||'9999')||a.key.localeCompare(b.key,undefined,{numeric:true}));
  row.forEach((e,i)=>order.set(e.key,i));
 }
 return {rows:rows.filter(Boolean),edges,levels};
}

// Highlight the documented path into an event and all its downstream branches.
// A selected connection restricts the upstream path to its own source.
export function focusFlow(edges,source,target){
 const nodes=new Set([source,target]),active=new Set();
 function walk(key,reverse,visited){
  if(visited.has(key))return;visited.add(key);
  for(const e of edges){
   if(reverse?e.target!==key:e.source!==key)continue;
   active.add(e);const next=reverse?e.source:e.target;nodes.add(next);walk(next,reverse,visited);
  }
 }
 for(const e of edges)if(e.source===source&&e.target===target)active.add(e);
 walk(source,true,new Set());walk(target,false,new Set());
 return {nodes,edges:active};
}

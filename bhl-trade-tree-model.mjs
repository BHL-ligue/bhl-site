// Une branche suit un actif reçu par une franchise, et non la carrière entière du joueur.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const posGroup=p=>p==='G'?'G':p==='D'?'D':p?'F':'';
export function assetKey(m,orgFor){
 const label=String(m.asset||'').trim();
 const slot=label.match(/^\*?(\d{4}) Draft Pick, Round (\d+) Pick (\d+)\*?$/i);
 if(slot)return 'pick:'+slot.slice(1).map(Number).join(':');
 const origin=label.match(/^\*?(\d{4}) Draft Pick, Round (\d+) \((.+)\)\*?$/i);
 if(origin){const org=orgFor(origin[3]);return org?'origin:'+origin[1]+':'+origin[2]+':'+org:''}
 if(/draft pick/i.test(label)||!m.position)return '';
 return 'player:'+norm(label)+':'+posGroup(m.position);
}
export function createTreeIndex(trades,drafts,orgFor){
 const ordered=[...trades].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.id)-Number(b.id));
 const order=new Map(ordered.map((t,i)=>[String(t.id),i])), byAsset=new Map();
 for(const t of ordered)for(const m of t.moves){
  const key=assetKey(m,orgFor);if(!key)continue;
  if(!byAsset.has(key))byAsset.set(key,[]);
  byAsset.get(key).push({t,m,i:order.get(String(t.id))});
 }
 const picks=new Map();
 for(const d of drafts){const k='pick:'+d.year+':'+d.round+':'+d.slot;if(picks.has(k))picks.set(k,null);else picks.set(k,d);}
 return {ordered,order,byAsset,picks,orgFor};
}
export function buildTree(index,root,org,maxDepth=4,maxNodes=300){
 const seen=new Set([String(root.id)]);let nodes=0, truncated=false;
 function visit(m,t,depth,afterDate=null){
  const key=assetKey(m,index.orgFor),node={move:m,children:[]};
  if(++nodes>maxNodes||depth>=maxDepth){truncated=true;node.status='limit';return node;}
  if(!key){node.status='unknown';return node;}
  const later=(index.byAsset.get(key)||[]).filter(e=>e.i>index.order.get(String(t.id))&&(!afterDate||e.t.date>=afterDate));
  const next=later[0],draft=index.picks.get(key);
  // A selection is accepted only for the documented exact slot and same franchise.
  if(draft&&draft.date>=t.date&&(!next||next.t.date>draft.date)){
   if(index.orgFor(draft.team)!==org){node.status='draftMismatch';return node;}
   node.status='draft';node.draft=draft;
   node.children=[visit({asset:draft.name,position:draft.position,from:draft.team,to:draft.team,toOrg:org,fromOrg:org},t,depth+1,draft.date)];
   return node;
  }
  if(!next){node.status=key.startsWith('origin:')?'originUnknown':key.startsWith('pick:')?'pickUnknown':'end';return node;}
  if(next.m.fromOrg!==org){node.status='gap';return node;}
  // Distinct exchanges recorded in the same instant cannot establish a custody order.
  if((next.t.dateText&&next.t.dateText===t.dateText)||later.some(e=>e!==next&&e.t.id!==next.t.id&&e.t.dateText&&e.t.dateText===next.t.dateText)){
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

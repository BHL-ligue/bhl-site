import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createTreeIndex,buildTree,assetKey,selectionFor,groupFlow} from './bhl-trade-tree-model.mjs';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const fetched=[];const ctx={window:{},console,fetch:async path=>{fetched.push(path);return {ok:true,json:async()=>read(path)}}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('bhl-trades.js','utf8'),ctx);
const trades=await ctx.window.BHLTrades.load();
assert.equal(trades.length,412);
assert.equal(trades.reduce((n,t)=>n+t.moves.length,0),2361);
assert.equal(fetched.length,2);
assert(trades.every(t=>t.date));
const orgFor=n=>ctx.window.BHLTrades.identity(n)?.[0]||'';
const linkData=read('bhl-trade-pick-links.json');
const ix=createTreeIndex(trades,[...read('bhl-trade-draft-index.json').picks,...(linkData.undatedPicks||[])],orgFor,linkData.links);
let counts={},example;
function scan(n){counts[n.status]=(counts[n.status]||0)+1;n.children.forEach(scan);}
for(const t of trades)for(const org of new Set(t.moves.map(m=>m.toOrg))){
 const graph=buildTree(ix,t,org);
 graph.roots.forEach(scan);
 if(!example&&graph.transactions>=3)example={trade:t.id,org,transactions:graph.transactions};
}
assert(counts.trade>0);assert(counts.draft>0);assert(counts.reference>0);
assert.notEqual(assetKey({asset:'Elias Pettersson',position:'C'},orgFor),assetKey({asset:'Elias Pettersson',position:'D'},orgFor));
assert.equal(orgFor('Cleveland Barons'),orgFor('Boston Bruins'));
assert.equal(orgFor('Edmonton Oilers'),orgFor('Ottawa Senators'));
console.log({trades:trades.length,moves:2361,counts,example,requests:fetched});

const exampleTrade=trades.find(t=>t.id==='160');
const pick=exampleTrade.moves.find(m=>m.asset.includes('Round 10'));
assert.equal(selectionFor(ix,pick).name,'Marcus Foligno');
assert.equal(selectionFor(ix,pick).overall,157);
assert(selectionFor(ix,pick).reconstructed);
const g=buildTree(ix,exampleTrade,'HARTFORD',7);
assert.equal(g.roots.find(n=>n.move===pick).trade.id,'172');
const grouped=groupFlow(g,exampleTrade);
assert.equal(grouped.filter(e=>e.key==='t172').length,1);
assert(!Object.keys(linkData.links).some(k=>k.startsWith('origin:2019:1:')));
const old=selectionFor(ix,{asset:'2019 Draft Pick, Round 1 Pick 1',position:''});assert.equal(old.round,2);assert.equal(old.fantraxRound,1);
console.log('Example #160 verified',selectionFor(ix,pick),grouped.map(e=>e.key));


const {layoutFlow}=await import('./bhl-trade-tree-model.mjs');
for(const t of trades)for(const org of new Set(t.moves.map(m=>m.toOrg))){
 const events=groupFlow(buildTree(ix,t,org,7),t),layout=layoutFlow(events);
 assert.equal(layout.rows.flat().length,events.length);
 assert.equal(new Set(layout.rows.flat().map(e=>e.key)).size,events.length);
 for(const edge of layout.edges)assert(layout.levels.get(edge.target)>layout.levels.get(edge.source),'dependency must proceed to later layer');
}
const merged=layoutFlow([{key:'a',type:'trade',inputs:[{source:'root'},{source:'root'}]},{key:'b',type:'trade',inputs:[{source:'root'}]},{key:'c',type:'draft',inputs:[{source:'a'},{source:'b'}]}]);
assert.equal(merged.rows.length,2);
assert.equal(merged.edges.length,4);
console.log('Visual DAG: all dependency layers and merged edges validated.');

const {focusFlow}=await import('./bhl-trade-tree-model.mjs');
const focus=focusFlow(merged.edges,'root','a');
assert.deepEqual([...focus.nodes].sort(),['a','c','root']);
assert.equal(focus.edges.size,2);
const secondary=focusFlow(merged.edges,'a','c');
assert.deepEqual([...secondary.nodes].sort(),['a','c','root']);
assert.equal(secondary.edges.size,2);
console.log('Branch focus excludes unrelated sibling paths, preserves shared transactions.');

export const lineupGroups=[
 {title:'Attaquants',rows:[...Array.from({length:4},(_,i)=>({prefix:'F'+(i+1),label:'Trio '+(i+1),positions:['AG','C','AD'],group:'F'})),{prefix:'EX',label:'5e trio (supplémentaire)',positions:['Attaquant'],group:'F',slotOffset:0,gridSlots:3,optional:true}]},
 {title:'Défenseurs',rows:[...Array.from({length:4},(_,i)=>({prefix:'D'+(i+1),label:'Paire '+(i+1),positions:['DG','DD'],group:'D',optional:i===3})),{prefix:'EX',label:'Défenseur supplémentaire',positions:['Défenseur'],group:'D',slotOffset:1,gridSlots:2,optional:true}]},
 {title:'Gardiens',rows:[{prefix:'G',label:'Gardiens',positions:['Titulaire','Auxiliaire','3e gardien'],group:'G'}]},
 {title:'Avantage numérique',rows:Array.from({length:2},(_,i)=>({prefix:'AN'+(i+1),label:'AN'+(i+1),positions:['1','2','3','4','5'],group:'S'}))}
];
export const lineupSlotKey=(row,i)=>row.prefix+'-'+(i+(row.slotOffset||0));
export function lineupRole(slots,id){
 let trio='—',an=[];
 for(const section of lineupGroups)for(const row of section.rows)for(let i=0;i<row.positions.length;i++){
  if(slots?.[lineupSlotKey(row,i)]!==id)continue;
  if(row.prefix.startsWith('AN')){if(!an.includes(row.label))an.push(row.label);}
  else if(row.prefix==='G')trio=row.positions[i];
  else if(row.prefix==='EX')trio='Extra';
  else trio=row.label;
 }
 return [trio,an.join(' / ')||'—'];
}
export function validateLineup(slots,players,groupOf){
 const seen=new Set(),pp=new Set(),valid={};
 for(const section of lineupGroups)for(const row of section.rows)for(let i=0;i<row.positions.length;i++){
  const key=lineupSlotKey(row,i),id=slots[key];if(!id)continue;
  const p=players.find(p=>p.id===id),g=row.groups?.[i]||row.group,isPP=g==='S';
  if(!p||(isPP?groupOf(p)==='G':groupOf(p)!==g))throw Error('Position incompatible : '+row.label+' · '+row.positions[i]);
  const bucket=isPP?pp:seen;if(bucket.has(id))throw Error(p.name+' figure deux fois dans '+(isPP?'les unités d’avantage numérique':'l’alignement')+'.');
  bucket.add(id);valid[key]=id;
 }
 return valid;
}

import assert from 'node:assert/strict';
import {finite,periodList,matchGroups,statusFor,currentRows,meetings,scoreSeries,chartSeries,lineupColumns,lineupValue,fpPerGame} from '../bhl-centre-matchs-model.mjs';
const teams=Array.from({length:16},(_,i)=>({id:String(i),name:'T'+i}));
const round=shift=>Array.from({length:8},(_,i)=>({away:{teamId:String(i),score:i},home:{teamId:String(8+(i+shift)%8),score:i+1}}));
const games=[...round(0),...round(1),...round(2)];
const snapshot={teams, scoringPeriod:12,rosterPeriod:12,matchups:games,schedule:[{period:11,matchups:games},{period:12,matchups:[]},{period:13,matchups:games}]};
assert.equal(matchGroups(games,16).length,3);
assert.equal(matchGroups(games.slice(1),16).length,1);
assert.equal(periodList(snapshot)[1].matchups.length,24);
assert.equal(statusFor(13,snapshot),'À venir');
assert.equal(statusFor(11,snapshot),'Terminé');
assert.ok(!finite(null));assert.ok(finite(0));
const team={name:'T0',players:[{id:'x',name:'X',position:'C',status:'ACTIVE'},{id:'y',name:'Y',position:'G',status:'RESERVE'}]};
assert.equal(currentRows(snapshot,{period:11,players:[]},12,team)[0].fpts,null);
assert.equal(currentRows(snapshot,{period:12,players:[{id:'x',team:'T0',fpts:0,gp:1}]},12,team)[0].fpts,0);
assert.equal(currentRows(snapshot,null,11,team).length,0);
assert.equal(meetings(periodList(snapshot),games[0],12,12).length,1);
assert.equal(scoreSeries({period:12,samples:[{at:'2026-12-20T15:00:00Z',scores:{0:0,8:1}},{at:'2026-12-20T15:15:00Z',scores:{0:5}}]},games[0],12).length,1);
assert.equal(lineupValue({stats:{G:2,A:3}},'PTS'),5);
assert.equal(lineupValue({stats:{G:0,A:0}},'PTS'),0);
assert.equal(lineupValue({stats:{G:2}},'PTS'),null);
assert.equal(lineupValue({stats:{W:0}},'W'),0);
assert.equal(lineupValue({},'W'),null);
assert.equal(lineupColumns('goalie').length,4);
assert.equal(lineupColumns('forward').length,8);
console.log('GameCenter model tests passed');

assert.equal(fpPerGame({fpts:11.15,gp:3}),11.15/3);
assert.equal(fpPerGame({fpts:0,gp:3}),0);
assert.equal(fpPerGame({fpts:-2,gp:1}),-2);
assert.equal(fpPerGame({fpts:10,gp:0}),null);
assert.equal(fpPerGame({fpts:null,gp:2}),null);
assert.equal(fpPerGame({fpts:10,gp:null}),null);


const {franchiseKey,historicalMeetings,closestMeetings,meetingRecord,parseFranchiseRecord}=await import('../bhl-centre-matchs-model.mjs');
assert.equal(franchiseKey('Cleveland Barons'),franchiseKey('Boston Bruins'));
assert.equal(franchiseKey('Edmonton Oilers'),franchiseKey('Ottawa Senators'));
assert.equal(franchiseKey('Detroit Cougars'),franchiseKey('Detroit Red Wings'));
assert.equal(franchiseKey('Winnipeg Jets'),franchiseKey('Colorado Avalanche'));
assert.equal(franchiseKey('Vegas Golden Knights'),franchiseKey('Florida Panthers'));
assert.equal(franchiseKey('Montreal Maroons'),franchiseKey('Montréal Canadiens'));
const duel={away:{teamName:'Detroit Red Wings'},home:{teamName:'Boston Bruins'}};
const archived={seasons:[{season:'2018-19',rounds:[
 {period:24,number:1,matches:[{teams:[{id:'a',name:'Cleveland Barons',score:101.55},{id:'b',name:'Detroit Cougars',score:101.5}],winner:'a'}]},
 {period:25,number:2,interrupted:true,matches:[{teams:[{id:'a',name:'Cleveland Barons',score:100},{id:'b',name:'Detroit Cougars',score:100}],winner:null}]}
]}]};
const cur={period:1,matchups:[{away:{teamId:'x',teamName:'Detroit Red Wings',score:90},home:{teamId:'y',teamName:'Boston Bruins',score:85}}]};
const h2h=historicalMeetings([cur,{...cur,period:2}],duel,2,'2026-27',archived);
assert.equal(h2h.length,2);
assert.equal(closestMeetings(h2h)[0].diff,.05);
assert.equal(closestMeetings(h2h)[0].a.name,'Detroit Cougars');
assert.equal(meetingRecord(h2h).wins,1);
assert.equal(meetingRecord(h2h).losses,1);
assert.deepEqual(parseFranchiseRecord({ok:true,data:{rows:[['','','BOSTON','22','6','0.786','28']]}},'Cleveland Barons'),{wins:22,losses:6,games:28,ties:0});
console.log('Franchise history tests passed');

// Overlapping Fantrax snapshots never produce a second line.
const chartOfficial=[{at:'2026-12-14T12:00:00Z',a:0,b:0},{at:'2026-12-19T18:00:00Z',a:99,b:98},{at:'2026-12-20T23:00:00Z',a:145,b:140}];
const chartDaily=[{at:'2026-12-15T04:59:59Z',a:12,b:13},{at:'2026-12-20T04:59:59Z',a:110,b:108},{at:'2026-12-21T04:59:59Z',a:149,b:142}];
const chartFinal=chartSeries(chartOfficial,chartDaily,{a:148,b:143},true);
assert.deepEqual(chartFinal.map(x=>x.source),['official','daily','daily','final']);
assert.deepEqual(chartFinal.at(-1),{at:chartDaily.at(-1).at,a:148,b:143,source:'final'});
assert.equal(chartSeries(chartOfficial,[],null).length,3);
assert.deepEqual(chartSeries(chartOfficial,chartDaily.slice(0,2),null,false).map(x=>x.source),['official','daily','daily','official']);
assert.equal(chartOfficial.length,3);
console.log('Single chronological chart: overlapping snapshots removed');

assert.equal(chartSeries(chartOfficial,[],{a:148,b:143,at:'2026-12-21T04:59:59Z'},false).length,4);

const {rivalryStats}=await import('../bhl-centre-matchs-model.mjs');
const sampleRival=[
 {season:'2026-27',period:3,phase:'regular',a:{score:100},b:{score:97},winner:'a',diff:3},
 {season:'2026-27',period:2,phase:'regular',a:{score:90},b:{score:90},winner:null,diff:0},
 {season:'2026-27',period:1,phase:'regular',a:{score:80},b:{score:10},winner:'a',diff:70},
 {season:'2025-26',period:25,phase:'playoff',round:3,a:{score:80},b:{score:90},winner:'b',diff:10},
 {season:'2025-26',period:4,phase:'regular',a:{score:80},b:{score:90},winner:'b',diff:10}
];
const rr=rivalryStats(sampleRival);
assert.equal(rr.record.games,5);assert.equal(rr.closeCount,2);assert.equal(rr.finals,1);
assert.deepEqual(rr.longest,{a:1,b:2});assert.deepEqual(rr.currentStreak,{side:'a',count:1});
assert.equal(rr.largest.a.diff,70);assert.equal(rr.phases.playoff.losses,1);
assert.equal(rr.seasons[0].games,3);
assert.deepEqual(rivalryStats([]).currentStreak,{side:null,count:0});
assert.equal(rivalryStats([]).avgDiff,null);
assert.equal(rivalryStats(sampleRival.slice().reverse()).recent[0].period,3);
console.log('Historical rivalry statistics passed');

const {portraitSources}=await import('../bhl-centre-matchs-model.mjs');
const barron={status:'confirmed',nhlId:8480289,nhlTeam:null};
assert.equal(portraitSources(barron,2026,'WPG').primary[0],'https://assets.nhle.com/mugs/nhl/20262027/WPG/8480289.png');
assert.ok(portraitSources(barron,2026).fallback.includes('https://assets.nhle.com/mugs/nhl/20252026/NHL/8480289.png'));
assert.equal(portraitSources({...barron,status:'unresolved'},2026,'WPG'),null);
console.log('Portrait fallback tests passed');

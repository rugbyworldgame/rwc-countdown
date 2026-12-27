import assert from 'node:assert/strict';
import '../assets/js/match-selection.js';
const choose=globalThis.RugbyMatchSelection.choose;
const matches=['14:45','17:05','20:00','22:00'].map((time,id)=>({id,start:`2026-10-24T${time}:00+03:00`}));
const unsorted=[...matches].reverse();
assert.equal(choose(unsorted,Date.parse('2026-10-24T00:00:00+03:00')).id,0);
for (const m of matches) {
  const start=Date.parse(m.start);
  assert.equal(choose(unsorted,start-1).id,[0,0,2,2][m.id]);
  assert.equal(choose(unsorted,start).id,m.id);
  assert.equal(choose(unsorted,start+1).id,m.id);
}
assert.equal(choose(matches,Date.parse('2026-12-01T00:00:00Z')).id,3);
assert.equal(choose([{...matches[0],status:'live'},...matches.slice(1)],Date.parse(matches[2].start)).id,2);
assert.equal(choose(matches.map(m=>({...m,status:'finished'})),Date.parse(matches[3].start)).id,3);
// A long gap must select the next fixture.
assert.equal(choose([matches[0],matches[3]],Date.parse('2026-10-24T21:59:59+03:00')).id,3);
assert.deepEqual(unsorted,[...matches].reverse()); // no reordering of caller data
assert.equal(choose([matches[0]],0).id,0);
assert.equal(choose([],0),undefined);
console.log('Selection: all Moscow start boundaries, long gap, last retained, statuses, single/empty PASS');

// A new Moscow day must not keep yesterday's broadcast before today's first kickoff.
const weekend=[
 {id:'friday',start:'2026-10-30T22:45:00+03:00'},
 {id:'saturday-first',start:'2026-10-31T15:45:00+03:00'},
 {id:'saturday-next',start:'2026-10-31T18:00:00+03:00'},
 {id:'sunday',start:'2026-11-01T23:05:00+03:00'}
];
for(const [at,id] of [
 ['2026-10-30T20:59:59Z','friday'],
 ['2026-10-30T21:00:00Z','friday'],
 ['2026-10-31T14:30:00+03:00','saturday-first'],
 ['2026-10-31T15:45:00+03:00','saturday-first'],
 ['2026-10-31T17:59:59+03:00','saturday-first'],
 ['2026-10-31T18:00:00+03:00','saturday-next'],
 ['2026-10-31T21:00:00Z','sunday'],
 ['2026-11-02T12:00:00+03:00','sunday']
]) assert.equal(choose([...weekend].reverse(),Date.parse(at)).id,id,at);
console.log('Multi-day selection: Moscow midnight, pre-match entry and subsequent starts PASS');

const {state, label, endOf, inWindow, validSchedule}=globalThis.RugbyMatchSelection;
const fixture={id:'a', status:'scheduled', start:'2026-12-27T20:30:00+03:00',
  home:{name:'A'},away:{name:'B'},video:'https://vkvideo.ru/video_ext.php?oid=-1&id=2'};
const start=Date.parse(fixture.start), end=start+140*60000;
assert.equal(endOf(fixture),end);
assert.equal(label(fixture,start-1),'Предстоит');
assert.equal(label(fixture,start),'В эфире');
assert.equal(label(fixture,end-1),'В эфире');
assert.equal(label(fixture,end),'Матч завершён по расписанию');
assert.equal(label({start:fixture.start,hasVideo:true},start),'В эфире');
assert.equal(label({...fixture,video:null},start),'Ожидаем трансляцию');
assert.equal(label({...fixture,video:'https://invalid.example/'},start),'Ожидаем трансляцию');
assert.equal(inWindow(fixture,start+130*60000),true);
assert.equal(inWindow(fixture,end-1),true);
assert.equal(inWindow(fixture,end),false);
assert.equal(inWindow({...fixture,video:null},start),false);
assert.equal(inWindow({...fixture,video:'https://invalid.example/'},start),false);
for (const status of ['finished','postponed','cancelled']) {
  assert.equal(state({...fixture,status},end+1),status);
  assert.equal(inWindow({...fixture,status},start),false);
}
const live={...fixture,status:'live'};
assert.equal(label(live,end+1),'В эфире');
assert.equal(state({...live,end:new Date(end).toISOString()},end),'finished');
const midnight=Date.parse('2026-12-28T00:50:00+03:00');
assert.equal(endOf({...fixture,sessionTitle:'A',scheduleBlocks:[{games:[{time:'00:10'}]}]}),midnight);
assert.equal(endOf({...fixture,session:true,lastGameTime:'00:10'}),midnight);
assert.equal(validSchedule({matches:[fixture],featured:['a']}),true);
assert.equal(validSchedule({matches:[fixture],featured:['b']}),false);
assert.equal(validSchedule({matches:[fixture,fixture],featured:[]}),false);
console.log('Shared schedule: 130/140 minutes, manual state, video, midnight and partial updates PASS');

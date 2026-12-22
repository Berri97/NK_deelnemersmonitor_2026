import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DRAW_MS,startDraw,drawView,postDrawStatus,postDrawLog} from '../public/draw-lock.mjs';
import {buildAll} from '../public/rankings.mjs';
import {makeXlsx} from '../public/ranking-xlsx.mjs';
const fixture=()=>JSON.parse(fs.readFileSync(new URL('./ranking-fixture.json',import.meta.url),'utf8'));
const pre='2026-12-24T15:59:59.999Z',post='2026-12-24T16:05:00Z';
const source=()=>({...fixture(),checkedAt:pre,monitor:{status:'ok'}});
const lock=(d,now=DRAW_MS)=>startDraw(d,{now,expectedCheckedAt:d.checkedAt,actor:'test-ref'});
function changed(d,at=post){
  const old=d.participants.find(x=>x.number===154),res=d.participants.find(x=>x.number===164);
  const withdrawn={...old,status:'withdrawn'},promoted={...res,reserve:null};
  return {...d,checkedAt:at,participants:d.participants.map(x=>x.number===154?withdrawn:x.number===164?promoted:x),
    changes:[...d.changes,{event:'sprint',at,before:old,after:withdrawn,title:'Afmelding'},{event:'sprint',at,before:res,after:promoted,title:'Doorgeschoven'}]};
}
test('planned time never freezes; manual start can be earlier or later',()=>{
  const d=source(),exact=changed(d,new Date(DRAW_MS).toISOString());
  assert.equal(drawView(exact,DRAW_MS).mode,'live');
  assert.equal(drawView(exact,DRAW_MS+3600000).mode,'live');
  assert.equal(lock(d,DRAW_MS-1).drawLock.lockedAt,pre);
  assert.equal(lock(exact,Date.parse(post)).drawLock.checkedAt,exact.checkedAt);
});
test('all four rankings, history and Excel permanently frozen; live changes separate',()=>{
  const d=source(),locked=lock(d),updated=changed(locked);
  assert.equal(locked.drawLock.lockedAt,new Date(DRAW_MS).toISOString());
  assert.deepEqual(Object.keys(locked.drawLock.rankings),['M500A','M5000A','M500S','M1000S']);
  assert.equal(locked.drawLock.rankings.M500S.participants[0].number,154);
  assert.equal(buildAll(updated).M500S.participants[0].number,162);
  assert.deepEqual(drawView(updated,Date.parse(post)).rankings,locked.drawLock.rankings);
  assert.deepEqual(makeXlsx(updated.drawLock.sheets),makeXlsx(locked.drawLock.sheets));
  assert.throws(()=>lock(updated,Date.parse(post)),/al gestart/);
  assert.equal(postDrawLog(updated,'M500S').length,2);
  assert.ok(postDrawStatus(updated,'M500S').some(x=>x.detail.includes('Afgemeld')));
  assert.ok(postDrawStatus(updated,'M500S').some(x=>x.detail.includes('reserve 4')));
  assert.equal(postDrawStatus(updated,'M500A').length,0);
});
test('start rejects failed, stale, unreviewed and malformed source',()=>{
  const d=source();
  assert.throws(()=>lock({...d,monitor:{status:'error'}}),/Bronmeting/);
  assert.throws(()=>lock(d,DRAW_MS+16*60000),/ouder/);
  assert.throws(()=>startDraw(d,{now:DRAW_MS,expectedCheckedAt:post,actor:'test-ref'}),/gecontroleerde/);
  assert.throws(()=>lock({...d,participants:[]}),/Lege bronlijst/);
  assert.equal(drawView(d,Date.parse(post)).mode,'live');
});
test('withdrawal before draw and official skipped reserve included, no automatic promotion',()=>{
  const d=changed(source(),pre),locked=lock(d);
  assert.equal(locked.drawLock.rankings.M500S.participants[0].number,162);
  assert.equal(locked.drawLock.rankings.M500S.participants.find(x=>x.number===164).rank,14);
  assert.deepEqual(locked.drawLock.rankings.M500S.reserves.map(x=>x.reserve),[1,2,3,5,6,7,8]);
  assert.equal(postDrawStatus(locked,'M500S').length,0);
});
test('removed row is not an explicit withdrawal; new entrant receives no frozen position',()=>{
  const d=lock(source());
  const next={...d,checkedAt:post,participants:d.participants.filter(x=>x.number!==154)};
  next.participants.push({event:'sprint',number:999,name:'Test nieuwe rijder',status:'confirmed',reserve:null});
  const changes=postDrawStatus(next,'M500S');
  assert.ok(changes.some(x=>x.detail.includes('geen expliciete afmelding')));
  assert.ok(changes.some(x=>x.name==='Test nieuwe rijder'&&x.detail.includes('geen nieuwe rankingpositie')));
  assert.equal(drawView(next).rankings.M500S.participants.some(x=>x.number===999),false);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DRAW_AT,DRAW_MS,freezeDraw,drawView,postDrawStatus,postDrawLog} from '../public/draw-lock.mjs';
import {buildAll} from '../public/rankings.mjs';
import {makeXlsx} from '../public/ranking-xlsx.mjs';
const fixture=()=>JSON.parse(fs.readFileSync(new URL('./ranking-fixture.json',import.meta.url),'utf8'));
const pre='2026-12-24T15:59:59.999Z',post='2026-12-24T16:05:00Z';
const source=()=>({...fixture(),checkedAt:pre,monitor:{status:'ok'}});
function changed(d,at=post){
  const old=d.participants.find(x=>x.number===154),res=d.participants.find(x=>x.number===164);
  const withdrawn={...old,status:'withdrawn'},promoted={...res,reserve:null};
  return {...d,checkedAt:at,participants:d.participants.map(x=>x.number===154?withdrawn:x.number===164?promoted:x),
    changes:[...d.changes,{event:'sprint',at,before:old,after:withdrawn,title:'Afmelding'},{event:'sprint',at,before:res,after:promoted,title:'Doorgeschoven'}]};
}
test('CET cutoff exact, no early freeze; exact cutoff sample excluded',()=>{
  const d=source(),exact=changed(d,new Date(DRAW_MS).toISOString());
  assert.equal(DRAW_MS,Date.parse('2026-12-24T16:00:00Z'));
  assert.equal(freezeDraw(d,[],DRAW_MS-1),d);
  assert.equal(drawView(d,DRAW_MS-1).mode,'live');
  assert.equal(drawView(exact,DRAW_MS).mode,'waiting');
  assert.equal(freezeDraw(exact,[],DRAW_MS).drawLock,undefined);
  assert.equal(freezeDraw(exact,[d],DRAW_MS).drawLock.checkedAt,pre);
});
test('all four rankings, history and Excel permanently frozen; live changes separate',()=>{
  const d=source(),locked=freezeDraw(d,[],DRAW_MS),updated=changed(locked);
  assert.equal(locked.drawLock.cutoff,DRAW_AT);
  assert.deepEqual(Object.keys(locked.drawLock.rankings),['M500A','M5000A','M500S','M1000S']);
  assert.equal(locked.drawLock.rankings.M500S.participants[0].number,154);
  assert.equal(buildAll(updated).M500S.participants[0].number,162);
  assert.deepEqual(drawView(updated,Date.parse(post)).rankings,locked.drawLock.rankings);
  assert.deepEqual(makeXlsx(updated.drawLock.sheets),makeXlsx(locked.drawLock.sheets));
  assert.equal(freezeDraw(updated,[changed(d)],Date.parse(post)),updated);
  assert.equal(postDrawLog(updated,'M500S').length,2);
  assert.ok(postDrawStatus(updated,'M500S').some(x=>x.detail.includes('Afgemeld')));
  assert.ok(postDrawStatus(updated,'M500S').some(x=>x.detail.includes('reserve 4')));
  assert.equal(postDrawStatus(updated,'M500A').length,0);
});
test('delayed workflow chooses latest valid pre-cutoff snapshot, not post-cutoff or malformed',()=>{
  const d=source(),next=changed(d),older={...d,checkedAt:'2026-12-24T15:40:00Z'};
  const bad={...d,checkedAt:pre,participants:[]};
  const frozen=freezeDraw(next,[older,bad,d,next],Date.parse(post));
  assert.equal(frozen.drawLock.checkedAt,pre);
  assert.equal(frozen.drawLock.rankings.M500S.participants[0].number,154);
  assert.equal(frozen.drawLock.history.M500S.some(x=>Date.parse(x.at)>=DRAW_MS),false);
});
test('failed source retains last successful snapshot; no snapshot fails closed but live roster stays',()=>{
  const d=source(),failed={...d,monitor:{status:'error',lastAttempt:post}};
  const frozen=freezeDraw(failed,[d],Date.parse(post));
  assert.equal(frozen.drawLock.checkedAt,pre);
  assert.equal(frozen.monitor.status,'error');
  const missing=freezeDraw(changed(d),[],Date.parse(post));
  assert.equal(drawView(missing,Date.parse(post)).rankings,null);
  assert.equal(missing.participants.find(x=>x.number===154).status,'withdrawn');
});
test('withdrawal before draw and official skipped reserve included, no automatic promotion',()=>{
  const d=changed(source(),pre),locked=freezeDraw(d,[],DRAW_MS);
  assert.equal(locked.drawLock.rankings.M500S.participants[0].number,162);
  assert.equal(locked.drawLock.rankings.M500S.participants.find(x=>x.number===164).rank,14);
  assert.deepEqual(locked.drawLock.rankings.M500S.reserves.map(x=>x.reserve),[1,2,3,5,6,7,8]);
  assert.equal(postDrawStatus(locked,'M500S').length,0);
});
test('removed row is not an explicit withdrawal; new entrant receives no frozen position',()=>{
  const d=freezeDraw(source(),[],DRAW_MS);
  const next={...d,checkedAt:post,participants:d.participants.filter(x=>x.number!==154)};
  next.participants.push({event:'sprint',number:999,name:'Test nieuwe rijder',status:'confirmed',reserve:null});
  const changes=postDrawStatus(next,'M500S');
  assert.ok(changes.some(x=>x.detail.includes('geen expliciete afmelding')));
  assert.ok(changes.some(x=>x.name==='Test nieuwe rijder'&&x.detail.includes('geen nieuwe rankingpositie')));
  assert.equal(drawView(next).rankings.M500S.participants.some(x=>x.number===999),false);
});

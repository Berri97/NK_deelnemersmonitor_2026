import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {startDraw,DRAW_MS,withdrawalInfo,rankingWithdrawal,drawView} from '../public/draw-lock.mjs';
import {compare,applyFailure} from '../scripts/model.mjs';
import {makeXlsx} from '../public/ranking-xlsx.mjs';
const pre='2026-12-24T15:55:00Z',exact='2026-12-24T16:00:00Z',post='2026-12-24T16:05:00Z',later='2026-12-24T16:20:00Z';
const source=()=>({...JSON.parse(fs.readFileSync(new URL('./ranking-fixture.json',import.meta.url),'utf8')),checkedAt:pre,monitor:{status:'ok'}});
const lock=d=>startDraw(d,{now:DRAW_MS,expectedCheckedAt:d.checkedAt,actor:'test-ref'});
const rider=d=>d.participants.find(p=>p.event==='sprint'&&p.number===154);
function update(d,rows,at){return {...d,checkedAt:at,participants:rows,changes:[...d.changes,...compare(d.participants,rows,at)]};}
function status(d,s,at){return update(d,d.participants.map(p=>p===rider(d)?{...p,status:s}:p),at);}
test('withdrawal before cutoff remains ordinary; exact cutoff is post-draw detection',()=>{
  const d=source(),a=status(d,'withdrawn','2026-12-24T15:59:59.999Z'),b=status(lock(d),'withdrawn',exact);
  assert.equal(withdrawalInfo(a,rider(a)).code,'withdrawn');
  assert.deepEqual(withdrawalInfo(b,rider(b)),{code:'withdrawn-after-draw',at:exact});
});
test('post-draw badge for live roster and frozen rank; no mutation or export change',()=>{
  const d=lock(source()),before=JSON.stringify(d.drawLock),next=status(d,'withdrawn',post);
  const frozen=d.drawLock.rankings.M500S.participants.find(p=>p.number===154);
  assert.deepEqual(rankingWithdrawal(next,frozen),withdrawalInfo(next,rider(next)));
  assert.equal(rankingWithdrawal(next,frozen).code,'withdrawn-after-draw');
  assert.equal(frozen.status,'confirmed');
  assert.equal(JSON.stringify(next.drawLock),before);
  assert.deepEqual(drawView(next).rankings,d.drawLock.rankings);
  assert.deepEqual(makeXlsx(next.drawLock.sheets),makeXlsx(d.drawLock.sheets));
});
test('latest episode: re-confirmation clears label, later withdrawal restores it',()=>{
  const a=lock(status(source(),'withdrawn',pre)),b=status(a,'confirmed',post),c=status(b,'withdrawn',later);
  assert.equal(withdrawalInfo(a,rider(a)).code,'withdrawn');
  assert.equal(withdrawalInfo(b,rider(b)),null);
  assert.deepEqual(withdrawalInfo(c,rider(c)),{code:'withdrawn-after-draw',at:later});
});
test('source error and unchanged subsequent sample preserve original detection',()=>{
  const a=status(lock(source()),'withdrawn',post),b=applyFailure(a,later,'test failure'),c=update(a,a.participants,later);
  assert.deepEqual(withdrawalInfo(b,rider(b)),withdrawalInfo(a,rider(a)));
  assert.deepEqual(withdrawalInfo(c,rider(c)),withdrawalInfo(a,rider(a)));
});
test('missing row or newly observed already withdrawn is not a timed withdrawal',()=>{
  const d=lock(source()),frozen=d.drawLock.rankings.M500S.participants.find(p=>p.number===154);
  const removed=update(d,d.participants.filter(p=>p!==rider(d)),post);
  assert.equal(rankingWithdrawal(removed,frozen),null);
  const added=update(removed,[...removed.participants,{...rider(d),status:'withdrawn'}],later);
  assert.deepEqual(withdrawalInfo(added,rider(added)),{code:'withdrawn',at:null});
});
test('event scoped identity, number change does not lose detected withdrawal',()=>{
  const d=lock(source()),a=status(d,'withdrawn',post);
  const b=update(a,a.participants.map(p=>p===rider(a)?{...p,number:999}:p),later);
  assert.equal(withdrawalInfo(b,b.participants.find(p=>p.number===999)).code,'withdrawn-after-draw');
  assert.equal(withdrawalInfo(b,{...rider(a),event:'allround'}).code,'withdrawn');
});

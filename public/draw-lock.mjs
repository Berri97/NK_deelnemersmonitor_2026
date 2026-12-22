import {RANKINGS} from './rankings-data.mjs';
import {buildAll,rankingHistory,exportRows,validateData,STATUS} from './rankings.mjs';
export const DRAW_AT='2026-12-24T17:00:00+01:00';
export const DRAW_MS=Date.parse(DRAW_AT);
export const drawDue=(now=Date.now())=>Number(now)>=DRAW_MS;
const norm=x=>String(x??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl');
const same=(a,b)=>a.event===b.event&&((a.id&&b.id)?a.id===b.id:norm(a.name)===norm(b.name));

// Snapshots are written only after successful double reads. Never use a post-cutoff
// measurement, even when the first scheduled run starts late or a source fails.
export function freezeDraw(data,snapshots=[],now=Date.now(),previous=null){
  if(data.drawLock||!drawDue(now))return data;
  const candidates=[...snapshots,...[data,previous].filter(x=>x?.monitor?.status==='ok')];
  const sorted=candidates.filter(x=>Number.isFinite(Date.parse(x?.checkedAt))&&Date.parse(x.checkedAt)<DRAW_MS)
    .sort((a,b)=>Date.parse(b.checkedAt)-Date.parse(a.checkedAt));
  for(const candidate of sorted){
    const source={...data,checkedAt:candidate.checkedAt,deadline:candidate.deadline??data.deadline,
      participants:candidate.participants,changes:data.changes.filter(c=>Date.parse(c.at)<=Date.parse(candidate.checkedAt)),
      monitor:{status:'ok',lastAttempt:candidate.checkedAt}};
    try{validateData(source);}catch{continue;}
    const rankings=buildAll(source);
    const history=Object.fromEntries(Object.entries(RANKINGS).map(([k,s])=>[k,rankingHistory(source,s)]));
    const sheets=exportRows(source,rankings,{now:DRAW_MS,drawAt:DRAW_AT});
    // Materialize all four rankings and export, not just the input: later time or
    // algorithm changes cannot silently change the fixed order.
    return {...data,drawLock:JSON.parse(JSON.stringify({version:1,cutoff:DRAW_AT,checkedAt:source.checkedAt,
      lockedAt:new Date(now).toISOString(),rankings,history,sheets}))};
  }
  return data;
}
export function drawView(data,now=Date.now()){
  if(data?.drawLock)return {mode:'locked',rankings:data.drawLock.rankings};
  if(drawDue(now))return {mode:'waiting',rankings:null};
  return {mode:'live',rankings:buildAll(data)};
}
export function postDrawStatus(data,key){
  const frozen=data.drawLock?.rankings?.[key];if(!frozen)return [];
  const event=RANKINGS[key].event,live=data.participants.filter(p=>p.event===event);
  const old=[...frozen.participants,...frozen.reserves,...frozen.withdrawn];
  const out=[];
  for(const p of live){
    const before=old.find(q=>same(q,p));
    if(p.status==='withdrawn'&&before?.status!=='withdrawn')out.push({name:p.name,detail:withdrawalInfo(data,p)?.code==='withdrawn-after-draw'?'Afgemeld na loting (detectie)':'Afgemeld sinds vastgezette meting'});
    else if(p.status!=='withdrawn'&&p.reserve===null&&before?.reserve!=null)out.push({name:p.name,detail:'Doorgeschoven vanuit reserve '+before.reserve+' · '+STATUS[p.status]+' · geen nieuwe rankingpositie'});
    else if(!before)out.push({name:p.name,detail:'Nieuw op bronlijst · '+STATUS[p.status]+' · geen nieuwe rankingpositie'});
    else if(before.status!==p.status||before.reserve!==p.reserve)out.push({name:p.name,detail:STATUS[p.status]+' · '+(p.reserve===null?'Deelnemer':'Reserve '+p.reserve)});
  }
  for(const p of old)if(!live.some(q=>same(q,p)))out.push({name:p.name,detail:'Niet meer op bronlijst · geen expliciete afmelding'});
  return out;
}
export function postDrawLog(data,key){
  return data.changes.filter(c=>c.event===RANKINGS[key].event&&Date.parse(c.at)>=DRAW_MS).slice().reverse();
}

// Classification is based on the most recent explicit status transition in the
// persistent detection log, not on the time a browser opens or a workflow fails.
// A new/reappearing row already marked withdrawn has no known withdrawal time.
export function withdrawalInfo(data,p){
  if(p?.status!=='withdrawn')return null;
  let latest=null;
  for(const c of data.changes??[]){
    if(c.event!==p.event||!Number.isFinite(Date.parse(c.at))||Date.parse(c.at)>Date.parse(data.checkedAt))continue;
    if(!((c.after&&same(c.after,p))||(!c.after&&c.before&&same(c.before,p))))continue;
    if(c.before&&c.after&&c.before.status===c.after.status)continue;
    if(!latest||Date.parse(c.at)>=Date.parse(latest.at))latest=c;
  }
  if(!latest?.before||latest.before.status==='withdrawn'||latest.after?.status!=='withdrawn')
    return {code:'withdrawn',at:null};
  return {code:Date.parse(latest.at)>=DRAW_MS?'withdrawn-after-draw':'withdrawn',at:latest.at};
}
export function rankingWithdrawal(data,frozenRow){
  const current=data.participants.find(p=>same(p,frozenRow));
  return withdrawalInfo(data,current);
}

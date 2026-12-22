import {RANKINGS} from './rankings-data.mjs';
import {buildAll,rankingHistory,exportRows,validateData,STATUS} from './rankings.mjs';
export const DRAW_AT='2026-12-24T17:00:00+01:00';
export const DRAW_MS=Date.parse(DRAW_AT);
const norm=x=>String(x??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl');
const same=(a,b)=>a.event===b.event&&((a.id&&b.id)?a.id===b.id:norm(a.name)===norm(b.name));

// The planned time is informational only. A successful explicit action is the lock.
export const drawTime=data=>data?.drawLock?.lockedAt??null;
export const effectiveDraw=data=>data?.drawRevisions?.at(-1)??data?.drawLock??null;
export function authorizedActor(actor,triggeringActor,allowed){
  const names=String(allowed??'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
  return [actor,triggeringActor].every(x=>typeof x==='string'&&names.includes(x.toLowerCase()));
}
const copy=x=>JSON.parse(JSON.stringify(x));
function materialize(source,lockedAt,version){
  const rankings=buildAll(source);
  const history=Object.fromEntries(Object.entries(RANKINGS).map(([k,s])=>[k,rankingHistory(source,s)]));
  const sheets=exportRows(source,rankings,{now:Date.parse(lockedAt),drawAt:lockedAt});
  for(const sheet of sheets)sheet.rows.splice(6,0,['Rankingversie',version]);
  return copy({version,checkedAt:source.checkedAt,lockedAt,rankings,history,sheets,source});
}
export function startDraw(data,{now=Date.now(),expectedCheckedAt,actor}={}){
  if(data.drawLock)throw Error('Loting is al gestart; oorspronkelijke ranking blijft behouden.');
  if(!actor?.trim())throw Error('Bevoegde gebruiker ontbreekt.');
  if(data.monitor?.status!=='ok'||expectedCheckedAt!==data.checkedAt)throw Error('Bronmeting niet geslaagd of niet gelijk aan de gecontroleerde meting.');
  const checked=Date.parse(data.checkedAt);
  if(!Number.isFinite(now)||!Number.isFinite(checked)||now<checked||now-checked>15*60000)throw Error('Bronmeting is ongeldig of ouder dan 15 minuten.');
  validateData(data);
  const lockedAt=new Date(now).toISOString();
  const source=copy({checkedAt:data.checkedAt,deadline:data.deadline,participants:data.participants,changes:data.changes,monitor:data.monitor});
  const lock={...materialize(source,lockedAt,1),actor};
  return {...data,drawLock:lock,drawRevisions:[],refereeDecisions:[]};
}
export function drawView(data){
  const lock=effectiveDraw(data);
  return lock?{mode:'locked',rankings:lock.rankings}:{mode:'live',rankings:buildAll(data)};
}
// Separate correction action: no mutation of the KNSB roster or original drawLock.
// Only the selected withdrawal episode and explicitly selected official reserve may
// affect a revised ranking. All other post-draw changes remain outside the ranking.
export function correctWithdrawal(data,{event,number,detectedAt,reason,actor,now=Date.now(),revise=false,promoteNumber=null}={}){
  if(!data.drawLock||!actor?.trim()||!['allround','sprint'].includes(event)||!Number.isSafeInteger(number)||number<=0||!reason?.trim()||reason.length>300)throw Error('Ongeldige correctie: loting, rijder, bevoegd account en openbare reden vereist.');
  if(!Number.isFinite(now)||now<Date.parse(data.checkedAt)||now<Date.parse(data.drawLock.lockedAt))throw Error('Ongeldig correctietijdstip.');
  const p=data.participants.find(x=>x.event===event&&x.number===number);
  const info=withdrawalInfo(data,p);
  if(!info?.at||info.at!==detectedAt||Date.parse(info.at)<Date.parse(drawTime(data)))throw Error('Geen overeenkomende actuele afmelding na loting.');
  const prior=(data.refereeDecisions??[]).filter(d=>same(d.rider,p)&&d.detectedAt===detectedAt);
  if(prior.some(d=>d.revise)||(!revise&&prior.length))throw Error('Deze afmelding is al gecorrigeerd.');
  if(promoteNumber!==null&&!revise)throw Error('Reserve kan alleen in een expliciete rankingcorrectie worden verwerkt.');
  const at=new Date(now).toISOString(),current=effectiveDraw(data);
  let revisions=data.drawRevisions??[],version=current.version;
  const decision={rider:copy(p),event,detectedAt,at,actor,reason:reason.trim(),revise,promoteNumber,version};
  if(revise){
    if(!current.source)throw Error('Oorspronkelijke bronstand ontbreekt; geen veilige rankingcorrectie mogelijk.');
    const source=copy(current.source),old=source.participants.find(x=>same(x,p));
    if(!old||old.status==='withdrawn')throw Error('Rijder niet actief in vastgezette ranking.');
    const next={...old,status:'withdrawn'};
    source.participants=source.participants.map(x=>same(x,old)?next:x);
    const changes=[{event,at,before:old,after:next,title:'Correctie scheidsrechter: afmelding vóór loting'}];
    if(promoteNumber!==null){
      const live=data.participants.find(x=>x.event===event&&x.number===promoteNumber);
      const reserve=live&&source.participants.find(x=>same(x,live));
      if(old.reserve!==null||!reserve||reserve.reserve===null||reserve.status==='withdrawn'||live.status==='withdrawn'||live.reserve!==null)throw Error('Reserve niet officieel doorgeschoven of niet beschikbaar in de vastgezette ranking.');
      const promoted={...reserve,reserve:null,status:live.status};
      source.participants=source.participants.map(x=>same(x,reserve)?promoted:x);
      changes.push({event,at,before:reserve,after:promoted,title:'Correctie scheidsrechter: officiële reserve'});
    }
    source.changes.push(...changes);
    version=current.version+1;decision.version=version;
    const revised=materialize(source,drawTime(data),version);
    revisions=[...revisions,{...revised,correctedAt:at,actor,reason:decision.reason}];
  }
  return {...data,drawRevisions:revisions,refereeDecisions:[...(data.refereeDecisions??[]),decision],
    changes:[...data.changes,{at,event,type:'referee-decision',participant:p.name,title:p.name+' · Scheidsrechterscorrectie',detail:'Verwerkt vóór loting · '+actor+' · '+decision.reason+(revise?' · rankingversie '+version:' · alleen status')}]};
}
export function postDrawStatus(data,key){
  const frozen=effectiveDraw(data)?.rankings?.[key];if(!frozen)return [];
  const event=RANKINGS[key].event,live=data.participants.filter(p=>p.event===event);
  const old=[...frozen.participants,...frozen.reserves,...frozen.withdrawn];
  const out=[];
  for(const p of live){
    const before=old.find(q=>same(q,p));
    if(p.status==='withdrawn'&&before?.status!=='withdrawn')out.push({name:p.name,detail:withdrawalInfo(data,p)?.decision?'Afgemeld · verwerkt vóór loting (besluit scheidsrechter)':withdrawalInfo(data,p)?.code==='withdrawn-after-draw'?'Afgemeld na loting (detectie)':'Afgemeld sinds vastgezette meting'});
    else if(p.status!=='withdrawn'&&p.reserve===null&&before?.reserve!=null)out.push({name:p.name,detail:'Doorgeschoven vanuit reserve '+before.reserve+' · '+STATUS[p.status]+' · geen nieuwe rankingpositie'});
    else if(!before)out.push({name:p.name,detail:'Nieuw op bronlijst · '+STATUS[p.status]+' · geen nieuwe rankingpositie'});
    else if(before.status!==p.status||before.reserve!==p.reserve)out.push({name:p.name,detail:STATUS[p.status]+' · '+(p.reserve===null?'Deelnemer':'Reserve '+p.reserve)});
  }
  for(const p of old)if(!live.some(q=>same(q,p)))out.push({name:p.name,detail:'Niet meer op bronlijst · geen expliciete afmelding'});
  return out;
}
export function postDrawLog(data,key){
  return drawTime(data)?data.changes.filter(c=>c.event===RANKINGS[key].event&&Date.parse(c.at)>=Date.parse(drawTime(data))).slice().reverse():[];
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
  const decision=(data.refereeDecisions??[]).findLast(d=>same(d.rider,p)&&d.detectedAt===latest.at);
  if(decision)return {code:'withdrawn',at:latest.at,decision};
  return {code:drawTime(data)&&Date.parse(latest.at)>=Date.parse(drawTime(data))?'withdrawn-after-draw':'withdrawn',at:latest.at};
}
export function rankingWithdrawal(data,frozenRow){
  const current=data.participants.find(p=>same(p,frozenRow));
  return withdrawalInfo(data,current);
}

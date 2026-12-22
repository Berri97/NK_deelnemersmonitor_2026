import { RANKINGS } from './rankings-data.mjs';
export const STATUS = {confirmed:'Bevestigd',pending:'Onbevestigd',withdrawn:'Afgemeld',absent:'Niet op bronlijst'};
const norm = s => String(s ?? '').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl');
export const title = s => `${s.event==='allround'?'Allround':'Sprint'} ${s.distance} m`;
export function centiseconds(time){
  if(typeof time!=='string'||!/^(?:\d+:)?\d+\.\d{2}$/.test(time))return null;
  const parts=time.split(':'); const [sec,cs]=parts.at(-1).split('.').map(Number);
  return (parts.length===2?Number(parts[0])*6000:0)+sec*100+cs;
}
export function validateData(data){
  if(!data||!Number.isFinite(Date.parse(data.checkedAt))||!Number.isFinite(Date.parse(data.deadline))||!Array.isArray(data.participants)||!Array.isArray(data.changes))throw Error('Ongeldige monitorgegevens');
  for(const event of ['allround','sprint']){
    const rows=data.participants.filter(p=>p.event===event), numbers=new Set(), names=new Set(), reserves=new Set();
    if(!rows.length)throw Error(`Lege bronlijst ${event}`);
    for(const p of rows){
      if(!Number.isSafeInteger(p.number)||!norm(p.name)||!['confirmed','pending','withdrawn'].includes(p.status)||!(p.reserve===null||Number.isSafeInteger(p.reserve)&&p.reserve>0)||numbers.has(p.number)||names.has(norm(p.name)))throw Error(`Ongeldige of dubbele deelnemer: ${p.name}`);
      numbers.add(p.number);names.add(norm(p.name));
      if(p.status!=='withdrawn'&&p.reserve!==null){if(reserves.has(p.reserve))throw Error('Dubbele reserveplaats');reserves.add(p.reserve);}
    }
  }
  if(data.participants.some(p=>!['allround','sprint'].includes(p.event)))throw Error('Onbekend onderdeel');
}
export function buildRanking(participants,sheet){
  const source=participants.filter(p=>p.event===sheet.event), matched=new Set();
  const rows=source.map(p=>{
    // Number is scoped to event. Require matching name; unique name fallback handles renumbering.
    const exact=sheet.rows.find(r=>r.number===p.number&&norm(r.name)===norm(p.name));
    const byName=sheet.rows.filter(r=>norm(r.name)===norm(p.name));
    const r=exact??(byName.length===1?byName[0]:null);
    if(r)matched.add(r.number);
    const issue=!r?'Geen koppeling met Excel; handmatig controleren':r.number!==p.number?`Wedstrijdnummer gewijzigd (${r.number} → ${p.number})`:!r.time?'Geen rankingtijd in Excel':'';
    return {...p,time:r?.time??null,date:r?.date??null,rink:r?.rink??null,originalReserve:r?.originalReserve??null,sourceIndex:r?sheet.rows.indexOf(r):Infinity,issue,rank:null};
  });
  const active=rows.filter(p=>p.status!=='withdrawn');
  const participantsRanked=active.filter(p=>p.reserve===null).sort((a,b)=>(centiseconds(a.time)??Infinity)-(centiseconds(b.time)??Infinity)||a.sourceIndex-b.sourceIndex||a.number-b.number);
  let lastTime=null,lastRank=null;
  participantsRanked.forEach((p,i)=>{const t=centiseconds(p.time);if(t===null)return;if(t!==lastTime){lastRank=i+1;lastTime=t;}p.rank=lastRank;});
  const reserves=active.filter(p=>p.reserve!==null).sort((a,b)=>a.reserve-b.reserve);
  const withdrawn=rows.filter(p=>p.status==='withdrawn').sort((a,b)=>a.number-b.number);
  const absent=sheet.rows.filter(r=>!matched.has(r.number)).map(r=>({...r,status:'absent',reserve:null,rank:null,issue:'Niet op actuele bronlijst; geen expliciete afmelding'})).sort((a,b)=>a.number-b.number);
  return {participants:participantsRanked,reserves,withdrawn,absent};
}
export function buildAll(data){validateData(data);return Object.fromEntries(Object.entries(RANKINGS).map(([k,s])=>[k,buildRanking(data.participants,s)]));}
export function phase(data,now=Date.now(),refreshError=false){
  const deadline=Date.parse(data.deadline),checked=Date.parse(data.checkedAt),closed=now>=deadline;
  const stale=now-checked>15*60000, failed=refreshError||data.monitor?.status==='error';
  const pending=data.participants.some(p=>p.status==='pending'&&p.reserve===null);
  const label=!closed?'Voorlopig · inschrijving open':checked<deadline?'Inschrijving gesloten · wacht op bronmeting':pending?'Na sluiting · onbevestigde deelnemers controleren':'Na sluiting · actuele bronstand';
  return {label,closed,stale,failed,postClose:closed&&checked>=deadline,pending};
}
const same=(a,b)=>a.event===b.event&&((a.id&&b.id)?a.id===b.id:norm(a.name)===norm(b.name));
const label=p=>p.status==='absent'?'Niet op bronlijst':p.status==='withdrawn'?'Afgemeld':p.reserve!==null?`Reserve ${p.reserve} · ${STATUS[p.status]}`:`${p.rank===null?'Geen rankingtijd':'Pos. '+p.rank} · ${STATUS[p.status]}`;
const flatten=r=>[...r.participants,...r.reserves,...r.withdrawn,...r.absent];
// Reconstruct each historical source snapshot from the monitor's persistent before/after log.
// Compare entire rankings, not just the changed rider, so displaced ranks are visible.
export function rankingHistory(data,sheet){
  let rows=data.participants.filter(p=>p.event===sheet.event).map(p=>({...p}));
  const batches=new Map();
  for(const c of data.changes){if(c.event!==sheet.event||!c.at||(!c.before&&!c.after))continue;if(!batches.has(c.at))batches.set(c.at,[]);batches.get(c.at).push(c);}
  const result=[];
  for(const [at,changes] of [...batches].sort((a,b)=>Date.parse(b[0])-Date.parse(a[0]))){
    const after=flatten(buildRanking(rows,sheet));
    for(const c of [...changes].reverse()){
      if(c.after)rows=rows.filter(p=>!same(p,c.after));
      if(c.before){rows=rows.filter(p=>!same(p,c.before));rows.push({...c.before});}
    }
    const before=flatten(buildRanking(rows,sheet));
    const keys=new Set([...before,...after].map(p=>norm(p.name)));
    const diffs=[];
    for(const k of keys){const a=before.find(p=>norm(p.name)===k),b=after.find(p=>norm(p.name)===k);const old=a?label(a):'Niet op bronlijst',next=b?label(b):'Niet op bronlijst';if(old!==next)diffs.push({name:b?.name??a.name,before:old,after:next});}
    if(diffs.length)result.push({at,changes:diffs});
  }
  return result;
}
export const displayDate=d=>d?d.split('-').reverse().join('-'):'—';
export function exportRows(data,all,{now=Date.now(),drawAt=null}={}){
  return Object.entries(RANKINGS).map(([k,s])=>({name:k,rows:[
    [title(s),'Rankingtijden uit Excel 21-12-2026'],['Laatste succesvolle bronmeting',data.checkedAt],['Inschrijfdeadline (monitor)',data.deadline],['Status bron',data.monitor?.status??'onbekend'],['Fase',drawAt?'Vastgezet voor loting':phase(data,now).label],['Actualiteit',phase(data,now).failed?'Bronfout; laatst geldige meting':phase(data,now).stale?'Meting ouder dan 15 minuten':'Laatste meting beschikbaar'],...(drawAt?[['Daadwerkelijke start loting',drawAt],['Toelichting','Gecontroleerde bronstand bij start loting, eventueel expliciet gecorrigeerd; geen officiële lotingsuitslag']]:[]),[],['Positie','Wed.nr.','Naam','Tijd','Baan','Datum','Status','Opmerking'],
    ...['participants','reserves','withdrawn','absent'].flatMap(group=>[[{participants:'Deelnemers',reserves:'Reserves',withdrawn:'Afgemeld',absent:'Niet op bronlijst'}[group]],...all[k][group].map(p=>[group==='participants'?p.rank??'':group==='reserves'?`Reserve ${p.reserve}`:'',p.number,p.name,p.time??'',p.rink??'',displayDate(p.date),STATUS[p.status],p.issue])]),[],['Wijzigingshistorie'],['Detectie','Naam','Van','Naar'],...rankingHistory(data,s).flatMap(b=>b.changes.map(c=>[b.at,c.name,c.before,c.after]))
  ]}));
}

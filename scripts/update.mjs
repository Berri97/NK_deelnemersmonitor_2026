import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {EVENTS,applySuccess,applyFailure} from './model.mjs';
import {parseApi} from './api.mjs';
import {drawDue,freezeDraw} from '../public/draw-lock.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const dataFile=path.join(root,'public/data.js');
const diagnostics=path.join(root,'diagnostics');
const probe=process.argv.includes('--probe');
const manualFreeze=process.argv.includes('--freeze');
if(probe&&manualFreeze)throw Error('Kies probe of freeze, niet beide.');
let at=new Date().toISOString();
const context={window:{}};vm.runInNewContext(await fs.readFile(dataFile,'utf8'),context,{timeout:1000});
const data=context.window.NK_DATA;
const writeAtomic=async(file,content)=>{await fs.writeFile(file+'.tmp',content);await fs.rename(file+'.tmp',file);};
const saveData=d=>writeAtomic(dataFile,`window.NK_DATA = ${JSON.stringify(d,null,2)};\n`);
await fs.mkdir(diagnostics,{recursive:true});
async function maybeFreeze(next,at){
  if(probe||next.drawLock||!drawDue(Date.parse(at)))return next;
  const snapshots=[];
  const dir=path.join(root,'snapshots');
  for(const name of await fs.readdir(dir)){
    if(!name.endsWith('.json'))continue;
    try{snapshots.push(JSON.parse(await fs.readFile(path.join(dir,name),'utf8')));}
    catch(e){console.warn('Snapshot onleesbaar:',name,e.message);}
  }
  const frozen=freezeDraw(next,snapshots,Date.parse(at),data);
  if(!frozen.drawLock)console.warn('Geen geldige bronmeting vóór de loting; ranking blijft geblokkeerd.');
  else console.log('Lotingsranking vastgezet op basis van meting '+frozen.drawLock.checkedAt);
  return frozen;
}
if(manualFreeze){
  if(!drawDue())throw Error('Handmatig vastzetten kan pas vanaf 24 december 17:00 CET.');
  const next=await maybeFreeze(data,new Date().toISOString());
  if(!next.drawLock)throw Error('Geen geldige bronmeting vóór de loting.');
  if(next!==data)await saveData(next);
  console.log('Lotingsranking vastgezet; geen bronopvraag uitgevoerd.');
  process.exit(0);
}
async function readEvent(event,attempt){
  const id=data.sources[event].match(/wedstrijd\/([a-f0-9-]+)\//i)?.[1];
  if(!id)throw Error('Ongeldige wedstrijd-ID');
  const response=await fetch(`https://inschrijven.schaatsen.nl/api/competitions/${id}/competitors`,{headers:{accept:'application/json'},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error(`${event}: HTTP ${response.status}`);
  const raw=await response.json();
  await fs.writeFile(path.join(diagnostics,`${event}-${attempt}.json`),JSON.stringify(raw,null,2));
  return parseApi(raw,event,data.participants.filter(p=>p.event===event));
}
try{
  // Two independent pages per event; no data is committed if either source fails.
  const result=await Promise.allSettled(EVENTS.map(async event=>{
    const a=await readEvent(event,1);const b=await readEvent(event,2);
    if(JSON.stringify(a)!==JSON.stringify(b))throw Error(`${event}: bron veranderde tussen twee metingen; volgende controle probeert opnieuw`);
    return b;
  }));
  const errors=result.filter(x=>x.status==='rejected');
  if(errors.length)throw Error(errors.map(x=>x.reason.message).join(' | '));
  at=new Date().toISOString();
  const next=await maybeFreeze(applySuccess(data,result.flatMap(x=>x.value),at),at);
  const changes=next.changes.slice(data.changes.length);
  await fs.writeFile(path.join(diagnostics,'result.json'),JSON.stringify({checkedAt:at,participants:next.participants,changes},null,2));
  if(!probe){
    const file=path.join(root,'snapshots',at.replace(/[:.]/g,'-')+'.json');
    await writeAtomic(file,JSON.stringify({checkedAt:at,deadline:next.deadline,participants:next.participants,changes},null,2)+'\n');
    await saveData(next);
  }
  console.log(`OK: ${next.participants.length} inschrijvingen, ${changes.length} wijzigingen${probe?' (proef, niets opgeslagen)':''}`);
}catch(error){
  at=new Date().toISOString();
  console.error(error.message);
  await fs.writeFile(path.join(diagnostics,'error.txt'),error.stack??String(error));
  if(!probe)await saveData(await maybeFreeze(applyFailure(data,at,error.message),at));
  process.exitCode=1;
}

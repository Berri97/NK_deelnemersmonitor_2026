import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {EVENTS,applySuccess,applyFailure} from './model.mjs';
import {parseApi} from './api.mjs';
import {startDraw,correctWithdrawal,authorizedActor} from '../public/draw-lock.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const dataFile=path.join(root,'public/data.js');
const diagnostics=path.join(root,'diagnostics');
const probe=process.argv.includes('--probe');
const manualStart=process.argv.includes('--start-draw');
const manualCorrection=process.argv.includes('--correct-withdrawal');
if([probe,manualStart,manualCorrection].filter(Boolean).length>1||process.argv.includes('--freeze'))throw Error('Ongeldige modus. Gebruik start-draw in plaats van freeze.');
let at=new Date().toISOString();
const context={window:{}};vm.runInNewContext(await fs.readFile(dataFile,'utf8'),context,{timeout:1000});
const data=context.window.NK_DATA;
const writeAtomic=async(file,content)=>{await fs.writeFile(file+'.tmp',content);await fs.rename(file+'.tmp',file);};
const saveData=d=>writeAtomic(dataFile,`window.NK_DATA = ${JSON.stringify(d,null,2)};\n`);
await fs.mkdir(diagnostics,{recursive:true});
if(manualStart||manualCorrection){
  const env=process.env;
  if(!authorizedActor(env.GITHUB_ACTOR,env.REFEREE_TRIGGERING_ACTOR,env.REFEREE_ACTORS))throw Error('Niet bevoegd voor lotingsbesluiten.');
  const actor=env.GITHUB_ACTOR;
  const next=manualStart?startDraw(data,{expectedCheckedAt:env.CHECKED_AT,actor}):
    correctWithdrawal(data,{event:env.CORRECTION_EVENT,number:Number(env.CORRECTION_NUMBER),detectedAt:env.DETECTED_AT,
      reason:env.CORRECTION_REASON,actor,revise:env.CORRECTION_MODE==='ranking',promoteNumber:env.PROMOTE_NUMBER?Number(env.PROMOTE_NUMBER):null});
  await saveData(next);
  console.log(manualStart?'Loting gestart; rankingversie 1 vastgezet.':'Scheidsrechterscorrectie opgeslagen.');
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
  const next=applySuccess(data,result.flatMap(x=>x.value),at);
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
  if(!probe)await saveData(applyFailure(data,at,error.message));
  process.exitCode=1;
}

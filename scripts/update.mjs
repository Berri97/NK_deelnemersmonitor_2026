import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {EVENTS,applySuccess,applyFailure} from './model.mjs';
import {parseTables,extractTables} from './parse.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const dataFile=path.join(root,'public/data.js');
const diagnostics=path.join(root,'diagnostics');
const probe=process.argv.includes('--probe');
let at=new Date().toISOString();
const context={window:{}};vm.runInNewContext(await fs.readFile(dataFile,'utf8'),context,{timeout:1000});
const data=context.window.NK_DATA;
const writeAtomic=async(file,content)=>{await fs.writeFile(file+'.tmp',content);await fs.rename(file+'.tmp',file);};
const saveData=d=>writeAtomic(dataFile,`window.NK_DATA = ${JSON.stringify(d,null,2)};\n`);
await fs.mkdir(diagnostics,{recursive:true});
let browser;
async function readEvent(event,attempt){
  const page=await browser.newPage({locale:'nl-NL',viewport:{width:1440,height:1000}});
  const prefix=path.join(diagnostics,`${event}-${attempt}`);
  const responses=[];
  page.on('response',r=>{if(['xhr','fetch'].includes(r.request().resourceType())){const u=new URL(r.url());responses.push({url:u.origin+u.pathname,status:r.status()});}});
  try{
    const response=await page.goto(data.sources[event],{waitUntil:'domcontentloaded',timeout:45000});
    if(!response?.ok())throw Error(`HTTP ${response?.status()??'onbekend'}`);
    await page.waitForFunction(()=>[...document.querySelectorAll('table')].some(t=>t.rows.length>3),{},{timeout:25000});
    await page.waitForTimeout(1500);
    const extracted=await page.evaluate(extractTables);
    await fs.writeFile(prefix+'.json',JSON.stringify(extracted,null,2));
    if(extracted.pagination.length)throw Error(`Paginering of meer laden gedetecteerd: ${extracted.pagination.join(', ')}`);
    const rows=parseTables(extracted.tables,event,data.participants.filter(p=>p.event===event));
    if(probe)await page.screenshot({path:prefix+'.png',fullPage:true});
    return rows;
  }catch(error){
    await page.screenshot({path:prefix+'.png',fullPage:true,timeout:5000}).catch(()=>{});
    await fs.writeFile(prefix+'.txt',`${error.message}\n\n${await page.locator('body').innerText({timeout:3000}).catch(()=> '')}`);
    throw Error(`${event}: ${error.message}`);
  }finally{
    await fs.writeFile(prefix+'-requests.json',JSON.stringify(responses,null,2));
    await page.close();
  }
}
try{
  const {chromium}=await import('playwright');browser=await chromium.launch({headless:true});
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
}finally{await browser?.close();}

import {validate} from './model.mjs';
const statuses={0:'pending',1:'confirmed',2:'withdrawn'};
export function parseApi(raw,event,previous=[]){
  if(!Array.isArray(raw)||raw.length!==2)throw Error(`${event}: verwacht twee groepen`);
  const groups=raw.map(g=>{
    if(!Array.isArray(g.competitors)||!g.competitors.length)throw Error(`${event}: lege of onbekende groep`);
    const cats=g.competitors.map(r=>r.competitor?.category);
    if(cats.every(c=>typeof c==='string'&&/^H[A-Z0-9]+$/i.test(c)))return g;
    if(cats.every(c=>typeof c==='string'&&/^[DV][A-Z0-9]+$/i.test(c)))return null;
    throw Error(`${event}: gemengde of onbekende categorieën`);
  }).filter(Boolean);
  if(groups.length!==1)throw Error(`${event}: mannengroep niet eenduidig`);
  const rows=groups[0].competitors.map(r=>{
    const c=r.competitor;
    if(typeof c.id!=='string'||!c.id.trim()||typeof r.status!=='number'||!Object.hasOwn(statuses,r.status))throw Error(`${event}: onbekende ID of status`);
    if(r.reserve!=null&&(!Number.isSafeInteger(r.reserve)||r.reserve<0))throw Error(`${event}: onbekende reserve`);
    return {event,id:c.id,number:c.startNumber,name:c.fullName,category:c.category,club:c.clubFullName,status:statuses[r.status],reserve:r.reserve==null||r.reserve===0?null:r.reserve};
  });
  return validate(rows,event,previous);
}

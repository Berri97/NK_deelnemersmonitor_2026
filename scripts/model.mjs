export const EVENTS = ['allround','sprint'];
export const LABELS = {confirmed:'Bevestigd',pending:'Onbevestigd',withdrawn:'Afgemeld'};
export const norm = s => String(s ?? '').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl');
export const key = p => `${p.event}:${norm(p.name)}`;
export const position = p => p.reserve === null ? 'Deelnemer' : `Reserve ${p.reserve}`;
export const canonical = rows => [...rows].sort((a,b)=>key(a).localeCompare(key(b),'nl')).map(p=>({... (p.id ? {id:p.id} : {}),event:p.event,number:p.number,name:p.name,category:p.category,reserve:p.reserve,club:p.club,status:p.status}));
export function validate(rows,event,previous=[]){
  if(!Array.isArray(rows)||!rows.length) throw Error(`${event}: lege lijst`);
  const names=new Set(), numbers=new Set(), reserves=new Set(), ids=new Set();
  for(const p of rows){
    if(p.event!==event || !Number.isSafeInteger(p.number)||p.number<=0||!p.name?.trim()||!/^H[A-Z0-9]+$/i.test(p.category)||!p.club?.trim()||!Object.hasOwn(LABELS,p.status)||!(p.reserve===null||Number.isSafeInteger(p.reserve)&&p.reserve>0)) throw Error(`${event}: ongeldige deelnemer ${JSON.stringify(p)}`);
    if(names.has(key(p))||numbers.has(p.number)) throw Error(`${event}: dubbele naam of nummer: ${p.name}`);
    names.add(key(p));numbers.add(p.number);
    if(p.id){if(ids.has(p.id))throw Error(`${event}: dubbele ID`);ids.add(p.id);}
    if(p.reserve!==null&&p.status!=='withdrawn'){if(reserves.has(p.reserve))throw Error(`${event}: dubbele actieve reservepositie ${p.reserve}`);reserves.add(p.reserve);}
  }
  if(previous.length){
    const overlap=previous.filter(p=>rows.some(r=>p.id ? r.id===p.id : key(r)===key(p))).length;
    if(overlap<Math.ceil(previous.length*.8)) throw Error(`${event}: minder dan 80% overlap (${overlap}/${previous.length}); handmatige broncontrole vereist`);
    if(rows.length>previous.length*1.5) throw Error(`${event}: onverwacht grote groei; handmatige broncontrole vereist`);
  }
  return canonical(rows);
}
export function compare(before,after,at){
  const identity=p=>`${p.event}:${p.id ? "id:"+p.id : "name:"+norm(p.name)}`;
  const linked=before.map(p=>{if(p.id)return p;const match=after.find(r=>r.event===p.event&&norm(r.name)===norm(p.name));return match?.id?{...p,id:match.id}:p;});
  const old=new Map(linked.map(p=>[identity(p),p])), next=new Map(after.map(p=>[identity(p),p]));
  const out=[];
  const add=(p,type,title,detail,previous=null,current=null)=>out.push({at,type,event:p.event,title:`${p.name} · ${title}`,detail,participant:p.name,before:previous,after:current});
  for(const p of after){
    const q=old.get(identity(p));
    if(!q){add(p,'added','Nieuw op bronlijst',`${LABELS[p.status]} · ${position(p)}`,null,p);continue;}
    if(q.status!==p.status)add(p,'status',p.status==='withdrawn'?'Afmelding':p.status==='confirmed'?'Deelname bevestigd':'Status gewijzigd',`${LABELS[q.status]} → ${LABELS[p.status]}`,q,p);
    if(q.reserve!==p.reserve)add(p,'reserve',p.reserve===null?'Doorgeschoven naar deelnemer':'Reservepositie gewijzigd',`${position(q)} → ${position(p)}`,q,p);
    for(const [field,label] of [['name','Naam'],['number','Deelnemersnummer'],['club','Vereniging'],['category','Categorie']]) if(q[field]!==p[field])add(p,field,`${label} gewijzigd`,`${q[field]} → ${p[field]}`,q,p);
  }
  for(const q of linked)if(!next.has(identity(q)))add(q,'removed','Niet meer op bronlijst',`Laatste status: ${LABELS[q.status]} · ${position(q)}. Geen expliciete afmelding.`,q,null);
  return out;
}
export function applySuccess(data,rows,at){
  const validated=EVENTS.flatMap(event=>validate(rows.filter(p=>p.event===event),event,data.participants.filter(p=>p.event===event)));
  if(rows.length!==validated.length)throw Error('Onbekend onderdeel in brondata');
  return {...data,checkedAt:at,participants:validated,changes:[...data.changes,...compare(data.participants,validated,at)],monitor:{lastAttempt:at,status:'ok',message:'Beide bronlijsten tweemaal gelijk uitgelezen.',intervalMinutes:5}};
}
export function applyFailure(data,at,error){return {...data,monitor:{lastAttempt:at,status:'error',message:String(error).slice(0,600),intervalMinutes:5}};}

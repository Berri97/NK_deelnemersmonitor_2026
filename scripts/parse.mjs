import {norm,validate} from './model.mjs';
// Only explicit labels are interpreted; never infer a status from color or a blank cell.
const aliases={number:['nr','nr.','nummer','startnummer','deelnemersnummer','wedstrijdnummer'],name:['naam','deelnemer','schaatser','rijder','volledige naam'],first:['voornaam','voorletters'],last:['achternaam'],category:['categorie','cat','cat.','leeftijdscategorie'],club:['vereniging','club','ijsclub'],status:['status','inschrijfstatus','deelname','bevestiging','inschrijving'],reserve:['reserve','reservepositie','reserve positie','positie','reservenummer','reserve nr.']};
const labels={confirmed:['bevestigd','deelname bevestigd','confirmed','inschrijving bevestigd'],pending:['onbevestigd','niet bevestigd','nog niet bevestigd','pending','niet-bevestigd','inschrijving niet bevestigd'],withdrawn:['afgemeld','withdrawn','afmelding','deelname afgemeld']};
function statusOf(cell){
  const vals=[cell?.text,...(cell?.labels??[])].map(norm).filter(Boolean);
  const found=Object.entries(labels).filter(([,v])=>vals.some(x=>v.includes(x))).map(([k])=>k);
  if(found.length!==1)throw Error(`Status niet eenduidig: ${JSON.stringify(vals)}`);
  return found[0];
}
function reserveOf(cell,header){
  const t=norm(cell?.text); const labels=(cell?.labels??[]).map(norm);
  const all=[t,...labels];
  const ranks=all.map(x=>x.match(/^(?:reserve\s*|r\s*)?(\d+)$/i)).filter(Boolean).map(m=>Number(m[1]));
  if(ranks.length&&new Set(ranks).size===1&&ranks[0]>0)return ranks[0];
  if(!ranks.length&&(all.some(x=>['deelnemer','geplaatst','direct geplaatst','geen reserve','-','–','—'].includes(x))||(!t&&!labels.length&&['reserve','reservepositie','reserve positie','reservenummer','reserve nr.'].includes(header))))return null;
  throw Error(`Reservepositie niet eenduidig: ${JSON.stringify(all)}`);
}
export function parseTables(tables,event,previous=[]){
  let recognized=0; const rows=[];
  for(const table of tables){
    const h=table.headers.map(norm); const idx=Object.fromEntries(Object.entries(aliases).map(([k,v])=>[k,h.findIndex(x=>v.includes(x))]));
    if(idx.name<0&&(idx.first<0||idx.last<0))continue;
    if(idx.number<0&&idx.category<0&&idx.club<0)continue;
    recognized++;
    if(['number','category','club','status','reserve'].some(k=>idx[k]<0))throw Error(`Onvolledige kolommen: ${h.join(' | ')}`);
    for(const cells of table.rows){
      if(cells.length!==h.length)throw Error(`Afwijkende rijlengte (${cells.length}/${h.length})`);
      const cell=k=>cells[idx[k]], txt=k=>String(cell(k)?.text??'').trim();
      const category=txt('category').toUpperCase();
      if(/^[DV][A-Z0-9]+$/.test(category))continue;
      if(!/^H[A-Z0-9]+$/.test(category))throw Error(`Onbekende categorie: ${category}`);
      if(!/^\d+$/.test(txt('number')))throw Error(`Ongeldig nummer: ${txt('number')}`);
      rows.push({event,number:Number(txt('number')),name:idx.name>=0?txt('name'):`${txt('first')} ${txt('last')}`,category,club:txt('club'),status:statusOf(cell('status')),reserve:reserveOf(cell('reserve'),h[idx.reserve])});
    }
  }
  if(!recognized)throw Error('Geen herkenbare deelnemerstabel gevonden');
  return validate(rows,event,previous);
}
// Executed inside the rendered browser page. Keep extraction separate from interpretation.
export function extractTables(){
  const visible=e=>!!(e.offsetWidth||e.offsetHeight||e.getClientRects().length);
  const clean=s=>(s??'').trim().replace(/\s+/g,' ');
  const readCell=c=>({text:clean(c.innerText),labels:[...new Set([c,...c.querySelectorAll('[title],[aria-label],[alt],[mattooltip],[data-tooltip],[data-original-title]')].flatMap(e=>['title','aria-label','alt','mattooltip','data-tooltip','data-original-title'].map(a=>clean(e.getAttribute(a))).filter(Boolean)))]});
  const tables=[...document.querySelectorAll('table')].filter(visible).map(t=>{
    const trs=[...t.rows].filter(visible); const header=trs.find(r=>r.querySelector('th'));
    return {headers:header?[...header.cells].map(c=>clean(c.innerText||c.getAttribute('aria-label')||c.getAttribute('title'))):[],rows:trs.filter(r=>r!==header&&!r.querySelector('th')).map(r=>[...r.cells].map(readCell))};
  });
  const pagination=[...document.querySelectorAll('button,a,[role=button]')].filter(visible).filter(e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&!e.classList.contains('disabled')).map(e=>clean(e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText)).filter(s=>/^(volgende( pagina)?|next( page)?|meer laden|load more|show more|toon meer)$/i.test(s));
  return {tables,pagination};
}

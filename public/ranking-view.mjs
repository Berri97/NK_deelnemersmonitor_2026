import {RANKINGS} from './rankings-data.mjs';
import {buildAll,phase,rankingHistory,exportRows,displayDate,title,STATUS} from './rankings.mjs';
import {makeXlsx} from './ranking-xlsx.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Amsterdam'});
const section=document.createElement('section');section.className='workspace ranking-workspace';section.id='groepsindeling';
section.innerHTML=`<div class="section-heading"><div><p class="eyebrow eyebrow--dark">WEDSTRIJDVOORBEREIDING</p><h2>Ranking groepsindeling</h2></div><p>Vaste rankingtijden uit Excel (21 december 2026), gecombineerd met de actuele KNSB-inschrijflijst. Geen officiële loting.</p></div>
<div class="ranking-controls"><label>Afstand <select id="rankDistance">${Object.entries(RANKINGS).map(([k,s])=>`<option value="${k}">${title(s)}</option>`).join('')}</select></label><button type="button" id="rankExport" disabled>Download Excel · alle afstanden</button></div><p id="rankPhase" role="status"></p><p id="rankWarning" role="status"></p><div id="rankTables"></div><details id="rankHistory"><summary>Wijzigingshistorie ranking</summary><div id="rankHistoryBody"></div></details><p class="ranking-note">* = onbevestigd. Gelijke tijden delen een positie; ontbrekende tijden krijgen geen positie. Reserves staan op officiële reserveplaats. Een ontbrekende rijder op de bronlijst is niet automatisch afgemeld.</p>`;
const anchor=document.querySelector('.changes-section');if(anchor)anchor.before(section);else document.querySelector('main').append(section);
const nav=document.createElement('a');nav.href='#groepsindeling';nav.className='ranking-nav';nav.textContent='Naar ranking groepsindeling ↓';document.querySelector('.summary')?.after(nav);
const $=s=>section.querySelector(s);
let lastGood=null,all=null,lastRef=null,lastKey='',failure=false;
const groupNames={participants:'Deelnemers',reserves:'Reserves',withdrawn:'Afgemeld',absent:'Niet op bronlijst'};
function table(group,rows){
  if(!rows.length&&['withdrawn','absent'].includes(group))return '';
  return `<h3>${groupNames[group]} <small>(${rows.length})</small></h3>${rows.length?`<div class="ranking-scroll" tabindex="0" aria-label="${groupNames[group]}: tabel, horizontaal scrollbaar"><table class="ranking-table"><thead><tr>${['Pos.','Nr.','Naam','Tijd','Baan','Datum','Status'].map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(p=>`<tr class="status-${esc(p.status)}"><td>${group==='participants'?p.rank??'—':group==='reserves'?'R'+p.reserve:'—'}</td><td>${esc(p.number)}</td><td>${esc(p.name)}${p.status==='pending'?' *':''}${p.issue?`<small class="ranking-issue">${esc(p.issue)}</small>`:''}</td><td>${esc(p.time??'—')}</td><td>${esc(p.rink??'—')}</td><td>${esc(displayDate(p.date))}</td><td><span class="badge badge--${esc(p.status)}">${esc(STATUS[p.status])}</span></td></tr>`).join('')}</tbody></table></div>`:'<p>Geen rijders.</p>'}`;
}
function render(force=false){
  const data=window.NK_DATA;
  const browserError=document.querySelector('#monitorState')?.dataset.status==='error';
  if(data!==lastRef){lastRef=data;try{const next=buildAll(data);lastGood=data;all=next;failure=false;}catch(e){failure=true;console.error('Ranking:',e);}}
  if(!lastGood){$('#rankWarning').textContent='Ranking niet beschikbaar: ongeldige of ontbrekende brongegevens.';return;}
  const key=$('#rankDistance').value,p=phase(lastGood,Date.now(),browserError||failure);
  const stateKey=[key,lastGood.checkedAt,lastGood.monitor?.lastAttempt,p.label,p.stale,p.failed].join('|');
  if(!force&&stateKey===lastKey)return;lastKey=stateKey;
  $('#rankPhase').textContent=`${p.label} · laatste geslaagde bronmeting: ${fmt.format(new Date(lastGood.checkedAt))}`;
  const warnings=[];
  if(p.failed)warnings.push('Broncontrole mislukt; laatst geldige ranking blijft zichtbaar.');else if(p.stale)warnings.push('Bronmeting ouder dan 15 minuten; controleer de actualiteit.');
  if(p.closed&&!p.postClose)warnings.push('Nog geen succesvolle meting na sluiting.');
  if(p.closed&&p.pending)warnings.push('Onbevestigde deelnemers blijven zichtbaar totdat de KNSB-bron wijzigt; handmatige controle vereist.');
  const r=all[key],missing=r.participants.filter(x=>!x.time).length;if(missing)warnings.push(`${missing} deelnemer(s) zonder rankingtijd op deze afstand.`);
  $('#rankWarning').textContent=warnings.join(' ');$('#rankWarning').hidden=!warnings.length;
  $('#rankTables').innerHTML=Object.keys(groupNames).map(g=>table(g,r[g])).join('');
  const hist=rankingHistory(lastGood,RANKINGS[key]);$('#rankHistoryBody').innerHTML=hist.length?hist.map(b=>`<article><h4>${fmt.format(new Date(b.at))}</h4><ul>${b.changes.map(c=>`<li><strong>${esc(c.name)}</strong>: ${esc(c.before)} → ${esc(c.after)}</li>`).join('')}</ul></article>`).join(''):'<p>Geen rankingwijzigingen in het beschikbare logboek.</p>';
  $('#rankExport').disabled=false;
}
$('#rankDistance').addEventListener('change',()=>render(true));
$('#rankExport').addEventListener('click',()=>{
  if(!lastGood||!all)return;
  const sheets=exportRows(lastGood,all);const browserError=document.querySelector('#monitorState')?.dataset.status==='error';if(browserError||failure)for(const s of sheets)s.rows.splice(5,0,['Waarschuwing','Broncontrole mislukt; export van laatst geldige meting']);
  const blob=new Blob([makeXlsx(sheets)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='NK_groepsindeling_'+lastGood.checkedAt.slice(0,10)+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
// Existing app replaces window.NK_DATA on its normal one-minute refresh. No extra KNSB calls.
render(true);setInterval(render,5000);

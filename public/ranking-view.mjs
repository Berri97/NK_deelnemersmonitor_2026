import {RANKINGS} from './rankings-data.mjs';
import {phase,rankingHistory,exportRows,displayDate,title,STATUS} from './rankings.mjs';
import {effectiveDraw,drawView,postDrawStatus,postDrawLog,rankingWithdrawal} from './draw-lock.mjs';
import {makeXlsx} from './ranking-xlsx.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Amsterdam'});
const section=document.createElement('section');section.className='workspace ranking-workspace';section.id='groepsindeling';
section.innerHTML=`<div class="section-heading"><div><p class="eyebrow eyebrow--dark">WEDSTRIJDVOORBEREIDING</p><h2>Ranking groepsindeling</h2></div><p>Rankings voor de groepsindeling op basis van de Vantagelijst d.d. 21 december 2026, gecombineerd met de actuele KNSB-inschrijflijst. Geen officiële lotingsuitslag.</p></div>
<div class="ranking-controls"><label>Afstand <select id="rankDistance">${Object.entries(RANKINGS).map(([k,s])=>`<option value="${k}">${title(s)}</option>`).join('')}</select></label><button type="button" id="rankExport" disabled>Download Excel · alle afstanden</button></div><p id="rankPhase" role="status"></p><p id="rankWarning" role="status"></p><div id="rankTables"></div><p><button type="button" id="rankOriginal" hidden>Download oorspronkelijke Excel · versie 1</button></p><section id="postDraw" hidden aria-label="Actuele wijzigingen na loting"></section><details id="rankHistory"><summary>Wijzigingshistorie ranking</summary><div id="rankHistoryBody"></div></details><p class="ranking-note">* = onbevestigd. Gelijke tijden delen een positie; ontbrekende tijden krijgen geen positie. Reserves staan op officiële reserveplaats. Een ontbrekende rijder op de bronlijst is niet automatisch afgemeld.</p>`;
const anchor=document.querySelector('.changes-section');if(anchor)anchor.before(section);else document.querySelector('main').append(section);
const nav=document.createElement('a');nav.href='#groepsindeling';nav.className='ranking-nav';nav.textContent='Naar ranking groepsindeling ↓';document.querySelector('.summary')?.after(nav);
const $=s=>section.querySelector(s);
let lastGood=null,all=null,lastRef=null,lastKey='',failure=false,mode='';
const groupNames={participants:'Deelnemers',reserves:'Reserves',withdrawn:'Afgemeld',absent:'Niet op bronlijst'};
function table(group,rows,data,locked){
  if(!rows.length&&['withdrawn','absent'].includes(group))return '';
  return `<h3>${groupNames[group]} <small>(${rows.length})</small></h3>${rows.length?`<div class="ranking-scroll" tabindex="0" aria-label="${groupNames[group]}: tabel, horizontaal scrollbaar"><table class="ranking-table"><thead><tr>${['Pos.','Nr.','Naam','Tijd','Baan','Datum',locked?'Status bij meting / actuele afmelding':'Status'].map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(p=>{const info=locked?rankingWithdrawal(data,p):null,after=info?.code==='withdrawn-after-draw';return `<tr class="status-${esc(p.status)}"><td>${group==='participants'?p.rank??'—':group==='reserves'?'R'+p.reserve:'—'}</td><td>${esc(p.number)}</td><td>${esc(p.name)}${p.status==='pending'?' *':''}${p.issue?`<small class="ranking-issue">${esc(p.issue)}</small>`:''}</td><td>${esc(p.time??'—')}</td><td>${esc(p.rink??'—')}</td><td>${esc(displayDate(p.date))}</td><td><span class="badge badge--${esc(p.status)}">${esc(STATUS[p.status])}</span>${info?.decision?`<small class="withdrawal-detection">Afgemeld · verwerkt vóór loting (besluit scheidsrechter)</small>`:after?`<br><span class="badge badge--withdrawn-after-draw">Afgemeld na loting</span><small class="withdrawal-detection">Gedetecteerd: ${esc(fmt.format(new Date(info.at)))} · ${esc(info.at)}</small>`:''}</td></tr>`;}).join('')}</tbody></table></div>`:'<p>Geen rijders.</p>'}`;
}
function render(force=false){
  const data=window.NK_DATA;
  const browserError=document.querySelector('#monitorState')?.dataset.status==='error';
  const now=Date.now(),nextMode=data?.drawLock?'locked':'live';
  if(data!==lastRef||nextMode!==mode){lastRef=data;try{const next=drawView(data,now);lastGood=data;all=next.rankings;mode=next.mode;failure=false;}catch(e){failure=true;console.error('Ranking:',e);}}
  if(!lastGood){$('#rankWarning').textContent='Ranking niet beschikbaar: ongeldige of ontbrekende brongegevens.';return;}
  const key=$('#rankDistance').value,p=phase(lastGood,now,browserError||failure);
  const stateKey=[key,lastGood.checkedAt,lastGood.monitor?.lastAttempt,mode,effectiveDraw(lastGood)?.version,lastGood.drawLock?.lockedAt,lastGood.refereeDecisions?.length,p.label,p.stale,p.failed].join('|');
  if(!force&&stateKey===lastKey)return;lastKey=stateKey;
  $('#rankPhase').textContent=mode==='locked'?`🔒 Geloot · ${fmt.format(new Date(lastGood.drawLock.lockedAt))} · rankingversie ${effectiveDraw(lastGood).version} · rankingmeting: ${fmt.format(new Date(lastGood.drawLock.checkedAt))} · actuele bron: ${fmt.format(new Date(lastGood.checkedAt))}`:`Voor loting · ${p.label} · laatste geslaagde bronmeting: ${fmt.format(new Date(lastGood.checkedAt))}`;
  const warnings=[];
  if(p.failed)warnings.push('Broncontrole mislukt; laatst geldige bronstand blijft zichtbaar.');else if(p.stale)warnings.push('Bronmeting ouder dan 15 minuten; controleer de actualiteit.');
  if(p.closed&&!p.postClose)warnings.push('Nog geen succesvolle meting na sluiting.');
  if(p.closed&&p.pending)warnings.push('Onbevestigde deelnemers blijven zichtbaar totdat de KNSB-bron wijzigt; handmatige controle vereist.');
  const post=$('#postDraw');post.hidden=mode!=='locked';post.innerHTML='';
  if(mode==='locked'){
    const current=postDrawStatus(lastGood,key),log=postDrawLog(lastGood,key);
    post.innerHTML='<h3>Actuele wijzigingen sinds vastgezette meting (geen herranking)</h3>'+
      (current.length?'<ul>'+current.map(c=>'<li><strong>'+esc(c.name)+'</strong>: '+esc(c.detail)+'</li>').join('')+'</ul>':'<p>Geen actuele verschillen.</p>')+
      '<details><summary>Detecties vanaf start loting</summary>'+
      (log.length?'<ul>'+log.map(c=>'<li>'+esc(fmt.format(new Date(c.at)))+' · '+esc(c.title??c.participant)+' — '+esc(c.detail??'')+'</li>').join('')+'</ul>':'<p>Geen detecties na start loting.</p>')+
      '</details><p>Detectietijd is niet noodzakelijk het tijdstip van de wijziging. De tabellen hierboven tonen de status bij de vastgezette meting, met een afzonderlijk label voor actuele afmeldingen die vanaf de daadwerkelijke start van de loting zijn gedetecteerd.</p>';
    if(Date.parse(lastGood.drawLock.lockedAt)-Date.parse(lastGood.drawLock.checkedAt)>15*60000)warnings.push('De vastgezette bronmeting is meer dan 15 minuten vóór de loting uitgevoerd; controleer de officiële indeling.');
  }
  const r=all[key],missing=r.participants.filter(x=>!x.time).length;if(missing)warnings.push(`${missing} deelnemer(s) zonder rankingtijd op deze afstand.`);
  $('#rankWarning').textContent=warnings.join(' ');$('#rankWarning').hidden=!warnings.length;
  $('#rankTables').innerHTML=Object.keys(groupNames).map(g=>table(g,r[g],lastGood,mode==='locked')).join('');
  const hist=mode==='locked'?effectiveDraw(lastGood).history[key]:rankingHistory(lastGood,RANKINGS[key]);$('#rankHistoryBody').innerHTML=hist.length?hist.map(b=>`<article><h4>${fmt.format(new Date(b.at))}</h4><ul>${b.changes.map(c=>`<li><strong>${esc(c.name)}</strong>: ${esc(c.before)} → ${esc(c.after)}</li>`).join('')}</ul></article>`).join(''):'<p>Geen rankingwijzigingen in het beschikbare logboek.</p>';
  $('#rankExport').disabled=false;
  $('#rankOriginal').hidden=!(mode==='locked'&&effectiveDraw(lastGood).version>1);
}
$('#rankDistance').addEventListener('change',()=>render(true));
$('#rankExport').addEventListener('click',()=>{
  if(!lastGood||!all)return;
  const sheets=mode==='locked'?effectiveDraw(lastGood).sheets:exportRows(lastGood,all);const browserError=document.querySelector('#monitorState')?.dataset.status==='error';if(mode!=='locked'&&(browserError||failure))for(const s of sheets)s.rows.splice(5,0,['Waarschuwing','Broncontrole mislukt; export van laatst geldige meting']);
  const blob=new Blob([makeXlsx(sheets)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=mode==='locked'?'NK_groepsindeling_loting_v'+effectiveDraw(lastGood).version+'.xlsx':'NK_groepsindeling_'+lastGood.checkedAt.slice(0,10)+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('#rankOriginal').addEventListener('click',()=>{
  if(!lastGood?.drawLock)return;
  const url=URL.createObjectURL(new Blob([makeXlsx(lastGood.drawLock.sheets)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=url;a.download='NK_groepsindeling_loting_v1.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
// Existing app replaces window.NK_DATA on its normal one-minute refresh. No extra KNSB calls.
render(true);setInterval(render,5000);

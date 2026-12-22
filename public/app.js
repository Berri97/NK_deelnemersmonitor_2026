import {withdrawalInfo} from './draw-lock.mjs';
let data = window.NK_DATA;
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const state = { event: 'all', status: 'all', query: '', reservesOnly: false };
const labels = { confirmed: 'Bevestigd', pending: 'Onbevestigd', withdrawn: 'Afgemeld', 'withdrawn-after-draw': 'Afgemeld na loting' };
const statusCode=p=>withdrawalInfo(data,p)?.code??p.status;
const afterDraw=p=>statusCode(p)==='withdrawn-after-draw';
const eventLabels = { allround: 'Allround', sprint: 'Sprint' };
const fmt = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Amsterdam' });

function counts(event = 'all') {
  const rows = data.participants.filter(p => event === 'all' || p.event === event);
  return ['confirmed','pending','withdrawn'].reduce((o, key) => (o[key] = rows.filter(p => p.status === key).length, o), {});
}

function renderSummary() {
  const c = counts(state.event);
  document.querySelector('#confirmedCount').textContent = c.confirmed;
  document.querySelector('#pendingCount').textContent = c.pending;
  document.querySelector('#withdrawnCount').textContent = c.withdrawn;
  for (const status of ['confirmed','pending','withdrawn']) {
    const rows = data.participants.filter(p => (state.event === 'all' || p.event === state.event) && p.status === status);
    document.querySelector(`#${status}Split`).textContent = `${rows.filter(p=>p.reserve===null).length} deelnemers · ${rows.filter(p=>p.reserve!==null).length} reserves`;
  }
  const post=data.participants.filter(p=>(state.event==='all'||p.event===state.event)&&afterDraw(p)).length;
  document.querySelector('#withdrawnAfterDrawCount').textContent=post+' afgemeld na loting (inbegrepen)';
  document.querySelector('#changeCount').textContent = Math.max(0, data.changes.filter(x => x.type !== 'snapshot' && (state.event === 'all' || x.event === state.event)).length);
}

function filteredParticipants() {
  const q = state.query.toLocaleLowerCase('nl');
  return data.participants
    .filter(p => state.event === 'all' || p.event === state.event)
    .filter(p => state.status === 'all' || (state.status==='withdrawn-after-draw'?afterDraw(p):p.status===state.status))
    .filter(p => !state.reservesOnly || p.reserve !== null)
    .filter(p => !q || `${p.number} ${p.name} ${p.club} ${p.category}`.toLocaleLowerCase('nl').includes(q))
    .sort((a,b) => a.event.localeCompare(b.event) || ((a.reserve ?? 0)-(b.reserve ?? 0)) || a.number-b.number);
}

function renderRows() {
  const rows = filteredParticipants();
  document.querySelector('#participantRows').innerHTML = rows.map(p => {const info=withdrawalInfo(data,p),code=info?.code??p.status;return `
    <tr class="status-${code}">
      <td>${p.number}</td>
      <td>${esc(p.name)}<br><small>${esc(p.category)}</small></td>
      <td><span class="eventtag">${eventLabels[p.event]}</span></td>
      <td><span class="badge badge--${code}"><i class="dot dot--${code}"></i>${labels[code]}</span>${info?.decision?`<small class="withdrawal-detection">Verwerkt vóór loting (besluit scheidsrechter)</small>`:code==='withdrawn-after-draw'?`<small class="withdrawal-detection">Gedetecteerd: ${esc(fmt.format(new Date(info.at)))} · ${esc(info.at)}</small>`:''}</td>
      <td class="reserve">${p.reserve === null ? 'Deelnemer' : `Reserve ${p.reserve}`}</td>
      <td>${esc(p.club)}</td>
    </tr>`;}).join('');
  document.querySelector('#emptyState').hidden = rows.length > 0;
  document.querySelector('#resultCount').textContent = rows.length;
}

function renderChanges() {
  document.querySelector('#changeLog').innerHTML = data.changes.filter(c=>state.event==='all'||c.event===state.event||c.event==='both').slice().reverse().map(c => `
    <article class="timeline__item">
      <time datetime="${esc(c.at)}">${fmt.format(new Date(c.at))}</time>
      <div class="timeline__rail"><span class="timeline__dot"></span></div>
      <div><h3>${esc(c.title)}</h3><p>${esc(c.detail)}</p></div>
    </article>`).join('');
}

function activate(selector, button) {
  document.querySelectorAll(selector).forEach(b => b.classList.remove('is-active'));
  button.classList.add('is-active');
}

document.querySelectorAll('[data-event]').forEach(button => button.addEventListener('click', () => {
  state.event = button.dataset.event; activate('[data-event]', button); renderSummary(); renderRows(); renderChanges();
}));
document.querySelectorAll('[data-status]').forEach(button => button.addEventListener('click', () => {
  state.status = button.dataset.status; activate('[data-status]', button); renderRows();
}));
document.querySelector('#searchInput').addEventListener('input', e => { state.query = e.target.value; renderRows(); });
document.querySelector('#reservesOnly').addEventListener('change', e => { state.reservesOnly = e.target.checked; renderRows(); });

let refreshFailed = false;
function renderMeta() {
  const monitor = data.monitor ?? {status:'baseline'};
  const age = Date.now() - new Date(data.checkedAt).getTime();
  const ended = Date.now() >= Date.parse('2026-12-29T00:00:00+01:00');
  const status = refreshFailed ? 'error' : monitor.status === 'error' ? 'error' : monitor.status === 'baseline' ? 'baseline' : ended ? 'ended' : age > 15*60000 ? 'stale' : 'ok';
  const statusText = {ok:'LAATSTE METING GELUKT',error:'CONTROLE MISLUKT',baseline:'NULMETING',stale:'METING VEROUDERD',ended:'MONITORING AFGELOPEN'};
  const el=document.querySelector('#monitorState'); el.dataset.status=status;
  el.innerHTML=`<span></span> ${statusText[status]}`;
  document.querySelector('#checkedAt').textContent = `Laatste succesvolle meting: ${fmt.format(new Date(data.checkedAt))}`;
  document.querySelector('#drawState').textContent = data.drawLock ? 'Geloot · '+fmt.format(new Date(data.drawLock.lockedAt)) : 'Voor loting · gepland 24 december 17:00';
  document.querySelector('#reviewedAt').textContent = 'Meting-ID voor start-draw: '+data.checkedAt;
  document.querySelector('#deadline').textContent = `Inschrijving sluit (nulmeting): ${fmt.format(new Date(data.deadline))}`;
  document.querySelector('#lastAttempt').textContent = monitor.lastAttempt ? `Laatste poging: ${fmt.format(new Date(monitor.lastAttempt))}` : 'Automatische controle nog niet uitgevoerd';
  document.querySelector('#monitorMessage').textContent = refreshFailed ? 'Dashboardgegevens konden niet worden vernieuwd. Vorige stand blijft zichtbaar.' : status==='stale' ? 'Meer dan 15 minuten sinds de laatste geslaagde meting. GitHub kan controles vertragen.' : status==='ended' ? 'Geplande monitoring is beëindigd.' : monitor.message ?? '';
  document.querySelector('#allroundSource').href = data.sources.allround;
  document.querySelector('#sprintSource').href = data.sources.sprint;
}
function renderAll(){renderMeta();renderSummary();renderRows();renderChanges();}
renderAll();
// Only hosted pages poll for newly published data. A local file is a fixed copy.
if (location.protocol === 'https:' || location.protocol === 'http:') {
  let busy=false;
  setInterval(()=>{
    if(busy)return;busy=true;
    const script=document.createElement('script');
    const done=()=>{script.remove();busy=false;};
    script.src=`data.js?v=${Date.now()}`;
    script.onload=()=>{data=window.NK_DATA;refreshFailed=false;done();renderAll();};
    script.onerror=()=>{refreshFailed=true;done();renderMeta();};
    document.head.appendChild(script);
  },60000);
}

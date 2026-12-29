import { APP_VERSION, PRODUCTION_RELEASES } from '../../../core/versions/versions.js';
import { effectiveChronoDate } from './effective-data-date.js';

const release = PRODUCTION_RELEASES[0];
const header = document.querySelector('header .brand-title');
if (header && release) {
  const style = document.createElement('style');
  style.textContent = `.production-release{display:flex;align-items:center;justify-content:flex-end;grid-column:2;grid-row:1}header>.head{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:3px 12px}header .brand{grid-column:1;grid-row:1}.production-release button{font:inherit;font-size:13px;font-weight:600;min-height:44px;padding:0 10px;color:#1F4E5C;background:none;border:0;border-radius:8px;cursor:pointer}.production-news{color:#2b3542;border:1px solid #cbd5e1;border-radius:12px;padding:20px;max-width:480px;width:calc(100% - 36px);box-sizing:border-box;max-height:85vh;overflow:auto;font-size:14px;line-height:1.45}.production-news::backdrop{background:rgba(0,25,15,.35)}.production-news h2{font-size:18px;margin:0 0 12px;color:#173B46}.production-news ul{margin:0 0 12px;padding-left:18px}.production-news li{margin:6px 0}.production-news-date{margin:0;font-weight:700}.production-news-older summary{cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center;color:#1F4E5C}.production-news section .production-news-foot{border:0;padding:0;margin:0 0 6px}.production-news-foot{color:#576579;font-size:12.5px;border-top:1px solid #e3e7eb;padding-top:10px}.production-news button{font:inherit;min-height:44px;padding:0 16px;cursor:pointer}@media print{.production-release,.production-news{display:none!important}}`;
  document.head.append(style);
  const row = document.createElement('div');
  row.className = 'production-release no-print export-excluded';
  row.dataset.exportExclude = 'true';
  // La versión y la fecha de los datos se consultan en Novedades: en la cabecera se confundían con la fecha del estimado.
  function refreshChronoDate() {
    const effective = effectiveChronoDate(window.CRONO_DATA);
    document.querySelector('#productionDataProvenance')?.replaceChildren(document.createTextNode(`Versión ${release.moduleVersion} · App ${APP_VERSION} · ${effective.text.replace(/^Cronológico (?=\d)/, 'datos del ').replace(/^Cronológico /, 'datos: ')}`));
  }
  window.addEventListener('load', refreshChronoDate);
  window.addEventListener('focus', refreshChronoDate);
  document.addEventListener('casur-crono-effective-change', refreshChronoDate);
  document.addEventListener('casur-master-overlay', () => queueMicrotask(refreshChronoDate));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshChronoDate(); });
  // Legacy imports can mutate CRONO_DATA in place without an event.
  setInterval(() => { if (!document.hidden) refreshChronoDate(); }, 120000);
  const trigger = document.createElement('button');
  trigger.type = 'button'; trigger.textContent = 'Novedades';
  trigger.setAttribute('aria-haspopup', 'dialog');
  const dialog = document.createElement('dialog');
  dialog.className = 'production-news no-print export-excluded';
  dialog.setAttribute('aria-labelledby', 'productionNewsTitle');
  const title = document.createElement('h2');
  title.id = 'productionNewsTitle'; title.textContent = 'Novedades de la app';
  dialog.append(title);
  // A la vista, las tres últimas entregas; las demás quedan en «Ver anteriores», con todas sus versiones.
  const entry = item => {
    const section = document.createElement('section');
    const name = document.createElement('p'); name.className = 'production-news-date'; name.textContent = `Versión ${item.moduleVersion}${item.publishedAt ? ` · ${item.publishedAt}` : ''}`; section.append(name);
    const list = document.createElement('ul');
    for (const change of item.changes) { const li = document.createElement('li'); li.textContent = change; list.append(li); }
    const build = document.createElement('p'); build.className = 'production-news-foot'; build.textContent = `Histórico ${item.historicalVersion} · App Maestra ${item.appVersion}`;
    section.append(list, build); return section;
  };
  dialog.append(...PRODUCTION_RELEASES.slice(0, 3).map(entry));
  if (PRODUCTION_RELEASES.length > 3) { const older = document.createElement('details'), more = document.createElement('summary'); older.className = 'production-news-older'; more.textContent = 'Ver anteriores'; older.append(more, ...PRODUCTION_RELEASES.slice(3).map(entry)); dialog.append(older); }
  const provenance = document.createElement('p'); provenance.id = 'productionDataProvenance'; provenance.className = 'production-news-foot'; dialog.append(provenance);
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = 'Cerrar';
  close.onclick = () => dialog.close();
  dialog.append(close); document.body.append(dialog);
  trigger.onclick = () => dialog.showModal();
  dialog.addEventListener('close', () => trigger.focus());
  row.append(trigger);
  header.closest('.head').append(row);
  refreshChronoDate();
  document.querySelector('meta[name="casur-build"]')?.setAttribute('content', `Producción ${release.moduleVersion} · Histórico ${release.historicalVersion} · App ${APP_VERSION}`);
}

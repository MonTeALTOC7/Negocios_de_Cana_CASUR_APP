/* Cosecha dentro del Maestro de Suertes. El seguimiento de la zafra es una vista más del Maestro: comparte su navegación, sus lotes
   y sus mapas. El panel carga el motor de Cosecha en su propio documento (mismo origen) para no mezclar estilos ni estados, y lo
   conecta en los dos sentidos: de la ficha del lote a su cosecha y de la cosecha a la ficha, el histórico o el mapa del lote.
   No escribe datos del Maestro, no entra en informes ni en el HTML que exporta el Módulo técnico. */
(() => {
  'use strict';
  const SRC = new URL('../../cosecha/index.html', document.currentScript.src).href, section = () => document.getElementById('cosechaSection');
  let frame = null, wanted = '', ready = false;
  const ux = () => window.CASUR_MAESTRO_UX, child = () => { try { return frame?.contentWindow || null; } catch { return null; } };
  // La vista ocupa lo que queda debajo del encabezado del Maestro; la página de afuera no se desplaza (se desplaza Cosecha).
  const size = () => { const s = section(); if (!s || document.body.dataset.maestroView !== 'cosecha') return; if (window.scrollY) window.scrollTo(0, 0); s.style.setProperty('--cosecha-top', Math.max(0, Math.round(s.getBoundingClientRect().top + window.scrollY)) + 'px'); };
  function mount() {
    const s = section(); if (!s || frame) return;
    frame = document.createElement('iframe'); frame.id = 'cosechaFrame'; frame.title = 'Cosecha'; frame.setAttribute('allow', 'clipboard-write; fullscreen');
    frame.addEventListener('load', () => { ready = true; try { frame.contentDocument.documentElement.classList.add('casur-embedded'); } catch { /* navegando */ } if (wanted) { const route = wanted; wanted = ''; open(route); } });
    frame.src = SRC + '?en=maestro' + (wanted || '#/hoy'); wanted = ''; s.append(frame);
  }
  /** Abre Cosecha en una pantalla: '#/hoy', '#/lote/ID', '#/programa', '#/mapa'… */
  function open(route = '') {
    const w = child(); if (ready && w && route) { try { w.CASUR_COSECHA_GO ? w.CASUR_COSECHA_GO(route) : (w.location.hash = route); } catch { wanted = route; } } else wanted = route || wanted;
    if (document.body.dataset.maestroView !== 'cosecha') ux()?.activate('cosecha'); else mount();
    return true;
  }
  document.addEventListener('casur-maestro-view', e => {
    const on = e.detail.view === 'cosecha'; document.documentElement.classList.toggle('casur-en-cosecha', on);
    if (!on) return; mount(); window.scrollTo(0, 0); size(); requestAnimationFrame(size); for (const ms of [300, 1200]) setTimeout(size, ms);
  });
  // Otra generación del Maestro (importada o recuperada en el Módulo técnico): Cosecha la vuelve a leer.
  for (const type of ['casur-crono-effective-change', 'casur-master-overlay']) document.addEventListener(type, () => { try { child()?.CASUR_COSECHA_REFRESH?.(); } catch { /* todavía carga: la lee al abrir */ } });
  window.addEventListener('resize', size); window.addEventListener('load', size);
  window.addEventListener('scroll', () => { if (document.body.dataset.maestroView === 'cosecha' && window.scrollY) window.scrollTo(0, 0); }, {passive: true});
  if (typeof ResizeObserver === 'function') new ResizeObserver(size).observe(document.body);
  /* Lo que Cosecha le pide al Maestro: abrir la ficha, el histórico o el mapa de un lote o de una finca. Devuelve false si no existe. */
  const lotRow = (farm, lot) => (window.CRONO_DATA?.producers || []).find(p => String(p.code) === String(farm))?.details?.find(d => String(d.suerte) === String(lot)) || null;
  const host = Object.freeze({
    hasLot: (farm, lot) => !!lotRow(farm, lot),
    hasFarm: farm => (window.CRONO_DATA?.producers || []).some(p => String(p.code) === String(farm)),
    openLot(farm, lot) { if (!lotRow(farm, lot) || typeof window.selectCronoSuerteSuggestion !== 'function') return false; window.CASUR_CANCEL_UPDATE_CONTEXT?.(); ux()?.activate('cronologico'); window.selectCronoSuerteSuggestion(String(farm), String(lot)); window.scrollTo(0, 0); return true; },
    openFarm(farm) { if (!this.hasFarm(farm) || typeof window.renderCronoProducer !== 'function') return false; window.CASUR_CANCEL_UPDATE_CONTEXT?.(); ux()?.activate('cronologico'); window.renderCronoProducer(String(farm)); window.scrollTo(0, 0); return true; },
    openHistory(farm, lot) { const row = lotRow(farm, lot), code = row && `LOTE::${String(row.codLote).toUpperCase()}`; if (!code || typeof window.renderEntity !== 'function' || !window.lotByCode?.(code)) return false; window.CASUR_CANCEL_UPDATE_CONTEXT?.(); window.renderEntity(code); window.scrollTo(0, 0); return true; },
    hasHistory(farm, lot) { const row = lotRow(farm, lot); return !!row && !!window.lotByCode?.(`LOTE::${String(row.codLote).toUpperCase()}`); },
  });
  window.CASUR_COSECHA_HOST = host;
  window.CASUR_COSECHA = Object.freeze({open, get frame() { return frame; }});
  /* El shell pregunta al Maestro si puede salir o actualizarse: si hay algo sin guardar en Cosecha, responde Cosecha. */
  const install = () => {
    const bridge = window.CASUR_MODULE_BRIDGE; if (!bridge || bridge.cosecha) return;
    window.CASUR_MODULE_BRIDGE = Object.freeze({...bridge, cosecha: true,
      async checkpoint(reason) { const inner = child()?.CASUR_MODULE_BRIDGE; if (inner?.checkpoint) { const r = await inner.checkpoint(reason); if (!r?.ok) { if (document.body.dataset.maestroView !== 'cosecha') ux()?.activate('cosecha'); return r; } } return bridge.checkpoint(reason); },
      openContext(context) { if (context?.kind === 'view' && context.view === 'cosecha') { open(typeof context.route === 'string' && /^#\/[\w/?=&%.\-:#]*$/.test(context.route) ? context.route : ''); return {ok: true, status: 'opened'}; } return bridge.openContext(context); }});
  };
  // El shell entrega el contexto en cuanto carga el documento: el puente tiene que estar puesto antes.
  // Otros scripts del Maestro también envuelven el puente, en un orden que depende de la carga: se revisa hasta que quede puesto.
  install(); document.addEventListener('DOMContentLoaded', install); window.addEventListener('load', install);
  let tries = 0; const watch = setInterval(() => { install(); if (++tries > 240) clearInterval(watch); }, 250);
  if (document.body?.dataset.maestroView === 'cosecha') { document.documentElement.classList.add('casur-en-cosecha'); mount(); size(); }
})();

// Exportación del Event Log a XES (IEEE 1849-2016): log → trazas → eventos, con las extensiones Concept, Time,
// Organizational y Lifecycle. Una <trace> por caso (concept:name = Case_ID) y, por cada actividad, un evento
// "start" y otro "complete" con concept:name, time:timestamp, org:resource, lifecycle:transition y markov:state.

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const str = (k, v) => `<string key="${esc(k)}" value="${esc(v)}"/>`;
const fecha = (v) => `<date key="time:timestamp" value="${esc(v)}"/>`;

// registrador: instancia de Registrador. soloCerrados: exporta solo los casos completos.
export function exportarXES(registrador, { soloCerrados = false, nombre = 'KilnMaster' } = {}) {
  const r = registrador;
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<log xes.version="1849-2016" xes.features="nested-attributes" xmlns="http://www.xes-standard.org/">');
  out.push('  <extension name="Concept" prefix="concept" uri="http://www.xes-standard.org/concept.xesext"/>');
  out.push('  <extension name="Time" prefix="time" uri="http://www.xes-standard.org/time.xesext"/>');
  out.push('  <extension name="Organizational" prefix="org" uri="http://www.xes-standard.org/org.xesext"/>');
  out.push('  <extension name="Lifecycle" prefix="lifecycle" uri="http://www.xes-standard.org/lifecycle.xesext"/>');
  out.push('  <global scope="trace">' + str('concept:name', '__INVALID__') + '</global>');
  out.push('  <global scope="event">' + str('concept:name', '__INVALID__') + fecha('1970-01-01T00:00:00.000Z') + str('lifecycle:transition', 'complete') + '</global>');
  out.push('  <classifier name="Activity" keys="concept:name"/>');
  out.push('  <classifier name="Activity_Lifecycle" keys="concept:name lifecycle:transition"/>');
  out.push('  ' + str('concept:name', `${nombre} Event Log`));
  for (const c of r.casosExportables(soloCerrados)) {
    out.push('  <trace>');
    out.push('    ' + str('concept:name', c.id));
    for (const [k, v] of Object.entries(c.atributos)) {
      if (k === 'instanteDanoSim') out.push('    <date key="instante_dano" value="' + r.marca(v) + '"/>');
      else if (k !== 'concept:name') out.push('    ' + str(k, v));
    }
    // eventos ordenados por marca de tiempo: start y complete de cada actividad
    const evs = [];
    for (const e of c.eventos) {
      evs.push({ t: e.inicio, orden: 0, e, tr: 'start', estado: e.markovInicio });
      if (e.fin !== null) evs.push({ t: e.fin, orden: 1, e, tr: 'complete', estado: e.markov });
    }
    evs.sort((a, b) => a.t - b.t || a.orden - b.orden);
    for (const x of evs) {
      out.push('    <event>' + str('concept:name', x.e.actividad) + fecha(r.marca(x.t)) + str('org:resource', x.e.recurso || '')
        + str('lifecycle:transition', x.tr) + str('markov:state', x.estado || '') + '</event>');
    }
    out.push('  </trace>');
  }
  out.push('</log>');
  return out.join('\n') + '\n';
}

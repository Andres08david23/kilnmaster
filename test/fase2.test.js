// Pruebas de la integración de la cadena con la simulación (guía 5.7.2): paso k, vínculo con δ y reglas de avance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulacion } from '../src/juego/Simulacion.js';
import { generarLog } from '../src/juego/generadorLog.js';

test('el reloj discreto da un paso k cada 5 s de simulación', () => {
  const sim = new Simulacion({ fase2: true, zonas: true });
  sim.iniciar();
  for (let i = 0; i < 100; i++) sim.avanzar(0.5); // 50 s
  assert.equal(sim.k, 10);
});

test('Fisurado y Sobrecocido llevan el autómata del vagón a Quebrado por δ (evento no controlable)', () => {
  const g = generarLog({ casos: 60 });
  const quiebres = g.sim.registro.filter((r) => r.evento === 'fisurar' || r.evento === 'sobrecocer');
  assert.ok(quiebres.length > 0);
  for (const r of quiebres) {
    assert.equal(r.a, 'Quebrado');
    assert.equal(r.porJugador, false);
    assert.ok(['Precalentado', 'Cocido', 'Enfriado'].includes(r.de));
  }
  // todos los cambios de los vagones están en δ del autómata de la Fase 2
  for (const v of g.sim.vagones) for (const h of v.automata.historial) assert.equal(v.automata.delta.get(`${h.de}|${h.evento}`), h.a);
});

test('un vagón no sale de Z1 mientras la carga siga precalentando (regla de la Fase 2)', () => {
  const sim = new Simulacion({ fase2: true, zonas: true });
  sim.iniciar();
  // hueco en R2: avanzan R1 → R2 ... hasta que Z1 quede libre y entre un vagón
  const v = sim.vagonEn('Z1');
  assert.ok(sim.solicitar(v.id, 'precalentar').ok);
  assert.equal(v.cadena.estado, 'Precalentando');
  assert.match(sim.motivoEsperaAvance(v.id), /Precalentando/);
  const r = sim.solicitarTransicion('t_avanzar_Z1');
  assert.equal(r.ok, false);
});

test('la P estimada en una partida larga no se rechaza con chi-cuadrado (α = 0,05)', () => {
  const g = generarLog({ casos: 300 });
  const chi = g.sim.cadenaRef.chiCuadrado();
  assert.ok(chi.n > 600, `pocas transiciones: ${chi.n}`);
  assert.equal(chi.rechaza, false, chi.conclusion);
});

test('las 102 pruebas de la Fase 1 no usan la Fase 2: sin fase2 no hay casos ni pasos k', () => {
  const sim = new Simulacion({});
  sim.iniciar();
  for (let i = 0; i < 40; i++) sim.avanzar(0.5);
  assert.equal(sim.k, undefined);
  assert.equal(sim.vagones[0].automata.modelo.nombre, 'vagon1');
  assert.equal(sim.vagones[0].automata.modelo.eventos.length, 5);
});

test('el escenario de 4 vagones deja dos posiciones libres en la red', () => {
  const sim = new Simulacion({ fase2: true, zonas: true, vagones: 4 });
  assert.equal(sim.vagones.length, 4);
  const M = sim.red.marcado();
  assert.equal(M.Vagon_R1, 0); assert.equal(M.Libre_R1, 1); assert.equal(M.Libre_R2, 1);
  const vag = ['Z1', 'Z2', 'Z3', 'Z4', 'R1', 'R2'].reduce((s, p) => s + M[`Vagon_${p}`], 0);
  assert.equal(vag, 4);
});

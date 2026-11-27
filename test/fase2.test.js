// Pruebas de la integración de la cadena con la simulación (guía 5.7.2): paso k, vínculo con δ y reglas de avance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulacion } from '../src/juego/Simulacion.js';

test('el reloj discreto da un paso k cada 5 s de simulación', () => {
  const sim = new Simulacion({ fase2: true, zonas: true });
  sim.iniciar();
  for (let i = 0; i < 100; i++) sim.avanzar(0.5); // 50 s
  assert.equal(sim.k, 10);
});

test('un vagón no sale de Z1 mientras la carga siga precalentando (regla de la Fase 2)', () => {
  const sim = new Simulacion({ fase2: true, zonas: true });
  sim.iniciar();
  const v = sim.vagonEn('Z1');
  assert.ok(sim.solicitar(v.id, 'precalentar').ok);
  assert.equal(v.cadena.estado, 'Precalentando');
  assert.match(sim.motivoEsperaAvance(v.id), /Precalentando/);
  assert.equal(sim.solicitarTransicion('t_avanzar_Z1').ok, false);
});

test('Fisurado lleva el autómata del vagón a Quebrado por δ con el evento no controlable fisurar', () => {
  const sim = new Simulacion({ fase2: true, zonas: true, pasoAutomatico: false });
  sim.iniciar();
  const v = sim.vagonEn('Z1');
  sim.solicitar(v.id, 'precalentar');
  v.cadena.rng = () => 0.95; // u = 0,95 en Precalentando cae en Fisurado (acumulada 0,92 < 0,95)
  sim.pasoMarkov();
  assert.equal(v.cadena.estado, 'Fisurado');
  assert.equal(v.automata.estado, 'Quebrado');
  const r = sim.registro.at(-1);
  assert.equal(r.evento, 'fisurar'); assert.equal(r.porJugador, false); assert.equal(r.de, 'Precalentado');
});

test('300 pasos sin intervenir: la P estimada de las cargas no se rechaza con chi-cuadrado', () => {
  // cargas independientes: cada vez que una se absorbe, empieza otra desde Precalentando
  const sim = new Simulacion({ fase2: true, zonas: true, pasoAutomatico: false });
  const v = sim.vagonEn('Z1');
  sim.solicitar(v.id, 'precalentar');
  let cargas = 0;
  for (let k = 0; k < 3000; k++) {
    if (v.cadena.absorbida || v.cadena.pendiente !== null) { v.cadena.reiniciar(); cargas++; }
    v.cadena.paso(false);
  }
  const chi = sim.cadenaRef.chiCuadrado();
  assert.ok(cargas > 300);
  assert.equal(chi.rechaza, false, chi.conclusion);
});

test('sin fase2 no hay pasos k ni eventos nuevos en el autómata', () => {
  const sim = new Simulacion({});
  sim.iniciar();
  for (let i = 0; i < 40; i++) sim.avanzar(0.5);
  assert.equal(sim.k, undefined);
  assert.equal(sim.vagones[0].automata.modelo.eventos.length, 5);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulacion } from '../src/juego/Simulacion.js';

const correr = (sim, s, paso = 0.25) => { for (let t = 0; t < s; t += paso) sim.avanzar(paso); };

test('apagar la línea: las máquinas terminan su ciclo y quedan en Lista; al encender, vuelven a operar', () => {
  const sim = new Simulacion({ semilla: 1, autoReparar: true });
  sim.iniciar();
  correr(sim, 10);
  sim.setLinea(false);
  correr(sim, 30);
  for (const m of sim.maquinas.values()) assert.equal(m.automata.estado, 'Lista', `${m.id} debería estar en Lista`);
  const antes = [...sim.maquinas.values()].reduce((s, m) => s + m.terminados, 0);
  correr(sim, 20);
  assert.equal([...sim.maquinas.values()].reduce((s, m) => s + m.terminados, 0), antes, 'no debe producir con la línea apagada');
  sim.setLinea(true);
  correr(sim, 3);
  assert.ok([...sim.maquinas.values()].some((m) => m.automata.estado === 'Operando'));
});

test('si una máquina falla, las demás no arrancan otro ciclo hasta que se repare', () => {
  const sim = new Simulacion({ semilla: 1 });
  sim.params = { ...sim.params, mediaFalla: 1e9 }; // sin fallas al azar: solo la que provocamos
  sim.iniciar();
  correr(sim, 3);
  const m1 = sim.maquinas.get('molienda');
  sim.reloj.programarEn(0, { tipo: 'fallar', id: 'molienda' });
  correr(sim, 20);
  assert.equal(m1.automata.estado, 'Falla');
  for (const m of sim.maquinas.values()) if (m !== m1) assert.equal(m.automata.estado, 'Lista', `${m.id} debería esperar`);
  sim.reloj.programarEn(0, { tipo: 'reparar', id: 'molienda' });
  correr(sim, 4);
  assert.ok([...sim.maquinas.values()].some((m) => m.automata.estado === 'Operando'), 'la línea debe reanudar');
});

test('acción rápida del vagón: P en Z1, avanzar donde no toca, y Quebrado abre el HUD', () => {
  const sim = new Simulacion({ semilla: 1, zonas: true });
  const enZ1 = sim.vagones.find((v) => sim.posicion.get(v.id) === 'Z1');
  assert.deepEqual(sim.accionSiguiente(enZ1.id), { tipo: 'evento', evento: 'precalentar', etiqueta: 'P' });
  const enZ2 = sim.vagones.find((v) => sim.posicion.get(v.id) === 'Z2');
  assert.equal(sim.accionSiguiente(enZ2.id).tipo, 'avanzar'); // Crudo en Z2: no toca nada, se avanza
  assert.ok(sim.solicitar(enZ1.id, 'precalentar').ok);
  assert.equal(sim.accionSiguiente(enZ1.id).tipo, 'avanzar'); // Precalentado en Z1: cocer es en Z2/Z3
  enZ2.automata.estado = 'Quebrado';
  assert.equal(sim.accionSiguiente(enZ2.id).tipo, 'hud');
});

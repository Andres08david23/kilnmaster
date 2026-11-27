// Modo rápido "Generar log" (guía 5.7.6): corre SOLO el núcleo (sin dibujar) con la política automática del GDD
// hasta tener N casos cerrados y devuelve el registrador. Lo usan la escena GenerarLog (navegador, con barra de
// progreso) y scripts/generarLog.js (Node). Misma semilla → mismo log.
import { Simulacion } from './Simulacion.js';
import { Registrador } from '../telemetria/registrador.js';
import { SEMILLA, SEMILLA_MARKOV, CASOS_LOG } from '../config.js';

const DT = 0.5; // s de simulación por iteración (la política decide después de cada avance)

export function crearGenerador({ casos = CASOS_LOG, semilla = SEMILLA, semillaMarkov = SEMILLA_MARKOV, enfriamientoControlado = false, turno = 1, vagones = 5 } = {}) {
  const sim = new Simulacion({ semilla, semillaMarkov, turno, fase2: true, zonas: true, sinTurno: true, autoReparar: true, enfriamientoControlado, vagones });
  const registrador = new Registrador().conectar(sim);
  sim.iniciar();
  const limite = casos * 400; // s de simulación como tope de seguridad
  return {
    sim, registrador, casos,
    get cerrados() { return sim.casosCerrados; },
    get terminado() { return sim.casosCerrados >= casos || sim.reloj.ahora > limite || !!sim.bloqueada; },
    // Avanza hasta `iteraciones` pasos de DT; devuelve la fracción completada (0..1).
    avanzar(iteraciones = 2000) {
      for (let i = 0; i < iteraciones && !this.terminado; i++) {
        sim.politicaAutomatica();
        sim.avanzar(DT);
      }
      return Math.min(1, sim.casosCerrados / casos);
    },
  };
}

// Versión síncrona para Node y las pruebas.
export function generarLog(opciones = {}) {
  const g = crearGenerador(opciones);
  while (!g.terminado) g.avanzar();
  return g;
}

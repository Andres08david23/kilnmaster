// Cadena de Markov en tiempo discreto (CMTD). Núcleo formal: sin Phaser ni DOM.
// Base de la Fase 2 (guía 5.6): solo la estructura y las firmas documentadas; se completa en 5.7.1.
// Notación (docs/modelo/markov.md): P estocástica por filas; π^(n) = π^(0)·P^n; N = (I − Q)^−1, t = N·1, B = N·R.
const pendiente = (m) => { throw new Error(`CadenaMarkov.${m}: se implementa en 5.7.1`); };

export class CadenaMarkov {
  // json: { nombre, estados, pi0, P, absorbentes, peligrosos, pasoMs, eventosFase1, variantes }; rng: () => [0, 1)
  constructor(json, rng) { this.modelo = json; this.rng = rng; this.k = 0; this.historial = []; }
  // Un paso k → k+1 con la acumulada de la fila del estado actual y u = rng() (transformada inversa)
  paso() { pendiente('paso'); }
  // P^n
  matrizPotencia(n) { pendiente('matrizPotencia'); }
  // π^(n) = π^(0) · P^n
  distribucion(n, pi0) { pendiente('distribucion'); }
  // π = π · P, Σπ = 1 (eliminación gaussiana)
  estacionaria() { pendiente('estacionaria'); }
  // clases que se comunican, recurrente, transitorio, absorbente y periodo
  clasificar() { pendiente('clasificar'); }
  // N = (I − Q)^−1, t = N·1, B = N·R
  absorcion() { pendiente('absorcion'); }
  // p̂_ij = n_ij / n_i
  matrizEstimada() { pendiente('matrizEstimada'); }
  // estadístico, grados de libertad y valor p
  chiCuadrado() { pendiente('chiCuadrado'); }
}

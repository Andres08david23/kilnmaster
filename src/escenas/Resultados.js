import { registrarTurno, ranking, menuAbierto } from '../menu/jugador.js';
// Pantalla de resultados al final del turno: producción, fallas, intentos bloqueados, quebrados, deadlocks evitados,
// puntaje frente a la meta y los 6 logros. Desde aquí se pasa al turno siguiente, se reintenta o se vuelve al título.
import { ANCHO, ALTO, TURNOS } from '../config.js';
import { LOGROS, LOGROS_F2 } from '../juego/Simulacion.js';
import { exportarCSV } from '../telemetria/exportarCSV.js';
import { exportarXES } from '../telemetria/exportarXES.js';
import { descargar, nombreArchivo } from '../telemetria/descarga.js';
import { COLOR_MARKOV } from '../arte/markovArte.js';
import { PALETA } from '../arte/paleta.js';

const F = (px, color = '#cfd3d8') => ({ fontFamily: 'monospace', fontSize: `${px}px`, color });

export class Resultados extends Phaser.Scene {
  constructor() { super('Resultados'); }

  init(d) { this.d = d || { turno: 1, puntos: 0, meta: 400, exito: false, produccion: 0, fallasReparadas: 0, intentosBloqueados: 0, quebrados: 0, deadlocksEvitados: 0, logros: [] }; }

  create() {
    this.cameras.main.fadeIn(400, 28, 26, 30);
    const d = this.d;
    const victoria = d.exito && d.turno === TURNOS;
    this.add.rectangle(ANCHO / 2, ALTO / 2, ANCHO, ALTO, 0x1c1a1e);
    this.add.text(ANCHO / 2, 40, victoria ? '¡Victoria! Completaste los 3 turnos' : `Resultados del turno ${d.turno}`, F(26, '#f1ece4')).setOrigin(0.5);
    this.add.text(ANCHO / 2, 78, d.exito ? `Meta cumplida: ${d.puntos} / ${d.meta} puntos` : `Meta no alcanzada: ${d.puntos} / ${d.meta} puntos`, F(16, d.exito ? '#7fd6a0' : '#ff9a9a')).setOrigin(0.5);
    const filas = [
      ['Producción (ciclos terminados)', d.produccion], ['Fallas reparadas', d.fallasReparadas], ['Intentos bloqueados', d.intentosBloqueados],
      ['Vagones quebrados', d.quebrados], ['Deadlocks evitados', d.deadlocksEvitados],
    ];
    filas.forEach(([k, v], i) => {
      this.add.text(60, 110 + i * 24, k, F(13));
      this.add.text(360, 110 + i * 24, String(v), F(13, '#ffffff'));
    });
    // Fase 2: casos del log, tiempo de ciclo, resultados frente a B, pasos frente a t y chi-cuadrado
    const f2 = d.fase2;
    if (f2) {
      const tot = f2.totalClasificados || 1;
      this.add.text(60, 238, 'Fase 2 · cadena de Markov y Event Log', F(14, '#ffd34a'));
      const l = [
        `Casos cerrados: ${f2.casosCerrados} (abiertos ${f2.casosAbiertos}) · k = ${f2.k}`,
        `Tiempo medio de ciclo: ${(f2.cicloMedio * 6 / 60).toFixed(2)} min de planta (${f2.cicloMedio.toFixed(1)} s de juego)`,
        `Pasos en horno: ${f2.pasosMedios.toFixed(2)} (t teórico = ${f2.t.toFixed(2)})`,
        `χ² = ${f2.chi.chi2.toFixed(2)}, gl = ${f2.chi.gl}, p = ${f2.chi.valorP.toFixed(3)} → ${f2.chi.gl ? (f2.chi.rechaza ? 'se rechaza P' : 'no se rechaza P') : 'pocos datos'}`,
        `Fallos anticipados con el panel: ${f2.anticipados}`,
      ];
      this.add.text(60, 262, l.join('\n'), { ...F(12), lineSpacing: 4 });
      this.add.text(60, 362, 'Resultado     observado   B teórico', F(12, '#cfd3d8'));
      ['Conforme', 'Fisurado', 'Sobrecocido'].forEach((e, j) => {
        const obs = f2.resultados[e] / tot;
        this.add.text(60, 380 + j * 18, `${e.padEnd(13)} ${obs.toFixed(3).padStart(8)}   ${f2.B[j].toFixed(3).padStart(8)}`, F(12, '#' + COLOR_MARKOV[e].toString(16).padStart(6, '0')));
        this.add.rectangle(400, 387 + j * 18, Math.max(1, obs * 120), 10, COLOR_MARKOV[e]).setOrigin(0, 0.5);
        this.add.rectangle(400, 387 + j * 18, Math.max(1, f2.B[j] * 120), 10).setOrigin(0, 0.5).setStrokeStyle(1, 0xffffff);
      });
    }
    this.add.text(560, 104, 'Logros', F(16, '#ffd34a'));
    Object.entries({ ...LOGROS, ...LOGROS_F2 }).forEach(([clave, nombre], i) => {
      const ok = d.logros.includes(clave);
      const nuevo = Object.hasOwn(LOGROS_F2, clave);
      this.add.text(560, 132 + i * 26, `${ok ? '★' : '☆'} ${nombre}${nuevo ? '  (Fase 2)' : ''}`, F(14, ok ? '#ffd34a' : '#6b7480'));
    });
    const boton = (x, texto, color, fn, y = 488, w = 250) => {
      this.add.rectangle(x, y, w, 36, color).setInteractive({ useHandCursor: true }).on('pointerup', fn);
      this.add.text(x, y, texto, F(13, '#ffffff')).setOrigin(0.5);
    };
    const reg = this.registry.get('registrador');
    if (reg) {
      const exp = (fmt) => descargar(nombreArchivo(20260101, fmt, `_turno${d.turno}`), fmt === 'csv' ? exportarCSV(reg.filas({ soloCerrados: true })) : exportarXES(reg, { soloCerrados: true }), fmt === 'csv' ? 'text/csv;charset=utf-8' : 'application/xml');
      boton(640, 'Exportar log CSV', 0x3b7dd8, () => exp('csv'), 430, 150);
      boton(800, 'Exportar log XES', 0x3b7dd8, () => exp('xes'), 430, 150);
    }
    const marca = this.add.text(60, 450, 'Guardando puntaje…', F(13));
    const guardar = async () => {
      marca.disableInteractive().setText('Guardando puntaje…');
      try {
        const texto = await registrarTurno(d.puntos);
        if (marca.active) marca.setText(texto);
      } catch {
        if (marca.active) marca.setText('Sin publicar · toca para reintentar').setInteractive({ useHandCursor: true });
      }
    };
    marca.on('pointerdown', guardar);
    guardar();
    boton(805, 'Ranking global', 0x445b61, ranking, 464, 150);
    const logros = this.registry.get('logros');
    if (d.exito && d.turno < TURNOS) boton(ANCHO / 2 - 140, `Siguiente turno (${d.turno + 1})`, 0x2e9e5b, () => this.scene.start('Planta', { turno: d.turno + 1 }));
    else boton(ANCHO / 2 - 140, `Reintentar turno ${d.turno}`, 0x3b7dd8, () => this.scene.start('Planta', { turno: d.turno }));
    boton(ANCHO / 2 + 140, 'Volver al título', 0x6b7480, () => { logros && logros.clear(); this.scene.start('Titulo'); });
    const seguir = () => { if (!menuAbierto()) this.scene.start('Planta', { turno: d.exito && d.turno < TURNOS ? d.turno + 1 : d.turno }); };
    this.input.keyboard.on('keydown-ENTER', seguir);
    this.events.once('shutdown', () => this.input.keyboard.off('keydown-ENTER', seguir));
  }
}

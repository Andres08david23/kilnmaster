import { mostrarControlPantalla } from '../entrada/pantallaCompleta.js';
// Escena de la planta: planta isométrica con máquinas, horno de 4 zonas y vagones sobre el circuito.
// REGLA: update solo avanza el reloj de la simulación y dibuja. Esta escena nunca cambia estados ni recursos:
// los lee de la Simulación y le envía solicitudes.
import { ANCHO, ALTO, COLUMNAS, FILAS, VELOCIDADES, SEMILLA, TURNOS, PASO_K_MS, SEMILLA_MARKOV, UMBRAL_RIESGO } from '../config.js';
import { Registrador } from '../telemetria/registrador.js';
import { exportarCSV } from '../telemetria/exportarCSV.js';
import { exportarXES } from '../telemetria/exportarXES.js';
import { descargar, nombreArchivo } from '../telemetria/descarga.js';
import { COLOR_MARKOV, AVISO, mezclar, dibujarInsigniaMarkov, dibujarIndicadorMarkov, dibujarBotonExportar } from '../arte/markovArte.js';
import { Sonido } from '../audio/sonido.js';
import { Simulacion } from '../juego/Simulacion.js';
import { POSICIONES, CELDA, CELDA_PATIO, RIELES, CELDAS_MAQUINA, TEMPERATURA_ZONA } from '../juego/circuito.js';
import { aPantalla } from '../iso/proyeccion.js';
import { GestorEntrada } from '../entrada/gestorEntrada.js';
import { VistaEntidad } from '../entidades/VistaEntidad.js';
import { dibujarSuelo, dibujarMuro, dibujarRiel } from '../arte/planta.js';
import { dibujarMolienda, dibujarExtrusora, dibujarCortadora, dibujarZonaHorno, dibujarVagon } from '../arte/maquinas.js';
import { PALETA, colorTermico } from '../arte/paleta.js';
import { Radar } from '../arte/radar.js';
import { caja } from '../arte/geom.js';
import { RUTAS, puntoEnRuta, dibujarCinta } from '../arte/cinta.js';

const ORIGEN = { x: ANCHO / 2, y: 120 }; // posición en pantalla de la celda (0, 0)
const DIBUJO = { molienda: dibujarMolienda, extrusora: dibujarExtrusora, cortadora: dibujarCortadora };

export class Planta extends Phaser.Scene {
  constructor() { super('Planta'); }

  init(datos) { this.turno = (datos && datos.turno) || 1; }

  create() {
    // Los logros se conservan entre turnos y el sonido es uno solo para toda la partida.
    if (!this.registry.get('logros')) this.registry.set('logros', new Set());
    if (!this.registry.get('sonido')) this.registry.set('sonido', new Sonido());
    this.sonido = this.registry.get('sonido');
    // Fase 2: cadena de Markov por vagón, Event Log y paso k marcado por un Phaser.Time.TimerEvent (pasoAutomatico: false)
    this.sim = new Simulacion({ semilla: SEMILLA, turno: this.turno, logros: this.registry.get('logros'), zonas: true,
      fase2: true, semillaMarkov: SEMILLA_MARKOV, pasoAutomatico: false, vagones: this.registry.get('vagones') || 5,
      enfriamientoControlado: !!this.registry.get('enfriamientoInicial') });
    this.registrador = new Registrador().conectar(this.sim); // escucha al núcleo, no a la escena
    this.registry.set('registrador', this.registrador);
    this.gestor = new GestorEntrada();
    this.gestor.conectarTeclado(this);
    this.registry.set('sim', this.sim);
    this.registry.set('gestor', this.gestor);
    this.reloj = this.sim.reloj;

    this.add.rectangle(ANCHO / 2, ALTO / 2, ANCHO, ALTO, PALETA.fondo).setDepth(-5000);
    dibujarSuelo(this, COLUMNAS, FILAS, ORIGEN.x, ORIGEN.y);
    for (let i = 0; i < COLUMNAS; i++) dibujarMuro(this, i, 0, ORIGEN.x, ORIGEN.y);
    for (let j = 1; j < FILAS; j++) dibujarMuro(this, 0, j, ORIGEN.x, ORIGEN.y);
    for (const [x, y, eje] of RIELES) dibujarRiel(this, x, y, ORIGEN.x, ORIGEN.y, eje);
    for (const r of Object.values(RUTAS)) dibujarCinta(this, r, ORIGEN.x, ORIGEN.y);

    // Zonas del horno (decorativas; su temperatura se anima en la fase de pulido)
    this.zonas = {};
    for (const p of POSICIONES.slice(0, 4)) {
      const [x, y] = CELDA[p];
      const pos = aPantalla(x, y);
      this.zonas[p] = dibujarZonaHorno(this, x, y, TEMPERATURA_ZONA[p], { x: pos.x + ORIGEN.x, y: pos.y + ORIGEN.y });
      this.zonas[p].setDepth(x + y - 0.3);
      this.zonas[p]._pos = { x: pos.x + ORIGEN.x, y: pos.y + ORIGEN.y };
      this.temperatura = this.temperatura || {};
      this.temperatura[p] = { actual: TEMPERATURA_ZONA[p], cubeta: -1 };
    }
    this.crearHalo();
    this.crearLetreros();

    // Vistas de las máquinas y de los vagones. Cada una refleja el autómata de su entidad.
    this.vistas = new Map();
    for (const [id, m] of this.sim.maquinas) {
      this.vistas.set(id, new VistaEntidad(this, m, CELDAS_MAQUINA[id], ORIGEN, DIBUJO[id], this.gestor));
    }
    // Los vagones siguen a los tokens de la red de Petri (Simulacion.posicion).
    this.sim.vagones.forEach((v) => {
      this.vistas.set(v.id, new VistaEntidad(this, v, CELDA[this.sim.posicion.get(v.id)], ORIGEN, dibujarVagon, this.gestor));
    });
    this.sim.on('cambio', (e) => { const v = this.vistas.get(e.id); if (v) v.redibujar(); });
    this.crearPatio();
    this.inicioMaq = {};
    // La carga que viaja por cada cinta se dibuja a una profundidad que la deja entre las máquinas y el horno
    this.animCarga = { molienda: this.add.graphics().setDepth(3), extrusora: this.add.graphics().setDepth(5), cortadora: this.add.graphics().setDepth(8.7) };
    this.animMaq = this.add.graphics().setDepth(6.5); // animación de las máquinas (solo dibujo, no cambia estados)
    this.marcas = this.add.graphics().setDepth(-900);
    this.add.text(ANCHO / 2 + 96, 62, 'Clic vagón: P·C·E·D o avanzar · clic der.: HUD · M Markov · E log · F enfriar', { fontFamily: 'monospace', fontSize: '10px', color: '#9aa3ad' }).setOrigin(0.5, 0).setDepth(9000);
    this.panelRed = this.add.text(8, ALTO - 8, '', { fontFamily: 'monospace', fontSize: '11px', color: '#cfd3d8', backgroundColor: '#000000aa', padding: { x: 6, y: 4 }, lineSpacing: 2 }).setOrigin(0, 1).setDepth(9000);
    this.sim.on('ficha', (f) => this.alFicha(f));
    this.sim.on('transicionBloqueada', (d) => {
      if (d.supervisor) this.cameras.main.shake(220, 0.006);
      this.alertar(`✕ ${d.transicion}: ${d.razon}`);
    });
    this.sim.on('deadlock', (d) => this.mostrarDeadlock(d));
    this.gestor.on('solicitarTransicion', (t) => {
      const r = this.sim.solicitarTransicion(t);
      this.sim.emit('respuestaTransicion', { transicion: t, ...r });
    });
    this.dibujarMarcas();
    // Radar del Árbol de Cobertura (arriba a la derecha): se recalcula en cada disparo con la regla de habilitación vigente.
    this.radar = new Radar(this, ANCHO - 44, 44);
    this.radar.g.setDepth(9000);
    this.txtRadar = this.add.text(ANCHO - 44, 82, 'Radar', { fontFamily: 'monospace', fontSize: '10px', color: '#cfd3d8' }).setOrigin(0.5).setDepth(9000);
    this.sim.on('radar', (c) => this.radar.set(c));
    this.radar.set(this.sim.colorRadar());
    this.sim.on('reintento', () => this.alReintento());
    this.sim.on('alerta', (a) => this.alertar(a.tipo === 'falla' ? `⚠ ${a.id} en Falla: ejecuta reparar (R)` : `⚠ ${a.id} QUEBRADO: abre su HUD y repara con la receta`));

    // Acciones comunes de entrada
    this.gestor.on('pausa', () => this.reloj.alternarPausa());
    this.events.once('shutdown', () => mostrarControlPantalla(null));
    this.gestor.on('velocidad', (v) => { if (VELOCIDADES.includes(v)) { this.reloj.setVelocidad(v); this.crearTimerK(); } });
    this.input.mouse.disableContextMenu(); // el clic derecho abre el HUD
    this.gestor.on('seleccionar', (id, alterno) => (alterno ? this.abrirHUD(id) : this.clicRapido(id)));
    this.gestor.on('solicitarEvento', (id, ev) => {
      const r = this.sim.solicitar(id, ev);
      this.sim.emit('respuesta', { id, evento: ev, ...r });
    });
    this.gestor.on('inspector', () => this.abrirInspector());
    this.gestor.on('supervisor', () => this.sim.setSupervisor(!this.sim.supervisorActivo));
    this.gestor.on('cerrar', () => this.cerrarSuperpuestas());
    this.gestor.on('markov', (id) => this.abrirPanel(id));
    this.gestor.on('log', () => this.listaLog.setVisible(!this.listaLog.visible));
    this.gestor.on('exportar', () => this.alternarMenuExportar());
    this.gestor.on('enfriamiento', () => this.sim.setEnfriamientoControlado(!this.sim.enfriamientoControlado));
    this.gestor.on('calor', () => { this.verCalor = !this.verCalor; this.dibujarCalor(); });

    // Contador de fps y tiempo de simulación (F1)
    this.info = this.add.text(8, 146, '', { fontFamily: 'monospace', fontSize: '13px', color: '#ffffff', backgroundColor: '#000000aa' })
      .setDepth(10000).setVisible(false);
    this.input.keyboard.addKey('F1').on('down', () => this.info.setVisible(!this.info.visible));
    this.input.keyboard.addCapture('F1');

    this.alertas = [];
    // Botón del supervisor (tecla M): activo = eventos peligrosos deshabilitados; manual = el jugador puede forzarlos.
    this.btnSup = this.add.rectangle(8, 64, 190, 26, 0x2e9e5b).setOrigin(0, 0.5).setDepth(9000).setInteractive({ useHandCursor: true });
    this.txtSup = this.add.text(103, 64, '', { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff' }).setOrigin(0.5).setDepth(9001);
    this.btnSup.on('pointerdown', () => this.gestor.supervisor());
    const pintarSup = () => {
      const on = this.sim.supervisorActivo;
      this.btnSup.setFillStyle(on ? 0x2e9e5b : 0xa07a1a);
      this.txtSup.setText(on ? 'Supervisor: ACTIVO [S]' : 'Modo MANUAL [S]');
    };
    this.sim.on('supervisor', () => { pintarSup(); this.dibujarMarcas(); });
    pintarSup();
    // Intento de forzar un evento deshabilitado: la cámara tiembla y se avisa (los puntos ya se descontaron).
    this.sim.on('intentoBloqueado', (d) => {
      this.cameras.main.shake(220, 0.006);
      this.alertar(`✕ Supervisor: ${d.evento} bloqueado en ${d.id} (−5 puntos)`);
    });
    this.crearHUDPartida();
    this.crearFase2();
    this.crearPulido();
    this.conectarSonido();
    this.sim.on('finTurno', (d) => this.alTerminarTurno(d));
    this.sim.iniciar();
  }

  // ---- Pulido: brillo térmico, partículas, cámara y transiciones ----
  crearPulido() {
    // Cámaras: la principal es el mundo (arrastre y zoom) y otra, fija, dibuja el HUD (objetos con depth ≥ 9000).
    this.camMundo = this.cameras.main;
    this.camUI = this.cameras.add(0, 0, ANCHO, ALTO);
    this._hijos = 0;
    this.clasificar();
    this.camMundo.fadeIn(350, 28, 26, 30);
    // Arrastre con el mouse o un dedo, rueda del mouse y pellizco con dos dedos
    this.input.addPointer(2);
    let previo = null;
    this.input.on('pointermove', (p) => {
      const dos = this.input.pointer1.isDown && this.input.pointer2.isDown;
      if (dos) {
        const d = Phaser.Math.Distance.Between(this.input.pointer1.x, this.input.pointer1.y, this.input.pointer2.x, this.input.pointer2.y);
        if (previo) this.zoom(this.camMundo.zoom * (d / previo));
        previo = d;
        return;
      }
      previo = null;
      if (p.isDown && p.getDistance() > 8) {
        this.camMundo.scrollX -= (p.x - p.prevPosition.x) / this.camMundo.zoom;
        this.camMundo.scrollY -= (p.y - p.prevPosition.y) / this.camMundo.zoom;
      }
    });
    this.input.on('pointerup', () => { previo = null; });
    this.input.on('wheel', (p, objs, dx, dy) => this.zoom(this.camMundo.zoom * (dy > 0 ? 0.9 : 1.1)));
    // Partículas: una textura de punto y un emisor por efecto
    const gt = this.make.graphics({ x: 0, y: 0, add: false });
    gt.fillStyle(0xffffff, 1); gt.fillCircle(4, 4, 4); gt.generateTexture('punto', 8, 8); gt.destroy();
    const mk = (cfg) => { try { return this.add.particles(0, 0, 'punto', { emitting: false, ...cfg }).setDepth(5000); } catch (e) { return null; } };
    this.fxChispas = mk({ lifespan: 700, speed: { min: 40, max: 110 }, scale: { start: 0.7, end: 0 }, tint: [0xffd34a, 0xff7a1a], gravityY: 120 });
    this.fxHumo = mk({ lifespan: 1400, speedY: { min: -26, max: -14 }, speedX: { min: -6, max: 6 }, scale: { start: 0.5, end: 1.3 }, alpha: { start: 0.35, end: 0 }, tint: 0x9aa3ad });
    this.fxRoto = mk({ lifespan: 600, speed: { min: 60, max: 150 }, scale: { start: 0.8, end: 0 }, tint: [0xd64545, 0x8a5a3a], gravityY: 200 });
    const en = (id) => { const v = this.vistas.get(id); return v ? v.pos : null; };
    this.sim.on('lote', (e) => { const q = en(e.id); if (q && this.fxChispas) this.fxChispas.explode(18, q.x, q.y - 20); });
    this.sim.on('alerta', (a) => { const q = en(a.id); if (q && this.fxRoto) this.fxRoto.explode(a.tipo === 'quebrado' ? 22 : 10, q.x, q.y - 20); });
    this.sim.on('cambio', (e, reg) => {
      if (e.tipo === 'maquina' && reg.evento === 'iniciar') { this.humo(e.id, 6); this.inicioMaq[e.id] = this.reloj.ahora; }
    });
    this.time.addEvent({ delay: 900, loop: true, callback: () => {
      for (const m of this.sim.maquinas.values()) if (m.automata.estado === 'Operando') this.humo(m.id, 1);
    } });
    // Temperatura de las zonas: sube cuando hay un vagón y baja cuando está vacía
    this.time.addEvent({ delay: 300, loop: true, callback: () => this.actualizarTemperaturas() });
  }

  // Animación de las máquinas mientras están en Operando. Usa el reloj de la simulación: se detiene con la pausa
  // y va más rápido con la velocidad. Solo dibuja; no cambia ningún estado.
  animarMaquinas() {
    const g = this.animMaq; g.clear();
    const t = this.reloj.ahora;
    for (const [id, m] of this.sim.maquinas) {
      const v = this.vistas.get(id);
      if (!v || !v.g) continue;
      const op = m.automata.estado === 'Operando';
      v.g.x = op ? Math.sin(t * 40) * 0.8 : 0; // la máquina vibra
      const gc = this.animCarga[id]; gc.clear();
      if (!op) continue;
      this.dibujarCarga(gc, id, t);
      const { x, y } = v.pos;
      if (id === 'molienda') { // caen terrones de arcilla a la tolva
        for (let k = 0; k < 3; k++) {
          const f = (t * 1.2 + k / 3) % 1;
          g.fillStyle(0x8a5a3a, 1 - f * 0.4);
          g.fillCircle(x + (k - 1) * 6, y - 72 + f * 30, 3.5);
        }
      } else if (id === 'cortadora') { // la cuchilla sube y baja y salen ladrillos hacia el horno
        const c = (t * 1.5) % 1, b = (c < 0.5 ? c : 1 - c) * 2;
        g.lineStyle(3, 0xffffff, 1);
        g.lineBetween(x - 14, y - 22 + b * 18, x + 14, y - 22 + b * 18);
        if (b > 0.85) { g.fillStyle(0xffa63a, 1); g.fillCircle(x + 3, y - 4, 3); }
      }
    }
  }

  // Carga que viaja por la cinta de la máquina: terrones de arcilla, barras de arcilla y ladrillos.
  dibujarCarga(g, id, t) {
    const ruta = RUTAS[id], n = id === 'cortadora' ? 4 : 3;
    for (let k = 0; k < n; k++) {
      const f = (t * 0.3 + k / n) % 1;
      if (f < 0.05 || f > 0.95) continue; // la carga aparece al salir de la máquina y desaparece al llegar (no se queda en los extremos)
      const [cx, cy, cz] = puntoEnRuta(ruta, f);
      const q = aPantalla(cx, cy), x = q.x + ORIGEN.x, y = q.y + ORIGEN.y - cz;
      if (id === 'molienda') { g.fillStyle(0x8a5a3a, 1); g.fillCircle(x, y - 3, 3.5); }
      else if (id === 'extrusora') caja(g, x, y, 0.3, 0.14, 4, 0xb5703f);
      else caja(g, x, y, 0.22, 0.14, 5, 0xc0653a);
    }
  }

  humo(id, n) {
    const v = this.vistas.get(id);
    if (v && this.fxHumo) this.fxHumo.explode(n, v.pos.x, v.pos.y - 34);
  }

  zoom(z) { this.camMundo.setZoom(Phaser.Math.Clamp(z, 0.6, 2)); }

  // Clasifica cada objeto: HUD (depth ≥ 9000) lo dibuja solo la cámara fija; el resto, solo la del mundo.
  clasificar() {
    for (const o of this.children.list) {
      if (o._cam) continue;
      o._cam = true;
      if (o.depth >= 9000) this.camMundo.ignore(o); else this.camUI.ignore(o);
    }
    this._hijos = this.children.list.length;
  }

  // Brillo del horno: UN solo objeto con el filtro Glow de Phaser 4 (un filtro por zona costaba demasiado).
  // Dibuja un rombo por zona con su color térmico; el glow lo hace resplandecer.
  crearHalo() {
    this.halo = this.add.graphics().setDepth(-500);
    try {
      if (this.halo.enableFilters) this.halo.enableFilters();
      this.halo.filters && this.halo.filters.internal && this.halo.filters.internal.addGlow(0xffffff, 2, 0, 1, false, 3, 6);
    } catch (e) { /* sin filtros: queda el color térmico de las bocas */ }
    this.pintarHalo();
    this._vigilia = { t0: performance.now(), frames: 0, muestras: 0 };
  }

  // Control de 60 fps con el reloj real: si en dos mediciones seguidas (2,5 s) no hay 40 fps, se apaga el filtro del halo.
  vigilarFps() {
    const v = this._vigilia;
    if (!v || this.haloApagado || this.reloj.pausado) return;
    v.frames++;
    const dt = performance.now() - v.t0;
    if (dt < 2500) return;
    const fps = (v.frames * 1000) / dt;
    v.t0 = performance.now(); v.frames = 0;
    v.muestras = fps < 40 ? v.muestras + 1 : 0;
    if (v.muestras >= 2) {
      // Sin filtro: se recrea el halo como un gráfico plano de mezcla aditiva (sin pasadas extra de GPU)
      this.halo.destroy();
      this.halo = this.add.graphics().setDepth(-500).setBlendMode(Phaser.BlendModes.ADD);
      this.camUI.ignore(this.halo); this.halo._cam = true;
      this.haloApagado = true;
      this.pintarHalo();
    }
  }

  pintarHalo() {
    this.halo.clear();
    for (const p of POSICIONES.slice(0, 4)) {
      const c = this.zonas[p]._colorTermico;
      const { x, y } = this.zonas[p]._pos;
      this.halo.fillStyle(c, this.haloApagado ? 0.3 : 0.55);
      this.halo.fillPoints([{ x: x - 15, y: y + 4 }, { x: x - 4, y: y + 9 }, { x: x - 4, y: y - 9 }, { x: x - 15, y: y - 16 }], true);
    }
  }

  actualizarTemperaturas() {
    for (const p of POSICIONES.slice(0, 4)) {
      const t = this.temperatura[p];
      const objetivo = TEMPERATURA_ZONA[p] + (this.sim.vagonEn(p) ? 0.15 : -0.05);
      t.actual += (Phaser.Math.Clamp(objetivo, 0, 1) - t.actual) * 0.25;
      const cubeta = Math.round(t.actual * 10); // el color cambia en 10 escalones
      if (cubeta !== t.cubeta) {
        t.cubeta = cubeta;
        const vieja = this.zonas[p];
        const [x, y] = CELDA[p];
        this.zonas[p] = dibujarZonaHorno(this, x, y, cubeta / 10, vieja._pos);
        this.zonas[p]._pos = vieja._pos;
        this.zonas[p].setDepth(x + y - 0.3);
        vieja.destroy();
        this.pintarHalo();
        this.camUI.ignore(this.zonas[p]);
        this.zonas[p]._cam = true;
      }
    }
  }

  // ---- HUD de partida (GDD, sección 9) ----
  crearHUDPartida() {
    const f = (px, color = '#ffffff') => ({ fontFamily: 'monospace', fontSize: `${px}px`, color });
    // Arriba izquierda: reloj de simulación y turno
    this.txtReloj = this.add.text(8, 8, '', { ...f(14), backgroundColor: '#000000aa', padding: { x: 6, y: 3 } }).setDepth(9000);
    // Arriba centro: puntaje y meta
    this.txtPuntos = this.add.text(ANCHO / 2, 10, '', { ...f(20, '#ffd34a'), backgroundColor: '#000000aa', padding: { x: 8, y: 3 } }).setOrigin(0.5, 0).setDepth(9000);
    this.sim.on('puntos', () => this.pintarPuntos());
    this.pintarPuntos();
    // Botones táctiles equivalentes a las teclas: pausa, inspector, velocidad, sonido
    const boton = (x, texto, fn) => {
      const r = this.add.rectangle(x, 92, 56, 24, PALETA.metal, 0.85).setOrigin(0, 0.5).setDepth(9000).setInteractive({ useHandCursor: true });
      const t = this.add.text(x + 28, 92, texto, f(11)).setOrigin(0.5).setDepth(9001);
      r.on('pointerdown', fn);
      return t;
    };
    this.btnPausa = boton(8, 'P Pausa', () => this.gestor.pausa());
    boton(68, 'I Inspec', () => this.gestor.inspector());
    boton(128, '×1', () => this.gestor.velocidad(1));
    boton(188, '×2', () => this.gestor.velocidad(2));
    boton(248, '×4', () => this.gestor.velocidad(4));
    this.btnSonido = boton(308, 'Sonido', () => { this.sonido.alternar(); this.btnSonido.setText(this.sonido.silencio ? 'Mudo' : 'Sonido'); });
    // Botón de la línea de producción: apaga o enciende las máquinas desde la primera (molienda)
    this.btnLinea = boton(368, 'Lín. ON', () => this.sim.setLinea(!this.sim.autoIniciar));
    this.sim.on('linea', (d) => this.btnLinea.setText(d.activa ? 'Lín. ON' : 'Lín. OFF'));
    this.gestor.on('pausa', () => this.btnPausa.setText(this.reloj.pausado ? 'P Seguir' : 'P Pausa'));
    // Logros: aviso dorado al desbloquearlos
    this.sim.on('logro', (l) => {
      const t = this.add.text(ANCHO / 2, 70, `★ Logro: ${l.nombre}`, { ...f(16, '#1c1a1e'), backgroundColor: '#ffd34a', padding: { x: 10, y: 5 } }).setOrigin(0.5).setDepth(9500);
      this.tweens.add({ targets: t, y: 60, alpha: 0, delay: 2200, duration: 700, onComplete: () => t.destroy() });
    });
  }

  // ---- Fase 2: reloj discreto, estados de Markov en el mapa, indicador, contador del log y exportación ----
  crearFase2() {
    const f = (px, color = '#ffffff') => ({ fontFamily: 'monospace', fontSize: `${px}px`, color });
    // Reloj discreto: Phaser.Time.TimerEvent con delay = PASO_K_MS / velocidad que llama a sim.pasoMarkov()
    this.crearTimerK();
    // Insignias de Markov sobre los vagones (capa del mundo) y su color animado
    this.gMarkov = this.add.graphics().setDepth(5100);
    this.colorMk = new Map(); // id -> { estado, de, a, t0 }
    this.calor = this.add.graphics().setDepth(-800);
    this.verCalor = false;
    // Indicador de Markov del HUD: arriba a la izquierda, junto al reloj (clic: abre el panel)
    this.gInd = this.add.graphics().setDepth(9000);
    this.txtInd = this.add.text(34, 36, '', f(11)).setDepth(9001);
    this.add.zone(8, 34, 340, 22).setOrigin(0, 0).setDepth(9001).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.gestor.markov());
    // Segunda fila de botones táctiles (Fase 2)
    const boton = (x, texto, fn) => {
      const r = this.add.rectangle(x, 118, 64, 22, 0x3b4a66, 0.9).setOrigin(0, 0.5).setDepth(9000).setInteractive({ useHandCursor: true });
      const t = this.add.text(x + 32, 118, texto, f(10)).setOrigin(0.5).setDepth(9001);
      r.on('pointerdown', fn);
      return t;
    };
    boton(8, 'M Markov', () => this.gestor.markov());
    boton(76, 'L Log', () => this.gestor.log());
    boton(144, 'E Export', () => this.gestor.exportar());
    this.btnEnf = boton(212, 'F Enfr.', () => this.gestor.enfriamiento());
    boton(280, 'H Calor', () => this.gestor.calor());
    boton(348, '×8', () => this.gestor.velocidad(8));
    const pintarEnf = () => this.btnEnf.setText(this.sim.enfriamientoControlado ? 'F Enf.CTRL' : 'F Enfr.').setColor(this.sim.enfriamientoControlado ? '#7fd6ff' : '#ffffff');
    this.sim.on('enfriamiento', (d) => { pintarEnf(); this.alertar(d.activo ? '❄ Enfriamiento controlado: Enfriando = (.40, .58, .02)' : 'Enfriamiento normal: Enfriando = (.20, .72, .08)', '#2d6cb5dd'); });
    pintarEnf();
    // Contador del log (abajo a la derecha, junto a las alertas) y botón "Exportar Event Log"
    this.txtLog = this.add.text(ANCHO - 12, ALTO - 8, '', { ...f(11, '#cfd3d8'), backgroundColor: '#000000aa', padding: { x: 6, y: 3 } }).setOrigin(1, 1).setDepth(9000);
    this.gExp = this.add.graphics().setDepth(9000);
    this.estadoExp = 'reposo';
    this.txtExp = this.add.text(ANCHO - 12 - 150 + 30, ALTO - 50, 'Exportar Event Log', f(11)).setOrigin(0, 0.5).setDepth(9001);
    const zExp = this.add.zone(ANCHO - 162, ALTO - 63, 150, 26).setOrigin(0, 0).setDepth(9001).setInteractive({ useHandCursor: true });
    zExp.on('pointerover', () => { if (this.estadoExp !== 'descargando') this.estadoExp = 'encima'; this.pintarExp(); });
    zExp.on('pointerout', () => { if (this.estadoExp !== 'descargando') this.estadoExp = 'reposo'; this.pintarExp(); });
    zExp.on('pointerdown', () => this.gestor.exportar());
    this.pintarExp();
    // Menú de exportación (E): CSV, XES y "Solo casos cerrados"
    this.soloCerrados = true;
    this.menuExp = [];
    // Lista de los últimos 10 eventos (L)
    this.listaLog = this.add.text(ANCHO - 12, ALTO - 72, '', { ...f(9, '#e6e6e6'), backgroundColor: '#000000cc', padding: { x: 6, y: 4 }, lineSpacing: 1 }).setOrigin(1, 1).setDepth(9002).setVisible(false);
    this.sim.on('pasoMarkov', () => this.pulsoK());
    this.sim.on('markovPeligro', (d) => this.destello(d.id, COLOR_MARKOV[d.estado]));
    this.sim.on('clasificacion', (d) => { if (d.resultado === 'Conforme') { this.sonido.conforme(); const v = this.vistas.get(d.id); if (v && this.fxChispas) this.fxChispas.explode(14, v.pos.x, v.pos.y - 30); } });
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.dibujarCalor() });
  }

  crearTimerK() {
    if (this.timerK) this.timerK.remove();
    this.timerK = this.time.addEvent({
      delay: PASO_K_MS / this.reloj.velocidad, loop: true,
      callback: () => { if (!this.reloj.pausado && !this.sim.terminado && !this.sim.bloqueada) this.sim.pasoMarkov(); },
    });
  }

  pulsoK() {
    if (!this.txtReloj) return;
    this.tweens.add({ targets: this.txtReloj, scale: { from: 1.08, to: 1 }, duration: 250 });
  }

  // Destello breve (glow) sobre el vagón cuando entra en un estado peligroso, con temblor leve de cámara.
  destello(id, color) {
    const v = this.vistas.get(id);
    if (!v) return;
    const c = this.add.circle(v.pos.x, v.pos.y - 20, 18, color, 0.6).setDepth(5200).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: c, scale: 2.6, alpha: 0, duration: 500, onComplete: () => c.destroy() });
    this.cameras.main.shake(160, 0.004);
  }

  pintarExp() {
    this.gExp.clear();
    dibujarBotonExportar(this.gExp, ANCHO - 162, ALTO - 63, this.estadoExp);
  }

  alternarMenuExportar() {
    if (this.menuExp.length) { this.menuExp.forEach((o) => o.destroy()); this.menuExp = []; return; }
    const f = { fontFamily: 'monospace', fontSize: '11px', color: '#ffffff', padding: { x: 8, y: 4 } };
    const add = (x, y, texto, fn, bg = '#3b7dd8') => {
      const t = this.add.text(x, y, texto, { ...f, backgroundColor: bg }).setOrigin(1, 1).setDepth(9500).setInteractive({ useHandCursor: true });
      t.on('pointerdown', fn); this.menuExp.push(t); return t;
    };
    add(ANCHO - 170, ALTO - 38, 'CSV', () => this.exportar('csv'));
    add(ANCHO - 218, ALTO - 38, 'XES', () => this.exportar('xes'));
    const chk = add(ANCHO - 170, ALTO - 64, '', () => { this.soloCerrados = !this.soloCerrados; pintar(); }, '#4a5260');
    const pintar = () => chk.setText(`${this.soloCerrados ? '☑' : '☐'} Solo casos cerrados`);
    pintar();
  }

  exportar(formato) {
    const r = this.registrador, sim = this.sim;
    const contenido = formato === 'csv' ? exportarCSV(r.filas({ soloCerrados: this.soloCerrados })) : exportarXES(r, { soloCerrados: this.soloCerrados });
    descargar(nombreArchivo(sim.semillaMarkov, formato, `_turno${this.turno}`), contenido, formato === 'csv' ? 'text/csv;charset=utf-8' : 'application/xml');
    sim.exportado(r.contadores.cerrados);
    this.sonido.exportar();
    this.estadoExp = 'descargando'; this.pintarExp(); this.txtExp.setText('Descargando…');
    this.time.delayedCall(900, () => { this.estadoExp = 'reposo'; this.pintarExp(); this.txtExp.setText('Exportar Event Log'); });
    this.alertar(`⬇ Event Log ${formato.toUpperCase()}: ${r.casosExportables(this.soloCerrados).length} casos`, '#2e7d4fdd');
    this.alternarMenuExportar();
  }

  // Mapa de calor (H): espera acumulada antes de cada actividad, calculada desde el registrador, sobre la zona donde se espera.
  dibujarCalor() {
    const g = this.calor; g.clear();
    if (!this.verCalor) return;
    const e = this.registrador.esperaPorActividad();
    const zona = { R2: e.Entrar_Z1 || 0, Z1: e.Cocer || 0, Z3: e.Enfriar || 0, Z4: e.Salir_horno || 0, R1: e.Descargar || 0 };
    const max = Math.max(1, ...Object.values(zona));
    for (const [pos, val] of Object.entries(zona)) {
      const [cx, cy] = CELDA[pos];
      const p = aPantalla(cx, cy);
      const x = p.x + ORIGEN.x, y = p.y + ORIGEN.y, f = val / max;
      g.fillStyle(mezclar(0xffffff, 0xd64545, f), 0.25 + 0.55 * f);
      g.fillPoints([{ x, y: y - 16 }, { x: x + 32, y }, { x, y: y + 16 }, { x: x - 32, y }], true);
    }
  }

  // Cada cuadro: insignias de Markov (con tween de color de 300 ms y etiqueta flotante al cambiar), indicador y contador.
  actualizarFase2() {
    const g = this.gMarkov; g.clear();
    const fase = this.time.now / 1000;
    for (const v of this.sim.vagones) {
      const vista = this.vistas.get(v.id);
      const c = v.cadena;
      if (!vista || !c) { this.colorMk.delete(v.id); continue; }
      let st = this.colorMk.get(v.id);
      if (!st || st.estado !== c.estado) {
        const de = st ? st.actual : COLOR_MARKOV[c.estado];
        st = { estado: c.estado, de, a: COLOR_MARKOV[c.estado], t0: this.time.now, actual: de };
        this.colorMk.set(v.id, st);
        this.etiquetaFlotante(vista, c.estado);
      }
      const f = Math.min(1, (this.time.now - st.t0) / 300);
      st.actual = mezclar(st.de, st.a, f);
      const riesgo = this.sim.riesgoVagon(v.id) >= UMBRAL_RIESGO;
      dibujarInsigniaMarkov(g, vista.pos.x + 22, vista.pos.y - 46, c.estado, { color: st.actual, pendiente: c.pendiente !== null, riesgo, fase });
    }
    // indicador: el vagón con mayor riesgo en 3 pasos
    const m = this.sim.vagonMasRiesgoso();
    const aviso = !!m && m.riesgo >= UMBRAL_RIESGO;
    if (aviso && !this._avisoPrevio) this.sonido.riesgo();
    this._avisoPrevio = aviso;
    this.gInd.clear();
    dibujarIndicadorMarkov(this.gInd, 8, 34, m && m.estado, aviso, fase);
    this.txtInd.setText(m ? `Markov ${m.id}: ${m.estado}${m.pendiente ? '▶' : ''} · riesgo(3) ${(m.riesgo * 100).toFixed(0)} %${aviso ? ' ⚠' : ''}` : 'Markov: sin cargas en el horno');
    this.txtInd.setColor(aviso ? '#ffd34a' : '#ffffff');
    const k = this.registrador.contadores;
    this.txtLog.setText(`Casos: ${k.abiertos} abiertos / ${k.cerrados} cerrados · Eventos: ${k.eventos}`);
    if (this.listaLog.visible) {
      const filas = this.registrador.ultimos(10);
      this.listaLog.setText(['ÚLTIMOS EVENTOS DEL LOG (L)', ...filas.map((r) => `${r.Case_ID} ${r.Activity.padEnd(19)} ${r.Timestamp_Inicio.slice(11, 19)}→${(r.Timestamp_Fin || '…').slice(11, 19)} ${r.Resource_ID.padEnd(8)} ${r.Markov_State}`)].join('\n'));
    }
  }

  etiquetaFlotante(vista, estado) {
    const t = this.add.text(vista.pos.x + 22, vista.pos.y - 60, estado, { fontFamily: 'monospace', fontSize: '10px', color: '#ffffff', backgroundColor: '#' + COLOR_MARKOV[estado].toString(16).padStart(6, '0') + 'cc', padding: { x: 3, y: 1 } }).setOrigin(0.5).setDepth(5300);
    this.tweens.add({ targets: t, y: t.y - 18, alpha: 0, delay: 500, duration: 700, onComplete: () => t.destroy() });
  }

  abrirPanel(id = null) {
    if (this.scene.isActive('PanelMarkov')) { this.scene.stop('PanelMarkov'); return; }
    this.scene.launch('PanelMarkov', { id: id || this.hoverId || null }); // en paralelo: no pausa la simulación
  }

  pintarPuntos() {
    this.txtPuntos.setText(`${this.sim.puntos} / ${this.sim.meta} pts`);
  }

  conectarSonido() {
    const s = this.sonido, sim = this.sim;
    sim.on('ficha', () => s.avance());
    sim.on('transicionBloqueada', () => s.bloqueado());
    sim.on('intentoBloqueado', () => s.bloqueado());
    sim.on('produccion', () => s.produccion());
    sim.on('lote', () => s.lote());
    sim.on('alerta', (a) => (a.tipo === 'quebrado' ? s.quebrado() : s.falla()));
    sim.on('logro', () => s.logro());
    sim.on('deadlock', () => s.deadlock());
    this.input.on('pointerdown', () => s.clic());
  }

  // Fin del turno: pasa a la pantalla de resultados con los datos del turno.
  alTerminarTurno(d) {
    this.reloj.pausar();
    if (d.turno === TURNOS && d.exito) this.sonido.victoria();
    this.camMundo.fadeOut(500, 28, 26, 30);
    // transición wipe hacia Resultados (la dibuja la cámara del HUD)
    const wipe = this.add.rectangle(0, 0, ANCHO, ALTO, 0x1c1a1e).setOrigin(0, 0).setDepth(20000).setScale(0, 1);
    this.camMundo.ignore(wipe); wipe._cam = true;
    this.tweens.add({ targets: wipe, scaleX: 1, duration: 500, ease: 'Cubic.easeIn' });
    this.time.delayedCall(600, () => {
      this.cerrarSuperpuestas();
      this.scene.start('Resultados', d);
    });
  }


  // Patio: el vagón nuevo espera aquí. Clic = t_agregar_vagon (el supervisor puede impedirlo).
  crearPatio() {
    const p = aPantalla(CELDA_PATIO[0], CELDA_PATIO[1]);
    this.patioPos = { x: p.x + ORIGEN.x, y: p.y + ORIGEN.y };
    this.patio = dibujarVagon(this, CELDA_PATIO[0], CELDA_PATIO[1], 'Crudo', this.patioPos);
    this.patioTxt = this.add.text(this.patioPos.x, this.patioPos.y + 26, 'Patio: vagón nuevo\n(clic = t_agregar_vagon)', { fontFamily: 'monospace', fontSize: '10px', color: '#cfd3d8', align: 'center' }).setOrigin(0.5, 0).setDepth(900);
    this.patioZona = this.add.zone(this.patioPos.x, this.patioPos.y - 18, 62, 70).setInteractive({ useHandCursor: true });
    this.patioZona.on('pointerdown', () => this.gestor.solicitarTransicion('t_agregar_vagon'));
  }

  alFicha(f) {
    if (f.nuevo) {
      const v = this.sim.entidad(f.id);
      this.vistas.set(f.id, new VistaEntidad(this, v, CELDA.R1, ORIGEN, dibujarVagon, this.gestor));
      this.patio.setVisible(false); this.patioTxt.setVisible(false); this.patioZona.disableInteractive();
    } else {
      this.vistas.get(f.id).moverA(CELDA[f.a]);
    }
    this.dibujarMarcas();
  }

  // Tokens "Libre" (anillo verde) y conflicto (anillo naranja sobre R1) + marcado por posición en el panel izquierdo.
  dibujarMarcas() {
    const g = this.marcas; g.clear();
    const red = this.sim.red;
    const conflicto = red.conflictos().length > 0;
    const lineas = ['RED DE PETRI  ' + (this.sim.supervisorActivo ? '(N2: con Cupo)' : '(N1: sin prevención)')];
    for (const pos of POSICIONES) {
      const v = red.M[red.indiceP(`Vagon_${pos}`)], l = red.M[red.indiceP(`Libre_${pos}`)];
      const [cx, cy] = CELDA[pos];
      const p = aPantalla(cx, cy);
      const x = p.x + ORIGEN.x, y = p.y + ORIGEN.y;
      const color = l ? 0x2e9e5b : 0x555555;
      g.lineStyle(2, conflicto && pos === 'R1' ? 0xff9a2e : color, l || (conflicto && pos === 'R1') ? 0.95 : 0.5);
      g.strokePoints([{ x, y: y - 16 }, { x: x + 32, y }, { x, y: y + 16 }, { x: x - 32, y }], true);
      lineas.push(`${pos}  Vagon ${v}/1  Libre ${l}/1`);
    }
    if (red.indiceP) lineas.push(`Vagon_nuevo ${red.M[red.indiceP('Vagon_nuevo')]}/1` + (this.sim.supervisorActivo ? `  Cupo ${red.M[red.indiceP('Cupo')]}/1` : ''));
    if (conflicto) lineas.push('⚠ Conflicto en Libre_R1:\n  avanzar Z4 o agregar vagón');
    this.panelRed.setText(lineas.join('\n'));
  }

  mostrarDeadlock(d) {
    const o = (this.overlayDeadlock = []);
    const add = (x) => { o.push(x); return x; };
    add(this.add.rectangle(ANCHO / 2, ALTO / 2, 640, 300, 0x2a1416, 0.97).setStrokeStyle(2, 0xd64545).setDepth(11000));
    const marcado = Object.entries(d.marcado).map(([k, v]) => `${k}=${v}`).join('  ');
    add(this.add.text(ANCHO / 2, ALTO / 2 - 125, 'DEADLOCK: ningún vagón puede avanzar', { fontFamily: 'monospace', fontSize: '20px', color: '#ff7a7a' }).setOrigin(0.5).setDepth(11001));
    add(this.add.text(ANCHO / 2, ALTO / 2 - 5, `Marcado muerto: ${marcado}\n\nSecuencia que lo causó:\n${d.secuencia.join(' → ')}\n\nRegla de prevención: lugar monitor Cupo\n(vagones en el circuito ≤ posiciones − 1 = 5).\nActiva el supervisor [M] y no agregues el sexto vagón.`, { fontFamily: 'monospace', fontSize: '11px', color: '#ffffff', align: 'center', wordWrap: { width: 600 }, lineSpacing: 1 }).setOrigin(0.5).setDepth(11001));
    const boton = (x, texto, color, fn) => {
      add(this.add.rectangle(x, ALTO / 2 + 118, 270, 32, color).setDepth(11001).setInteractive({ useHandCursor: true }).on('pointerdown', fn));
      add(this.add.text(x, ALTO / 2 + 118, texto, { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff' }).setOrigin(0.5).setDepth(11002));
    };
    boton(ANCHO / 2 - 140, 'Reintentar (último marcado verde)', 0x6b7480, () => this.sim.reintentar(false));
    boton(ANCHO / 2 + 140, 'Reintentar con supervisor activo', 0x2e9e5b, () => this.sim.reintentar(true));
    this.cameras.main.shake(400, 0.01);
  }

  // Tras reintentar: las vistas vuelven a las posiciones del marcado verde guardado.
  alReintento() {
    (this.overlayDeadlock || []).forEach((x) => x.destroy());
    this.overlayDeadlock = [];
    for (const [id, v] of [...this.vistas]) {
      const ent = this.sim.entidad(id);
      if (!ent) { v.destruir(); this.vistas.delete(id); }
    }
    for (const v of this.sim.vagones) this.vistas.get(v.id)?.colocar(CELDA[this.sim.posicion.get(v.id)]);
    if (this.sim.red.M[this.sim.red.indiceP('Vagon_nuevo')]) { this.patio.setVisible(true); this.patioTxt.setVisible(true); this.patioZona.setInteractive({ useHandCursor: true }); }
    this.dibujarMarcas();
  }

  // Alerta breve abajo a la derecha (la zona de alertas del GDD se completa en el paso del HUD de partida).
  alertar(texto, fondo = '#8a2b2bdd') {
    const t = this.add.text(ANCHO - 12, ALTO - 72 - (this.alertas.length * 20), texto, { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff', backgroundColor: fondo, padding: { x: 6, y: 3 } })
      .setOrigin(1, 1).setDepth(9000);
    this.alertas.push(t);
    this.tweens.add({ targets: t, alpha: 0, delay: 3500, duration: 800, onComplete: () => { this.alertas = this.alertas.filter((x) => x !== t); t.destroy(); } });
  }

  // Letreros de las estaciones: un cartel blanco sobre cada zona del circuito, con ícono y nombre
  // (precalentar, cocer, enfriar, descargar). Cocción es un solo cartel para Z2 y Z3.
  crearLetreros() {
    const L = [
      { zonas: ['Z1'], icono: '🌡️', texto: 'PRECALENTAR', color: 0xc4571a },
      { zonas: ['Z2', 'Z3'], icono: '🔥', texto: 'COCCIÓN', color: 0xb3261e },
      { zonas: ['Z4'], icono: '❄️', texto: 'ENFRIAR', color: 0x2d6cb5 },
      { zonas: ['R1'], icono: '📦', texto: 'DESCARGAR', color: 0x4a7a3a },
    ];
    for (const l of L) {
      const ps = l.zonas.map((z) => { const q = aPantalla(CELDA[z][0], CELDA[z][1]); return { x: q.x + ORIGEN.x, y: q.y + ORIGEN.y }; });
      const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
      const horno = l.zonas[0] !== 'R1';
      // Z1 a Z4: encima del ícono del vagón. R1: abajo a la izquierda (arriba de R1 se vería como si fuera del horno).
      const bx = horno ? cx : cx - 44, by = horno ? cy - 63 : cy + 22;
      const depth = horno ? 8.95 : 10.95;
      // El texto se dibuja a mayor resolución para que siga nítido al acercar con la rueda del mouse
      const t = this.add.text(bx + 6, by + 1, l.texto, { fontFamily: 'monospace', fontSize: '7px', fontStyle: 'bold', color: '#23272e' }).setOrigin(0.5).setDepth(depth + 0.1).setResolution(4);
      const ic = this.add.text(bx - t.width / 2 - 4, by + 1, l.icono, { fontFamily: 'sans-serif', fontSize: '8px' }).setOrigin(0.5).setDepth(depth + 0.1).setResolution(4);
      const w = Math.round(t.width + 20), h = 14;
      t.setX(bx + 6);
      ic.setX(bx - w / 2 + 9);
      const g = this.add.graphics().setDepth(depth);
      g.lineStyle(2, 0x9aa3ad, 1);
      const piso = horno ? cy - 28 : by + 30;
      for (const dx of [-(w / 2 - 5), w / 2 - 5]) g.lineBetween(bx + dx, by + h / 2, bx + dx, piso);
      g.fillStyle(0xf4f4f2, 1); g.fillRoundedRect(bx - w / 2, by - h / 2, w, h, 4);
      g.lineStyle(1.5, 0x3a3f47, 1); g.strokeRoundedRect(bx - w / 2, by - h / 2, w, h, 4);
      g.fillStyle(l.color, 1); g.fillRoundedRect(bx - w / 2, by - h / 2, 3, h, { tl: 4, bl: 4, tr: 0, br: 0 });
    }
  }

  // Clic rápido: sobre un vagón hace la acción que toca (P, C, E, D) o lo avanza; sobre una máquina en Falla la repara.
  // Clic derecho o Mayús+clic abren el HUD (necesario para reparar un vagón quebrado).
  clicRapido(id) {
    const e = this.sim.entidad(id);
    if (!e) return;
    let r = null;
    if (e.tipo === 'maquina') {
      if (e.automata.estado !== 'Falla') return this.abrirHUD(id);
      r = this.sim.solicitar(id, 'reparar');
    } else {
      const a = this.sim.accionSiguiente(id);
      if (a.tipo === 'hud') return this.abrirHUD(id);
      if (a.tipo === 'espera') return this.alertar(`⏳ ${a.razon}`, '#6b5a1add');
      r = a.tipo === 'evento' ? this.sim.solicitar(id, a.evento) : this.sim.solicitarTransicion(a.transicion);
    }
    if (r && !r.ok && !r.motivo && !r.bloqueado) this.alertar(`✕ ${r.razon}`); // los bloqueos de la red ya se avisan solos
  }

  // Pista de la acción del clic (P, C, E, D; ▶ si avanza; ⏳ si está cociendo). Solo aparece sobre el vagón bajo el cursor.
  pintarPistas() {
    this.pistas = this.pistas || new Map();
    for (const v of this.sim.vagones) {
      let t = this.pistas.get(v.id);
      if (!t) {
        t = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '11px', color: '#ffffff', backgroundColor: '#000000aa', padding: { x: 4, y: 1 } }).setOrigin(0.5).setDepth(5500);
        this.pistas.set(v.id, t);
      }
      const vista = this.vistas.get(v.id), a = this.sim.accionSiguiente(v.id);
      if (!vista || !a) continue;
      t.setVisible(this.hoverId === v.id).setText(a.etiqueta).setPosition(vista.pos.x, vista.pos.y + 18);
    }
  }

  abrirHUD(id) {
    if (this.scene.isActive('HUDMaquina')) this.scene.stop('HUDMaquina');
    this.scene.launch('HUDMaquina', { id }); // en paralelo: no pausa la simulación
  }

  abrirInspector() {
    if (this.scene.isActive('Inspector')) { this.cerrarSuperpuestas(); return; }
    this.reloj.pausar(); // el inspector pausa la simulación
    this.scene.launch('Inspector');
  }

  cerrarSuperpuestas() {
    const habiaInspector = this.scene.isActive('Inspector');
    if (this.scene.isActive('PanelMarkov')) this.scene.stop('PanelMarkov');
    if (this.scene.isActive('HUDMaquina')) this.scene.stop('HUDMaquina');
    if (habiaInspector) { this.scene.stop('Inspector'); this.reloj.reanudar(); }
  }

  update(tiempo, delta) {
    // La única lógica de simulación: avanzar el reloj.
    this.sim.avanzar((delta / 1000) * this.reloj.velocidad);
    const pausaManual = this.reloj.pausado && !this.sim.terminado && !this.sim.bloqueada && !this.scene.isActive('Inspector');
    mostrarControlPantalla(pausaManual ? 'pausa' : null);
    this.vigilarFps();
    this.animarMaquinas();
    this.pintarPistas();
    this.clasificar(); // objetos nuevos (p. ej. los gráficos que se redibujan) se asignan a su cámara en cada cuadro
    this.txtReloj.setText(`T${this.turno}/${TURNOS} · ${Math.min(180, this.reloj.ahora).toFixed(0)}/180 s · k = ${this.sim.k} · ×${this.reloj.velocidad}${this.reloj.pausado ? ' · PAUSA' : ''}`);
    this.actualizarFase2();
    // Con el HUD de una entidad abierto (panel a la derecha) el puntaje se corre a la izquierda y el radar se oculta
    const hud = this.scene.isActive('HUDMaquina');
    this.txtPuntos.setX(hud ? 380 : ANCHO / 2);
    this.radar.g.setVisible(!hud); this.txtRadar.setVisible(!hud);
    if (this.info.visible) {
      this.info.setText(`fps ${Math.round(this.game.loop.actualFps)}  ·  t = ${this.reloj.ahora.toFixed(1)} s  ·  x${this.reloj.velocidad}${this.reloj.pausado ? '  ·  PAUSA' : ''}`);
    }
  }
}

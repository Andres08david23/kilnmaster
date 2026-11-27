// Constantes del GDD (docs/GDD.md). Ningún otro archivo escribe estos números a mano.
export const ANCHO = 960;
export const ALTO = 540;
export const TILE_W = 64;
export const TILE_H = 32;
export const COLUMNAS = 8; // tamaño de la planta en celdas
export const FILAS = 8;
export const VELOCIDADES = [1, 2, 4, 8]; // velocidades de simulación (teclas 1, 2, 4 y 8; la 8 es de la Fase 2)
export const SEMILLA = 20260101; // semilla del generador aleatorio: partidas reproducibles
export const DURACION_TURNO = 180; // segundos de simulación por turno (GDD, sección 7)
export const TURNOS = 3;
export const METAS = { 1: 400, 2: 700, 3: 1000 }; // meta de puntos por turno (GDD, sección 7)

// ---- Fase 2 (docs/modelo/markov.md y docs/log.md) ----
export const PASO_K_MS = 5000; // duración del paso k en ms de simulación (1 paso = 30 s de horno)
export const ESCALA_TIEMPO = 6; // 1 s de simulación = 6 s de planta (así 5 s de juego = 30 s de horno)
export const SEMILLA_MARKOV = 20260101; // semilla del generador de la cadena de Markov
export const FECHA_BASE_LOG = '2026-01-01T06:00:00Z'; // fecha base de las marcas de tiempo del Event Log
export const UMBRAL_RIESGO = 0.25; // P(Fisurado ∪ Sobrecocido en 3 pasos) que hace parpadear el indicador de Markov
export const TIEMPO_CARGA = 2; // s de simulación que tarda el operario en cargar un vagón en R2
export const TIEMPO_CLASIFICAR = 2; // s de simulación para clasificar los ladrillos en R1
export const TIEMPO_REPARACION_AUTO = 6; // s que tarda la política automática (modo rápido) en reparar un vagón
export const CASOS_LOG = 300; // casos cerrados del modo rápido "Generar log"
export const PROYECTO = 'kilnmaster';

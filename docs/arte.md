# Guía de estilo: KilnMaster 2.5D

Todo el arte se dibuja en código con Phaser 4 (sin archivos de imagen), en `src/arte/`. La hoja de arte es `hoja-arte.html`: se abre con `npm run dev` en la dirección `http://localhost:5173/hoja-arte.html`; las teclas 1 a 5 cambian de panel.

## 1. Pantalla y rejilla
- Juego de 960×540 px con escala FIT.
- Rejilla isométrica 2:1 con celdas de 64×32 px. Pantalla: `x = (celdaX − celdaY) · 32`, `y = (celdaX + celdaY) · 16 − z · 32`.
- Orden de profundidad por (x + y): el objeto más cercano tapa al lejano.
- Luz desde arriba a la izquierda: cara izquierda clara (×0,95), tapa más clara (×1,18) y cara derecha oscura (×0,78).

## 2. Paleta (14 colores)
| Uso | Nombre | Hex |
|---|---|---|
| Estado | operación | #2e9e5b |
| Estado | espera | #e0b21b |
| Estado | fallo | #d64545 |
| Estado | mantenimiento | #3b7dd8 |
| Térmico | precalentado | #f29b3d |
| Térmico | cocido | #ff5a1f |
| Escenario | suelo | #6b5b4d (la celda alterna es el mismo color ×1,1) |
| Escenario | muro | #8a4b3a |
| Escenario | riel | #3a3f47 |
| Escenario | metal | #7d8794 |
| Token | vagón (caja) | #b86b3c |
| Token | posición libre (rombo hueco) | #7fd6a0 |
| Token | vagón nuevo (caja con flecha) | #f2d16b |
| Token | cupo (rayo) | #6aa9ff |

Interfaz: fondo #1c1a1e, panel de HUD #231f26, texto #f1ece4, evento deshabilitado en #d64545.

## 3. Estados del autómata: color e ícono
**Vagón** (docs/modelo/automatas.md)
| Estado | Color | Ícono |
|---|---|---|
| Crudo | #e0b21b | ladrillo |
| Precalentado | #f29b3d | 1 llama |
| Cocido | #ff5a1f | 2 llamas |
| Enfriado | #3b7dd8 | copo |
| Quebrado | #d64545 | X |

**Máquinas simples** (Molienda, Extrusora, Cortadora)
| Estado | Color | Ícono |
|---|---|---|
| Lista | #e0b21b | pausa |
| Operando | #2e9e5b | engranaje |
| Falla | #d64545 | X |

La máquina muestra además una luz del color del estado y el ícono sobre ella.

## 4. Tokens (docs/modelo/petri.md)
| Lugar | Forma | Color |
|---|---|---|
| Vagon_X | caja con 2 ruedas | #b86b3c |
| Libre_X | rombo hueco | #7fd6a0 |
| Vagon_nuevo | caja con flecha | #f2d16b |
| Cupo | rayo | #6aa9ff |

Se dibujan a tamaño real (escala 1) y agrupados de 1, de 5 y de k unidades.

## 5. Horno túnel
Cada zona Z1 a Z4 tiene una temperatura de 0 a 1 y su boca se colorea con la rampa: gris (0) → ladrillo (0,25) → naranja rojizo (0,5) → naranja (0,75) → amarillo (1). En la fase de pulido se añade bloom y gradación de color.

## 6. HUD
- **HUD de máquina:** escena superpuesta con el grafo del autómata (clase `GrafoAutomata`): nodos circulares, flechas con el código del evento, flecha de entrada del estado inicial, doble círculo en los marcados, estado actual iluminado y eventos deshabilitados en rojo.
- **Radar del Árbol de Cobertura:** esquina superior derecha: verde, amarillo parpadeante o rojo.
- **HUD de partida:** reloj y turno arriba a la izquierda, puntaje arriba al centro, radar arriba a la derecha, tokens por lugar abajo a la izquierda y alertas abajo a la derecha.

## 7. Efectos de Phaser 4 (fase de pulido)
Glow en la máquina seleccionada y en el estado actual del HUD; bloom en eventos críticos (fallo, deadlock); partículas en el humo del horno; temblor de cámara al fallar; destello al ganar un logro.

## 8. Recursos creados
| Recurso | Archivo o función | Tamaño (px) | Estados o variantes |
|---|---|---|---|
| Vagón | `dibujarVagon` (maquinas.js) | ~70×40 | 5 (uno por estado) |
| Molienda | `dibujarMolienda` | ~60×70 | 3 |
| Extrusora | `dibujarExtrusora` | ~65×60 | 3 |
| Cortadora | `dibujarCortadora` | ~60×65 | 3 |
| Zona del horno | `dibujarZonaHorno` | ~64×60 | temperatura continua 0 a 1 |
| Tokens | `dibujarToken` (iconos.js) | ~18×12 | 4 tipos |
| Suelo, muros y riel | `dibujarSuelo`, `dibujarMuro`, `dibujarRiel` (planta.js) | 64×32 | 2 tonos de suelo |
| HUD de máquina | `GrafoAutomata` (hudAutomata.js) | 520×320 | según autómata |
| Radar | `dibujarRadar`, `Radar` (radar.js) | 64×64 | 3 colores |

---

## 9. Fase 2: estados de Markov y panel analítico
Funciones en `src/arte/markovArte.js` y hoja `hoja-arte-fase2.html` (`src/arte/hojaArteFase2.js`; se abre con `npx vite` → `/hoja-arte-fase2.html`). Todo se dibuja en código, legible a 960 × 540.

### 9.1 Escala de color de los estados (de menor a mayor riesgo en 3 pasos)
| Orden | Estado | Color | Ícono | Riesgo (3 pasos) |
|---|---|---|---|---|
| 1 | Conforme | #2e9e5b verde | ✓ | absorbente bueno |
| 2 | Enfriando | #3b7dd8 azul | copo | 0,099 |
| 3 | Cociendo | #ff7a1a naranja | llama doble | 0,207 |
| 4 | Precalentando | #f2b84b ámbar | llama | 0,240 |
| 5 | Sobrecocido | #a0522d siena quemado | carbón | absorbente malo |
| 6 | Fisurado | #d64545 rojo | grieta | absorbente malo |

**Insignia sobre el vagón** (`dibujarInsigniaMarkov`): círculo de 9 px con el color y el ícono del estado, arriba a la derecha del vagón. Lleva un anillo blanco pulsante si el avance está pendiente y un borde amarillo #ffd34a parpadeante si el riesgo en 3 pasos ≥ 25 %. Al cambiar de estado, el color pasa del anterior al nuevo con un tween de 300 ms y aparece una etiqueta flotante con el nombre del estado.

### 9.2 Panel analítico (640 × 400)
- Fondo #1f1c22, borde #5a5560, texto #f1ece4, texto tenue #9aa3ad, resalte #ffd34a.
- **Mapa de calor de P** (`dibujarMapaCalor`): de blanco (0) a rojo #c0392b (1), con los valores a dos decimales (cero = ·). La fila del estado actual lleva un marco amarillo.
- **Barras de π^(n)** (`dibujarBarras`): una barra por estado con su color, escala fija de 0 a 1 con líneas en 0,25, valor escrito encima y deslizador de n de 0 a 10. Las barras se animan durante 300 ms al cambiar n.
- **B teórico contra lo observado**: barra de color (teoría) y barra blanca con borde del color (partida).
- **Tabla de clasificación**: cada estado escrito en su color, con su clase, tipo y periodo.

### 9.3 HUD
- **Indicador de Markov** (`dibujarIndicadorMarkov`, 340 × 22): fondo negro al 67 %, insignia del estado y texto blanco. Con aviso, el borde y el texto se ponen amarillos y parpadean.
- **Contador del log**: texto #cfd3d8 sobre negro al 67 %, abajo a la derecha.
- **Botón "Exportar Event Log"** (`dibujarBotonExportar`, 150 × 26): reposo #3b7dd8, encima #5b9bf0 con borde blanco, descargando #2e9e5b. Lleva una flecha de descarga dibujada.
- **Mapa de calor de esperas (H)**: rombos sobre R2, Z1, Z3, Z4 y R1, de blanco a rojo según la espera acumulada (desde el registrador).

### 9.4 Efectos (pulido)
Destello aditivo y temblor leve de cámara cuando una carga entra en Fisurado o Sobrecocido; chispas cuando una carga sale Conforme; barras animadas en el panel; pulso del contador k en cada paso; transición *wipe* al pasar a Resultados.

### 9.5 Recursos creados en la Fase 2
| Recurso | Archivo o función | Tamaño (px) | Estados o variantes |
|---|---|---|---|
| Entidad estocástica: carga del vagón | `dibujarInsigniaMarkov` + `dibujarVagon` | insignia Ø 18 (vagón ~70×40) | 6 estados + pendiente + aviso |
| Íconos de estado | `iconoMarkov` | ~10×10 | 6 |
| Mapa de calor de P | `dibujarMapaCalor` | 6×6 celdas de 40–62 × 24–34 | resaltado de fila, con o sin conteos n_ij |
| Barras de π^(n) y de B contra frecuencias | `dibujarBarras` | ~270–330 × 100–170 | simple o doble (teoría/observado) |
| Indicador de Markov y contador del log | `dibujarIndicadorMarkov`, texto del HUD | 340×22 | normal / aviso parpadeante |
| Botón de exportación | `dibujarBotonExportar` | 150×26 | reposo / encima / descargando |

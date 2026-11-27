# Modelo estocástico: Cadena de Markov del estado térmico del vagón (Fase 2)

> Fuente: ficha D.5 del Anexo D y `analisis/resultados_python.json` (generado con `python analisis/markov_validacion.py`).
> Los números de este documento son los de Python; `test/markov.test.js` comprueba que el núcleo JavaScript da los mismos (tolerancia 1e-6).

## 1. Estados y efecto en el juego
| i | Estado | Tipo | Significado en el juego | Efecto |
|---|---|---|---|---|
| 0 | Precalentando | transitorio | La carga se calienta en Z1 | Insignia ámbar; la Zona_1 está ocupada |
| 1 | Cociendo | transitorio | La carga se cuece en Z2 y Z3 | Insignia naranja |
| 2 | Enfriando | transitorio | La carga se enfría en Z4 | Insignia azul |
| 3 | Conforme | absorbente | Ladrillos buenos | +15 puntos al clasificar |
| 4 | Fisurado | absorbente | Choque térmico | Evento no controlable `fisurar` (F): el autómata del vagón pasa a **Quebrado** por δ |
| 5 | Sobrecocido | absorbente | Exceso de cocción | Evento no controlable `sobrecocer` (S): el vagón pasa a **Quebrado** por δ |

## 2. Paso k, distribución inicial y semilla
- **1 paso k = 30 s de permanencia en el horno = 5 s de simulación del juego** (`PASO_K_MS = 5000`, `ESCALA_TIEMPO = 6`).
- π^(0) = (1, 0, 0, 0, 0, 0): toda carga empieza en Precalentando cuando el jugador ejecuta P en Z1.
- Semilla de la cadena: `SEMILLA_MARKOV = 20260101` (`src/config.js`). Generador: mulberry32 de `src/sed/aleatorio.js`. No hay `Math.random()` en `src/` (lo comprueba una prueba).

## 3. Matriz de transición P
| De \ A | Precalentando | Cociendo | Enfriando | Conforme | Fisurado | Sobrecocido | Justificación de la fila |
|---|---|---|---|---|---|---|---|
| Precalentando | 0,30 | 0,62 | 0 | 0 | 0,08 | 0 | El 30 % de las cargas necesita otro paso de 30 s; el 8 % sufre choque térmico al entrar en caliente (ficha D.5) |
| Cociendo | 0 | 0,25 | 0,65 | 0 | 0,04 | 0,06 | Un 25 % sigue cociendo; 6 % se pasa de cocción y 4 % se fisura (ficha D.5) |
| Enfriando | 0 | 0 | 0,20 | 0,72 | 0,08 | 0 | El enfriamiento rápido fisura el 8 % (ficha D.5) |
| Conforme | 0 | 0 | 0 | 1 | 0 | 0 | Absorbente |
| Fisurado | 0 | 0 | 0 | 0 | 1 | 0 | Absorbente |
| Sobrecocido | 0 | 0 | 0 | 0 | 0 | 1 | Absorbente |

Todas las filas suman 1 y no hay valores negativos (`CadenaMarkov.validar`).

**Decisión del jugador, enfriamiento controlado (tecla F):** solo cambia la fila Enfriando a (0; 0; 0,40; 0,58; 0,02; 0). Cuesta tiempo (t sube de 1,25 a 1,67 pasos desde Enfriando) y baja la fisura. Las transiciones muestreadas con esta fila se cuentan aparte para la estimación.

## 4. Clasificación
| Estado | Clase | Tipo | Periodo |
|---|---|---|---|
| Precalentando | {Precalentando} | transitorio | 1 |
| Cociendo | {Cociendo} | transitorio | 1 |
| Enfriando | {Enfriando} | transitorio | 1 |
| Conforme | {Conforme} | absorbente (recurrente) | 1 |
| Fisurado | {Fisurado} | absorbente (recurrente) | 1 |
| Sobrecocido | {Sobrecocido} | absorbente (recurrente) | 1 |

La cadena **no es irreducible ni ergódica**: tiene tres clases cerradas. No existe un π estacionario único. Se usa el **análisis de absorción**.

## 5. Resultados de referencia (Python)
**Chapman-Kolmogorov:** |P^(m+n) − P^m·P^n| ≤ 1,1·10⁻¹⁶ para (m, n) = (1,1), (2,3), (3,4), (5,5).

**Análisis transitorio desde Precalentando, π^(n) = π^(0)·P^n:**
| n | Precalentando | Cociendo | Enfriando | Conforme | Fisurado | Sobrecocido |
|---|---|---|---|---|---|---|
| 2 | 0,0900 | 0,3410 | 0,4030 | 0 | 0,1288 | 0,0372 |
| 4 | 0,0081 | 0,0520 | 0,1521 | 0,5078 | 0,2139 | 0,0661 |
| 5 | 0,0024 | 0,0180 | 0,0642 | 0,6173 | 0,2288 | 0,0692 |

**Riesgo de daño, P(Fisurado ∪ Sobrecocido en k pasos):**
| Desde | k = 1 | k = 3 | k = 5 | k = 10 |
|---|---|---|---|---|
| Precalentando | 0,080 | 0,2395 | 0,298 | 0,3091 |
| Cociendo | 0,100 | 0,2067 | 0,2189 | 0,2200 |
| Enfriando | 0,080 | 0,0992 | 0,100 | 0,100 |

**Absorción** (Q entre transitorios, R hacia absorbentes):

N = (I − Q)⁻¹ =
| | Prec | Coc | Enf |
|---|---|---|---|
| Precalentando | 1,4286 | 1,1810 | 0,9595 |
| Cociendo | 0 | 1,3333 | 1,0833 |
| Enfriando | 0 | 0 | 1,2500 |

t = N·1 = (3,569; 2,417; 1,250) pasos → desde Precalentando, **3,57 pasos = 107 s de horno**.

B = N·R:
| Desde | Conforme | Fisurado | Sobrecocido |
|---|---|---|---|
| Precalentando | **0,6909** | **0,2383** | **0,0709** |
| Cociendo | 0,7800 | 0,1400 | 0,0800 |
| Enfriando | 0,9000 | 0,1000 | 0 |

Con enfriamiento controlado: t = (3,889; 2,778; 1,667) y B(Precalentando) = (0,7420; 0,1871; 0,0709).

**Simulación de 10 000 vagones (semilla 20260101):** 3,5795 pasos medios (t = 3,569); absorción (0,6850; 0,2411; 0,0739); diferencia máxima con B = 0,0059 < 0,02; χ² = 8,84 con 7 gl, p = 0,264 → no se rechaza P.

## 6. Vínculo con la Fase 1 (eventos no controlables)
`eventosFase1 = { Fisurado: "fisurar", Sobrecocido: "sobrecocer" }`. El autómata del vagón de la Fase 2 (`src/sed/modelos/vagon_fase2.json`, `modelos/automatas/vagon_fase2.jff`) es G1 de la Fase 1 más dos eventos **no controlables y observables**:

| De | Evento | Código | A |
|---|---|---|---|
| Precalentado, Cocido, Enfriado | fisurar | F | Quebrado |
| Precalentado, Cocido, Enfriado | sobrecocer | S | Quebrado |

- Si δ no acepta el evento en el estado actual (por ejemplo, el vagón ya está Quebrado), queda pendiente para el siguiente paso.
- El supervisor de la Fase 1 se sigue calculando sobre G1 (Σuc = ∅). F y S no se pueden deshabilitar. El jugador solo los anticipa con el panel de Markov.
- `vagon.json` y `vagon.jff` de la Fase 1 no se cambiaron. Sus 102 pruebas siguen pasando.

## 7. Cómo se ejecuta la cadena en el juego (`src/sed/markov.js`, `src/juego/Simulacion.js`)
1. Al ejecutar P en Z1 se crea una `CadenaMarkov` para la carga del vagón (estado Precalentando).
2. En cada paso k, `pasoMarkov()` avanza todas las cadenas en el orden fijo de `sim.vagones`. Cada una toma la fila del estado actual, su acumulada y u = rng(): el siguiente estado es el primer j con acumulada > u (transformada inversa).
3. **Retención (regla del juego, no de P):** la red de Petri limita a un vagón por zona. Si la muestra es un avance (Cociendo, Enfriando o Conforme), la carga queda **lista** y el avance se realiza cuando el vagón sale de la última zona de su fase (Z1, Z3 o Z4). Mientras espera el token, cada paso vuelve a muestrear su fila, y una muestra peligrosa (Fisurado o Sobrecocido) se aplica igual: el vagón detenido sigue expuesto al calor. Por eso, en la partida, la proporción de cargas dañadas puede superar a B: es el efecto de la espera por token que mide el análisis del log.
4. El vagón no puede salir de Z1, Z3 o Z4 mientras su carga siga en la fase de esa zona. La transición se bloquea con la razón "la carga sigue en … (cadena de Markov)".
5. Toda muestra cuenta en n_ij, aunque la carga esté retenida, porque es una realización de la fila i de P. Con esos conteos el panel calcula p̂_ij = n_ij / n_i y la prueba chi-cuadrado.
6. En la partida, el paso k lo marca un `Phaser.Time.TimerEvent` (delay = PASO_K_MS / velocidad). En el modo rápido y en las pruebas, que no usan Phaser, lo programa el calendario del reloj del núcleo cada 5 s de simulación.

## 8. Umbral de riesgo y dimensionamiento
- `UMBRAL_RIESGO = 0,25` sobre P(daño en 3 pasos), calculado con la matriz efectiva: la **matriz retenida** si el vagón está listo y su zona siguiente está ocupada. Solo el caso "Cociendo y detenido" lo supera (1 − 0,9³ = 0,271). Entonces el indicador del HUD parpadea en amarillo.
- Dimensionamiento con B: con L cargas por turno se esperan L·(B_Fis + B_Sob) = 0,309·L vagones a reparar. Con 20 cargas son 6,2 por turno, así que conviene tener un vagón de reserva en el patio. La compra devuelve el token `Vagon_nuevo` = 1 (capacidad k = 1) de la red de Petri de la Fase 1.

# GDD: KilnMaster 2.5D (proyecto D.5, horno túnel y planta ladrillera)

> Estado: **borrador**. Los valores marcados con ⚠ son decisiones del GDD, no del modelo: el equipo las acepta o las rechaza de forma explícita. Todo lo demás sale de `docs/modelo/`.

## 1. Concepto
El jugador opera una planta ladrillera vista en isométrico 2.5D: molienda, extrusora y cortadora preparan el material y un horno túnel de 4 zonas cuece los ladrillos sobre vagones que circulan por un circuito de 6 posiciones. El jugador decide cuándo avanzar cada vagón y qué evento ejecutar sobre él. Un evento fuera de secuencia quiebra el vagón; agregar un vagón de más bloquea todo el circuito.

## 2. Pilares
1. **El modelo manda.** Ninguna máquina cambia de estado sino por δ; ningún vagón se mueve sino por el disparo de una transición.
2. **Ver la teoría.** El autómata de cada máquina y la red del circuito están siempre accesibles (HUD, inspector, radar).
3. **El bloqueo se puede evitar.** El deadlock es consecuencia de una decisión del jugador, no del azar.

## 3. MDA
| Nivel | Contenido |
|---|---|
| Mecánicas | Un vagón avanza solo si la posición siguiente está libre (AND-join de Vagon_X y Libre_siguiente). Cocer desde Crudo o enfriar desde Precalentado quiebra el vagón (δ). El supervisor deshabilita esos eventos. Agregar un vagón sin cupo bloquea el circuito. |
| Dinámicas | El jugador reparte su atención entre vagones y máquinas; con el supervisor apagado puede arriesgar para ganar tiempo; la tentación de agregar el sexto vagón lo lleva al bloqueo. |
| Estéticas | Tensión del radar que pasa de verde a amarillo parpadeante; brillo térmico del horno; alivio al reparar con la receta correcta. |

## 4. Ciclo de juego
| Ciclo | Duración ⚠ | Qué hace el jugador |
|---|---|---|
| Corto: atender una máquina o un vagón | 5 a 20 s de simulación | Elegir un vagón o máquina, ver su autómata y ejecutar un evento habilitado. |
| Medio: completar un lote | 25 a 40 s de simulación | Llevar un vagón por precalentar, cocer, enfriar y descargar (P, C, E, D). |
| Largo: terminar un turno | 180 s de simulación | Cumplir la meta de puntos del turno sin deadlock. |

## 5. Victoria y derrota
- **Victoria:** completar los 3 turnos (540 s de simulación en total) alcanzando la meta de puntos de cada uno.
- **Derrota por meta:** terminar un turno con menos puntos que la meta. Se puede reintentar el turno.
- **Derrota por deadlock (game over):** el marcado alcanzado no habilita ninguna transición (`esMuerto()`). Se detiene la simulación y se muestra el marcado muerto, la secuencia de disparos y la regla de prevención.

## 6. Reglas, puntaje y su elemento formal
| Mecánica | Regla | Puntos | Elemento formal |
|---|---|---|---|
| Lote completado | Descargar un vagón en Enfriado | +100 puntos | Evento D; δ(Enfriado, D) = Crudo |
| Máquina produce | Una máquina completa su operación | +10 puntos | Evento T de Molienda, Extrusora y Cortadora |
| Máquina falla | Ocurre F mientras opera (no controlable) y hay que reparar con R | 0 puntos; la máquina queda parada | Evento F (Σuc); estado Falla |
| Vagón quebrado | Cocer desde Crudo o enfriar desde Precalentado en modo manual | −50 puntos y se pierde la carga | δ(Crudo, C) y δ(Precalentado, E) = Quebrado |
| Reparar vagón | Escribir una palabra de L en la consola | +30 puntos | Lenguaje P(C+CC+CCC)E; evento L y luego P, C, E |
| Palabra inválida | La palabra no está en L | −10 puntos | w ∉ L |
| Pedir ayuda | Mostrar la expresión regular | −20 puntos | `^PC{1,3}E$` |
| Intento bloqueado | Forzar un evento deshabilitado con el supervisor activo | −5 puntos, se registra | Estados prohibidos del supervisor |
| Avanzar vagón | Mover un vagón a la posición libre siguiente | 0 puntos | Transición t_avanzar_X (Pre: Vagon_X, Libre_siguiente) |
| Agregar vagón | Meter el vagón del patio en R1 | 0 puntos | t_agregar_vagon; regla de prevención con el lugar Cupo |
| Deadlock | Circuito lleno | game over | Marcado muerto de N1 |

- **Supervisor activo (por defecto):** los eventos que llevan a Quebrado salen en rojo con la razón formal, y `t_agregar_vagon` sale en rojo con la razón «Cupo = 0: vagones ≤ posiciones − 1». Equivale a la red N2.
- **Modo manual** ⚠: el jugador desactiva el supervisor y puede forzar esos eventos. Equivale a la red N1.
- ⚠ **Inicio automático de las máquinas:** Molienda, Extrusora y Cortadora repiten su ciclo solas (el evento `iniciar` se ejecuta 1 s después de `terminar` o de `reparar`). Las fallas `fallar` ocurren por azar con semilla y la máquina espera a que el jugador ejecute `reparar`.
- Cada vagón es una instancia del autómata Vagón. Los tokens de la red no tienen identidad: el vagón sigue a su token al avanzar, porque el circuito no permite adelantar. El vagón agregado nace en Crudo.
- ⚠ Los eventos del vagón se ejecutan por clic del jugador y **solo en su zona** (corrección del playtest): P en Z1, C en Z2 o Z3, E en Z4 y D en R1. Así un lote exige una vuelta completa del circuito. Fuera de la zona el botón sale gris con la razón. La reparación (L) se hace desde la consola en cualquier posición.
- Un ciclo de cocción C dura 6, 7 u 8 s según el turno: durante ese tiempo el vagón no se puede enfriar ni cocer otra vez.

## 7. Tiempos y turnos (segundos de simulación ⚠)
| Concepto | Turno 1 | Turno 2 | Turno 3 |
|---|---|---|---|
| Duración | 180 s | 180 s | 180 s |
| Meta de puntos | 400 puntos | 700 puntos | 1000 puntos |
| Operación de Molienda, Extrusora y Cortadora (de I a T) | 6 s, 8 s y 5 s | 6 s, 8 s y 5 s | 6 s, 8 s y 5 s |
| Tiempo medio entre fallas F (por máquina) | 60 s | 45 s | 30 s |
| Un ciclo de cocción C | 6 s | 7 s | 8 s |

Los eventos no controlables (F) se programan en el reloj con una semilla fija, así que cada partida es reproducible. La dificultad crece porque las fallas son más seguidas y la cocción más lenta.

## 8. Controles
| Acción | Mouse y teclado | Táctil |
|---|---|---|
| Seleccionar máquina o vagón y abrir su HUD | Clic | Tocar |
| Disparar evento o transición | Clic en el botón | Tocar el botón |
| Escribir en la consola de reparación | Teclado | Botones con los comandos P, C, E |
| Pausa | P | Botón en pantalla |
| Inspector de la red | I | Botón en pantalla |
| Velocidad de simulación | 1, 2, 4 | Botón de velocidad |
| Cerrar | Esc | Botón cerrar |
| Mover y acercar la cámara | Arrastre y rueda | Arrastre y pellizco |
| Activar o desactivar el supervisor ⚠ | S (era M en la Fase 1; ver 14.3) | Botón en pantalla |

## 9. HUD por zonas
| Zona | Contenido |
|---|---|
| Arriba izquierda | Reloj de simulación (s) y número de turno |
| Arriba centro | Puntaje |
| Arriba derecha | Radar del Árbol de Cobertura |
| Abajo izquierda | Tokens por lugar (Vagon_X y Libre_X con m/k, Vagon_nuevo) |
| Abajo derecha | Alertas: fallas, vagones quebrados, intentos bloqueados |

**Radar** (exploración a 3 disparos con la regla de habilitación vigente):
- Verde: no hay marcados muertos alcanzables en 3 disparos.
- Amarillo parpadeante: hay uno. Con el supervisor apagado y el sexto vagón en el patio, ocurre cuando la posición libre está en R1, R2 o Z1.
- Rojo: el marcado actual está muerto.
Con el supervisor activo, `t_agregar_vagon` está deshabilitada y el radar queda en verde.

## 10. Logros (condición verificable)
| N.º | Logro | Condición |
|---|---|---|
| 1 | Primer lote | El evento D se ejecuta una vez sobre un vagón en Enfriado |
| 2 | Cero quebrados | Un turno completo sin que ningún vagón entre a Quebrado |
| 3 | Receta perfecta | Una palabra de L repara un vagón en el primer intento |
| 4 | Esquivé el bloqueo | El radar pasa de amarillo a verde en modo manual sin llegar a rojo |
| 5 | Supervisor probado | Se registra un intento bloqueado por el supervisor |
| 6 | Turno final | Completar el turno 3 con la meta de puntos |

## 11. Balance
- El deadlock se provoca con una mala decisión: en modo manual, con la posición libre en R1, agregar el vagón (secuencia mínima desde M0: `t_avanzar_R1` y `t_agregar_vagon`).
- Se evita con una buena decisión: no agregar el vagón, o dejar el supervisor activo.
- Ninguna estrategia gana siempre: apagar el supervisor ahorra tiempo en las zonas pero expone a Quebrado y al bloqueo.

## 12. Criterios de aceptación (se comprueban jugando)
| N.º | Criterio | Cómo se comprueba |
|---|---|---|
| 1 | El color e ícono de cada máquina coinciden con su estado | Abrir el HUD de 3 máquinas en momentos distintos |
| 2 | El grafo del HUD es igual al de JFLAP | Comparar con el `.jff` |
| 3 | Ninguna máquina cambia de estado sin un evento de δ | Revisar el historial de eventos del HUD |
| 4 | La consola repara con PCE, PCCE y PCCCE y rechaza PE y PCCCCE | Probar 3 válidas y 3 inválidas |
| 5 | El supervisor nunca deja llegar a Quebrado | Intentar 3 veces cocer desde Crudo |
| 6 | Ningún vagón avanza si la posición siguiente está ocupada | Intentar avanzar con la siguiente ocupada |
| 7 | El radar pasa por verde, amarillo y rojo | Modo manual: agregar el vagón con la posición libre en R1 |
| 8 | El inspector calcula bien M_k = M_(k−1) + Aᵀ · u_k | Verificar 3 disparos a mano |
| 9 | HUD completo en las zonas indicadas y 6 logros con aviso | Comparar con la sección 9 |
| 10 | Controles táctiles equivalentes | Jugar un turno en celular o tableta |

## 13. Alcance mínimo y capacidad de Phaser 4
Horno de 4 zonas, 5 vagones en circuito de 6 posiciones, molienda, extrusora y cortadora. Capacidad: bloom y glow térmico por zona con gradación de color (el color de cada zona cambia de frío a incandescente con la temperatura). La dirección de arte va en `docs/arte.md`.

---

# Fase 2: Cadenas de Markov y Minería de Procesos

> Modelo: `docs/modelo/markov.md` (cadena) y `docs/log.md` (Event Log). Los valores marcados con ⚠ son decisiones de diseño del equipo.

## 14.1 Cómo cambia el ciclo de juego con la incertidumbre
- Cada carga que entra al horno tiene un **estado térmico estocástico** (Precalentando → Cociendo → Enfriando → Conforme, Fisurado o Sobrecocido) que avanza un paso k cada 30 s de horno (5 s de juego).
- El jugador ya no decide cuándo termina una fase: **la cadena decide cuándo la carga está lista**. El anillo blanco en la insignia y la etiqueta ▶! marcan que el vagón puede salir de Z1, Z3 o Z4. Antes, el avance se bloquea con la razón.
- Una carga lista que espera un token sigue expuesta al calor: cada paso de espera puede fisurarla o sobrecocerla. **La congestión del circuito se convierte en riesgo de calidad.**
- Fisurado y Sobrecocido disparan los eventos no controlables F y S: el vagón pasa a Quebrado y se repara con la consola de la Fase 1. El supervisor no los puede impedir; solo se anticipan.
- Ciclo corto: mirar la insignia y el indicador de riesgo, y mover a tiempo. Ciclo medio: llevar la carga hasta Conforme. Ciclo largo: decidir cuántos vagones mantener en el circuito y cuándo usar el enfriamiento controlado.

## 14.2 Mecánica y su elemento matemático
| Mecánica | Elemento matemático |
|---|---|
| La insignia del vagón cambia de color en cada paso | Muestreo de la fila i de P con u ~ U(0,1) (transformada inversa); paso k |
| "Lista para avanzar" (▶!) | Muestra j ≠ i no peligrosa, retenida hasta disparar t_avanzar_X |
| Carga fisurada o sobrecocida y vagón Quebrado | Estado absorbente → evento no controlable F/S por δ |
| Panel Transitorio: riesgo en 1, 3 y 5 pasos | π^(n) = π^(0)·P^n; P(daño) = Σ π_j^(n), j ∈ {Fis, Sob} |
| Indicador amarillo del HUD | Riesgo en 3 pasos con la matriz retenida ≥ umbral 0,25 ⚠ |
| Pestaña Chapman-Kolmogorov | P^(m+n) = P^m·P^n |
| Pestaña Largo plazo | Clasificación de estados; N = (I − Q)⁻¹, t = N·1, B = N·R |
| Enfriamiento controlado (F) | Cambia la fila Enfriando: B_Conforme sube de 0,691 a 0,742 y t de 3,57 a 3,89 |
| Vagón de reserva (compra) | Dimensionado con B: 0,309·L reparaciones por turno; token Vagon_nuevo (k = 1) |
| Pestaña Datos de la partida | p̂_ij = n_ij / n_i y chi-cuadrado (α = 0,05) |
| Event Log, tecla E | Casos, actividades, recursos y Markov_State (docs/log.md) |

## 14.3 Controles nuevos (los de la Fase 1 se conservan)
| Acción | Mouse y teclado | Táctil |
|---|---|---|
| Abrir o cerrar el panel de Markov | M, botón "Markov ▸ (M)" del HUD del vagón o clic en el indicador | Botón "M Markov" |
| Cambiar de pestaña y mover n | Clic en la pestaña y deslizador | Tocar y arrastrar |
| Ver los últimos 10 eventos del log | L | Botón "L Log" |
| Exportar el Event Log (CSV, XES, solo cerrados) | E o botón "Exportar Event Log" | Botón "E Export" |
| Enfriamiento controlado | F | Botón "F Enfr." |
| Mapa de calor de esperas | H | Botón "H Calor" |
| Velocidad | 1, 2, 4, 8 | Botones ×1, ×2, ×4, ×8 |
| Supervisor activo o modo manual ⚠ | **S** (antes M: la guía reserva M para el panel de Markov) | Botón del supervisor |

## 14.4 HUD nuevo
| Zona | Contenido |
|---|---|
| Arriba izquierda | Reloj, turno y **k = paso**; debajo, el **indicador de Markov** (vagón de mayor riesgo, estado, riesgo en 3 pasos, parpadeo amarillo con el umbral) |
| Sobre cada vagón | Insignia del estado de Markov (color e ícono, anillo si está listo, borde amarillo si hay riesgo) |
| Abajo derecha | Botón "Exportar Event Log", **contador del log** ("Casos: abiertos / cerrados · Eventos: n") y, encima, las alertas |
| Centro (superpuesto) | Panel de Markov de 640x400; no pausa la simulación |

## 14.5 Puntaje de la Fase 2
| Criterio | Puntos |
|---|---|
| Carga clasificada Conforme | +15 |
| Fallo anticipado: se abrió el panel sobre el vagón cuando su riesgo superaba el umbral y la carga terminó Conforme | +20 |
| Mantenimiento preventivo a tiempo: carga enfriada con enfriamiento controlado que termina Conforme | +10 |
| Vagón de reserva comprado (dimensionamiento) | −40 |

## 14.6 Logros nuevos
| N.º | Logro | Condición verificable |
|---|---|---|
| 7 | Me anticipé | Un fallo anticipado (criterio de 14.5) |
| 8 | Enfriamiento sabio | 3 cargas Conformes con enfriamiento controlado |
| 9 | P validada | Chi-cuadrado no rechaza P con al menos 100 transiciones (pestaña Datos o fin de turno) |
| 10 | Bitácora completa | Exportar un Event Log con al menos 20 casos cerrados |

## 14.7 Pantalla de resultados
Casos cerrados, tiempo medio de ciclo, pasos en horno frente a t, resultados observados frente a B, chi-cuadrado, fallos anticipados, los 10 logros y botones para exportar el log en CSV y XES.

## 14.8 Política automática y escenarios del análisis
- **Política automática del GDD** (modo rápido): ejecuta la acción de la zona en cuanto puede, avanza cuando la carga está lista y el token está libre, repara en 6 s con PCE, supervisor activo y nunca agrega el sexto vagón.
- **Escenario base:** 5 vagones, enfriamiento normal, semilla 20260101.
- **Escenario térmico controlado:** 5 vagones, semilla 20260101 y enfriamiento controlado. Comparar 300 cargas cerradas por escenario.
- **Experimento histórico de capacidad**: **4 vagones en el circuito**. Con dos posiciones libres, las cargas listas esperan menos dentro del horno (opción "Vagones en el circuito" en el título).

## 14.9 Criterios de aceptación de la Fase 2
| N.º | Criterio | Cómo se comprueba |
|---|---|---|
| 11 | La Fase 1 sigue igual: autómatas, red, radar y sus 102 pruebas | `npm test` |
| 12 | Cada vagón en el horno cambia de estado de Markov por pasos k y se ve en el mapa | Observar 20 pasos a ×1 |
| 13 | Fisurado y Sobrecocido llevan el vagón a Quebrado por δ (F, S) | Historial del HUD del vagón |
| 14 | El panel muestra π^(5), t y B iguales a Python | Comparar con `analisis/resultados_python.json` |
| 15 | La P estimada no se rechaza con chi-cuadrado tras 1000 pasos | Pestaña Datos o `test/fase2.test.js` |
| 16 | La misma semilla produce el mismo log | `test/registrador.test.js` |
| 17 | El CSV y el XES se descargan y cargan en PM4Py | Exportar y `pm4py.read_xes` |
| 18 | El log del modo rápido tiene ≥ 200 casos completos y ≥ 1000 eventos | Generar log (300 casos, 2373 actividades, 4746 eventos XES) |
| 19 | HUD en las zonas de 14.4 y 4 logros nuevos con aviso | Comparar con 14.4 y 14.6 |
| 20 | El indicador parpadea en amarillo cuando el riesgo en 3 pasos ≥ 25 % | Vagón cociendo con Z4 ocupada |

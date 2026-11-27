# Informe de la Fase 2: tablas de la guía (KilnMaster, proyecto 5)

> Los números salen de `analisis/resultados_python.json`, `analisis/salidas/*_metricas.json`, `analisis/salidas/comparacion_mejora.md` y de las pruebas (`npm test`). Las celdas marcadas **[EQUIPO]** se llenan con pruebas manuales: celular, fps en su equipo, playtest con otro equipo, ProM o Disco y aula virtual.

## Equipo
| Equipo (nombres y códigos) | Proyecto (N.º y nombre) | Fecha de sustentación |
|---|---|---|
| Andres Garcia · Sebastian Perez · Anderson Coronado (grupo BR) [EQUIPO: códigos] | 5 · KilnMaster, horno ladrillero | [EQUIPO] |

## 5.2 e) Registro del modelo validado
| Cadena | Estados | Paso k (tiempo de juego) | π^(0) | ¿Ergódica o absorbente? | Clases y periodo | Archivo |
|---|---|---|---|---|---|---|
| Estado térmico del vagón | Precalentando, Cociendo, Enfriando, Conforme, Fisurado, Sobrecocido | 1 paso = 30 s de horno = 5 s de simulación | (1, 0, 0, 0, 0, 0) | Absorbente (3 absorbentes) | 6 clases: 3 transitorias {Prec}, {Coc}, {Enf} y 3 cerradas {Conf}, {Fis}, {Sob}; todas de periodo 1 | `analisis/markov_validacion.py`, `src/sed/modelos/markov/estado_termico.json` |

| Resultado | Valor en Python | Interpretación en el juego |
|---|---|---|
| π^(5) desde π^(0) | (0,0024; 0,0180; 0,0642; 0,6173; 0,2288; 0,0692) | Tras 5 pasos (150 s de horno), el 61,7 % de las cargas ya salió conforme y el 29,8 % se dañó |
| t (pasos hasta la absorción) | t = (3,569; 2,417; 1,250) | Una carga nueva pasa en promedio 3,57 pasos = 107 s en el horno si no espera tokens |
| Matriz B | B(Prec) = (0,6909; 0,2383; 0,0709) | De cada 100 cargas, 69 salen conformes y 31 quiebran el vagón (24 por fisura y 7 por sobrecocción) |
| Frecuencias empíricas (10 000 vagones simulados) | Absorción (0,6850; 0,2411; 0,0739); 3,5795 pasos medios | Coinciden con B y con t |
| Diferencia máxima entre frecuencias y B | 0,0059 (< 0,02) | El muestreo por transformada inversa respeta P (χ² = 8,84, gl = 7, p = 0,264) |

| Elemento del log | Definición en el proyecto |
|---|---|
| Case_ID | Una carga de un vagón en una vuelta del circuito (`VAG-0001`): de `Cargar_vagon` en R2 a `Descargar` en R1 |
| Actividades (en orden normativo) | Cargar_vagon → Entrar_Z1 → Precalentar → Cocer → Enfriar → Salir_horno → Clasificar_ladrillo → Descargar (desvío: Reparar_vagon) |
| Resource_ID | Zona_1 a Zona_4, Vagon_1 a Vagon_5, Operario |
| Markov_State que se registra | Estado de la cadena al terminar cada actividad; en Clasificar_ladrillo y Descargar, el estado absorbente (Conforme, Fisurado o Sobrecocido) |
| Modelo normativo | Workflow Net secuencial `analisis/modelo_normativo.pnml` (8 transiciones, 9 lugares), derivada del recorrido de un token Vagon en la red de la Fase 1 |

**Dimensionamiento (5.2 c.3):** con B, cada carga quiebra el vagón con probabilidad 0,309. Con unas 20 cargas por turno se esperan 6,2 reparaciones, así que conviene un vagón de reserva en el patio (el lugar Vagon_nuevo tiene k = 1). Con t = 3,57 pasos, una carga ocupa el horno unos 107 s sin esperas.

## 5.4 Recursos de arte
La tabla de recursos está en `docs/arte.md`, sección 9.5. Las capturas de la hoja de arte están en `docs/capturas-fase2/hoja-arte-*.png`.

## 5.9 Minería de procesos (log base: 300 casos, 2373 actividades, 4746 eventos XES)
### c) Descubrimiento
| Algoritmo | Herramienta | N.º de actividades y de arcos | ¿Aparece el retrabajo o el desvío esperado? | Observación |
|---|---|---|---|---|
| DFG | PM4Py | 9 actividades, 11 arcos | Sí: Precalentar → Reparar (47), Cocer → Reparar (47), Enfriar → Reparar (20) | Las frecuencias coinciden con las 4 variantes del log |
| Alpha Miner | PM4Py | 9 transiciones, 12 lugares, 23 arcos | Sí, pero mal modelado | Pone a Precalentar con dos lugares de salida en paralelo (AND) en vez de una elección (XOR): la red no es sólida |
| Heuristic Miner (Causal Net) | PM4Py | 9 actividades, 11 relaciones | Sí, con su frecuencia | Muestra que 114 de 300 casos pasan por Reparar_vagon |
| Inductive Miner (Process Tree y BPMN) | PM4Py | 9 transiciones visibles, 10 lugares, 20 arcos (ruido 0,2) | Sí | Ruido 0,2: `→(Cargar, Entrar_Z1, Precalentar, Cocer, Enfriar, ×(τ, Reparar), Salir, Clasificar, Descargar)`. Ruido 0: `Precalentar, ×(τ, →(Cocer, ×(τ, Enfriar))), ×(τ, Reparar)`, que es exactamente el corte por la absorción |
| ProM o Disco | [EQUIPO] | [EQUIPO] | [EQUIPO] | Repetir con *Mine with Inductive Visual Miner* o con el mapa de Disco |

Figuras: `analisis/salidas/base_dfg.png`, `base_alpha.png`, `base_heuristic_causal_net.png`, `base_process_tree.png`, `base_process_tree_sin_ruido.png`, `base_bpmn.png`.

### d) Conformidad contra el modelo normativo
| Métrica | Valor | Interpretación |
|---|---|---|
| Fitness por replay de tokens | 0,963 (68,7 % de las trazas ajustan) | El modelo explica casi todo el log; solo fallan los casos con daño |
| Fitness por alineamientos | 0,947 | Desviación mínima pequeña: 1 a 3 movimientos por traza dañada |
| Precisión | 0,957 | El modelo secuencial casi no permite comportamiento que no está en el log |
| Casos con desvío (n y %) | 114 de 300 (38,0 %) | Todos son cargas Fisuradas o Sobrecocidas |
| Desvío más frecuente y su causa | Movimiento en el log `Reparar_vagon` (114) y movimientos en el modelo `Enfriar` (94) y `Cocer` (47) | Estado de Markov absorbente: Fisurado o Sobrecocido disparan F/S, el autómata pasa a Quebrado, se repara y la carga ya no se cuece ni se enfría. **No es un error del simulador**: el modelo formal lo permite por δ |

Tres casos con desvío revisados: VAG-0001 (Precalentar → Reparar_vagon, Fisurado), VAG-0004 (Cocer → Reparar_vagon, Fisurado) y VAG-0003 (Enfriar → Reparar_vagon, Fisurado).

### e) Desempeño y mejora
- **Cuello de botella:** `Entrar_Z1`, con 188,2 min de espera total y 0,63 min por caso. Las cargas esperan en el patio R2 a que Z1 libere su token: con 5 vagones en 6 posiciones solo hay un hueco.
- **Recurso más cargado:** Zona_1, con 211,1 min de servicio.
- **Tiempo de ciclo medio:** 3,7 min de planta (máximo 5,9).
- **Pregunta guía.** Espera media por token: Entrar_Z1 0,63 min, Cocer 0,06, Enfriar 0,43 y Salir_horno 0,47. **Sí hay relación entre espera y daño:** el log tiene 114 cargas dañadas (38,0 %) contra 92,7 que predice B (30,9 %), con prueba binomial p = 0,009. De ellas, 90 ocurrieron durante el servicio (≈ B) y **24 con la carga ya lista, esperando el token dentro del horno**. Figura: `analisis/salidas/base_espera_vs_dano.png`.
- **Relación con la cadena:** cada paso de espera vuelve a exponer la carga a su fila de P. Detenido cociendo, el riesgo es 0,10 por paso (1 − 0,9³ = 27 % en 3 pasos), por encima del 20,7 % de una carga que no espera.
- **Mejora propuesta:** retirar un vagón (4 en el circuito, 2 posiciones libres) para que las cargas listas no esperen dentro del horno. Se implementó como opción del juego ("Vagones en el circuito: 4") y como `--vagones 4` en el modo rápido, con la misma semilla.

| Indicador | Log base (5 vagones) | Log mejorado (4 vagones) | Cambio (%) |
|---|---|---|---|
| Tiempo de ciclo medio (min) | 3,72 | 3,00 | −19,4 |
| Espera total en el cuello de botella (Entrar_Z1, min) | 188,2 | 122,1 | −35,1 |
| Casos cerrados en el turno (18 min de planta) | 16 | 18 | +12,5 |
| Fitness contra el modelo normativo (alineamientos) | 0,947 | 0,955 | +0,9 |
| Uso del recurso más cargado (Zona_1, min) | 211,1 | 192,3 | −8,9 |
| Cargas dañadas (Fisurado + Sobrecocido) | 114 | 100 | −12,3 |
| Daños durante la espera por token | 24 | 8 | −66,7 |

Con 4 vagones, la proporción de daño (33,3 %) ya no difiere de B (p = 0,38) y la producción por hora sube 5,9 %: un vagón menos produce más.

## 5.10 Pruebas y ajuste
### a) Criterios del GDD
| Criterio de aceptación | Cómo se prueba | ¿Cumple? | Observación |
|---|---|---|---|
| La Fase 1 sigue funcionando: autómatas, red de Petri, radar y npm test | `npm test` | Sí | 102 pruebas de la Fase 1 + 31 de la Fase 2 = 133/133 |
| Cada entidad cambia de estado de Markov en cada paso k y se ve en el mapa | Observar 20 pasos a ×1 | Sí | Insignia con tween de 300 ms y etiqueta flotante (`docs/capturas-fase2/`) |
| Los estados de Markov disparan los eventos no controlables de la Fase 1 por δ | Historial del HUD / `test/fase2.test.js` | Sí | fisurar y sobrecocer, de Precalentado, Cocido o Enfriado a Quebrado |
| El panel muestra P, π^(n), π o t iguales a Python | Comparar con resultados_python.json | Sí | `test/markov.test.js` con tolerancia 1e-6 |
| La P estimada pasa la prueba chi-cuadrado | Pestaña Datos tras 1000 pasos | Sí | χ² = 5,81, gl = 7, p = 0,563 |
| La misma semilla produce la misma partida y el mismo log | Generar dos logs y compararlos | Sí | `test/registrador.test.js` |
| El CSV y el XES se descargan y cargan en PM4Py, ProM o Disco | Exportar y abrir | Sí en PM4Py; [EQUIPO] en ProM/Disco | `pm4py.read_xes` carga 300 trazas y 4746 eventos |
| El log tiene al menos 200 casos completos y 1000 eventos | Contar en PM4Py | Sí | 300 casos, 2373 actividades, 4746 eventos |
| HUD completo en las zonas del GDD y 4 logros nuevos con aviso | Sección 14.4 del GDD | Sí | El logro "Me anticipé" aparece con aviso animado (captura) |

### b) Validación estadística (1000 pasos k, semilla 20260101, 2603 transiciones, 593 cargas)
La cadena es absorbente: se compara con t y B, no con π.

| Estado | Teórico | Observado en el juego | Diferencia | ¿Dentro de 0,02? |
|---|---|---|---|---|
| p(Prec → Prec), p(Prec → Coc), p(Prec → Fis) | 0,30 · 0,62 · 0,08 | 0,303 · 0,606 · 0,091 | ≤ 0,014 | Sí |
| p(Coc → Coc), p(Coc → Enf), p(Coc → Fis), p(Coc → Sob) | 0,25 · 0,65 · 0,04 · 0,06 | 0,260 · 0,653 · 0,030 · 0,057 | ≤ 0,010 | Sí |
| p(Enf → Enf), p(Enf → Conf), p(Enf → Fis) | 0,20 · 0,72 · 0,08 | 0,190 · 0,738 · 0,072 | ≤ 0,018 | Sí |
| Pasos en horno sin contar la espera por token | t = 3,569 | 3,501 | 0,068 pasos | Sí (1,9 %) |
| Pasos en horno con la espera | t = 3,569 | 4,373 | +0,80 pasos | No: es la espera por token (retención), explicada en `docs/modelo/markov.md` §7 |
| Absorción Conforme / Fisurado / Sobrecocido | 0,691 / 0,238 / 0,071 | 0,629 / 0,268 / 0,103 | hasta 0,062 | No: los daños durante la espera los suben; con 4 vagones la diferencia baja |

| Prueba chi-cuadrado | Valor |
|---|---|
| Transiciones observadas | 2603 |
| Estadístico χ² y grados de libertad | 5,805 con 7 gl |
| Valor p | 0,563 |
| Conclusión (α = 0,05) | No se rechaza H0: las transiciones del juego son compatibles con P |

### c) Fidelidad del log
| Case_ID | Traza en el log | Lo que hizo el modelo (historial del autómata y de la red) | ¿Coincide? |
|---|---|---|---|
| VAG-0002 (Vagon_4, Conforme) | Cargar → Entrar_Z1 → Precalentar → Cocer → Enfriar → Salir_horno → Clasificar → Descargar | precalentar, cocer, enfriar, descargar; t_avanzar_R2 … t_avanzar_Z4 | Sí |
| VAG-0001 (Vagon_5, Fisurado) | Cargar → Entrar_Z1 → Precalentar → Reparar_vagon → Salir_horno → Clasificar → Descargar | precalentar, **fisurar**, limpiar_vagon, precalentar, cocer, enfriar (palabra PCE), descargar | Sí |
| VAG-0004 (Vagon_2, Fisurado) | Cargar → Entrar_Z1 → Precalentar → Cocer → Reparar_vagon → Salir_horno → Clasificar → Descargar | precalentar, cocer, **fisurar**, limpiar_vagon, P, C, E, descargar | Sí |

Los eventos P, C y E de la palabra de reparación no abren actividades: no son una carga nueva.

### d) Controles alternos
| Acción | Mouse y teclado | Táctil | ¿Funciona? |
|---|---|---|---|
| Abrir el panel de Markov | M o botón del HUD | Botón "M Markov" | Sí con mouse y teclado (Chrome headless); táctil [EQUIPO] |
| Cambiar de pestaña y mover n | Clic y deslizador | Tocar y arrastrar | Sí con mouse; táctil [EQUIPO] |
| Ver los últimos eventos | L | Botón "L Log" | Sí; táctil [EQUIPO] |
| Exportar el log | E | Botón "E Export" | Sí (descarga probada); táctil [EQUIPO] |
| Velocidad de simulación | 1, 2, 4, 8 | Botones ×1 a ×8 | Sí; táctil [EQUIPO] |

### e) Rendimiento
| Momento | fps sin panel | fps con panel abierto | Equipo y navegador |
|---|---|---|---|
| Inicio del turno | [EQUIPO] | [EQUIPO] | [EQUIPO] |
| Velocidad ×8 con 300 casos en el log | [EQUIPO] | [EQUIPO] | [EQUIPO] |
| Exportación del log | [EQUIPO] | [EQUIPO] | [EQUIPO] |

Medidas de rendimiento ya aplicadas: P^n por cuadrados sucesivos y solo al cambiar n o el estado; el panel se redibuja cada 0,5 s; el filtro de brillo se apaga solo si bajan los fps (Fase 1). En Chrome headless con render por software se midieron unos 15 fps, que no sirven como referencia: medir con F1 en el equipo del grupo.

### f) Playtest con otro equipo
| Observación del otro equipo | Cambio realizado | Sección a la que se regresó |
|---|---|---|
| [EQUIPO] | | |

## 5.11 Despliegue
| Dato | Valor |
|---|---|
| Nombre del archivo ZIP | GrupoBR_KilnMaster_Fase2.zip [EQUIPO: confirmar N.º de grupo] |
| Tamaño del archivo ZIP (MB) | ≈ 0,05 MB (`dist/`: index.html + un JS de 134 kB) |
| Enlace de previsualización del aula virtual | [EQUIPO] |
| Resultado de npm test | 133 / 133 |
| ¿El log se descarga desde la previsualización? | [EQUIPO] (en `npm run preview` sí: Blob sin servidor) |

## 5.14 b) Postmortem (borrador para que el equipo lo complete)
1. **Qué funcionó:** validar primero en Python dio una referencia exacta (π(2), π(4), t y B de la ficha) contra la que se probó el núcleo JavaScript. El registrador escucha al núcleo, no a las escenas, así que el log es fiel por construcción.
2. **Diferencias entre Python y el juego:** con la cadena pura no hubo ninguna (≤ 1e-6). En la partida, la proporción de cargas dañadas superó a B (38 % contra 31 %). La causa es la regla de un vagón por zona: una carga lista que espera el token sigue expuesta. Se dejó como mecánica, porque es justo la pregunta guía, y la estimación de P cuenta cada muestra de la fila para que chi-cuadrado siga siendo válido.
3. **Qué mostró el log que no se veía jugando:** el cuello de botella está en el patio (Entrar_Z1), no dentro del horno, y retirar un vagón mejora tanto el tiempo de ciclo como la calidad.
4. **Prompts:** ver `PROMPTS.md`, Fase 2. El agente decidió por su cuenta, y se documentó con ⚠: la regla de retención, la tecla S para el supervisor, la actividad Reparar_vagon, ESCALA_TIEMPO = 6, el umbral 0,25 y la política automática.
5. **¿La mejora funcionó?** Sí: −19 % de tiempo de ciclo, −35 % de espera en el cuello de botella y −12 % de cargas dañadas. [EQUIPO: qué cambiarían con una semana más]

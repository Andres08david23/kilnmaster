# KilnMaster · Laboratorio 2

## Enfriamiento controlado en un horno de cinco vagones

> Los números salen de `analisis/resultados_python.json`, `analisis/salidas/*_metricas.json`, `analisis/salidas/comparacion_mejora.md` y de los resultados del experimento térmico en la sección 5.9. Las celdas marcadas **[EQUIPO]** se llenan con pruebas manuales: celular, fps en su equipo, playtest con otro equipo, ProM o Disco y aula virtual.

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

## 5.9 Experimento térmico

### Diseño y unidad de análisis

Cada registro sigue 300 cargas completas desde Cargar_vagon hasta Descargar. VAG-0001 identifica una vuelta y Vagon_5, el equipo reutilizado. Se fijaron cinco vagones, la política automática y la semilla térmica 20260101. Solo cambió el modo de enfriamiento. Ambos archivos XES se importaron en PM4Py. Se cruzaron las trazas y los eventos de inicio y fin con el CSV, sus recursos y sus marcas de tiempo. El resultado de clasificación coincide con el de descarga y con el atributo de la traza en los 600 recorridos.

| Medida | Normal | Controlado |
|---|---:|---:|
| Casos cerrados | 300 | 300 |
| Actividades completas en CSV | 2373 | 2363 |
| Eventos start y complete en XES | 4746 | 4726 |
| Cargas conformes | 186 (62,0 %) | 198 (66,0 %) |
| Cargas fisuradas | 83 (27,7 %) | 68 (22,7 %) |
| Cargas sobrecocidas | 31 (10,3 %) | 34 (11,3 %) |

### Referencia de Markov y bloqueo

El orden de estados es Precalentando, Cociendo, Enfriando, Conforme, Fisurado y Sobrecocido. Estos tres últimos son absorbentes. La tabla da las filas transitorias de P. Para cada estado absorbente la fila tiene un 1 en su propia columna y ceros en las demás.

| Fila de P | Prec. | Coc. | Enf. | Conf. | Fis. | Sob. |
|---|---:|---:|---:|---:|---:|---:|
| Precalentando, ambos modos | 0,30 | 0,62 | 0 | 0 | 0,08 | 0 |
| Cociendo, ambos modos | 0 | 0,25 | 0,65 | 0 | 0,04 | 0,06 |
| Enfriando, normal | 0 | 0 | 0,20 | 0,72 | 0,08 | 0 |
| Enfriando, controlado | 0 | 0 | 0,40 | 0,58 | 0,02 | 0 |

A partir de las submatrices transitoria Q y de salida R se resuelven (I−Q)B = R y (I−Q)t = 1. B da la probabilidad de cada desenlace y t los pasos hasta la absorción. Para una carga nueva se obtiene:

| Cadena aislada | B conforme | B fisura | B sobrecocción | B daño total | t (pasos de 30 s) |
|---|---:|---:|---:|---:|---:|
| Normal | 0,6909 | 0,2383 | 0,0709 | 0,3091 | 3,569 |
| Controlada | 0,7420 | 0,1871 | 0,0709 | 0,2580 | 3,889 |

En el circuito, una carga lista que espera la siguiente zona sigue expuesta a pasos térmicos. El ciclo medido también incluye carga, colas, reparaciones y descarga. El daño observado fue del 38,0 % y del 34,0 %, respectivamente. Las matrices completas P, B y los vectores t de ambos escenarios están en sus archivos de métricas.

### Rutas descubiertas y conformidad

Los dos registros producen cuatro variantes. La tabla indica la última fase térmica antes del desvío. Todas las cargas terminan con salida del horno, clasificación y descarga.

| Recorrido | Normal | Controlado |
|---|---:|---:|
| Completa las tres fases sin reparación | 186 | 198 |
| Repara tras Precalentar | 47 | 44 |
| Repara tras Cocer | 47 | 51 |
| Repara tras Enfriar | 20 | 7 |

El Process Tree principal (Inductive Miner, ruido 0) permite finalizar el tratamiento tras Precalentar o Cocer y conserva Reparar_vagon. El modelo con ruido 0,2 mantiene la reparación opcional, pero exige Cocer y Enfriar en cada recorrido. Así pierde las salidas tempranas observadas en 94 y 95 casos. El árbol sin filtro generaliza algunas elecciones: las frecuencias de las cuatro rutas se leen en la tabla. En la red normativa, VAG-0001 de ambos escenarios presenta una reparación tras precalentar y omite la cocción y el enfriamiento.

![Árbol de proceso del escenario controlado, sin filtro.](../analisis/salidas/controlado_process_tree.png)

![Workflow Net descubierta desde el árbol sin filtro.](../analisis/salidas/controlado_workflow_net.png)

| Conformidad frente al recorrido normativo | Normal | Controlado |
|---|---:|---:|
| Fitness por alineamientos | 0,9466 | 0,9494 |
| Fitness por repetición de tokens | 0,9633 | 0,9629 |
| Precisión por repetición de tokens | 0,9570 | 0,9563 |
| Casos con desvío por alineamientos | 114 | 102 |

### Esperas y fisuras

La espera se aproxima por el intervalo entre el fin de una actividad y el inicio de la siguiente. Se cuenta el hueco que desemboca en Reparar_vagon y se divide cada intervalo por la marca de tiempo del daño. Se excluyen el tiempo de servicio, incluida la reparación, y la espera en patio. Para las cargas conformes la columna «previa» abarca toda la espera dentro del horno.

| Resultado | Normal previa | Normal posterior | Controlado previa | Controlado posterior |
|---|---:|---:|---:|---:|
| Conforme | 0,69 | 0,00 | 0,80 | 0,00 |
| Fisurado | 0,20 | 1,10 | 0,27 | 1,42 |
| Sobrecocido | 0,30 | 0,48 | 0,41 | 0,75 |

Valores en minutos medios por carga de cada grupo. Las cargas fisuradas acumularon más espera total que las conformes, pero la mayor parte ocurrió después de la fisura. Una carga que se daña temprano también tiene menos oportunidad de acumular espera previa. Estas medias y la diferencia frente a B no establecen que la demora haya causado las fisuras. De los daños de ambos tipos, 24 de 114 en normal y 29 de 102 en controlado ocurrieron con la carga ya lista, durante la espera.

### Servicio, colas y producción

| Indicador en tiempo de planta | Normal | Controlado |
|---|---:|---:|
| Servicio medio de precalentamiento (min) | 0,70 | 0,73 |
| Servicio medio de cocción (min) | 0,62 | 0,64 |
| Servicio medio de enfriamiento (min) | 0,53 | 0,78 |
| Espera acumulada antes de Entrar_Z1, patio (min) | 188,2 | 207,9 |
| Antes de Cocer (min) | 15,2 | 24,6 |
| Antes de Enfriar (min) | 87,6 | 107,3 |
| Antes de Reparar_vagon (min) | 16,0 | 24,5 |
| Antes de Salir_horno (min) | 142,4 | 156,2 |
| Ciclo medio de carga a descarga (min) | 3,72 | 4,15 |
| Cargas cerradas en los primeros 18 min | 16 | 8 |
| Producción durante todo el registro (cargas/h) | 69,82 | 64,01 |

El mayor tiempo acumulado de espera se encuentra en el patio en ambos escenarios. El enfriamiento controlado produjo 15 fisuras menos por 300 cargas (−5 puntos porcentuales), 3 sobrecocciones más y 12 cargas conformes adicionales. El servicio de enfriamiento se prolongó y la producción por hora cayó un 8,3 %. Una sola semilla permite reproducir esta comparación. Para estimar su variabilidad se necesitarían réplicas con otras semillas.

### Archivos de evidencia

En `analisis/logs/` están los dos pares CSV/XES. En `analisis/salidas/`, los prefijos `base_termico_` y `controlado_` identifican las tablas por caso y por actividad, las figuras, la red descubierta en PNML y las métricas. La tabla conjunta es `comparacion_base_termico_controlado.csv`. El análisis histórico de cinco frente a cuatro vagones permanece en `comparacion_mejora.md`.

## 5.10 Pruebas y ajuste
### a) Criterios del GDD
| Criterio de aceptación | Cómo se prueba | ¿Cumple? | Observación |
|---|---|---|---|
| La Fase 1 sigue funcionando: autómatas, red de Petri, radar y npm test | `npm test` | Sí | 134/134, incluida la prueba del registro controlado |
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
| Resultado de npm test | 134 / 134 |
| ¿El log se descarga desde la previsualización? | [EQUIPO] (en `npm run preview` sí: Blob sin servidor) |

## 5.14 Balance para la sustentación

La cadena aislada explica la reducción esperada de fisuras al cambiar la fila de enfriamiento. La simulación añade restricciones de capacidad y permite medir cuánto dura el recorrido completo. El equipo puede contrastar una traza fisurada con otra conforme en el archivo de esperas por caso y seguir sus actividades en el CSV.

En Chromium de escritorio se seleccionó enfriamiento controlado en el título y se pulsó Generar log. Las dos descargas coincidieron byte por byte con el CSV y el XES analizados. La captura de esta ejecución es `docs/capturas-fase2/generar-log-controlado.png`.

Se ejecutaron las pruebas del proyecto, la compilación de producción, la importación de ambos XES y la minería con PM4Py 2.7.23.16, Python 3.12.16 y Graphviz 2.42.4. Las demás capturas y la corrida de 1000 pasos de la sección 5.10b proceden de la entrega anterior. Siguen pendientes de evidencia del equipo la importación en ProM o Disco, los controles en un dispositivo táctil, los FPS en el equipo de exposición y el playtest externo.

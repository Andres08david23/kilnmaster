# Event Log de KilnMaster (Fase 2)

## 1. Caso
**Case_ID = una carga de un vagón en una vuelta del circuito**, con formato `VAG-0001`, `VAG-0002`… en orden de apertura.
- **Empieza** cuando el vagón llega a R2 (patio de carga) y el operario empieza `Cargar_vagon`.
- **Termina** con `Descargar` en R1. Un caso es **completo** si empieza en `Cargar_vagon` y termina en `Descargar`.
- Los casos abiertos al cerrar la partida (fin de turno o reintento tras un deadlock) quedan **incompletos**. "Solo casos cerrados" los excluye de la exportación.
- Los 5 vagones iniciales no abren caso hasta su primera llegada a R2, para no inventar una carga que no se registró.

## 2. Actividades en orden normativo
| N.º | Activity | Dónde | Inicio | Fin | Resource_ID | Origen en el núcleo |
|---|---|---|---|---|---|---|
| 1 | Cargar_vagon | R2 | Llegada a R2 (`t_avanzar_R1`) | +2 s (`TIEMPO_CARGA`) | Operario | Red de Petri + reloj |
| 2 | Entrar_Z1 | R2 → Z1 | `t_avanzar_R2` | instantánea | Vagon_n | Red de Petri |
| 3 | Precalentar | Z1 | Evento P (δ: Crudo → Precalentado) | La cadena sale de Precalentando | Zona_1 | Autómata + cadena |
| 4 | Cocer | Z2 o Z3 | Primer C (δ: Precalentado → Cocido) | La cadena sale de Cociendo | Zona_2 o Zona_3 | Autómata + cadena |
| 5 | Enfriar | Z4 | Evento E (δ: Cocido → Enfriado) | La cadena sale de Enfriando | Zona_4 | Autómata + cadena |
| 6 | Salir_horno | Z4 → R1 | `t_avanzar_Z4` | instantánea | Vagon_n | Red de Petri |
| 7 | Clasificar_ladrillo | R1 | Llegada a R1 | +2 s (`TIEMPO_CLASIFICAR`) | Operario | Reloj; registra el estado absorbente |
| 8 | Descargar | R1 | Evento D (δ: Enfriado → Crudo) | instantánea | Operario | Autómata |

**Actividad de desvío (fuera del modelo normativo):** `Reparar_vagon` (Operario). Empieza cuando el autómata entra en Quebrado (por F/S de la cadena o por un error del jugador) y termina con la reparación por la consola (palabra de L).

La espera de un caso es el tiempo entre el fin de una actividad y el inicio de la siguiente. La espera antes de `Entrar_Z1`, `Cocer`, `Enfriar` y `Salir_horno` es **la espera por el token Libre_X de la zona siguiente**.

## 3. Recursos
Zona_1, Zona_2, Zona_3, Zona_4 (zonas del horno), Vagon_1 a Vagon_5 (o Vagon_6 si se agrega), Operario.

## 4. Columnas y formatos
- **CSV** (`exportarCSV.js`): UTF-8 con BOM, separador coma, una fila por actividad:
  `Case_ID,Activity,Timestamp_Inicio,Timestamp_Fin,Resource_ID,Markov_State,Lifecycle`
  - `Markov_State`: estado de la cadena al terminar la actividad. En `Clasificar_ladrillo` y `Descargar` es el resultado: Conforme, Fisurado o Sobrecocido.
  - `Lifecycle`: `complete`, o `start` si la actividad seguía abierta al exportar.
- **XES** (`exportarXES.js`, IEEE 1849-2016): extensiones Concept, Time, Organizational y Lifecycle. Hay una `<trace>` por caso, con concept:name = Case_ID y atributos vagon, semilla, franja, enfriamiento, resultado y completo. Cada actividad genera dos `<event>`, `start` y `complete`, con concept:name, time:timestamp, org:resource, lifecycle:transition y markov:state.
- **Marcas de tiempo:** `FECHA_BASE_LOG` (2026-01-01T06:00:00Z) + tiempo de simulación × `ESCALA_TIEMPO` (6), en ISO 8601 con milisegundos. Nunca se usa la hora del computador. Un paso k (5 s de juego) equivale a 30 s en el log.
- **Archivo:** `kilnmaster_semilla<S>_<sufijo>_<fecha>.csv|xes`. La fecha solo aparece en el nombre.

## 5. Modelo normativo
Workflow Net secuencial con lugar inicial `i`, lugar final `o` y una transición por actividad, con el nombre exacto del log (`analisis/modelo_normativo.pnml`, generado con `analisis/modelo_normativo.py`; se abre en PIPE2, WoPeD o ProM):

`i → Cargar_vagon → Entrar_Z1 → Precalentar → Cocer → Enfriar → Salir_horno → Clasificar_ladrillo → Descargar → o`

Sale de la red de Petri de la Fase 1: es el recorrido R2 → Z1 → Z2 → Z3 → Z4 → R1 de un solo token Vagon.

## 6. Generación
- **En la partida:** el registrador escucha los eventos del núcleo (`casoAbierto`, `actividad`, `casoCerrado` de `Simulacion`), no los de las escenas. La tecla E abre el menú de exportación, L muestra los últimos 10 eventos y el contador está abajo a la derecha.
- **Modo rápido:** el botón "Generar log" del título o `node scripts/generarLog.js analisis/logs/base 300` (`npm run log`). Corre solo el núcleo con la política automática del GDD: hace la acción que toca, avanza en cuanto puede y repara en 6 s con la palabra PCE. Sigue hasta 300 casos cerrados. Con la misma semilla, el log sale idéntico (lo comprueba `test/registrador.test.js`).

## 7. Experimento térmico del Laboratorio 2

Cada escenario cierra 300 recorridos con cinco vagones y semilla Markov 20260101. Los prefijos son `base_termico` (normal) y `controlado`. Los prefijos históricos `base` y `mejorado` corresponden a cinco y cuatro vagones con enfriamiento normal. El README incluye los comandos para reproducirlos.

El XES guarda la cantidad de vagones y el enfriamiento de la configuración al abrir el caso. Si el vagón alcanza Enfriar, actualiza el modo al vigente en esa fase. En el experimento el modo permanece fijo. La fecha `instante_dano` identifica el paso térmico de fisura o sobrecocción, incluso si la reparación empieza después. Una carga conforme carece de esa marca. El CSV conserva sus siete columnas.

La espera en horno suma los intervalos entre actividades desde la entrada hasta Salir_horno, incluido el hueco que termina en Reparar_vagon. La marca de daño divide cada intervalo en minutos previos y posteriores. El patio y el servicio de reparación se contabilizan aparte. Para registros históricos sin la marca se aproxima el instante con el fin del servicio dañado o el inicio de la reparación durante una retención.

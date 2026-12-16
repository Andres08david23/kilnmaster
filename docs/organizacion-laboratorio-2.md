# Organización del Laboratorio 2 — KilnMaster

Revisión del 7 de diciembre de 2026. Alcance: organizar el trabajo existente frente a los dos documentos suministrados, identificar las diferencias y definir una secuencia de cierre. No constituye una certificación de cumplimiento de la guía completa, que estos documentos complementan.

## 1. Objetivo y unidad de análisis

Analizar el recorrido de las cargas por el horno para descubrir las rutas ejecutadas, medir las esperas por zona y estudiar su relación con la fisura. Comparar el funcionamiento base con el enfriamiento controlado, conservando la misma semilla y el mismo número de vagones.

Un caso es **una carga en un recorrido**, desde `Cargar_vagon` hasta `Descargar`. `VAG-0001` identifica el recorrido; `Vagon_1` identifica el recurso físico reutilizable. Esta distinción ya está documentada en `docs/log.md` y responde a la observación H4 de la revisión.

Secuencia normativa: `Cargar_vagon → Entrar_Z1 → Precalentar → Cocer → Enfriar → Salir_horno → Clasificar_ladrillo → Descargar`.

El proyecto registra `Reparar_vagon` como desvío. El resultado se conserva en `Markov_State` al clasificar y descargar, y como atributo de caso en XES. Así pueden distinguirse Conforme, Fisurado y Sobrecocido sin inventar actividades que el juego no ejecuta.

## 2. Qué existe y dónde está

| Componente | Archivo o carpeta | Estado observado |
|---|---|---|
| Autómatas y restricciones de recursos | `src/sed/`, `docs/modelo/automatas.md`, `docs/modelo/petri.md` | Implementados; pruebas aprobadas |
| Cadena térmica absorbente | `src/sed/markov.js`, `src/sed/modelos/markov/estado_termico.json` | Implementada; incluye enfriamiento controlado |
| Integración del juego | `src/juego/Simulacion.js` | Integra recursos, cadena y actividades |
| Contrato del registro | `docs/log.md`, `src/telemetria/` | CSV con siete columnas y XES con ciclo de vida |
| Generación acelerada | `scripts/generarLog.js`, `src/juego/generadorLog.js` | Permite fijar casos, semilla, vagones y enfriamiento |
| Descubrimiento y conformidad | `analisis/mineria.py`, `analisis/modelo_normativo.pnml` | Scripts y resultados existentes; no recalculados en esta revisión |
| Desempeño y comparación | `analisis/mineria.py`, `analisis/comparar.py` | Comparación actual: cinco frente a cuatro vagones |
| Informe y evidencias | `docs/informe-fase2.md`, `docs/capturas-fase2/`, `analisis/salidas/` | Borrador existente; contiene datos del experimento anterior y pendientes manuales |

No es necesario reorganizar las carpetas ni rehacer el juego para comenzar. Conviene conservar los nombres que utilizan los scripts y separar los experimentos por prefijo de archivo.

## 3. Comprobaciones realizadas

Se ejecutaron `npm test` y `npm run build`: 133 pruebas aprobadas y compilación correcta. Se revisaron los CSV existentes, agrupando por caso y comprobando actividad inicial, actividad final, `Lifecycle=complete` y fin no anterior al inicio.

| Registro existente | Casos completos | Actividades CSV | Conforme | Fisurado | Sobrecocido |
|---|---:|---:|---:|---:|---:|
| `analisis/logs/base.csv` | 300 | 2373 | 186 | 83 | 31 |
| `analisis/logs/mejorado.csv` | 300 | 2383 | 200 | 71 | 29 |

Ambos superan el mínimo indicado en los documentos: 200 casos completos y 1000 eventos por log. Una fila CSV representa una actividad terminada con inicio y fin; el exportador XES representa los eventos start y complete por separado. Los conteos no deben compararse como si tuvieran la misma granularidad.

Estos resultados pertenecen al experimento existente de cinco frente a cuatro vagones. No son resultados del enfriamiento controlado. Las métricas de PM4Py y las figuras guardadas se consultaron como resultados previos, sin regenerarlas ni verificar visualmente todas las figuras.

## 4. Ajustes prioritarios

| Prioridad | Tarea | Razón y criterio de cierre |
|---|---|---|
| 1 | Separar los experimentos | Mantener `base` y `mejorado` como comparación histórica de cantidad de vagones. Crear `base_termico` y `controlado` para la comparación recomendada en los PDF, ambos con cinco vagones y semilla 20260101. |
| 1 | Parametrizar la referencia teórica en `mineria.py` | Actualmente fija el daño esperado en 0,3091. Con enfriamiento controlado corresponde aproximadamente 0,2580. Calcularlo desde la matriz utilizada y registrar la configuración junto al resultado; no aplicar la referencia base a todos los logs. |
| 1 | Separar fisura de sobrecocción | Reportar proporciones y espera por resultado final. La pregunta principal trata de fisuras; sumar ambos daños responde otra pregunta. |
| 1 | Precisar la medición de la espera | Los huecos entre actividades son una aproximación. La espera que termina en `Reparar_vagon` no entra en la suma actual de espera en horno por caso. Incluirla cuando corresponda y distinguir espera antes del daño de espera posterior. |
| 1 | Explicar el alcance de la cadena | La regla de retención del juego vuelve a exponer una carga lista cuando la zona siguiente está ocupada. Por ello B y t de la cadena aislada no son automáticamente la distribución final y el ciclo del sistema con bloqueo. Comparar ambos niveles por separado. |
| 2 | Completar la comparación térmica | Reportar calidad, ciclo, espera, producción y conformidad para los dos nuevos escenarios. Una mejora en calidad puede aumentar el tiempo de enfriamiento. |
| 2 | Revisar la tabla comparativa | `comparar.py` tiene rutas y títulos fijos para cuatro/cinco vagones. Además compara el máximo de espera de cada escenario: si cambia el cuello de botella, se deben comparar también las mismas actividades entre escenarios. |
| 2 | Revisar el modelo descubierto sin filtro | Usar el árbol con ruido 0 como referencia para conservar los desvíos; presentar ruido 0,2 como comparación y explicar qué comportamiento omite. |
| 3 | Actualizar informe y evidencias | Sustituir las tablas solo después de ejecutar y revisar el análisis. Registrar pruebas de ProM/Disco, dispositivo táctil, rendimiento y playtest cuando realmente se realicen. |

Una diferencia con la probabilidad teórica, por sí sola, no prueba que la espera cause fisuras. Se debe mostrar la comparación por resultado, aclarar la regla de retención y evitar mezclar esperas posteriores al daño con exposición anterior. Una sola semilla sirve para reproducir la entrega, pero varias semillas darían una evaluación más sólida de la mejora.

## 5. Orden de ejecución

### Paso 1. Cerrar la definición del experimento

Conservar en `docs/log.md` el caso por recorrido, el estado final y la escala temporal: un paso térmico equivale a 30 segundos de planta. Documentar dos escenarios térmicos con 300 casos, cinco vagones y semilla 20260101; solo cambia el enfriamiento. Mantener la reducción a cuatro vagones como experimento adicional.

### Paso 2. Generar los nuevos registros

Ejecutar desde la raíz del repositorio:

```powershell
node scripts/generarLog.js analisis/logs/base_termico 300 --semilla 20260101 --vagones 5
node scripts/generarLog.js analisis/logs/controlado 300 --semilla 20260101 --vagones 5 --controlado
```

Estos comandos están preparados para el trabajo siguiente; los nuevos registros no se generaron durante esta revisión. Antes de analizarlos, verificar los mínimos de casos y eventos, los resultados finales, la integridad temporal y los atributos de configuración del XES.

### Paso 3. Preparar el entorno de análisis

Usar Python y las dependencias de `analisis/requirements.txt`; Graphviz debe estar disponible para las figuras. Confirmar `python --version` y `dot -V`. Después, crear un entorno virtual e instalar las dependencias siguiendo el README. No asumir que los resultados guardados prueban que este equipo tenga el entorno listo.

### Paso 4. Corregir las métricas y ejecutar minería

Resolver primero las tareas de prioridad 1. Después ejecutar:

```powershell
python analisis/modelo_normativo.py
python analisis/mineria.py analisis/logs/base_termico.csv base_termico
python analisis/mineria.py analisis/logs/controlado.csv controlado
```

El código actual permite estos prefijos, pero todavía usa la referencia de daño base: no interpretar el contraste estadístico del escenario controlado antes de corregirla. Adaptar la comparación para seleccionar los nuevos resultados sin sobrescribir las tablas históricas.

### Paso 5. Preparar la entrega y sustentación

| Parte | Evidencia que debe presentarse |
|---|---|
| Proceso y caso | Recorrido de una carga, recursos físicos y condiciones de cierre |
| Markov | Matrices base/controlada, estados absorbentes, B y t, efecto de la retención |
| Datos | CSV y XES de cada escenario, semilla, número de casos y eventos |
| Descubrimiento principal | Process Tree con Inductive Miner, Workflow Net y variantes observadas |
| Conformidad complementaria | Fitness, precisión y ejemplos de desvíos contra el modelo normativo |
| Desempeño principal | Servicio, espera por zona, ciclo y comparación entre Fisurado y Conforme |
| Mejora | Tabla base/controlado y explicación de cambios en calidad y tiempos |
| Validación | Pruebas automáticas, compilación y evidencias manuales realizadas |

## 6. Referencias utilizadas para esta organización

- `Lab2_Mineria_Procesos_Proyectos.pdf`: páginas 2–5 para el registro y los tipos de minería; página 8 para KilnMaster.
- `Lab2_Mineria_Procesos_Detalle_y_Revision.pdf`: páginas 2–3 para requisitos comunes; páginas 6–7 para el caso KilnMaster y el experimento de enfriamiento controlado; página 11 para el hallazgo H4.
- Código, documentación y resultados locales indicados en las tablas anteriores.

La revisión adjunta señala que las decisiones sobre los hallazgos corresponden al docente. La definición por recorrido ya adoptada debe quedar explícita en el modelo presentado para su revisión.

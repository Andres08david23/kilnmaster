# KilnMaster (D.5): simulador de un horno túnel de ladrillera

Simulador isométrico 2.5D hecho con **Phaser 4.2.1**, **Vite** y JavaScript. El juego se rige por **autómatas finitos** (Unidad 2) y **redes de Petri** (Unidad 3): cada vagón y cada máquina tiene su autómata, el supervisor impide que un vagón llegue a *Quebrado*, y el circuito del horno es una red de Petri con tokens, conflicto, deadlock y prevención.

**Fase 2 (Laboratorio 2):** el estado térmico de la carga de cada vagón es una **Cadena de Markov absorbente** (Unidad 4) que avanza un paso k cada 30 s de horno y, si la carga se fisura o se sobrecuece, dispara un evento no controlable que lleva el vagón a *Quebrado*. Cada partida deja un **Event Log** (CSV y XES) que se analiza con **minería de procesos** en PM4Py (Unidad 5).

Laboratorios 1 y 2 de Modelado y Simulación de Sistemas de Eventos Discretos, Universidad de Pamplona.

## Enlaces
- Simulador en línea: https://polite-granita-ef1d69.netlify.app/
- Repositorio: https://github.com/Andres08david23/kilnmaster
- Video: https://youtu.be/LLP7K283zUc
- Integrantes (grupo BR): Andres Garcia, Sebastian Perez, Anderson Coronado

## Requisitos
- Node.js 22 LTS (22.12 o superior) o 24
- Git
- Chrome o Edge 115 o superior (necesita WebGL)

## Ejecutar el juego
```
npm install
npm run dev
```
Abre la dirección que muestra (normalmente http://localhost:5173).

## Pruebas
```
npm test
```
Corre las pruebas del núcleo formal, del núcleo estocástico, del registrador y de la lógica del juego con el ejecutor de pruebas de Node. Deben pasar todas.

## Construir la versión final
```
npm run build
```
Genera la carpeta `dist/` (un `index.html` y `assets/`). Su contenido se comprime en un ZIP con `index.html` en la raíz para entregarlo, o se publica en Netlify o Vercel (comando `npm run build`, carpeta `dist`). Phaser se carga desde un CDN, así que el juego necesita conexión a internet.

## Análisis (Fase 2, Python 3.11 o superior)
```
python -m venv .venv
.venv\Scripts\activate          # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r analisis/requirements.txt
python analisis/markov_validacion.py            # P, Chapman-Kolmogorov, π(n), N, t, B → resultados_python.json
node scripts/generarLog.js analisis/logs/base_termico 300 --semilla 20260101 --vagones 5
node scripts/generarLog.js analisis/logs/controlado 300 --semilla 20260101 --vagones 5 --controlado
python analisis/modelo_normativo.py
python analisis/mineria.py analisis/logs/base_termico.csv base_termico
python analisis/mineria.py analisis/logs/controlado.csv controlado
python analisis/comparar.py base_termico controlado
```
El informe actualizado está en `docs/informe-fase2.md` y en el documento Word de la raíz. Los registros históricos `base` y `mejorado` comparan cinco y cuatro vagones. Para repetir esa comparación usa `python analisis/comparar.py base mejorado`.

Las figuras y métricas quedan en `analisis/salidas/`. Graphviz debe estar instalado (`dot -V`). El log también se genera en el navegador: botón **Generar log** en la pantalla de título.

## Cómo se juega
- **Clic izquierdo en un vagón:** hace la acción que toca en su zona (P en Z1, C en Z2/Z3, E en Z4, D en R1) o lo avanza (▶). Si la carga todavía no termina su fase térmica, sale ⏳ con la razón.
- **Clic derecho (o Mayús + clic) en un vagón o una máquina:** abre su HUD con el autómata en vivo. Los botones verdes son eventos controlables y habilitados, los grises no son controlables o están fuera de su zona, y los rojos los deshabilita el supervisor. El botón **Markov ▸** abre el panel de ese vagón.
- **Cadena de Markov:** la insignia sobre cada vagón muestra el estado térmico de su carga. Con borde amarillo, el riesgo de dañarse en 3 pasos supera el 25 %. El panel (M) muestra P, π(n), Chapman-Kolmogorov, la absorción (N, t, B) y la P estimada con su prueba chi-cuadrado.
- **Reparación:** un vagón *Quebrado* se repara escribiendo en la consola una palabra del lenguaje `P(C+CC+CCC)E`.
- **Circuito:** el botón *Avanzar* de cada vagón dispara una transición de la red de Petri. Un clic en el vagón del patio intenta agregar un sexto vagón.
- **Meta:** 400, 700 y 1000 puntos en 3 turnos de 180 s.

| Tecla | Acción |
|---|---|
| `P` | Pausa |
| `I` | Inspector de la red de Petri (matrices, ecuación de estado, árbol de cobertura) |
| `1`, `2`, `4`, `8` | Velocidad de la simulación |
| `S` | Supervisor activo o modo manual (permite provocar un deadlock). En la Fase 1 era `M` |
| `M` | Panel de la cadena de Markov |
| `L` | Últimos 10 eventos del Event Log |
| `E` | Exportar el Event Log (CSV, XES, solo casos cerrados) |
| `F` | Enfriamiento controlado (cambia la fila Enfriando de P) |
| `H` | Mapa de calor de las esperas por token |
| `Esc` | Cierra el panel abierto |
| Rueda del mouse / arrastrar | Zoom y movimiento de la cámara |

## Estructura
| Carpeta | Contenido |
|---|---|
| `src/sed/` | Núcleo formal sin Phaser ni DOM: autómatas, composición, supervisor, observador, lenguaje, red de Petri y árbol de cobertura, con sus modelos JSON en `src/sed/modelos/` |
| `src/sed/markov.js` | Núcleo estocástico: `CadenaMarkov` (paso, P^n, π(n), clasificación, estacionaria, absorción, P estimada, chi-cuadrado), modelo en `src/sed/modelos/markov/` |
| `src/telemetria/` | Registrador del Event Log, exportadores CSV y XES, y descarga con Blob |
| `src/juego/` | Lógica del juego (`Simulacion`), el circuito, la disposición de los grafos y el modo rápido (`generadorLog.js`) |
| `analisis/` | Validación en Python, modelo normativo, minería de procesos, logs de entrega y figuras |
| `scripts/` | `generarLog.js`: genera el Event Log desde la terminal |
| `src/escenas/`, `src/entidades/`, `src/arte/`, `src/iso/`, `src/entrada/`, `src/audio/` | Capa visual con Phaser: solo lee la simulación y le envía solicitudes |
| `test/` | Pruebas del núcleo formal y de la simulación |
| `modelos/` | Autómatas de JFLAP (`.jff`) y redes de Petri de PIPE2 (`.pnml`), con sus capturas |
| `docs/` | GDD, guía de arte, modelo formal (`modelo/automatas.md`, `modelo/petri.md`) y notas de playtest |
| `.agents/skills/` | Las cinco habilidades del proyecto (tres de la Fase 1, más `ingeniero-estocastico` y `analista-procesos`) |
| `hoja-arte.html`, `hoja-arte-fase2.html` | Hojas de arte de la Fase 1 y de la Fase 2 (estados de Markov, panel analítico, HUD) |

## Documentación
- `docs/GDD.md`: diseño del juego
- `docs/modelo/automatas.md` y `docs/modelo/petri.md`: modelo formal
- `docs/modelo/markov.md`: cadena de Markov · `docs/log.md`: diseño del Event Log
- `docs/informe-fase2.md`: tablas del informe de la Fase 2 (secciones 5.2, 5.4, 5.9 y 5.10)
- `docs/arte.md`: guía de estilo
- `docs/playtest.md`: correcciones del playtest

## Tutorial y ranking global

En el menú, **Cómo jugar** abre una guía visual de siete pasos con las máquinas y el recorrido de los vagones. **Iniciar** solicita un alias público. Al terminar un turno se publica su puntaje y se conserva el máximo por alias, ignorando mayúsculas. Los empates comparten puesto. El ranking es recreativo: usa alias, sin cuentas ni verificación de identidad.

### Publicar en Netlify
Desde la carpeta que contiene este README, con Node 22.12+ o 24:
```sh
npm ci
npm run build
npx netlify-cli deploy --build --prod
```
Inicia sesión y vincula tu sitio cuando lo solicite el CLI. También puedes conectar el repositorio al sitio: configura como directorio base la carpeta con `netlify.toml`. La configuración publica `dist` y despliega la función `ranking` con almacenamiento Netlify Blobs. Usar únicamente el ZIP estático de dist deja el ranking sin servidor. Los datos globales pertenecen al sitio de Netlify.

### Probar en tu red
Ejecuta `npm ci` y `npm run dev -- --host 0.0.0.0`. Abre en ambos dispositivos la dirección de red que imprime Vite. El servidor guarda el ranking de prueba en `.ranking-local.json`; las pruebas locales y el sitio publicado tienen clasificaciones independientes. Phaser se carga por Internet. Si falla la publicación del puntaje, recupera la conexión y toca **Sin publicar · toca para reintentar** antes de abandonar los resultados.

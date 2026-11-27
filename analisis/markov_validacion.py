# analisis/markov_validacion.py — validación de la Cadena de Markov de KilnMaster (ficha D.5)
# Ejecutar desde la raíz del proyecto:  python analisis/markov_validacion.py
# Guarda analisis/resultados_python.json, que es la referencia de las pruebas del juego (test/markov.test.js).
import json
import os
import numpy as np

# ---------------------------------------------------------------------------
# a) Definición de la cadena (ficha del Anexo D.5)
# Estado térmico de la carga de un vagón dentro del horno túnel.
# 1 paso k = 30 s de permanencia en el horno (5 s de simulación del juego).
# ---------------------------------------------------------------------------
ESTADOS = ["Precalentando", "Cociendo", "Enfriando", "Conforme", "Fisurado", "Sobrecocido"]
P = np.array([
    #  Prec  Coc   Enf   Conf  Fis   Sob
    [0.30, 0.62, 0.00, 0.00, 0.08, 0.00],   # Precalentando: 30 % sigue otro paso, 62 % pasa a cocción, 8 % choque térmico
    [0.00, 0.25, 0.65, 0.00, 0.04, 0.06],   # Cociendo: 25 % otro paso, 65 % pasa a enfriar, 4 % fisura, 6 % sobrecocción
    [0.00, 0.00, 0.20, 0.72, 0.08, 0.00],   # Enfriando: 20 % otro paso, 72 % sale conforme, 8 % fisura por enfriar rápido
    [0.00, 0.00, 0.00, 1.00, 0.00, 0.00],   # Conforme (absorbente)
    [0.00, 0.00, 0.00, 0.00, 1.00, 0.00],   # Fisurado (absorbente)
    [0.00, 0.00, 0.00, 0.00, 0.00, 1.00],   # Sobrecocido (absorbente)
])
# Decisión del jugador: enfriamiento controlado (cuesta tiempo): solo cambia la fila Enfriando.
FILA_ENFRIAMIENTO_CONTROLADO = np.array([0.00, 0.00, 0.40, 0.58, 0.02, 0.00])
PI0 = np.array([1.0, 0.0, 0.0, 0.0, 0.0, 0.0])
ABSORBENTES = [3, 4, 5]
PELIGROSOS = [4, 5]          # Fisurado y Sobrecocido llevan el autómata del vagón a Quebrado
SEMILLA, VAGONES = 20260101, 10_000   # cadena absorbente: se simulan 10 000 vagones (episodios) hasta la absorción
PASO_S_HORNO = 30

assert np.all(P >= 0) and np.allclose(P.sum(axis=1), 1), "P no es estocástica"
assert np.isclose(FILA_ENFRIAMIENTO_CONTROLADO.sum(), 1)


def absorcion(M):
    T = [i for i in range(len(M)) if i not in ABSORBENTES]
    Q, R = M[np.ix_(T, T)], M[np.ix_(T, ABSORBENTES)]
    N = np.linalg.inv(np.eye(len(T)) - Q)
    return T, Q, R, N, N.sum(axis=1), N @ R


# ---------------------------------------------------------------------------
# b) Cálculo y verificación
# ---------------------------------------------------------------------------
# 1. Chapman-Kolmogorov: P^(m+n) = P^m · P^n
P2, P3 = np.linalg.matrix_power(P, 2), np.linalg.matrix_power(P, 3)
P5 = np.linalg.matrix_power(P, 5)
assert np.allclose(P5, P2 @ P3)
ck = {f"{m}+{n}": float(np.abs(np.linalg.matrix_power(P, m + n) - np.linalg.matrix_power(P, m) @ np.linalg.matrix_power(P, n)).max())
      for m, n in [(1, 1), (2, 3), (3, 4), (5, 5)]}

# 2. Análisis transitorio: pi(n) = pi(0) · P^n
transitorio = {n: (PI0 @ np.linalg.matrix_power(P, n)).tolist() for n in range(0, 21)}
# riesgo: probabilidad de haber caído en Fisurado o Sobrecocido en los próximos k pasos, desde cada estado transitorio
riesgo = {}
for i, e in enumerate(ESTADOS[:3]):
    fila = {}
    for k in (1, 2, 3, 5, 10):
        Pk = np.linalg.matrix_power(P, k)
        fila[k] = float(Pk[i, PELIGROSOS].sum())
    riesgo[e] = fila

# 3. Absorción (la cadena NO es ergódica: tiene tres estados absorbentes)
T, Q, R, N, t, B = absorcion(P)
P_ctrl = P.copy(); P_ctrl[2] = FILA_ENFRIAMIENTO_CONTROLADO
_, _, _, N_c, t_c, B_c = absorcion(P_ctrl)
resultado = {
    "N": N.tolist(), "t": t.tolist(), "B": B.tolist(),
    "t_segundos_horno": (t * PASO_S_HORNO).tolist(),
    "enfriamiento_controlado": {"N": N_c.tolist(), "t": t_c.tolist(), "B": B_c.tolist()},
}

# c) Clasificación: cada transitorio es su propia clase (no hay retorno: P es triangular superior en Q),
# periodo 1 (p_ii > 0); cada absorbente es una clase cerrada y recurrente de periodo 1.
clasificacion = {
    e: {"clase": i + 1, "tipo": ("absorbente" if i in ABSORBENTES else "transitorio"),
        "recurrente": i in ABSORBENTES, "periodo": 1}
    for i, e in enumerate(ESTADOS)
}

# ---------------------------------------------------------------------------
# 4. Simulación con semilla: 10 000 vagones desde Precalentando hasta la absorción
# ---------------------------------------------------------------------------
rng = np.random.default_rng(SEMILLA)
conteo = np.zeros_like(P)
pasos, finales, visitas = [], np.zeros(len(P)), np.zeros(len(P))
for _ in range(VAGONES):
    x, n = 0, 0
    while x not in ABSORBENTES:
        visitas[x] += 1
        y = rng.choice(len(P), p=P[x])
        conteo[x, y] += 1
        x, n = y, n + 1
    pasos.append(n); finales[x] += 1
P_est = conteo / conteo.sum(axis=1, keepdims=True).clip(min=1)
for a in ABSORBENTES:
    P_est[a, a] = 1.0
frec_absorcion = (finales[ABSORBENTES] / VAGONES)
visitas_por_vagon = visitas[:3] / VAGONES

# Prueba chi-cuadrado de las transiciones simuladas contra P (solo celdas con p_ij > 0 de filas transitorias)
from scipy.stats import chi2 as chi2dist
chi, gl = 0.0, 0
for i in range(3):
    ni = conteo[i].sum()
    cols = [j for j in range(len(P)) if P[i, j] > 0]
    for j in cols:
        esp = ni * P[i, j]
        chi += (conteo[i, j] - esp) ** 2 / esp
    gl += len(cols) - 1
valor_p = float(1 - chi2dist.cdf(chi, gl))

salida = {
    "cadena": "Estado_termico_vagon",
    "estados": ESTADOS, "P": P.tolist(), "pi0": PI0.tolist(), "absorbentes": ABSORBENTES,
    "peligrosos": PELIGROSOS, "paso_s_horno": PASO_S_HORNO, "semilla": SEMILLA,
    "fila_enfriamiento_controlado": FILA_ENFRIAMIENTO_CONTROLADO.tolist(),
    "chapman_kolmogorov_error_max": ck,
    "P2": P2.tolist(), "P3": P3.tolist(), "P5": P5.tolist(),
    "transitorio": transitorio, "riesgo": riesgo, "clasificacion": clasificacion,
    **resultado,
    "simulacion": {
        "vagones": VAGONES, "pasos_simulados": int(sum(pasos)),
        "pasos_medios": float(np.mean(pasos)),
        "frecuencias_absorcion": frec_absorcion.tolist(),
        "visitas_por_vagon": visitas_por_vagon.tolist(),
        "dif_max_absorcion_vs_B": float(np.abs(frec_absorcion - B[0]).max()),
        "chi2": float(chi), "gl": gl, "valor_p": valor_p,
    },
    "P_estimada": P_est.tolist(),
}
os.makedirs("analisis", exist_ok=True)
with open("analisis/resultados_python.json", "w", encoding="utf-8") as f:
    json.dump(salida, f, indent=2, ensure_ascii=False)

np.set_printoptions(precision=4, suppress=True)
print("Chapman-Kolmogorov, error máximo |P^(m+n) − P^m·P^n|:", ck)
print("pi(2) =", np.round(transitorio[2], 4))
print("pi(4) =", np.round(transitorio[4], 4))
print("pi(5) =", np.round(transitorio[5], 4))
print("N =\n", N)
print("t (pasos hasta la absorción) =", np.round(t, 4), "→ desde Precalentando", round(t[0] * PASO_S_HORNO, 1), "s de horno")
print("B (Conforme, Fisurado, Sobrecocido) =\n", B)
print("Con enfriamiento controlado: t =", np.round(t_c, 4), " B(Prec) =", np.round(B_c[0], 4))
print("Riesgo de fallo (Fisurado ∪ Sobrecocido) en k pasos:", {e: {k: round(v, 4) for k, v in r.items()} for e, r in riesgo.items()})
print(f"Simulación de {VAGONES} vagones: pasos medios {np.mean(pasos):.4f} (t = {t[0]:.4f}); "
      f"absorción {np.round(frec_absorcion, 4)} vs B {np.round(B[0], 4)}; χ² = {chi:.2f}, gl = {gl}, p = {valor_p:.3f}")

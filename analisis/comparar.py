# analisis/comparar.py — tabla de la mejora (guía 5.9 e): log base contra log mejorado, misma semilla.
# Uso: python analisis/comparar.py   (después de correr mineria.py con base y mejorado)
import json
import pandas as pd

TURNO_MIN = 18.0  # un turno = 180 s de simulación × 6 = 18 min de planta


def casos_en_turno(ruta):
    df = pd.read_csv(ruta, encoding="utf-8-sig", parse_dates=["Timestamp_Inicio", "Timestamp_Fin"])
    t0 = df["Timestamp_Inicio"].min()
    fin = df[df["Activity"] == "Descargar"]["Timestamp_Fin"]
    return int(((fin - t0).dt.total_seconds() / 60 <= TURNO_MIN).sum())


b = json.load(open("analisis/salidas/base_metricas.json", encoding="utf-8"))
m = json.load(open("analisis/salidas/mejorado_metricas.json", encoding="utf-8"))
filas = [
    ("Tiempo de ciclo medio (min)", b["desempeno"]["ciclo_medio_min"], m["desempeno"]["ciclo_medio_min"]),
    (f"Espera total en el cuello de botella ({b['desempeno']['cuello_de_botella']}, min)", b["desempeno"]["espera_total_cuello_min"], m["desempeno"]["espera_total_cuello_min"]),
    ("Casos cerrados en el turno (18 min de planta)", casos_en_turno("analisis/logs/base.csv"), casos_en_turno("analisis/logs/mejorado.csv")),
    ("Casos cerrados por hora de planta", b["desempeno"]["casos_por_hora"], m["desempeno"]["casos_por_hora"]),
    ("Fitness contra el modelo normativo (alineamientos)", b["conformidad"]["fitness_alineamientos"], m["conformidad"]["fitness_alineamientos"]),
    (f"Uso del recurso más cargado ({b['desempeno']['recurso_mas_cargado']}, min)", b["desempeno"]["uso_recurso_max_min"], m["desempeno"]["uso_recursos_min"][b["desempeno"]["recurso_mas_cargado"]]),
    ("Cargas dañadas (Fisurado + Sobrecocido)", b["pregunta_guia"]["danos_total"], m["pregunta_guia"]["danos_total"]),
    ("Daños durante la espera por token", b["pregunta_guia"]["danos_durante_espera"], m["pregunta_guia"]["danos_durante_espera"]),
]
tabla = pd.DataFrame(filas, columns=["Indicador", "Log base (5 vagones)", "Log mejorado (4 vagones)"])
tabla["Cambio (%)"] = ((tabla.iloc[:, 2] - tabla.iloc[:, 1]) / tabla.iloc[:, 1] * 100).round(1)
tabla = tabla.round(3)
print(tabla.to_string(index=False))
tabla.to_csv("analisis/salidas/comparacion_mejora.csv", index=False)
with open("analisis/salidas/comparacion_mejora.md", "w", encoding="utf-8") as f:
    f.write("| Indicador | Log base | Log mejorado | Cambio (%) |\n|---|---|---|---|\n")
    for _, r in tabla.iterrows():
        f.write(f"| {r.iloc[0]} | {r.iloc[1]} | {r.iloc[2]} | {r.iloc[3]} |\n")

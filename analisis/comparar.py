"""Compara dos experimentos ya analizados, actividad por actividad."""
import argparse
import json
from pathlib import Path
import pandas as pd

SALIDAS = Path("analisis/salidas")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("base", nargs="?", default="base")
parser.add_argument("alternativa", nargs="?", default="mejorado")
args = parser.parse_args()
if args.base == args.alternativa:
    parser.error("Selecciona dos escenarios distintos")


def indicadores(etiqueta):
    r = json.loads((SALIDAS / f"{etiqueta}_metricas.json").read_text(encoding="utf-8"))
    d = r["desempeno"]
    log = pd.read_csv(r["log"], parse_dates=["Timestamp_Inicio", "Timestamp_Fin"])
    fin = log[log.Activity == "Descargar"]
    valores = {"Casos cerrados": len(fin), "Actividades CSV": len(log)}
    for estado in ("Conforme", "Fisurado", "Sobrecocido"):
        cantidad = int((fin.Markov_State == estado).sum())
        valores[f"{estado} (casos)"] = cantidad
        valores[f"{estado} (%)"] = cantidad * 100 / len(fin)
    valores.update({
        "Ciclo medio (min)": d["ciclo_medio_min"],
        "Cerrados en los primeros 18 min": int((fin.Timestamp_Fin - log.Timestamp_Inicio.min()
                                                <= pd.Timedelta(minutes=18)).sum()),
        "Producción (casos/h de planta)": d["casos_por_hora"],
        "Fitness por alineamientos": r["conformidad"]["fitness_alineamientos"],
        "Fitness por tokens": r["conformidad"]["fitness_tokens"],
        "Precisión": r["conformidad"]["precision"],
        "Casos con desvío": r["conformidad"]["casos_con_desvio"],
        "Cargas dañadas": r["pregunta_guia"]["danos_total"],
        "Daños durante la espera": r["pregunta_guia"]["danos_durante_espera"],
        "Máximo de espera acumulada por actividad (min)": d["espera_total_cuello_min"],
    })
    for nombre, minutos in d["uso_recursos_min"].items():
        valores[f"Servicio acumulado en {nombre} (min)"] = minutos
    for fila in d["tabla"]:
        act = fila["concept:name"]
        valores[f"Espera acumulada antes de {act} (min)"] = fila["espera_total"]
        valores[f"Servicio medio de {act} (min)"] = fila["servicio_medio"]
    return pd.Series(valores, name=etiqueta)


tabla = pd.concat([indicadores(args.base), indicadores(args.alternativa)], axis=1)
b, a = tabla[args.base], tabla[args.alternativa]
tabla["Cambio relativo (%)"] = (a - b).div(b.where(b != 0)) * 100
tabla.index.name = "Indicador"
prefijo = "comparacion_" + args.base + "_" + args.alternativa
tabla = tabla.round(4)
tabla.to_csv(SALIDAS / f"{prefijo}.csv")
with (SALIDAS / f"{prefijo}.md").open("w", encoding="utf-8") as f:
    f.write("| Indicador | " + " | ".join(tabla.columns) + " |\n|---|---:|---:|---:|\n")
    for nombre, fila in tabla.iterrows():
        valores = ["—" if pd.isna(v) else f"{v:g}" for v in fila]
        f.write(f"| {nombre} | " + " | ".join(valores) + " |\n")
print(tabla)

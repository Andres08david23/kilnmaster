# analisis/mineria.py — Discovery, Conformance y Performance del Event Log de KilnMaster (guía 5.9).
# Uso: python analisis/mineria.py analisis/logs/base.csv [etiqueta]
# Guarda los modelos y tablas en analisis/salidas/<etiqueta>_*.png|csv y un resumen JSON con las métricas.
import json
import sys
import warnings
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.stats import binomtest
import pandas as pd
import pm4py
from experimento import validar_registro, teoria, esperas_por_caso, RESULTADOS

warnings.filterwarnings("ignore")
LOG = sys.argv[1] if len(sys.argv) > 1 else "analisis/logs/base.csv"
ETQ = sys.argv[2] if len(sys.argv) > 2 else LOG.split("/")[-1].split(".")[0]
NORMATIVO = "analisis/modelo_normativo.pnml"
OUT = f"analisis/salidas/{ETQ}_"
res = {"log": LOG}

# 1. Cargar y preparar el log (CSV exportado por el simulador). Minutos = minutos de planta (1 paso k = 30 s).
df = pd.read_csv(LOG, encoding="utf-8-sig")
df["Timestamp_Inicio"] = pd.to_datetime(df["Timestamp_Inicio"], utc=True)
df["Timestamp_Fin"] = pd.to_datetime(df["Timestamp_Fin"], utc=True)
config, danos = validar_registro(LOG, df)
res["configuracion"] = config
res["teoria"] = teoria(config["enfriamiento"])
log = pm4py.format_dataframe(df, case_id="Case_ID", activity_key="Activity",
                             timestamp_key="Timestamp_Fin", start_timestamp_key="Timestamp_Inicio")
log = log.rename(columns={"Resource_ID": "org:resource"})
res["casos"], res["eventos"] = int(log["case:concept:name"].nunique()), int(len(log))
print("Casos:", res["casos"], "· Eventos:", res["eventos"])
variantes = pm4py.get_variants(log)
res["variantes"] = len(variantes)
print("Variantes:", len(variantes))
top = sorted(variantes.items(), key=lambda x: -(x[1] if isinstance(x[1], int) else len(x[1])))[:5]
res["top_variantes"] = []
for v, n in top:
    n = n if isinstance(n, int) else len(n)
    res["top_variantes"].append({"casos": n, "traza": " -> ".join(v)})
    print(f"  {n:4d} casos: {' -> '.join(v)}")

# 2. Descubrimiento (Discovery)
dfg, ini, fin = pm4py.discover_dfg(log)
pm4py.save_vis_dfg(dfg, ini, fin, OUT + "dfg.png")
net_a, im_a, fm_a = pm4py.discover_petri_net_alpha(log)
pm4py.save_vis_petri_net(net_a, im_a, fm_a, OUT + "alpha.png")
heu = pm4py.discover_heuristics_net(log, dependency_threshold=0.9)
pm4py.save_vis_heuristics_net(heu, OUT + "heuristic_causal_net.png")
arbol = pm4py.discover_process_tree_inductive(log, noise_threshold=0.0)
pm4py.save_vis_process_tree(arbol, OUT + "process_tree.png")
pm4py.save_vis_bpmn(pm4py.convert_to_bpmn(arbol), OUT + "bpmn.png")
net, im, fm = pm4py.convert_to_petri_net(arbol)
pm4py.write_pnml(net, im, fm, OUT + "modelo_descubierto.pnml")
pm4py.save_vis_petri_net(net, im, fm, OUT + "workflow_net.png")
arbol0 = pm4py.discover_process_tree_inductive(log, noise_threshold=0.2)
pm4py.save_vis_process_tree(arbol0, OUT + "process_tree_ruido_02.png")
res["process_tree"] = str(arbol)
res["process_tree_ruido_02"] = str(arbol0)
res["descubrimiento"] = {
    "DFG": {"actividades": len({a for a, _ in dfg} | {b for _, b in dfg}), "arcos": len(dfg)},
    "Alpha": {"transiciones": len([t for t in net_a.transitions if t.label]), "lugares": len(net_a.places), "arcos": len(net_a.arcs)},
    "Heuristic": {"actividades": len(heu.activities), "arcos": sum(len(n.output_connections) for n in heu.nodes.values())},
    "Inductive": {"transiciones_visibles": len([t for t in net.transitions if t.label]), "lugares": len(net.places), "arcos": len(net.arcs)},
}
print("Process Tree (Inductive, ruido 0):", arbol)
print("Process Tree (Inductive, ruido 0.2):", arbol0)

# 3. Conformidad (Conformance) contra el modelo normativo
net_n, im_n, fm_n = pm4py.read_pnml(NORMATIVO)
tbr = pm4py.fitness_token_based_replay(log, net_n, im_n, fm_n)
ali = pm4py.fitness_alignments(log, net_n, im_n, fm_n)
prec = pm4py.precision_token_based_replay(log, net_n, im_n, fm_n)
diag = pm4py.conformance_diagnostics_alignments(log, net_n, im_n, fm_n)
res["conformidad"] = {"fitness_tokens": tbr["log_fitness"], "trazas_que_ajustan": tbr["perc_fit_traces"],
                      "fitness_alineamientos": ali["log_fitness"], "precision": prec,
                      "casos_con_desvio": sum(d["fitness"] < 1 for d in diag), "casos": len(diag)}
print(f"Fitness (tokens): {tbr['log_fitness']:.3f} · trazas que ajustan: {tbr['perc_fit_traces']:.1f} %")
print(f"Fitness (alineamientos): {ali['log_fitness']:.3f} · Precisión: {prec:.3f}")
print("Casos con desvío:", res["conformidad"]["casos_con_desvio"], "de", len(diag))
# movimientos que no están en el modelo (log move) o que el log se salta (model move)
mov = {}
for d in diag:
    for (l, m) in d["alignment"]:
        if l != ">>" and m == ">>":
            mov[f"log: {l}"] = mov.get(f"log: {l}", 0) + 1
        elif l == ">>" and m not in (None, ">>"):
            mov[f"modelo: {m}"] = mov.get(f"modelo: {m}", 0) + 1
res["movimientos"] = dict(sorted(mov.items(), key=lambda x: -x[1]))
print("Movimientos de desvío:", res["movimientos"])
# tres casos con desvío para revisar a mano
ejemplos = []
for c in sorted({x for x in log["case:concept:name"]}):
    tr = log[log["case:concept:name"] == c].sort_values("start_timestamp")
    acts = list(tr["concept:name"])
    if "Reparar_vagon" in acts:
        ejemplos.append({"caso": c, "traza": " -> ".join(acts), "resultado": tr[tr["concept:name"] == "Clasificar_ladrillo"]["Markov_State"].iloc[0]})
    if len(ejemplos) == 3:
        break
res["ejemplos_desvio"] = ejemplos

# 4. Desempeño (Performance): servicio, espera y cuello de botella
pdfg, ini, fin = pm4py.discover_performance_dfg(log)
pm4py.save_vis_performance_dfg(pdfg, ini, fin, OUT + "performance_dfg.png")
log = log.sort_values(["case:concept:name", "start_timestamp", "time:timestamp"], kind="stable")
log["servicio_min"] = (log["time:timestamp"] - log["start_timestamp"]).dt.total_seconds() / 60
fin_anterior = log.groupby("case:concept:name")["time:timestamp"].shift()
log["espera_min"] = (log["start_timestamp"] - fin_anterior).dt.total_seconds().fillna(0).clip(lower=0) / 60
tabla = log.groupby("concept:name").agg(casos=("case:concept:name", "nunique"),
                                         servicio_medio=("servicio_min", "mean"),
                                         espera_media=("espera_min", "mean"),
                                         espera_total=("espera_min", "sum"))
tabla = tabla.sort_values("espera_total", ascending=False).round(2)
print(tabla)
print("Cuello de botella:", tabla.index[0])
ciclo = log.groupby("case:concept:name").agg(ini=("start_timestamp", "min"), fin=("time:timestamp", "max"))
ciclo_min = (ciclo["fin"] - ciclo["ini"]).dt.total_seconds() / 60
print(f"Tiempo de ciclo: media {ciclo_min.mean():.1f} min · máximo {ciclo_min.max():.1f} min")
uso = log.groupby("org:resource")["servicio_min"].sum().sort_values(ascending=False).round(1)
print("Minutos de servicio por recurso:\n", uso)
tabla.to_csv(OUT + "desempeno_por_actividad.csv")
duracion_total = (log["time:timestamp"].max() - log["start_timestamp"].min()).total_seconds() / 60
res["desempeno"] = {"cuello_de_botella": tabla.index[0], "espera_total_cuello_min": float(tabla["espera_total"].iloc[0]),
                    "tabla": tabla.reset_index().to_dict(orient="records"),
                    "ciclo_medio_min": float(ciclo_min.mean()), "ciclo_max_min": float(ciclo_min.max()),
                    "recurso_mas_cargado": uso.index[0], "uso_recurso_max_min": float(uso.iloc[0]),
                    "uso_recursos_min": uso.to_dict(), "duracion_total_min": duracion_total,
                    "casos_por_hora": res["casos"] / (duracion_total / 60)}

# 5. Huecos entre actividades y exposición antes del daño.
espera_token = {a: float(tabla.loc[a, "espera_media"]) for a in ["Entrar_Z1", "Cocer", "Enfriar", "Salir_horno"] if a in tabla.index}
casos_df = esperas_por_caso(df, danos)
casos_df.to_csv(OUT + "casos_espera_resultado.csv")
grupos = casos_df.groupby("resultado").agg(
    casos=("resultado", "size"), espera_previa_min=("espera_previa_min", "mean"),
    espera_posterior_min=("espera_posterior_min", "mean"), espera_horno_min=("espera_horno_min", "mean")
).reindex(RESULTADOS)
grupos["casos"] = grupos["casos"].fillna(0).astype(int)
grupos["proporcion"] = grupos.casos / len(casos_df)
grupos.to_csv(OUT + "espera_por_resultado.csv")
danos_servicio = int((casos_df.origen_dano == "servicio").sum())
danos_espera = int((casos_df.origen_dano == "espera").sum())
total_danos = danos_servicio + danos_espera
esperados = res["casos"] * res["teoria"]["dano"]
res["pregunta_guia"] = {
    "espera_media_por_token_min": espera_token, "danos_total": total_danos,
    "danos_esperados_por_B": esperados,
    "binomial_p": float(binomtest(total_danos, res["casos"], res["teoria"]["dano"]).pvalue),
    "interpretacion_binomial": "Contraste exploratorio frente a cargas independientes en la cadena aislada; el circuito comparte recursos.", "danos_durante_servicio": danos_servicio,
    "danos_durante_espera": danos_espera,
    "por_resultado": grupos.astype(object).where(grupos.notna(), None).to_dict(orient="index"),
}
fig, ax = plt.subplots(figsize=(6.4, 3.4))
ax.bar(["Esperados por B\n(horno sin esperas)"], [esperados], color="#9aa3ad")
ax.bar(["Observados en el log"], [danos_servicio], color="#e0b21b", label="durante el servicio")
ax.bar(["Observados en el log"], [danos_espera], bottom=[danos_servicio], color="#d64545", label="durante la espera por token")
ax.text(0, esperados + 1.5, f"{esperados:.1f}", ha="center")
ax.text(1, total_danos + 1.5, f"{total_danos} ({danos_servicio} + {danos_espera})", ha="center")
ax.set_ylim(0, max(esperados, total_danos) * 1.2); ax.legend(fontsize=8, loc="lower right")
ax.set_ylabel("Cargas dañadas (Fisurado + Sobrecocido)"); ax.set_title(f"KilnMaster · daños y espera por token ({ETQ}, {res['casos']} casos)")
fig.tight_layout(); fig.savefig(OUT + "espera_vs_dano.png", dpi=130)

json.dump(res, open(OUT + "metricas.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False, default=str)
print("Métricas guardadas en", OUT + "metricas.json")

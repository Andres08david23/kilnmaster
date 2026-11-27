# analisis/modelo_normativo.py — Workflow Net normativa de KilnMaster (docs/log.md) en PNML.
# Una transición por actividad, con el nombre exacto del log; lugar inicial i y final o.
# Parte de la red de Petri de la Fase 1: el circuito R2 → Z1 → Z2 → Z3 → Z4 → R1 recorrido por UN vagón (un caso).
# Se puede abrir y editar en PIPE2, WoPeD o ProM.  Uso: python analisis/modelo_normativo.py
import pm4py
from pm4py.objects.petri_net.obj import PetriNet, Marking
from pm4py.objects.petri_net.utils import petri_utils

ACTIVIDADES = ["Cargar_vagon", "Entrar_Z1", "Precalentar", "Cocer", "Enfriar",
               "Salir_horno", "Clasificar_ladrillo", "Descargar"]

net = PetriNet("KilnMaster_normativo")
lugares = [PetriNet.Place("i")] + [PetriNet.Place(f"p{k}") for k in range(1, len(ACTIVIDADES))] + [PetriNet.Place("o")]
for p in lugares:
    net.places.add(p)
for k, a in enumerate(ACTIVIDADES):
    t = PetriNet.Transition(f"t_{a}", a)
    net.transitions.add(t)
    petri_utils.add_arc_from_to(lugares[k], t, net)
    petri_utils.add_arc_from_to(t, lugares[k + 1], net)
im, fm = Marking({lugares[0]: 1}), Marking({lugares[-1]: 1})
pm4py.write_pnml(net, im, fm, "analisis/modelo_normativo.pnml")
pm4py.save_vis_petri_net(net, im, fm, "analisis/salidas/modelo_normativo.png")
print("analisis/modelo_normativo.pnml:", len(net.places), "lugares,", len(net.transitions), "transiciones")

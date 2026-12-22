import pytest

from hipotecas import calculos
from hipotecas.config import cargar_config, clave_comunidad

CONFIG = cargar_config()


def test_cuota_fija_conocida():
    # 200.000 € a 30 años al 3%: cuota de referencia 843,21 €
    sim = calculos.simular_prestamo(200000, 30, "fijo", euribor=2.2, tin=3.0)
    assert sim["cuota_inicial"] == pytest.approx(843.21, abs=0.01)
    assert sim["total_intereses"] == pytest.approx(843.21 * 360 - 200000, abs=5)


def test_variable_usa_euribor_mas_diferencial():
    var = calculos.simular_prestamo(150000, 25, "variable", euribor=2.2, diferencial=0.8)
    fijo = calculos.simular_prestamo(150000, 25, "fijo", euribor=2.2, tin=3.0)
    assert var["cuota_inicial"] == fijo["cuota_inicial"]


def test_mixto_tiene_dos_tramos_que_cubren_todo_el_plazo():
    sim = calculos.simular_prestamo(150000, 25, "mixto", euribor=2.2, tin=2.0, diferencial=0.7, anios_fijos=5)
    assert len(sim["tramos"]) == 2
    assert sim["tramos"][0]["hasta_mes"] == 60
    assert sim["tramos"][1]["hasta_mes"] == 300


def test_capital_pendiente_al_final_es_cero():
    assert calculos.capital_pendiente(100000, 3.0, 240, 240) == pytest.approx(0, abs=0.01)


def test_capital_maximo_es_inversa_de_cuota():
    cuota = calculos.cuota_mensual(180000, 2.9, 360)
    assert calculos.capital_maximo(cuota, 2.9, 360) == pytest.approx(180000, abs=0.01)


def test_gastos_segunda_mano_madrid():
    g = calculos.gastos_compraventa(200000, "Madrid", "segunda_mano", CONFIG)
    assert g["impuestos"] == {"ITP (6%)": 12000}
    assert g["total_gastos"] == 12000 + 900 + 500 + 400


def test_gastos_obra_nueva_incluye_iva_y_ajd():
    g = calculos.gastos_compraventa(200000, "Cataluña", "obra_nueva", CONFIG)
    assert set(g["impuestos"]) == {"IVA (10%)", "AJD (1.5%)"}


def test_alias_de_comunidades():
    assert clave_comunidad("Valencia", CONFIG) == "comunitat_valenciana"
    assert clave_comunidad("Castilla-La Mancha", CONFIG) == "castilla_la_mancha"
    with pytest.raises(ValueError):
        clave_comunidad("Atlantida", CONFIG)


def test_viabilidad_caso_viable():
    r = calculos.estudio_viabilidad(3800, 250000, 75000, "Madrid", CONFIG, perfil="asalariado")
    assert r["veredicto"] == "viable"
    assert all(c["ok"] for c in r["criterios"])
    assert "Banco Ejemplo A" in r["bancos_que_encajan"]


def test_viabilidad_falta_ahorro_y_sugiere_cuanto():
    r = calculos.estudio_viabilidad(3800, 250000, 20000, "Madrid", CONFIG)
    assert r["veredicto"] != "viable"
    assert any("ahorro" in s for s in r["sugerencias"])


def test_viabilidad_por_edad():
    r = calculos.estudio_viabilidad(5000, 200000, 70000, "Madrid", CONFIG, edad_mayor_titular=55)
    assert any("Por edad" in s for s in r["sugerencias"])


def test_comparar_ofertas_ordena_por_coste_y_evalua_bonificaciones():
    ofertas = [
        {"banco": "A", "tipo": "fijo", "importe": 150000, "plazo_anios": 25, "tin": 3.2},
        {"banco": "B", "tipo": "fijo", "importe": 150000, "plazo_anios": 25, "tin": 2.6,
         "coste_vinculaciones_anual": 400, "rebaja_bonificaciones": 0.6},
    ]
    r = calculos.comparar_ofertas(ofertas, euribor=2.2)
    assert r["ofertas"][0]["coste_total"] <= r["ofertas"][1]["coste_total"]
    b = next(o for o in r["ofertas"] if o["banco"] == "B")
    assert "bonificaciones" in b

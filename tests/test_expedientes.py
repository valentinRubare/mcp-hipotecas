from datetime import date, timedelta

import pytest

from hipotecas.config import cargar_config
from hipotecas.expedientes import Expedientes

CONFIG = cargar_config()


@pytest.fixture
def repo(tmp_path):
    return Expedientes(tmp_path / "test.db")


def test_crear_y_documentos(repo):
    e = repo.crear("Cliente Test", "asalariado", precio=200000)
    assert e["estado"] == "estudio"
    assert "Últimas 3 nóminas" in e["documentos_pendientes"]
    e = repo.registrar_documento(e["id"], "nominas")  # sin tilde también vale
    assert "Últimas 3 nóminas" in e["documentos_entregados"]
    assert "Últimas 3 nóminas" not in e["documentos_pendientes"]


def test_validaciones(repo):
    with pytest.raises(ValueError):
        repo.crear("X", "astronauta")
    e = repo.crear("X", "autonomo")
    with pytest.raises(ValueError):
        repo.actualizar(e["id"], estado="volando")
    with pytest.raises(ValueError):
        repo.actualizar(e["id"], fecha_firma="31/12/2026")
    with pytest.raises(ValueError):
        repo.obtener(999)


def test_alerta_critica_fein_menos_de_10_dias(repo):
    hoy = date(2027, 3, 1)
    e = repo.crear("Cliente FEIN", "funcionario")
    repo.actualizar(e["id"], estado="fein", fecha_fein="2027-03-01", fecha_firma="2027-03-05")
    alertas = repo.alertas(CONFIG, hoy=hoy)
    assert alertas[0]["nivel"] == "critica"
    assert any("Firma en 4 días" in a["mensaje"] for a in alertas)


def test_alerta_tasacion_antigua_y_firmados_se_ignoran(repo):
    hoy = date.today()
    e = repo.crear("Tasación vieja", "asalariado")
    repo.actualizar(e["id"], estado="tasacion", fecha_tasacion=(hoy - timedelta(days=200)).isoformat())
    f = repo.crear("Ya firmado", "asalariado")
    repo.actualizar(f["id"], estado="firmado", fecha_firma=(hoy - timedelta(days=30)).isoformat())
    alertas = repo.alertas(CONFIG, hoy=hoy)
    assert any("tasación" in a["mensaje"] for a in alertas)
    assert all(a["expediente"] != f["id"] for a in alertas)

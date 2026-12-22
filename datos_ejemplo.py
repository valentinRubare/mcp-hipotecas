"""Carga expedientes FICTICIOS de ejemplo para probar el servidor o grabar una demo.

Uso:  python datos_ejemplo.py
"""

from datetime import date, timedelta

from hipotecas.config import RAIZ
from hipotecas.expedientes import Expedientes

hoy = date.today()
repo = Expedientes(RAIZ / "datos" / "hipotecas.db")

a = repo.crear("Laura y Pablo Martín (ejemplo)", "asalariado", precio=250000, comunidad="Madrid",
               notas="Ingresos netos 3.800 €/mes entre los dos. Ahorros 60.000 €. Sin deudas.")
repo.registrar_documento(a["id"], "DNI")
repo.registrar_documento(a["id"], "nóminas")
repo.actualizar(a["id"], estado="documentacion")

b = repo.crear("Marta López (ejemplo)", "autonomo", precio=180000, importe_hipoteca=140000,
               comunidad="Comunitat Valenciana", notas="Autónoma desde hace 4 años.")
repo.actualizar(b["id"], estado="fein", banco="Banco Ejemplo B",
                fecha_tasacion=(hoy - timedelta(days=20)).isoformat(),
                fecha_fein=hoy.isoformat(), fecha_firma=(hoy + timedelta(days=6)).isoformat())
repo.registrar_oferta(b["id"], "Banco Ejemplo A", "fijo", 140000, 25, tin=2.75,
                      coste_vinculaciones_anual=450, rebaja_bonificaciones=0.6)
repo.registrar_oferta(b["id"], "Banco Ejemplo B", "mixto", 140000, 25, tin=2.20, anios_fijos=5,
                      diferencial=0.65, comision_apertura=500)
repo.registrar_oferta(b["id"], "Banco Ejemplo C", "variable", 140000, 25, diferencial=0.55,
                      coste_vinculaciones_anual=300, rebaja_bonificaciones=0.4)

c = repo.crear("Jorge Ruiz (ejemplo)", "funcionario", precio=320000, importe_hipoteca=250000,
               comunidad="Cataluña")
repo.actualizar(c["id"], estado="tasacion", fecha_tasacion=(hoy - timedelta(days=200)).isoformat())

print("Expedientes de ejemplo creados:")
for e in repo.listar():
    print(f"  #{e['id']} {e['cliente']} - {e['estado']}")

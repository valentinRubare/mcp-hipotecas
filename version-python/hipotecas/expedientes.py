"""Expedientes de clientes, documentación, ofertas y alertas de plazos (SQLite)."""

import sqlite3
from datetime import date, datetime
from pathlib import Path

from .config import normalizar

ESTADOS = (
    "estudio",
    "documentacion",
    "enviado_bancos",
    "tasacion",
    "fein",
    "notaria",
    "firmado",
    "descartado",
)
PERFILES = ("asalariado", "funcionario", "autonomo", "no_residente")

DOCUMENTOS_COMUNES = [
    "DNI/NIE de los titulares",
    "Declaración de la renta (IRPF) del último año",
    "Informe de vida laboral",
    "Extractos bancarios de los últimos 6 meses",
    "Justificante de ahorros para la entrada",
    "Recibos de otros préstamos (si los hay)",
    "Contrato de arras o reserva (si existe)",
    "Nota simple del inmueble",
]
DOCUMENTOS_POR_PERFIL = {
    "asalariado": ["Últimas 3 nóminas", "Contrato de trabajo"],
    "funcionario": ["Últimas 3 nóminas", "Nombramiento o certificado de funcionario"],
    "autonomo": [
        "Declaraciones de IRPF de los 2 últimos años",
        "Pagos fraccionados del año en curso (modelo 130/131)",
        "Declaraciones de IVA (modelos 303 y 390)",
        "Alta en el RETA o certificado de situación censal",
    ],
    "no_residente": [
        "Pasaporte o NIE",
        "Certificado de no residencia",
        "Nóminas y contrato de trabajo del país de origen",
        "Declaración de impuestos del país de origen",
        "Informe de crédito del país de origen",
    ],
}

CAMPOS_EDITABLES = {
    "estado", "banco", "precio", "importe_hipoteca", "comunidad",
    "fecha_tasacion", "fecha_fein", "fecha_firma", "notas",
}
CAMPOS_FECHA = {"fecha_tasacion", "fecha_fein", "fecha_firma"}

ESQUEMA = """
CREATE TABLE IF NOT EXISTS expedientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente TEXT NOT NULL,
    perfil TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'estudio',
    precio REAL,
    importe_hipoteca REAL,
    comunidad TEXT,
    banco TEXT,
    fecha_tasacion TEXT,
    fecha_fein TEXT,
    fecha_firma TEXT,
    notas TEXT DEFAULT '',
    creado TEXT NOT NULL,
    actualizado TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS documentos (
    expediente_id INTEGER NOT NULL REFERENCES expedientes(id),
    documento TEXT NOT NULL,
    fecha_entrega TEXT NOT NULL,
    PRIMARY KEY (expediente_id, documento)
);
CREATE TABLE IF NOT EXISTS ofertas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expediente_id INTEGER NOT NULL REFERENCES expedientes(id),
    banco TEXT NOT NULL,
    tipo TEXT NOT NULL,
    importe REAL NOT NULL,
    plazo_anios INTEGER NOT NULL,
    tin REAL,
    diferencial REAL,
    anios_fijos INTEGER,
    comision_apertura REAL DEFAULT 0,
    coste_vinculaciones_anual REAL DEFAULT 0,
    rebaja_bonificaciones REAL DEFAULT 0,
    registrada TEXT NOT NULL
);
"""


def checklist(perfil: str) -> list[str]:
    if perfil not in DOCUMENTOS_POR_PERFIL:
        raise ValueError(f"Perfil '{perfil}' no válido. Opciones: {', '.join(PERFILES)}")
    return DOCUMENTOS_COMUNES + DOCUMENTOS_POR_PERFIL[perfil]


def _validar_fecha(valor: str) -> str:
    try:
        return date.fromisoformat(valor).isoformat()
    except ValueError:
        raise ValueError(f"Fecha '{valor}' no válida. Usá el formato AAAA-MM-DD.") from None


def _ahora() -> str:
    return datetime.now().isoformat(timespec="seconds")


class Expedientes:
    def __init__(self, ruta_db: str | Path):
        Path(ruta_db).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(ruta_db, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(ESQUEMA)

    # ----- expedientes -----

    def crear(self, cliente: str, perfil: str, precio=None, importe_hipoteca=None,
              comunidad=None, notas: str = "") -> dict:
        if not cliente.strip():
            raise ValueError("Indicá el nombre del cliente.")
        if perfil not in PERFILES:
            raise ValueError(f"Perfil '{perfil}' no válido. Opciones: {', '.join(PERFILES)}")
        ahora = _ahora()
        cur = self.db.execute(
            "INSERT INTO expedientes (cliente, perfil, precio, importe_hipoteca, comunidad, notas, creado, actualizado)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (cliente.strip(), perfil, precio, importe_hipoteca, comunidad, notas, ahora, ahora),
        )
        self.db.commit()
        return self.obtener(cur.lastrowid)

    def _fila(self, id: int) -> sqlite3.Row:
        fila = self.db.execute("SELECT * FROM expedientes WHERE id = ?", (id,)).fetchone()
        if fila is None:
            raise ValueError(f"No existe el expediente {id}.")
        return fila

    def obtener(self, id: int) -> dict:
        exp = dict(self._fila(id))
        entregados = self.documentos_entregados(id)
        requeridos = checklist(exp["perfil"])
        exp["documentos_entregados"] = entregados
        exp["documentos_pendientes"] = [d for d in requeridos if d not in entregados]
        exp["ofertas"] = self.ofertas(id)
        return exp

    def listar(self, estado: str | None = None) -> list[dict]:
        if estado is not None and estado not in ESTADOS:
            raise ValueError(f"Estado '{estado}' no válido. Opciones: {', '.join(ESTADOS)}")
        sql = "SELECT id, cliente, perfil, estado, precio, importe_hipoteca, banco, fecha_firma, actualizado FROM expedientes"
        params: tuple = ()
        if estado:
            sql += " WHERE estado = ?"
            params = (estado,)
        return [dict(f) for f in self.db.execute(sql + " ORDER BY id", params)]

    def actualizar(self, id: int, **cambios) -> dict:
        self._fila(id)
        cambios = {k: v for k, v in cambios.items() if v is not None}
        desconocidos = set(cambios) - CAMPOS_EDITABLES
        if desconocidos:
            raise ValueError(f"Campos no editables: {', '.join(sorted(desconocidos))}")
        if not cambios:
            raise ValueError("No indicaste ningún cambio.")
        if "estado" in cambios and cambios["estado"] not in ESTADOS:
            raise ValueError(f"Estado '{cambios['estado']}' no válido. Opciones: {', '.join(ESTADOS)}")
        for campo in CAMPOS_FECHA & set(cambios):
            cambios[campo] = _validar_fecha(cambios[campo])
        cambios["actualizado"] = _ahora()
        columnas = ", ".join(f"{k} = ?" for k in cambios)
        self.db.execute(f"UPDATE expedientes SET {columnas} WHERE id = ?", (*cambios.values(), id))
        self.db.commit()
        return self.obtener(id)

    # ----- documentos -----

    def documentos_entregados(self, id: int) -> list[str]:
        filas = self.db.execute(
            "SELECT documento FROM documentos WHERE expediente_id = ? ORDER BY fecha_entrega", (id,)
        )
        return [f["documento"] for f in filas]

    def registrar_documento(self, id: int, documento: str) -> dict:
        exp = self._fila(id)
        requeridos = checklist(exp["perfil"])
        # Acepta coincidencia parcial y sin tildes: "nominas" -> "Últimas 3 nóminas"
        buscado = normalizar(documento)
        candidatos = [d for d in requeridos if buscado in normalizar(d)]
        nombre = candidatos[0] if len(candidatos) == 1 else documento.strip()
        self.db.execute(
            "INSERT OR REPLACE INTO documentos (expediente_id, documento, fecha_entrega) VALUES (?, ?, ?)",
            (id, nombre, date.today().isoformat()),
        )
        self.db.execute("UPDATE expedientes SET actualizado = ? WHERE id = ?", (_ahora(), id))
        self.db.commit()
        return self.obtener(id)

    # ----- ofertas -----

    def registrar_oferta(self, id: int, banco: str, tipo: str, importe: float, plazo_anios: int,
                         tin=None, diferencial=None, anios_fijos=None, comision_apertura=0,
                         coste_vinculaciones_anual=0, rebaja_bonificaciones=0) -> dict:
        self._fila(id)
        if tipo not in ("fijo", "variable", "mixto"):
            raise ValueError("El tipo tiene que ser fijo, variable o mixto.")
        self.db.execute(
            "INSERT INTO ofertas (expediente_id, banco, tipo, importe, plazo_anios, tin, diferencial, anios_fijos,"
            " comision_apertura, coste_vinculaciones_anual, rebaja_bonificaciones, registrada)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (id, banco, tipo, importe, plazo_anios, tin, diferencial, anios_fijos,
             comision_apertura, coste_vinculaciones_anual, rebaja_bonificaciones, _ahora()),
        )
        self.db.execute("UPDATE expedientes SET actualizado = ? WHERE id = ?", (_ahora(), id))
        self.db.commit()
        return self.obtener(id)

    def ofertas(self, id: int) -> list[dict]:
        filas = self.db.execute("SELECT * FROM ofertas WHERE expediente_id = ? ORDER BY id", (id,))
        return [dict(f) for f in filas]

    # ----- alertas -----

    def alertas(self, config: dict, hoy: date | None = None, dias_aviso: int = 7) -> list[dict]:
        hoy = hoy or date.today()
        p = config["plazos"]
        alertas = []

        def agregar(exp, nivel, mensaje):
            alertas.append({"expediente": exp["id"], "cliente": exp["cliente"], "estado": exp["estado"],
                            "nivel": nivel, "mensaje": mensaje})

        filas = self.db.execute(
            "SELECT * FROM expedientes WHERE estado NOT IN ('firmado', 'descartado') ORDER BY id"
        ).fetchall()
        for exp in filas:
            fein = date.fromisoformat(exp["fecha_fein"]) if exp["fecha_fein"] else None
            firma = date.fromisoformat(exp["fecha_firma"]) if exp["fecha_firma"] else None
            tasacion = date.fromisoformat(exp["fecha_tasacion"]) if exp["fecha_tasacion"] else None

            if fein and firma and (firma - fein).days < p["dias_minimos_fein_firma"]:
                agregar(exp, "critica",
                        f"Entre la FEIN ({fein}) y la firma ({firma}) hay {(firma - fein).days} días: "
                        f"la Ley 5/2019 exige al menos {p['dias_minimos_fein_firma']} días naturales.")
            if firma:
                faltan = (firma - hoy).days
                if faltan < 0:
                    agregar(exp, "alta", f"La firma estaba prevista el {firma} y el expediente no figura como firmado.")
                elif faltan <= dias_aviso:
                    agregar(exp, "media", f"Firma en {faltan} días ({firma}).")
            if tasacion and (hoy - tasacion).days > p["validez_tasacion_dias"]:
                agregar(exp, "media",
                        f"La tasación tiene {(hoy - tasacion).days} días: el banco podría pedir actualizarla.")
            if exp["estado"] in ("estudio", "documentacion"):
                pendientes = [d for d in checklist(exp["perfil"]) if d not in self.documentos_entregados(exp["id"])]
                if pendientes:
                    agregar(exp, "baja", f"Faltan {len(pendientes)} documentos: {', '.join(pendientes[:3])}"
                                         + ("…" if len(pendientes) > 3 else ""))
            sin_mov = (hoy - datetime.fromisoformat(exp["actualizado"]).date()).days
            if sin_mov > p["dias_sin_movimiento"]:
                agregar(exp, "baja", f"Sin movimiento hace {sin_mov} días.")

        orden = {"critica": 0, "alta": 1, "media": 2, "baja": 3}
        return sorted(alertas, key=lambda a: (orden[a["nivel"]], a["expediente"]))

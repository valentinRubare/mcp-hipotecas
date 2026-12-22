"""Carga de la configuración (config.json) y normalización de nombres."""

import json
import os
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent

ALIAS_COMUNIDADES = {
    "valencia": "comunitat_valenciana",
    "comunidad_valenciana": "comunitat_valenciana",
    "baleares": "illes_balears",
    "islas_baleares": "illes_balears",
    "comunidad_de_madrid": "madrid",
    "catalunya": "cataluna",
    "euskadi": "pais_vasco",
    "region_de_murcia": "murcia",
    "principado_de_asturias": "asturias",
    "castilla_leon": "castilla_y_leon",
}


def cargar_config(ruta: str | Path | None = None) -> dict:
    ruta = Path(ruta or os.environ.get("HIPOTECAS_CONFIG") or RAIZ / "config.json")
    return json.loads(ruta.read_text(encoding="utf-8"))


def normalizar(texto: str) -> str:
    """'Castilla-La Mancha' -> 'castilla_la_mancha'."""
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return "_".join(sin_tildes.lower().replace("-", " ").split())


def clave_comunidad(comunidad: str, config: dict) -> str:
    clave = normalizar(comunidad)
    clave = ALIAS_COMUNIDADES.get(clave, clave)
    if clave not in config["impuestos"]["itp"]:
        validas = ", ".join(sorted(config["impuestos"]["itp"]))
        raise ValueError(f"Comunidad '{comunidad}' no reconocida. Opciones: {validas}")
    return clave

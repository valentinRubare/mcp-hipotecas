"""Servidor MCP para intermediarios hipotecarios en España.

Le da a una app de IA (por ejemplo Claude Desktop) herramientas para:
  v1: calcular cuotas, estimar gastos de compraventa, hacer estudios de
      viabilidad, generar checklists de documentación y llevar expedientes.
  v2: registrar y comparar ofertas de bancos, y avisar de plazos.

Los datos se guardan en local (SQLite). Los cálculos son orientativos.
"""

import functools
import json
import os
from typing import Literal

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from hipotecas import calculos
from hipotecas.config import RAIZ, cargar_config
from hipotecas.expedientes import Expedientes, checklist

CONFIG = cargar_config()
REPO = Expedientes(os.environ.get("HIPOTECAS_DB") or RAIZ / "datos" / "hipotecas.db")

mcp = MCPServer(
    "hipotecas",
    instructions=(
        "Herramientas para un intermediario hipotecario en España. Los resultados son estimaciones "
        "orientativas: aclaralo al presentar cifras y recordá que la decisión final es del intermediario y del banco."
    ),
)

def herramienta(fn):
    """Registra la función como tool y convierte los errores de validación en mensajes claros para la IA."""

    @functools.wraps(fn)
    def envoltura(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except ValueError as e:
            raise ToolError(str(e)) from e

    return mcp.tool()(envoltura)


Perfil = Literal["asalariado", "funcionario", "autonomo", "no_residente"]
TipoVivienda = Literal["segunda_mano", "obra_nueva"]
Uso = Literal["vivienda_habitual", "segunda_residencia"]
TipoInteres = Literal["fijo", "variable", "mixto"]
Estado = Literal["estudio", "documentacion", "enviado_bancos", "tasacion", "fein", "notaria", "firmado", "descartado"]


# ======================= v1: cálculos =======================

@herramienta
def calcular_cuota(
    importe: float,
    plazo_anios: int,
    tipo: TipoInteres = "fijo",
    tin: float | None = None,
    diferencial: float | None = None,
    anios_fijos: int | None = None,
) -> dict:
    """Calcula la cuota mensual y los intereses totales de una hipoteca.

    - fijo: indicar tin (% anual).
    - variable: indicar diferencial sobre el Euríbor (se usa el Euríbor de la configuración).
    - mixto: indicar tin del tramo fijo, anios_fijos y diferencial del tramo variable.
    """
    return calculos.simular_prestamo(
        importe, plazo_anios, tipo, CONFIG["euribor_12m"],
        tin=tin, diferencial=diferencial, anios_fijos=anios_fijos,
    )


@herramienta
def gastos_compraventa(precio: float, comunidad: str, tipo_vivienda: TipoVivienda = "segunda_mano") -> dict:
    """Estima los impuestos (ITP o IVA + AJD) y gastos de compraventa que paga el comprador,
    según la comunidad autónoma (por ejemplo: Madrid, Cataluña, Andalucía, Comunitat Valenciana)."""
    return calculos.gastos_compraventa(precio, comunidad, tipo_vivienda, CONFIG)


@herramienta
def estudio_viabilidad(
    ingresos_netos_mensuales: float,
    precio: float,
    ahorros: float,
    comunidad: str,
    deudas_mensuales: float = 0,
    tipo_vivienda: TipoVivienda = "segunda_mano",
    uso: Uso = "vivienda_habitual",
    plazo_anios: int = 30,
    tin: float | None = None,
    edad_mayor_titular: int | None = None,
    perfil: Perfil | None = None,
) -> dict:
    """Estudio rápido de viabilidad de una hipoteca: gastos, hipoteca necesaria, % de financiación (LTV),
    ratio de endeudamiento, edad al terminar, hipoteca máxima por ingresos, sugerencias y bancos que encajan.
    Los ingresos son netos mensuales de todos los titulares juntos. Si no se indica tin, usa el de referencia."""
    return calculos.estudio_viabilidad(
        ingresos_netos_mensuales, precio, ahorros, comunidad, CONFIG,
        deudas_mensuales=deudas_mensuales, tipo_vivienda=tipo_vivienda, uso=uso,
        plazo_anios=plazo_anios, tin=tin, edad_mayor_titular=edad_mayor_titular, perfil=perfil,
    )


@herramienta
def checklist_documentacion(perfil: Perfil, expediente_id: int | None = None) -> dict:
    """Lista de documentos que hay que pedirle al cliente según su perfil.
    Si se indica expediente_id, separa lo ya entregado de lo pendiente."""
    if expediente_id is None:
        return {"perfil": perfil, "documentos": checklist(perfil)}
    exp = REPO.obtener(expediente_id)
    return {
        "expediente": expediente_id,
        "cliente": exp["cliente"],
        "perfil": exp["perfil"],
        "entregados": exp["documentos_entregados"],
        "pendientes": exp["documentos_pendientes"],
    }


# ======================= v1: expedientes =======================

@herramienta
def crear_expediente(
    cliente: str,
    perfil: Perfil,
    precio: float | None = None,
    importe_hipoteca: float | None = None,
    comunidad: str | None = None,
    notas: str = "",
) -> dict:
    """Crea el expediente de un cliente nuevo (empieza en estado 'estudio')."""
    return REPO.crear(cliente, perfil, precio, importe_hipoteca, comunidad, notas)


@herramienta
def listar_expedientes(estado: Estado | None = None) -> dict:
    """Lista los expedientes, opcionalmente filtrados por estado."""
    expedientes = REPO.listar(estado)
    return {"total": len(expedientes), "expedientes": expedientes}


@herramienta
def ver_expediente(expediente_id: int) -> dict:
    """Muestra un expediente completo: datos, documentos entregados y pendientes, y ofertas."""
    return REPO.obtener(expediente_id)


@herramienta
def actualizar_expediente(
    expediente_id: int,
    estado: Estado | None = None,
    banco: str | None = None,
    precio: float | None = None,
    importe_hipoteca: float | None = None,
    comunidad: str | None = None,
    fecha_tasacion: str | None = None,
    fecha_fein: str | None = None,
    fecha_firma: str | None = None,
    notas: str | None = None,
) -> dict:
    """Actualiza datos de un expediente. Las fechas van en formato AAAA-MM-DD.
    Estados: estudio → documentacion → enviado_bancos → tasacion → fein → notaria → firmado (o descartado)."""
    return REPO.actualizar(
        expediente_id, estado=estado, banco=banco, precio=precio, importe_hipoteca=importe_hipoteca,
        comunidad=comunidad, fecha_tasacion=fecha_tasacion, fecha_fein=fecha_fein,
        fecha_firma=fecha_firma, notas=notas,
    )


@herramienta
def registrar_documento(expediente_id: int, documento: str) -> dict:
    """Marca un documento como entregado por el cliente (por ejemplo 'nóminas' o 'vida laboral')."""
    return REPO.registrar_documento(expediente_id, documento)


# ======================= v2: ofertas y plazos =======================

@herramienta
def registrar_oferta(
    expediente_id: int,
    banco: str,
    tipo: TipoInteres,
    importe: float,
    plazo_anios: int,
    tin: float | None = None,
    diferencial: float | None = None,
    anios_fijos: int | None = None,
    comision_apertura: float = 0,
    coste_vinculaciones_anual: float = 0,
    rebaja_bonificaciones: float = 0,
) -> dict:
    """Guarda la oferta de un banco en un expediente.
    coste_vinculaciones_anual: lo que cuestan por año los productos exigidos (seguros, etc.).
    rebaja_bonificaciones: cuántos puntos porcentuales baja el tipo por contratar esos productos."""
    return REPO.registrar_oferta(
        expediente_id, banco, tipo, importe, plazo_anios, tin, diferencial, anios_fijos,
        comision_apertura, coste_vinculaciones_anual, rebaja_bonificaciones,
    )


@herramienta
def comparar_ofertas(expediente_id: int) -> dict:
    """Compara las ofertas registradas de un expediente por coste total (intereses + comisión + vinculaciones)
    y calcula si las bonificaciones compensan."""
    ofertas = REPO.ofertas(expediente_id)
    if not ofertas:
        raise ValueError(f"El expediente {expediente_id} no tiene ofertas. Registralas con registrar_oferta.")
    return calculos.comparar_ofertas(ofertas, CONFIG["euribor_12m"])


@herramienta
def alertas_plazos(dias_aviso: int = 7) -> dict:
    """Revisa todos los expedientes abiertos y avisa de: plazo legal FEIN-firma (10 días), firmas próximas
    o vencidas, tasaciones antiguas, documentación pendiente y expedientes sin movimiento."""
    alertas = REPO.alertas(CONFIG, dias_aviso=dias_aviso)
    return {"total": len(alertas), "alertas": alertas}


# ======================= Resources =======================

@mcp.resource("hipotecas://configuracion")
def recurso_configuracion() -> str:
    """Euríbor, TIN de referencia, límites de financiación y plazos usados en los cálculos."""
    datos = {k: CONFIG[k] for k in ("_aviso", "euribor_12m", "euribor_fecha", "tin_referencia_fijo", "limites", "plazos")}
    return json.dumps(datos, ensure_ascii=False, indent=2)


@mcp.resource("hipotecas://bancos")
def recurso_bancos() -> str:
    """Políticas de riesgo de los bancos configurados (LTV máximo, endeudamiento, perfiles aceptados)."""
    return json.dumps(CONFIG["bancos"], ensure_ascii=False, indent=2)


@mcp.resource("hipotecas://itp")
def recurso_itp() -> str:
    """Tipos orientativos de ITP por comunidad autónoma, IVA y AJD de obra nueva."""
    return json.dumps(CONFIG["impuestos"], ensure_ascii=False, indent=2)


# ======================= Prompts =======================

@mcp.prompt()
def estudio_cliente(expediente_id: int) -> str:
    """Prepara un estudio completo del expediente para el intermediario."""
    return (
        f"Revisá el expediente {expediente_id} con ver_expediente. Si tiene precio y comunidad, hacé un "
        "estudio_viabilidad (preguntame los ingresos, ahorros y deudas si no están en las notas). "
        "Después resumí: veredicto, cifras clave, riesgos, documentación pendiente y próximos pasos. "
        "Aclarar que las cifras son orientativas."
    )


@mcp.prompt()
def email_documentacion(expediente_id: int) -> str:
    """Redacta un email al cliente pidiendo la documentación que falta."""
    return (
        f"Usá checklist_documentacion con el expediente {expediente_id} y redactá un email breve, cordial y en "
        "español de España para el cliente, con la lista de documentos pendientes en viñetas y "
        "una frase explicando para qué se necesitan. Firmalo como 'Tu asesor hipotecario'."
    )


if __name__ == "__main__":
    mcp.run()

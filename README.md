# MCP Hipotecas

Servidor **MCP (Model Context Protocol)** en Python para **intermediarios hipotecarios en España**. Conectado a una app de IA como **Claude Desktop**, permite hacer en lenguaje natural el trabajo repetitivo del día a día: estudios de viabilidad, cálculo de cuotas y gastos, documentación de clientes, comparación de ofertas de bancos y control de plazos.

> ⚠️ Las cifras son **estimaciones orientativas**. Los tipos de ITP, el Euríbor, los gastos y las políticas de los bancos se configuran en `config.json` y deben revisarse antes de usarlo con clientes reales. Los bancos y clientes de ejemplo son **ficticios**.

```
┌──────────────────┐   MCP (stdio)   ┌───────────────────────────┐     ┌──────────────────────┐
│  Claude Desktop  │ ◄─────────────► │ servidor.py (servidor MCP)│ ──► │ hipotecas/calculos.py │
│  (host/cliente)  │                 │  tools · resources ·      │     │ hipotecas/expedientes │
└──────────────────┘                 │  prompts                  │     │  └─ datos/*.db (SQLite)│
                                     └───────────────────────────┘     │ config.json           │
                                                                       └──────────────────────┘
```

## Herramientas

### Versión 1: estudio del cliente y expedientes

| Tool | Qué hace |
|------|----------|
| `estudio_viabilidad` | Con ingresos, ahorros, deudas y precio calcula gastos, hipoteca necesaria, % de financiación (LTV), ratio de endeudamiento, edad al terminar, hipoteca máxima por ingresos, sugerencias y bancos que encajan |
| `calcular_cuota` | Cuota e intereses de una hipoteca **fija**, **variable** (Euríbor + diferencial) o **mixta** |
| `gastos_compraventa` | Impuestos (ITP o IVA + AJD) y gastos que paga el comprador, según la comunidad autónoma |
| `checklist_documentacion` | Documentos a pedir según el perfil (asalariado, funcionario, autónomo, no residente) y qué falta en cada expediente |
| `crear_expediente` · `listar_expedientes` · `ver_expediente` · `actualizar_expediente` | Seguimiento de cada cliente por estado: estudio → documentación → enviado a bancos → tasación → FEIN → notaría → firmado |
| `registrar_documento` | Marca un documento como entregado |

### Versión 2: ofertas y plazos

| Tool | Qué hace |
|------|----------|
| `registrar_oferta` | Guarda la oferta de un banco: tipo, TIN o diferencial, comisión, coste de vinculaciones y rebaja por bonificaciones |
| `comparar_ofertas` | Ordena las ofertas por **coste total** (intereses + comisión + vinculaciones) y calcula si las bonificaciones compensan |
| `alertas_plazos` | Avisa si entre la FEIN y la firma hay menos de 10 días (Ley 5/2019), firmas próximas o vencidas, tasaciones antiguas, documentación pendiente y expedientes parados |

### Resources y prompts

- **Resources:** `hipotecas://configuracion` (Euríbor, límites, plazos), `hipotecas://bancos` (políticas de riesgo) e `hipotecas://itp` (impuestos por comunidad).
- **Prompts:** `estudio_cliente` (resumen completo de un expediente) y `email_documentacion` (email al cliente pidiendo lo que falta).

## Ejemplos de uso

> **Intermediario:** Pareja asalariada en Madrid, 3.800 € netos al mes entre los dos, 60.000 € ahorrados, sin deudas. Quieren un piso de segunda mano de 250.000 €. ¿Es viable?
>
> **Claude** *(usa `estudio_viabilidad`)*: Con gastos de unos 16.800 € necesitan una hipoteca de 206.800 € (82,7% del precio), por encima del 80% habitual. Les faltan unos 6.800 € de ahorro. La cuota sería de unos 861 €/mes, un 22,7% de sus ingresos, así que por ingresos sí encajan…

> **Intermediario:** Compará las ofertas del expediente de Marta.
>
> **Claude** *(usa `comparar_ofertas`)*: La más barata en coste total es la mixta del Banco Ejemplo B…

> **Intermediario:** ¿Qué tengo que vigilar esta semana?
>
> **Claude** *(usa `alertas_plazos`)*: ⚠️ En el expediente de Marta hay solo 6 días entre la FEIN y la firma: la ley exige al menos 10…

## Instalación (Windows)

Requisitos: Python 3.10 o superior.

```bash
cd D:\mcp\mcp-hipotecas
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
pytest                      # 16 tests
python datos_ejemplo.py     # opcional: carga 3 expedientes ficticios para probar
```

En macOS / Linux, activá el entorno con `source .venv/bin/activate`.

## Conectarlo a Claude Desktop

1. En Claude Desktop: **Configuración → Desarrollador → Editar configuración** (`claude_desktop_config.json`).
2. Agregá el servidor (está en `claude_desktop_config.example.json`; cambiá las rutas si lo pusiste en otra carpeta):

```json
{
  "mcpServers": {
    "hipotecas": {
      "command": "D:\\mcp\\mcp-hipotecas\\.venv\\Scripts\\python.exe",
      "args": ["D:\\mcp\\mcp-hipotecas\\servidor.py"]
    }
  }
}
```

3. Cerrá Claude Desktop por completo y volvé a abrirlo.

## Configuración

Todo lo que cambia con el tiempo está en `config.json`: Euríbor, TIN de referencia, % máximo de financiación por uso, ratio de endeudamiento, edad máxima, ITP por comunidad, IVA/AJD, gastos estimados, plazos de alertas y políticas de los bancos.

## Privacidad

Los datos de los clientes se guardan **solo en local** (`datos/hipotecas.db`, excluido de Git). El servidor no envía información a ningún servicio externo; la app de IA solo recibe lo que devuelven las herramientas.

## Estructura

```
servidor.py            # capa MCP: tools, resources y prompts
hipotecas/calculos.py  # cuota, gastos, viabilidad, comparación de ofertas
hipotecas/expedientes.py  # SQLite: expedientes, documentos, ofertas, alertas
hipotecas/config.py    # carga de config.json y normalización de comunidades
config.json            # parámetros editables
datos_ejemplo.py       # expedientes ficticios para la demo
tests/                 # pytest
```

## Tecnologías

Python · [SDK oficial de MCP](https://github.com/modelcontextprotocol/python-sdk) · SQLite · pytest · Claude Desktop

## Autor

**Valentin Rubare** · Full Stack & AI Developer
[LinkedIn](https://www.linkedin.com/in/valentin-rubare-346018247/) · [Portafolio](https://valentin-rubare.vercel.app/)

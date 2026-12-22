# MCP Hipotecas

Extensión para **Claude Desktop** pensada para **brokers e intermediarios hipotecarios en España**. Se escribe el caso en lenguaje normal y ayuda a ver si es viable, calcular cuotas y gastos, comparar las ofertas de los bancos y seguir cada expediente hasta la firma.

### 👉 [Descargar la última versión](https://github.com/valentinRubare/mcp-hipotecas/releases/latest)

> ⚠️ Las cifras son **estimaciones orientativas** y no sustituyen el análisis del banco. Revisa el Euríbor, los impuestos y las políticas de los bancos antes de usarlas con un cliente.

## Instalación

1. Instala [Claude Desktop](https://claude.ai/download) (Windows o Mac).
2. Descarga `mcp-hipotecas.mcpb` desde [Releases](https://github.com/valentinRubare/mcp-hipotecas/releases/latest), haz doble clic y pulsa **Instalar**.
3. En un chat nuevo escribe: *"Configuremos MCP Hipotecas"*.

## Primeros pasos: qué datos necesita

Claude los va preguntando y los guarda. También se pueden dar directamente:

| Dato | Ejemplo de mensaje |
|------|--------------------|
| Euríbor a 12 meses y tipo fijo de referencia | *"El Euríbor está al X % y el fijo de referencia al Y %. Guárdalos."* |
| Tus bancos | *"El Banco X financia hasta el 80 %, admite un 35 % de endeudamiento y acepta asalariados y funcionarios."* |
| ITP reducido de tu comunidad (opcional) | *"Agrega el ITP reducido para jóvenes en mi comunidad: X % hasta 35 años."* |

Conviene actualizar los intereses cada mes. Con *"Revisa la configuración"* se ve qué falta o está desactualizado.

## Ejemplo de uso

Caso ficticio, con los valores de fábrica (Euríbor 2,2 % y fijo de referencia 2,9 %):

> **Broker:** Pareja asalariada, ganan 3.900 € netos al mes, pagan 150 € de otras deudas y tienen 70.000 € ahorrados. Quieren un piso de segunda mano de 240.000 € en Madrid. ¿Es viable?
>
> **Claude:** Sí. Con 16.200 € de gastos necesitan una hipoteca de 186.200 €: el 77,6 % del precio (límite 80 %) y un endeudamiento del 23,7 % (límite 35 %).

Al comparar tres ofertas inventadas a 30 años, la del interés fijo más bajo resulta la más cara:

| Oferta | Intereses | Comisión y productos | Coste total |
|--------|----------:|---------------------:|------------:|
| Banco B, fijo 2,85 % | 91.016 € | 6.000 € | **97.016 €** |
| Banco C, mixto (2,30 % cinco años, luego Euríbor + 0,75) | 87.914 € | 12.900 € | 100.814 € |
| Banco A, fijo 2,60 % | 82.156 € | 19.500 € | 101.656 € |

## Qué puede hacer

| Área | Funciones |
|------|-----------|
| **Estudio del cliente** | Precalificación con semáforo, viabilidad, precio máximo, cuotas (fija, variable y mixta), impuestos y gastos de compraventa |
| **Ayudas** | Requisitos del aval ICO y tipos reducidos de ITP que hayas configurado |
| **Bancos y ofertas** | Comparación por coste total, recomendación según tus casos anteriores y probabilidad orientativa de aprobación |
| **Cambio de hipoteca** | Subrogación o cambio de banco: ahorro neto y meses para recuperar los costes |
| **Expedientes** | Estados, arras, documentos entregados y pendientes, contactos y notas |
| **Alertas** | Firmas próximas, plazo legal entre FEIN y firma, límite de arras y documentos por vencer |
| **Cumplimiento** | Registro y auditoría de requisitos (información previa, honorarios, RGPD, FEIN, FiAE, acta notarial) e informe de trazabilidad |
| **Cartera** | Importar Excel o CSV, estadísticas de cierre, volumen firmado y motivos de rechazo |

La extensión compara las ofertas que tú cargas: no consulta los tipos de los bancos en internet.

## Datos de ejemplo: bórralos para usar casos reales

La extensión trae **3 bancos ficticios** ("Banco Ejemplo A, B y C") y, si lo pides, **clientes de ejemplo** para probarla. Son inventados.

Cuando quieras trabajar con tus casos reales, escribe en un chat: *"Borra los datos de ejemplo"*. Claude pide confirmación y elimina los clientes, aprendizajes y bancos ficticios. Tus datos reales no se tocan.

## 🔒 Privacidad

- **No escribas DNI, nombres, teléfonos, cuentas bancarias ni otros datos sensibles.** No hacen falta: para calcular basta con perfil, ingresos, deudas, ahorros, edad, precio y comunidad. Usa una referencia como "Cliente 12".
- La base de datos se guarda en tu ordenador.
- Lo que escribas en el chat, los archivos que adjuntes y las respuestas de la extensión **los procesa Claude**.

## Para desarrolladores

Servidor [MCP](https://modelcontextprotocol.io) en **Node.js** (18 o superior) con 42 herramientas, además de recursos y prompts. Los datos se guardan en archivos JSON locales.

```bash
git clone https://github.com/valentinRubare/mcp-hipotecas.git
cd mcp-hipotecas
npm install
npm test             # pruebas automáticas, en una carpeta temporal
npm run build        # genera dist/index.mjs
```

Para generar el instalador `.mcpb`:

```bash
npm install -g @anthropic-ai/mcpb
npm run pack
```

```
server/index.js         # servidor MCP: herramientas, recursos y prompts
server/calculos.js      # cuotas, gastos, viabilidad y comparación de ofertas
server/asesoria.js      # precalificación, ayudas y cambio de hipoteca
server/expedientes.js   # expedientes, documentos, arras, cumplimiento y alertas
server/aprendizaje.js   # recomendación de bancos, estimaciones y estadísticas
server/importacion.js   # Excel, CSV y datos extraídos de textos
server/ajustes.js       # cambios de configuración desde el chat
server/config.js        # valores de fábrica y cambios del usuario
server/ejemplos.js      # datos ficticios de prueba
config.json             # valores de fábrica
manifest.json           # descripción de la extensión
tests/                  # pruebas
version-python/         # primera versión, en Python (12 herramientas)
```

## Autor

**Valentin Rubare** · Full Stack & AI Developer
[LinkedIn](https://www.linkedin.com/in/valentin-rubare-346018247/) · [Portafolio](https://valentin-rubare.vercel.app/)

Proyecto independiente, sin relación oficial con Anthropic.

// Servidor MCP: herramientas, recursos y prompts.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  actualizarItp,
  actualizarMercado,
  actualizarParametro,
  configurarBanco,
  restablecerParametro,
  revisarConfiguracion,
  verConfiguracion,
} from "./ajustes.js";
import { caracteristicas, estadisticasCartera, estimarAprobacion, recomendarBancos } from "./aprendizaje.js";
import { comprobarAyudas, estudioCambioHipoteca, precalificarLead } from "./asesoria.js";
import { calcularHipoteca, compararOfertas, estudioViabilidad, gastosCompraventa } from "./calculos.js";
import { Configuracion, cargarConfigBase } from "./config.js";
import { cargarDatosEjemplo } from "./ejemplos.js";
import { Expedientes, NOMBRES_DOCUMENTO, TIPOS_EVENTO, documentosPara } from "./expedientes.js";
import {
  CAMPOS_IMPORTABLES,
  analizarImportados,
  aplicarImportacion,
  detectarColumnas,
  leerPlanilla,
  prepararImportacion,
} from "./importacion.js";

const ARCHIVO_PREFERENCIAS = join(homedir(), ".mcp-hipotecas.json");
const esCarpeta = (e) => {
  try {
    return statSync(e).isDirectory();
  } catch {
    return false;
  }
};

function carpetaBase() {
  const e = process.env.HIPOTECAS_CARPETA?.trim();
  if (e && !e.includes("${")) {
    return e;
  }
  try {
    const carpeta = JSON.parse(readFileSync(ARCHIVO_PREFERENCIAS, "utf-8")).carpeta;
    if (carpeta) {
      return carpeta;
    }
  } catch {}
  return (
    ["OneDrive/Documentos", "OneDrive/Documents", "Documentos", "Documents"]
      .map((n) => join(homedir(), n))
      .find(esCarpeta) ?? join(homedir(), "Documents")
  );
}
let carpetaDatos = join(carpetaBase(), "MCP Hipotecas");
let configuracion = new Configuracion(join(carpetaDatos, "configuracion.json"), cargarConfigBase());
let config = configuracion.config;
let expedientes = new Expedientes(join(carpetaDatos, "expedientes.json"));
if (process.env.CARGAR_EJEMPLOS === "true" && expedientes.vacio) {
  cargarDatosEjemplo(expedientes, config);
}
const servidor = new McpServer(
  {
    name: "mcp-hipotecas",
    version: "4.3.0",
  },
  {
    instructions:
      "Herramientas para un intermediario hipotecario en España. Los resultados son estimaciones orientativas: aclaralo al presentar cifras y recordá que la decisión final es del intermediario y del banco. Antes de sugerir a qué bancos enviar un caso, usá recomendar_bancos para ver qué pasó en casos parecidos. Cuando el usuario cuente la respuesta de un banco, guardala con registrar_resultado; cuando cuente algo útil sobre un banco o un tipo de cliente, ofrecé guardarlo con guardar_aprendizaje. Al hablar del historial, decí 'en casos parecidos pasó…', nunca 'este cliente será aprobado'. Con un cliente nuevo, empezá por precalificar_lead. Si el usuario adjunta un documento (nómina, IRPF, vida laboral, nota simple, DNI, tasación, arras), leelo, extraé los datos y las fechas y guardalos con registrar_datos_documento. Recordá registrar las obligaciones legales (información previa, honorarios, FEIN…) con registrar_cumplimiento. CONFIGURACIÓN: al empezar a trabajar en una conversación, llamá una vez a revisar_configuracion. Si hay pendientes de prioridad alta (por ejemplo, el Euríbor desactualizado), preguntale al usuario el dato antes de calcular hipotecas variables o mixtas, de a una pregunta por vez, y guardalo. Cuando el usuario mencione un cambio de condiciones (Euríbor, TIN, ITP, políticas de un banco, ayudas), guardalo con actualizar_mercado, actualizar_itp, configurar_banco o actualizar_parametro y confirmale qué cambió. IMPORTAR: si el usuario da la ruta de un Excel o CSV, usá importar_planilla; si adjunta o pega un PDF, un email, un WhatsApp o notas, extraé vos los clientes, resultados de bancos, políticas de bancos y aprendizajes y usá importar_registros. Siempre primero sin confirmar (vista previa), mostrale el resumen, y solo con su OK confirmá. No importes DNI, teléfonos, emails ni direcciones. Si todavía no hay expedientes, ofrecé cargar datos de ejemplo ficticios (cargar_datos_ejemplo) para probar, o importar los clientes reales. Para ver o cambiar dónde se guardan los datos, usá carpeta_datos.",
  },
);
const perfilSchema = z.enum(["asalariado", "funcionario", "autonomo", "no_residente"]);
const tipoViviendaSchema = z.enum(["segunda_mano", "obra_nueva"]);
const usoSchema = z.enum(["vivienda_habitual", "segunda_residencia"]);
const tipoHipotecaSchema = z.enum(["fijo", "variable", "mixto"]);
const estadoSchema = z.enum([
  "estudio",
  "documentacion",
  "enviado_bancos",
  "tasacion",
  "fein",
  "notaria",
  "firmado",
  "descartado",
]);
const fechaSchema = z.string().describe("Fecha en formato AAAA-MM-DD");

function herramienta(nombre, descripcion, esquema, accion) {
  servidor.registerTool(
    nombre,
    {
      description: descripcion,
      inputSchema: esquema,
    },
    async (r) => {
      try {
        config = configuracion.config;
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(await accion(r), null, 2),
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: error.message,
            },
          ],
        };
      }
    },
  );
}

herramienta(
  "calcular_cuota",
  "Calcula la cuota mensual y los intereses totales de una hipoteca. fijo: indicar tin (% anual). variable: indicar diferencial sobre el Euríbor (se usa el Euríbor configurado). mixto: indicar tin del tramo fijo, anios_fijos y diferencial del tramo variable.",
  {
    importe: z.number().positive(),
    plazo_anios: z.number().int().min(1).max(40),
    tipo: tipoHipotecaSchema.default("fijo"),
    tin: z.number().optional(),
    diferencial: z.number().optional(),
    anios_fijos: z.number().int().optional(),
  },
  (args) =>
    calcularHipoteca({
      capital: args.importe,
      plazoAnios: args.plazo_anios,
      tipo: args.tipo,
      euribor: config.euribor_12m,
      tin: args.tin,
      diferencial: args.diferencial,
      aniosFijos: args.anios_fijos,
    }),
);

herramienta(
  "gastos_compraventa",
  "Estima los impuestos (ITP o IVA + AJD) y gastos de compraventa que paga el comprador según la comunidad autónoma (por ejemplo: Madrid, Cataluña, Andalucía, Comunitat Valenciana).",
  {
    precio: z.number().positive(),
    comunidad: z.string(),
    tipo_vivienda: tipoViviendaSchema.default("segunda_mano"),
  },
  (args) => gastosCompraventa(args.precio, args.comunidad, args.tipo_vivienda, config),
);

herramienta(
  "estudio_viabilidad",
  "Estudio rápido de viabilidad de una hipoteca: gastos, hipoteca necesaria, % de financiación (LTV), ratio de endeudamiento, edad al terminar, hipoteca máxima por ingresos, sugerencias y bancos que encajan. Los ingresos son netos mensuales de todos los titulares juntos. Si no se indica tin, usa el TIN de referencia configurado.",
  {
    ingresos_netos_mensuales: z.number().positive(),
    precio: z.number().positive(),
    ahorros: z.number().min(0),
    comunidad: z.string(),
    deudas_mensuales: z.number().min(0).default(0),
    tipo_vivienda: tipoViviendaSchema.default("segunda_mano"),
    uso: usoSchema.default("vivienda_habitual"),
    plazo_anios: z.number().int().default(30),
    tin: z.number().optional(),
    edad_mayor_titular: z.number().int().optional(),
    perfil: perfilSchema.optional(),
  },
  (args) =>
    estudioViabilidad(
      {
        ingresosNetosMensuales: args.ingresos_netos_mensuales,
        precio: args.precio,
        ahorros: args.ahorros,
        comunidad: args.comunidad,
        deudasMensuales: args.deudas_mensuales,
        tipoVivienda: args.tipo_vivienda,
        uso: args.uso,
        plazoAnios: args.plazo_anios,
        tin: args.tin,
        edadMayorTitular: args.edad_mayor_titular,
        perfil: args.perfil,
      },
      config,
    ),
);

herramienta(
  "checklist_documentacion",
  "Lista de documentos que hay que pedirle al cliente según su perfil. Si se indica expediente_id, separa lo ya entregado de lo pendiente.",
  {
    perfil: perfilSchema.optional(),
    expediente_id: z.number().int().optional(),
  },
  (args) => {
    if (args.expediente_id == null) {
      if (!args.perfil) {
        throw new Error("Indicá el perfil o el expediente_id.");
      }
      return {
        perfil: args.perfil,
        documentos: documentosPara(args.perfil),
      };
    }
    const t = expedientes.obtener(args.expediente_id);
    return {
      expediente: t.id,
      cliente: t.cliente,
      perfil: t.perfil,
      entregados: t.documentos_entregados,
      pendientes: t.documentos_pendientes,
    };
  },
);

herramienta(
  "crear_expediente",
  "Crea el expediente de un cliente nuevo (empieza en estado 'estudio').",
  {
    cliente: z.string(),
    perfil: perfilSchema,
    precio: z.number().positive().optional(),
    importe_hipoteca: z.number().positive().optional(),
    comunidad: z.string().optional(),
    ingresos_netos_mensuales: z
      .number()
      .positive()
      .optional()
      .describe("Netos al mes, de todos los titulares"),
    deudas_mensuales: z.number().min(0).default(0),
    plazo_anios: z.number().int().min(1).max(40).default(30),
    notas: z.string().default(""),
  },
  (args) => expedientes.crear(args),
);

herramienta(
  "listar_expedientes",
  "Lista los expedientes, opcionalmente filtrados por estado.",
  {
    estado: estadoSchema.optional(),
  },
  (args) => {
    const t = expedientes.listar(args.estado);
    return {
      total: t.length,
      expedientes: t,
    };
  },
);

herramienta(
  "ver_expediente",
  "Muestra un expediente completo: datos, documentos entregados y pendientes, y ofertas.",
  {
    expediente_id: z.number().int(),
  },
  (args) => expedientes.obtener(args.expediente_id),
);

herramienta(
  "actualizar_expediente",
  "Actualiza datos de un expediente. Fechas en formato AAAA-MM-DD. Estados: estudio → documentacion → enviado_bancos → tasacion → fein → notaria → firmado (o descartado).",
  {
    expediente_id: z.number().int(),
    estado: estadoSchema.optional(),
    banco: z.string().optional(),
    precio: z.number().positive().optional(),
    importe_hipoteca: z.number().positive().optional(),
    comunidad: z.string().optional(),
    ingresos_netos_mensuales: z.number().positive().optional(),
    deudas_mensuales: z.number().min(0).optional(),
    plazo_anios: z.number().int().min(1).max(40).optional(),
    fecha_tasacion: fechaSchema.optional(),
    fecha_fein: fechaSchema.optional(),
    fecha_firma: fechaSchema.optional(),
    notas: z.string().optional(),
  },
  ({ expediente_id: expedienteId, ...t }) => expedientes.actualizar(expedienteId, t),
);

herramienta(
  "registrar_documento",
  "Marca un documento como entregado por el cliente (por ejemplo 'nóminas' o 'vida laboral').",
  {
    expediente_id: z.number().int(),
    documento: z.string(),
  },
  (args) => expedientes.registrarDocumento(args.expediente_id, args.documento),
);

herramienta(
  "eliminar_expediente",
  "Elimina un expediente de forma definitiva (por ejemplo, los de ejemplo). Confirmá con el usuario antes de usarla.",
  {
    expediente_id: z.number().int(),
  },
  (args) => expedientes.eliminar(args.expediente_id),
);

herramienta(
  "registrar_oferta",
  "Guarda la oferta de un banco en un expediente. coste_vinculaciones_anual: lo que cuestan por año los productos exigidos (seguros, etc.). rebaja_bonificaciones: cuántos puntos porcentuales baja el tipo por contratarlos.",
  {
    expediente_id: z.number().int(),
    banco: z.string(),
    tipo: tipoHipotecaSchema,
    importe: z.number().positive(),
    plazo_anios: z.number().int().min(1).max(40),
    tin: z.number().optional(),
    diferencial: z.number().optional(),
    anios_fijos: z.number().int().optional(),
    comision_apertura: z.number().min(0).default(0),
    coste_vinculaciones_anual: z.number().min(0).default(0),
    rebaja_bonificaciones: z.number().min(0).default(0),
  },
  ({ expediente_id: expedienteId, ...t }) => expedientes.registrarOferta(expedienteId, t),
);

herramienta(
  "comparar_ofertas",
  "Compara las ofertas registradas de un expediente por coste total (intereses + comisión + vinculaciones) y calcula si las bonificaciones compensan.",
  {
    expediente_id: z.number().int(),
  },
  (args) => {
    const t = expedientes.ofertas(args.expediente_id);
    if (!t.length) {
      throw new Error(
        `El expediente ${args.expediente_id} no tiene ofertas. Registralas con registrar_oferta.`,
      );
    }
    return compararOfertas(t, config.euribor_12m);
  },
);

herramienta(
  "alertas_plazos",
  "Revisa los expedientes abiertos y avisa de: plazo legal FEIN-firma (10 días), firmas próximas o vencidas, tasaciones antiguas, documentación pendiente y expedientes sin movimiento.",
  {
    dias_aviso: z.number().int().min(1).default(7),
  },
  (args) => {
    const t = expedientes.alertas(config, {
      diasAviso: args.dias_aviso,
    });
    const n = revisarConfiguracion(configuracion, {
      sinExpedientes: expedientes.vacio,
    })
      .pendientes.filter((i) => i.prioridad !== "baja")
      .map((i) => ({
        expediente: null,
        cliente: null,
        estado: "configuración",
        nivel: i.prioridad === "alta" ? "alta" : "baja",
        mensaje: `${i.situacion} Preguntá: ${i.pregunta_para_el_usuario}`,
      }));
    return {
      total: t.length + n.length,
      alertas: [...t, ...n],
    };
  },
);

function casoDesdeArgumentos(args) {
  if (args.expediente_id != null) {
    const caso = caracteristicas(expedientes._buscar(args.expediente_id), config);
    if (caso.ltv == null || caso.ratio == null) {
      throw new Error(
        "Al expediente le faltan precio, importe de la hipoteca o ingresos netos para comparar con el historial. Completalos con actualizar_expediente o indicá perfil, ltv_pct y ratio_pct.",
      );
    }
    return caso;
  }
  if (!args.perfil) {
    throw new Error("Indicá expediente_id, o perfil con ltv_pct y ratio_pct.");
  }
  return {
    perfil: args.perfil,
    ltv: args.ltv_pct == null ? null : args.ltv_pct / 100,
    ratio: args.ratio_pct == null ? null : args.ratio_pct / 100,
  };
}
const casoSchema = {
  expediente_id: z.number().int().optional(),
  perfil: perfilSchema.optional(),
  ltv_pct: z.number().min(0).max(120).optional().describe("% del precio que se financia, por ejemplo 85"),
  ratio_pct: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe("% de los ingresos netos que se va en deudas, por ejemplo 32"),
};

herramienta(
  "registrar_resultado",
  "Guarda la respuesta de un banco a un expediente (aprobado o rechazado, con el tipo final o el motivo del rechazo). Es lo que permite que las recomendaciones mejoren con cada operación.",
  {
    expediente_id: z.number().int(),
    banco: z.string(),
    resultado: z.enum(["aprobado", "rechazado"]),
    tipo: tipoHipotecaSchema.optional(),
    tin_final: z.number().optional(),
    diferencial_final: z.number().optional(),
    dias_respuesta: z.number().int().min(0).optional().describe("Días que tardó el banco en responder"),
    motivo: z.string().optional().describe("Obligatorio si fue rechazado"),
  },
  ({ expediente_id: expedienteId, ...t }) => expedientes.registrarResultado(expedienteId, t, config),
);

herramienta(
  "recomendar_bancos",
  "Busca en el historial casos parecidos (mismo perfil, % de financiación y endeudamiento cercanos) y ordena los bancos por lo que pasó con ellos: tasa de aprobación, TIN medio, días de respuesta y motivos de rechazo. Incluye los aprendizajes guardados y, si hay datos suficientes, la probabilidad estimada por el modelo.",
  casoSchema,
  (args) => recomendarBancos(expedientes, casoDesdeArgumentos(args), config),
);

herramienta(
  "estimar_aprobacion",
  "Probabilidad estimada de aprobación por banco con un modelo estadístico entrenado con el historial. Solo funciona cuando hay suficientes casos por banco; si no, explica cuántos faltan.",
  casoSchema,
  (args) => estimarAprobacion(expedientes, casoDesdeArgumentos(args), config),
);

herramienta(
  "estadisticas_cartera",
  "Estadísticas de la cartera sin nombres de clientes: expedientes por estado, tasa de cierre, volumen firmado, días por etapa, aprobación y TIN medio por banco, motivos de rechazo y operaciones por mes.",
  {
    desde: fechaSchema.optional(),
    hasta: fechaSchema.optional(),
  },
  (args) => estadisticasCartera(expedientes, args),
);

herramienta(
  "guardar_aprendizaje",
  "Guarda algo que aprendió el intermediario, por ejemplo 'el Banco X pide 2 años de antigüedad a los autónomos'. Se tiene en cuenta en las recomendaciones.",
  {
    texto: z.string(),
    banco: z.string().optional(),
    perfil: perfilSchema.optional(),
  },
  (args) => expedientes.guardarAprendizaje(args),
);

herramienta(
  "listar_aprendizajes",
  "Lista los aprendizajes guardados, opcionalmente filtrados por banco, perfil o texto.",
  {
    banco: z.string().optional(),
    perfil: perfilSchema.optional(),
    buscar: z.string().optional(),
  },
  (args) => {
    const t = expedientes.listarAprendizajes(args);
    return {
      total: t.length,
      aprendizajes: t,
    };
  },
);

herramienta(
  "eliminar_aprendizaje",
  "Elimina un aprendizaje guardado.",
  {
    aprendizaje_id: z.number().int(),
  },
  (args) => expedientes.eliminarAprendizaje(args.aprendizaje_id),
);

herramienta(
  "eliminar_datos_ejemplo",
  "Borra todos los clientes, aprendizajes y bancos de ejemplo (ficticios) y deja solo los datos reales. Confirmá con el usuario antes de usarla.",
  {},
  () => {
    const e = expedientes.eliminarDatosEjemplo();
    const bancos = configuracion.config.bancos;
    const filtrados = bancos.filter((i) => !/ejemplo/i.test(i.nombre));
    if (filtrados.length !== bancos.length) {
      configuracion.cambiar("bancos", filtrados, "Eliminados los bancos de ejemplo");
    }
    return {
      ...e,
      bancos_ejemplo_eliminados: bancos.length - filtrados.length,
      bancos_configurados: filtrados.map((i) => i.nombre),
      ...(filtrados.length
        ? {}
        : {
            siguiente_paso:
              "No quedó ningún banco configurado: preguntale al usuario con qué bancos trabaja y cargalos con configurar_banco.",
          }),
    };
  },
);

herramienta(
  "precalificar_lead",
  "Filtro rápido de un cliente potencial antes de abrir expediente: semáforo verde / amarillo / rojo con los motivos, precio máximo estimado y preguntas que faltan. Opcionalmente lo guarda como expediente nuevo.",
  {
    perfil: perfilSchema,
    tipo_contrato: z.enum(["indefinido", "temporal", "funcionario", "autonomo", "sin_empleo"]).optional(),
    antiguedad_meses: z.number().int().min(0).optional(),
    morosidad: z.boolean().default(false).describe("Si figura en ASNEF, RAI u otro fichero de morosos"),
    ingresos_netos_mensuales: z.number().min(0).optional(),
    deudas_mensuales: z.number().min(0).default(0),
    ahorros: z.number().min(0).optional(),
    precio_objetivo: z.number().positive().optional(),
    comunidad: z.string().optional(),
    edad: z.number().int().optional(),
    plazo_anios: z.number().int().min(1).max(40).default(30),
    uso: usoSchema.default("vivienda_habitual"),
    guardar_como_expediente: z.boolean().default(false),
    cliente: z.string().optional().describe("Nombre, obligatorio si se guarda como expediente"),
  },
  ({ guardar_como_expediente: guardarComoExpediente, cliente, ...n }) => {
    const i = precalificarLead(n, config);
    if (guardarComoExpediente) {
      if (!cliente) {
        throw new Error("Para guardarlo como expediente indicá el nombre del cliente.");
      }
      const r = expedientes.crear({
        cliente,
        perfil: n.perfil,
        precio: n.precio_objetivo ?? null,
        comunidad: n.comunidad ?? null,
        ingresos_netos_mensuales: n.ingresos_netos_mensuales || null,
        deudas_mensuales: n.deudas_mensuales,
        plazo_anios: n.plazo_anios,
        importe_hipoteca: i.operacion_objetivo?.hipoteca_necesaria ?? null,
        notas: `Precalificación: ${i.semaforo}. Ahorros: ${n.ahorros ?? "?"} €.`,
      });
      expedientes.registrarEvento(
        r.id,
        "nota",
        `Precalificación ${i.semaforo}: ${[...i.motivos_rojo, ...i.motivos_amarillo].join(" ") || "sin observaciones"}`,
      );
      i.expediente_creado = r.id;
    }
    return i;
  },
);

herramienta(
  "comprobar_ayudas",
  "Comprueba si el cliente podría acceder al aval ICO de primera vivienda (jóvenes y familias con menores) y a tipos reducidos de ITP configurados para su comunidad. Las condiciones cambian: avisá que hay que verificarlas.",
  {
    edad: z.number().int().optional(),
    menores_a_cargo: z.boolean().default(false),
    ingresos_brutos_anuales: z.number().min(0).optional().describe("Por comprador"),
    patrimonio: z.number().min(0).optional(),
    primera_vivienda: z.boolean().default(true),
    zona_tensionada: z.boolean().default(false),
    calificacion_energetica: z.string().optional().describe("Letra de la A a la G"),
    comunidad: z.string().optional(),
    precio: z.number().positive().optional(),
  },
  (args) => comprobarAyudas(args, config),
);

herramienta(
  "estudio_cambio_hipoteca",
  "Compara la hipoteca actual del cliente con una oferta nueva (subrogación o cambio de banco): cuotas, intereses restantes, comisión por amortización anticipada (máximo legal si no se indica), gastos, ahorro neto y meses para recuperar los costes.",
  {
    capital_pendiente: z.number().positive(),
    anios_restantes: z.number().int().min(1).max(40),
    tipo_actual: z.enum(["fijo", "variable"]),
    tin_actual: z.number().optional(),
    diferencial_actual: z.number().optional(),
    anios_desde_firma: z.number().min(0).default(0),
    tipo_nuevo: tipoHipotecaSchema,
    tin_nuevo: z.number().optional(),
    diferencial_nuevo: z.number().optional(),
    anios_fijos_nuevo: z.number().int().optional(),
    plazo_nuevo_anios: z.number().int().min(1).max(40).optional(),
    modalidad: z.enum(["subrogacion", "cambio_banco"]).default("cambio_banco"),
    comision_amortizacion_pct: z
      .number()
      .min(0)
      .optional()
      .describe("La que diga la escritura actual, si se conoce"),
    gastos_cambio: z.number().min(0).optional(),
    comision_apertura_nueva: z.number().min(0).default(0),
    coste_vinculaciones_anual_nueva: z.number().min(0).default(0),
  },
  (args) => estudioCambioHipoteca(args, config),
);

herramienta(
  "registrar_datos_documento",
  "Guarda los datos que leíste de un documento del cliente, con su fecha de emisión (o de caducidad, para el DNI/NIE), y lo marca como entregado. Tipos: " +
    Object.keys(NOMBRES_DOCUMENTO).join(", ") +
    ". En 'datos' poné lo relevante: nómina (titular, empresa, neto_mensual, bruto_mensual, antigüedad, tipo_contrato), IRPF (ejercicio, rendimientos, base_imponible), vida laboral (días cotizados, empresa actual, alta), nota simple (titular, cargas, referencia catastral), tasación (valor_tasacion), arras (importe, fecha_limite, condicion_financiacion).",
  {
    expediente_id: z.number().int(),
    tipo: z.enum(Object.keys(NOMBRES_DOCUMENTO)),
    fecha_emision: fechaSchema.optional(),
    fecha_caducidad: fechaSchema.optional(),
    datos: z.record(z.string(), z.any()).default({}),
    nombre: z.string().optional().describe("Solo para tipo 'otro'"),
  },
  ({ expediente_id: expedienteId, ...t }) => expedientes.registrarDatosDocumento(expedienteId, t),
);

herramienta(
  "documentos_vencidos",
  "Lista los documentos vencidos o por vencer (nóminas, vida laboral, extractos, nota simple, tasación, IRPF, DNI) de un expediente o de todos los abiertos, según la validez configurada.",
  {
    expediente_id: z.number().int().optional(),
    dias_aviso: z.number().int().min(0).optional(),
  },
  (args) => {
    const t = expedientes.vencimientos(config, {
      expedienteId: args.expediente_id,
      diasAviso: args.dias_aviso,
    });
    return {
      total: t.length,
      documentos: t,
      nota: config.documentos._nota,
    };
  },
);

herramienta(
  "registrar_cumplimiento",
  "Registra que se cumplió una obligación legal en un expediente, con su fecha. Requisitos: " +
    config.cumplimiento.requisitos.map((e) => `${e.id} (${e.nombre})`).join(", ") +
    ".",
  {
    expediente_id: z.number().int(),
    requisito: z.enum(config.cumplimiento.requisitos.map((e) => e.id)),
    fecha: fechaSchema.optional().describe("Si no se indica, hoy"),
    nota: z.string().optional(),
  },
  (args) =>
    expedientes.registrarCumplimiento(
      args.expediente_id,
      args.requisito,
      {
        fecha: args.fecha,
        nota: args.nota,
      },
      config,
    ),
);

herramienta(
  "auditoria_cumplimiento",
  "Revisa las obligaciones legales (información previa, honorarios por escrito, RGPD, contrato, evaluación de solvencia, FEIN, FiAE, acta notarial) de un expediente o de todos los abiertos: qué está cumplido, pendiente o fuera de plazo.",
  {
    expediente_id: z.number().int().optional(),
  },
  (args) =>
    expedientes.auditoria(config, {
      expedienteId: args.expediente_id,
    }),
);

herramienta(
  "registrar_evento",
  "Anota en la bitácora del expediente un contacto o una nota (llamadas, WhatsApp, emails con el cliente o el banco). Tipos: " +
    TIPOS_EVENTO.join(", ") +
    ".",
  {
    expediente_id: z.number().int(),
    tipo: z.enum(TIPOS_EVENTO),
    detalle: z.string(),
  },
  (args) => expedientes.registrarEvento(args.expediente_id, args.tipo, args.detalle),
);

herramienta(
  "informe_trazabilidad",
  "Historia completa de un expediente para auditorías o reclamaciones: datos, estados con fechas, bitácora de eventos, documentos con fechas y estado del cumplimiento legal.",
  {
    expediente_id: z.number().int(),
  },
  (args) => {
    const t = expedientes.obtener(args.expediente_id);
    return {
      expediente: t.id,
      cliente: t.cliente,
      perfil: t.perfil,
      estado: t.estado,
      banco: t.banco,
      importe_hipoteca: t.importe_hipoteca,
      estados: t.historial,
      documentos: t.documentos.map(({ datos, ...i }) => i),
      arras: t.arras,
      cumplimiento: expedientes.auditoria(config, {
        expedienteId: t.id,
      }),
      bitacora: t.bitacora,
      generado: new Date().toISOString().slice(0, 19),
    };
  },
);

herramienta(
  "registrar_arras",
  "Guarda las arras del cliente (importe, fecha límite para firmar y si están condicionadas a conseguir la hipoteca). Las alertas avisan si la fecha se acerca sin FEIN o si el cliente podría perder la señal.",
  {
    expediente_id: z.number().int(),
    importe: z.number().positive(),
    fecha_limite: fechaSchema,
    condicionadas_a_financiacion: z.boolean().optional(),
  },
  ({ expediente_id: expedienteId, ...t }) => expedientes.registrarArras(expedienteId, t),
);

herramienta(
  "revisar_configuracion",
  "Revisa si la configuración está al día (Euríbor del mes, TIN de referencia, bancos reales en lugar de los de ejemplo, ITP reducido, condiciones del aval ICO) y devuelve qué preguntarle al usuario. Llamala al empezar a trabajar.",
  {},
  () =>
    revisarConfiguracion(configuracion, {
      sinExpedientes: expedientes.vacio,
    }),
);

herramienta(
  "ver_configuracion",
  "Muestra la configuración actual (o una sección: limites, plazos, impuestos, gastos_compraventa, bancos, documentos, cumplimiento, arras, ayudas, cambio_hipoteca, precalificacion, aprendizaje), qué cambió el usuario y cuándo.",
  {
    seccion: z.string().optional(),
  },
  (args) => verConfiguracion(configuracion, args.seccion),
);

herramienta(
  "actualizar_mercado",
  "Guarda el Euríbor a 12 meses y/o el TIN fijo de referencia, en porcentaje (por ejemplo 2.35). Con 'confirmar' se marca como revisado hoy un valor que no cambió (por ejemplo ['euribor_12m'] o ['ayudas.aval_ico']).",
  {
    euribor_12m: z.number().optional().describe("En %, por ejemplo 2.35"),
    tin_referencia_fijo: z.number().optional().describe("En %, por ejemplo 2.9"),
    confirmar: z.array(z.string()).default([]),
  },
  (args) => actualizarMercado(configuracion, args),
);

herramienta(
  "actualizar_itp",
  "Cambia el ITP general de una comunidad y/o agrega un tipo reducido (jóvenes, familias numerosas, discapacidad…) con sus condiciones. Los porcentajes se pueden indicar como 3.5 (= 3,5%).",
  {
    comunidad: z.string(),
    tipo_general: z.number().optional().describe("ITP general, por ejemplo 7 (= 7%)"),
    reducido: z
      .object({
        condicion: z.string().describe("Por ejemplo 'menores de 35 años, vivienda habitual'"),
        tipo: z.number().describe("Por ejemplo 3.5 (= 3,5%)"),
        edad_max: z.number().int().optional(),
        precio_max: z.number().positive().optional(),
      })
      .optional(),
    quitar_reducidos: z.boolean().default(false),
  },
  (args) => actualizarItp(configuracion, args),
);

herramienta(
  "configurar_banco",
  "Agrega, actualiza o elimina un banco con su política: financiación máxima, endeudamiento máximo y perfiles que acepta (asalariado, funcionario, autonomo, no_residente). Porcentajes como 80 (= 80%).",
  {
    nombre: z.string(),
    ltv_max: z.number().optional().describe("Financiación máxima, por ejemplo 80 (= 80%)"),
    ratio_max: z.number().optional().describe("Endeudamiento máximo, por ejemplo 35 (= 35%)"),
    acepta: z.array(perfilSchema).optional(),
    nuevo_nombre: z.string().optional(),
    eliminar: z.boolean().default(false),
  },
  (args) => configurarBanco(configuracion, args),
);

herramienta(
  "actualizar_parametro",
  "Cambia cualquier otro parámetro por su nombre completo (miralo con ver_configuracion). Ejemplos: 'limites.ratio_endeudamiento_max', 'limites.ltv_max.vivienda_habitual', 'gastos_compraventa.notaria', 'documentos.validez_dias.nota_simple', 'ayudas.aval_ico.ingresos_max_por_comprador', 'plazos.validez_tasacion_dias'. Las fracciones se pueden indicar en porcentaje (35 = 0.35).",
  {
    parametro: z.string(),
    valor: z.union([z.number(), z.string(), z.boolean(), z.array(z.string())]),
    motivo: z.string().optional(),
  },
  (args) => actualizarParametro(configuracion, args),
);

herramienta(
  "restablecer_parametro",
  "Vuelve un parámetro a su valor de fábrica (deshace los cambios del usuario).",
  {
    parametro: z.string(),
  },
  (args) => restablecerParametro(configuracion, args),
);
const sinCamposInternos = (e) => Object.fromEntries(Object.entries(e).filter(([t]) => !t.startsWith("_")));

function importarOConfirmar(vista, confirmar, incluirDuplicados, extra = {}) {
  if (!confirmar) {
    return {
      paso: "vista previa: todavía no se guardó nada",
      ...extra,
      ...sinCamposInternos(vista),
      instruccion:
        "Mostrale este resumen al usuario (cuántos se crean, duplicados, errores y avisos) y pedile confirmación antes de llamar de nuevo con confirmar=true.",
    };
  }
  const r = aplicarImportacion(expedientes, configuracion, config, vista, {
    incluirDuplicados,
  });
  config = configuracion.config;
  return {
    paso: "importado",
    ...r,
    analisis: analizarImportados(expedientes, config, r.ids),
  };
}

herramienta(
  "importar_planilla",
  `Importa clientes y operaciones desde un Excel (.xlsx) o CSV del usuario, indicando la ruta del archivo en su computadora. Reconoce las columnas solo (cliente, perfil, precio, importe, ingresos, provincia o comunidad, estado, banco, fechas, resultado del banco, motivo, tipo de interés…) e ignora DNI, teléfonos, emails y direcciones. Primero devuelve una vista previa; con confirmar=true guarda. Si una columna no se reconoce, se puede indicar en 'mapeo' ({"Nombre de la columna": "campo"}). Campos: ${CAMPOS_IMPORTABLES.join(", ")}, o "ignorar".`,
  {
    ruta: z.string().describe("Ruta completa del archivo, por ejemplo D:\\clientes\\cartera.xlsx"),
    hoja: z.string().optional(),
    mapeo: z.record(z.string(), z.string()).optional(),
    confirmar: z.boolean().default(false),
    incluir_duplicados: z
      .boolean()
      .default(false)
      .describe("Si es true, completa los clientes que ya existen en lugar de saltearlos"),
  },
  async (args) => {
    const { hojas, hoja, filas } = await leerPlanilla(args.ruta.trim().replace(/^"|"$/g, ""), args.hoja);
    const indice = filas.findIndex((d) => d.filter((p) => typeof p == "string" && p.trim()).length >= 2);
    if (indice < 0) {
      throw new Error("No encontré una fila de encabezados (nombres de columnas).");
    }
    const o = filas[indice].map((d) => (d == null ? "" : String(d)));
    const { mapeo, ignoradasPrivacidad, sinReconocer } = detectarColumnas(o);
    for (const [d, p] of Object.entries(args.mapeo ?? {})) {
      const f = o.findIndex((m) => m.trim().toLowerCase() === d.trim().toLowerCase());
      if (f < 0) {
        throw new Error(`No hay ninguna columna llamada '${d}'. Columnas: ${o.filter(Boolean).join(", ")}`);
      }
      if (p === "ignorar") {
        delete mapeo[f];
      } else if (CAMPOS_IMPORTABLES.includes(p)) {
        mapeo[f] = p;
      } else {
        throw new Error(`Campo '${p}' no válido. Opciones: ${CAMPOS_IMPORTABLES.join(", ")}, ignorar`);
      }
    }
    if (!Object.values(mapeo).includes("cliente")) {
      throw new Error(
        `No encontré la columna con el nombre del cliente. Columnas: ${o.filter(Boolean).join(", ")}. Indicala en 'mapeo', por ejemplo {"Titular": "cliente"}.`,
      );
    }
    const u = filas.slice(indice + 1).map((d, p) => {
      const f = {
        _fila: indice + p + 2,
      };
      for (const [m, h] of Object.entries(mapeo)) {
        f[h] = d[m];
      }
      return f;
    });
    const l = prepararImportacion(
      expedientes,
      config,
      {
        expedientes: u,
      },
      `planilla ${args.ruta.split(/[\\/]/).pop()}`,
    );
    return importarOConfirmar(l, args.confirmar, args.incluir_duplicados, {
      archivo: {
        hojas,
        hoja_leida: hoja,
        filas: u.length,
      },
      columnas_reconocidas: Object.fromEntries(Object.entries(mapeo).map(([d, p]) => [o[d], p])),
      columnas_ignoradas_por_privacidad: ignoradasPrivacidad,
      columnas_sin_reconocer: sinReconocer,
    });
  },
);

herramienta(
  "importar_registros",
  "Importa la información que Claude extrajo de un PDF, Word, email, WhatsApp o texto que el usuario adjuntó o pegó: clientes (con sus operaciones y respuestas de bancos), políticas de bancos y aprendizajes. Los valores pueden ir como vengan ('190.000 €', 'Sevilla', 'firmada', '2,45%', '10/05/2026'). Primero vista previa; con confirmar=true guarda. Para varias respuestas de bancos del mismo cliente, repetí el cliente con cada banco y resultado.",
  {
    expedientes: z
      .array(z.record(z.string(), z.any()))
      .default([])
      .describe(`Cada cliente u operación con los campos que haya: ${CAMPOS_IMPORTABLES.join(", ")}`),
    bancos: z
      .array(
        z.object({
          nombre: z.string(),
          ltv_max: z.number().optional(),
          ratio_max: z.number().optional(),
          acepta: z.array(perfilSchema).optional(),
        }),
      )
      .default([]),
    aprendizajes: z
      .array(
        z.object({
          texto: z.string(),
          banco: z.string().optional(),
          perfil: perfilSchema.optional(),
        }),
      )
      .default([]),
    origen: z
      .string()
      .default("información pegada en el chat")
      .describe("Por ejemplo 'PDF resumen de cartera' o 'WhatsApp del 12/12'"),
    confirmar: z.boolean().default(false),
    incluir_duplicados: z.boolean().default(false),
  },
  (args) => {
    for (const n of args.bancos) {
      if (
        !config.bancos.some((r) => r.nombre.toLowerCase() === n.nombre.toLowerCase()) &&
        (n.ltv_max == null || n.ratio_max == null)
      ) {
        throw new Error(
          `Para el banco nuevo '${n.nombre}' falta la financiación máxima o el endeudamiento máximo: preguntaselo al usuario.`,
        );
      }
    }
    const t = prepararImportacion(expedientes, config, args, args.origen);
    return importarOConfirmar(t, args.confirmar, args.incluir_duplicados);
  },
);

herramienta(
  "carpeta_datos",
  "Muestra dónde se guardan los expedientes y la configuración, o la cambia a otra carpeta (por ejemplo 'D:\\Hipotecas'). Si la carpeta nueva ya tiene datos de MCP Hipotecas, los usa; si no, copia los actuales (los originales quedan como respaldo).",
  {
    nueva_carpeta: z.string().optional().describe("Ruta completa de la carpeta nueva"),
    copiar_datos: z.boolean().default(true).describe("Copiar los datos actuales a la carpeta nueva"),
  },
  (args) => {
    const t = ["expedientes.json", "configuracion.json"];
    const n = () => ({
      carpeta: carpetaDatos,
      archivos: t.filter((s) => existsSync(join(carpetaDatos, s))),
      expedientes: expedientes.datos.expedientes.length,
    });
    if (!args.nueva_carpeta) {
      return n();
    }
    let i = args.nueva_carpeta.trim().replace(/^"|"$/g, "");
    if (basename(i).toLowerCase() !== "mcp hipotecas") {
      i = join(i, "MCP Hipotecas");
    }
    if (i === carpetaDatos) {
      return {
        ...n(),
        nota: "Ya es la carpeta actual.",
      };
    }
    try {
      mkdirSync(i, {
        recursive: true,
      });
    } catch (error) {
      throw new Error(`No se pudo usar la carpeta '${i}': ${error.message}`);
    }
    const r = existsSync(join(i, "expedientes.json"));
    const o = [];
    if (!r && args.copiar_datos) {
      for (const s of t) {
        if (existsSync(join(carpetaDatos, s))) {
          copyFileSync(join(carpetaDatos, s), join(i, s));
          o.push(s);
        }
      }
    }
    const a = carpetaDatos;
    carpetaDatos = i;
    configuracion = new Configuracion(join(carpetaDatos, "configuracion.json"), cargarConfigBase());
    config = configuracion.config;
    expedientes = new Expedientes(join(carpetaDatos, "expedientes.json"));
    writeFileSync(
      ARCHIVO_PREFERENCIAS,
      JSON.stringify(
        {
          carpeta: resolve(i),
        },
        null,
        2,
      ),
      "utf-8",
    );
    return {
      ...n(),
      carpeta_anterior: a,
      ...(r
        ? {
            nota: "La carpeta ya tenía datos de MCP Hipotecas: se usan esos.",
          }
        : o.length
          ? {
              copiados: o,
              nota: "Se copiaron los datos. Los originales siguen en la carpeta anterior como respaldo.",
            }
          : {
              nota: "Carpeta nueva vacía.",
            }),
    };
  },
);

herramienta(
  "cargar_datos_ejemplo",
  "Carga datos FICTICIOS para probar la extensión: 3 clientes en curso (con arras, documentos y cumplimiento), 36 operaciones históricas y 3 aprendizajes. Solo si todavía no hay expedientes. Se borran con eliminar_datos_ejemplo.",
  {},
  () => {
    if (!expedientes.vacio) {
      throw new Error(
        "Ya hay expedientes guardados: los datos de ejemplo solo se cargan con la base vacía, para no mezclarlos con datos reales.",
      );
    }
    cargarDatosEjemplo(expedientes, config);
    return {
      cargados: expedientes.datos.expedientes.length,
      clientes_en_curso: expedientes
        .listar()
        .filter((e) => !["firmado", "descartado"].includes(e.estado))
        .map((e) => e.cliente),
      nota: "Son datos ficticios. Probá por ejemplo: '¿Qué tengo que vigilar esta semana?' o '¿A qué bancos mando el caso de Marta?'",
    };
  },
);
const recursoJson = (e, t) => ({
  contents: [
    {
      uri: e.href,
      mimeType: "application/json",
      text: JSON.stringify(t, null, 2),
    },
  ],
});

servidor.registerResource(
  "configuracion",
  "hipotecas://configuracion",
  {
    description: "Euríbor, TIN de referencia, límites de financiación y plazos usados en los cálculos.",
  },
  (e) =>
    recursoJson(e, {
      aviso: (config = configuracion.config)._aviso,
      euribor_12m: config.euribor_12m,
      tin_referencia_fijo: config.tin_referencia_fijo,
      limites: config.limites,
      plazos: config.plazos,
      archivo_de_datos: expedientes.ruta,
    }),
);

servidor.registerResource(
  "bancos",
  "hipotecas://bancos",
  {
    description:
      "Políticas de riesgo de los bancos configurados (LTV máximo, endeudamiento, perfiles aceptados).",
  },
  (e) => recursoJson(e, configuracion.config.bancos),
);

servidor.registerResource(
  "itp",
  "hipotecas://itp",
  {
    description: "Tipos orientativos de ITP por comunidad autónoma, IVA y AJD de obra nueva.",
  },
  (e) => recursoJson(e, configuracion.config.impuestos),
);

servidor.registerResource(
  "aprendizajes",
  "hipotecas://aprendizajes",
  {
    description: "Aprendizajes guardados por el intermediario sobre bancos y tipos de cliente.",
  },
  (e) => recursoJson(e, expedientes.listarAprendizajes()),
);
const mensajeUsuario = (e) => ({
  messages: [
    {
      role: "user",
      content: {
        type: "text",
        text: e,
      },
    },
  ],
});

servidor.registerPrompt(
  "estudio_cliente",
  {
    description: "Prepara un estudio completo de un expediente.",
    argsSchema: {
      expediente_id: z.string(),
    },
  },
  ({ expediente_id: expedienteId }) =>
    mensajeUsuario(
      `Revisá el expediente ${expedienteId} con ver_expediente. Si tiene precio y comunidad, hacé un estudio_viabilidad (preguntame ingresos, ahorros y deudas si no están en las notas). Después resumí: veredicto, cifras clave, riesgos, documentación pendiente y próximos pasos. Aclarar que las cifras son orientativas.`,
    ),
);

servidor.registerPrompt(
  "email_documentacion",
  {
    description: "Redacta un email al cliente pidiendo la documentación que falta.",
    argsSchema: {
      expediente_id: z.string(),
    },
  },
  ({ expediente_id: expedienteId }) =>
    mensajeUsuario(
      `Usá checklist_documentacion con el expediente ${expedienteId} y redactá un email breve, cordial y en español de España para el cliente, con la lista de documentos pendientes en viñetas y una frase explicando para qué se necesitan. Firmalo como 'Tu asesor hipotecario'.`,
    ),
);

servidor.registerPrompt(
  "revisar_documento",
  {
    description: "Leer un documento adjunto y guardarlo en el expediente.",
    argsSchema: {
      expediente_id: z.string(),
    },
  },
  ({ expediente_id: expedienteId }) =>
    mensajeUsuario(
      `Leé el documento que adjunté, identificá de qué tipo es (nómina, IRPF, vida laboral, nota simple, DNI, tasación, arras u otro), extraé los datos relevantes y la fecha de emisión o caducidad, y guardalo con registrar_datos_documento en el expediente ${expedienteId}. Después decime qué falta y si hay algo vencido o que no cuadre (por ejemplo, ingresos distintos a los del expediente).`,
    ),
);

servidor.registerPrompt(
  "configuracion_inicial",
  {
    description: "Asistente para dejar la extensión configurada con tus datos reales.",
  },
  () =>
    mensajeUsuario(
      "Ayudame a configurar MCP Hipotecas. Usá revisar_configuracion y ver_configuracion, y después preguntame de a una cosa por vez, guardando cada respuesta: 1) el Euríbor a 12 meses de este mes; 2) el TIN fijo que están ofreciendo los bancos; 3) con qué bancos trabajo y la política de cada uno (financiación máxima, endeudamiento máximo, perfiles que aceptan), y si borro los bancos de ejemplo; 4) en qué comunidades trabajo y sus tipos de ITP reducido; 5) si quiero cambiar algún límite general (endeudamiento, edad máxima, plazo). Al final mostrame un resumen de lo que quedó configurado.",
    ),
);

servidor.registerPrompt(
  "importar_informacion",
  {
    description: "Cargar tus clientes y operaciones desde un Excel, CSV, PDF o texto.",
  },
  () =>
    mensajeUsuario(
      "Quiero cargar la información que ya tengo de mis clientes. Si te doy la ruta de un Excel o CSV, usá importar_planilla; si te adjunto un PDF o te pego texto, extraé los clientes, las respuestas de los bancos, las políticas de los bancos y lo que haya aprendido, y usá importar_registros. Primero mostrame la vista previa (cuántos se crean, duplicados, errores y avisos) y esperá mi confirmación. Después de importar, decime qué datos faltan completar, qué bancos conviene configurar y qué alertas aparecen. No guardes DNI, teléfonos, emails ni direcciones.",
    ),
);
await servidor.connect(new StdioServerTransport());

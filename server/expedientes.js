// Expedientes: documentos, ofertas, arras, cumplimiento, alertas y aprendizajes.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { caracteristicas } from "./aprendizaje.js";
import { normalizar } from "./config.js";

export const ESTADOS = [
  "estudio",
  "documentacion",
  "enviado_bancos",
  "tasacion",
  "fein",
  "notaria",
  "firmado",
  "descartado",
];
export const PERFILES = ["asalariado", "funcionario", "autonomo", "no_residente"];
const DOCUMENTOS_COMUNES = [
  "DNI/NIE de los titulares",
  "Declaración de la renta (IRPF) del último año",
  "Informe de vida laboral",
  "Extractos bancarios de los últimos 6 meses",
  "Justificante de ahorros para la entrada",
  "Recibos de otros préstamos (si los hay)",
  "Contrato de arras o reserva (si existe)",
  "Nota simple del inmueble",
];
const DOCUMENTOS_POR_PERFIL = {
  asalariado: ["Últimas 3 nóminas", "Contrato de trabajo"],
  funcionario: ["Últimas 3 nóminas", "Nombramiento o certificado de funcionario"],
  autonomo: [
    "Declaraciones de IRPF de los 2 últimos años",
    "Pagos fraccionados del año en curso (modelo 130/131)",
    "Declaraciones de IVA (modelos 303 y 390)",
    "Alta en el RETA o certificado de situación censal",
  ],
  no_residente: [
    "Pasaporte o NIE",
    "Certificado de no residencia",
    "Nóminas y contrato de trabajo del país de origen",
    "Declaración de impuestos del país de origen",
    "Informe de crédito del país de origen",
  ],
};
const CAMPOS_EDITABLES = new Set([
  "estado",
  "banco",
  "precio",
  "importe_hipoteca",
  "comunidad",
  "plazo_anios",
  "ingresos_netos_mensuales",
  "deudas_mensuales",
  "fecha_tasacion",
  "fecha_fein",
  "fecha_firma",
  "notas",
]);
const RESULTADOS = ["aprobado", "rechazado"];
export const TIPOS_EVENTO = ["contacto_cliente", "contacto_banco", "nota"];
export const NOMBRES_DOCUMENTO = {
  dni: "DNI/NIE de los titulares",
  nomina: "Últimas 3 nóminas",
  contrato_trabajo: "Contrato de trabajo",
  vida_laboral: "Informe de vida laboral",
  irpf: "Declaración de la renta (IRPF) del último año",
  extracto_bancario: "Extractos bancarios de los últimos 6 meses",
  nota_simple: "Nota simple del inmueble",
  arras: "Contrato de arras o reserva (si existe)",
  tasacion: "Informe de tasación",
  otro: null,
};
const CAMPOS_FECHA = ["fecha_tasacion", "fecha_fein", "fecha_firma"];

export function documentosPara(perfil) {
  if (!(perfil in DOCUMENTOS_POR_PERFIL)) {
    throw new Error(`Perfil '${perfil}' no válido. Opciones: ${PERFILES.join(", ")}`);
  }
  return [...DOCUMENTOS_COMUNES, ...DOCUMENTOS_POR_PERFIL[perfil]];
}
const hoy = () => new Date().toLocaleDateString("sv-SE");
const ahora = () => new Date().toISOString().slice(0, 19);
const diasEntre = (e, t) => Math.round((Date.parse(t) - Date.parse(e)) / 864e5);

function validarFecha(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) {
    throw new Error(`Fecha '${fecha}' no válida. Usá el formato AAAA-MM-DD.`);
  }
  return fecha;
}

export class Expedientes {
  constructor(t) {
    this.ruta = t;
    mkdirSync(dirname(t), {
      recursive: true,
    });
    this.datos = existsSync(t)
      ? JSON.parse(readFileSync(t, "utf-8"))
      : {
          siguiente_id: 1,
          expedientes: [],
        };
    this.datos.aprendizajes ??= [];
    this.datos.siguiente_aprendizaje ??= 1;
    for (const n of this.datos.expedientes) {
      n.resultados ??= [];
      n.historial ??= [
        {
          estado: n.estado,
          fecha: n.creado.slice(0, 10),
        },
      ];
      n.plazo_anios ??= 30;
      n.ingresos_netos_mensuales ??= null;
      n.deudas_mensuales ??= 0;
      n.bitacora ??= [];
      n.cumplimiento ??= {};
      n.arras ??= null;
    }
  }
  _log(t, n, i) {
    t.bitacora.push({
      fecha: ahora(),
      tipo: n,
      detalle: i,
    });
    t.actualizado = ahora();
  }
  guardar() {
    const t = `${this.ruta}.tmp`;
    writeFileSync(t, JSON.stringify(this.datos, null, 2), "utf-8");
    renameSync(t, this.ruta);
  }
  get vacio() {
    return this.datos.expedientes.length === 0;
  }
  _buscar(t) {
    const encontrado = this.datos.expedientes.find((i) => i.id === t);
    if (!encontrado) {
      throw new Error(`No existe el expediente ${t}.`);
    }
    return encontrado;
  }
  crear({
    cliente,
    perfil,
    precio = null,
    importe_hipoteca: importeHipoteca = null,
    comunidad = null,
    notas = "",
    ingresos_netos_mensuales: ingresosNetosMensuales = null,
    deudas_mensuales: deudasMensuales = 0,
    plazo_anios: plazoAnios = 30,
  }) {
    if (!cliente?.trim()) {
      throw new Error("Indicá el nombre del cliente.");
    }
    if (!PERFILES.includes(perfil)) {
      throw new Error(`Perfil '${perfil}' no válido. Opciones: ${PERFILES.join(", ")}`);
    }
    const l = ahora();
    const d = {
      id: this.datos.siguiente_id++,
      cliente: cliente.trim(),
      perfil,
      estado: "estudio",
      precio,
      importe_hipoteca: importeHipoteca,
      comunidad,
      plazo_anios: plazoAnios,
      ingresos_netos_mensuales: ingresosNetosMensuales,
      deudas_mensuales: deudasMensuales,
      banco: null,
      fecha_tasacion: null,
      fecha_fein: null,
      fecha_firma: null,
      notas,
      creado: l,
      actualizado: l,
      documentos: [],
      ofertas: [],
      resultados: [],
      historial: [
        {
          estado: "estudio",
          fecha: hoy(),
        },
      ],
      bitacora: [],
      cumplimiento: {},
      arras: null,
    };
    this._log(d, "creado", `Expediente creado (perfil ${perfil}).`);
    this.datos.expedientes.push(d);
    this.guardar();
    return this.obtener(d.id);
  }
  obtener(t) {
    const expediente = this._buscar(t);
    const i = expediente.documentos.map((r) => r.documento);
    return {
      ...expediente,
      documentos_entregados: i,
      documentos_pendientes: documentosPara(expediente.perfil).filter((r) => !i.includes(r)),
    };
  }
  listar(t) {
    if (t != null && !ESTADOS.includes(t)) {
      throw new Error(`Estado '${t}' no válido. Opciones: ${ESTADOS.join(", ")}`);
    }
    return this.datos.expedientes
      .filter((n) => !t || n.estado === t)
      .map(
        ({
          id,
          cliente,
          perfil,
          estado,
          precio,
          importe_hipoteca: importeHipoteca,
          banco,
          fecha_firma: fechaFirma,
          actualizado,
        }) => ({
          id,
          cliente,
          perfil,
          estado,
          precio,
          importe_hipoteca: importeHipoteca,
          banco,
          fecha_firma: fechaFirma,
          actualizado,
        }),
      );
  }
  actualizar(t, n) {
    const expediente = this._buscar(t);
    const r = Object.fromEntries(Object.entries(n).filter(([, s]) => s != null));
    const filtrados = Object.keys(r).filter((s) => !CAMPOS_EDITABLES.has(s));
    if (filtrados.length) {
      throw new Error(`Campos no editables: ${filtrados.join(", ")}`);
    }
    if (!Object.keys(r).length) {
      throw new Error("No indicaste ningún cambio.");
    }
    if ("estado" in r && !ESTADOS.includes(r.estado)) {
      throw new Error(`Estado '${r.estado}' no válido. Opciones: ${ESTADOS.join(", ")}`);
    }
    for (const s of CAMPOS_FECHA) {
      if (s in r) {
        validarFecha(r[s]);
      }
    }
    if (r.estado && r.estado !== expediente.estado) {
      expediente.historial.push({
        estado: r.estado,
        fecha: hoy(),
      });
      this._log(expediente, "estado", `Estado: ${expediente.estado} → ${r.estado}.`);
    }
    const a = Object.entries(r).filter(([s]) => s !== "estado");
    if (a.length) {
      this._log(expediente, "cambio", a.map(([s, c]) => `${s}: ${c}`).join("; "));
    }
    Object.assign(expediente, r, {
      actualizado: ahora(),
    });
    this.guardar();
    return this.obtener(t);
  }
  eliminar(t) {
    const expediente = this._buscar(t);
    this.datos.expedientes = this.datos.expedientes.filter((i) => i.id !== t);
    this.guardar();
    return {
      eliminado: t,
      cliente: expediente.cliente,
    };
  }
  registrarDocumento(t, n) {
    const expediente = this._buscar(t);
    const texto = normalizar(n);
    const filtrados = documentosPara(expediente.perfil).filter((s) => normalizar(s).includes(texto));
    const a = filtrados.length === 1 ? filtrados[0] : n.trim();
    expediente.documentos = expediente.documentos.filter((s) => s.documento !== a);
    expediente.documentos.push({
      documento: a,
      fecha_entrega: hoy(),
    });
    this._log(expediente, "documento", `Entregado: ${a}.`);
    this.guardar();
    return this.obtener(t);
  }
  registrarDatosDocumento(
    t,
    { tipo, fecha_emision: fechaEmision, fecha_caducidad: fechaCaducidad, datos = {}, nombre },
  ) {
    const expediente = this._buscar(t);
    if (!(tipo in NOMBRES_DOCUMENTO)) {
      throw new Error(`Tipo de documento no válido. Opciones: ${Object.keys(NOMBRES_DOCUMENTO).join(", ")}`);
    }
    if (fechaEmision) {
      validarFecha(fechaEmision);
    }
    if (fechaCaducidad) {
      validarFecha(fechaCaducidad);
    }
    const c = NOMBRES_DOCUMENTO[tipo] ?? nombre?.trim() ?? "Otro documento";
    const u = {
      documento: c,
      tipo,
      fecha_entrega: hoy(),
      fecha_emision: fechaEmision ?? null,
      fecha_caducidad: fechaCaducidad ?? null,
      datos,
    };
    if (!["nomina", "extracto_bancario"].includes(tipo)) {
      expediente.documentos = expediente.documentos.filter((d) => d.documento !== c);
    }
    expediente.documentos.push(u);
    if (tipo === "tasacion" && fechaEmision) {
      expediente.fecha_tasacion = fechaEmision;
    }
    this._log(
      expediente,
      "documento",
      `Leído y guardado: ${c}${fechaEmision ? ` (emitido ${fechaEmision})` : ""}.`,
    );
    this.guardar();
    const filtrados = expediente.documentos.filter((d) => d.tipo === "nomina");
    return {
      expediente: t,
      guardado: u,
      ...(tipo === "nomina"
        ? {
            nominas_cargadas: filtrados.length,
            nominas_necesarias: 3,
          }
        : {}),
      documentos_pendientes: this.obtener(t).documentos_pendientes,
    };
  }
  vencimientos(t, { hoy: n = hoy(), expedienteId, diasAviso } = {}) {
    const documentos = t.documentos;
    const a = diasAviso ?? documentos.dias_aviso;
    const s = [];
    const c = expedienteId != null ? [this._buscar(expedienteId)] : this.datos.expedientes;
    for (const u of c) {
      if (expedienteId == null && ["firmado", "descartado"].includes(u.estado)) {
        continue;
      }
      const l = {};
      for (const d of u.documentos) {
        const tipo = d.tipo ?? d.documento;
        const f = d.fecha_emision ?? d.fecha_caducidad ?? "";
        if (!l[tipo] || f > (l[tipo].fecha_emision ?? l[tipo].fecha_caducidad ?? "")) {
          l[tipo] = d;
        }
      }
      for (const d of Object.values(l)) {
        let fechaCaducidad = d.fecha_caducidad;
        const f = d.tipo ? documentos.validez_dias[d.tipo] : null;
        if (!fechaCaducidad && d.fecha_emision && f) {
          const h = new Date(Date.parse(d.fecha_emision));
          h.setUTCDate(h.getUTCDate() + f);
          fechaCaducidad = h.toISOString().slice(0, 10);
        }
        if (!fechaCaducidad) {
          continue;
        }
        const m = diasEntre(n, fechaCaducidad);
        if (m <= a) {
          s.push({
            expediente: u.id,
            cliente: u.cliente,
            documento: d.documento,
            emitido: d.fecha_emision,
            vence: fechaCaducidad,
            estado: m < 0 ? "vencido" : "por vencer",
            dias: m,
          });
        }
      }
    }
    return s.sort((u, l) => u.dias - l.dias);
  }
  registrarOferta(t, n) {
    const expediente = this._buscar(t);
    if (!["fijo", "variable", "mixto"].includes(n.tipo)) {
      throw new Error("El tipo tiene que ser fijo, variable o mixto.");
    }
    expediente.ofertas.push({
      id: expediente.ofertas.length + 1,
      banco: n.banco,
      tipo: n.tipo,
      importe: n.importe,
      plazo_anios: n.plazo_anios,
      tin: n.tin ?? null,
      diferencial: n.diferencial ?? null,
      anios_fijos: n.anios_fijos ?? null,
      comision_apertura: n.comision_apertura ?? 0,
      coste_vinculaciones_anual: n.coste_vinculaciones_anual ?? 0,
      rebaja_bonificaciones: n.rebaja_bonificaciones ?? 0,
      registrada: ahora(),
    });
    this._log(expediente, "oferta", `Oferta de ${n.banco} (${n.tipo}).`);
    this.guardar();
    return this.obtener(t);
  }
  ofertas(t) {
    return this._buscar(t).ofertas;
  }
  registrarResultado(t, n, i) {
    const expediente = this._buscar(t);
    if (!n.banco?.trim()) {
      throw new Error("Indicá el banco.");
    }
    if (!RESULTADOS.includes(n.resultado)) {
      throw new Error("El resultado tiene que ser 'aprobado' o 'rechazado'.");
    }
    if (n.resultado === "rechazado" && !n.motivo) {
      throw new Error("Indicá el motivo del rechazo: es lo que permite aprender de él.");
    }
    const o = {
      banco: n.banco.trim(),
      resultado: n.resultado,
      tipo: n.tipo ?? null,
      tin_final: n.tin_final ?? null,
      diferencial_final: n.diferencial_final ?? null,
      dias_respuesta: n.dias_respuesta ?? null,
      motivo: n.motivo ?? null,
      fecha: hoy(),
      caracteristicas: caracteristicas(expediente, i, n.tin_final),
    };
    expediente.resultados = expediente.resultados.filter((a) => a.banco !== o.banco);
    expediente.resultados.push(o);
    this._log(expediente, "resultado", `${o.banco}: ${o.resultado}${o.motivo ? ` (${o.motivo})` : ""}.`);
    this.guardar();
    return {
      expediente: t,
      resultado_guardado: o,
    };
  }
  resultados() {
    return this.datos.expedientes.flatMap((t) =>
      t.resultados.map((n) => ({
        ...n,
        expediente: t.id,
      })),
    );
  }
  registrarEvento(t, n, i) {
    const expediente = this._buscar(t);
    if (!TIPOS_EVENTO.includes(n)) {
      throw new Error(`Tipo de evento no válido. Opciones: ${TIPOS_EVENTO.join(", ")}`);
    }
    if (!i?.trim()) {
      throw new Error("Describí el evento.");
    }
    this._log(expediente, n, i.trim());
    this.guardar();
    return {
      expediente: t,
      evento: expediente.bitacora.at(-1),
    };
  }
  bitacora(t) {
    const expediente = this._buscar(t);
    return {
      expediente: t,
      cliente: expediente.cliente,
      eventos: expediente.bitacora,
    };
  }
  registrarCumplimiento(t, n, { fecha, nota } = {}, o) {
    const expediente = this._buscar(t);
    const encontrado = o.cumplimiento.requisitos.find((u) => u.id === n);
    if (!encontrado) {
      throw new Error(
        `Requisito no válido. Opciones: ${o.cumplimiento.requisitos.map((u) => u.id).join(", ")}`,
      );
    }
    const c = fecha ? validarFecha(fecha) : hoy();
    expediente.cumplimiento[n] = {
      fecha: c,
      nota: nota ?? null,
      registrado: ahora(),
    };
    if (n === "fein_entregada" && !expediente.fecha_fein) {
      expediente.fecha_fein = c;
    }
    this._log(
      expediente,
      "cumplimiento",
      `${encontrado.nombre}: registrado con fecha ${c}${nota ? ` (${nota})` : ""}.`,
    );
    this.guardar();
    return this.auditoria(o, {
      expedienteId: t,
    });
  }
  auditoria(t, { expedienteId, hoy: i = hoy() } = {}) {
    const requisitos = t.cumplimiento.requisitos;
    const diasMinimosFeinFirma = t.plazos.dias_minimos_fein_firma;
    const a = (u) => {
      const l = ESTADOS.indexOf(u.estado === "descartado" ? "estudio" : u.estado);
      const d = (v) => u.historial.find((y) => y.estado === v)?.fecha ?? null;
      const p = requisitos.map((v) => {
        const y = u.cumplimiento[v.id];
        const x = l >= ESTADOS.indexOf(v.desde_estado);
        const O = {
          requisito: v.id,
          nombre: v.nombre,
          referencia: v.referencia,
        };
        if (!y) {
          return {
            ...O,
            estado: x ? "pendiente" : "todavía no aplica",
          };
        }
        const E = [];
        const w = v.antes_de ? d(v.antes_de) : null;
        if (w && y.fecha > w) {
          E.push(`registrado el ${y.fecha}, después de pasar a ${v.antes_de} (${w})`);
        }
        if (
          v.id === "fein_entregada" &&
          u.fecha_firma &&
          diasEntre(y.fecha, u.fecha_firma) < diasMinimosFeinFirma
        ) {
          E.push(
            `solo ${diasEntre(y.fecha, u.fecha_firma)} días antes de la firma (mínimo ${diasMinimosFeinFirma})`,
          );
        }
        if (v.id === "acta_notarial" && u.fecha_firma && y.fecha >= u.fecha_firma) {
          E.push("el acta tiene que ser anterior al día de la firma");
        }
        return {
          ...O,
          estado: E.length ? "fuera de plazo" : "cumplido",
          fecha: y.fecha,
          problemas: E,
        };
      });
      const filtrados = p.filter((v) => v.estado !== "todavía no aplica");
      const m = filtrados.filter((v) => v.estado === "cumplido").length;
      const h = p.filter((v) => v.estado === "fuera de plazo");
      const g = p.filter((v) => v.estado === "pendiente");
      return {
        expediente: u.id,
        cliente: u.cliente,
        estado_expediente: u.estado,
        cumplimiento: filtrados.length
          ? `${Math.round((m / filtrados.length) * 100)}%`
          : "sin requisitos aplicables todavía",
        nivel: h.length ? "incumplimiento" : g.length ? "riesgo" : "ok",
        pendientes: g.map((v) => v.nombre),
        fuera_de_plazo: h.map((v) => `${v.nombre}: ${v.problemas.join("; ")}`),
        detalle: p,
      };
    };
    if (expedienteId != null) {
      return a(this._buscar(expedienteId));
    }
    const c = this.datos.expedientes.filter((u) => !["firmado", "descartado"].includes(u.estado)).map(a);
    return {
      expedientes_revisados: c.length,
      con_incumplimientos: c.filter((u) => u.nivel === "incumplimiento").length,
      con_pendientes: c.filter((u) => u.nivel === "riesgo").length,
      informes: c.map(({ detalle, ...l }) => l),
      conservacion: `Guardá la documentación de cada operación al menos ${t.cumplimiento.conservacion_anios} años.`,
      aviso: "Checklist orientativo: no sustituye el asesoramiento legal.",
    };
  }
  registrarArras(
    t,
    { importe, fecha_limite: fechaLimite, condicionadas_a_financiacion: condicionadasAFinanciacion },
  ) {
    const expediente = this._buscar(t);
    if (!(importe > 0)) {
      throw new Error("Indicá el importe de las arras.");
    }
    validarFecha(fechaLimite);
    expediente.arras = {
      importe,
      fecha_limite: fechaLimite,
      condicionadas_a_financiacion: condicionadasAFinanciacion ?? null,
    };
    this._log(
      expediente,
      "arras",
      `Arras de ${importe} € con fecha límite ${fechaLimite}` +
        (condicionadasAFinanciacion == null
          ? "."
          : condicionadasAFinanciacion
            ? ", condicionadas a la financiación."
            : ", NO condicionadas a la financiación."),
    );
    this.guardar();
    return this.obtener(t);
  }
  guardarAprendizaje({ texto, banco = null, perfil = null }) {
    if (!texto?.trim()) {
      throw new Error("El aprendizaje está vacío.");
    }
    if (perfil && !PERFILES.includes(perfil)) {
      throw new Error(`Perfil '${perfil}' no válido. Opciones: ${PERFILES.join(", ")}`);
    }
    const r = {
      id: this.datos.siguiente_aprendizaje++,
      texto: texto.trim(),
      banco,
      perfil,
      fecha: hoy(),
    };
    this.datos.aprendizajes.push(r);
    this.guardar();
    return r;
  }
  listarAprendizajes({ banco, perfil, buscar } = {}) {
    const r = buscar ? normalizar(buscar) : null;
    return this.datos.aprendizajes.filter(
      (o) =>
        (!banco || !o.banco || normalizar(o.banco) === normalizar(banco)) &&
        (!perfil || !o.perfil || o.perfil === perfil) &&
        (!r || normalizar(o.texto).includes(r)),
    );
  }
  eliminarAprendizaje(t) {
    const n = this.datos.aprendizajes.length;
    this.datos.aprendizajes = this.datos.aprendizajes.filter((i) => i.id !== t);
    if (this.datos.aprendizajes.length === n) {
      throw new Error(`No existe el aprendizaje ${t}.`);
    }
    this.guardar();
    return {
      eliminado: t,
    };
  }
  eliminarDatosEjemplo() {
    const t = this.datos.expedientes.length;
    const n = this.datos.aprendizajes.length;
    this.datos.expedientes = this.datos.expedientes.filter((i) => !i.ejemplo);
    this.datos.aprendizajes = this.datos.aprendizajes.filter((i) => !i.ejemplo);
    this.guardar();
    return {
      expedientes_eliminados: t - this.datos.expedientes.length,
      aprendizajes_eliminados: n - this.datos.aprendizajes.length,
    };
  }
  alertas(t, { hoy: n = hoy(), diasAviso = 7 } = {}) {
    const plazos = t.plazos;
    const o = [];
    const a = (c, u, l) =>
      o.push({
        expediente: c.id,
        cliente: c.cliente,
        estado: c.estado,
        nivel: u,
        mensaje: l,
      });
    for (const c of this.datos.expedientes) {
      if (c.estado === "firmado" || c.estado === "descartado") {
        continue;
      }
      const { fecha_fein: fechaFein, fecha_firma: fechaFirma, fecha_tasacion: fechaTasacion } = c;
      if (fechaFein && fechaFirma && diasEntre(fechaFein, fechaFirma) < plazos.dias_minimos_fein_firma) {
        a(
          c,
          "critica",
          `Entre la FEIN (${fechaFein}) y la firma (${fechaFirma}) hay ${diasEntre(fechaFein, fechaFirma)} días: la Ley 5/2019 exige al menos ${plazos.dias_minimos_fein_firma} días naturales.`,
        );
      }
      if (fechaFirma) {
        const f = diasEntre(n, fechaFirma);
        if (f < 0) {
          a(c, "alta", `La firma estaba prevista el ${fechaFirma} y el expediente no figura como firmado.`);
        } else {
          if (f <= diasAviso) {
            a(c, "media", `Firma en ${f} días (${fechaFirma}).`);
          }
        }
      }
      if (fechaTasacion && diasEntre(fechaTasacion, n) > plazos.validez_tasacion_dias) {
        a(
          c,
          "media",
          `La tasación tiene ${diasEntre(fechaTasacion, n)} días: el banco podría pedir actualizarla.`,
        );
      }
      if (c.estado === "estudio" || c.estado === "documentacion") {
        const documentosPendientes = this.obtener(c.id).documentos_pendientes;
        if (documentosPendientes.length) {
          a(
            c,
            "baja",
            `Faltan ${documentosPendientes.length} documentos: ${documentosPendientes.slice(0, 3).join(", ")}${documentosPendientes.length > 3 ? "…" : ""}`,
          );
        }
      }
      const p = diasEntre(c.actualizado.slice(0, 10), n);
      if (p > plazos.dias_sin_movimiento) {
        a(c, "baja", `Sin movimiento hace ${p} días.`);
      }
      if (c.arras && t.arras) {
        const {
          importe,
          fecha_limite: fechaLimite,
          condicionadas_a_financiacion: condicionadasAFinanciacion,
        } = c.arras;
        const g = diasEntre(n, fechaLimite);
        const v = ESTADOS.indexOf(c.estado) >= ESTADOS.indexOf("fein");
        if (g < 0) {
          a(
            c,
            "alta",
            `Venció la fecha límite de las arras (${fechaLimite}, ${importe} €) sin firmar: revisar con el cliente y la otra parte.`,
          );
        } else {
          if (g <= t.arras.dias_aviso) {
            a(
              c,
              v ? "media" : "critica",
              `Quedan ${g} días para la fecha límite de las arras (${fechaLimite}, ${importe} €) y el expediente está en '${c.estado}'.`,
            );
          }
        }
        if (fechaFirma && fechaFirma > fechaLimite) {
          a(
            c,
            "critica",
            `La firma prevista (${fechaFirma}) es posterior a la fecha límite de las arras (${fechaLimite}).`,
          );
        }
        if (condicionadasAFinanciacion === false) {
          a(
            c,
            "media",
            `Las arras (${importe} €) no están condicionadas a la financiación: si ningún banco aprueba, el cliente podría perderlas.`,
          );
        }
      }
    }
    for (const c of this.vencimientos(t, {
      hoy: n,
    })) {
      const expediente = this._buscar(c.expediente);
      a(
        expediente,
        c.estado === "vencido" ? "alta" : "baja",
        c.estado === "vencido"
          ? `${c.documento} vencido desde el ${c.vence}: pedir uno nuevo antes de enviarlo al banco.`
          : `${c.documento} vence en ${c.dias} días (${c.vence}).`,
      );
    }
    if (t.cumplimiento) {
      for (const c of this.auditoria(t, {
        hoy: n,
      }).informes) {
        const filtrados = c.fuera_de_plazo.filter((l) => !l.startsWith("FEIN entregada"));
        if (filtrados.length) {
          a(this._buscar(c.expediente), "alta", `Cumplimiento fuera de plazo: ${filtrados.join(" | ")}`);
        }
      }
    }
    const s = {
      critica: 0,
      alta: 1,
      media: 2,
      baja: 3,
    };
    return o.sort((c, u) => s[c.nivel] - s[u.nivel] || c.expediente - u.expediente);
  }
}

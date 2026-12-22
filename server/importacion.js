// Importación de clientes desde Excel, CSV o datos extraídos de textos.
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import readXlsxFile from "read-excel-file/node";
import { configurarBanco } from "./ajustes.js";
import { caracteristicas } from "./aprendizaje.js";
import { normalizar, normalizarComunidad } from "./config.js";
import { ESTADOS, PERFILES } from "./expedientes.js";

const hoyImportacion = () => new Date().toLocaleDateString("sv-SE");
const redondearFraccion = (e) => Math.round(e * 1e4) / 1e4;
const textoPorcentaje = (e) => `${(e * 100).toFixed(1)}%`;

function leerCsv(texto) {
  const t = texto.split(/\r?\n/, 1)[0];
  const n = [";", "	", ","].map((s) => [s, t.split(s).length]).sort((s, c) => c[1] - s[1])[0][0];
  const i = [];
  let r = [];
  let o = "";
  let a = false;
  for (let s = 0; s < texto.length; s++) {
    const c = texto[s];
    if (a) {
      if (c === '"' && texto[s + 1] === '"') {
        o += '"';
        s++;
      } else {
        if (c === '"') {
          a = false;
        } else {
          o += c;
        }
      }
    } else {
      if (c === '"') {
        a = true;
      } else {
        if (c === n) {
          r.push(o);
          o = "";
        } else {
          if (
            c ===
              `
` ||
            c === "\r"
          ) {
            if (
              c === "\r" &&
              texto[s + 1] ===
                `
`
            ) {
              s++;
            }
            r.push(o);
            i.push(r);
            r = [];
            o = "";
          } else {
            o += c;
          }
        }
      }
    }
  }
  if (o || r.length) {
    r.push(o);
    i.push(r);
  }
  return i.filter((s) => s.some((c) => String(c).trim() !== ""));
}

export async function leerPlanilla(ruta, hoja) {
  const n = extname(ruta).toLowerCase();
  let i;
  if (n === ".xlsx") {
    i = (await readXlsxFile(ruta)).map((o) => ({
      nombre: o.sheet,
      filas: o.data,
    }));
  } else if ([".csv", ".tsv", ".txt"].includes(n)) {
    i = [
      {
        nombre: "datos",
        filas: leerCsv(readFileSync(ruta, "utf-8").replace(/^\uFEFF/, "")),
      },
    ];
  } else {
    throw n === ".xls"
      ? new Error("Los .xls antiguos no se pueden leer: abrilo en Excel y guardalo como .xlsx o .csv.")
      : new Error(
          "Por ruta se leen planillas .xlsx o .csv. Los PDF, Word o textos adjuntalos o pegalos en el chat y Claude extrae los datos.",
        );
  }
  const r = hoja
    ? i.find((o) => normalizar(o.nombre) === normalizar(hoja))
    : i.find((o) => o.filas.length > 1);
  if (!r) {
    throw new Error(
      `No encontré datos${hoja ? ` en la hoja '${hoja}'` : ""}. Hojas: ${i.map((o) => o.nombre).join(", ")}`,
    );
  }
  return {
    hojas: i.map((o) => o.nombre),
    hoja: r.nombre,
    filas: r.filas,
  };
}
const COLUMNAS_CONOCIDAS = [
  ["fecha_firma", ["fecha firma", "fecha de firma", "fecha escritura", "firma"]],
  ["fecha_fein", ["fecha fein", "fein"]],
  ["fecha_tasacion", ["fecha tasacion", "fecha de tasacion"]],
  ["fecha_alta", ["fecha alta", "fecha de alta", "fecha entrada", "fecha inicio", "fecha contacto", "alta"]],
  [
    "importe_hipoteca",
    [
      "importe prestamo",
      "importe del prestamo",
      "importe hipoteca",
      "importe solicitado",
      "hipoteca",
      "prestamo",
      "financiacion",
      "capital",
    ],
  ],
  [
    "precio",
    ["precio", "valor vivienda", "valor de compra", "valor compra", "importe compra", "inmueble", "vivienda"],
  ],
  ["ingresos_netos_mensuales", ["ingresos", "sueldo", "salario", "neto mensual", "nomina"]],
  ["deudas_mensuales", ["deudas", "otras cuotas", "prestamos actuales", "cargas"]],
  ["ahorros", ["ahorro", "aportacion", "entrada"]],
  [
    "perfil",
    ["situacion laboral", "perfil", "tipo de cliente", "tipo cliente", "empleo", "ocupacion", "regimen"],
  ],
  ["estado", ["estado", "fase", "etapa", "status", "situacion expediente", "situacion"]],
  ["resultado", ["resultado", "respuesta banco", "respuesta", "decision", "aprobada", "aprobado"]],
  ["motivo", ["motivo", "causa"]],
  ["tin_final", ["tipo de interes", "tipo interes", "tin", "interes"]],
  ["tipo", ["tipo hipoteca", "tipo de hipoteca", "modalidad"]],
  ["dias_respuesta", ["dias respuesta", "dias de respuesta", "tiempo respuesta"]],
  ["plazo_anios", ["plazo"]],
  ["banco", ["banco", "entidad"]],
  ["comunidad", ["comunidad", "ccaa", "provincia", "ciudad", "localidad", "ubicacion", "zona"]],
  ["edad", ["edad"]],
  ["cliente", ["cliente", "nombre", "titular", "comprador"]],
  ["notas", ["notas", "observaciones", "comentarios"]],
  ["fecha_alta", ["fecha"]],
];
const COLUMNAS_PRIVADAS = [
  "dni",
  "nie",
  "nif",
  "pasaporte",
  "telefono",
  "movil",
  "email",
  "correo",
  "mail",
  "direccion",
  "domicilio",
  "iban",
  "cuenta",
  "codigo postal",
];
export const CAMPOS_IMPORTABLES = [...new Set(COLUMNAS_CONOCIDAS.map(([e]) => e))];

export function detectarColumnas(encabezados) {
  const t = {};
  const n = [];
  const i = [];
  const r = new Set();
  encabezados.forEach((o, a) => {
    const s = normalizar(String(o ?? "")).replace(/_/g, " ");
    if (!s) {
      return;
    }
    if (COLUMNAS_PRIVADAS.some((u) => s.split(" ").includes(u) || s === u)) {
      n.push(String(o));
      return;
    }
    const c = COLUMNAS_CONOCIDAS.find(([u, l]) => !r.has(u) && l.some((d) => s === d || s.includes(d)))?.[0];
    if (c) {
      t[a] = c;
      r.add(c);
    } else {
      i.push(String(o));
    }
  });
  return {
    mapeo: t,
    ignoradasPrivacidad: n,
    sinReconocer: i,
  };
}

function leerNumero(valor) {
  if (valor == null || valor === "") {
    return null;
  }
  if (typeof valor == "number") {
    return valor;
  }
  let t = String(valor)
    .replace(/[€$\s]|eur(os)?/gi, "")
    .replace("%", "");
  if (!t) {
    return null;
  }
  if (t.includes(".") && t.includes(",")) {
    t = t.replace(/\./g, "").replace(",", ".");
  } else {
    if (t.includes(",")) {
      t = t.replace(",", ".");
    } else {
      if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
        t = t.replace(/\./g, "");
      }
    }
  }
  const n = Number.parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

function leerFecha(valor) {
  if (valor == null || valor === "") {
    return null;
  }
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10);
  }
  if (typeof valor == "number" && valor > 2e4 && valor < 8e4) {
    return new Date(Date.UTC(1899, 11, 30) + valor * 864e5).toISOString().slice(0, 10);
  }
  const t = String(valor).trim();
  let n = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return n
    ? `${n[1]}-${n[2]}-${n[3]}`
    : ((n = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)),
      n
        ? `${n[3].length === 2 ? `20${n[3]}` : n[3]}-${n[2].padStart(2, "0")}-${n[1].padStart(2, "0")}`
        : null);
}

function leerPerfil(valor) {
  const t = normalizar(String(valor ?? "")).replace(/_/g, " ");
  return t
    ? /autonom|cuenta propia|freelance/.test(t)
      ? "autonomo"
      : /funcionari/.test(t)
        ? "funcionario"
        : /no resid|extranjer|non resid/.test(t)
          ? "no_residente"
          : /asalariad|cuenta ajena|nomina|emplead|indefinid|temporal|contrato/.test(t)
            ? "asalariado"
            : PERFILES.includes(t.replace(/ /g, "_"))
              ? t.replace(/ /g, "_")
              : null
    : null;
}

function leerEstado(valor) {
  const t = normalizar(String(valor ?? "")).replace(/_/g, " ");
  return t
    ? ESTADOS.includes(t.replace(/ /g, "_"))
      ? t.replace(/ /g, "_")
      : /firmad|cerrad|escriturad|concluid/.test(t)
        ? "firmado"
        : /rechaz|cancel|descart|denegad|perdid|desist|anulad/.test(t)
          ? "descartado"
          : /fein|oferta vinculante/.test(t)
            ? "fein"
            : /notar/.test(t)
              ? "notaria"
              : /tasac/.test(t)
                ? "tasacion"
                : /enviad|en banco|bancos|negociac/.test(t)
                  ? "enviado_bancos"
                  : /document|papeles/.test(t)
                    ? "documentacion"
                    : /nuevo|lead|estudio|consulta|contacto|inicial/.test(t)
                      ? "estudio"
                      : null
    : null;
}

function leerResultado(valor) {
  const t = normalizar(String(valor ?? "")).replace(/_/g, " ");
  return t
    ? /aprob|concedid|firmad|^ok$|^si$|favorable/.test(t)
      ? "aprobado"
      : /rechaz|denegad|^no$|desfavorable/.test(t)
        ? "rechazado"
        : null
    : null;
}
const PROVINCIAS = {
  andalucia: ["almeria", "cadiz", "cordoba", "granada", "huelva", "jaen", "malaga", "sevilla"],
  aragon: ["huesca", "teruel", "zaragoza"],
  asturias: ["oviedo", "gijon"],
  illes_balears: ["mallorca", "palma", "ibiza", "menorca"],
  canarias: ["las_palmas", "santa_cruz_de_tenerife", "tenerife", "gran_canaria"],
  cantabria: ["santander"],
  castilla_la_mancha: ["albacete", "ciudad_real", "cuenca", "guadalajara", "toledo"],
  castilla_y_leon: [
    "avila",
    "burgos",
    "leon",
    "palencia",
    "salamanca",
    "segovia",
    "soria",
    "valladolid",
    "zamora",
  ],
  cataluna: ["barcelona", "girona", "gerona", "lleida", "lerida", "tarragona"],
  comunitat_valenciana: ["alicante", "alacant", "castellon", "castello", "valencia"],
  extremadura: ["badajoz", "caceres"],
  galicia: [
    "a_coruna",
    "la_coruna",
    "coruna",
    "lugo",
    "ourense",
    "orense",
    "pontevedra",
    "vigo",
    "santiago_de_compostela",
  ],
  madrid: ["madrid"],
  murcia: ["cartagena"],
  navarra: ["pamplona"],
  pais_vasco: [
    "alava",
    "araba",
    "bizkaia",
    "vizcaya",
    "gipuzkoa",
    "guipuzcoa",
    "bilbao",
    "san_sebastian",
    "donostia",
    "vitoria",
  ],
  la_rioja: ["rioja", "logrono"],
};

function leerComunidad(valor, t) {
  if (valor == null || String(valor).trim() === "") {
    return null;
  }
  try {
    return normalizarComunidad(String(valor), t);
  } catch {
    const texto = normalizar(String(valor));
    for (const [i, r] of Object.entries(PROVINCIAS)) {
      if (r.includes(texto)) {
        return i;
      }
    }
    return null;
  }
}

function normalizarFila(fila, t) {
  const n = [];
  const i = {};
  const r = (o) => (o == null ? null : String(o).trim() || null);
  i.cliente = r(fila.cliente);
  i.perfil = leerPerfil(fila.perfil);
  if (fila.perfil && !i.perfil) {
    n.push(`Perfil '${fila.perfil}' no reconocido.`);
  }
  if (!i.perfil) {
    i.perfil = "asalariado";
    n.push("Sin perfil: se asumió asalariado.");
  }
  if (/temporal/i.test(String(fila.perfil ?? fila.tipo_contrato ?? ""))) {
    i.tipo_contrato = "temporal";
  }
  for (const o of [
    "precio",
    "importe_hipoteca",
    "ingresos_netos_mensuales",
    "deudas_mensuales",
    "ahorros",
    "tin_final",
    "dias_respuesta",
    "plazo_anios",
    "edad",
  ]) {
    const a = leerNumero(fila[o]);
    if (fila[o] != null && fila[o] !== "" && a == null) {
      n.push(`${o}: '${fila[o]}' no es un número.`);
    }
    i[o] = a;
  }
  if (i.ingresos_netos_mensuales != null && i.ingresos_netos_mensuales > 15e3) {
    n.push(
      `Ingresos de ${i.ingresos_netos_mensuales}: parecen anuales o brutos; se dividieron por 12 como estimación mensual.`,
    );
    i.ingresos_netos_mensuales = Math.round(i.ingresos_netos_mensuales / 12);
  }
  if (i.tin_final != null && i.tin_final > 0 && i.tin_final < 0.2) {
    i.tin_final = redondearFraccion(i.tin_final * 100);
  }
  i.comunidad = leerComunidad(fila.comunidad, t);
  if (fila.comunidad && !i.comunidad) {
    n.push(`Ubicación '${fila.comunidad}' no reconocida como comunidad o provincia.`);
  }
  i.estado = leerEstado(fila.estado);
  if (fila.estado && !i.estado) {
    n.push(`Estado '${fila.estado}' no reconocido: se dejó en 'estudio'.`);
  }
  i.resultado = leerResultado(fila.resultado);
  if (!i.resultado && i.estado === "firmado" && fila.banco) {
    i.resultado = "aprobado";
  }
  i.banco = r(fila.banco);
  i.motivo = r(fila.motivo);
  i.tipo = ["fijo", "variable", "mixto"].find((o) => normalizar(String(fila.tipo ?? "")).includes(o)) ?? null;
  for (const o of ["fecha_firma", "fecha_fein", "fecha_tasacion", "fecha_alta"]) {
    i[o] = leerFecha(fila[o]);
    if (fila[o] && !i[o]) {
      n.push(`${o}: '${fila[o]}' no es una fecha reconocible.`);
    }
  }
  i.notas = r(fila.notas) ?? "";
  if (i.resultado === "rechazado" && !i.motivo) {
    i.motivo = "Sin motivo indicado";
  }
  return {
    datos: i,
    avisos: n,
  };
}

export function prepararImportacion(
  repo,
  t,
  { expedientes: n = [], bancos = [], aprendizajes = [] },
  origen,
) {
  const a = new Map(repo.datos.expedientes.map((l) => [normalizar(l.cliente), l.id]));
  const s = new Map();
  const c = [];
  n.forEach((l, d) => {
    const { datos, avisos } = normalizarFila(l, t);
    const m = {
      fila: l._fila ?? d + 1,
      datos,
      avisos,
      accion: "crear",
    };
    if (!datos.cliente) {
      m.accion = "error";
      m.error = "Falta el nombre del cliente.";
    } else {
      const texto = normalizar(datos.cliente);
      if (a.has(texto)) {
        m.accion = "duplicado";
        m.expediente_existente = a.get(texto);
      } else {
        if (s.has(texto)) {
          m.accion = "agregar_a_cliente_del_lote";
          m.de_fila = s.get(texto);
        } else {
          s.set(texto, m.fila);
        }
      }
    }
    c.push(m);
  });
  const u = (l) => c.filter((d) => d.accion === l).length;
  return {
    origen,
    expedientes_a_crear: u("crear"),
    filas_que_agregan_datos_a_otro_cliente: u("agregar_a_cliente_del_lote"),
    resultados_de_bancos: c.filter((l) => l.accion !== "error" && l.datos.banco && l.datos.resultado).length,
    posibles_duplicados: c
      .filter((l) => l.accion === "duplicado")
      .map((l) => ({
        fila: l.fila,
        cliente: l.datos.cliente,
        ya_existe_como: l.expediente_existente,
      })),
    con_errores: c
      .filter((l) => l.accion === "error")
      .map((l) => ({
        fila: l.fila,
        error: l.error,
      })),
    avisos: c
      .filter((l) => l.avisos.length)
      .slice(0, 20)
      .map((l) => ({
        fila: l.fila,
        cliente: l.datos.cliente,
        avisos: l.avisos,
      })),
    bancos_a_configurar: bancos.map((l) => l.nombre),
    aprendizajes_a_guardar: aprendizajes.length,
    ejemplo: c
      .filter((l) => l.accion === "crear")
      .slice(0, 3)
      .map((l) => l.datos),
    _filas: c,
    _bancos: bancos,
    _aprendizajes: aprendizajes,
  };
}

function completarExpediente(repo, t, n, i, r) {
  for (const o of [
    "precio",
    "importe_hipoteca",
    "ingresos_netos_mensuales",
    "comunidad",
    "banco",
    "fecha_firma",
    "fecha_fein",
    "fecha_tasacion",
  ]) {
    if (n[o] == null && i[o] != null) {
      n[o] = i[o];
    }
  }
  if (i.deudas_mensuales != null && !n.deudas_mensuales) {
    n.deudas_mensuales = i.deudas_mensuales;
  }
  if (i.plazo_anios) {
    n.plazo_anios = i.plazo_anios;
  }
  if (i.banco && i.resultado) {
    n.resultados = n.resultados.filter((o) => o.banco !== i.banco);
    n.resultados.push({
      banco: i.banco,
      resultado: i.resultado,
      tipo: i.tipo,
      tin_final: i.tin_final,
      diferencial_final: null,
      dias_respuesta: i.dias_respuesta,
      motivo: i.resultado === "rechazado" ? i.motivo : null,
      fecha: i.fecha_firma ?? i.fecha_alta ?? hoyImportacion(),
      importado: true,
      caracteristicas: caracteristicas(n, t, i.tin_final ?? undefined),
    });
  }
  repo._log(
    n,
    "importado",
    `Datos importados desde ${r}${i.banco ? ` (${i.banco}${i.resultado ? `: ${i.resultado}` : ""})` : ""}.`,
  );
}

export function aplicarImportacion(repo, ajustes, n, i, { incluirDuplicados = false } = {}) {
  const { _filas: Filas, _bancos: Bancos, _aprendizajes: Aprendizajes, origen } = i;
  const u = new Map();
  const l = [];
  let d = 0;
  for (const m of Filas) {
    if (m.accion === "error") {
      continue;
    }
    const datos = m.datos;
    let g;
    if (m.accion === "duplicado") {
      if (!incluirDuplicados) {
        continue;
      }
      g = repo._buscar(m.expediente_existente);
    } else if (m.accion === "agregar_a_cliente_del_lote") {
      g = repo._buscar(u.get(normalizar(datos.cliente)));
    } else {
      const y = repo.crear({
        cliente: datos.cliente,
        perfil: datos.perfil,
        precio: datos.precio,
        importe_hipoteca: datos.importe_hipoteca,
        comunidad: datos.comunidad,
        ingresos_netos_mensuales: datos.ingresos_netos_mensuales,
        deudas_mensuales: datos.deudas_mensuales ?? 0,
        plazo_anios: datos.plazo_anios ?? 30,
        notas: [
          datos.notas,
          datos.ahorros != null ? `Ahorros: ${datos.ahorros} €.` : "",
          datos.edad != null ? `Edad: ${datos.edad}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      });
      g = repo._buscar(y.id);
      g.importado = {
        origen,
        fecha: hoyImportacion(),
      };
      const fechaAlta = datos.fecha_alta ?? hoyImportacion();
      g.historial = [
        {
          estado: "estudio",
          fecha: fechaAlta,
        },
      ];
      g.creado = `${fechaAlta}T09:00:00`;
      const estado =
        datos.estado ?? (datos.fecha_firma && datos.fecha_firma <= hoyImportacion() ? "firmado" : "estudio");
      if (estado !== "estudio") {
        g.estado = estado;
        g.historial.push({
          estado,
          fecha: estado === "firmado" ? (datos.fecha_firma ?? fechaAlta) : fechaAlta,
        });
      }
      u.set(normalizar(datos.cliente), g.id);
      l.push(g.id);
    }
    const v = g.resultados.length;
    completarExpediente(repo, n, g, datos, origen);
    if (g.resultados.length > v || (datos.banco && datos.resultado)) {
      d++;
    }
  }
  let p = 0;
  for (const m of Bancos) {
    configurarBanco(ajustes, m);
    p++;
  }
  let f = 0;
  for (const m of Aprendizajes) {
    repo.guardarAprendizaje(
      typeof m == "string"
        ? {
            texto: m,
          }
        : m,
    );
    f++;
  }
  repo.guardar();
  return {
    expedientes_creados: l.length,
    ids: l,
    resultados_de_bancos: d,
    bancos_configurados: p,
    aprendizajes_guardados: f,
  };
}

export function analizarImportados(repo, t, ids) {
  const i = ids.map((d) => repo._buscar(d));
  const filtrados = i.filter((d) => !["firmado", "descartado"].includes(d.estado));
  const o = filtrados
    .map((d) => ({
      expediente: d.id,
      cliente: d.cliente,
      faltan: [
        d.precio == null && "precio",
        d.importe_hipoteca == null && "importe de la hipoteca",
        d.ingresos_netos_mensuales == null && "ingresos netos",
        d.comunidad == null && "comunidad",
      ].filter(Boolean),
    }))
    .filter((d) => d.faltan.length);
  const a = new Set(t.bancos.map((d) => normalizar(d.nombre)));
  const s = {};
  for (const d of repo.resultados()) {
    (s[d.banco] ??= []).push(d);
  }
  const c = Object.entries(s)
    .filter(([d]) => !a.has(normalizar(d)))
    .map(([d, p]) => {
      const f = p.filter((g) => g.resultado === "aprobado");
      const m = f.map((g) => g.caracteristicas.ltv).filter((g) => g != null);
      const h = f.map((g) => g.caracteristicas.ratio).filter((g) => g != null);
      return {
        banco: d,
        operaciones: p.length,
        aprobadas: f.length,
        financiacion_maxima_vista: m.length ? textoPorcentaje(Math.max(...m)) : null,
        endeudamiento_maximo_visto: h.length ? textoPorcentaje(Math.max(...h)) : null,
        perfiles_aprobados: [...new Set(f.map((g) => g.caracteristicas.perfil))],
      };
    });
  const u = {};
  for (const d of repo.resultados()) {
    if (d.motivo && d.motivo !== "Sin motivo indicado") {
      u[`${d.banco}: ${d.motivo}`] = (u[`${d.banco}: ${d.motivo}`] ?? 0) + 1;
    }
  }
  const l = Object.entries(u)
    .filter(([, d]) => d >= 2)
    .map(([d, p]) => ({
      motivo: d,
      veces: p,
    }));
  return {
    expedientes_abiertos_importados: filtrados.length,
    expedientes_cerrados_importados: i.length - filtrados.length,
    datos_incompletos: o.slice(0, 15),
    bancos_sin_configurar: c,
    motivos_de_rechazo_repetidos: l,
    proximos_pasos: [
      o.length &&
        `Completar los datos que faltan en ${o.length === 1 ? "1 expediente abierto" : `${o.length} expedientes abiertos`} (preguntale al usuario o pedile los documentos).`,
      c.length &&
        `Ofrecer configurar ${c.length === 1 ? "1 banco" : `${c.length} bancos`} con configurar_banco, usando como punto de partida lo que aprobaron (confirmá los valores con el usuario).`,
      l.length && "Ofrecer guardar como aprendizajes los motivos de rechazo que se repiten.",
      filtrados.length && "Revisar alertas_plazos y auditoria_cumplimiento de los expedientes abiertos.",
    ].filter(Boolean),
  };
}

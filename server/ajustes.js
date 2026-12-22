// Revisión y cambio de la configuración: Euríbor, TIN, ITP, bancos y otros parámetros.
import { leerRuta, normalizar, normalizarComunidad } from "./config.js";

const PERFILES_BANCO = ["asalariado", "funcionario", "autonomo", "no_residente"];
const hoyAjustes = () => new Date().toLocaleDateString("sv-SE");
const diasDesde = (e) => (e ? Math.round((Date.parse(hoyAjustes()) - Date.parse(e)) / 864e5) : null);
const fraccionAPorcentaje = (e) => `${+(e * 100).toFixed(2)}%`;

function aFraccion(valor, nombre) {
  const n = typeof valor == "string" ? Number.parseFloat(valor.replace(",", ".").replace("%", "")) : valor;
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${nombre}: valor no válido.`);
  }
  const i = n > 1 ? n / 100 : n;
  if (i > 1.5) {
    throw new Error(`${nombre}: ${valor} parece demasiado alto.`);
  }
  return i;
}
const PARAMETROS_PROTEGIDOS = [
  /^bancos/,
  /^cumplimiento\.requisitos/,
  /^impuestos\.itp/,
  /^ayudas\.itp_reducido/,
  /(^|\.)_/,
];
const PARAMETROS_EN_PORCENTAJE = /(euribor|tin_|pct)/;

export function verConfiguracion(ajustes, seccion) {
  const n = ajustes.config;
  const i = seccion ? leerRuta(n, seccion) : n;
  if (i === undefined) {
    throw new Error(`No existe la sección '${seccion}'.`);
  }
  return {
    ...(seccion
      ? {
          seccion,
        }
      : {}),
    valores: i,
    personalizados: Object.entries(ajustes.datos.actualizado).map(([r, o]) => ({
      parametro: r,
      actualizado: o,
    })),
    ultimos_cambios: ajustes.datos.historial.slice(-10).reverse(),
    unidades:
      "Euríbor, TIN y 'pct' en porcentaje (2.2 = 2,2%). Financiación, endeudamiento, ITP, IVA, AJD y coberturas en fracción (0.8 = 80%).",
  };
}

export function revisarConfiguracion(ajustes, { sinExpedientes = false } = {}) {
  const n = ajustes.config;
  const i = [];
  const r = (f, m, h, g, v) =>
    i.push({
      prioridad: f,
      tema: m,
      situacion: h,
      pregunta_para_el_usuario: g,
      como_guardarlo: v,
    });
  if (sinExpedientes) {
    r(
      "media",
      "Primeros pasos",
      "Todavía no hay ningún expediente guardado.",
      "¿Querés cargar datos de ejemplo ficticios para probar, o importar tus clientes desde un Excel, CSV, PDF o texto?",
      "cargar_datos_ejemplo o importar_planilla / importar_registros",
    );
  }
  const o = ajustes.fechaActualizacion("euribor_12m");
  const a = diasDesde(o);
  if (a == null || a > 31) {
    r(
      "alta",
      "Euríbor",
      o
        ? `El Euríbor configurado (${n.euribor_12m}%) es de hace ${a} días.`
        : `El Euríbor (${n.euribor_12m}%) es el valor de fábrica: nunca se actualizó.`,
      "¿Cuál es el Euríbor a 12 meses de este mes?",
      "actualizar_mercado",
    );
  }
  const s = ajustes.fechaActualizacion("tin_referencia_fijo");
  const c = diasDesde(s);
  if (c == null || c > 60) {
    r(
      "media",
      "TIN de referencia",
      s
        ? `El TIN fijo de referencia (${n.tin_referencia_fijo}%) es de hace ${c} días.`
        : `El TIN fijo de referencia (${n.tin_referencia_fijo}%) es el valor de fábrica.`,
      "¿Qué TIN fijo están ofreciendo hoy, más o menos, los bancos con los que trabajás?",
      "actualizar_mercado",
    );
  }
  const filtrados = n.bancos.filter((f) => /ejemplo/i.test(f.nombre));
  if (n.bancos.length) {
    if (filtrados.length) {
      r(
        "media",
        "Bancos",
        `Hay ${filtrados.length} bancos de ejemplo (ficticios) en la configuración.`,
        "¿Con qué bancos trabajás? Para cada uno: financiación máxima, endeudamiento máximo y qué perfiles acepta (asalariados, funcionarios, autónomos, no residentes).",
        "configurar_banco",
      );
    }
  } else {
    r(
      "media",
      "Bancos",
      "No hay ningún banco configurado: las recomendaciones y los estudios no pueden decir qué bancos encajan.",
      "¿Con qué bancos trabajás? Para cada uno: financiación máxima, endeudamiento máximo y qué perfiles acepta.",
      "configurar_banco",
    );
  }
  if (!Object.keys(n.ayudas.itp_reducido.comunidades ?? {}).length) {
    r(
      "baja",
      "ITP reducido",
      "No hay tipos reducidos de ITP cargados (jóvenes, familias numerosas, discapacidad…).",
      "¿En qué comunidades trabajás más? ¿Conocés sus tipos reducidos de ITP y sus condiciones?",
      "actualizar_itp",
    );
  }
  const l = ajustes.fechaActualizacion("ayudas.aval_ico");
  const d = diasDesde(l);
  if (d == null || d > 90) {
    r(
      "baja",
      "Aval ICO",
      l
        ? `Las condiciones del aval ICO se revisaron hace ${d} días.`
        : "Las condiciones del aval ICO nunca se revisaron desde la instalación.",
      "¿Siguen vigentes las condiciones del aval ICO (edad, ingresos máximos, patrimonio, cobertura)? Si no sabés, conviene comprobarlas en la web del ICO o con el banco.",
      "actualizar_parametro (ruta ayudas.aval_ico...) o actualizar_mercado con confirmar='ayudas.aval_ico'",
    );
  }
  const p = {
    alta: 0,
    media: 1,
    baja: 2,
  };
  i.sort((f, m) => p[f.prioridad] - p[m.prioridad]);
  return {
    al_dia: i.length === 0,
    pendientes: i,
    valores_clave: {
      euribor_12m: `${n.euribor_12m}%`,
      tin_referencia_fijo: `${n.tin_referencia_fijo}%`,
      bancos: n.bancos.map((f) => f.nombre),
    },
    instruccion: i.length
      ? "Preguntale al usuario lo pendiente de prioridad alta antes de hacer cálculos que dependan de eso, de a una pregunta por vez, y guardá cada respuesta con la herramienta indicada."
      : "La configuración está al día.",
  };
}

export function actualizarMercado(
  ajustes,
  { euribor_12m: euribor12m, tin_referencia_fijo: tinReferenciaFijo, confirmar = [] },
) {
  const r = [];
  if (euribor12m != null) {
    if (!(euribor12m > -2 && euribor12m < 15)) {
      throw new Error("El Euríbor tiene que estar en porcentaje, por ejemplo 2.35.");
    }
    r.push(ajustes.cambiar("euribor_12m", euribor12m, "Euríbor del mes"));
    ajustes.cambiar("euribor_fecha", hoyAjustes());
  }
  if (tinReferenciaFijo != null) {
    if (!(tinReferenciaFijo > 0 && tinReferenciaFijo < 20)) {
      throw new Error("El TIN tiene que estar en porcentaje, por ejemplo 2.9.");
    }
    r.push(ajustes.cambiar("tin_referencia_fijo", tinReferenciaFijo, "TIN de referencia"));
  }
  for (const o of confirmar) {
    if (leerRuta(ajustes.config, o) === undefined) {
      throw new Error(`No existe el parámetro '${o}'.`);
    }
    ajustes.confirmar(o);
    r.push({
      parametro: o,
      confirmado: "sin cambios, revisado hoy",
    });
  }
  if (!r.length) {
    throw new Error("Indicá el Euríbor, el TIN de referencia o qué parámetro confirmar.");
  }
  return {
    cambios: r,
    nota: "Los cálculos nuevos ya usan estos valores.",
  };
}

export function actualizarItp(
  ajustes,
  { comunidad, tipo_general: tipoGeneral, reducido, quitar_reducidos: quitarReducidos = false },
) {
  const o = ajustes.config;
  const a = normalizarComunidad(comunidad, o);
  const s = [];
  if (tipoGeneral != null) {
    s.push(ajustes.cambiar(`impuestos.itp.${a}`, aFraccion(tipoGeneral, "ITP"), `ITP general de ${a}`));
  }
  const c = `ayudas.itp_reducido.comunidades.${a}`;
  if (quitarReducidos) {
    s.push(ajustes.cambiar(c, [], `Sin tipos reducidos en ${a}`));
  }
  if (reducido) {
    const u = [...(leerRuta(ajustes.config, c) ?? [])];
    u.push({
      condicion: reducido.condicion,
      tipo: aFraccion(reducido.tipo, "ITP reducido"),
      ...(reducido.edad_max != null
        ? {
            edad_max: reducido.edad_max,
          }
        : {}),
      ...(reducido.precio_max != null
        ? {
            precio_max: reducido.precio_max,
          }
        : {}),
    });
    s.push(ajustes.cambiar(c, u, `ITP reducido en ${a}: ${reducido.condicion}`));
  }
  if (!s.length) {
    throw new Error("Indicá el tipo general, un tipo reducido o quitar_reducidos.");
  }
  return {
    comunidad: a,
    itp_general: fraccionAPorcentaje(ajustes.config.impuestos.itp[a]),
    itp_reducidos: (leerRuta(ajustes.config, c) ?? []).map((u) => ({
      ...u,
      tipo: fraccionAPorcentaje(u.tipo),
    })),
    cambios: s.length,
  };
}

export function configurarBanco(
  ajustes,
  { nombre, ltv_max: ltvMax, ratio_max: ratioMax, acepta, eliminar = false, nuevo_nombre: nuevoNombre },
) {
  const s = ajustes.config.bancos.map((d) => ({
    ...d,
  }));
  const indice = s.findIndex((d) => normalizar(d.nombre) === normalizar(nombre));
  if (eliminar) {
    if (indice < 0) {
      throw new Error(`No existe el banco '${nombre}'. Configurados: ${s.map((p) => p.nombre).join(", ")}`);
    }
    const [d] = s.splice(indice, 1);
    ajustes.cambiar("bancos", s, `Eliminado ${d.nombre}`);
    return {
      eliminado: d.nombre,
      bancos: s.map((p) => p.nombre),
    };
  }
  if (acepta) {
    for (const d of acepta) {
      if (!PERFILES_BANCO.includes(d)) {
        throw new Error(`Perfil '${d}' no válido. Opciones: ${PERFILES_BANCO.join(", ")}`);
      }
    }
  }
  const u = {
    ...(ltvMax != null
      ? {
          ltv_max: aFraccion(ltvMax, "Financiación máxima"),
        }
      : {}),
    ...(ratioMax != null
      ? {
          ratio_max: aFraccion(ratioMax, "Endeudamiento máximo"),
        }
      : {}),
    ...(acepta
      ? {
          acepta,
        }
      : {}),
    ...(nuevoNombre
      ? {
          nombre: nuevoNombre.trim(),
        }
      : {}),
  };
  let l;
  if (indice >= 0) {
    l = Object.assign(s[indice], u);
  } else {
    if (u.ltv_max == null || u.ratio_max == null) {
      throw new Error(
        "Para un banco nuevo indicá al menos la financiación máxima y el endeudamiento máximo.",
      );
    }
    l = {
      nombre: nombre.trim(),
      acepta: ["asalariado", "funcionario"],
      ...u,
    };
    s.push(l);
  }
  ajustes.cambiar("bancos", s, `${indice >= 0 ? "Actualizado" : "Agregado"} ${l.nombre}`);
  return {
    [indice >= 0 ? "actualizado" : "agregado"]: {
      ...l,
      ltv_max: fraccionAPorcentaje(l.ltv_max),
      ratio_max: fraccionAPorcentaje(l.ratio_max),
    },
    bancos: s.map((d) => d.nombre),
  };
}

export function actualizarParametro(ajustes, { parametro, valor, motivo }) {
  if (PARAMETROS_PROTEGIDOS.some((u) => u.test(parametro))) {
    throw new Error(
      "Ese parámetro se cambia con su herramienta específica: configurar_banco (bancos) o actualizar_itp (ITP).",
    );
  }
  const r = leerRuta(ajustes.config, parametro);
  if (r === undefined) {
    throw new Error(`No existe el parámetro '${parametro}'. Mirá los nombres con ver_configuracion.`);
  }
  if (r !== null && typeof r == "object" && !Array.isArray(r)) {
    throw new Error(
      `'${parametro}' es una sección: indicá un valor concreto dentro de ella (por ejemplo ${parametro}.${Object.keys(r)[0]}).`,
    );
  }
  let o = valor;
  let a = null;
  if (typeof r == "number") {
    o = typeof valor == "string" ? Number.parseFloat(valor.replace(",", ".").replace("%", "")) : valor;
    if (!Number.isFinite(o)) {
      throw new Error(`'${parametro}' tiene que ser un número.`);
    }
    const u = parametro.split(".").at(-1);
    if (r > 0 && r <= 1 && o > 1 && o <= 100 && !PARAMETROS_EN_PORCENTAJE.test(u)) {
      a = `Interpreté ${o} como ${o}% y lo guardé como ${o / 100}.`;
      o /= 100;
    }
  } else if (typeof r == "boolean") {
    if (typeof valor != "boolean") {
      throw new Error(`'${parametro}' tiene que ser verdadero o falso.`);
    }
  } else if (Array.isArray(r)) {
    if (!Array.isArray(valor)) {
      throw new Error(`'${parametro}' tiene que ser una lista.`);
    }
  } else {
    if (typeof r == "string" && typeof valor != "string") {
      o = String(valor);
    }
  }
  const s = ajustes.cambiar(parametro, o, motivo ?? null);
  const c = parametro.split(".").slice(0, -1).join(".");
  if (c) {
    ajustes.datos.actualizado[c] = hoyAjustes();
  }
  ajustes.guardar();
  return {
    ...s,
    ...(a
      ? {
          conversion: a,
        }
      : {}),
  };
}

export function restablecerParametro(ajustes, { parametro }) {
  return ajustes.restablecer(parametro);
}

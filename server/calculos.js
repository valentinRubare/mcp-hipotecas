// Cálculos hipotecarios: cuotas, gastos de compraventa, viabilidad y comparación de ofertas.
import { normalizarComunidad } from "./config.js";

const TIPOS_HIPOTECA = ["fijo", "variable", "mixto"];
const redondear = (e) => Math.round(e * 100) / 100;
const porcentaje = (e, t = 1) => `${(e * 100).toFixed(t)}%`;
const euros = (e) => `${Math.round(e).toLocaleString("es-ES")} €`;

export function cuotaMensual(capital, tin, meses) {
  if (capital <= 0) {
    return 0;
  }
  const i = tin / 100 / 12;
  return i === 0 ? capital / meses : (capital * i) / (1 - (1 + i) ** -meses);
}

function capitalPendiente(capital, tin, meses, mesesPagados) {
  const r = tin / 100 / 12;
  if (r === 0) {
    return capital * (1 - mesesPagados / meses);
  }
  const cuota = cuotaMensual(capital, tin, meses);
  const a = mesesPagados;
  return capital * (1 + r) ** a - (cuota * ((1 + r) ** a - 1)) / r;
}

export function capitalMaximo(cuota, tin, meses) {
  if (cuota <= 0) {
    return 0;
  }
  const i = tin / 100 / 12;
  return i === 0 ? cuota * meses : (cuota * (1 - (1 + i) ** -meses)) / i;
}

export function calcularHipoteca({ capital, plazoAnios, tipo, euribor, tin, diferencial, aniosFijos }) {
  if (!(capital > 0)) {
    throw new Error("El capital tiene que ser mayor que 0.");
  }
  if (!(plazoAnios >= 1 && plazoAnios <= 40)) {
    throw new Error("El plazo tiene que estar entre 1 y 40 años.");
  }
  if (!TIPOS_HIPOTECA.includes(tipo)) {
    throw new Error(`Tipo '${tipo}' no válido. Opciones: ${TIPOS_HIPOTECA.join(", ")}`);
  }
  const s = plazoAnios * 12;
  const c = [];
  let u;
  let l;
  if (tipo === "fijo") {
    if (tin == null) {
      throw new Error("Para un tipo fijo indicá el TIN.");
    }
    const cuota = cuotaMensual(capital, tin, s);
    c.push({
      desde_mes: 1,
      hasta_mes: s,
      tin,
      cuota: redondear(cuota),
    });
    u = cuota * s;
  } else if (tipo === "variable") {
    if (diferencial == null) {
      throw new Error("Para un tipo variable indicá el diferencial sobre el Euríbor.");
    }
    const d = euribor + diferencial;
    const cuota = cuotaMensual(capital, d, s);
    c.push({
      desde_mes: 1,
      hasta_mes: s,
      tin: redondear(d),
      cuota: redondear(cuota),
    });
    u = cuota * s;
    l = `Supone el Euríbor constante en ${euribor}% durante todo el préstamo.`;
  } else {
    if (tin == null || diferencial == null || !aniosFijos) {
      throw new Error("Para un tipo mixto indicá TIN del tramo fijo, años fijos y diferencial.");
    }
    if (aniosFijos >= plazoAnios) {
      throw new Error("Los años fijos tienen que ser menos que el plazo total.");
    }
    const d = aniosFijos * 12;
    const cuota = cuotaMensual(capital, tin, s);
    const f = capitalPendiente(capital, tin, s, d);
    const m = euribor + diferencial;
    const h = cuotaMensual(f, m, s - d);
    c.push({
      desde_mes: 1,
      hasta_mes: d,
      tin,
      cuota: redondear(cuota),
    });
    c.push({
      desde_mes: d + 1,
      hasta_mes: s,
      tin: redondear(m),
      cuota: redondear(h),
    });
    u = cuota * d + h * (s - d);
    l = `El tramo variable supone el Euríbor constante en ${euribor}%.`;
  }
  return {
    capital: redondear(capital),
    plazo_anios: plazoAnios,
    tipo,
    cuota_inicial: c[0].cuota,
    tramos: c,
    total_pagado: redondear(u),
    total_intereses: redondear(u - capital),
    ...(l
      ? {
          nota: l,
        }
      : {}),
  };
}

export function gastosCompraventa(precio, comunidad, tipoVivienda, i) {
  if (!(precio > 0)) {
    throw new Error("El precio tiene que ser mayor que 0.");
  }
  const impuestos = i.impuestos;
  const o = normalizarComunidad(comunidad, i);
  let a;
  if (tipoVivienda === "segunda_mano") {
    const l = impuestos.itp[o];
    a = {
      [`ITP (${+(l * 100).toFixed(2)}%)`]: redondear(precio * l),
    };
  } else if (tipoVivienda === "obra_nueva") {
    a = {
      [`IVA (${+(impuestos.iva_vivienda_nueva * 100).toFixed(2)}%)`]: redondear(
        precio * impuestos.iva_vivienda_nueva,
      ),
      [`AJD (${+(impuestos.ajd_obra_nueva * 100).toFixed(2)}%)`]: redondear(
        precio * impuestos.ajd_obra_nueva,
      ),
    };
  } else {
    throw new Error("tipo_vivienda tiene que ser 'segunda_mano' u 'obra_nueva'.");
  }
  const s = Object.fromEntries(Object.entries(i.gastos_compraventa).filter(([l]) => !l.startsWith("_")));
  const c = (l) => Object.values(l).reduce((d, p) => d + p, 0);
  const u = c(a) + c(s);
  return {
    precio: redondear(precio),
    comunidad: o,
    tipo_vivienda: tipoVivienda,
    impuestos: a,
    otros_gastos: s,
    total_gastos: redondear(u),
    porcentaje_sobre_precio: redondear((u / precio) * 100),
    aviso: "Estimación orientativa. Los tipos de ITP pueden tener reducciones según el perfil.",
  };
}

export function estudioViabilidad(
  {
    ingresosNetosMensuales,
    precio,
    ahorros,
    comunidad,
    deudasMensuales = 0,
    tipoVivienda = "segunda_mano",
    uso = "vivienda_habitual",
    plazoAnios = 30,
    tin,
    edadMayorTitular,
    perfil,
  },
  d,
) {
  if (!(ingresosNetosMensuales > 0)) {
    throw new Error("Los ingresos netos mensuales tienen que ser mayores que 0.");
  }
  const limites = d.limites;
  if (!(uso in limites.ltv_max)) {
    throw new Error(`Uso no válido. Opciones: ${Object.keys(limites.ltv_max).join(", ")}`);
  }
  if (!(plazoAnios >= 1 && plazoAnios <= limites.plazo_max_anios)) {
    throw new Error(`El plazo tiene que estar entre 1 y ${limites.plazo_max_anios} años.`);
  }
  tin = tin ?? d.tin_referencia_fijo;
  const f = plazoAnios * 12;
  const gastos = gastosCompraventa(precio, comunidad, tipoVivienda, d);
  const h = precio + gastos.total_gastos;
  const g = Math.max(0, h - ahorros);
  const v = g / precio;
  let y = limites.ltv_max[uso];
  if (perfil === "no_residente" && limites.ltv_max_no_residente != null) {
    y = Math.min(y, limites.ltv_max_no_residente);
  }
  const cuota = cuotaMensual(g, tin, f);
  const O = (cuota + deudasMensuales) / ingresosNetosMensuales;
  const ratioEndeudamientoMax = limites.ratio_endeudamiento_max;
  const w = [
    {
      criterio: "Financiación sobre el precio (LTV)",
      valor: porcentaje(v),
      limite: porcentaje(y, 0),
      ok: v <= y,
    },
    {
      criterio: "Ratio de endeudamiento",
      valor: porcentaje(O),
      limite: porcentaje(ratioEndeudamientoMax, 0),
      ok: O <= ratioEndeudamientoMax,
    },
  ];
  let Z;
  if (edadMayorTitular != null) {
    const re = edadMayorTitular + plazoAnios;
    Z = {
      criterio: "Edad al terminar el préstamo",
      valor: re,
      limite: limites.edad_max_fin_prestamo,
      ok: re <= limites.edad_max_fin_prestamo,
    };
    w.push(Z);
  }
  const C = [];
  const T = gastos.total_gastos + precio * (1 - y);
  if (v > y) {
    C.push(
      `Faltan unos ${euros(T - ahorros)} de ahorro para no superar el ${porcentaje(y, 0)} de financiación (ahorro mínimo: ${euros(T)}).`,
    );
  }
  if (O > ratioEndeudamientoMax) {
    const re = (cuota + deudasMensuales) / ratioEndeudamientoMax;
    C.push(
      `Con esta cuota harían falta unos ${euros(re)} netos al mes, o bajar el precio, ampliar el plazo o cancelar otras deudas.`,
    );
  }
  if (Z && !Z.ok) {
    C.push(
      `Por edad, el plazo máximo sería de unos ${limites.edad_max_fin_prestamo - edadMayorTitular} años.`,
    );
  }
  const K = ingresosNetosMensuales * ratioEndeudamientoMax - deudasMensuales;
  const L = (d.bancos ?? [])
    .filter((re) => v <= re.ltv_max && O <= re.ratio_max && (!perfil || re.acepta.includes(perfil)))
    .map((re) => re.nombre);
  return {
    veredicto: w.every((re) => re.ok) ? "viable" : "no viable con los datos actuales",
    hipoteca_necesaria: redondear(g),
    cuota_estimada: redondear(cuota),
    tin_usado: tin,
    plazo_anios: plazoAnios,
    gastos_compraventa: gastos.total_gastos,
    total_operacion: redondear(h),
    aportacion_cliente: redondear(Math.min(ahorros, h)),
    ahorro_minimo_recomendado: redondear(T),
    hipoteca_maxima_por_ingresos: redondear(capitalMaximo(K, tin, f)),
    criterios: w,
    sugerencias: C,
    bancos_que_encajan: L,
    aviso: "Estimación orientativa: la aprobación depende de cada banco, la tasación y el perfil completo.",
  };
}

export function compararOfertas(ofertas, euribor) {
  if (!ofertas.length) {
    throw new Error("No hay ofertas para comparar.");
  }
  const n = ofertas.map((i) => {
    const r = {
      capital: i.importe,
      plazoAnios: i.plazo_anios,
      tipo: i.tipo,
      euribor,
      tin: i.tin ?? undefined,
      diferencial: i.diferencial ?? undefined,
      aniosFijos: i.anios_fijos ?? undefined,
    };
    const hipoteca = calcularHipoteca(r);
    const a = (i.coste_vinculaciones_anual ?? 0) * i.plazo_anios;
    const comisionApertura = i.comision_apertura ?? 0;
    const c = {
      banco: i.banco,
      tipo: i.tipo,
      cuota_inicial: hipoteca.cuota_inicial,
      tramos: hipoteca.tramos,
      intereses: hipoteca.total_intereses,
      comision_apertura: redondear(comisionApertura),
      coste_vinculaciones: redondear(a),
      coste_total: redondear(hipoteca.total_intereses + a + comisionApertura),
    };
    const rebajaBonificaciones = i.rebaja_bonificaciones ?? 0;
    if (rebajaBonificaciones > 0) {
      const d =
        calcularHipoteca({
          ...r,
          tin: r.tin == null ? undefined : r.tin + rebajaBonificaciones,
          diferencial: r.diferencial == null ? undefined : r.diferencial + rebajaBonificaciones,
        }).total_intereses - hipoteca.total_intereses;
      c.bonificaciones = {
        ahorro_en_intereses: redondear(d),
        coste_vinculaciones: redondear(a),
        ahorro_neto: redondear(d - a),
        compensa: d - a > 0,
      };
    }
    return c;
  });
  n.sort((i, r) => i.coste_total - r.coste_total);
  n.forEach((i, r) => (i.ranking = r + 1));
  return {
    mejor_oferta: n[0].banco,
    ofertas: n,
    euribor_usado: euribor,
    aviso: "En tramos variables se supone el Euríbor constante. Revisá siempre la FEIN de cada banco.",
  };
}

// Precalificación, ayudas y estudio de cambio de hipoteca.
import { calcularHipoteca, capitalMaximo, cuotaMensual } from "./calculos.js";
import { normalizarComunidad } from "./config.js";

const redondearImporte = (e) => Math.round(e * 100) / 100;
const textoEuros = (e) => `${Math.round(e).toLocaleString("es-ES")} €`;
const textoPct = (e, t = 1) => `${(e * 100).toFixed(t)}%`;
const PERFIL_PLURAL = {
  asalariado: "asalariados",
  funcionario: "funcionarios",
  autonomo: "autónomos",
  no_residente: "no residentes",
};

export function comprobarAyudas(
  {
    edad,
    menores_a_cargo: menoresACargo = false,
    ingresos_brutos_anuales: ingresosBrutosAnuales,
    patrimonio,
    primera_vivienda: primeraVivienda = true,
    zona_tensionada: zonaTensionada = false,
    calificacion_energetica: calificacionEnergetica,
    comunidad,
    precio,
  },
  u,
) {
  const ayudas = u.ayudas;
  const avalIco = ayudas.aval_ico;
  const p = [];
  const f = (E, w, Z) =>
    p.push({
      requisito: E,
      ok: w,
      detalle: Z,
    });
  const m = new Date().toLocaleDateString("sv-SE") <= avalIco.vigente_hasta;
  f("Línea vigente", m, `Hasta ${avalIco.vigente_hasta}. ${avalIco.estado}`);
  if (edad != null || menoresACargo) {
    const E = (edad != null && edad <= avalIco.edad_max) || (avalIco.familias_con_menores && menoresACargo);
    f(
      "Edad o familia con menores",
      E,
      `Hasta ${avalIco.edad_max} años, o familias con menores a cargo sin límite de edad.`,
    );
  } else {
    f("Edad o familia con menores", null, "Falta la edad del comprador o si tiene menores a cargo.");
  }
  if (ingresosBrutosAnuales != null) {
    const E = zonaTensionada ? avalIco.ingresos_max_zona_tensionada : avalIco.ingresos_max_por_comprador;
    f(
      "Ingresos",
      ingresosBrutosAnuales <= E,
      `Máximo ${textoEuros(E)} brutos al año${zonaTensionada ? ` en zona tensionada (${avalIco.nota_zona_tensionada})` : " por comprador"}.`,
    );
  } else {
    f("Ingresos", null, "Faltan los ingresos brutos anuales.");
  }
  if (patrimonio != null) {
    f("Patrimonio", patrimonio <= avalIco.patrimonio_max, `Máximo ${textoEuros(avalIco.patrimonio_max)}.`);
  } else {
    f("Patrimonio", null, "Falta el patrimonio del comprador.");
  }
  if (avalIco.requiere_primera_vivienda) {
    f("Primera vivienda", primeraVivienda, "No tener otra vivienda en propiedad.");
  }
  const filtrados = p.filter((E) => E.ok !== null);
  const g = p.filter((E) => E.ok === null);
  const v = filtrados.every((E) => E.ok);
  const x =
    calificacionEnergetica && avalIco.calificaciones_eficientes.includes(calificacionEnergetica.toUpperCase())
      ? avalIco.cobertura_eficiencia
      : avalIco.cobertura;
  const O = {
    aval_ico: {
      nombre: avalIco.nombre,
      posible: v ? (g.length ? "posible: faltan datos" : "sí, según los datos indicados") : "no",
      requisitos: p,
      cobertura_aval: textoPct(x, 0),
      ...(v
        ? {
            efecto: `El aval cubre el ${textoPct(x, 0)} del préstamo, así que el banco podría financiar hasta el ${textoPct(Math.min(1, 0.8 + x), 0)} del precio. Los impuestos y gastos de compraventa siguen corriendo por cuenta del comprador.`,
          }
        : {}),
    },
  };
  if (comunidad) {
    const E = normalizarComunidad(comunidad, u);
    const w = ayudas.itp_reducido.comunidades[E] ?? [];
    const Z = w.filter(
      (C) =>
        (C.edad_max == null || (edad != null && edad <= C.edad_max)) &&
        (C.precio_max == null || (precio != null && precio <= C.precio_max)),
    );
    O.itp_reducido = w.length
      ? {
          comunidad: E,
          opciones_configuradas: w,
          posiblemente_aplicables: Z,
        }
      : {
          comunidad: E,
          configurado: false,
          nota: "No hay tipos reducidos de ITP configurados para esta comunidad. Muchas tienen reducciones por edad, familia numerosa o discapacidad: verificalo y cargalo en config.json.",
        };
  }
  O.aviso = ayudas._aviso;
  return O;
}

export function precalificarLead(
  {
    perfil,
    tipo_contrato: tipoContrato,
    antiguedad_meses: antiguedadMeses,
    morosidad = false,
    ingresos_netos_mensuales: ingresosNetosMensuales,
    deudas_mensuales: deudasMensuales = 0,
    ahorros,
    precio_objetivo: precioObjetivo,
    comunidad,
    edad,
    plazo_anios: plazoAnios = 30,
    uso = "vivienda_habitual",
  },
  p,
) {
  const limites = p.limites;
  const precalificacion = p.precalificacion;
  const tinReferenciaFijo = p.tin_referencia_fijo;
  const g = [];
  const v = [];
  const y = [];
  if (morosidad) {
    g.push(
      "Figura en ficheros de morosidad (ASNEF, RAI, etc.): los bancos no suelen financiar hasta que se resuelva.",
    );
  }
  if (tipoContrato === "sin_empleo" || !(ingresosNetosMensuales > 0)) {
    g.push("No tiene ingresos demostrables.");
  }
  if (tipoContrato === "temporal") {
    v.push("Contrato temporal: varios bancos piden contrato indefinido o un aval.");
  }
  const x = precalificacion.antiguedad_min_meses[perfil] ?? 12;
  if (antiguedadMeses == null) {
    y.push("¿Cuánta antigüedad tiene en el trabajo o como autónomo?");
  } else {
    if (antiguedadMeses < x) {
      v.push(
        `Antigüedad de ${antiguedadMeses} meses: lo habitual para ${PERFIL_PLURAL[perfil] ?? perfil} es al menos ${x}.`,
      );
    }
  }
  let O = limites.ltv_max[uso] ?? 0.8;
  if (perfil === "no_residente") {
    O = Math.min(O, limites.ltv_max_no_residente ?? 0.7);
  }
  const E = plazoAnios * 12;
  let itpPorDefecto = precalificacion.itp_por_defecto;
  if (comunidad) {
    itpPorDefecto = p.impuestos.itp[normalizarComunidad(comunidad, p)];
  }
  const Z = Object.entries(p.gastos_compraventa)
    .filter(([R]) => !R.startsWith("_"))
    .reduce((R, [, ne]) => R + ne, 0);
  let C = null;
  let T = null;
  if (ahorros != null) {
    C = Math.max(0, (ahorros - Z) / (itpPorDefecto + 1 - O));
  } else {
    y.push("¿Cuánto tiene ahorrado para la entrada y los gastos?");
  }
  if (ingresosNetosMensuales > 0) {
    const R = ingresosNetosMensuales * limites.ratio_endeudamiento_max - deudasMensuales;
    T = capitalMaximo(R, tinReferenciaFijo, E) / O;
    if (R <= 0) {
      g.push("Sus deudas actuales ya superan el endeudamiento máximo.");
    }
  }
  const filtrados = [C, T].filter((R) => R != null);
  const L = filtrados.length ? Math.min(...filtrados) : null;
  let te = null;
  if (precioObjetivo) {
    const R = precioObjetivo * itpPorDefecto + Z;
    const ne = Math.max(0, precioObjetivo + R - (ahorros ?? 0));
    const B = ne / precioObjetivo;
    const cuota = cuotaMensual(ne, tinReferenciaFijo, E);
    const le = ingresosNetosMensuales > 0 ? (cuota + deudasMensuales) / ingresosNetosMensuales : null;
    te = {
      precio: precioObjetivo,
      gastos_estimados: redondearImporte(R),
      hipoteca_necesaria: redondearImporte(ne),
      financiacion: textoPct(B),
      cuota_estimada: redondearImporte(cuota),
      endeudamiento: le == null ? null : textoPct(le),
    };
    if (ahorros != null && ahorros < R) {
      g.push(
        `Los ahorros (${textoEuros(ahorros)}) no cubren ni los gastos de compraventa (${textoEuros(R)}).`,
      );
    } else {
      if (B > O) {
        v.push(
          `Necesitaría financiar el ${textoPct(B)} y lo habitual es hasta el ${textoPct(O, 0)}: harían falta más ahorros, un aval (por ejemplo el aval ICO si cumple requisitos) o un banco que financie más.`,
        );
      }
    }
    if (le != null) {
      if (le > precalificacion.ratio_rojo) {
        g.push(`Endeudamiento del ${textoPct(le)}: muy por encima del límite habitual.`);
      } else {
        if (le > limites.ratio_endeudamiento_max) {
          v.push(
            `Endeudamiento del ${textoPct(le)}, por encima del ${textoPct(limites.ratio_endeudamiento_max, 0)} habitual.`,
          );
        }
      }
    }
  } else {
    y.push("¿Qué precio de vivienda está buscando?");
  }
  if (edad != null && edad + plazoAnios > limites.edad_max_fin_prestamo) {
    v.push(`Con ${edad} años, el plazo máximo sería de unos ${limites.edad_max_fin_prestamo - edad} años.`);
  }
  if (edad == null) {
    y.push("¿Qué edad tiene el titular mayor?");
  }
  const re = g.length ? "rojo" : v.length ? "amarillo" : "verde";
  const Ae = {
    verde:
      "Viable a priori: abrir expediente, enviar la información previa y los honorarios por escrito y pedir la documentación.",
    amarillo:
      "Viable con condiciones: revisar los puntos marcados (ahorro, aval, contrato o banco adecuado) antes de abrir expediente.",
    rojo: "No viable por ahora: explicarle al cliente qué tendría que cambiar y ofrecer volver a revisarlo más adelante.",
  };
  return {
    semaforo: re,
    motivos_rojo: g,
    motivos_amarillo: v,
    precio_maximo_estimado: L == null ? null : Math.round(L / 1e3) * 1e3,
    limitado_por: L == null ? null : L === C ? "los ahorros" : "los ingresos",
    operacion_objetivo: te,
    preguntas_pendientes: y,
    siguiente_paso: Ae[re],
    supuestos: `TIN de referencia ${tinReferenciaFijo}%, ${plazoAnios} años, financiación máxima ${textoPct(O, 0)}, ITP ${textoPct(itpPorDefecto, 2)}.`,
    aviso:
      "Precalificación orientativa para decidir si vale la pena abrir el expediente. No es una aprobación.",
  };
}

function comisionMaximaLegal(tipo, aniosDesdeFirma, n) {
  const cambioHipoteca = n.cambio_hipoteca;
  return tipo === "variable"
    ? aniosDesdeFirma < cambioHipoteca.variable.anios
      ? cambioHipoteca.variable.pct
      : 0
    : aniosDesdeFirma < 10
      ? cambioHipoteca.fijo.pct_primeros_10
      : cambioHipoteca.fijo.pct_despues;
}

export function estudioCambioHipoteca(datos, t) {
  const euribor12m = t.euribor_12m;
  const hipoteca = calcularHipoteca({
    capital: datos.capital_pendiente,
    plazoAnios: datos.anios_restantes,
    tipo: datos.tipo_actual,
    euribor: euribor12m,
    tin: datos.tin_actual,
    diferencial: datos.diferencial_actual,
  });
  const plazoNuevoAnios = datos.plazo_nuevo_anios ?? datos.anios_restantes;
  const o = calcularHipoteca({
    capital: datos.capital_pendiente,
    plazoAnios: plazoNuevoAnios,
    tipo: datos.tipo_nuevo,
    euribor: euribor12m,
    tin: datos.tin_nuevo,
    diferencial: datos.diferencial_nuevo,
    aniosFijos: datos.anios_fijos_nuevo,
  });
  const comisionAmortizacionPct =
    datos.comision_amortizacion_pct ??
    comisionMaximaLegal(datos.tipo_actual, datos.anios_desde_firma ?? 0, t);
  const s = (datos.capital_pendiente * comisionAmortizacionPct) / 100;
  const gastosEstimados = t.cambio_hipoteca.gastos_estimados;
  const gastosCambio =
    datos.gastos_cambio ??
    (datos.modalidad === "subrogacion"
      ? gastosEstimados.tasacion
      : gastosEstimados.tasacion + gastosEstimados.cancelacion_registral);
  const comisionAperturaNueva = datos.comision_apertura_nueva ?? 0;
  const d = (datos.coste_vinculaciones_anual_nueva ?? 0) * plazoNuevoAnios;
  const p = s + gastosCambio + comisionAperturaNueva + d;
  const f = hipoteca.total_intereses - o.total_intereses;
  const m = f - p;
  const h = hipoteca.cuota_inicial - o.cuota_inicial;
  const g = s + gastosCambio + comisionAperturaNueva;
  const v = h > 0 ? Math.ceil(g / h) : null;
  const y = [];
  if (plazoNuevoAnios !== datos.anios_restantes) {
    y.push(
      "El plazo nuevo es distinto al que queda: la cuota cambia también por el plazo, no solo por el tipo.",
    );
  }
  if (datos.tipo_actual === "variable" || datos.tipo_nuevo !== "fijo") {
    y.push(`Los tramos variables suponen el Euríbor constante en ${euribor12m}%.`);
  }
  if (datos.comision_amortizacion_pct == null) {
    y.push(
      `Comisión por amortización estimada con el máximo legal (${comisionAmortizacionPct}%). Revisá el contrato actual: puede ser menor.`,
    );
  }
  return {
    hipoteca_actual: {
      tipo: datos.tipo_actual,
      cuota: hipoteca.cuota_inicial,
      intereses_restantes: hipoteca.total_intereses,
      plazo_anios: datos.anios_restantes,
    },
    hipoteca_nueva: {
      tipo: datos.tipo_nuevo,
      cuota_inicial: o.cuota_inicial,
      tramos: o.tramos,
      intereses: o.total_intereses,
      plazo_anios: plazoNuevoAnios,
    },
    costes_del_cambio: {
      comision_amortizacion: {
        porcentaje: comisionAmortizacionPct,
        importe: redondearImporte(s),
      },
      gastos: redondearImporte(gastosCambio),
      comision_apertura_nueva: redondearImporte(comisionAperturaNueva),
      vinculaciones_nueva_total: redondearImporte(d),
      total: redondearImporte(p),
    },
    ahorro_en_intereses: redondearImporte(f),
    ahorro_neto: redondearImporte(m),
    diferencia_cuota_mensual: redondearImporte(h),
    meses_para_recuperar_costes: v,
    conviene: m > 0 ? "sí, según estos supuestos" : "no, según estos supuestos",
    avisos: y,
    aviso:
      "Estimación orientativa. Antes de recomendar el cambio, revisá la escritura actual y la FEIN de la oferta nueva.",
  };
}

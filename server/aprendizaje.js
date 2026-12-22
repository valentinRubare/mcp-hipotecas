// Recomendaciones y estimaciones a partir del historial de operaciones.
import { cuotaMensual } from "./calculos.js";

const redondearDos = (e) => Math.round(e * 100) / 100;
const redondearCuatro = (e) => Math.round(e * 1e4) / 1e4;
const media = (e) => (e.length ? e.reduce((t, n) => t + n, 0) / e.length : null);
const comoPorcentaje = (e) => (e == null ? null : `${(e * 100).toFixed(1)}%`);
const diasEntreFechas = (e, t) => Math.round((Date.parse(t) - Date.parse(e)) / 864e5);

export function caracteristicas(expediente, t, tin) {
  const i =
    expediente.precio && expediente.importe_hipoteca ? expediente.importe_hipoteca / expediente.precio : null;
  let r = null;
  if (expediente.ingresos_netos_mensuales && expediente.importe_hipoteca) {
    r =
      (cuotaMensual(
        expediente.importe_hipoteca,
        tin ?? t.tin_referencia_fijo,
        (expediente.plazo_anios ?? 30) * 12,
      ) +
        (expediente.deudas_mensuales ?? 0)) /
      expediente.ingresos_netos_mensuales;
  }
  return {
    perfil: expediente.perfil,
    comunidad: expediente.comunidad ?? null,
    ltv: i == null ? null : redondearCuatro(i),
    ratio: r == null ? null : redondearCuatro(r),
    importe: expediente.importe_hipoteca ?? null,
  };
}

function nivelConfianza(casos) {
  return casos < 3 ? "baja (menos de 3 casos parecidos: tomalo con cautela)" : casos < 10 ? "media" : "alta";
}

function resumenBanco(resultados) {
  const filtrados = resultados.filter((o) => o.resultado === "aprobado");
  const n = {};
  for (const o of resultados) {
    if (o.motivo) {
      n[o.motivo] = (n[o.motivo] ?? 0) + 1;
    }
  }
  const i = media(filtrados.map((o) => o.tin_final).filter((o) => o != null));
  const r = media(resultados.map((o) => o.dias_respuesta).filter((o) => o != null));
  return {
    casos: resultados.length,
    aprobados: filtrados.length,
    rechazados: resultados.length - filtrados.length,
    tasa_aprobacion: comoPorcentaje(filtrados.length / resultados.length),
    _tasa: filtrados.length / resultados.length,
    tin_medio_aprobado: i == null ? null : redondearDos(i),
    dias_medios_respuesta: r == null ? null : Math.round(r),
    motivos_rechazo: Object.entries(n)
      .sort((o, a) => a[1] - o[1])
      .slice(0, 3)
      .map(([o, a]) => ({
        motivo: o,
        veces: a,
      })),
  };
}

export function recomendarBancos(repo, { perfil, ltv, ratio }, r) {
  const similitud = r.aprendizaje.similitud;
  const a = (f, m, h) => f == null || m == null || Math.abs(f - m) <= h / 100;
  const filtrados = repo
    .resultados()
    .filter((f) => f.caracteristicas.perfil === perfil)
    .filter(
      (f) =>
        a(ltv, f.caracteristicas.ltv, similitud.ltv_pp) &&
        a(ratio, f.caracteristicas.ratio, similitud.ratio_pp),
    );
  const c = {};
  for (const f of filtrados) {
    (c[f.banco] ??= []).push(f);
  }
  const u = Object.entries(c)
    .map(([f, m]) => ({
      banco: f,
      ...resumenBanco(m),
      confianza: nivelConfianza(m.length),
    }))
    .sort(
      (f, m) =>
        m._tasa - f._tasa || m.casos - f.casos || (f.tin_medio_aprobado ?? 99) - (m.tin_medio_aprobado ?? 99),
    )
    .map(({ _tasa: Tasa, ...m }, h) => ({
      posicion: h + 1,
      ...m,
    }));
  const l = (r.bancos ?? [])
    .filter((f) => !c[f.nombre])
    .map((f) => ({
      banco: f.nombre,
      encaja_en_su_politica:
        (ltv == null || ltv <= f.ltv_max) &&
        (ratio == null || ratio <= f.ratio_max) &&
        f.acepta.includes(perfil),
    }));
  const d = [...u.map((f) => f.banco), ...l.map((f) => f.banco)];
  const p = repo
    .listarAprendizajes({
      perfil,
    })
    .filter((f) => !f.banco || d.includes(f.banco))
    .map(({ id, texto, banco }) => ({
      id,
      texto,
      banco,
    }));
  return {
    caso: {
      perfil,
      ltv: comoPorcentaje(ltv),
      ratio_endeudamiento: comoPorcentaje(ratio),
    },
    casos_parecidos_en_historial: filtrados.length,
    criterio_de_parecido: `mismo perfil, ±${similitud.ltv_pp} puntos de financiación y ±${similitud.ratio_pp} de endeudamiento`,
    ranking_por_historial: u,
    bancos_sin_casos_parecidos: l,
    aprendizajes_relevantes: p,
    estimacion_modelo: estimarAprobacion(
      repo,
      {
        perfil,
        ltv,
        ratio,
      },
      r,
    ),
    aviso:
      "Basado en lo que pasó en casos parecidos de tu historial: no garantiza la aprobación. La decisión es del intermediario y del banco.",
  };
}

export function estadisticasCartera(repo, { desde, hasta } = {}) {
  const i = (h) => (!desde || h >= desde) && (!hasta || h <= hasta);
  const filtrados = repo.datos.expedientes.filter((h) => i(h.historial[0]?.fecha ?? h.creado.slice(0, 10)));
  const o = {};
  for (const h of filtrados) {
    o[h.estado] = (o[h.estado] ?? 0) + 1;
  }
  const a = filtrados.filter((h) => h.estado === "firmado");
  const s = filtrados.filter((h) => h.estado === "descartado");
  const c = a.length + s.length;
  const u = filtrados.flatMap((h) => h.resultados);
  const l = {};
  for (const h of u) {
    (l[h.banco] ??= []).push(h);
  }
  const d = {};
  for (const h of u) {
    if (h.motivo) {
      d[h.motivo] = (d[h.motivo] ?? 0) + 1;
    }
  }
  const p = {};
  for (const h of filtrados) {
    for (let g = 0; g < h.historial.length - 1; g++) {
      (p[h.historial[g].estado] ??= []).push(diasEntreFechas(h.historial[g].fecha, h.historial[g + 1].fecha));
    }
  }
  const f = a
    .filter((h) => h.historial.length > 1)
    .map((h) => diasEntreFechas(h.historial[0].fecha, h.historial.at(-1).fecha));
  const m = {};
  for (const h of a) {
    const g = (h.fecha_firma ?? h.historial.at(-1).fecha).slice(0, 7);
    m[g] ??= {
      operaciones: 0,
      volumen: 0,
    };
    m[g].operaciones++;
    m[g].volumen += h.importe_hipoteca ?? 0;
  }
  return {
    periodo: {
      desde: desde ?? "inicio",
      hasta: hasta ?? "hoy",
    },
    expedientes: filtrados.length,
    por_estado: o,
    tasa_de_cierre: c ? comoPorcentaje(a.length / c) : null,
    volumen_firmado: a.reduce((h, g) => h + (g.importe_hipoteca ?? 0), 0),
    dias_medios_hasta_firma: f.length ? Math.round(media(f)) : null,
    dias_medios_por_etapa: Object.fromEntries(Object.entries(p).map(([h, g]) => [h, Math.round(media(g))])),
    por_banco: Object.fromEntries(
      Object.entries(l).map(([h, g]) => {
        const { _tasa: Tasa, motivos_rechazo: motivosRechazo, ...x } = resumenBanco(g);
        return [h, x];
      }),
    ),
    motivos_de_rechazo_mas_frecuentes: Object.entries(d)
      .sort((h, g) => g[1] - h[1])
      .slice(0, 5)
      .map(([h, g]) => ({
        motivo: h,
        veces: g,
      })),
    operaciones_firmadas_por_mes: Object.fromEntries(Object.entries(m).sort()),
  };
}
const PERFILES_MODELO = ["funcionario", "autonomo", "no_residente"];

function vectorCaracteristicas(caso, escala) {
  return [
    (caso.ltv - escala.ltv.media) / escala.ltv.desvio,
    (caso.ratio - escala.ratio.media) / escala.ratio.desvio,
    ...PERFILES_MODELO.map((n) => (caso.perfil === n ? 1 : 0)),
  ];
}

function entrenarModelo(casos) {
  const t = (p) => {
    const f = media(p);
    const m = Math.sqrt(media(p.map((h) => (h - f) ** 2))) || 1;
    return {
      media: f,
      desvio: m,
    };
  };
  const n = {
    ltv: t(casos.map((p) => p.caracteristicas.ltv)),
    ratio: t(casos.map((p) => p.caracteristicas.ratio)),
  };
  const i = casos.map((p) => vectorCaracteristicas(p.caracteristicas, n));
  const r = casos.map((p) => (p.resultado === "aprobado" ? 1 : 0));
  let o = new Array(i[0].length).fill(0);
  let a = 0;
  const s = 0.3;
  const c = 0.05;
  const u = (p) => 1 / (1 + Math.exp(-p));
  for (let p = 0; p < 3e3; p++) {
    const f = new Array(o.length).fill(0);
    let m = 0;
    for (let h = 0; h < i.length; h++) {
      const g = u(i[h].reduce((v, y, x) => v + y * o[x], a)) - r[h];
      i[h].forEach((v, y) => (f[y] += g * v));
      m += g;
    }
    o = o.map((h, g) => h - s * (f[g] / i.length + c * h));
    a -= s * (m / i.length);
  }
  const l = (p) => u(vectorCaracteristicas(p, n).reduce((f, m, h) => f + m * o[h], a));
  const d = casos.filter((p, f) => (l(p.caracteristicas) >= 0.5 ? 1 : 0) === r[f]).length;
  return {
    predecir: l,
    precision_entrenamiento: d / casos.length,
  };
}

export function estimarAprobacion(repo, { perfil, ltv, ratio }, r) {
  const { min_casos_modelo: minCasosModelo, min_casos_por_clase: minCasosPorClase } = r.aprendizaje;
  if (ltv == null || ratio == null) {
    return {
      disponible: false,
      motivo: "Hace falta conocer el % de financiación y el endeudamiento del caso.",
    };
  }
  const s = {};
  for (const u of repo.resultados()) {
    if (u.caracteristicas.ltv != null && u.caracteristicas.ratio != null) {
      (s[u.banco] ??= []).push(u);
    }
  }
  const c = Object.entries(s).map(([u, l]) => {
    const d = l.filter((f) => f.resultado === "aprobado").length;
    if (l.length < minCasosModelo || d < minCasosPorClase || l.length - d < minCasosPorClase) {
      return {
        banco: u,
        disponible: false,
        motivo: `Hay ${l.length} casos (${d} aprobados): hacen falta al menos ${minCasosModelo}, con ${minCasosPorClase} aprobados y ${minCasosPorClase} rechazados.`,
      };
    }
    const p = entrenarModelo(l);
    return {
      banco: u,
      disponible: true,
      probabilidad_aprobacion: comoPorcentaje(
        p.predecir({
          perfil,
          ltv,
          ratio,
        }),
      ),
      casos_usados: l.length,
      precision_en_historial: comoPorcentaje(p.precision_entrenamiento),
    };
  });
  return {
    disponible: c.some((u) => u.disponible),
    bancos: c,
    aviso:
      "Modelo estadístico simple entrenado con tu historial. Es orientativo y mejora con más casos; no reemplaza el análisis del banco.",
  };
}

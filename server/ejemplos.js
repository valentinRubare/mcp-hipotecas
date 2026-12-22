// Datos FICTICIOS para probar la extensión.
import { caracteristicas } from "./aprendizaje.js";

export function cargarDatosEjemplo(repo, t) {
  const n = (h) => {
    const g = new Date();
    g.setDate(g.getDate() + h);
    return g.toLocaleDateString("sv-SE");
  };
  const i = (h) => ((repo._buscar(h.id).ejemplo = true), h);
  const r = i(
    repo.crear({
      cliente: "Laura y Pablo Martín (ejemplo)",
      perfil: "asalariado",
      precio: 25e4,
      comunidad: "Madrid",
      ingresos_netos_mensuales: 3800,
      notas: "Ingresos netos 3.800 €/mes entre los dos. Ahorros 60.000 €. Sin deudas.",
    }),
  );
  repo.registrarDocumento(r.id, "DNI");
  repo.registrarDocumento(r.id, "nóminas");
  repo.actualizar(r.id, {
    estado: "documentacion",
  });
  const o = i(
    repo.crear({
      cliente: "Marta López (ejemplo)",
      perfil: "autonomo",
      precio: 18e4,
      importe_hipoteca: 14e4,
      comunidad: "Comunitat Valenciana",
      ingresos_netos_mensuales: 2600,
      plazo_anios: 25,
      notas: "Autónoma desde hace 4 años.",
    }),
  );
  repo.actualizar(o.id, {
    estado: "fein",
    banco: "Banco Ejemplo B",
    fecha_tasacion: n(-20),
    fecha_fein: n(0),
    fecha_firma: n(6),
  });
  repo.registrarOferta(o.id, {
    banco: "Banco Ejemplo A",
    tipo: "fijo",
    importe: 14e4,
    plazo_anios: 25,
    tin: 2.75,
    coste_vinculaciones_anual: 450,
    rebaja_bonificaciones: 0.6,
  });
  repo.registrarOferta(o.id, {
    banco: "Banco Ejemplo B",
    tipo: "mixto",
    importe: 14e4,
    plazo_anios: 25,
    tin: 2.2,
    anios_fijos: 5,
    diferencial: 0.65,
    comision_apertura: 500,
  });
  repo.registrarOferta(o.id, {
    banco: "Banco Ejemplo C",
    tipo: "variable",
    importe: 14e4,
    plazo_anios: 25,
    diferencial: 0.55,
    coste_vinculaciones_anual: 300,
    rebaja_bonificaciones: 0.4,
  });
  const a = i(
    repo.crear({
      cliente: "Jorge Ruiz (ejemplo)",
      perfil: "funcionario",
      precio: 32e4,
      importe_hipoteca: 25e4,
      comunidad: "Cataluña",
      ingresos_netos_mensuales: 4200,
    }),
  );
  repo.actualizar(a.id, {
    estado: "tasacion",
    fecha_tasacion: n(-200),
  });
  for (const h of ["informacion_previa", "honorarios_por_escrito", "consentimiento_rgpd"]) {
    repo.registrarCumplimiento(
      r.id,
      h,
      {
        fecha: n(-10),
      },
      t,
    );
  }
  repo.registrarDatosDocumento(r.id, {
    tipo: "nomina",
    fecha_emision: n(-75),
    datos: {
      titular: "Laura Martín",
      empresa: "Empresa Ejemplo S.L.",
      neto_mensual: 1950,
      tipo_contrato: "indefinido",
    },
  });
  repo.registrarDatosDocumento(r.id, {
    tipo: "dni",
    fecha_caducidad: n(10),
    datos: {
      titular: "Pablo Martín",
    },
  });
  repo.registrarArras(r.id, {
    importe: 6e3,
    fecha_limite: n(18),
    condicionadas_a_financiacion: false,
  });
  repo.registrarEvento(
    r.id,
    "contacto_cliente",
    "Llamada: confirman que esta semana mandan la vida laboral y los extractos.",
  );
  for (const h of [
    "informacion_previa",
    "honorarios_por_escrito",
    "consentimiento_rgpd",
    "contrato_intermediacion",
    "evaluacion_solvencia",
  ]) {
    repo.registrarCumplimiento(
      o.id,
      h,
      {
        fecha: n(-40),
      },
      t,
    );
  }
  repo.registrarCumplimiento(
    o.id,
    "fein_entregada",
    {
      fecha: n(0),
    },
    t,
  );
  repo.registrarEvento(
    o.id,
    "contacto_banco",
    "Banco Ejemplo B confirma la FEIN y propone notaría para la semana que viene.",
  );
  repo.registrarCumplimiento(
    a.id,
    "informacion_previa",
    {
      fecha: n(-60),
    },
    t,
  );
  let s = 42;
  const c = () => ((s = (s * 1664525 + 1013904223) % 4294967296), s / 4294967296);
  const u = (h, g) => h + c() * (g - h);
  const l = (h) => h[Math.floor(c() * h.length)];
  const d = ["asalariado", "asalariado", "asalariado", "funcionario", "autonomo", "autonomo", "no_residente"];
  const p = ["Madrid", "Cataluña", "Andalucía", "Comunitat Valenciana", "País Vasco", "Galicia"];
  const f = {
    "Banco Ejemplo A": (h, g, v) =>
      ["autonomo", "no_residente"].includes(h)
        ? "No acepta autónomos ni no residentes"
        : g > 0.8
          ? "Financiación superior al 80%"
          : v > 0.35
            ? "Endeudamiento superior al 35%"
            : null,
    "Banco Ejemplo B": (h, g, v) =>
      h === "no_residente"
        ? "No acepta no residentes"
        : g > 0.9
          ? "Financiación superior al 90%"
          : v > 0.37
            ? "Endeudamiento superior al 37%"
            : null,
    "Banco Ejemplo C": (h, g, v) =>
      v > 0.3 ? "Endeudamiento superior al 30%" : g > 0.8 ? "Financiación superior al 80%" : null,
  };
  const m = {
    "Banco Ejemplo A": {
      tin: [2.2, 2.6],
      dias: [12, 20],
    },
    "Banco Ejemplo B": {
      tin: [2.4, 2.8],
      dias: [18, 30],
    },
    "Banco Ejemplo C": {
      tin: [2, 2.4],
      dias: [8, 15],
    },
  };
  for (let h = 1; h <= 36; h++) {
    const g = l(d);
    const v = Math.round(u(15e4, 4e5) / 5e3) * 5e3;
    const y = u(0.55, 0.92);
    const x = Math.round((v * y) / 1e3) * 1e3;
    const O = u(0.16, 0.4);
    const E = (x * (0.029 / 12)) / (1 - (1 + 0.029 / 12) ** -360);
    const w = Math.round(E / O / 50) * 50;
    const Z = i(
      repo.crear({
        cliente: `Histórico ejemplo ${String(h).padStart(2, "0")}`,
        perfil: g,
        precio: v,
        importe_hipoteca: x,
        comunidad: l(p),
        ingresos_netos_mensuales: w,
      }),
    );
    const expediente = repo._buscar(Z.id);
    let T = -Math.round(u(60, 260));
    const K = [
      {
        estado: "estudio",
        fecha: n(T),
      },
    ];
    const L = (ne, B, ve) => {
      T += Math.round(u(B, ve));
      K.push({
        estado: ne,
        fecha: n(T),
      });
    };
    L("documentacion", 2, 7);
    L("enviado_bancos", 4, 10);
    const te = T;
    const filtrados = Object.keys(f).filter(() => c() < 0.85);
    if (filtrados.length < 2) {
      filtrados.splice(0, filtrados.length, "Banco Ejemplo A", "Banco Ejemplo B");
    }
    const caso = caracteristicas(expediente, t, 2.9);
    const R = [];
    for (const ne of filtrados) {
      let B = f[ne](g, caso.ltv, caso.ratio);
      if (!B && c() < 0.08) {
        B = "Scoring interno del banco";
      }
      const ve = m[ne];
      const le = Math.round(u(...ve.tin) * 100) / 100;
      const Tt = {
        banco: ne,
        resultado: B ? "rechazado" : "aprobado",
        tipo: "fijo",
        tin_final: B ? null : le,
        diferencial_final: null,
        dias_respuesta: Math.round(u(...ve.dias)),
        motivo: B,
        fecha: n(te + Math.round(u(...ve.dias))),
        caracteristicas: caracteristicas(expediente, t, B ? 2.9 : le),
      };
      expediente.resultados.push(Tt);
      if (!B) {
        R.push(Tt);
      }
    }
    if (R.length) {
      const ne = R.sort((B, ve) => B.tin_final - ve.tin_final)[0];
      T = Math.max(T, te + ne.dias_respuesta);
      L("tasacion", 3, 8);
      expediente.fecha_tasacion = K.at(-1).fecha;
      L("fein", 5, 12);
      expediente.fecha_fein = K.at(-1).fecha;
      L("notaria", 10, 14);
      L("firmado", 1, 3);
      expediente.fecha_firma = K.at(-1).fecha;
      expediente.banco = ne.banco;
      expediente.estado = "firmado";
    } else {
      L("descartado", 15, 25);
      expediente.estado = "descartado";
    }
    expediente.historial = K;
    expediente.creado = `${K[0].fecha}T10:00:00`;
    expediente.actualizado = `${K.at(-1).fecha}T10:00:00`;
  }
  for (const h of [
    {
      texto: "El Banco Ejemplo A no acepta autónomos aunque tengan buenos ingresos.",
      banco: "Banco Ejemplo A",
      perfil: "autonomo",
    },
    {
      texto: "El Banco Ejemplo C es el más rápido, pero no pasa del 30% de endeudamiento.",
      banco: "Banco Ejemplo C",
    },
    {
      texto: "En diciembre las tasaciones tardan una semana más de lo normal.",
      banco: null,
    },
  ]) {
    const g = repo.guardarAprendizaje(h);
    repo.datos.aprendizajes.find((v) => v.id === g.id).ejemplo = true;
  }
  repo.guardar();
}

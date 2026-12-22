// Configuración: valores de fábrica (config.json) y cambios del usuario.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const ALIAS_COMUNIDADES = {
  valencia: "comunitat_valenciana",
  comunidad_valenciana: "comunitat_valenciana",
  baleares: "illes_balears",
  islas_baleares: "illes_balears",
  comunidad_de_madrid: "madrid",
  catalunya: "cataluna",
  euskadi: "pais_vasco",
  region_de_murcia: "murcia",
  principado_de_asturias: "asturias",
  castilla_leon: "castilla_y_leon",
};
const esObjeto = (e) => e && typeof e == "object" && !Array.isArray(e);
const clonar = (e) => JSON.parse(JSON.stringify(e));
const hoyConfig = () => new Date().toLocaleDateString("sv-SE");
const ahoraConfig = () => new Date().toISOString().slice(0, 19);

function combinar(base, cambios) {
  const n = clonar(base);
  for (const [i, r] of Object.entries(cambios ?? {})) {
    n[i] = esObjeto(r) && esObjeto(n[i]) ? combinar(n[i], r) : clonar(r);
  }
  return n;
}

export function leerRuta(objeto, ruta) {
  return ruta.split(".").reduce((n, i) => n?.[i], objeto);
}

function escribirRuta(objeto, ruta, valor) {
  const i = ruta.split(".");
  let r = objeto;
  for (const o of i.slice(0, -1)) {
    r = esObjeto(r[o]) ? r[o] : (r[o] = {});
  }
  r[i.at(-1)] = valor;
}

function borrarRuta(objeto, ruta) {
  const n = ruta.split(".");
  const i = n.slice(0, -1).reduce((r, o) => r?.[o], objeto);
  return i && n.at(-1) in i ? (delete i[n.at(-1)], true) : false;
}

export function cargarConfigBase(env = process.env) {
  const t = JSON.parse(readFileSync(new URL("../config.json", import.meta.url), "utf-8"));
  const n = Number.parseFloat(env.EURIBOR_12M);
  const i = Number.parseFloat(env.TIN_REFERENCIA);
  if (Number.isFinite(n)) {
    t.euribor_12m = n;
  }
  if (Number.isFinite(i)) {
    t.tin_referencia_fijo = i;
  }
  return t;
}

export class Configuracion {
  constructor(t, n) {
    this.ruta = t;
    this.base = n;
    this.datos = existsSync(t)
      ? JSON.parse(readFileSync(t, "utf-8"))
      : {
          valores: {},
          actualizado: {},
          historial: [],
        };
    this.datos.valores ??= {};
    this.datos.actualizado ??= {};
    this.datos.historial ??= [];
  }
  get config() {
    return combinar(this.base, this.datos.valores);
  }
  guardar() {
    mkdirSync(dirname(this.ruta), {
      recursive: true,
    });
    const t = `${this.ruta}.tmp`;
    writeFileSync(t, JSON.stringify(this.datos, null, 2), "utf-8");
    renameSync(t, this.ruta);
  }
  cambiar(t, n, i = null) {
    const r = leerRuta(this.config, t);
    escribirRuta(this.datos.valores, t, clonar(n));
    this.datos.actualizado[t] = hoyConfig();
    this.datos.historial.push({
      fecha: ahoraConfig(),
      parametro: t,
      antes: r ?? null,
      despues: n,
      motivo: i,
    });
    this.guardar();
    return {
      parametro: t,
      antes: r ?? null,
      despues: n,
    };
  }
  confirmar(t) {
    this.datos.actualizado[t] = hoyConfig();
    this.datos.historial.push({
      fecha: ahoraConfig(),
      parametro: t,
      antes: leerRuta(this.config, t),
      despues: "confirmado sin cambios",
      motivo: null,
    });
    this.guardar();
  }
  restablecer(t) {
    const n = leerRuta(this.config, t);
    if (!borrarRuta(this.datos.valores, t)) {
      throw new Error(`'${t}' no tiene cambios personalizados.`);
    }
    delete this.datos.actualizado[t];
    this.datos.historial.push({
      fecha: ahoraConfig(),
      parametro: t,
      antes: n,
      despues: "valor de fábrica",
      motivo: null,
    });
    this.guardar();
    return {
      parametro: t,
      antes: n,
      despues: leerRuta(this.config, t),
    };
  }
  fechaActualizacion(t) {
    return this.datos.actualizado[t] ?? null;
  }
}

export function normalizar(texto) {
  return texto
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/-/g, " ")
    .trim()
    .split(/\s+/)
    .join("_");
}

export function normalizarComunidad(nombre, t) {
  let texto = normalizar(nombre);
  texto = ALIAS_COMUNIDADES[texto] ?? texto;
  if (!(texto in t.impuestos.itp)) {
    const i = Object.keys(t.impuestos.itp).sort().join(", ");
    throw new Error(`Comunidad '${nombre}' no reconocida. Opciones: ${i}`);
  }
  return texto;
}

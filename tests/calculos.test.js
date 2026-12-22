import assert from "node:assert/strict";
import { test } from "node:test";
import { calcularHipoteca, compararOfertas, estudioViabilidad, gastosCompraventa } from "../server/calculos.js";
import { cargarConfigBase } from "../server/config.js";

const config = cargarConfigBase({});

test("cuota de una hipoteca fija", () => {
  const resultado = calcularHipoteca({ capital: 186200, plazoAnios: 30, tipo: "fijo", tin: 2.85 });
  assert.equal(resultado.cuota_inicial, 770.04);
  assert.equal(resultado.total_intereses, 91015.79);
});

test("una hipoteca mixta tiene dos tramos", () => {
  const { tramos } = calcularHipoteca({
    capital: 186200,
    plazoAnios: 30,
    tipo: "mixto",
    euribor: 2.2,
    tin: 2.3,
    aniosFijos: 5,
    diferencial: 0.75,
  });
  assert.deepEqual(tramos.map((tramo) => tramo.cuota), [716.5, 770.41]);
});

test("gastos de compraventa en Madrid", () => {
  assert.equal(gastosCompraventa(240000, "Madrid", "segunda_mano", config).total_gastos, 16200);
});

test("viabilidad del caso de ejemplo", () => {
  const estudio = estudioViabilidad(
    {
      ingresosNetosMensuales: 3900,
      deudasMensuales: 150,
      ahorros: 70000,
      precio: 240000,
      comunidad: "Madrid",
      edadMayorTitular: 36,
    },
    config,
  );
  assert.equal(estudio.veredicto, "viable");
  assert.equal(estudio.hipoteca_necesaria, 186200);
});

test("el interés más bajo puede ser la oferta más cara", () => {
  const base = { tipo: "fijo", importe: 186200, plazo_anios: 30 };
  const { mejor_oferta, ofertas } = compararOfertas(
    [
      { ...base, banco: "A", tin: 2.6, coste_vinculaciones_anual: 650 },
      { ...base, banco: "B", tin: 2.85, coste_vinculaciones_anual: 200 },
    ],
    2.2,
  );
  assert.equal(mejor_oferta, "B");
  assert.deepEqual(ofertas.map((oferta) => oferta.coste_total), [97015.79, 101655.72]);
});

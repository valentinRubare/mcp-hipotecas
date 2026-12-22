import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Usa una carpeta temporal: no toca los expedientes reales.
const carpeta = mkdtempSync(join(tmpdir(), "mcp-hipotecas-"));
const cliente = new Client({ name: "pruebas", version: "1.0.0" });

const llamar = async (name, args = {}) => {
  const respuesta = await cliente.callTool({ name, arguments: args });
  assert.ok(!respuesta.isError, respuesta.content[0].text);
  return JSON.parse(respuesta.content[0].text);
};

before(() =>
  cliente.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("../server/index.js", import.meta.url))],
      env: { ...process.env, HOME: carpeta, USERPROFILE: carpeta, HIPOTECAS_CARPETA: carpeta },
    }),
  ),
);

after(async () => {
  await cliente.close();
  rmSync(carpeta, { recursive: true, force: true });
});

test("publica las mismas herramientas que el manifest", async () => {
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf-8"));
  const { tools } = await cliente.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), manifest.tools.map((t) => t.name).sort());
});

test("carga y borra los datos de ejemplo sin tocar los propios", async () => {
  await llamar("cargar_datos_ejemplo");
  assert.equal((await llamar("listar_expedientes")).total, 39);
  await llamar("crear_expediente", { cliente: "Cliente 1", perfil: "asalariado" });
  await llamar("eliminar_datos_ejemplo");
  const { expedientes } = await llamar("listar_expedientes");
  assert.deepEqual(expedientes.map((e) => e.cliente), ["Cliente 1"]);
});

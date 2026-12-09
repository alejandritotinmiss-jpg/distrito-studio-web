// Pruebas del servidor de punta a punta (HTTP real en un puerto libre, datos en una carpeta temporal).
// Cubren el flujo crítico: enviar una solicitud de presupuesto, y todo lo que puede salir mal.
process.env.NODE_ENV = 'test';

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { crearServidor, LIMITE_CUERPO } from '../server/servidor.js';

/** @param {Record<string, string>} [cambios] */
function formulario(cambios = {}) {
  const datos = {
    nombre: 'Ana Ejemplo',
    email: 'ana@empresa.example',
    empresa: 'Empresa de prueba',
    tipo: 'tienda',
    mensaje: 'Queremos vender online nuestros productos a partir de enero.',
    privacidad: 'si',
    clave: randomUUID(),
    ...cambios,
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(datos)) if (v !== undefined) fd.append(k, v);
  return fd;
}

/**
 * Arranca un servidor en un puerto libre con su propia carpeta de datos.
 * @param {Parameters<typeof crearServidor>[0]} [opciones]
 */
async function arrancar(opciones = {}) {
  const carpetaDatos = opciones.carpetaDatos ?? (await mkdtemp(path.join(tmpdir(), 'distrito-')));
  const { servidor } = await crearServidor({ ...opciones, carpetaDatos });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const { port } = /** @type {import('node:net').AddressInfo} */ (servidor.address());
  const base = `http://127.0.0.1:${port}`;
  return {
    base,
    carpetaDatos,
    /** @param {FormData | string} cuerpo @param {Record<string,string>} [cabeceras] */
    enviar: (cuerpo, cabeceras = { Accept: 'application/json' }) => fetch(`${base}/api/solicitudes`, { method: 'POST', body: cuerpo, headers: cabeceras }),
    lineas: async () => (await readFile(path.join(carpetaDatos, 'solicitudes.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean),
    cerrar: () => new Promise((r) => servidor.close(r)),
  };
}

describe('POST /api/solicitudes', () => {
  /** @type {Awaited<ReturnType<typeof arrancar>>} */
  let s;
  before(async () => { s = await arrancar({ limiteEnvios: { maximo: 1000, ventanaMs: 60_000 } }); });
  after(async () => { await s.cerrar(); await rm(s.carpetaDatos, { recursive: true, force: true }); });

  test('flujo normal: guarda la solicitud y responde 201 con su id', async () => {
    const res = await s.enviar(formulario());
    assert.equal(res.status, 201);
    const cuerpo = await res.json();
    assert.equal(cuerpo.ok, true);
    assert.equal(cuerpo.duplicada, false);
    assert.match(cuerpo.id, /^[0-9a-f-]{36}$/);
    const ultima = JSON.parse((await s.lineas()).at(-1));
    assert.equal(ultima.id, cuerpo.id);
    assert.equal(ultima.tipo, 'tienda');
    assert.match(ultima.recibidaEn, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, 'fecha en ISO 8601 UTC');
  });

  test('idempotencia: reenviar con la misma clave no duplica y devuelve el mismo id', async () => {
    const clave = randomUUID();
    const antes = (await s.lineas()).length;
    const r1 = await (await s.enviar(formulario({ clave }))).json();
    const res2 = await s.enviar(formulario({ clave }));
    const r2 = await res2.json();
    assert.equal(res2.status, 200);
    assert.equal(r2.duplicada, true);
    assert.equal(r2.id, r1.id);
    assert.equal((await s.lineas()).length, antes + 1);
  });

  test('idempotencia con envíos simultáneos: 5 a la vez con la misma clave → 1 registro', async () => {
    const clave = randomUUID();
    const antes = (await s.lineas()).length;
    const respuestas = await Promise.all(Array.from({ length: 5 }, () => s.enviar(formulario({ clave })).then((r) => r.json())));
    assert.equal(new Set(respuestas.map((r) => r.id)).size, 1);
    assert.equal((await s.lineas()).length, antes + 1);
  });

  test('sin clave (envío sin JavaScript): el mismo contenido dos veces se guarda una vez', async () => {
    const mensaje = `Mensaje único de prueba ${randomUUID()}`;
    const antes = (await s.lineas()).length;
    await s.enviar(formulario({ clave: '', mensaje }));
    const r2 = await (await s.enviar(formulario({ clave: '', mensaje }))).json();
    assert.equal(r2.duplicada, true);
    assert.equal((await s.lineas()).length, antes + 1);
  });

  test('datos inválidos → 422 con el error de cada campo y nada guardado', async () => {
    const antes = (await s.lineas()).length;
    const res = await s.enviar(formulario({ email: 'mal', mensaje: 'corto', privacidad: '' }));
    assert.equal(res.status, 422);
    const cuerpo = await res.json();
    assert.equal(cuerpo.error, 'datos_invalidos');
    assert.deepEqual(Object.keys(cuerpo.campos).sort(), ['email', 'mensaje', 'privacidad']);
    assert.equal((await s.lineas()).length, antes);
  });

  test('formulario vacío → 422', async () => {
    const res = await s.enviar(new FormData());
    assert.equal(res.status, 422);
  });

  test('también acepta application/x-www-form-urlencoded', async () => {
    const cuerpo = new URLSearchParams(/** @type {any} */ (Object.fromEntries(formulario())));
    const res = await s.enviar(cuerpo.toString(), { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' });
    assert.equal(res.status, 201);
  });

  test('JSON u otro tipo de contenido → 415', async () => {
    const res = await s.enviar('{"nombre":"Ana"}', { 'Content-Type': 'application/json', Accept: 'application/json' });
    assert.equal(res.status, 415);
    assert.equal((await res.json()).error, 'tipo_contenido');
  });

  test('cuerpo demasiado grande → 413', async () => {
    const res = await s.enviar(formulario({ mensaje: 'x'.repeat(LIMITE_CUERPO + 10) }));
    assert.equal(res.status, 413);
  });

  test('multipart mal formado → 422, no 500', async () => {
    const res = await s.enviar('--roto\r\nbasura', { 'Content-Type': 'multipart/form-data; boundary=otro', Accept: 'application/json' });
    assert.equal(res.status, 422);
  });

  test('campo trampa relleno: responde como si nada, pero no guarda', async () => {
    const antes = (await s.lineas()).length;
    const res = await s.enviar(formulario({ sitio_web: 'http://spam.example' }));
    assert.equal(res.status, 201);
    assert.equal((await s.lineas()).length, antes);
  });

  test('sin JavaScript (el navegador pide HTML): responde una página legible, con el texto escapado', async () => {
    const res = await s.enviar(formulario({ email: '<b>mal</b>' }), { Accept: 'text/html' });
    assert.equal(res.status, 422);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    const html = await res.text();
    assert.match(html, /No se ha enviado/);
    assert.doesNotMatch(html, /<b>mal<\/b>/);
    const ok = await s.enviar(formulario(), { Accept: 'text/html' });
    assert.equal(ok.status, 201);
    assert.match(await ok.text(), /Solicitud recibida/);
  });

  test('GET → 405 con Allow: POST', async () => {
    const res = await fetch(`${s.base}/api/solicitudes`);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
  });

  test('ruta de API inexistente → 404 JSON', async () => {
    const res = await fetch(`${s.base}/api/nada`, { headers: { Accept: 'application/json' } });
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error, 'no_encontrado');
  });

  test('GET /api/salud → 200', async () => {
    const res = await fetch(`${s.base}/api/salud`);
    assert.equal(res.status, 200);
  });
});

describe('límite de envíos por IP', () => {
  test('el envío 4 de 3 permitidos → 429 con Retry-After', async () => {
    const s = await arrancar({ limiteEnvios: { maximo: 3, ventanaMs: 60_000 } });
    try {
      for (let i = 0; i < 3; i++) assert.equal((await s.enviar(formulario())).status, 201);
      const res = await s.enviar(formulario());
      assert.equal(res.status, 429);
      assert.ok(Number(res.headers.get('retry-after')) > 0);
      assert.equal((await res.json()).error, 'demasiadas_peticiones');
    } finally {
      await s.cerrar();
      await rm(s.carpetaDatos, { recursive: true, force: true });
    }
  });
});

describe('almacén no disponible y reinicios', () => {
  test('si no se puede escribir → 503 con Retry-After, y el reintento con la misma clave funciona al recuperarse', async () => {
    const carpetaDatos = await mkdtemp(path.join(tmpdir(), 'distrito-'));
    const archivo = path.join(carpetaDatos, 'solicitudes.jsonl');
    const s = await arrancar({ carpetaDatos });
    try {
      // Simula el disco no disponible: el archivo de datos pasa a ser una carpeta.
      await rm(archivo, { force: true });
      const { mkdir } = await import('node:fs/promises');
      await mkdir(archivo);
      const clave = randomUUID();
      const fallo = await s.enviar(formulario({ clave }));
      assert.equal(fallo.status, 503);
      assert.equal(fallo.headers.get('retry-after'), '60');
      assert.equal((await fallo.json()).error, 'almacen_no_disponible');

      // Se recupera el disco: el mismo envío entra una sola vez.
      await rm(archivo, { recursive: true });
      const bien = await s.enviar(formulario({ clave }));
      assert.equal(bien.status, 201);
      assert.equal((await s.lineas()).length, 1);
    } finally {
      await s.cerrar();
      await rm(carpetaDatos, { recursive: true, force: true });
    }
  });

  test('tras reiniciar el servidor, una clave ya guardada sigue sin duplicarse', async () => {
    const carpetaDatos = await mkdtemp(path.join(tmpdir(), 'distrito-'));
    const clave = randomUUID();
    const s1 = await arrancar({ carpetaDatos });
    const r1 = await (await s1.enviar(formulario({ clave }))).json();
    await s1.cerrar();
    const s2 = await arrancar({ carpetaDatos });
    try {
      const r2 = await (await s2.enviar(formulario({ clave }))).json();
      assert.equal(r2.duplicada, true);
      assert.equal(r2.id, r1.id);
    } finally {
      await s2.cerrar();
      await rm(carpetaDatos, { recursive: true, force: true });
    }
  });

  test('una línea dañada en el archivo no impide arrancar', async () => {
    const carpetaDatos = await mkdtemp(path.join(tmpdir(), 'distrito-'));
    await writeFile(path.join(carpetaDatos, 'solicitudes.jsonl'), '{"id":"a","clave":"k"}\n{roto\n');
    const s = await arrancar({ carpetaDatos });
    try {
      assert.equal((await s.enviar(formulario())).status, 201);
    } finally {
      await s.cerrar();
      await rm(carpetaDatos, { recursive: true, force: true });
    }
  });
});

describe('archivos estáticos y cabeceras', () => {
  /** @type {Awaited<ReturnType<typeof arrancar>>} */
  let s;
  before(async () => { s = await arrancar(); });
  after(async () => { await s.cerrar(); await rm(s.carpetaDatos, { recursive: true, force: true }); });

  test('GET / sirve la página con CSP sin unsafe-inline en scripts', async () => {
    const res = await fetch(`${s.base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    const csp = res.headers.get('content-security-policy') ?? '';
    assert.match(csp, /script-src 'self' 'sha256-/);
    assert.doesNotMatch(csp.split(';').find((d) => d.includes('script-src')) ?? '', /unsafe-inline/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(csp, /frame-ancestors 'none'/);
  });

  test('no sirve nada fuera de public/ (path traversal)', async () => {
    for (const ruta of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver/servidor.js', '/assets/../../data/solicitudes.jsonl']) {
      const res = await fetch(`${s.base}${ruta}`);
      assert.equal(res.status, 404, ruta);
    }
  });

  test('no sirve archivos ocultos (.taste-skill, etc.)', async () => {
    const res = await fetch(`${s.base}/.taste-skill/history.json`);
    assert.equal(res.status, 404);
  });

  test('una página inexistente → 404 con la página de error', async () => {
    const res = await fetch(`${s.base}/no-existe`);
    assert.equal(res.status, 404);
    assert.match(await res.text(), /Esta página no existe/);
  });

  test('HEAD responde sin cuerpo', async () => {
    const res = await fetch(`${s.base}/`, { method: 'HEAD' });
    assert.equal(res.status, 200);
    assert.equal((await res.text()).length, 0);
  });
});

describe('aviso al estudio', () => {
  test('avisa una vez por solicitud nueva; ni por duplicados ni por bots; y un aviso que falla no cambia la respuesta', async () => {
    /** @type {{ id: string, email: string }[]} */
    const avisadas = [];
    const aviso = { canales: ['prueba'], avisar: async (/** @type {any} */ s) => { avisadas.push(s); throw new Error('caído'); } };
    const s = await arrancar({ aviso, limiteEnvios: { maximo: 1000, ventanaMs: 60_000 } });
    try {
      const clave = randomUUID();
      const primera = await s.enviar(formulario({ clave }));
      assert.equal(primera.status, 201);
      const { id } = await primera.json();
      assert.equal((await s.enviar(formulario({ clave }))).status, 200);
      assert.equal((await s.enviar(formulario({ sitio_web: 'http://spam.example' }))).status, 201);
      await new Promise((r) => setImmediate(r));
      assert.equal(avisadas.length, 1);
      assert.equal(avisadas[0].id, id);
      assert.equal(avisadas[0].email, 'ana@empresa.example');
    } finally {
      await s.cerrar();
      await rm(s.carpetaDatos, { recursive: true, force: true });
    }
  });
});

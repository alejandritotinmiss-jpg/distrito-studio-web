// Pruebas estáticas del HTML: el formulario dice lo mismo que el contrato del servidor, todos los
// enlaces llevan a algún sitio y la página tiene lo mínimo de accesibilidad y SEO.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITES, PATRON_EMAIL, TIPOS, MENSAJES, CAMPO_TRAMPA } from '../server/contrato.js';

const PUBLICA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const html = await readFile(path.join(PUBLICA, 'index.html'), 'utf8');
const sinComentarios = html.replace(/<!--[\s\S]*?-->/g, '');

/** Atributos de la primera etiqueta que encaje con el selector simple tag#id. */
function atributos(tag, id) {
  const m = sinComentarios.match(new RegExp(`<${tag}\\b[^>]*\\bid="${id}"[^>]*>`, 'i'));
  assert.ok(m, `no encuentro <${tag} id="${id}">`);
  /** @type {Record<string, string>} */
  const attrs = {};
  for (const [, k, v] of m[0].matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) attrs[k.toLowerCase()] = v ?? '';
  return attrs;
}
const textoDe = (id) => sinComentarios.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1].trim();

describe('el formulario y el contrato del servidor dicen lo mismo', () => {
  test('nombre: required, minlength y maxlength', () => {
    const a = atributos('input', 'f-nombre');
    assert.equal(a.name, 'nombre');
    assert.ok('required' in a);
    assert.equal(Number(a.minlength), LIMITES.nombre.min);
    assert.equal(Number(a.maxlength), LIMITES.nombre.max);
  });

  test('email: type email, mismo patrón y máximo', () => {
    const a = atributos('input', 'f-email');
    assert.equal(a.type, 'email');
    assert.equal(a.pattern, PATRON_EMAIL);
    assert.equal(Number(a.maxlength), LIMITES.email.max);
  });

  test('empresa: opcional con el mismo máximo', () => {
    const a = atributos('input', 'f-empresa');
    assert.ok(!('required' in a));
    assert.equal(Number(a.maxlength), LIMITES.empresa.max);
  });

  test('mensaje: mismos límites', () => {
    const a = atributos('textarea', 'f-mensaje');
    assert.equal(Number(a.minlength), LIMITES.mensaje.min);
    assert.equal(Number(a.maxlength), LIMITES.mensaje.max);
  });

  test('tipo de proyecto: las mismas opciones, con los mismos textos', () => {
    const select = sinComentarios.match(/<select[^>]*id="f-tipo"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? '';
    const opciones = [...select.matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].filter(([, v]) => v);
    assert.deepEqual(Object.fromEntries(opciones.map(([, v, t]) => [v, t])), { ...TIPOS });
  });

  test('privacidad: casilla obligatoria con value="si"', () => {
    const a = atributos('input', 'f-privacidad');
    assert.equal(a.type, 'checkbox');
    assert.equal(a.value, 'si');
    assert.ok('required' in a);
  });

  test('los textos de error del HTML son los del servidor', () => {
    for (const campo of /** @type {const} */ (['nombre', 'email', 'empresa', 'tipo', 'mensaje', 'privacidad'])) {
      assert.equal(textoDe(`f-${campo}-err`), MENSAJES[campo], campo);
    }
  });

  test('envía a la API, con clave de idempotencia y campo trampa', () => {
    const form = atributos('form', 'form-presupuesto');
    assert.equal(form['data-endpoint'], '/api/solicitudes');
    assert.equal(form.action, '/api/solicitudes');
    assert.equal(form.method, 'post');
    assert.match(sinComentarios, /<input type="hidden" name="clave"/);
    assert.match(sinComentarios, new RegExp(`name="${CAMPO_TRAMPA}"`));
  });
});

describe('enlaces', () => {
  const hrefs = [...sinComentarios.matchAll(/\s(?:href|src)="([^"]+)"/g)].map(([, h]) => h);

  test('cada enlace interno #id apunta a un id que existe', () => {
    const ids = new Set([...sinComentarios.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
    const anclas = hrefs.filter((h) => h.startsWith('#'));
    assert.ok(anclas.length > 5);
    for (const a of anclas) assert.ok(ids.has(a.slice(1)), `${a} no existe`);
  });

  test('cada archivo local enlazado existe', async () => {
    const locales = hrefs.filter((h) => !/^(#|https?:|mailto:|data:)/.test(h) && !h.startsWith('/api/'));
    for (const h of locales) await access(path.join(PUBLICA, h.split(/[?#]/)[0])).catch(() => assert.fail(`${h} no existe`));
  });

  test('no hay enlaces vacíos ni a "#"', () => {
    assert.ok(!hrefs.includes('#'));
    assert.ok(!hrefs.includes(''));
  });
});

describe('accesibilidad y metadatos básicos', () => {
  test('idioma español, título, descripción y Open Graph', () => {
    assert.match(sinComentarios, /<html lang="es"/);
    assert.match(sinComentarios, /<title>[^<]*Distrito Studio[^<]*<\/title>/);
    for (const meta of ['name="description"', 'property="og:title"', 'property="og:description"', 'property="og:image"', 'name="viewport"']) {
      assert.match(sinComentarios, new RegExp(`<meta ${meta}`), meta);
    }
  });

  test('un solo h1', () => {
    assert.equal((sinComentarios.match(/<h1\b/g) ?? []).length, 1);
  });

  test('los encabezados no se saltan niveles dentro de main', () => {
    const main = sinComentarios.match(/<main[\s\S]*<\/main>/)?.[0] ?? '';
    const niveles = [...main.matchAll(/<h([1-6])\b/g)].map(([, n]) => Number(n));
    niveles.reduce((prev, n) => { assert.ok(n <= prev + 1, `salto de h${prev} a h${n}`); return n; }, 0);
  });

  test('cada campo visible tiene su <label for>', () => {
    const campos = [...sinComentarios.matchAll(/<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"[^>]*>/g)]
      .filter(([etiqueta]) => !/type="hidden"/.test(etiqueta))
      .map(([, id]) => id);
    for (const id of campos) assert.match(sinComentarios, new RegExp(`<label for="${id}"`), id);
  });

  test('toda imagen tiene alt y los dibujos en HTML tienen role="img" con aria-label', () => {
    for (const [img] of sinComentarios.matchAll(/<img\b[^>]*>/g)) assert.match(img, /\salt="/);
    for (const [div] of sinComentarios.matchAll(/<div[^>]*role="img"[^>]*>/g)) assert.match(div, /aria-label="[^"]{10,}"/);
  });

  test('ningún tabindex positivo', () => {
    assert.ok(![...sinComentarios.matchAll(/tabindex="(\d+)"/g)].some(([, n]) => Number(n) > 0));
  });

  test('sin texto de relleno ni marcadores pendientes', () => {
    const visible = sinComentarios.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
    assert.doesNotMatch(visible, /lorem ipsum|TODO/i);
    // marcadores tipo [Nombre de la empresa]; distingue mayúsculas para no confundir el código del hero (TIPOS[e.tipo])
    assert.doesNotMatch(visible, /\[[A-ZÁÉÍÓÚÑ][^\]]*\]/);
  });
});

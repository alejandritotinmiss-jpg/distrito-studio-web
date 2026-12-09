// Pruebas de la landing interactiva (public/interactiva): que abra como archivo sin librerías,
// que su formulario diga lo mismo que el contrato del servidor, que el selector recomiende bien
// y que el mensaje que prellena lo acepte el servidor, y que solo anime transform y opacity.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { LIMITES, PATRON_EMAIL, TIPOS, MENSAJES, CAMPO_TRAMPA, validarSolicitud } from '../server/contrato.js';

const CARPETA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/interactiva');
const html = await readFile(path.join(CARPETA, 'index.html'), 'utf8');
const css = await readFile(path.join(CARPETA, 'css/estilos.css'), 'utf8');
const js = await readFile(path.join(CARPETA, 'js/interacciones.js'), 'utf8');
const limpio = html.replace(/<!--[\s\S]*?-->/g, '');

// El recomendador es un script clásico: se ejecuta en un contexto aislado con un "window" falso
const contexto = { window: {} };
vm.runInNewContext(await readFile(path.join(CARPETA, 'js/recomendador.js'), 'utf8'), contexto);
const R = contexto.window.DistritoRecomendador;

function atributos(tag, id) {
  const m = limpio.match(new RegExp(`<${tag}\\b[^>]*\\bid="${id}"[^>]*>`, 'i'));
  assert.ok(m, `no encuentro <${tag} id="${id}">`);
  /** @type {Record<string, string>} */
  const attrs = {};
  for (const [, k, v] of m[0].matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) attrs[k.toLowerCase()] = v ?? '';
  return attrs;
}
const textoDe = (id) => limpio.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1].trim();

describe('funciona abriendo index.html, sin librerías', () => {
  test('ningún recurso externo (ni CDN ni fuentes web)', () => {
    const recursos = [...limpio.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    const externos = recursos.filter((u) => /^(https?:)?\/\//.test(u));
    assert.deepEqual(externos, []);
    assert.doesNotMatch(css, /@import|url\(\s*['"]?https?:/);
  });

  test('scripts clásicos, sin módulos (los módulos no cargan desde file://) y sin código en línea', () => {
    // Los datos estructurados (application/ld+json) no se ejecutan: se comprueban aparte
    const scripts = [...limpio.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(([, attrs]) => !attrs.includes('application/ld+json'));
    assert.ok(scripts.length >= 3);
    for (const [, attrs, cuerpo] of scripts) {
      assert.doesNotMatch(attrs, /type="module"/);
      assert.match(attrs, /\bsrc="/);
      assert.equal(cuerpo.trim(), '');
    }
  });

  test('datos estructurados válidos, sin datos de ejemplo', () => {
    const bloques = [...limpio.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(bloques.length, 1);
    const datos = JSON.parse(bloques[0][1]);
    assert.equal(datos['@type'], 'ProfessionalService');
    assert.equal(datos.name, 'Distrito Studio');
    assert.deepEqual(datos.hasOfferCatalog.itemListElement.map((o) => o.itemOffered.name), ['Sitios web', 'Tiendas online', 'Producto digital']);
    assert.doesNotMatch(bloques[0][1], /\.example|EJEMPLO|Madrid/);
  });

  test('todos los archivos locales enlazados existen', async () => {
    const locales = [...limpio.matchAll(/\b(?:src|href)="([^"#:][^"]*)"/g)].map((m) => m[1]);
    assert.ok(locales.length > 0);
    locales.push(limpio.match(/property="og:image" content="([^"]+)"/)[1]);
    for (const ruta of locales) await access(path.join(CARPETA, ruta.replace(/^\//, '')));
  });

  test('cada ancla interna lleva a un id que existe', () => {
    const anclas = [...limpio.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    for (const id of anclas) assert.match(limpio, new RegExp(`id="${id}"`), `falta id="${id}"`);
  });
});

describe('metadatos y accesibilidad básica', () => {
  test('idioma, título, descripción y Open Graph', () => {
    assert.match(limpio, /<html lang="es">/);
    assert.match(limpio, /<title>[^<]{10,}<\/title>/);
    for (const m of ['name="description"', 'property="og:title"', 'property="og:description"', 'property="og:image"', 'name="viewport"'])
      assert.match(limpio, new RegExp(`<meta ${m} content="[^"]+"`), m);
  });

  test('un solo h1 y los h2 de las cuatro partes', () => {
    assert.equal((limpio.match(/<h1\b/g) || []).length, 1);
    for (const id of ['servicios-titulo', 'elegir-titulo', 'contacto-titulo']) assert.match(limpio, new RegExp(`<h2 id="${id}"`));
    for (const id of ['inicio', 'servicios', 'trabajo', 'enfoque', 'elegir', 'contacto']) assert.match(limpio, new RegExp(`<section[^>]*id="${id}"`));
    for (const id of ['trabajo-titulo', 'enfoque-titulo']) assert.match(limpio, new RegExp(`<h2[^>]*id="${id}"`));
  });

  test('cada campo visible tiene su <label for>', () => {
    const ids = [...limpio.matchAll(/<(?:input|select|textarea)\b(?![^>]*type="(?:hidden|radio)")[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(ids.length >= 7);
    for (const id of ids) assert.match(limpio, new RegExp(`<label for="${id}"`), `sin label: ${id}`);
  });

  test('cada radio está dentro de su <label>', () => {
    const radios = limpio.match(/<input type="radio"/g) || [];
    const enLabel = limpio.match(/<label class="opcion"><input type="radio"/g) || [];
    assert.equal(enLabel.length, radios.length);
  });

  test('imágenes con alt y medidas; sin tabindex positivo', () => {
    for (const [img] of limpio.matchAll(/<img\b[^>]*>/g)) {
      assert.match(img, /\balt="[^"]+"/);
      assert.match(img, /\bwidth="\d+"/);
      assert.match(img, /\bheight="\d+"/);
    }
    assert.doesNotMatch(limpio, /tabindex="[1-9]/);
  });

  test('los huecos de foto describen la foto ideal', () => {
    const huecos = [...limpio.matchAll(/class="hueco[^"]*"[\s\S]*?<p>(Foto ideal:[^<]+)<\/p>/g)];
    assert.equal(huecos.length, 4);
    const capturas = [...limpio.matchAll(/class="hueco hueco--caso"[\s\S]*?<p>(Captura ideal:[^<]+)<\/p>/g)];
    assert.equal(capturas.length, 3);
  });

  test('los casos no inventan clientes: cada uno está marcado [PENDIENTE]', () => {
    const casos = [...limpio.matchAll(/<li class="caso"[\s\S]*?<\/li>/g)].map((m) => m[0]);
    assert.equal(casos.length, 3);
    for (const c of casos) assert.match(c, /\[PENDIENTE\]<\/span> Nombre del cliente/);
  });

  test('WhatsApp: sin número, todo oculto; el número no se inventa', () => {
    assert.match(limpio, /<body data-whatsapp="">/);
    const piezas = [...limpio.matchAll(/<[a-z]+\b[^>]*\bdata-whatsapp-(?:enlace|dato|resultado)\b[^>]*>/g)].map((m) => m[0]);
    assert.equal(piezas.length, 4);
    for (const p of piezas) assert.match(p, /\bhidden\b/, p);
    assert.doesNotMatch(limpio, /wa\.me\//);
  });

  test('los datos supuestos están marcados como [EJEMPLO]', () => {
    assert.ok((limpio.match(/\[EJEMPLO\]/g) || []).length >= 3);
    assert.match(limpio, /\[EJEMPLO\]<\/span> hola@distritostudio\.example/);
  });
});

describe('el formulario dice lo mismo que server/contrato.js', () => {
  test('envía a la API del servidor', () => {
    const a = atributos('form', 'form-presupuesto');
    assert.equal(a.action, '/api/solicitudes');
    assert.equal(a.method, 'post');
    assert.ok('novalidate' in a);
  });

  test('límites de cada campo', () => {
    const n = atributos('input', 'f-nombre');
    assert.equal(Number(n.minlength), LIMITES.nombre.min);
    assert.equal(Number(n.maxlength), LIMITES.nombre.max);
    const e = atributos('input', 'f-email');
    assert.equal(e.pattern, PATRON_EMAIL);
    assert.equal(Number(e.maxlength), LIMITES.email.max);
    assert.equal(Number(atributos('input', 'f-empresa').maxlength), LIMITES.empresa.max);
    const m = atributos('textarea', 'f-mensaje');
    assert.equal(Number(m.minlength), LIMITES.mensaje.min);
    assert.equal(Number(m.maxlength), LIMITES.mensaje.max);
    assert.equal(atributos('input', 'f-privacidad').value, 'si');
  });

  test('las opciones de tipo son las del contrato', () => {
    const opciones = [...limpio.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(Object.fromEntries(opciones), TIPOS);
  });

  test('los mensajes de error son los del contrato', () => {
    for (const [campo, texto] of Object.entries(MENSAJES)) assert.equal(textoDe(`f-${campo}-err`), texto, campo);
  });

  test('campo trampa y clave de idempotencia', () => {
    assert.equal(atributos('input', 'f-sitio').name, CAMPO_TRAMPA);
    assert.match(limpio, /<input type="hidden" name="clave" data-clave>/);
  });
});

describe('selector "¿Qué necesitas?"', () => {
  test('las opciones del HTML son las del recomendador, con el mismo texto', () => {
    for (const [grupo, opciones] of Object.entries(R.OPCIONES)) {
      const enHtml = [...limpio.matchAll(new RegExp(`name="${grupo}" value="([^"]+)"><span>([^<]+)</span>`, 'g'))].map((m) => [m[1], m[2]]);
      assert.deepEqual(Object.fromEntries(enHtml), Object.fromEntries(Object.entries(opciones).map(([k, o]) => [k, o.texto])), grupo);
    }
  });

  test('cada objetivo lleva a un tipo del contrato', () => {
    const esperado = { contacto: 'web', vender: 'tienda', herramienta: 'producto', nolose: 'otro' };
    for (const [objetivo, tipo] of Object.entries(esperado)) {
      const r = R.recomendar({ objetivo, plazo: 'medio', presupuesto: 'medio' });
      assert.equal(r.tipo, tipo);
      assert.ok(Object.hasOwn(TIPOS, r.tipo));
    }
  });

  test('las notas dependen del plazo y del presupuesto', () => {
    const base = R.recomendar({ objetivo: 'herramienta', plazo: 'abierto', presupuesto: 'alto' });
    assert.equal(base.motivos.length, 2);
    const ajustado = R.recomendar({ objetivo: 'herramienta', plazo: 'urgente', presupuesto: 'bajo' });
    assert.equal(ajustado.motivos.length, 3);
    assert.match(ajustado.motivos[1], /menos de un mes/);
    assert.match(ajustado.motivos[2], /aplicación a medida/);
  });

  test('cada recomendación dice también lo que todavía no hace falta', () => {
    for (const objetivo of Object.keys(R.OPCIONES.objetivo)) {
      const r = R.recomendar({ objetivo, plazo: 'medio', presupuesto: 'medio' });
      assert.equal(typeof r.noNecesitas, 'string');
      assert.ok(r.noNecesitas.length > 20, objetivo);
    }
    assert.match(limpio, /<p data-resultado-no><\/p>/);
  });

  test('respuestas incompletas o inventadas no recomiendan nada', () => {
    assert.equal(R.recomendar({ objetivo: 'contacto', plazo: 'medio' }), null);
    assert.equal(R.recomendar({ objetivo: 'toString', plazo: 'medio', presupuesto: 'alto' }), null);
    assert.equal(R.recomendar(null), null);
  });

  test('el mensaje prellenado lo acepta el servidor en todas las combinaciones', () => {
    let combinaciones = 0;
    for (const objetivo of Object.keys(R.OPCIONES.objetivo))
      for (const plazo of Object.keys(R.OPCIONES.plazo))
        for (const presupuesto of Object.keys(R.OPCIONES.presupuesto)) {
          const r = R.recomendar({ objetivo, plazo, presupuesto });
          const v = validarSolicitud({ nombre: 'Ana Prueba', email: 'ana@empresa.example', empresa: '', tipo: r.tipo, mensaje: r.mensaje, privacidad: 'si' });
          assert.ok(v.ok, `${objetivo}/${plazo}/${presupuesto}: ${JSON.stringify(v.campos)}`);
          combinaciones++;
        }
    assert.equal(combinaciones, 4 * 3 * 4);
  });
});

describe('movimiento', () => {
  test('las transiciones y animaciones solo tocan transform y opacity', () => {
    const transiciones = [...css.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]);
    assert.ok(transiciones.length > 5);
    for (const t of transiciones) {
      for (const parte of t.split(/,(?![^(]*\))/)) {
        const propiedad = parte.trim().split(/\s+/)[0];
        assert.ok(['transform', 'opacity'].includes(propiedad), `transición de "${propiedad}" en: ${t}`);
      }
    }
    for (const [, cuerpo] of css.matchAll(/@keyframes\s+\w+\s*\{([\s\S]*?\})\s*\}/g)) {
      const props = [...cuerpo.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      for (const p of props) assert.ok(['transform', 'opacity'].includes(p), `@keyframes anima "${p}"`);
    }
  });

  test('el JavaScript solo mueve con style.transform', () => {
    const escrituras = [...js.matchAll(/\.style\.([a-zA-Z]+)\s*=/g)].map((m) => m[1]);
    assert.ok(escrituras.length > 0);
    assert.deepEqual([...new Set(escrituras)], ['transform']);
  });

  test('hay regla de movimiento reducido en CSS y en JS', () => {
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(js, /prefers-reduced-motion: reduce/);
  });
});

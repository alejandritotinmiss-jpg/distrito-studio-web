// Pruebas estáticas de la web (public/): que abra como archivo sin librerías ni recursos externos,
// que el formulario diga lo mismo que el contrato del servidor, que el selector recomiende bien,
// que no se publiquen datos inventados ni marcadores de relleno y que solo anime transform y opacity.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { LIMITES, PATRON_EMAIL, TIPOS, MENSAJES, CAMPO_TRAMPA, validarSolicitud } from '../server/contrato.js';

const PUBLICA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const html = await readFile(path.join(PUBLICA, 'index.html'), 'utf8');
const css = await readFile(path.join(PUBLICA, 'css/estilos.css'), 'utf8');
const js = await readFile(path.join(PUBLICA, 'js/interacciones.js'), 'utf8');
const limpio = html.replace(/<!--[\s\S]*?-->/g, '');
const paginas = (await readdir(PUBLICA)).filter((f) => f.endsWith('.html'));

// El recomendador es un script clásico: se ejecuta en un contexto aislado con un "window" falso
const contexto = { window: {} };
vm.runInNewContext(await readFile(path.join(PUBLICA, 'js/recomendador.js'), 'utf8'), contexto);
const R = contexto.window.DistritoRecomendador;

/** @param {string} tag @param {string} id */
function atributos(tag, id) {
  const m = limpio.match(new RegExp(`<${tag}\\b[^>]*\\bid="${id}"[^>]*>`, 'i'));
  assert.ok(m, `no encuentro <${tag} id="${id}">`);
  /** @type {Record<string, string>} */
  const attrs = {};
  for (const [, k, v] of m[0].matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) attrs[k.toLowerCase()] = v ?? '';
  return attrs;
}
/** @param {string} id */
const textoDe = (id) => limpio.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1].trim();
const datosEstructurados = [...limpio.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

describe('se sirve sola: sin librerías ni recursos de terceros', () => {
  test('ninguna página carga recursos externos (ni CDN ni fuentes web)', async () => {
    for (const archivo of paginas) {
      const contenido = (await readFile(path.join(PUBLICA, archivo), 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
      const recursos = [...contenido.matchAll(/<(?:link|script|img)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
      assert.deepEqual(recursos.filter((u) => /^(https?:)?\/\//.test(u)), [], archivo);
    }
    assert.doesNotMatch(css, /@import|url\(\s*['"]?https?:/);
  });

  test('las fuentes están en el propio servidor, con su licencia', async () => {
    const fuentes = [...css.matchAll(/url\("\.\.\/(fonts\/[^"]+)"\)/g)].map((m) => m[1]);
    assert.equal(fuentes.length, 2);
    for (const f of [...fuentes, 'fonts/OFL.txt']) await access(path.join(PUBLICA, f));
  });

  test('scripts clásicos, sin módulos (los módulos no cargan desde file://) y sin código en línea', () => {
    const scripts = [...limpio.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(([, attrs]) => !attrs.includes('application/ld+json'));
    assert.equal(scripts.length, 3);
    for (const [, attrs, cuerpo] of scripts) {
      assert.doesNotMatch(attrs, /type="module"/);
      assert.match(attrs, /\bsrc="/);
      assert.equal(cuerpo.trim(), '');
    }
  });

  test('todos los archivos locales enlazados existen, en todas las páginas', async () => {
    for (const archivo of paginas) {
      const contenido = (await readFile(path.join(PUBLICA, archivo), 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
      const locales = [...contenido.matchAll(/\b(?:src|href)="([^"#:][^"]*)"/g)].map((m) => m[1]);
      const og = contenido.match(/property="og:image" content="([^"]+)"/);
      if (og) locales.push(og[1]);
      for (const ruta of locales) {
        const archivoEnlazado = ruta.split(/[?#]/)[0].replace(/^\//, '') || 'index.html';
        await access(path.join(PUBLICA, archivoEnlazado)).catch(() => assert.fail(`${archivo}: ${ruta} no existe`));
      }
    }
  });

  test('cada ancla interna lleva a un id que existe; ningún enlace vacío', () => {
    const anclas = [...limpio.matchAll(/href="#([^"]*)"/g)].map((m) => m[1]);
    assert.ok(anclas.length > 10);
    for (const id of anclas) {
      assert.ok(id, 'enlace a "#"');
      assert.match(limpio, new RegExp(`id="${id}"`), `falta id="${id}"`);
    }
  });
});

describe('contenido profesional: nada inventado ni de relleno', () => {
  test('sin marcadores de relleno visibles en ninguna página', async () => {
    for (const archivo of paginas) {
      const visible = (await readFile(path.join(PUBLICA, archivo), 'utf8')).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
      // "TODO" en mayúsculas: en minúsculas es una palabra normal en español
      assert.doesNotMatch(visible, /\bTODO\b|FIXME/, archivo);
      assert.doesNotMatch(visible, /lorem ipsum|\[(?:EJEMPLO|PENDIENTE)\]|\.example\b|Espacio para foto|Foto ideal/i, archivo);
    }
  });

  test('los datos de contacto salen de <body data-*>: en el HTML, todo lo que depende de ellos está oculto', () => {
    // El WhatsApp, si está, son solo cifras con prefijo; el Instagram, si está, la dirección completa del perfil; el resto sigue vacío hasta tener el dato real
    assert.match(limpio, /<body data-email="" data-whatsapp="(?:\d{8,15})?" data-ciudad="" data-instagram="(?:https:\/\/www\.instagram\.com\/[A-Za-z0-9._]+\/)?" data-linkedin="" data-nit="" data-destino-formulario="">/);
    const piezas = [...limpio.matchAll(/<[a-z]+\b[^>]*\bdata-(?:whatsapp-(?:enlace|dato|resultado)|dato|datos|red|ciudad-texto)\b[^>]*>/g)].map((m) => m[0]);
    assert.ok(piezas.length >= 9);
    for (const p of piezas) assert.match(p, /\bhidden\b/, p);
    assert.doesNotMatch(limpio, /wa\.me\/|mailto:/);
  });

  test('el aviso legal marca como pendiente cada dato del titular que falta', async () => {
    const aviso = await readFile(path.join(PUBLICA, 'aviso-legal.html'), 'utf8');
    for (const dato of ['Nombre o razón social', 'NIT o cédula', 'Domicilio', 'Teléfono', 'Email de contacto']) assert.match(aviso, new RegExp(`<dt>${dato}</dt>`), dato);
    assert.match(limpio, /href="aviso-legal\.html"/);
    assert.match(limpio, /href="privacidad\.html"/);
  });

  test('datos estructurados: el estudio y las preguntas frecuentes, con el mismo texto que la página', () => {
    assert.equal(datosEstructurados.length, 2);
    const [estudio, faq] = datosEstructurados;
    assert.equal(estudio['@type'], 'ProfessionalService');
    assert.equal(estudio.name, 'Distrito Studio');
    assert.deepEqual(estudio.hasOfferCatalog.itemListElement.map((o) => o.itemOffered.name), ['Sitios web', 'Tiendas online', 'Producto digital']);
    assert.equal(faq['@type'], 'FAQPage');
    const enPagina = [...limpio.matchAll(/<details class="faq"><summary><h3>([^<]+)<\/h3>[\s\S]*?<\/summary><p>([^<]+)<\/p><\/details>/g)].map((m) => [m[1], m[2]]);
    assert.equal(enPagina.length, 6);
    assert.deepEqual(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), enPagina);
  });
});

describe('metadatos y accesibilidad básica', () => {
  test('idioma, título, descripción y Open Graph', () => {
    assert.match(limpio, /<html lang="es-CO">/);
    assert.match(limpio, /<title>[^<]*Distrito Studio[^<]*<\/title>/);
    for (const m of ['name="description"', 'property="og:title"', 'property="og:description"', 'property="og:image"', 'name="viewport"'])
      assert.match(limpio, new RegExp(`<meta ${m} content="[^"]+"`), m);
  });

  test('un solo h1, las secciones esperadas y sin saltos de nivel en los encabezados', () => {
    assert.equal((limpio.match(/<h1\b/g) || []).length, 1);
    for (const id of ['inicio', 'servicios', 'proceso', 'enfoque', 'elegir', 'preguntas', 'contacto']) assert.match(limpio, new RegExp(`<section[^>]*id="${id}"`), id);
    const main = limpio.match(/<main[\s\S]*<\/main>/)?.[0] ?? '';
    const niveles = [...main.matchAll(/<h([1-6])\b/g)].map(([, n]) => Number(n));
    niveles.reduce((prev, n) => { assert.ok(n <= prev + 1, `salto de h${prev} a h${n}`); return n; }, 0);
  });

  test('cada campo visible tiene su <label for> y cada radio está dentro de su <label>', () => {
    const ids = [...limpio.matchAll(/<(?:input|select|textarea)\b(?![^>]*type="(?:hidden|radio)")[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(ids.length >= 7);
    for (const id of ids) assert.match(limpio, new RegExp(`<label for="${id}"`), `sin label: ${id}`);
    assert.equal((limpio.match(/<label class="opcion"><input type="radio"/g) || []).length, (limpio.match(/<input type="radio"/g) || []).length);
  });

  test('imágenes con alt y medidas; ilustraciones SVG con role="img" y descripción; sin tabindex positivo', () => {
    for (const [img] of limpio.matchAll(/<img\b[^>]*>/g)) {
      assert.match(img, /\balt="[^"]+"/);
      assert.match(img, /\bwidth="\d+"/);
      assert.match(img, /\bheight="\d+"/);
    }
    const svgs = [...limpio.matchAll(/<svg\b[^>]*>/g)].map((m) => m[0]);
    assert.equal(svgs.length, 4);
    for (const s of svgs) assert.match(s, /role="img" aria-label="[^"]{30,}"/);
    assert.doesNotMatch(limpio, /tabindex="[1-9]/);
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
    assert.ok('required' in n);
    assert.equal(Number(n.minlength), LIMITES.nombre.min);
    assert.equal(Number(n.maxlength), LIMITES.nombre.max);
    const e = atributos('input', 'f-email');
    assert.equal(e.type, 'email');
    assert.equal(e.pattern, PATRON_EMAIL);
    assert.equal(Number(e.maxlength), LIMITES.email.max);
    const empresa = atributos('input', 'f-empresa');
    assert.ok(!('required' in empresa));
    assert.equal(Number(empresa.maxlength), LIMITES.empresa.max);
    const m = atributos('textarea', 'f-mensaje');
    assert.equal(Number(m.minlength), LIMITES.mensaje.min);
    assert.equal(Number(m.maxlength), LIMITES.mensaje.max);
    const p = atributos('input', 'f-privacidad');
    assert.equal(p.type, 'checkbox');
    assert.equal(p.value, 'si');
    assert.ok('required' in p);
  });

  test('las opciones de tipo son las del contrato', () => {
    const opciones = [...limpio.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(Object.fromEntries(opciones), { ...TIPOS });
  });

  test('los mensajes de error son los del contrato', () => {
    for (const [campo, texto] of Object.entries(MENSAJES)) assert.equal(textoDe(`f-${campo}-err`), texto, campo);
  });

  test('el JavaScript valida el email con el mismo patrón que el servidor', () => {
    const patron = js.match(/var PATRON_EMAIL = \/\^(.+)\$\/;/)?.[1];
    assert.equal(patron, PATRON_EMAIL);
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
    const transiciones = [...css.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]).filter((t) => t.trim() !== 'none');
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

describe('demo del menú digital (public/demos/menu/)', () => {
  const carpeta = path.join(PUBLICA, 'demos/menu');

  test('dice que es un demo, no se indexa y no carga nada de fuera', async () => {
    const demo = (await readFile(path.join(carpeta, 'index.html'), 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
    // El restaurante es ficticio: tiene que decirlo y no debe salir en buscadores
    assert.match(demo, /restaurante ficticio/);
    assert.match(demo, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(demo, /\b(?:src|href)="(?:https?:)?\/\//);
    for (const [, ruta] of demo.matchAll(/\b(?:src|href)="([^"#:][^"]*)"/g)) {
      const destino = path.resolve(carpeta, ruta.split(/[?#]/)[0]);
      const archivo = ruta.endsWith('/') ? path.join(destino, 'index.html') : destino;
      await access(archivo).catch(() => assert.fail(`demos/menu: ${ruta} no existe`));
    }
  });

  test('usa el mismo WhatsApp del estudio que la landing', async () => {
    const menu = await readFile(path.join(carpeta, 'menu.js'), 'utf8');
    const delEstudio = html.match(/data-whatsapp="(\d*)"/)[1];
    assert.ok(delEstudio, 'la landing no tiene WhatsApp');
    assert.match(menu, new RegExp(`WHATSAPP_ESTUDIO = '${delEstudio}'`));
  });
});

describe('demo de reservas (public/demos/reservas/)', () => {
  const carpeta = path.join(PUBLICA, 'demos/reservas');

  test('dice que es un demo, no se indexa y no carga nada de fuera', async () => {
    const demo = (await readFile(path.join(carpeta, 'index.html'), 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
    assert.match(demo, /restaurante ficticio/);
    assert.match(demo, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(demo, /\b(?:src|href)="(?:https?:)?\/\//);
    for (const [, ruta] of demo.matchAll(/\b(?:src|href)="([^"#:][^"]*)"/g)) {
      const destino = path.resolve(carpeta, ruta.split(/[?#]/)[0]);
      const archivo = ruta.endsWith('/') ? path.join(destino, 'index.html') : destino;
      await access(archivo).catch(() => assert.fail(`demos/reservas: ${ruta} no existe`));
    }
  });

  test('usa el mismo WhatsApp del estudio que la landing y no le escribe a nadie más', async () => {
    const reservas = await readFile(path.join(carpeta, 'reservas.js'), 'utf8');
    const delEstudio = html.match(/data-whatsapp="(\d*)"/)[1];
    assert.match(reservas, new RegExp(`WHATSAPP_ESTUDIO = '${delEstudio}'`));
    // El único enlace a WhatsApp es el del estudio: los mensajes al cliente son solo vista previa
    assert.equal((reservas.match(/wa\.me/g) || []).length, 1);
  });

  test('hay regla de movimiento reducido en CSS y en JS', async () => {
    assert.match(await readFile(path.join(carpeta, 'reservas.css'), 'utf8'), /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(await readFile(path.join(carpeta, 'reservas.js'), 'utf8'), /prefers-reduced-motion: reduce/);
  });
});

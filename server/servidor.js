// @ts-check
/**
 * Servidor local de Distrito Studio: sirve la web (carpeta public/) y recibe el formulario
 * de cotización en POST /api/solicitudes. Sin dependencias: solo Node.js 22 o superior.
 *
 *   npm start            → http://127.0.0.1:3000
 *   PORT=8080 npm start  → otro puerto
 */
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESTADO_POR_ERROR, CAMPO_TRAMPA, validarSolicitud, leerClave } from './contrato.js';
import { crearAlmacen } from './almacen.js';
import { crearAviso } from './aviso.js';
import { hashesScriptsEnLinea, construirCsp, cabecerasSeguridad, crearLimitador } from './seguridad.js';

/** @typedef {import('./contrato.js').CodigoError} CodigoError */
/** @typedef {import('./contrato.js').RespuestaError} RespuestaError */
/** @typedef {import('./contrato.js').RespuestaOk} RespuestaOk */

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Tamaño máximo del cuerpo de una solicitud. El formulario completo al máximo ocupa unos 9 KB. */
export const LIMITE_CUERPO = 32 * 1024;

const TIPOS_MIME = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
});

const MENSAJE_ERROR = /** @type {Record<CodigoError, string>} */ ({
  datos_invalidos: 'Hay campos por corregir. Revisa los mensajes de cada campo.',
  tipo_contenido: 'El formulario debe enviarse como multipart/form-data o application/x-www-form-urlencoded.',
  demasiado_grande: 'El envío es demasiado largo. Acorta el mensaje y vuelve a enviarlo.',
  demasiadas_peticiones: 'Has enviado varias solicitudes seguidas. Espera unos minutos y vuelve a intentarlo.',
  metodo_no_permitido: 'Este recurso solo acepta POST.',
  no_encontrado: 'No existe ese recurso.',
  almacen_no_disponible: 'No hemos podido guardar tu solicitud ahora mismo. Lo que escribiste sigue en el formulario: inténtalo de nuevo en un minuto.',
  error_interno: 'Algo ha fallado en el servidor. Inténtalo de nuevo en un minuto.',
});

/**
 * Registro técnico en una línea JSON. Nunca incluye datos personales (ni nombre, ni email, ni mensaje).
 * @param {'info' | 'aviso' | 'error'} nivel
 * @param {string} evento
 * @param {Record<string, unknown>} [extra]
 */
function registrar(nivel, evento, extra = {}) {
  if (process.env.NODE_ENV === 'test' && nivel !== 'error') return;
  const linea = JSON.stringify({ t: new Date().toISOString(), nivel, evento, ...extra });
  (nivel === 'error' ? process.stderr : process.stdout).write(linea + '\n');
}

/** @param {string} s */
const escaparHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Página mínima para quien envía el formulario sin JavaScript (el navegador espera HTML, no JSON).
 * @param {string} titulo
 * @param {string[]} lineas
 */
function paginaRespuesta(titulo, lineas) {
  return `<!doctype html>
<html lang="es-CO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaparHtml(titulo)} · Distrito Studio</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1.5rem;color:#f4f2f8;background:#0a0a0a}h1{font-size:2.25rem;line-height:1.1;letter-spacing:-.03em}a{color:#b08cff;font-weight:600}</style>
</head><body><h1>${escaparHtml(titulo)}</h1>${lineas.map((l) => `<p>${escaparHtml(l)}</p>`).join('')}
<p><a href="/#presupuesto">Volver al formulario</a></p></body></html>`;
}

/**
 * Lee el cuerpo completo con un límite. Lanza 'demasiado_grande' si se pasa.
 * @param {http.IncomingMessage} req
 * @param {number} limite
 * @returns {Promise<Buffer>}
 */
function leerCuerpo(req, limite) {
  return new Promise((resolve, reject) => {
    const declarado = Number(req.headers['content-length'] || 0);
    if (declarado > limite) {
      reject(new Error('demasiado_grande'));
      req.resume();
      return;
    }
    /** @type {Buffer[]} */
    const trozos = [];
    let total = 0;
    req.on('data', (/** @type {Buffer} */ trozo) => {
      total += trozo.length;
      if (total > limite) {
        reject(new Error('demasiado_grande'));
        req.destroy();
        return;
      }
      trozos.push(trozo);
    });
    req.on('end', () => resolve(Buffer.concat(trozos)));
    req.on('error', reject);
  });
}

/**
 * Convierte el cuerpo multipart o urlencoded en un objeto de textos.
 * Usa el parser estándar de la plataforma (Request.formData), sin dependencias.
 * Los archivos adjuntos se ignoran: el formulario no los admite.
 * @param {Buffer} cuerpo
 * @param {string} tipoContenido
 */
async function leerFormulario(cuerpo, tipoContenido) {
  const peticion = new Request('http://local/', { method: 'POST', headers: { 'content-type': tipoContenido }, body: cuerpo });
  const datos = await peticion.formData();
  /** @type {Record<string, string>} */
  const campos = {};
  for (const [nombre, valor] of datos) if (typeof valor === 'string' && !(nombre in campos)) campos[nombre] = valor;
  return campos;
}

/**
 * @param {{
 *   carpetaPublica?: string,
 *   carpetaDatos?: string,
 *   limiteEnvios?: { maximo: number, ventanaMs: number },
 *   aviso?: { canales: string[], avisar: (s: import('./aviso.js').SolicitudAvisada) => Promise<unknown> },
 * }} [opciones]
 */
export async function crearServidor(opciones = {}) {
  const carpetaPublica = path.resolve(opciones.carpetaPublica ?? path.join(RAIZ, 'public'));
  const carpetaDatos = path.resolve(opciones.carpetaDatos ?? process.env.DATA_DIR ?? path.join(RAIZ, 'data'));
  const almacen = await crearAlmacen({ carpeta: carpetaDatos });
  const aviso = opciones.aviso ?? crearAviso({ registrar });
  const limitador = crearLimitador(opciones.limiteEnvios ?? { maximo: 5, ventanaMs: 10 * 60 * 1000 });
  const cabeceras = cabecerasSeguridad(construirCsp(await hashesScriptsEnLinea(carpetaPublica)));

  /**
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   * @param {number} estado
   * @param {RespuestaOk | RespuestaError | { ok: true, estado: string }} cuerpo
   * @param {Record<string, string>} [extra]
   */
  function responderJson(req, res, estado, cuerpo, extra = {}) {
    res.writeHead(estado, { ...cabeceras, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify(cuerpo));
  }

  /**
   * Responde un error en JSON o, si el navegador pidió HTML (envío sin JavaScript), en una página.
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   * @param {CodigoError} codigo
   * @param {{ campos?: RespuestaError['campos'], extra?: Record<string, string> }} [detalle]
   */
  function responderError(req, res, codigo, detalle = {}) {
    const estado = ESTADO_POR_ERROR[codigo];
    if (quiereHtml(req)) {
      const lineas = [MENSAJE_ERROR[codigo], ...Object.values(detalle.campos ?? {})];
      res.writeHead(estado, { ...cabeceras, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...detalle.extra });
      res.end(paginaRespuesta('No se ha enviado', lineas));
      return;
    }
    /** @type {RespuestaError} */
    const cuerpo = { ok: false, error: codigo, mensaje: MENSAJE_ERROR[codigo] };
    if (detalle.campos) cuerpo.campos = detalle.campos;
    responderJson(req, res, estado, cuerpo, detalle.extra);
  }

  /** El formulario con JavaScript pide JSON (Accept: application/json); sin JavaScript, el navegador pide HTML. */
  const quiereHtml = (/** @type {http.IncomingMessage} */ req) => {
    const accept = String(req.headers.accept || '');
    return !accept.includes('application/json') && accept.includes('text/html');
  };

  /**
   * POST /api/solicitudes
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   */
  async function recibirSolicitud(req, res) {
    const ip = req.socket.remoteAddress ?? 'desconocida';
    const turno = limitador.intentar(ip);
    if (!turno.permitido) {
      registrar('aviso', 'limite_envios', { esperaS: turno.esperaS });
      responderError(req, res, 'demasiadas_peticiones', { extra: { 'Retry-After': String(turno.esperaS) } });
      req.resume();
      return;
    }

    const tipoContenido = String(req.headers['content-type'] || '');
    if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(tipoContenido)) {
      responderError(req, res, 'tipo_contenido');
      req.resume();
      return;
    }

    /** @type {Record<string, string>} */
    let campos;
    try {
      campos = await leerFormulario(await leerCuerpo(req, LIMITE_CUERPO), tipoContenido);
    } catch (error) {
      if (/** @type {Error} */ (error).message === 'demasiado_grande') {
        responderError(req, res, 'demasiado_grande', { extra: { Connection: 'close' } });
      } else {
        // Un multipart mal formado es un error del cliente, no del servidor.
        responderError(req, res, 'datos_invalidos');
      }
      return;
    }

    // Campo trampa relleno: casi seguro un bot. Se responde como si fuera bien (para no darle
    // pistas) pero no se guarda nada.
    if (campos[CAMPO_TRAMPA]) {
      registrar('aviso', 'trampa_rellena');
      return responderExito(req, res, 201, { ok: true, id: randomUUID(), duplicada: false });
    }

    const resultado = validarSolicitud(campos);
    if (!resultado.ok) {
      registrar('info', 'solicitud_invalida', { campos: Object.keys(resultado.campos) });
      responderError(req, res, 'datos_invalidos', { campos: resultado.campos });
      return;
    }

    // Sin clave válida (p. ej. envío sin JavaScript) se usa una huella del contenido: el mismo
    // email con el mismo mensaje no se guarda dos veces.
    const clave =
      leerClave(campos.clave) ??
      'h:' + createHash('sha256').update([resultado.datos.email, resultado.datos.tipo, resultado.datos.mensaje].join('\u0000')).digest('hex');

    try {
      const { id, duplicada } = await almacen.guardar(resultado.datos, clave);
      registrar('info', duplicada ? 'solicitud_duplicada' : 'solicitud_guardada', { id });
      responderExito(req, res, duplicada ? 200 : 201, { ok: true, id, duplicada });
      // Aviso al estudio (email o webhook), sin esperar: no retrasa la respuesta y un fallo no la cambia.
      if (!duplicada) aviso.avisar({ ...resultado.datos, id }).catch(() => {});
    } catch (error) {
      registrar('error', 'almacen_fallo', { codigo: /** @type {NodeJS.ErrnoException} */ (error).code });
      responderError(req, res, 'almacen_no_disponible', { extra: { 'Retry-After': '60' } });
    }
  }

  /**
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   * @param {number} estado
   * @param {RespuestaOk} cuerpo
   */
  function responderExito(req, res, estado, cuerpo) {
    if (quiereHtml(req)) {
      res.writeHead(estado, { ...cabeceras, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(paginaRespuesta('Solicitud recibida', ['Tu solicitud de cotización ha llegado. Te contestamos por email.']));
      return;
    }
    responderJson(req, res, estado, cuerpo);
  }

  /**
   * Archivos estáticos de public/. Nunca sirve nada fuera de esa carpeta ni archivos ocultos.
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   * @param {string} ruta
   */
  async function servirEstatico(req, res, ruta) {
    let relativa;
    try {
      relativa = decodeURIComponent(ruta);
    } catch {
      return servir404(req, res);
    }
    if (relativa.endsWith('/')) relativa += 'index.html';
    const absoluta = path.resolve(carpetaPublica, '.' + relativa);
    const dentro = absoluta === carpetaPublica || absoluta.startsWith(carpetaPublica + path.sep);
    const oculta = relativa.split('/').some((parte) => parte.startsWith('.'));
    if (!dentro || oculta || relativa.includes('\0')) return servir404(req, res);

    try {
      const info = await stat(absoluta);
      if (!info.isFile()) return servir404(req, res);
      const ext = path.extname(absoluta).toLowerCase();
      const tipo = TIPOS_MIME[ext];
      if (!tipo) return servir404(req, res);
      const cuerpo = await readFile(absoluta);
      res.writeHead(200, {
        ...cabeceras,
        'Content-Type': tipo,
        'Content-Length': String(cuerpo.length),
        // HTML, CSS y JS siempre frescos (cambian con cada edición y sus nombres no llevan huella);
        // imágenes y fuentes, una hora.
        'Cache-Control': ['.html', '.css', '.js', '.mjs'].includes(ext) ? 'no-cache' : 'public, max-age=3600',
      });
      res.end(req.method === 'HEAD' ? undefined : cuerpo);
    } catch {
      servir404(req, res);
    }
  }

  /** @param {http.IncomingMessage} req @param {http.ServerResponse} res */
  async function servir404(req, res) {
    let cuerpo;
    try {
      cuerpo = await readFile(path.join(carpetaPublica, '404.html'));
    } catch {
      cuerpo = Buffer.from(paginaRespuesta('Página no encontrada', ['Esta dirección no existe.']));
    }
    res.writeHead(404, { ...cabeceras, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : cuerpo);
  }

  const servidor = http.createServer(async (req, res) => {
    const inicio = performance.now();
    const url = new URL(req.url ?? '/', 'http://local');
    try {
      if (url.pathname === '/api/solicitudes') {
        if (req.method !== 'POST') {
          responderError(req, res, 'metodo_no_permitido', { extra: { Allow: 'POST' } });
          req.resume();
        } else {
          await recibirSolicitud(req, res);
        }
      } else if (url.pathname === '/api/salud') {
        responderJson(req, res, 200, { ok: true, estado: 'en marcha' });
      } else if (url.pathname.startsWith('/api/')) {
        responderError(req, res, 'no_encontrado');
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await servirEstatico(req, res, url.pathname);
      } else {
        res.writeHead(405, { ...cabeceras, Allow: 'GET, HEAD' });
        res.end();
      }
    } catch (error) {
      registrar('error', 'excepcion', { mensaje: /** @type {Error} */ (error).message });
      if (!res.headersSent) responderError(req, res, 'error_interno');
      else res.end();
    } finally {
      if (url.pathname.startsWith('/api/')) {
        registrar('info', 'peticion', { metodo: req.method, ruta: url.pathname, estado: res.statusCode, ms: Math.round(performance.now() - inicio) });
      }
    }
  });

  // Una conexión lenta no puede quedarse abierta indefinidamente.
  servidor.requestTimeout = 15_000;
  servidor.headersTimeout = 10_000;
  servidor.on('close', () => limitador.detener());

  return { servidor, almacen, aviso };
}

// Arranque directo: node server/servidor.js
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const puerto = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const { servidor, almacen, aviso } = await crearServidor();
  servidor.listen(puerto, host, () => {
    registrar('info', 'arranque', { url: `http://${host}:${puerto}`, solicitudesGuardadas: almacen.total(), avisos: aviso.canales });
    if (!aviso.canales.length) process.stdout.write('Aviso de solicitudes nuevas: desactivado (ver server/aviso.js para activarlo por email o webhook)\n');
    process.stdout.write(`\nDistrito Studio en http://${host}:${puerto}\n\n`);
  });
  const parar = () => servidor.close(() => process.exit(0));
  process.on('SIGINT', parar);
  process.on('SIGTERM', parar);
}

// @ts-check
/**
 * Cabeceras de seguridad, política de contenido (CSP) y límite de envíos por IP.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Calcula los hashes sha256 de los <script> en línea de los .html de la carpeta pública.
 * Así la CSP permite exactamente esos scripts y ningún otro en línea (sin 'unsafe-inline').
 * Si editas un script en línea, reinicia el servidor: el hash se recalcula al arrancar.
 * @param {string} carpetaPublica
 * @returns {Promise<string[]>}
 */
export async function hashesScriptsEnLinea(carpetaPublica) {
  const hashes = new Set();
  const archivos = (await readdir(carpetaPublica)).filter((f) => f.endsWith('.html'));
  for (const archivo of archivos) {
    const html = await readFile(path.join(carpetaPublica, archivo), 'utf8');
    // Quita comentarios para no contar scripts de ejemplo que están comentados.
    const sinComentarios = html.replace(/<!--[\s\S]*?-->/g, '');
    for (const [, cuerpo] of sinComentarios.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
      if (!cuerpo.trim()) continue;
      hashes.add(`'sha256-${createHash('sha256').update(cuerpo, 'utf8').digest('base64')}'`);
    }
  }
  return [...hashes];
}

/**
 * @param {string[]} hashes  Resultado de hashesScriptsEnLinea.
 */
export function construirCsp(hashes) {
  return [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')}`.trim(),
    // 'unsafe-inline' en estilos: el kit de diseño usa atributos style="--h: 2" para la altura
    // de cada sección. Los estilos en línea no ejecutan código; el riesgo es mucho menor que en scripts.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ');
}

/** @param {string} csp */
export function cabecerasSeguridad(csp) {
  return {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
  };
}

/**
 * Límite de ventana fija por clave (IP). En memoria: suficiente para un único proceso.
 * Con varios servidores detrás de un balanceador habría que moverlo a un almacén compartido.
 * @param {{ maximo: number, ventanaMs: number, ahora?: () => number }} opciones
 */
export function crearLimitador({ maximo, ventanaMs, ahora = Date.now }) {
  /** @type {Map<string, { inicio: number, n: number }>} */
  const cubos = new Map();

  const limpieza = setInterval(() => {
    const t = ahora();
    for (const [k, c] of cubos) if (t - c.inicio >= ventanaMs) cubos.delete(k);
  }, ventanaMs);
  limpieza.unref();

  return {
    /**
     * Registra un intento. Devuelve si se permite y, si no, cuántos segundos esperar.
     * @param {string} clave
     */
    intentar(clave) {
      const t = ahora();
      const cubo = cubos.get(clave);
      if (!cubo || t - cubo.inicio >= ventanaMs) {
        cubos.set(clave, { inicio: t, n: 1 });
        return { permitido: true, esperaS: 0 };
      }
      if (cubo.n >= maximo) return { permitido: false, esperaS: Math.ceil((cubo.inicio + ventanaMs - t) / 1000) };
      cubo.n += 1;
      return { permitido: true, esperaS: 0 };
    },
    detener: () => clearInterval(limpieza),
  };
}

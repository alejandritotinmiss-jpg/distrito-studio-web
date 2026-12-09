// @ts-check
/**
 * Almacén de solicitudes en un archivo JSON Lines (una solicitud por línea).
 *
 * Por qué un archivo y no una base de datos: el alcance es una web local con un único
 * formulario. Un .jsonl se abre con cualquier editor, se importa en una hoja de cálculo
 * y no necesita instalar nada. Cuando haya volumen o varios servidores, se cambia este
 * módulo por uno con base de datos manteniendo la misma interfaz (crearAlmacen → guardar).
 *
 * Idempotencia: cada envío trae una clave (UUID). Si la clave ya se guardó, no se vuelve
 * a escribir y se devuelve el mismo id. Las claves se recargan del archivo al arrancar,
 * así un reintento tras reiniciar el servidor tampoco duplica.
 */
import { mkdir, readFile, appendFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

/** @typedef {import('./contrato.js').SolicitudPresupuesto} SolicitudPresupuesto */
/** @typedef {import('./contrato.js').SolicitudGuardada} SolicitudGuardada */

/**
 * @param {{ carpeta: string, archivo?: string, ahora?: () => Date }} opciones
 */
export async function crearAlmacen({ carpeta, archivo = 'solicitudes.jsonl', ahora = () => new Date() }) {
  const ruta = path.join(carpeta, archivo);
  /** @type {Map<string, string>} clave → id */
  const vistas = new Map();

  await mkdir(carpeta, { recursive: true });
  try {
    const texto = await readFile(ruta, 'utf8');
    for (const linea of texto.split('\n')) {
      if (!linea.trim()) continue;
      try {
        const registro = JSON.parse(linea);
        if (registro.clave && registro.id) vistas.set(registro.clave, registro.id);
      } catch {
        // Una línea dañada (p. ej. un corte de luz a mitad de escritura) no impide arrancar.
      }
    }
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
  }

  // Las escrituras se encadenan para que dos envíos simultáneos con la misma clave no
  // se cuelen ambos entre la comprobación y la escritura.
  /** @type {Promise<unknown>} */
  let cola = Promise.resolve();

  /**
   * Guarda una solicitud. Devuelve su id y si era un duplicado.
   * @param {SolicitudPresupuesto} datos
   * @param {string} clave
   * @returns {Promise<{ id: string, duplicada: boolean }>}
   */
  function guardar(datos, clave) {
    const tarea = cola.then(async () => {
      const previo = vistas.get(clave);
      if (previo) return { id: previo, duplicada: true };
      /** @type {SolicitudGuardada} */
      const registro = { id: randomUUID(), clave, recibidaEn: ahora().toISOString(), ...datos };
      await appendFile(ruta, JSON.stringify(registro) + '\n', { encoding: 'utf8', mode: 0o600 });
      vistas.set(clave, registro.id);
      return { id: registro.id, duplicada: false };
    });
    cola = tarea.catch(() => {});
    return tarea;
  }

  return { ruta, guardar, total: () => vistas.size };
}

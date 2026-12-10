// @ts-check
/**
 * Contrato entre el formulario (public/index.html) y el servidor (server/servidor.js).
 *
 * Es la única fuente de las reglas de validación: el servidor las aplica aquí y el HTML
 * las repite como atributos (required, minlength, maxlength, pattern). La prueba
 * test/html.test.js comprueba que ambos lados dicen lo mismo, así que si cambias un
 * límite aquí y no en el HTML, las pruebas fallan.
 */

/** @typedef {'web' | 'tienda' | 'producto' | 'otro'} TipoProyecto */

/**
 * Lo que envía el formulario, ya validado y normalizado.
 * @typedef {object} SolicitudPresupuesto
 * @property {string} nombre
 * @property {string} email       En minúsculas.
 * @property {string} empresa     Cadena vacía si no se indica.
 * @property {TipoProyecto} tipo
 * @property {string} mensaje
 * @property {true} privacidad    Autorización previa, expresa e informada (Ley 1581 de 2012, art. 9).
 */

/**
 * Registro que se guarda en data/solicitudes.jsonl.
 * @typedef {SolicitudPresupuesto & { id: string, clave: string, recibidaEn: string }} SolicitudGuardada
 */

/**
 * Códigos de error de la API. Cada uno tiene un estado HTTP fijo (ver ESTADO_POR_ERROR).
 * @typedef {'datos_invalidos' | 'tipo_contenido' | 'demasiado_grande' | 'demasiadas_peticiones'
 *   | 'metodo_no_permitido' | 'no_encontrado' | 'almacen_no_disponible' | 'error_interno'} CodigoError
 */

/** @typedef {{ ok: true, id: string, duplicada: boolean }} RespuestaOk */
/** @typedef {{ ok: false, error: CodigoError, mensaje: string, campos?: Partial<Record<keyof SolicitudPresupuesto, string>> }} RespuestaError */

/** @type {Readonly<Record<CodigoError, number>>} */
export const ESTADO_POR_ERROR = Object.freeze({
  datos_invalidos: 422,
  tipo_contenido: 415,
  demasiado_grande: 413,
  demasiadas_peticiones: 429,
  metodo_no_permitido: 405,
  no_encontrado: 404,
  almacen_no_disponible: 503,
  error_interno: 500,
});

/** Límites de cada campo, en caracteres (tras recortar espacios). */
export const LIMITES = Object.freeze({
  nombre: Object.freeze({ min: 2, max: 80 }),
  email: Object.freeze({ max: 254 }),
  empresa: Object.freeze({ max: 120 }),
  mensaje: Object.freeze({ min: 20, max: 2000 }),
});

/** Opciones del desplegable «Tipo de proyecto»: valor enviado → texto visible. */
export const TIPOS = Object.freeze(
  /** @type {Record<TipoProyecto, string>} */ ({
    web: 'Sitio web',
    tienda: 'Tienda online',
    producto: 'Producto digital',
    otro: 'Otro o aún no lo sé',
  }),
);

/**
 * Formato de email aceptado. Es deliberadamente simple (algo@algo.dominio): la única
 * prueba real de un email es escribirle. El HTML usa este mismo patrón en `pattern`.
 */
export const PATRON_EMAIL = '[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}';
const RE_EMAIL = new RegExp(`^${PATRON_EMAIL}$`);

/** Clave de idempotencia: un UUID (la genera public/js/solicitud.js). */
const RE_CLAVE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Nombre del campo trampa para bots: las personas no lo ven y lo dejan vacío. */
export const CAMPO_TRAMPA = 'sitio_web';

/** Mensajes de error por campo: dicen qué pasa y qué escribir. El HTML usa los mismos textos. */
export const MENSAJES = Object.freeze({
  nombre: `Escribe tu nombre (entre ${LIMITES.nombre.min} y ${LIMITES.nombre.max} caracteres).`,
  email: 'Escribe un email con @ y dominio, como nombre@empresa.com.co.',
  empresa: `El nombre de la empresa no puede pasar de ${LIMITES.empresa.max} caracteres.`,
  tipo: 'Elige qué tipo de proyecto tienes en mente.',
  mensaje: `Cuéntanos el proyecto en ${LIMITES.mensaje.min} caracteres o más (máximo ${LIMITES.mensaje.max}).`,
  privacidad: 'Marca la casilla para autorizar el tratamiento de tus datos y poder responderte.',
});

/**
 * Quita caracteres de control (salvo saltos de línea si se permiten), normaliza a NFC y recorta.
 * @param {unknown} valor
 * @param {{ multilinea?: boolean }} [opciones]
 */
export function limpiarTexto(valor, { multilinea = false } = {}) {
  if (typeof valor !== 'string') return '';
  const sinControl = multilinea
    ? valor.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    : valor.replace(/[\u0000-\u001F\u007F]/g, ' ');
  return sinControl.normalize('NFC').trim();
}

/** Longitud en caracteres (code points), igual que cuenta el navegador minlength/maxlength aproximadamente. */
const largo = (/** @type {string} */ s) => [...s].length;

/**
 * Valida y normaliza la entrada del formulario. No lanza: devuelve el resultado.
 * @param {Record<string, unknown>} entrada  Campos tal como llegan (FormData → objeto).
 * @returns {{ ok: true, datos: SolicitudPresupuesto } | { ok: false, campos: Partial<Record<keyof SolicitudPresupuesto, string>> }}
 */
export function validarSolicitud(entrada) {
  /** @type {Partial<Record<keyof SolicitudPresupuesto, string>>} */
  const campos = {};

  const nombre = limpiarTexto(entrada.nombre);
  if (largo(nombre) < LIMITES.nombre.min || largo(nombre) > LIMITES.nombre.max) campos.nombre = MENSAJES.nombre;

  const email = limpiarTexto(entrada.email).toLowerCase();
  if (!email || largo(email) > LIMITES.email.max || !RE_EMAIL.test(email)) campos.email = MENSAJES.email;

  const empresa = limpiarTexto(entrada.empresa);
  if (largo(empresa) > LIMITES.empresa.max) campos.empresa = MENSAJES.empresa;

  const tipo = limpiarTexto(entrada.tipo);
  if (!Object.hasOwn(TIPOS, tipo)) campos.tipo = MENSAJES.tipo;

  const mensaje = limpiarTexto(entrada.mensaje, { multilinea: true });
  if (largo(mensaje) < LIMITES.mensaje.min || largo(mensaje) > LIMITES.mensaje.max) campos.mensaje = MENSAJES.mensaje;

  // La casilla envía value="si" cuando está marcada; si no está marcada no se envía nada.
  const privacidad = entrada.privacidad === 'si';
  if (!privacidad) campos.privacidad = MENSAJES.privacidad;

  if (Object.keys(campos).length) return { ok: false, campos };
  return {
    ok: true,
    datos: { nombre, email, empresa, tipo: /** @type {TipoProyecto} */ (tipo), mensaje, privacidad: true },
  };
}

/**
 * Devuelve la clave de idempotencia si es válida, o null.
 * @param {unknown} valor
 */
export function leerClave(valor) {
  return typeof valor === 'string' && RE_CLAVE.test(valor.trim()) ? valor.trim().toLowerCase() : null;
}

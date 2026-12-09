// Clave de idempotencia del formulario de presupuesto.
//
// El envío, la validación en el navegador y los mensajes los hace assets/system.js.
// Este archivo solo pone en el campo oculto «clave» un identificador único por solicitud:
// - si el envío falla y la persona pulsa otra vez, se reenvía con la MISMA clave y el
//   servidor no la guarda dos veces;
// - cuando el envío sale bien, system.js vacía el formulario (evento reset) y aquí se
//   genera una clave nueva para la siguiente solicitud.

/** @returns {string} UUID v4 */
function nuevaClave() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  // Navegadores antiguos o contexto no seguro: UUID v4 con getRandomValues.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

for (const form of document.querySelectorAll('form.form')) {
  const campo = form.querySelector('input[data-clave]');
  if (!campo) continue;
  campo.value = nuevaClave();
  // reset se dispara antes de vaciar los campos; la nueva clave se pone justo después.
  form.addEventListener('reset', () => setTimeout(() => { campo.value = nuevaClave(); }, 0));
}

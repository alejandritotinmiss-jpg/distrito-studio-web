// Pruebas del aviso al estudio (server/aviso.js) con un fetch falso: qué se envía, a dónde,
// y que un fallo nunca rompe nada ni deja datos personales en el registro.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { crearAviso, textoAviso } from '../server/aviso.js';

const solicitud = {
  id: '0b6f2d3c-1111-4222-8333-444455556666',
  nombre: 'Ana <Prueba>',
  email: 'ana@empresa.example',
  empresa: 'Cerámica Sur',
  tipo: /** @type {const} */ ('tienda'),
  mensaje: 'Queremos vender online antes de Navidad.',
  privacidad: /** @type {const} */ (true),
};

/** Fetch falso que apunta cada llamada y responde con el estado indicado. */
function fetchFalso(estado = 200) {
  /** @type {{ url: string, init: RequestInit }[]} */
  const llamadas = [];
  /** @type {typeof fetch} */
  const enviar = async (url, init = {}) => {
    llamadas.push({ url: String(url), init });
    return new Response('{}', { status: estado });
  };
  return { llamadas, enviar };
}

/** Registro falso: guarda los eventos para comprobarlos. */
function registroFalso() {
  /** @type {{ nivel: string, evento: string, extra?: Record<string, unknown> }[]} */
  const eventos = [];
  return { eventos, registrar: (nivel, evento, extra) => eventos.push({ nivel, evento, extra }) };
}

describe('aviso de solicitudes nuevas', () => {
  test('sin configurar no hay canales y no se envía nada', async () => {
    const f = fetchFalso();
    const aviso = crearAviso({ entorno: {}, enviar: f.enviar });
    assert.deepEqual(aviso.canales, []);
    assert.deepEqual(await aviso.avisar(solicitud), {});
    assert.equal(f.llamadas.length, 0);
  });

  test('webhook: POST JSON con el texto y la solicitud', async () => {
    const f = fetchFalso();
    const aviso = crearAviso({ entorno: { AVISO_WEBHOOK_URL: 'https://hooks.example/abc' }, enviar: f.enviar });
    assert.deepEqual(aviso.canales, ['webhook']);
    assert.deepEqual(await aviso.avisar(solicitud), { webhook: true });
    assert.equal(f.llamadas[0].url, 'https://hooks.example/abc');
    const cuerpo = JSON.parse(String(f.llamadas[0].init.body));
    assert.match(cuerpo.text, /Nueva solicitud de presupuesto: Tienda online/);
    assert.equal(cuerpo.solicitud.id, solicitud.id);
  });

  test('webhook sin https: no se usa y se avisa en el registro', () => {
    const r = registroFalso();
    const aviso = crearAviso({ entorno: { AVISO_WEBHOOK_URL: 'http://inseguro.example' }, enviar: fetchFalso().enviar, registrar: r.registrar });
    assert.deepEqual(aviso.canales, []);
    assert.equal(r.eventos[0].evento, 'aviso_config');
  });

  test('email con Resend: remitente, destinatarios, responder al cliente y HTML escapado', async () => {
    const f = fetchFalso();
    const aviso = crearAviso({
      entorno: { RESEND_API_KEY: 're_prueba', AVISO_EMAIL_PARA: 'hola@estudio.example, socio@estudio.example', AVISO_EMAIL_DE: 'Web <web@estudio.example>' },
      enviar: f.enviar,
    });
    assert.deepEqual(aviso.canales, ['email']);
    assert.deepEqual(await aviso.avisar(solicitud), { email: true });
    const { url, init } = f.llamadas[0];
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(/** @type {Record<string, string>} */ (init.headers).Authorization, 'Bearer re_prueba');
    const cuerpo = JSON.parse(String(init.body));
    assert.deepEqual(cuerpo.to, ['hola@estudio.example', 'socio@estudio.example']);
    assert.equal(cuerpo.reply_to, solicitud.email);
    assert.match(cuerpo.subject, /Tienda online · Ana <Prueba>/);
    assert.match(cuerpo.html, /Ana &lt;Prueba&gt;/);
    assert.doesNotMatch(cuerpo.html, /<Prueba>/);
  });

  test('email a medio configurar: no se usa y se avisa en el registro', () => {
    const r = registroFalso();
    const aviso = crearAviso({ entorno: { RESEND_API_KEY: 're_prueba' }, enviar: fetchFalso().enviar, registrar: r.registrar });
    assert.deepEqual(aviso.canales, []);
    assert.equal(r.eventos[0].evento, 'aviso_config');
  });

  test('un fallo (estado de error o red caída) no lanza y se registra sin datos personales', async () => {
    const r = registroFalso();
    const conError = crearAviso({ entorno: { AVISO_WEBHOOK_URL: 'https://hooks.example/abc' }, enviar: fetchFalso(500).enviar, registrar: r.registrar });
    assert.deepEqual(await conError.avisar(solicitud), { webhook: false });
    const sinRed = crearAviso({
      entorno: { AVISO_WEBHOOK_URL: 'https://hooks.example/abc' },
      enviar: async () => { throw new TypeError('fetch failed'); },
      registrar: r.registrar,
    });
    assert.deepEqual(await sinRed.avisar(solicitud), { webhook: false });
    assert.deepEqual(r.eventos.map((e) => e.evento), ['aviso_fallo', 'aviso_fallo']);
    const registro = JSON.stringify(r.eventos);
    for (const dato of [solicitud.nombre, solicitud.email, solicitud.empresa, solicitud.mensaje]) assert.ok(!registro.includes(dato), dato);
  });

  test('el texto del aviso omite la empresa si no se indicó', () => {
    const texto = textoAviso({ ...solicitud, empresa: '' });
    assert.doesNotMatch(texto, /Empresa:/);
    assert.doesNotMatch(texto, /\n\n\n/);
  });
});

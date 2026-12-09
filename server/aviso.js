// @ts-check
/**
 * Aviso al estudio cuando llega una solicitud nueva. Sin dependencias: usa fetch de Node.
 *
 * Dos canales, los dos opcionales y configurables por variables de entorno:
 *
 *   AVISO_WEBHOOK_URL   Dirección https que recibe un POST con JSON { text, solicitud }.
 *                       Sirve para Slack, Discord (añadid ?wait=true), Make, Zapier o n8n.
 *
 *   RESEND_API_KEY      Envío por email con Resend (resend.com). Además hacen falta:
 *   AVISO_EMAIL_PARA    buzón del estudio que recibe el aviso
 *   AVISO_EMAIL_DE      remitente verificado en Resend, p. ej. "Web Distrito <web@tudominio.es>"
 *
 * Sin ninguna variable no se avisa a nadie y la web funciona igual. El aviso se manda después de
 * guardar la solicitud y nunca retrasa ni cambia la respuesta al visitante: si falla, se registra
 * el fallo (sin datos personales) y la solicitud sigue guardada en data/solicitudes.jsonl.
 */

import { TIPOS } from './contrato.js';

/** @typedef {import('./contrato.js').SolicitudPresupuesto & { id: string }} SolicitudAvisada */

const LIMITE_ESPERA_MS = 10_000;

/** @param {string} s */
const escaparHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Texto plano del aviso (para el webhook y para la versión de texto del email).
 * @param {SolicitudAvisada} s
 */
export function textoAviso(s) {
  return [
    `Nueva solicitud de presupuesto: ${TIPOS[s.tipo]}`,
    `Nombre: ${s.nombre}`,
    `Email: ${s.email}`,
    s.empresa ? `Empresa: ${s.empresa}` : '',
    '',
    s.mensaje,
    '',
    `Id: ${s.id}`,
  ].filter((l, i, todas) => l !== '' || (todas[i - 1] ?? '') !== '').join('\n');
}

/**
 * @param {{
 *   entorno?: Record<string, string | undefined>,
 *   enviar?: typeof fetch,
 *   registrar?: (nivel: 'info' | 'aviso' | 'error', evento: string, extra?: Record<string, unknown>) => void,
 * }} [opciones]
 */
export function crearAviso({ entorno = process.env, enviar = fetch, registrar = () => {} } = {}) {
  const webhook = (entorno.AVISO_WEBHOOK_URL ?? '').trim();
  const resend = {
    clave: (entorno.RESEND_API_KEY ?? '').trim(),
    para: (entorno.AVISO_EMAIL_PARA ?? '').trim(),
    de: (entorno.AVISO_EMAIL_DE ?? '').trim(),
  };

  /** @type {{ nombre: string, mandar: (s: SolicitudAvisada) => Promise<Response> }[]} */
  const canales = [];

  if (webhook) {
    if (!/^https:\/\//i.test(webhook)) {
      registrar('error', 'aviso_config', { canal: 'webhook', motivo: 'AVISO_WEBHOOK_URL debe empezar por https://' });
    } else {
      canales.push({
        nombre: 'webhook',
        mandar: (s) =>
          enviar(webhook, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // "text" es el campo que leen Slack y la mayoría de automatizadores; Discord lee "content".
            body: JSON.stringify({ text: textoAviso(s), content: textoAviso(s).slice(0, 2000), solicitud: s }),
            signal: AbortSignal.timeout(LIMITE_ESPERA_MS),
          }),
      });
    }
  }

  if (resend.clave || resend.para || resend.de) {
    if (!resend.clave || !resend.para || !resend.de) {
      registrar('error', 'aviso_config', { canal: 'email', motivo: 'faltan RESEND_API_KEY, AVISO_EMAIL_PARA o AVISO_EMAIL_DE' });
    } else {
      canales.push({
        nombre: 'email',
        mandar: (s) =>
          enviar('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${resend.clave}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from: resend.de,
              to: resend.para.split(',').map((d) => d.trim()).filter(Boolean),
              reply_to: s.email,
              subject: `Presupuesto · ${TIPOS[s.tipo]} · ${s.nombre}`,
              text: textoAviso(s),
              html: `<h2 style="font-family:sans-serif">Nueva solicitud de presupuesto</h2>
<p style="font-family:sans-serif"><b>${escaparHtml(TIPOS[s.tipo])}</b><br>${escaparHtml(s.nombre)} · <a href="mailto:${escaparHtml(s.email)}">${escaparHtml(s.email)}</a>${s.empresa ? `<br>${escaparHtml(s.empresa)}` : ''}</p>
<p style="font-family:sans-serif;white-space:pre-wrap">${escaparHtml(s.mensaje)}</p>
<p style="font-family:sans-serif;color:#777;font-size:12px">Id ${escaparHtml(s.id)} · responde a este email para contestar directamente.</p>`,
            }),
            signal: AbortSignal.timeout(LIMITE_ESPERA_MS),
          }),
      });
    }
  }

  return {
    /** Canales configurados, para el registro de arranque. */
    canales: canales.map((c) => c.nombre),

    /**
     * Manda el aviso por todos los canales. Nunca lanza: devuelve qué canales fueron bien.
     * @param {SolicitudAvisada} solicitud
     * @returns {Promise<Record<string, boolean>>}
     */
    async avisar(solicitud) {
      /** @type {Record<string, boolean>} */
      const resultado = {};
      await Promise.all(
        canales.map(async (c) => {
          try {
            const res = await c.mandar(solicitud);
            resultado[c.nombre] = res.ok;
            if (!res.ok) registrar('error', 'aviso_fallo', { canal: c.nombre, estado: res.status, id: solicitud.id });
          } catch (error) {
            resultado[c.nombre] = false;
            registrar('error', 'aviso_fallo', { canal: c.nombre, motivo: /** @type {Error} */ (error).name, id: solicitud.id });
          }
        }),
      );
      return resultado;
    },
  };
}

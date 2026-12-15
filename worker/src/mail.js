// Emails con Cloudflare Email Service (binding EMAIL).
//
// Para que funcione hacen falta tres cosas (ver README):
//   1. Plan Workers Paid en Cloudflare.
//   2. Un dominio propio cargado en Cloudflare y dado de alta en Email Sending.
//   3. La variable MAIL_FROM con una dirección de ese dominio, por ejemplo no-responder@casildamarket.com.ar.
// Mientras falte algo, mailReady() da false y la página ofrece las alternativas (link desde el panel).
import { SITE_URL_DEFAULT } from './config.js';

export const mailReady = env => !!(env.EMAIL && env.MAIL_FROM);

export const siteUrl = env => (env.SITE_URL || SITE_URL_DEFAULT).replace(/\/$/, '');

const esc = s =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Arma un email simple: saludo, párrafos, un botón y una nota al pie.
function layout({ name, paragraphs, button, link, footer }) {
  const first = String(name || '').split(' ')[0];
  const text = [
    `Hola${first ? ' ' + first : ''}:`,
    '',
    ...paragraphs.flatMap(p => [p, '']),
    `${button}: ${link}`,
    '',
    footer,
    '',
    'CasildaMarket',
  ].join('\n');
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f6f3ea;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#151515">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border:2px solid #151515;border-radius:14px" cellpadding="0" cellspacing="0"><tr><td style="padding:28px">
    <p style="margin:0 0 18px;font-size:20px;font-weight:bold">Casilda<span style="font-weight:normal">Market</span></p>
    <p style="margin:0 0 14px;font-size:16px">Hola${first ? ' ' + esc(first) : ''}:</p>
    ${paragraphs.map(p => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${esc(p)}</p>`).join('')}
    <p style="margin:22px 0"><a href="${esc(link)}" style="display:inline-block;background:#ffcf33;color:#151515;border:2px solid #151515;border-radius:999px;padding:12px 22px;font-weight:bold;text-decoration:none">${esc(button)}</a></p>
    <p style="margin:0 0 8px;font-size:13px;color:#555;line-height:1.5">Si el botón no funciona, copiá este link en el navegador:<br><span style="word-break:break-all">${esc(link)}</span></p>
    <p style="margin:16px 0 0;font-size:13px;color:#555;line-height:1.5">${esc(footer)}</p>
  </td></tr></table>
  </td></tr></table></body></html>`;
  return { text, html };
}

// Devuelve true si el email salió. Nunca corta la operación que lo pidió.
export async function sendMail(env, to, subject, content) {
  if (!mailReady(env)) return false;
  try {
    await env.EMAIL.send({
      from: { email: env.MAIL_FROM, name: 'CasildaMarket' },
      to,
      subject,
      ...layout(content),
    });
    return true;
  } catch (e) {
    console.error('No se pudo mandar el email', e);
    return false;
  }
}

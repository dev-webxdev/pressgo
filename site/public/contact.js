// Page « Nous écrire ». Le message part directement au site PressGo : il arrive dans l'espace admin (Messages).
// L'app Windows l'envoie à la même adresse, en ligne. S'il ne part pas : e-mail ou copie du message.
import { $, toast, APP, EN, tr } from './common.js';
const CONTACT_API = APP ? 'https://pressgo.webxdev.cloud/contact' : '/contact';
const CONTACT_EMAIL = 'webxdev90@gmail.com';

const TYPE = { bug: 'Bug', idea: 'Idée', question: 'Question', other: 'Autre' };
const t0 = Date.now();
let kind = new URLSearchParams(location.search).get('sujet') || '';

function techInfo() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Autre';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Autre';
  const v = (ua.match(/(?:Edg|Firefox|Chrome|Version)\/(\d+)/) || [])[1] || '?';
  return `${browser} ${v} · ${os} · ${tr('écran', 'screen')} ${screen.width}×${screen.height} · ${tr('langue', 'language')} ${navigator.language}`;
}

function render() {
  document.querySelectorAll('.kind').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.kind === kind)));
  $('#bugHelp').hidden = kind !== 'bug';
  $('#techWrap').hidden = kind !== 'bug';
  $('#techPreview').hidden = kind !== 'bug' || !$('#tech').checked;
  $('#techPreview').textContent = tr('Ce qui sera ajouté : ', 'What will be added: ') + techInfo();
  $('#msg').placeholder = kind === 'bug' ? tr('Ex : J\'ai mis 3 photos d\'iPhone, et la 2e reste bloquée sur « en cours ».', 'e.g. I added 3 iPhone photos, and the 2nd one is stuck on “working”.')
    : kind === 'idea' ? tr('Ex : Ce serait bien de pouvoir recadrer les photos.', 'e.g. It would be nice to crop photos.')
    : tr('Écris ici, avec tes mots.', 'Write here, in your own words.');
}

function message() {
  let b = $('#msg').value.trim();
  if (kind === 'bug' && $('#tech').checked) b += `\n\n— ${tr('Infos techniques', 'Tech info')} —\n${techInfo()}`;
  return b;
}
// sujet de l'e-mail de secours : « [PressGo EN] Bug » pour un message venu des pages anglaises (réponse en anglais)
const subject = () => `[PressGo${EN ? ' EN' : ''}] ${TYPE[kind] || 'Message'}`;

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { toast(tr('La copie n\'a pas marché : sélectionne le texte et fais Ctrl+C.', 'Copying didn’t work: select the text and press Ctrl+C.'), 'err'); }
}
function mailtoHref() {
  const email = $('#email').value.trim();
  const body = message() + (email ? `\n\n${tr('Mon adresse pour la réponse :', 'My email for the reply:')} ${email}` : '');
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject())}&body=${encodeURIComponent(body.slice(0, 1500))}`;
}

async function send() {
  try {
    // formulaire simple (pas de JSON) : l'app Windows peut envoyer sans question préalable du navigateur
    const body = new URLSearchParams({ type: kind || 'other', email: $('#email').value.trim(),
      message: message(), website: $('#hp').value, elapsed: String((Date.now() - t0) / 1000) });
    if (APP) { try { body.set('version', await window.__TAURI__.app.getVersion()); } catch { /* version inconnue */ } }
    const r = await fetch(CONTACT_API, { method: 'POST', headers: { Accept: 'application/json' }, body });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok && j.ok, error: r.status === 429 ? 'rate' : j.error };
  } catch { return { ok: false, error: 'network' }; }
}

$('#kinds').addEventListener('click', (e) => {
  const b = e.target.closest('.kind'); if (!b) return;
  kind = b.dataset.kind; render(); $('#msg').focus();
});
$('#tech').addEventListener('change', render);
$('#mailLink').textContent = CONTACT_EMAIL;

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msgOk = $('#msg').value.trim().length >= 3;
  const email = $('#email').value.trim();
  const emailOk = !email || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  $('#msgErr').hidden = msgOk; $('#emailErr').hidden = emailOk;
  $('#msg').setAttribute('aria-invalid', String(!msgOk));
  $('#email').setAttribute('aria-invalid', String(!emailOk));
  if (!msgOk) { $('#msg').focus(); return; }
  if (!emailOk) { $('#email').focus(); return; }

  const btn = $('#send'); btn.disabled = true; btn.textContent = tr('Envoi en cours…', 'Sending…');
  const r = await send();
  btn.disabled = false; btn.textContent = tr('Envoyer mon message', 'Send my message');
  if (r.ok) { $('#form').hidden = true; $('#fallback').hidden = true; $('#sent').hidden = false; $('#sent').focus(); return; }
  // Le service ne répond pas : on propose l'e-mail ou la copie.
  $('#sendErr').textContent = r.error === 'rate' ? tr('Trop de messages d\'un coup : réessaie dans quelques minutes.', 'Too many messages at once: try again in a few minutes.')
    : tr('Le message n\'est pas parti (connexion ?). Tu peux l\'envoyer par e-mail :', 'The message wasn’t sent (connection?). You can send it by email:');
  $('#mailLink').href = mailtoHref();
  $('#fallback').hidden = false; $('#fallback').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('#again').onclick = () => { $('#form').reset(); kind = ''; render(); $('#sent').hidden = true; $('#form').hidden = false; };
$('#copy').onclick = () => copy(`${subject()}\n\n${message()}`, tr('Message copié. Colle-le dans un e-mail.', 'Message copied. Paste it into an email.'));
$('#copyAddr').onclick = () => copy(CONTACT_EMAIL, tr('Adresse copiée.', 'Address copied.'));

render();

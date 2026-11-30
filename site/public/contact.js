// Page « Nous écrire ». Le message part directement au site PressGo : il arrive dans l'espace admin (Messages).
// L'app Windows l'envoie à la même adresse, en ligne. S'il ne part pas : e-mail ou copie du message.
import { $, toast, APP } from './common.js';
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
  return `${browser} ${v} · ${os} · écran ${screen.width}×${screen.height} · langue ${navigator.language}`;
}

function render() {
  document.querySelectorAll('.kind').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.kind === kind)));
  $('#bugHelp').hidden = kind !== 'bug';
  $('#techWrap').hidden = kind !== 'bug';
  $('#techPreview').hidden = kind !== 'bug' || !$('#tech').checked;
  $('#techPreview').textContent = 'Ce qui sera ajouté : ' + techInfo();
  $('#msg').placeholder = kind === 'bug' ? 'Ex : J\'ai mis 3 photos d\'iPhone, et la 2e reste bloquée sur « en cours ».'
    : kind === 'idea' ? 'Ex : Ce serait bien de pouvoir recadrer les photos.'
    : 'Écris ici, avec tes mots.';
}

function message() {
  let b = $('#msg').value.trim();
  if (kind === 'bug' && $('#tech').checked) b += `\n\n— Infos techniques —\n${techInfo()}`;
  return b;
}
const subject = () => `[PressGo] ${TYPE[kind] || 'Message'}`;

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { toast('La copie n\'a pas marché : sélectionne le texte et fais Ctrl+C.', 'err'); }
}
function mailtoHref() {
  const email = $('#email').value.trim();
  const body = message() + (email ? `\n\nMon adresse pour la réponse : ${email}` : '');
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

  const btn = $('#send'); btn.disabled = true; btn.textContent = 'Envoi en cours…';
  const r = await send();
  btn.disabled = false; btn.textContent = 'Envoyer mon message';
  if (r.ok) { $('#form').hidden = true; $('#fallback').hidden = true; $('#sent').hidden = false; $('#sent').focus(); return; }
  // Le service ne répond pas : on propose l'e-mail ou la copie.
  $('#sendErr').textContent = r.error === 'rate' ? 'Trop de messages d\'un coup : réessaie dans quelques minutes.' : 'Le message n\'est pas parti (connexion ?). Tu peux l\'envoyer par e-mail :';
  $('#mailLink').href = mailtoHref();
  $('#fallback').hidden = false; $('#fallback').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('#again').onclick = () => { $('#form').reset(); kind = ''; render(); $('#sent').hidden = true; $('#form').hidden = false; };
$('#copy').onclick = () => copy(`${subject()}\n\n${message()}`, 'Message copié. Colle-le dans un e-mail.');
$('#copyAddr').onclick = () => copy(CONTACT_EMAIL, 'Adresse copiée.');

render();

/* Caravana Fest: portada, galería y formulario de historias. */
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* Guirnalda y confeti de la portada */
const colors = ['#f45b4b', '#058592', '#f59a1a', '#ff7f9e', '#ffffff'];
const bunt = $('bunt');
const len = bunt.getTotalLength();
let flags = '';
for (let i = 1; i < 20; i++) {
  const p = bunt.getPointAtLength((len * i) / 20);
  flags += `<path d="M${p.x - 13} ${p.y} L${p.x + 13} ${p.y} L${p.x} ${p.y + 26}Z" fill="${colors[i % colors.length]}" stroke="#13213f" stroke-width="1"/>`;
}
$('flags').innerHTML = flags;
const conf = [[90, 120], [180, 80], [260, 140], [350, 100], [420, 60], [470, 130], [740, 150], [770, 70], [230, 200], [130, 170]];
$('confetti').innerHTML = conf.map(([x, y], i) => `<rect x="${x}" y="${y}" width="8" height="14" rx="2" fill="${colors[i % 4]}" transform="rotate(${(i * 37) % 90} ${x} ${y})"/>`).join('');

/* Galería: fotos reales del servidor; mientras no haya, ilustraciones de muestra */
const scenes = [
  { t: 'Caravana de Navidad', e: 'Navidad', svg: '<rect width="400" height="300" fill="#16274a"/><circle cx="330" cy="60" r="30" fill="#fff3c4"/><g fill="#fff"><circle cx="60" cy="40" r="2"/><circle cx="150" cy="70" r="2"/><circle cx="240" cy="30" r="2"/><circle cx="280" cy="110" r="2"/></g><rect y="220" width="400" height="80" fill="#0a1224"/><path d="M120 90 L70 180 h100z M120 130 L60 220 h120z" fill="#2f9e4f"/><path d="M120 70 l5 10 11 1 -8 7 2 11 -10 -5 -10 5 2 -11 -8 -7 11 -1z" fill="#ffcf3a"/><rect x="40" y="220" width="170" height="26" rx="6" fill="#f45b4b"/><circle cx="70" cy="262" r="14" fill="#111"/><circle cx="180" cy="262" r="14" fill="#111"/><rect x="230" y="170" width="120" height="60" rx="8" fill="#f45b4b"/><rect x="282" y="170" width="14" height="60" fill="#ffcf3a"/><rect x="230" y="194" width="120" height="12" fill="#ffcf3a"/><circle cx="260" cy="246" r="14" fill="#111"/><circle cx="330" cy="246" r="14" fill="#111"/>' },
  { t: 'Día del Niño en el colegio', e: 'Día del Niño', svg: '<rect width="400" height="300" fill="#ffd44d"/><path d="M0 200 Q200 140 400 190 V300 H0Z" fill="#ffbd55"/><rect y="230" width="400" height="70" fill="#34405a"/><g stroke="#13213f" stroke-width="2"><line x1="90" y1="120" x2="120" y2="220"/><line x1="150" y1="90" x2="140" y2="220"/><line x1="210" y1="120" x2="160" y2="220"/></g><ellipse cx="90" cy="100" rx="24" ry="28" fill="#ff7f9e"/><ellipse cx="150" cy="70" rx="24" ry="28" fill="#058592"/><ellipse cx="210" cy="100" rx="24" ry="28" fill="#f45b4b"/><path d="M300 40 L340 80 L300 120 L260 80Z" fill="#058592"/><path d="M300 40 L340 80 L300 80Z" fill="#f45b4b"/><path d="M300 120 q-10 20 4 30 q12 10 0 24" fill="none" stroke="#13213f" stroke-width="3"/><rect x="90" y="200" width="160" height="34" rx="10" fill="#058592"/><circle cx="120" cy="248" r="14" fill="#111"/><circle cx="220" cy="248" r="14" fill="#111"/>' },
  { t: 'Halloween en el barrio', e: 'Halloween', svg: '<rect width="400" height="300" fill="#0e1a33"/><circle cx="300" cy="80" r="44" fill="#fff3c4"/><rect y="230" width="400" height="70" fill="#0a1224"/><ellipse cx="190" cy="170" rx="70" ry="54" fill="#f59a1a"/><ellipse cx="190" cy="170" rx="28" ry="54" fill="#ff9d40"/><rect x="184" y="108" width="12" height="16" rx="4" fill="#5d8f2a"/><path d="M160 160 l12-14 12 14z M196 160 l12-14 12 14z" fill="#13213f"/><path d="M156 186 q34 22 68 0 l-10 10 -10-7 -10 9 -10-9 -10 7z" fill="#13213f"/><rect x="100" y="214" width="180" height="30" rx="12" fill="#f45b4b"/><circle cx="135" cy="256" r="14" fill="#111"/><circle cx="245" cy="256" r="14" fill="#111"/>' },
];
function fmtDate(d) {
  const [y, m, day] = String(d).split('-').map(Number);
  if (!y || !m || !day) return '';
  return new Date(y, m - 1, day).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
}
function renderGallery(photos) {
  const real = photos.length > 0;
  $('gal-note').hidden = real;
  $('track').innerHTML = (real
    ? photos.map((p) => `<figure class="slide"><img src="${esc(p.url)}" alt="${esc(p.caption || 'Foto de la caravana de ' + p.event)}" loading="lazy"><figcaption><b>${esc(p.caption || 'Caravana de ' + p.event)}</b><small>${esc(p.event)}${p.date ? ' · ' + esc(fmtDate(p.date)) : ''}</small></figcaption></figure>`)
    : scenes.map((s) => `<figure class="slide"><svg viewBox="0 0 400 300" role="img" aria-label="Ilustración: ${esc(s.t)}">${s.svg}</svg><figcaption><b>${esc(s.t)}</b><small>${esc(s.e)} · ilustración</small></figcaption></figure>`)
  ).join('');
}
renderGallery([]);
fetch('api/fotos').then((r) => (r.ok ? r.json() : [])).then((list) => renderGallery(Array.isArray(list) ? list.filter((p) => typeof p.url === 'string' && p.url.startsWith('fotos/')) : [])).catch(() => {});

function slideBy(dir) {
  const t = $('track');
  const first = t.querySelector('.slide');
  const step = first ? first.getBoundingClientRect().width + 16 : t.clientWidth;
  t.scrollBy({ left: dir * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
$('prev').addEventListener('click', () => slideBy(-1));
$('next').addEventListener('click', () => slideBy(1));
$('track').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') { e.preventDefault(); slideBy(1); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); slideBy(-1); }
});

/* Formulario: el borrador se guarda en este navegador hasta enviarlo */
const form = $('f');
const msg = $('s-msg');
const DRAFT = 'caravana:borrador';
const fieldIds = ['s-name', 's-rel', 's-contact', 's-place', 's-kid', 's-age', 's-school', 's-story', 's-wish'];
try {
  const d = JSON.parse(localStorage.getItem(DRAFT) || '{}');
  for (const id of fieldIds) if (typeof d[id] === 'string' && $(id)) $(id).value = d[id];
} catch {}
form.addEventListener('input', () => {
  try { localStorage.setItem(DRAFT, JSON.stringify(Object.fromEntries(fieldIds.map((id) => [id, $(id).value])))); } catch {}
});

function collect() {
  return {
    nombre: $('s-name').value.trim(),
    relacion: $('s-rel').value,
    contacto: $('s-contact').value.trim(),
    sector: $('s-place').value.trim(),
    nino: $('s-kid').value.trim(),
    edad: $('s-age').value.trim(),
    colegio: $('s-school').value.trim(),
    fiestas: [...form.querySelectorAll('input[name=fiesta]:checked')].map((i) => i.value),
    historia: $('s-story').value.trim(),
    deseo: $('s-wish').value.trim(),
    autorizacion: $('s-ok').checked,
    web: $('s-web').value,
  };
}
function asText(e) {
  return [
    'Historia para Caravana Fest',
    `Quien escribe: ${e.nombre} (${e.relacion})`,
    `Contacto: ${e.contacto}`,
    `Comuna o sector: ${e.sector}`,
    `Niño o niña: ${e.nino}, ${e.edad} años${e.colegio ? ', ' + e.colegio : ''}`,
    `Fiesta: ${e.fiestas.join(', ') || 'sin indicar'}`,
    `Historia: ${e.historia}`,
    e.deseo ? `Le haría ilusión: ${e.deseo}` : '',
  ].filter(Boolean).join('\n');
}
function showMsg(kind, html) {
  msg.innerHTML = `<div class="msg ${kind}">${html}</div>`;
}
form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const e = collect();
  const missing = [];
  if (!e.nombre) missing.push('tu nombre');
  if (!e.contacto) missing.push('cómo contactarte');
  if (!e.sector) missing.push('la comuna o sector');
  if (!e.nino) missing.push('el primer nombre del niño');
  if (!e.edad) missing.push('su edad');
  if (!e.historia) missing.push('su historia');
  if (!e.autorizacion) missing.push('confirmar la autorización de la familia');
  if (missing.length) { showMsg('warn', 'Falta: ' + esc(missing.join(', ')) + '.'); return; }
  const btn = $('s-send');
  btn.disabled = true;
  btn.textContent = 'Enviando…';
  let error = '';
  try {
    const r = await fetch('api/historias', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) });
    if (!r.ok) error = (await r.json().catch(() => ({}))).error || 'No pudimos guardar tu historia.';
  } catch {
    error = 'No hay conexión con el servidor.';
  }
  btn.disabled = false;
  btn.textContent = 'Enviar historia';
  if (!error) {
    showMsg('ok', `¡Gracias! Recibimos la historia de ${esc(e.nino)}. El equipo la leerá y te contactará si podemos llegar con la caravana.`);
    form.reset();
    try { localStorage.removeItem(DRAFT); } catch {}
    return;
  }
  const text = asText(e);
  showMsg('warn', `${esc(error)} Tu historia no se perdió: puedes copiarla y enviarla a los organizadores.<pre id="s-copytext"></pre><button class="btn" type="button" id="s-copy">Copiar historia</button>`);
  $('s-copytext').textContent = text;
  $('s-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); $('s-copy').textContent = 'Copiada'; } catch { $('s-copy').textContent = 'Selecciona el texto y cópialo'; }
  });
});
}

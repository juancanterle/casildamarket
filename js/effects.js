// Animaciones: cinta de actividad, confeti e inclinación de la etiqueta.
import { $, escapeHtml as esc, reduceMotion } from './utils.js';
import { api, on } from './store.js';

const EXAMPLES = [
  'Lucía de Casilda publicó una bicicleta rodado 29',
  'Martín de Chabás vendió un iPhone 13',
  'Sofía de Casilda compró una lámpara de pie',
  'Julián de Arequito publicó una campera de cuero',
  'Camila de Sanford vendió una paleta de pádel',
  'Diego de Los Molinos compró una silla gamer',
];

// Muestra la actividad real; si todavía no hay, muestra ejemplos marcados como tales.
function renderTicker(events) {
  const lines = events.length
    ? events.map(
        a => (a.kind === 'sold' ? 'Se vendió ' : 'Nueva publicación: ') + a.title + (a.loc ? ' en ' + a.loc : ''),
      )
    : ['Actividad de ejemplo', ...EXAMPLES];
  while (lines.length < 6) lines.push(...lines);
  const html = lines.map(t => `<span>${esc(t)}</span>`).join('');
  $('#run').innerHTML = html + html; // duplicado para que la cinta no tenga cortes
}

async function loadActivity() {
  try {
    renderTicker(await api('/activity'));
  } catch {}
}

/* confeti */
const canvas = $('#fx');
const ctx = canvas.getContext('2d');
const COLORS = ['#ffcf33', '#2541e8', '#ff5a3c', '#151515', '#c9f0d4'];
let particles = [];

export function confetti() {
  if (reduceMotion) return;
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const wasIdle = particles.length === 0;
  for (let i = 0; i < 140; i++) {
    particles.push({
      x: innerWidth / 2,
      y: innerHeight * 0.45,
      vx: (Math.random() - 0.5) * 16,
      vy: -(Math.random() * 14 + 4),
      r: Math.random() * 6 + 4,
      color: COLORS[i % COLORS.length],
      angle: Math.random() * 6,
      life: 0,
    });
  }
  if (wasIdle) requestAnimationFrame(frame);
}

function frame() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const p of particles) {
    p.vy += 0.45;
    p.vx *= 0.99;
    p.x += p.vx;
    p.y += p.vy;
    p.angle += 0.2;
    p.life++;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
    ctx.restore();
  }
  particles = particles.filter(p => p.y < canvas.height + 20 && p.life < 200);
  if (particles.length) requestAnimationFrame(frame);
  else ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/* la etiqueta se inclina siguiendo el mouse */
function initTilt() {
  const stage = $('#stage');
  const tag = $('#tag');
  stage.addEventListener('pointermove', e => {
    if (reduceMotion || e.pointerType !== 'mouse') return;
    const box = stage.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    tag.style.transform = `perspective(900px) rotateY(${x * 10}deg) rotateX(${-y * 8}deg)`;
  });
  stage.addEventListener('pointerleave', () => (tag.style.transform = ''));
}

export function initEffects() {
  renderTicker([]);
  initTilt();
  on('refresh', loadActivity);
}

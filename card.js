/* «Вызов»: карточка результата для сторис и мессенджеров (1080×1920).
   Рисуется на холсте прямо в телефоне и отправляется через системное меню «Поделиться».
   Если телефон не умеет делиться картинкой, она скачивается. */
const W = 1080, H = 1920;
const NAVY = '#101a2b', ORANGE = '#ff6a1a', WHITE = '#ffffff', MUTE = '#9fb0c8';

function fit(ctx, text, max, size, weight, family) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${family}`; s -= 4; } while (ctx.measureText(text).width > max && s > 24);
}
function round(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// data: { kicker, title, big, unit, badge, rows: [{ place, name, value, me }], footer, link }
export async function drawCard(data) {
  try { await Promise.all([document.fonts.load('800 120px Unbounded'), document.fonts.load('700 40px Manrope')]); } catch {}
  const UNB = 'Unbounded, Manrope, sans-serif', MAN = 'Manrope, -apple-system, sans-serif';
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  // Фон: тёмно-синий с оранжевым кругом-вспышкой.
  x.fillStyle = NAVY; x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W * 0.85, H * 0.18, 40, W * 0.85, H * 0.18, 760);
  g.addColorStop(0, 'rgba(255,106,26,.55)'); g.addColorStop(1, 'rgba(255,106,26,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // Логотип.
  round(x, 80, 110, 96, 96, 26); x.fillStyle = ORANGE; x.fill();
  x.fillStyle = WHITE; x.font = `800 60px ${MAN}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('⚡', 128, 160);
  x.textAlign = 'left'; x.font = `800 64px ${UNB}`; x.fillText('Вызов', 200, 162);
  // Подзаголовок и заголовок.
  x.textBaseline = 'alphabetic';
  x.fillStyle = MUTE; fit(x, data.kicker || '', W - 160, 46, 700, MAN); x.fillText(data.kicker || '', 80, 390);
  x.fillStyle = WHITE; fit(x, data.title || '', W - 160, 84, 800, UNB); x.fillText(data.title || '', 80, 490);
  // Главное число.
  x.fillStyle = ORANGE; fit(x, String(data.big ?? ''), W - 160, 300, 800, UNB); x.fillText(String(data.big ?? ''), 72, 820);
  x.fillStyle = WHITE; fit(x, data.unit || '', W - 160, 64, 800, MAN); x.fillText(data.unit || '', 80, 910);
  if (data.badge) {
    x.font = `800 48px ${MAN}`; const bw = x.measureText(data.badge).width + 72;
    round(x, 80, 960, bw, 96, 48); x.fillStyle = ORANGE; x.fill();
    x.fillStyle = WHITE; x.textBaseline = 'middle'; x.fillText(data.badge, 116, 1010); x.textBaseline = 'alphabetic';
  }
  // Таблица.
  const rows = (data.rows || []).slice(0, 4);
  let y = 1140;
  for (const r of rows) {
    round(x, 80, y, W - 160, 120, 30); x.fillStyle = r.me ? 'rgba(255,106,26,.28)' : 'rgba(255,255,255,.08)'; x.fill();
    x.fillStyle = r.place === 1 ? ORANGE : MUTE; x.font = `800 52px ${UNB}`; x.textBaseline = 'middle'; x.fillText(String(r.place ?? ''), 120, y + 62);
    x.fillStyle = WHITE; fit(x, r.name, 520, 50, 800, MAN); x.fillText(r.name, 210, y + 62);
    x.textAlign = 'right'; fit(x, r.value, 300, 48, 800, UNB); x.fillText(r.value, W - 120, y + 62); x.textAlign = 'left';
    x.textBaseline = 'alphabetic'; y += 140;
  }
  // Низ: приглашение.
  x.fillStyle = WHITE; fit(x, data.footer || '', W - 160, 52, 800, MAN); x.fillText(data.footer || '', 80, H - 190);
  x.fillStyle = MUTE; fit(x, data.link || '', W - 160, 40, 700, MAN); x.fillText(data.link || '', 80, H - 120);
  return c;
}

export async function shareCard(data, text, url) {
  const canvas = await drawCard(data);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], 'vyzov.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: `${text} ${url}` }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'vyzov.png';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}

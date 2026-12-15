// Panel del dueño: ventas, volumen y comisiones. Solo para la cuenta administradora.
import { $, money, tween } from './utils.js';
import { state, api, on } from './store.js';

const count = n => String(Math.round(n));

async function loadStats() {
  if (!state.user?.admin) return;
  try {
    const s = await api('/stats');
    tween($('#kSales'), s.sales, count);
    tween($('#kVol'), s.volume, money);
    tween($('#kFee'), s.fee, money);
    tween($('#kItems'), s.items, count);
    $('#kUsers').textContent = s.users;
  } catch {}
}

export function initPanel() {
  on('change', () => ($('#ownerPanel').hidden = !state.user?.admin));
  on('refresh', loadStats);
}

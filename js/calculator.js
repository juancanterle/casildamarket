// Calculadora de la etiqueta de precio y tabla de comisiones.
import { $, $$, money, toNumber, tween, formatPriceInput } from './utils.js';
import { FEE } from './config.js';

let payer = 'seller'; // quién paga la comisión: 'seller', 'half' o 'buyer'

export function split(price, mode) {
  const fee = price * FEE;
  if (mode === 'buyer') return { buy: price + fee, sell: price, fee };
  if (mode === 'half') return { buy: price + fee / 2, sell: price - fee / 2, fee };
  return { buy: price, sell: price - fee, fee };
}

function update() {
  const r = split(toNumber($('#cPrice').value), payer);
  tween($('#rBuy'), r.buy, money);
  tween($('#rSel'), r.sell, money);
  tween($('#rFee'), r.fee, money);
  const total = r.buy || 1;
  $('#sSel').style.width = (r.sell / total) * 100 + '%';
  $('#sFee').style.width = (r.fee / total) * 100 + '%';
}

export function initCalculator() {
  $('#cPrice').addEventListener('input', e => {
    formatPriceInput(e.target);
    update();
  });
  $$('.payer button').forEach(button =>
    button.addEventListener('click', () => {
      payer = button.dataset.p;
      $$('.payer button').forEach(x => x.setAttribute('aria-pressed', x === button));
      update();
    }),
  );
  $('#feeRows').innerHTML = [10000, 50000, 150000, 500000, 1000000]
    .map(p => `<tr><td>${money(p)}</td><td>${money(p * (1 - FEE))}</td><td class="c">${money(p * FEE)}</td></tr>`)
    .join('');
  update();
}

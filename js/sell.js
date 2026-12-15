// Publicar un artículo.
import { $, money, formatPriceInput, toNumber, toast } from './utils.js';
import { FEE } from './config.js';
import { CATEGORIES } from './catalog.js';
import { state, api, refresh } from './store.js';
import { openAuth, requireLogin } from './auth.js';
import { highlight, showAll } from './listing.js';

const MAX_IMAGE_SIDE = 720;
let pendingImage = Promise.resolve('');

// Achica la foto en el navegador antes de subirla.
function resizeImage(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve('');
      img.onload = () => {
        const k = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * k);
        canvas.height = Math.round(img.height * k);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function openSell() {
  pendingImage = Promise.resolve('');
  $('#fSell').reset();
  $('#sErr').textContent = '';
  $('#sCalc').textContent = '';
  $('#dSell').showModal();
}

async function submit(e) {
  e.preventDefault();
  const button = $('#sGo');
  if (button.disabled) return;
  const title = $('#sTitle').value.trim();
  const price = toNumber($('#sPrice').value);
  if (title.length < 3) return ($('#sErr').textContent = 'Poné un título.');
  if (!price) return ($('#sErr').textContent = 'Poné un precio.');

  button.disabled = true;
  button.textContent = 'Publicando…';
  $('#sErr').textContent = '';
  try {
    const image = await pendingImage;
    const res = await api('/items', {
      body: {
        title,
        price,
        cat: $('#sCat').value,
        loc: $('#sLoc').value.trim(),
        desc: $('#sDesc').value.trim(),
        image: image || undefined,
      },
    });
    $('#dSell').close();
    showAll();
    highlight(res.id);
    await refresh();
    toast('¡Publicado!');
    $('#explorar').scrollIntoView();
  } catch (err) {
    $('#sErr').textContent = err.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Publicar';
  }
}

export function initSell() {
  $('#sCat').innerHTML = CATEGORIES.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  const open = requireLogin(openSell);
  $('#bSell').addEventListener('click', open);
  $('#bSell2').addEventListener('click', open);
  $('#bSign2').addEventListener('click', () => (state.user ? openSell() : openAuth('sign')));
  $('#sPrice').addEventListener('input', e => {
    const n = formatPriceInput(e.target);
    $('#sCalc').textContent = n ? `Si se vende, recibís ${money(n * (1 - FEE))} (comisión ${money(n * FEE)}).` : '';
  });
  $('#sImg').addEventListener('change', e => {
    const file = e.target.files[0];
    pendingImage = file ? resizeImage(file) : Promise.resolve('');
  });
  $('#fSell').addEventListener('submit', submit);
}

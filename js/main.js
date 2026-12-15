// Punto de entrada: arma cada parte de la página y carga los datos.
import { $$ } from './utils.js';
import { restoreSession, loadFavorites, refresh, emit } from './store.js';
import { initCalculator } from './calculator.js';
import { initListing } from './listing.js';
import { initAuth, handleLinks } from './auth.js';
import { initSell } from './sell.js';
import { initBuy } from './buy.js';
import { initAccount } from './account.js';
import { initEffects } from './effects.js';
import { initReport } from './report.js';
import { initTerms } from './terms.js';

initCalculator();
initEffects();
initAuth();
initListing();
initSell();
initBuy();
initAccount();
initReport();
const termsReady = initTerms();

// Los botones "Cancelar" / "Cerrar" de cualquier ventana.
$$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

await restoreSession();
emit('change');
refresh();
loadFavorites();
termsReady.then(handleLinks); // links de email (#reset=..., #verify=...) después de aceptar los términos

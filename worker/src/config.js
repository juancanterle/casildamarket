// Constantes de la API.
export const FEE = 0.05;
export const CATS = ['tec', 'hog', 'mod', 'dep', 'veh', 'otr'];
export const SESSION_DAYS = 30;
export const MAX_BODY = 700_000;
export const MAX_IMAGE = 500_000; // caracteres base64 (~370 KB)

// Versión vigente de los Términos y la Política de privacidad (la fecha de la última actualización).
// Si se cambia, a todos les vuelve a aparecer el aviso para aceptarlos.
export const TERMS_VERSION = '2026-12-15';

export const RESET_MINUTES = 60; // link de "olvidé mi contraseña" que llega por email
export const ADMIN_RESET_HOURS = 24; // link que genera el dueño desde el panel
export const VERIFY_DAYS = 7; // link para verificar el email

export const SITE_URL_DEFAULT = 'https://casildamarket.vercel.app';

export const now = () => Date.now();
export const newId = () => crypto.randomUUID();

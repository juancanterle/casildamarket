// Constantes de la API.
export const FEE = 0.05;
export const CATS = ['tec', 'hog', 'mod', 'dep', 'veh', 'otr'];
export const SESSION_DAYS = 30;
export const MAX_BODY = 700_000;
export const MAX_IMAGE = 500_000; // caracteres base64 (~370 KB)

export const now = () => Date.now();
export const newId = () => crypto.randomUUID();

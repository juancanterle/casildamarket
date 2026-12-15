// Categorías e íconos de los artículos.

export const ICONS = {
  tec: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/></svg>',
  hog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-7 9 7v10H3z"/><path d="M10 21v-6h4v6"/></svg>',
  mod: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3l-5 4 3 4 2-1v11h8V10l2 1 3-4-5-4c-1 2-2 3-4 3S9 5 8 3z"/></svg>',
  dep: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  veh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-8h5l3 8M10 9l-1-3H7"/></svg>',
  otr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/></svg>',
};

export const HEART =
  '<svg viewBox="0 0 24 24" fill="none" stroke="#151515" stroke-width="2"><path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z"/></svg>';

// [id, nombre, color de fondo de la foto]
export const CATEGORIES = [
  { id: 'tec', name: 'Tecnología', color: '#bcd3ff' },
  { id: 'hog', name: 'Hogar', color: '#ffe08a' },
  { id: 'mod', name: 'Moda', color: '#ffc7bd' },
  { id: 'dep', name: 'Deportes', color: '#c9f0d4' },
  { id: 'veh', name: 'Vehículos', color: '#e3d6ff' },
  { id: 'otr', name: 'Otros', color: '#f1ece0' },
];

export const categoryOf = id => CATEGORIES.find(c => c.id === id) || CATEGORIES.at(-1);

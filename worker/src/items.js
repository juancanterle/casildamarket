// Publicaciones y sus fotos.
import { CATS, MAX_IMAGE, now, newId } from './config.js';
import { fail, readJson } from './http.js';
import { requireUser } from './auth.js';
import { publicName, str } from './validate.js';

export async function listItems(env) {
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.title, i.price, i.cat, i.loc, i.descr, i.image_id, i.status, i.created_at, i.seller_id, u.name AS seller
     FROM items i JOIN users u ON u.id = i.seller_id
     WHERE i.status IN ('active','sold') ORDER BY i.created_at DESC LIMIT 500`,
  ).all();
  return results.map(r => ({
    id: r.id,
    title: r.title,
    price: r.price,
    cat: r.cat,
    loc: r.loc,
    desc: r.descr,
    img: r.image_id ? `/img/${r.image_id}` : '',
    sold: r.status === 'sold',
    seller: publicName(r.seller),
    sellerId: r.seller_id,
    ts: r.created_at,
  }));
}

export async function createItem(req, env) {
  const u = await requireUser(req, env);
  const b = await readJson(req);
  const title = str(b.title, 'el título', 3, 60);
  const price = Math.round(Number(b.price));
  if (!Number.isFinite(price) || price < 1 || price > 10_000_000_000) fail('Poné un precio válido.');
  const cat = CATS.includes(b.cat) ? b.cat : 'otr';
  const loc = typeof b.loc === 'string' ? b.loc.trim().slice(0, 60) : '';
  const desc = typeof b.desc === 'string' ? b.desc.trim().slice(0, 300) : '';
  const stmts = [];
  let imageId = null;
  if (b.image) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.image);
    if (!m) fail('La foto no es válida.');
    if (m[2].length > MAX_IMAGE) fail('La foto es demasiado grande.');
    imageId = newId();
    stmts.push(env.DB.prepare('INSERT INTO images (id, mime, data) VALUES (?, ?, ?)').bind(imageId, m[1], m[2]));
  }
  const itemId = newId();
  stmts.push(
    env.DB.prepare(
      'INSERT INTO items (id, seller_id, title, price, cat, loc, descr, image_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(itemId, u.id, title, price, cat, loc, desc, imageId, now()),
  );
  await env.DB.batch(stmts);
  return { id: itemId };
}

export async function deleteItem(req, env, itemId) {
  const u = await requireUser(req, env);
  const r = await env.DB.prepare(
    "UPDATE items SET status = 'deleted' WHERE id = ? AND seller_id = ? AND status = 'active'",
  )
    .bind(itemId, u.id)
    .run();
  if (!r.meta.changes) fail('No se pudo quitar esa publicación.', 404);
  return { ok: true };
}

export async function image(env, imageId) {
  const r = await env.DB.prepare('SELECT mime, data FROM images WHERE id = ?').bind(imageId).first();
  if (!r) return new Response('No encontrada', { status: 404 });
  const bin = Uint8Array.from(atob(r.data), c => c.charCodeAt(0));
  return new Response(bin, {
    headers: { 'content-type': r.mime, 'cache-control': 'public, max-age=31536000, immutable' },
  });
}

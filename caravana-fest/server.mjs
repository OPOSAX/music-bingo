/**
 * Servidor de Caravana Fest, sin dependencias.
 *
 * - Sirve el sitio (public/).
 * - Recibe las historias del formulario y las guarda en privado (DATA_DIR/historias.json).
 * - Sirve las fotos de la galería (DATA_DIR/fotos).
 * - Panel del equipo (/equipo.html) protegido con ADMIN_PASSWORD: leer historias, marcarlas, subir y quitar fotos.
 *
 * Variables: PORT (3020), DATA_DIR (./data), ADMIN_PASSWORD (obligatoria para el panel).
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

const FIESTAS = ['Navidad', 'Día del Niño', 'Halloween', 'Otra fecha'];
const RELACIONES = ['Mamá, papá o tutor', 'Familiar', 'Profesor o profesora', 'Vecino o vecina', 'Otra'];
const EVENTOS = ['Navidad', 'Día del Niño', 'Halloween', 'Otra fecha'];
const MAX_JSON = 32 * 1024;
const MAX_PHOTO = 10 * 1024 * 1024;
const SESSION_MS = 12 * 60 * 60 * 1000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Detecta el tipo real de una imagen por sus primeros bytes (no se confía en el nombre ni en la cabecera). */
export function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  if (buf.length > 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return '.gif';
  return null;
}

const text = (v, max) => String(v ?? '').trim().slice(0, max);

/** Valida y limpia una historia enviada desde el formulario. Lanza HttpError 400 con lo que falta. */
export function cleanStory(body) {
  const s = {
    nombre: text(body.nombre, 80),
    relacion: RELACIONES.includes(body.relacion) ? body.relacion : 'Otra',
    contacto: text(body.contacto, 120),
    sector: text(body.sector, 80),
    nino: text(body.nino, 40),
    edad: Number.parseInt(body.edad, 10),
    colegio: text(body.colegio, 100),
    fiestas: Array.isArray(body.fiestas) ? body.fiestas.filter((f) => FIESTAS.includes(f)) : [],
    historia: text(body.historia, 3000),
    deseo: text(body.deseo, 200),
  };
  const missing = [];
  if (!s.nombre) missing.push('tu nombre');
  if (!s.contacto) missing.push('cómo contactarte');
  if (!s.sector) missing.push('la comuna o sector');
  if (!s.nino) missing.push('el primer nombre del niño');
  if (!Number.isInteger(s.edad) || s.edad < 3 || s.edad > 18) missing.push('su edad (entre 3 y 18)');
  if (!s.historia) missing.push('su historia');
  if (body.autorizacion !== true) missing.push('confirmar la autorización de la familia');
  if (missing.length) throw new HttpError(400, 'Falta: ' + missing.join(', ') + '.');
  return s;
}

function newId() {
  return Date.now().toString(36) + randomBytes(4).toString('hex');
}

export function createApp({ dataDir, adminPassword = '', publicDir = path.join(here, 'public'), now = () => Date.now() }) {
  const photosDir = path.join(dataDir, 'fotos');
  mkdirSync(photosDir, { recursive: true });
  const files = { historias: path.join(dataDir, 'historias.json'), fotos: path.join(dataDir, 'fotos.json') };
  const load = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []);
  const db = { historias: load(files.historias), fotos: load(files.fotos) };
  let queue = Promise.resolve();
  /** Escritura atómica y en orden: nunca queda un archivo a medio escribir. */
  const persist = (name) => {
    queue = queue.then(async () => {
      const tmp = files[name] + '.tmp';
      await writeFile(tmp, JSON.stringify(db[name], null, 1));
      await rename(tmp, files[name]);
    });
    return queue;
  };

  const sessions = new Map();
  const hits = new Map();
  /** Límite simple por IP y por acción, en memoria. */
  const limited = (key, max, windowMs) => {
    const t = now();
    const list = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
    list.push(t);
    hits.set(key, list);
    return list.length > max;
  };
  const passDigest = createHash('sha256').update(adminPassword).digest();

  const clientIp = (req) => String(req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();

  const readBody = (req, max) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > max) {
          reject(new HttpError(413, 'El envío es demasiado grande.'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  const readJson = async (req) => {
    try {
      return JSON.parse((await readBody(req, MAX_JSON)).toString('utf8') || '{}');
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, 'Datos inválidos.');
    }
  };

  const requireAdmin = (req) => {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const exp = sessions.get(token);
    if (!token || !exp || exp < now()) {
      sessions.delete(token);
      throw new HttpError(401, 'Inicia sesión de nuevo.');
    }
  };

  const send = (res, status, body, headers = {}) => {
    const isBuf = Buffer.isBuffer(body);
    res.writeHead(status, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...(isBuf ? {} : { 'Content-Type': 'application/json; charset=utf-8' }), ...headers });
    res.end(isBuf ? body : JSON.stringify(body));
  };

  const publicPhoto = (p) => ({ id: p.id, url: 'fotos/' + p.file, event: p.event, date: p.date, caption: p.caption });

  async function api(req, res, url) {
    const ip = clientIp(req);
    const parts = url.pathname.split('/').filter(Boolean); // ["api", ...]

    if (req.method === 'GET' && url.pathname === '/api/fotos') {
      return send(res, 200, db.fotos.map(publicPhoto));
    }

    if (req.method === 'POST' && url.pathname === '/api/historias') {
      if (limited('story:' + ip, 5, 60 * 60 * 1000)) throw new HttpError(429, 'Recibimos varias historias desde esta conexión. Intenta de nuevo en una hora.');
      const body = await readJson(req);
      if (body.web) return send(res, 201, { ok: true }); // campo trampa para robots: se ignora en silencio
      const s = cleanStory(body);
      db.historias.push({ id: newId(), fecha: now(), estado: 'nueva', ...s });
      await persist('historias');
      return send(res, 201, { ok: true });
    }

    if (req.method === 'POST' && url.pathname === '/api/login') {
      if (limited('login:' + ip, 10, 15 * 60 * 1000)) throw new HttpError(429, 'Demasiados intentos. Espera 15 minutos.');
      if (!adminPassword) throw new HttpError(503, 'El panel del equipo no está configurado (falta ADMIN_PASSWORD).');
      const body = await readJson(req);
      const given = createHash('sha256').update(String(body.password ?? '')).digest();
      if (!timingSafeEqual(given, passDigest)) throw new HttpError(401, 'Contraseña incorrecta.');
      const token = randomBytes(24).toString('base64url');
      sessions.set(token, now() + SESSION_MS);
      return send(res, 200, { token });
    }

    if (parts[1] !== 'admin') throw new HttpError(404, 'No encontrado.');
    requireAdmin(req);

    if (req.method === 'GET' && url.pathname === '/api/admin/historias') {
      return send(res, 200, [...db.historias].sort((a, b) => b.fecha - a.fecha));
    }
    if (parts[2] === 'historias' && parts[3]) {
      const i = db.historias.findIndex((h) => h.id === parts[3]);
      if (i < 0) throw new HttpError(404, 'Historia no encontrada.');
      if (req.method === 'PATCH') {
        const body = await readJson(req);
        db.historias[i] = { ...db.historias[i], estado: body.estado === 'atendida' ? 'atendida' : 'nueva' };
        await persist('historias');
        return send(res, 200, db.historias[i]);
      }
      if (req.method === 'DELETE') {
        db.historias.splice(i, 1);
        await persist('historias');
        return send(res, 200, { ok: true });
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/fotos') {
      const buf = await readBody(req, MAX_PHOTO);
      const ext = imageType(buf);
      if (!ext) throw new HttpError(415, 'Solo se aceptan fotos JPG, PNG, WEBP o GIF.');
      const id = newId();
      const rawEvent = url.searchParams.get('event');
      const rawDate = url.searchParams.get('date') || '';
      const photo = {
        id,
        file: id + ext,
        event: EVENTOS.includes(rawEvent) ? rawEvent : 'Otra fecha',
        date: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '',
        caption: text(url.searchParams.get('caption'), 140),
        subida: now(),
      };
      await writeFile(path.join(photosDir, photo.file), buf);
      db.fotos.push(photo);
      db.fotos.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.subida - a.subida);
      await persist('fotos');
      return send(res, 201, publicPhoto(photo));
    }
    if (req.method === 'DELETE' && parts[2] === 'fotos' && parts[3]) {
      const i = db.fotos.findIndex((p) => p.id === parts[3]);
      if (i < 0) throw new HttpError(404, 'Foto no encontrada.');
      const [p] = db.fotos.splice(i, 1);
      await persist('fotos');
      await unlink(path.join(photosDir, p.file)).catch(() => undefined);
      return send(res, 200, { ok: true });
    }
    throw new HttpError(404, 'No encontrado.');
  }

  async function serveFile(res, base, rel, cache) {
    const file = path.resolve(base, '.' + path.posix.normalize('/' + rel));
    if (!file.startsWith(path.resolve(base) + path.sep)) throw new HttpError(404, 'No encontrado.');
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw new HttpError(404, 'No encontrado.');
    const type = TYPES[path.extname(file).toLowerCase()];
    if (!type) throw new HttpError(404, 'No encontrado.');
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': type, 'Content-Length': info.size, 'Cache-Control': cache });
    res.end(await readFile(file));
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://local');
      if (url.pathname === '/health') return send(res, 200, { status: 'ok', historias: db.historias.length, fotos: db.fotos.length });
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Método no permitido.');
      if (url.pathname.startsWith('/fotos/')) return await serveFile(res, photosDir, url.pathname.slice('/fotos/'.length), 'public, max-age=86400');
      const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      return await serveFile(res, publicDir, rel, rel.endsWith('.html') ? 'no-cache' : 'public, max-age=3600');
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Error interno.' : err.message });
      else res.end();
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3020;
  const dataDir = path.resolve(process.env.DATA_DIR || path.join(here, 'data'));
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (!adminPassword) console.warn('ADMIN_PASSWORD no está definida: el panel del equipo queda desactivado.');
  createApp({ dataDir, adminPassword }).listen(port, '0.0.0.0', () => console.log(`Caravana Fest en http://0.0.0.0:${port} (datos en ${dataDir})`));
}

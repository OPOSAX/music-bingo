// Pruebas del servidor de Caravana Fest: node --test caravana-fest/test
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createApp, imageType } from '../server.mjs';

let dir;
let server;
let base;
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a60000000049454e44ae426082', 'hex');

const story = (extra = {}) => ({ nombre: 'Ana', relacion: 'Profesor o profesora', contacto: '+56 9 5555 0000', sector: 'Puente Alto', nino: 'Tomás', edad: '8', fiestas: ['Navidad', 'Inventada'], historia: 'Le encantan los autos.', autorizacion: true, ...extra });
const call = async (method, p, { body, token, raw, ip } = {}) => {
  const headers = { Connection: 'close' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (ip) headers['CF-Connecting-IP'] = ip;
  if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
  const r = await fetch(base + p, { method, headers, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, headers: r.headers, data: type.includes('json') ? await r.json() : await r.text() };
};

before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'caravana-'));
  server = createApp({ dataDir: dir, adminPassword: 'secreta-123' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

test('sirve el sitio y sus archivos, con cabeceras de seguridad, sin salir de public/', async () => {
  const home = await call('GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.data, /Caravana Fest/);
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal((await call('GET', '/equipo.html')).status, 200);
  assert.equal((await call('GET', '/logo.png')).status, 200);
  assert.equal((await call('GET', '/../server.mjs')).status, 404);
  assert.equal((await call('GET', '/%2e%2e/server.mjs')).status, 404);
  assert.equal((await call('GET', '/fotos/../historias.json')).status, 404);
});

test('una historia válida se guarda en privado; la incompleta explica qué falta; el robot se ignora', async () => {
  const bad = await call('POST', '/api/historias', { body: story({ historia: '', autorizacion: false }), ip: '10.0.0.1' });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /su historia/);
  assert.match(bad.data.error, /autorización/);
  const ok = await call('POST', '/api/historias', { body: story(), ip: '10.0.0.1' });
  assert.equal(ok.status, 201);
  const bot = await call('POST', '/api/historias', { body: story({ web: 'http://spam' }), ip: '10.0.0.1' });
  assert.equal(bot.status, 201);
  const saved = JSON.parse(readFileSync(path.join(dir, 'historias.json'), 'utf8'));
  assert.equal(saved.length, 1, 'el envío del robot no se guarda');
  assert.equal(saved[0].nino, 'Tomás');
  assert.equal(saved[0].edad, 8);
  assert.deepEqual(saved[0].fiestas, ['Navidad'], 'solo fiestas conocidas');
  assert.equal(saved[0].estado, 'nueva');
  // Nadie sin sesión puede leerlas
  assert.equal((await call('GET', '/api/admin/historias')).status, 401);
  assert.equal((await call('GET', '/api/admin/historias', { token: 'inventado' })).status, 401);
});

test('límite de envíos por conexión', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/historias', { body: story(), ip: '10.0.0.9' })).status, 201);
  assert.equal((await call('POST', '/api/historias', { body: story(), ip: '10.0.0.9' })).status, 429);
});

test('panel del equipo: login, historias, estado, fotos', async () => {
  assert.equal((await call('POST', '/api/login', { body: { password: 'mala' }, ip: '10.0.1.1' })).status, 401);
  const login = await call('POST', '/api/login', { body: { password: 'secreta-123' }, ip: '10.0.1.1' });
  assert.equal(login.status, 200);
  const token = login.data.token;
  const list = await call('GET', '/api/admin/historias', { token });
  assert.equal(list.status, 200);
  assert.ok(list.data.length >= 1);
  const id = list.data[0].id;
  const upd = await call('PATCH', '/api/admin/historias/' + id, { token, body: { estado: 'atendida' } });
  assert.equal(upd.data.estado, 'atendida');

  // Fotos: solo imágenes reales; públicas en la galería
  assert.equal((await call('POST', '/api/admin/fotos?event=Navidad', { token, raw: true, body: Buffer.from('<script>alert(1)</script>') })).status, 415);
  assert.equal((await call('POST', '/api/admin/fotos?event=Navidad', { raw: true, body: PNG })).status, 401, 'sin sesión no se sube');
  const up = await call('POST', '/api/admin/fotos?event=Navidad&date=2026-12-20&caption=Llegada', { token, raw: true, body: PNG });
  assert.equal(up.status, 201);
  const fotos = await call('GET', '/api/fotos');
  assert.equal(fotos.data.length, 1);
  assert.equal(fotos.data[0].caption, 'Llegada');
  const img = await fetch(base + '/' + fotos.data[0].url);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await call('DELETE', '/api/admin/fotos/' + fotos.data[0].id, { token })).status, 200);
  assert.equal((await call('GET', '/api/fotos')).data.length, 0);

  assert.equal((await call('DELETE', '/api/admin/historias/' + id, { token })).status, 200);
});

test('demasiados intentos de contraseña bloquean esa conexión', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await call('POST', '/api/login', { body: { password: 'x' }, ip: '10.0.2.2' });
  assert.equal(last.status, 429);
});

test('imageType reconoce las imágenes por su contenido', () => {
  assert.equal(imageType(PNG), '.png');
  assert.equal(imageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0])), '.jpg');
  assert.equal(imageType(Buffer.from('GIF89a......')), '.gif');
  assert.equal(imageType(Buffer.from('RIFF0000WEBPVP8 ')), '.webp');
  assert.equal(imageType(Buffer.from('hola')), null);
});

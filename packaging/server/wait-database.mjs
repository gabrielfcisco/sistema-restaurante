import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import mariadb from 'mariadb';
const config = JSON.parse((await readFile(join(process.env.RESTAURANTE_DATA_DIR, 'servidor.json'), 'utf8')).replace(/^\uFEFF/, ''));
const u = new URL(config.databaseUrl);
const connection = { host: u.hostname, port: Number(u.port), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1), cachingRsaPublicKey: join(process.env.RESTAURANTE_DATA_DIR, 'mysql/public_key.pem') };
for (let i = 0; i < 30; i++) {
  try { const c = await mariadb.createConnection(connection); await c.query('SELECT 1'); await c.end(); process.exit(0); }
  catch { await new Promise(r => setTimeout(r, 1000)); }
}
throw new Error('Banco da instalação não respondeu.');

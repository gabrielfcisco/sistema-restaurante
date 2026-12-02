import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import mariadb from 'mariadb';
const root = process.env.RESTAURANTE_DATA_DIR;
const config = JSON.parse((await readFile(join(root, 'servidor.json'), 'utf8')).replace(/^\uFEFF/, ''));
if (config.installation !== 'restaurante-grupo9-v1') throw new Error('Instalação inválida.');
const url = new URL(config.migrationUrl);
if (url.hostname !== '127.0.0.1' || url.port !== '33306' || url.pathname !== '/restaurante') throw new Error('Destino de migration não pertence a esta instalação.');
const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--config', 'prisma.config.ts'], { env: { ...process.env, DATABASE_URL: config.migrationUrl }, stdio: 'inherit', windowsHide: true });
if (result.status !== 0) process.exit(result.status || 1);
const appUrl = new URL(config.databaseUrl);
const connection = await mariadb.createConnection({ host: appUrl.hostname, port: Number(appUrl.port), user: decodeURIComponent(appUrl.username), password: decodeURIComponent(appUrl.password), database: appUrl.pathname.slice(1), cachingRsaPublicKey: join(root, 'mysql/public_key.pem') });
try {
  // Primeiro dispositivo usa mesa 1; não inserir cardápio/clientes de demonstração.
  if (process.argv.includes('--initial')) await connection.query('INSERT INTO mesa(numero,status) SELECT 1,\'LIVRE\' WHERE NOT EXISTS (SELECT 1 FROM mesa)');
} finally { await connection.end(); }

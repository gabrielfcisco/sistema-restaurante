// MySQL próprio, iniciado como processo oculto, sem instalar serviço ou tocar na instância de operação.
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import mariadb from 'mariadb';
const stage = resolve('release/servidor');
const root = resolve('.tools/servidor-teste-' + randomBytes(6).toString('hex'));
await mkdir(join(root, 'mysql'), { recursive: true });
await mkdir(join(root, 'assets/cardapio'), { recursive: true });
const probe = createServer().listen(33306, '127.0.0.1'); await once(probe, 'listening'); await new Promise(r => probe.close(r));
const node = join(stage, 'node.exe'), mysqld = join(stage, 'mysql/bin/mysqld.exe');
const password = randomBytes(32).toString('hex');
const base = 'mysql://root:' + password + '@127.0.0.1:33306/';
const ini = join(root, 'my.ini');
await writeFile(ini, '[mysqld]\nbasedir=' + join(stage, 'mysql').replaceAll('\\', '/') + '\ndatadir=' + join(root, 'mysql').replaceAll('\\', '/') + '\nport=33306\nbind-address=127.0.0.1\nmysqlx=0\n');
async function run(exe, args, cwd = stage, env = {}) {
  const p = spawn(exe, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, stdio: 'inherit' });
  const [code] = await once(p, 'exit'); assert.equal(code, 0, 'Processo falhou: ' + args[0]);
}
await run(mysqld, ['--defaults-file=' + ini, '--initialize-insecure', '--console']);
const sql = join(root, 'init.sql');
await writeFile(sql, "ALTER USER 'root'@'localhost' IDENTIFIED BY '" + password + "';\nCREATE DATABASE restaurante;\n" +
  "CREATE USER 'restaurante_app'@'127.0.0.1' IDENTIFIED BY '" + password + "';\n" +
  "CREATE USER 'restaurante_migrate'@'127.0.0.1' IDENTIFIED BY '" + password + "';\n" +
  "GRANT SELECT,INSERT,UPDATE,DELETE ON restaurante.* TO 'restaurante_app'@'127.0.0.1';\n" +
  "GRANT ALL PRIVILEGES ON restaurante.* TO 'restaurante_migrate'@'127.0.0.1';\n");
const mysql = spawn(mysqld, ['--defaults-file=' + ini, '--init-file=' + sql, '--console'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let api;
mysql.stderr.on('data', () => {});
const key = join(root, 'mysql/public_key.pem');
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { const c = await mariadb.createConnection({ host: '127.0.0.1', port: 33306, user: 'root', password, cachingRsaPublicKey: key }); await c.end(); ready = true; break; }
    catch { await new Promise(r => setTimeout(r, 500)); }
  }
  assert.ok(ready, 'MySQL descartável não iniciou.');
  const tcp = createServer().listen(0, '127.0.0.1'); await once(tcp, 'listening'); const port = tcp.address().port; await new Promise(r => tcp.close(r));
  const config = { installation: 'restaurante-grupo9-v1', databaseUrl: base + 'restaurante', migrationUrl: base + 'restaurante', port, recepcaoToken: randomBytes(32).toString('hex'), mesas: { '1': randomBytes(32).toString('hex') } };
  config.databaseUrl = config.databaseUrl.replace('mysql://root:', 'mysql://restaurante_app:');
  config.migrationUrl = config.migrationUrl.replace('mysql://root:', 'mysql://restaurante_migrate:');
  // BOM de Windows PowerShell também deve funcionar.
  await writeFile(join(root, 'servidor.json'), '\uFEFF' + JSON.stringify(config));
  const env = { RESTAURANTE_DATA_DIR: root };
  await run(node, ['wait-database.mjs'], stage, env);
  await run(node, ['migrate.mjs', '--initial'], stage, env);
  // Atualizar novamente não recria mesas nem perde dados.
  await run(node, ['migrate.mjs'], stage, env);
  api = spawn(node, ['launch.mjs'], { cwd: stage, env: { ...process.env, ...env }, windowsHide: true, stdio: 'inherit' });
  const url = 'http://127.0.0.1:' + port + '/api';
  ready = false;
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(url + '/ready')).ok) { ready = true; break; } } catch { /* Aguarda processo próprio. */ }
    await new Promise(r => setTimeout(r, 250));
  }
  assert.ok(ready, 'API distribuída não iniciou.');
  const mesas = await fetch(url + '/mesas', { headers: { Authorization: 'Bearer ' + config.recepcaoToken } });
  assert.equal(mesas.status, 200); assert.equal((await mesas.json()).length, 1);
  assert.equal((await fetch(url + '/acessos/dispositivo', { headers: { Authorization: 'Bearer ' + config.mesas['1'] } })).status, 200);
  if (process.argv.includes('--desktop')) {
    for (const name of ['recepcao', 'administracao', 'caixa', 'cozinha', 'bar']) {
      await run(process.execPath, ['node_modules/electron/cli.js', 'scripts/smoke-distribution.mjs', '--disable-gpu'], resolve('.'), {
        RESTAURANTE_SMOKE: '1', RESTAURANTE_CONFIG: join(root, name + '.json'),
        DISTRIBUTION_PROFILE: name, DISTRIBUTION_API: url, DISTRIBUTION_TOKEN: config.recepcaoToken
      });
    }
  }
  if (process.argv.includes('--suite')) {
    await run(process.execPath, ['node_modules/tsx/dist/cli.mjs', '--test', 'tests/*.test.ts'], resolve('.'), { RUN_MYSQL_TESTS: '1', TEST_DATABASE_URL: base + 'restaurante', TEST_MYSQL_RSA_PUBLIC_KEY: key });
  }
  assert.ok((await readFile(join(root, 'servidor.json'), 'utf8')).includes(config.recepcaoToken));
  console.log('Distribuição: MySQL isolado, migrations/reexecução, API empacotada, readiness e credenciais passaram.');
} finally {
  if (api && api.exitCode === null) { const ended = once(api, 'exit'); api.kill(); await ended; }
  if (mysql.exitCode === null) {
    try { const c = await mariadb.createConnection({ host: '127.0.0.1', port: 33306, user: 'root', password, cachingRsaPublicKey: key }); await c.query('SHUTDOWN'); await c.end(); } catch { mysql.kill(); }
    if (mysql.exitCode === null) await once(mysql, 'exit');
  }
}

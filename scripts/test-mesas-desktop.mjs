import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import mariadb from 'mariadb';

const url = new URL(process.env.TEST_DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Use banco local para os testes.');
const database = 'mesas_desktop_test_' + randomBytes(8).toString('hex');
const connection = await mariadb.createConnection({ host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), multipleStatements: true });
let created = false, server;
try {
  await connection.query('CREATE DATABASE ' + database); created = true; await connection.query('USE ' + database);
  for (const name of (await readdir('apps/api/prisma/migrations', { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort()) await connection.query(await readFile('apps/api/prisma/migrations/' + name + '/migration.sql', 'utf8'));
  await connection.query("INSERT INTO mesa(numero,status) VALUES (1,'LIVRE'),(2,'OCUPADA'),(3,'RESERVADA'),(4,'MANUTENCAO'); INSERT INTO cliente(nome,cpf,telefone) VALUES ('Cliente fictício','12345678909','0000000000'); INSERT INTO comanda(id_cliente,id_mesa,status) VALUES (1,2,'ABERTA')");
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening'); const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  url.pathname = '/' + database;
  const base = 'http://127.0.0.1:' + port + '/api';
  const env = { ...process.env, DATABASE_URL: url.toString(), HOST: '127.0.0.1', PORT: String(port), MESAS_TEST_DATABASE: database, MESAS_TEST_API: base, RECEPCAO_API_TOKEN: 'recepcao-teste-mesas-00000000000000000' };
  server = spawn(process.execPath, ['apps/api/dist/server.js'], { env, stdio: 'inherit', windowsHide: true });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + '/ready')).ok) { ready = true; break; } } catch { /* Aguarda apenas a API descartável. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('API descartável não iniciou.');
  const child = spawn(process.execPath, ['node_modules/electron/cli.js', 'scripts/smoke-mesas.mjs', '--disable-gpu'], { env, stdio: 'inherit', windowsHide: true });
  const [code] = await once(child, 'exit'); if (code !== 0) throw new Error('Teste Electron falhou.');
  const historico = await connection.query('SELECT numero,excluida_em FROM mesa WHERE numero=91');
  if (historico.length !== 1 || !historico[0].excluida_em) throw new Error('Exclusão não preservou a mesa.');
  const mapa = await fetch(base + '/mesas', { headers: { Authorization: 'Bearer ' + env.RECEPCAO_API_TOKEN } });
  if (!mapa.ok || (await mapa.json()).some(m => m.numero === 91)) throw new Error('Recepção não refletiu a exclusão.');
  console.log('Gestão de mesas validada no Electron, MySQL e mapa da recepção.');
} finally {
  if (server && server.exitCode === null) { const exited = once(server, 'exit'); server.kill(); await exited; }
  if (created) await connection.query('DROP DATABASE ' + database);
  await connection.end();
}

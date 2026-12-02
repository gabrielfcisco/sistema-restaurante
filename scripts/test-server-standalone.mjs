// Executa fora do repositório: nenhum workspace pode suprir dependências ausentes.
import { mkdtemp, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const stage = resolve('release/servidor');
const isolated = await mkdtemp(join(tmpdir(), 'restaurante-standalone-'));
for (const name of ['node.exe', 'api', 'node_modules', 'package.json']) {
  await cp(join(stage, name), join(isolated, name), { recursive: true });
}
const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
await new Promise(r => probe.close(r));
const child = spawn(join(isolated, 'node.exe'), ['api/server.js'], {
  cwd: isolated, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '', HOST: '127.0.0.1', PORT: String(port), DATABASE_URL: 'mysql://teste:teste@127.0.0.1:1/isolado' }
});
let output = '';
child.stdout.on('data', data => { output += data; });
child.stderr.on('data', data => { output += data; });
try {
  let healthy = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/api/health');
      if (response.ok && (await response.json()).service === 'restaurante-api') { healthy = true; break; }
    } catch { /* aguarda somente este processo */ }
    await new Promise(r => setTimeout(r, 250));
  }
  assert.ok(healthy, 'Servidor fora do workspace falhou:\n' + output);
  console.log('Servidor independente: iniciou fora do repositório, sem NODE_PATH e respondeu /api/health.');
} finally {
  if (child.exitCode === null) { const ended = once(child, 'exit'); child.kill(); await ended; }
  console.log('Cópia isolada para diagnóstico: ' + isolated);
}

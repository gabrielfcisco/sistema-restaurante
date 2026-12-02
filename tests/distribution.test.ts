import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { enderecoServidor } from '../packages/api-client/src/instalacao';
import { readDesktopConfig } from '../packages/desktop/src/transport.mjs';

test('configuração de distribuição permite rede privada e rejeita endereço inseguro ou ambíguo', () => {
  assert.equal(enderecoServidor('192.168.1.10:3333'), 'http://192.168.1.10:3333/api');
  assert.equal(enderecoServidor('https://restaurante.example/api'), 'https://restaurante.example/api');
  for (const url of ['http://8.8.8.8/api', 'http://192.168.1.10:3333/api?token=segredo', 'https://usuario:senha@localhost/api', 'file:///api', 'http://192.168.1.10/admin']) assert.throws(() => enderecoServidor(url));
});

test('configuração persistida mantém credencial obrigatória na recepção e dispensa nos painéis', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'restaurante-distribuicao-'));
  const path = join(dir, 'config.json');
  try {
    await writeFile(path, JSON.stringify({ apiUrl: 'http://192.168.1.10:3333/api' }));
    assert.equal(await readDesktopConfig(path, 'recepcao'), null);
    assert.equal(await readDesktopConfig(path, 'mesa'), null);
    assert.ok(await readDesktopConfig(path, 'administracao'));
    await writeFile(path, JSON.stringify({ apiUrl: 'http://192.168.1.10:3333/api', token: 'ficticio-0000000000000000000000000000' }));
    assert.ok(await readDesktopConfig(path, 'recepcao'));
    assert.ok(await readDesktopConfig(path, 'mesa'));
  } finally { await rm(path); await rmdir(dir); }
});

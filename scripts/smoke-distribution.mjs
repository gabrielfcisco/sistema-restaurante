import { app, BrowserWindow } from 'electron';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const profile = process.env.DISTRIBUTION_PROFILE;
if (!['recepcao', 'administracao', 'caixa', 'cozinha', 'bar'].includes(profile) || !process.env.RESTAURANTE_CONFIG?.includes('servidor-teste-')) throw new Error('Use o runner de distribuição.');
const main = resolve('apps', profile, 'release/win-unpacked/resources/app.asar/electron/main.mjs');
app.on('window-all-closed', () => {});
const evaluate = (window, expression) => window.webContents.executeJavaScript(expression);
async function wait(window, expression) {
  for (let i = 0; i < 100; i++) { if (await evaluate(window, expression)) return; await new Promise(r => setTimeout(r, 100)); }
  throw new Error('Tela não atingiu estado esperado: ' + await evaluate(window, 'document.body.innerText'));
}
const timeout = setTimeout(() => { console.error('Tempo limite do teste desktop.'); app.exit(1); }, 60000);
app.whenReady().then(async () => {
try {
  await import(pathToFileURL(main).href);
  await app.whenReady();
  for (let i = 0; i < 100 && !BrowserWindow.getAllWindows().length; i++) await new Promise(r => setTimeout(r, 100));
  const window = BrowserWindow.getAllWindows()[0]; assert.ok(window);
  await wait(window, "document.querySelector('dialog[open] input[name=endereco]') !== null");
  assert.equal(await evaluate(window, "typeof window.require"), 'undefined');
  await evaluate(window, `document.querySelector('input[name=endereco]').value=${JSON.stringify(process.env.DISTRIBUTION_API)};`);
  if (profile === 'recepcao') await evaluate(window, `document.querySelector('input[name=token]').value=${JSON.stringify(process.env.DISTRIBUTION_TOKEN)};`);
  await evaluate(window, "document.querySelector('dialog form').requestSubmit()");
  await wait(window, "document.querySelector('#root').innerText.length > 30 && !document.querySelector('dialog[open]')");
  const loaded = {
    recepcao: "document.body.innerText.includes('Mapa de mesas atualizado')",
    administracao: "document.querySelectorAll('tbody tr').length > 0 && !document.body.innerText.includes('Carregando categorias')",
    caixa: "document.body.innerText.includes('Contas atualizadas')",
    cozinha: "document.querySelector('.connection-badge.conectado') !== null",
    bar: "document.querySelector('.connection-badge.conectado') !== null"
  }[profile];
  await wait(window, loaded);
  assert.equal(await evaluate(window, 'document.documentElement.scrollWidth <= window.innerWidth'), true);
  assert.equal((await evaluate(window, 'window.instalacao.ler().then(JSON.stringify)')).includes(process.env.DISTRIBUTION_TOKEN), false);
  await mkdir('.tools/capturas-distribuicao', { recursive: true });
  await writeFile('.tools/capturas-distribuicao/' + profile + '.png', (await window.webContents.capturePage()).toPNG());
  // Reiniciar renderer mantém configuração válida e aplica a mesma URL.
  window.reload();
  await wait(window, "document.querySelector('#root').innerText.length > 30 && !document.querySelector('dialog[open]')");
  await wait(window, loaded);
  assert.equal(await evaluate(window, 'window.restauranteApiUrl'), process.env.DISTRIBUTION_API);
  console.log('Pacote ' + profile + ': carregamento ASAR, configuração, conexão e persistência passaram.');
  for (const w of BrowserWindow.getAllWindows()) w.destroy();
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); }
finally { clearTimeout(timeout); }
});

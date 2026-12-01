import { app, BrowserWindow } from 'electron';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
if (!/^mesas_desktop_test_[a-f0-9]{16}$/.test(process.env.MESAS_TEST_DATABASE ?? '')) throw new Error('Use o runner descartável.');
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 1440, height: 1000, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  const evaluate = async code => {
    const result = await w.webContents.executeJavaScript(`(async()=>{try{return await (${code});}catch(e){return {smokeError:String(e)};}})()`);
    if (result?.smokeError) throw new Error(result.smokeError);
    return result;
  };
  const wait = expression => evaluate(`(async()=>{for(let n=0;n<150;n++){if(${expression})return;await new Promise(r=>setTimeout(r,100));}throw new Error(document.body.innerText);})()`);
  const click = async text => {
    await wait(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim().endsWith(${JSON.stringify(text)})&&!b.disabled)`);
    return evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().endsWith(${JSON.stringify(text)}));b.click();})()`);
  };
  const input = value => evaluate(`(()=>{const e=document.querySelector('#numero-mesa');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const select = numero => evaluate(`document.querySelector('[aria-label^="Mesa ${numero},"]').click()`);
  async function snapshot(name) {
    await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
    await mkdir('../.tmp-mesas-extra', { recursive: true });
    await writeFile('../.tmp-mesas-extra/' + name + '.png', (await w.webContents.capturePage()).toPNG());
  }
  let code = 0;
  try {
    w.webContents.session.webRequest.onBeforeRequest({ urls: ['http://127.0.0.1:3333/api/*'] }, (details, callback) => callback({ redirectURL: process.env.MESAS_TEST_API + details.url.slice('http://127.0.0.1:3333/api'.length) }));
    await w.loadFile(fileURLToPath(new URL('../apps/administracao/dist/index.html', import.meta.url)));
    await wait("!!document.querySelector('.nav-item')"); await click('Mesas'); await wait("document.querySelectorAll('.table-card').length===4");
    await select(2); await wait("document.querySelector('.mesa-edicao').innerText.includes('Finalize os atendimentos')");
    assert.equal(await evaluate("[...document.querySelectorAll('.mesa-acoes button')].every(b=>b.disabled)"), true);
    await snapshot('mesas-ocupada');
    await click('Nova mesa'); await input('90'); await click('Salvar mesa');
    await wait("!!document.querySelector('[aria-label^=\"Mesa 90,\"]')"); await select(90);
    await click('Editar número'); await input('1'); await click('Salvar mesa');
    await wait("document.body.innerText.includes('Este número já pertence')");
    await input('91'); await click('Salvar mesa'); await wait("!!document.querySelector('[aria-label^=\"Mesa 91,\"]')");
    await click('Colocar em manutenção'); await wait("document.querySelector('.mesa-edicao').innerText.includes('Manutenção')");
    await snapshot('mesas-manutencao');
    await click('Retirar da manutenção'); await wait("document.querySelector('.mesa-edicao').innerText.includes('Livre')");
    await click('Excluir mesa'); await click('Cancelar'); assert.equal(await evaluate("!!document.querySelector('[aria-label^=\"Mesa 91,\"]')"), true);
    await click('Excluir mesa'); await click('Confirmar exclusão'); await wait("!document.querySelector('[aria-label^=\"Mesa 91,\"]')");
    w.setContentSize(760, 1000); await snapshot('mesas-760');
    console.log('Electron: cadastro, duplicidade, renumeração, manutenção, bloqueios e exclusão confirmados.');
  } catch (e) { console.error(e); code = 1; }
  finally { w.destroy(); app.exit(code); }
});

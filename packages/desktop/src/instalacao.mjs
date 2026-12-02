import { app, ipcMain } from 'electron';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDesktopConfig } from './transport.mjs';

export function configPath(directory) {
  return process.env.RESTAURANTE_CONFIG ?? (app.isPackaged ? join(app.getPath('userData'), 'config.json') : fileURLToPath(new URL('.desktop-config.json', directory)));
}
export function validarEndereco(value) {
  const u = new URL(value);
  const p = u.hostname.split('.').map(Number);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || p.length === 4 && p.every(n => Number.isInteger(n) && n >= 0 && n <= 255) && (p[0] === 10 || p[0] === 192 && p[1] === 168 || p[0] === 172 && p[1] >= 16 && p[1] <= 31);
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/api' || !(u.protocol === 'https:' || u.protocol === 'http:' && local)) throw new Error('Endereço do servidor inválido.');
  return u.href;
}
export function installConfigBridge(window, profile, directory, trustedUrl) {
  const path = configPath(directory);
  const trusted = e => e.sender === window.webContents && e.senderFrame === window.webContents.mainFrame && trustedUrl(e.senderFrame.url);
  const entrada = async value => {
    const apiUrl = validarEndereco(value.apiUrl);
    const old = await readDesktopConfig(path, profile);
    const token = value.token || (old?.apiUrl === apiUrl ? old.token : undefined);
    if (['recepcao', 'mesa'].includes(profile) && !/^[A-Za-z0-9._~-]{32,}$/.test(token ?? '')) throw new Error('Informe a credencial de instalação fornecida no servidor.');
    return { apiUrl, ...(token ? { token } : {}) };
  };
  for (const name of ['ler', 'salvar', 'testar']) ipcMain.removeHandler('instalacao:' + name);
  ipcMain.handle('instalacao:ler', async e => {
    if (!trusted(e)) throw new Error('Origem inválida.');
    const config = await readDesktopConfig(path, profile);
    return { apiUrl: config?.apiUrl ?? '', configurado: !!config };
  });
  ipcMain.handle('instalacao:testar', async (e, value) => {
    if (!trusted(e)) throw new Error('Origem inválida.');
    const config = await entrada(value);
    try {
      const health = await fetch(config.apiUrl + '/health', { redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!health.ok || (await health.json()).service !== 'restaurante-api') return { ok: false, message: 'O endereço não corresponde ao servidor do restaurante.' };
      const ready = await fetch(config.apiUrl + '/ready', { redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!ready.ok) return { ok: false, message: 'Servidor ligado, mas banco indisponível.' };
      if (config.token) {
        const r = await fetch(config.apiUrl + (profile === 'mesa' ? '/acessos/dispositivo' : '/mesas'), { headers: { Authorization: 'Bearer ' + config.token }, redirect: 'error', signal: AbortSignal.timeout(5000) });
        if (!r.ok) return { ok: false, message: 'Credencial inválida ou dispositivo ainda não configurado no servidor.' };
      }
      return { ok: true, message: 'Servidor e banco conectados.' };
    } catch { return { ok: false, message: 'Servidor inacessível. Confira endereço, rede e firewall.' }; }
  });
  ipcMain.handle('instalacao:salvar', async (e, value) => {
    if (!trusted(e)) throw new Error('Origem inválida.');
    const config = await entrada(value);
    await mkdir(dirname(path), { recursive: true });
    // Não escrever credenciais em logs nem nos arquivos de instalação.
    await writeFile(path + '.tmp', JSON.stringify(config), { mode: 0o600 });
    await rename(path + '.tmp', path);
  });
}
export async function configuredApi(directory, fallback) {
  try { return validarEndereco(JSON.parse(await readFile(configPath(directory), 'utf8')).apiUrl); }
  catch { return fallback; }
}

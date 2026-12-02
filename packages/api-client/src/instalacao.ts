import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ApiRequest, ApiResult } from './index';

type Config = { apiUrl: string; configurado: boolean };
type Entrada = { apiUrl: string; token?: string };
interface Instalacao {
  ler(): Promise<Config>;
  salvar(value: Entrada): Promise<void>;
  testar(value: Entrada): Promise<{ ok: boolean; message: string }>;
}
declare global { interface Window { instalacao?: Instalacao; restauranteApiUrl?: string } }
const nativo = registerPlugin<Instalacao & { request(value: ApiRequest): Promise<ApiResult> }>('Instalacao');
let configurarMesa: (() => Promise<void>) | undefined;

export async function abrirConexaoMesa() {
  if (!configurarMesa) throw new Error('Configuração de conexão disponível somente no aplicativo instalado.');
  await configurarMesa();
}

export function enderecoServidor(value: string): string {
  const u = new URL(value.includes('://') ? value : 'http://' + value);
  if (u.pathname === '/') u.pathname = '/api';
  const p = u.hostname.split('.').map(Number);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || p.length === 4 && p.every(n => Number.isInteger(n) && n >= 0 && n <= 255) && (p[0] === 10 || p[0] === 192 && p[1] === 168 || p[0] === 172 && p[1] >= 16 && p[1] <= 31);
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/api' || !(u.protocol === 'https:' || u.protocol === 'http:' && local)) throw new Error('Informe um endereço HTTPS ou IP da rede local, como http://192.168.1.10:3333/api.');
  return u.href;
}

export async function iniciarAplicativo(perfil: string, render: () => Promise<unknown>, desenvolvimento: boolean) {
  const native = Capacitor.isNativePlatform();
  const port = native ? nativo : window.instalacao;
  if (!port) { await render(); return; }
  if (native && perfil === 'mesa') window.restaurante = { request: value => nativo.request(value), painel: async () => ({ apiUrl: (await nativo.ler()).apiUrl }) };
  const config = await port.ler();
  if (config.apiUrl) window.restauranteApiUrl = config.apiUrl;
  const configurar = async () => {
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'border:0;border-radius:16px;padding:28px;max-width:480px;width:calc(100% - 60px);font:16px system-ui;color:#292524;background:#fffaf3';
    dialog.innerHTML = '<form><h2>Conectar ao servidor</h2><p>Informe o endereço mostrado no painel do servidor.</p><label>Endereço<input name="endereco" required placeholder="http://192.168.1.10:3333/api" /></label>' + (['mesa', 'recepcao'].includes(perfil) ? '<label>Credencial de instalação<input name="token" type="password" autocomplete="off" placeholder="Fornecida pelo painel do servidor" /></label>' : '') + '<p role="status"></p><button type="button" data-testar>Testar conexão</button> <button type="submit">Salvar e abrir</button> <button type="button" data-cancelar>Cancelar</button></form>';
    dialog.querySelectorAll('input').forEach(el => { el.style.cssText = 'display:block;box-sizing:border-box;width:100%;margin:8px 0 18px;padding:12px;border:1px solid #a8a29e;border-radius:8px'; });
    const form = dialog.querySelector('form')!;
    const address = form.elements.namedItem('endereco') as HTMLInputElement;
    address.value = (await port.ler()).apiUrl || 'http://';
    const status = dialog.querySelector('[role=status]')!;
    const buttons = Array.from(dialog.querySelectorAll('button'));
    const executar = async (save: boolean) => {
      buttons.forEach(b => b.disabled = true);
      try {
        const value = { apiUrl: enderecoServidor(address.value.trim()), token: (form.elements.namedItem('token') as HTMLInputElement | null)?.value || undefined };
        status.textContent = 'Verificando servidor…';
        const result = await port.testar(value);
        status.textContent = result.message;
        if (save && result.ok) {
          await port.salvar(value);
          sessionStorage.clear();
          // Reinicia todos os clientes e streams; não leva sessões/rascunhos a outro servidor.
          location.reload();
        }
      } catch (e) { status.textContent = e instanceof Error ? e.message : 'Não foi possível configurar a conexão.'; }
      finally { buttons.forEach(b => b.disabled = false); }
    };
    form.onsubmit = e => { e.preventDefault(); void executar(true); };
    dialog.querySelector<HTMLButtonElement>('[data-testar]')!.onclick = () => void executar(false);
    dialog.querySelector<HTMLButtonElement>('[data-cancelar]')!.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog); dialog.showModal();
  };
  const abrirConfiguracao = async () => {
    if (config.configurado && !confirm('Alterar a conexão reinicia o aplicativo e descarta rascunhos locais. Continuar?')) return;
    await configurar();
  };
  if (perfil === 'mesa') {
    configurarMesa = abrirConfiguracao;
    // No primeiro uso, não deixar a Mesa sem tela nem caminho para configurar.
    if (!config.configurado && !desenvolvimento) await render();
  } else {
    const button = document.createElement('button');
    button.textContent = 'Conexão'; button.title = 'Configurar servidor';
    button.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9999;padding:8px 14px;border-radius:20px;border:1px solid #a8a29e;background:#fff;color:#292524';
    button.onclick = () => { void abrirConfiguracao(); };
    document.body.append(button);
  }
  if (config.configurado || desenvolvimento) await render();
  else await configurar();
}

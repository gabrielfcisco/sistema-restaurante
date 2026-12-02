
import type { HealthResponse, ClienteDto, CriarClienteInput, MesaDto, AbrirAtendimentoInput, AtendimentoDto, SessaoMesaDto, AtendimentoMesaDto, MesaDetalheDto, LiberarMesaDto, ItemFilaDto, SetorOperacional, AlterarStatusItemInput, StatusItemDto, CriarPedidoInput, PedidoConfirmadoDto, ProdutoResumoDto, CategoriaCardapio, PedidosComandaEventoDto, ChamadaDto, ExtratoComandaDto } from '@restaurante/contracts';
import type { CategoriaDto, AlterarCategoriaInput, MesaGarcomDto, ComandaGarcomDto } from '@restaurante/contracts';
import type { AvisosContasDto, ContaResumoDto, ContaCaixaDto, CobrancaDto, CriarProdutoInput, ProdutoGestaoDto, FechamentoDto, FormaPagamento, PagamentoDto, PrecontaDto, TaxaInput } from '@restaurante/contracts';
import type { PagamentoResumoDto, PagamentoDetalheDto, ComandasAbertasDto, RelatorioProdutosDto } from '@restaurante/contracts';
import type { CriarMesaInput, AlterarMesaInput } from '@restaurante/contracts';
export { acompanharContas } from './contas';
export interface ApiRequest { path: string; method: string; body?: unknown; sessionToken?: string; idempotencyKey?: string }
export interface ApiResult { status: number; data?: unknown }
export type ApiTransport = (request: ApiRequest) => Promise<ApiResult>;
export interface AcompanharPedidosCallbacks {
  pedidos: (pedidos: PedidoConfirmadoDto[]) => void;
  conexao?: (status: 'conectando' | 'conectado' | 'reconectando', message?: string) => void;
}
declare global { interface Window { restaurante?: { request: ApiTransport; mesaId?: number; painel?: () => Promise<{ apiUrl: string }> } } }
export class ApiError extends Error {
  constructor(public code: string, message: string, public status = 0) { super(message); }
}
export function createApiClient(baseUrl: string, transport?: ApiTransport) {
  const base = (typeof window !== 'undefined' && window.restauranteApiUrl || baseUrl).replace(/\/$/, '');
  const send = transport ?? (typeof window !== 'undefined' ? window.restaurante?.request : undefined);
  async function request<T>(path: string, method = 'GET', body?: unknown, sessionToken?: string, idempotencyKey?: string): Promise<T> {
    let result: ApiResult;
    try {
      if (send) result = await send({ path, method, body, sessionToken, idempotencyKey });
      else {
        const response = await fetch(base + path, { method,
          headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...(sessionToken ? { Authorization: 'Bearer ' + sessionToken } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(12000) });
        result = { status: response.status, data: response.status === 204 ? undefined : await response.json() };
      }
    } catch { throw new ApiError('SERVIDOR_INDISPONIVEL', 'Servidor indisponível. Verifique a conexão e tente novamente.'); }
    if (result.status < 200 || result.status >= 300) {
      const data = result.data as { error?: { code?: string; message?: string } } | undefined;
      throw new ApiError(data?.error?.code ?? 'RESPOSTA_INVALIDA', data?.error?.message ?? 'Não foi possível concluir a operação.', result.status);
    }
    return result.data as T;
  }
  return {
    imagemUrl: (path: string) => base + '/assets/' + path,
    enviarFoto: async (file: File): Promise<{ imagemPath: string }> => {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Selecione uma foto PNG, JPEG ou WebP de até 5 MB.');
      let r: Response;
      try { r = await fetch(base + '/administracao/imagens', { method: 'POST', headers: { 'Content-Type': file.type }, body: file, signal: AbortSignal.timeout(20000) }); }
      catch { throw new Error('Não foi possível enviar a foto. Verifique a conexão.'); }
      const data = await r.json();
      if (!r.ok) throw new Error(data.error?.message ?? 'Não foi possível enviar a foto.');
      return data;
    },
    alterarProduto: (id: number, input: CriarProdutoInput) => request<ProdutoGestaoDto>('/administracao/produtos/' + id, 'PATCH', input),
    excluirProduto: (id: number) => request<void>('/administracao/produtos/' + id, 'DELETE'),
    excluirCategoria: (id: string) => request<void>('/administracao/categorias/' + encodeURIComponent(id), 'DELETE'),
    pagamentos: (antes?: number) => request<PagamentoResumoDto[]>('/caixa/pagamentos' + (antes ? '?antes=' + antes : '')),
    pagamento: (id: number) => request<PagamentoDetalheDto>('/caixa/pagamentos/' + id),
    produtosGestao: () => request<ProdutoGestaoDto[]>('/administracao/produtos'),
    comandasAbertas: () => request<ComandasAbertasDto>('/administracao/comandas'),
    categoriasRelatorio: () => request<CategoriaDto[]>('/administracao/relatorios/categorias'),
    relatorioProdutos: (inicio: string, fim: string, categoria?: string, setor?: SetorOperacional) => {
      const query = new URLSearchParams({ inicio, fim });
      if (categoria) query.set('categoria', categoria);
      if (setor) query.set('setor', setor);
      return request<RelatorioProdutosDto>('/administracao/relatorios/produtos?' + query.toString());
    },
    criarProduto: (input: CriarProdutoInput) => request<ProdutoGestaoDto>('/administracao/produtos', 'POST', input),
    alterarSetor: (id: number, setor: SetorOperacional) => request<ProdutoGestaoDto>('/administracao/produtos/' + id + '/setor', 'PATCH', { setor }),
    fechamento: (id: number, token: string) => request<FechamentoDto>('/atendimentos/' + id + '/fechamento', 'GET', undefined, token),
    solicitarFechamento: (id: number, token: string, formaPagamento: FormaPagamento) => request<FechamentoDto>('/atendimentos/' + id + '/solicitar-fechamento', 'POST', { formaPagamento }, token),
    contasCaixa: () => request<ContaResumoDto[]>('/caixa/comandas'),
    contaCaixa: (id: number) => request<ContaCaixaDto>('/caixa/comandas/' + id),
    emitirPreconta: (id: number, taxas: TaxaInput[]) => request<PrecontaDto>('/caixa/comandas/' + id + '/preconta', 'POST', { taxas }),
    chamarCobranca: (id: number, idPreconta: number) => request<CobrancaDto>('/caixa/comandas/' + id + '/chamar-garcom', 'POST', { idPreconta }),
    pagar: (id: number, idPreconta: number) => request<PagamentoDto>('/caixa/comandas/' + id + '/pagamento', 'POST', { idPreconta }),
    avisosContas: () => request<AvisosContasDto>('/garcom/contas'),
    concluirCobranca: (id: number) => request<{ idCobranca: number }>('/garcom/cobrancas/' + id + '/status', 'PATCH', { status: 'CONCLUIDA' }),
    categorias: () => request<CategoriaDto[]>('/administracao/categorias'),
    criarCategoria: (nome: string) => request<CategoriaDto>('/administracao/categorias', 'POST', { nome }),
    alterarCategoria: (id: string, input: AlterarCategoriaInput) => request<CategoriaDto>('/administracao/categorias/' + encodeURIComponent(id), 'PATCH', input),
    categoriasDetalhadas: (token: string) => request<CategoriaDto[]>('/cardapio/categorias/detalhes', 'GET', undefined, token),
    itensProntos: () => request<ItemFilaDto[]>('/garcom/itens-prontos'),
    entregarItem: (id: number) => request<StatusItemDto>('/garcom/itens/' + id + '/status', 'PATCH', { statusAtual: 'PRONTO', status: 'ENTREGUE' }),
    buscarMesaGarcom: (numero: number) => request<MesaGarcomDto>('/garcom/mesas?numero=' + numero),
    comandasMesaGarcom: (id: number) => request<MesaGarcomDto>('/garcom/mesas/' + id + '/comandas'),
    comandaGarcom: (id: number) => request<ComandaGarcomDto>('/garcom/comandas/' + id),
    fila: (setor: SetorOperacional) => request<ItemFilaDto[]>('/' + setor.toLowerCase() + '/itens'),
    avancarStatus: (setor: SetorOperacional, idItem: number, input: AlterarStatusItemInput) => request<StatusItemDto>('/' + setor.toLowerCase() + '/itens/' + idItem + '/status', 'PATCH', input),
    mesaDispositivo: () => request<{ idMesa: number; numero: number }>('/acessos/dispositivo'),
    configurarDispositivo: (numero: number, codigoAdmin: string) => request<{ idMesa: number; numero: number }>('/acessos/dispositivo', 'POST', { numero, codigoAdmin }),
    health: () => request<HealthResponse>('/health'),
    buscarCliente: (cpf: string) => request<ClienteDto>('/clientes/busca', 'POST', { cpf }),
    criarCliente: (input: CriarClienteInput) => request<ClienteDto>('/clientes', 'POST', input),
    mesas: () => request<MesaDto[]>('/mesas'),
    mesasGestao: () => request<MesaDto[]>('/administracao/mesas'),
    criarMesa: (input: CriarMesaInput) => request<MesaDto>('/administracao/mesas', 'POST', input),
    alterarMesa: (id: number, input: AlterarMesaInput) => request<MesaDto>('/administracao/mesas/' + id, 'PATCH', input),
    excluirMesa: (id: number) => request<void>('/administracao/mesas/' + id, 'DELETE'),
    detalheMesa: (id: number) => request<MesaDetalheDto>('/mesas/' + id),
    reservar: (id: number) => request<MesaDto>('/mesas/' + id + '/reservar', 'POST'),
    liberar: (id: number) => request<LiberarMesaDto>('/mesas/' + id + '/liberar', 'POST'),
    abrir: (input: AbrirAtendimentoInput, key: string) => request<AtendimentoDto>('/atendimentos', 'POST', input, undefined, key),
    acessar: (codigoCartao: string) => request<SessaoMesaDto>('/acessos/mesa', 'POST', { codigoCartao }),
    sessao: (token: string) => request<AtendimentoMesaDto>('/acessos/mesa', 'GET', undefined, token),
    sair: (token: string) => request<void>('/acessos/mesa', 'DELETE', undefined, token),
    categoriasCardapio: (token: string) => request<CategoriaCardapio[]>('/cardapio/categorias', 'GET', undefined, token),
    produtosCardapio: (token: string, categoria?: CategoriaCardapio) => request<ProdutoResumoDto[]>('/cardapio/produtos' + (categoria ? '?categoria=' + categoria : ''), 'GET', undefined, token),
    detalheProduto: (token: string, idProduto: number) => request<ProdutoResumoDto>('/cardapio/produtos/' + idProduto, 'GET', undefined, token),
    confirmarPedido: (idComanda: number, input: CriarPedidoInput, token: string, key: string) => request<PedidoConfirmadoDto>('/atendimentos/' + idComanda + '/pedidos', 'POST', input, token, key),
    pedidosComanda: (idComanda: number, token: string) => request<PedidoConfirmadoDto[]>('/atendimentos/' + idComanda + '/pedidos', 'GET', undefined, token),
    extratoComanda: (idComanda: number, token: string) => request<ExtratoComandaDto>('/atendimentos/' + idComanda + '/extrato', 'GET', undefined, token),
    chamarGarcom: (idComanda: number, token: string) => request<ChamadaDto>('/atendimentos/' + idComanda + '/chamados', 'POST', {}, token),
    chamados: () => request<ChamadaDto[]>('/garcom/chamados'),
    concluirChamada: (idChamada: number) => request<ChamadaDto>('/garcom/chamados/' + idChamada + '/status', 'PATCH', { status: 'CONCLUIDA' }),
    acompanharChamados(callback: (chamados: ChamadaDto[]) => void, onError?: (message: string) => void) {
      let stopped = false;
      let controller: AbortController | undefined;
      let retry: ReturnType<typeof setTimeout> | undefined;
      const connect = async () => {
        if (stopped) return;
        try {
          callback(await request<ChamadaDto[]>('/garcom/chamados'));
          controller = new AbortController();
          const response = await fetch(base + '/garcom/eventos', { headers: { Accept: 'text/event-stream' }, signal: controller.signal });
          if (!response.ok || !response.body) throw new Error('stream indisponível');
          const reader = response.body.getReader(), decoder = new TextDecoder();
          let buffer = '';
          while (!stopped) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let boundary: number;
            while ((boundary = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
              const data = frame.split('\n').find(line => line.startsWith('data: '));
              if (frame.includes('event: chamados') && data) {
                try { callback((JSON.parse(data.slice(6)) as { chamados: ChamadaDto[] }).chamados); } catch { /* frame inválido */ }
              }
            }
          }
        } catch (error) {
          if (!stopped) onError?.(error instanceof Error ? error.message : 'Não foi possível atualizar os chamados.');
        }
        if (!stopped) retry = setTimeout(() => void connect(), 3000);
      };
      void connect();
      return () => { stopped = true; controller?.abort(); clearTimeout(retry); };
    },
    acompanharPedidosComanda: (idComanda: number, token: string, callbacks: AcompanharPedidosCallbacks) => {
      let stopped = false, revision = 0;
      let abortController: AbortController | undefined;
      let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
      const notifyConexao = (status: 'conectando' | 'conectado' | 'reconectando', message?: string) => {
        if (!stopped) callbacks.conexao?.(status, message);
      };
      const loadSnapshot = async () => {
        const current = ++revision;
        try {
          const lista = await request<PedidoConfirmadoDto[]>('/atendimentos/' + idComanda + '/pedidos', 'GET', undefined, token);
          if (!stopped && current === revision && Array.isArray(lista)) {
            callbacks.pedidos(lista);
            notifyConexao('conectado');
          }
        } catch (e) {
          if (!stopped && current === revision) {
            notifyConexao('reconectando', e instanceof Error ? e.message : 'Conexão interrompida. Tentando reconectar…');
          }
        }
      };
      const scheduleReconnect = (delayMs = 3000) => {
        if (stopped) return;
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => { if (!stopped) void connectStream(); }, delayMs);
      };
      const connectStream = async () => {
        if (stopped) return;
        abortController?.abort();
        const controller = new AbortController();
        abortController = controller;
        void loadSnapshot();
        try {
          const config = typeof window !== 'undefined' ? await window.restaurante?.painel?.() : undefined;
          if (stopped) return;
          const response = await fetch((config?.apiUrl ?? base) + '/atendimentos/' + idComanda + '/eventos', {
            method: 'GET',
            headers: { Accept: 'text/event-stream', Authorization: 'Bearer ' + token },
            signal: controller.signal
          });
          if (!response.ok || !response.body) {
            notifyConexao('reconectando', 'Conexão interrompida. Tentando reconectar…');
            scheduleReconnect(3000);
            return;
          }
          notifyConexao('conectado');
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!stopped) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let boundary: number;
            while ((boundary = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              if (frame.includes('event: pedidos')) {
                const dataLine = frame.split('\n').find(l => l.startsWith('data: '));
                if (dataLine) {
                  try {
                    const parsed = JSON.parse(dataLine.slice(6)) as PedidosComandaEventoDto;
                    if (Array.isArray(parsed.pedidos)) {
                      revision++;
                      if (!stopped) {
                        callbacks.pedidos(parsed.pedidos);
                        notifyConexao('conectado');
                      }
                    }
                  } catch { /* ignora frame inválido */ }
                }
              } else if (frame.includes('event: indisponivel')) {
                revision++;
                notifyConexao('reconectando', 'Acompanhamento indisponível. Aguardando o servidor…');
              }
            }
          }
          if (!stopped) {
            notifyConexao('reconectando', 'Conexão interrompida. Tentando reconectar…');
            scheduleReconnect(3000);
          }
        } catch {
          if (!stopped) {
            notifyConexao('reconectando', 'Conexão interrompida. Tentando reconectar…');
            scheduleReconnect(3000);
          }
        }
      };
      notifyConexao('conectando');
      void connectStream();
      return () => {
        stopped = true;
        revision++;
        clearTimeout(reconnectTimer);
        abortController?.abort();
      };
    }
  };
}

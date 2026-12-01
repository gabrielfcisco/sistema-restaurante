export interface HealthResponse { status: 'ok'; service: 'restaurante-api' }
export type FormaPagamento = 'DINHEIRO' | 'PIX' | 'DEBITO' | 'CREDITO';
export const FORMAS_PAGAMENTO: Record<FormaPagamento, string> = { DINHEIRO: 'Dinheiro', PIX: 'Pix', DEBITO: 'Débito', CREDITO: 'Crédito' };
export interface CriarProdutoInput { nome: string; descricao: string | null; preco: number; categoria: string; setor: SetorOperacional; ativo: boolean; imagemPath?: string | null }
export interface ProdutoGestaoDto extends CriarProdutoInput { idProduto: number; nomeCategoria: string; categoriaAtiva: boolean }
export interface ComandaAbertaDto { idComanda: number; numeroMesa: number; dataAbertura: string; status: StatusComanda; totalParcial: number }
export interface ComandasAbertasDto { comandas: ComandaAbertaDto[]; totalComandas: number; mesasOcupadas: number; totalParcial: number }
export interface DesempenhoProdutoDto { idProduto: number; nomeProduto: string; categoria: string | null; nomeCategoria: string | null; setor: SetorOperacional | null; quantidadeVendida: number; totalConsumo: number }
export interface RelatorioProdutosDto { inicio: string; fim: string; totalQuantidade: number; totalConsumo: number; produtos: DesempenhoProdutoDto[] }
export interface FechamentoDto { idComanda: number; status: StatusComanda; formaPagamento: FormaPagamento | null; solicitadoEm: string | null }
export interface TaxaInput { nome: string; tipo: 'PERCENTUAL' | 'FIXA'; valor: number }
export interface ContaResumoDto { idComanda: number; numeroMesa: number; nomeCliente: string; formaPagamento: FormaPagamento | null; solicitadoEm: string | null }
export interface DocumentoContaDto extends ContaResumoDto { itens: ExtratoComandaDto['itens']; subtotal: number; taxas: (TaxaInput & { total: number })[]; total: number }
export interface PrecontaDto extends DocumentoContaDto { idPreconta: number; criadaEm: string }
export interface ContaCaixaDto extends DocumentoContaDto { todosEntregues: boolean; preconta: PrecontaDto | null }
export interface CobrancaDto { idCobranca: number; idPreconta: number; idComanda: number; numeroMesa: number; criadaEm: string; concluidaEm: string | null }
export interface AvisosContasDto { solicitacoes: Omit<ContaResumoDto, 'nomeCliente'>[]; cobrancas: CobrancaDto[] }
export interface PagamentoDto { idPagamento: number; idComanda: number; idPreconta: number; forma: FormaPagamento; valor: number; pagoEm: string; mesaLiberada: boolean }
export interface PagamentoResumoDto extends Omit<PagamentoDto, 'mesaLiberada'> { numeroMesa: number; nomeCliente: string }
export interface PagamentoDetalheDto extends PagamentoResumoDto { preconta: PrecontaDto }
export interface ApiErrorResponse { error: { code: string; message: string } }
export type StatusMesa = 'LIVRE' | 'OCUPADA' | 'RESERVADA' | 'MANUTENCAO';
export interface CriarMesaInput { numero: number }
export type AlterarMesaInput = { numero: number } | { manutencao: boolean };
export type StatusComanda = 'ABERTA' | 'EM_CONSUMO' | 'CONTA_SOLICITADA' | 'PAGA' | 'FECHADA';
// null somente para cadastros anteriores à inclusão do telefone.
export interface ClienteDto { idCliente: number; nome: string; cpf: string; telefone: string | null }
export interface CriarClienteInput { nome: string; cpf: string; telefone: string }
export interface MesaDto { idMesa: number; numero: number; status: StatusMesa; comandasAtivas: number }
export interface AtendimentoResumoDto { idComanda: number; nomeCliente: string; cpfMascarado: string; codigoCartao: string | null }
export interface MesaDetalheDto extends MesaDto { atendimentos: AtendimentoResumoDto[] }
export interface AbrirAtendimentoInput { idCliente: number; idMesa: number; codigoCartao: string; confirmarMesaOcupada?: boolean }
export interface AtendimentoDto {
  idComanda: number; idCliente: number; idMesa: number; idCartao: number | null;
  codigoCartao: string | null; status: StatusComanda; dataAbertura: string;
}
// A mesa é determinada pela credencial do dispositivo, não pelo corpo da requisição.
export interface ValidarAcessoInput { codigoCartao: string }
export interface SessaoMesaDto {
  token: string; expiraEm: string; idComanda: number; codigoCartao: string;
  idMesa: number; numeroMesa: number; nomeCliente: string;
}
export interface LiberarMesaDto { idMesa: number; status: 'LIVRE'; comandasEncerradas: number }
export type AtendimentoMesaDto = Omit<SessaoMesaDto, 'token'>;
export function normalizarCpf(value: string) { return value.replace(/\D/g, ''); }
export function cpfValido(value: string) {
  if (!/^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(value)) return false;
  const cpf = normalizarCpf(value);
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  for (const length of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
    if ((sum * 10) % 11 % 10 !== Number(cpf[length])) return false;
  }
  return true;
}
export function mascararCpf(cpf: string) { return '***.***.' + cpf.slice(6, 9) + '-' + cpf.slice(9); }

export type SetorOperacional = 'COZINHA' | 'BAR';
export const STATUS_PREPARO = ['RECEBIDO', 'EM_PREPARO', 'PRONTO', 'ENTREGUE'] as const;
export type StatusPreparo = typeof STATUS_PREPARO[number];
export type StatusFila = Exclude<StatusPreparo, 'ENTREGUE'>;
export function etapasVizinhas(origem: StatusFila, destino: StatusPreparo) {
  return destino !== 'ENTREGUE' && Math.abs(STATUS_PREPARO.indexOf(destino) - STATUS_PREPARO.indexOf(origem)) === 1;
}
export interface ItemFilaDto {
  idItem: number; idPedido: number; idComanda: number; idMesa: number; numeroMesa: number;
  nomeProduto: string; quantidade: number; observacao: string | null; setor: SetorOperacional;
  status: StatusFila; dataHora: string;
}
export interface AlterarStatusItemInput { statusAtual: StatusFila; status: StatusPreparo }
export interface StatusItemDto { idItem: number; status: StatusPreparo; statusPedido: StatusPreparo }
export interface FilaEventoDto { itens: ItemFilaDto[] }
export interface PedidosComandaEventoDto { pedidos: PedidoConfirmadoDto[] }
export type StatusChamada = 'PENDENTE' | 'CONCLUIDA' | 'CANCELADA';
export interface ChamadaDto { idChamada: number; idMesa: number; numeroMesa: number; status: StatusChamada; criadaEm: string }
export interface ExtratoComandaDto { idComanda: number; itens: Array<{ idItem: number; idPedido: number; nomeProduto: string; quantidade: number; precoUnitario: number; subtotal: number; status: StatusPreparo }>; total: number }
export interface ChamadosEventoDto { chamados: ChamadaDto[] }

export type CategoriaCardapio = string;
export interface CategoriaDto { idCategoria: string; nome: string; ativo: boolean }
export interface AlterarCategoriaInput { nome?: string; ativo?: boolean }
export interface ComandaGarcomResumoDto { idComanda: number; status: StatusComanda; dataAbertura: string }
export interface MesaGarcomDto { idMesa: number; numeroMesa: number; comandas: ComandaGarcomResumoDto[] }
export interface ComandaGarcomDto extends ComandaGarcomResumoDto { idMesa: number; numeroMesa: number; pedidos: PedidoConfirmadoDto[]; total: number }
export interface ProdutoResumoDto {
  imagemPath?: string | null;
  idProduto: number;
  nome: string;
  descricao: string | null;
  preco: number;
  categoria: CategoriaCardapio;
  nomeCategoria?: string;
  setor: SetorOperacional;
  disponivel: boolean;
}
export interface ItemCarrinhoDto {
  idProduto: number;
  nome: string;
  precoUnitario: number;
  quantidade: number;
  setor: SetorOperacional;
  observacao?: string | null;
}
export interface CriarItemPedidoInput {
  idProduto: number;
  quantidade: number;
  observacao?: string | null;
}
export interface CriarPedidoInput {
  itens: CriarItemPedidoInput[];
}
export interface ItemPedidoConfirmadoDto {
  idItem: number;
  idProduto: number;
  nomeProduto: string;
  quantidade: number;
  precoUnitario: number;
  subtotal: number;
  observacao: string | null;
  setor: SetorOperacional;
  status: StatusPreparo;
}
export interface PedidoConfirmadoDto {
  idPedido: number;
  idComanda: number;
  idMesa: number;
  numeroMesa: number;
  status: StatusPreparo;
  dataHora: string;
  total: number;
  itens: ItemPedidoConfirmadoDto[];
}

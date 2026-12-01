import { createHash, randomBytes } from 'node:crypto';
import type { AbrirAtendimentoInput, AtendimentoDto, ClienteDto, CriarClienteInput, MesaDetalheDto, MesaDto, SessaoMesaDto, LiberarMesaDto, AtendimentoMesaDto, CriarPedidoInput, PedidoConfirmadoDto, ProdutoResumoDto, CategoriaCardapio, StatusPreparo, ChamadaDto, ExtratoComandaDto } from '@restaurante/contracts';
import type { PrismaClient, Prisma, Comanda, Cartao, Produto, Categoria } from '../generated/prisma/client';
import { ErroApi, exigir, telefone } from './validacao';
import { statusAgregado, statusPreparo } from './operacao/service';

const ativos = ['ABERTA', 'EM_CONSUMO', 'CONTA_SOLICITADA'] as const;
const comandasAceitamPedido = ['ABERTA', 'EM_CONSUMO'] as const;
const filtroAtivo = { status: { in: [...ativos] } };
export const hash = (text: string) => createHash('sha256').update(text).digest('hex');
function atendimento(c: Comanda & { cartao: Cartao | null }): AtendimentoDto {
  return { idComanda: c.idComanda, idCliente: c.idCliente, idMesa: c.idMesa, idCartao: c.idCartao,
    codigoCartao: c.cartao?.codigo ?? null, status: c.status, dataAbertura: c.dataAbertura.toISOString() };
}
function produtoResumo(p: Produto & { grupo: Categoria }): ProdutoResumoDto {
  return {
    idProduto: p.idProduto, nome: p.nome, descricao: p.descricao, preco: Number(p.preco),
    categoria: p.categoria, nomeCategoria: p.grupo.nome, setor: p.setor, imagemPath: p.imagemPath, disponivel: p.ativo && !p.excluidoEm && p.grupo.ativo
  };
}
export interface SprintService {
  categoriasDetalhadas(token: string): Promise<import('@restaurante/contracts').CategoriaDto[]>;
  mesaDispositivo(token: string, idMesaInicial: number): Promise<{ idMesa: number; numero: number }>;
  configurarDispositivo(token: string, numero: number): Promise<{ idMesa: number; numero: number }>;
  buscarCliente(cpf: string): Promise<ClienteDto>;
  criarCliente(input: CriarClienteInput): Promise<ClienteDto>;
  listarMesas(): Promise<MesaDto[]>;
  detalheMesa(idMesa: number): Promise<MesaDetalheDto>;
  abrir(input: AbrirAtendimentoInput, key: string): Promise<{ dto: AtendimentoDto; replay: boolean }>;
  reservar(idMesa: number): Promise<MesaDto>;
  liberar(idMesa: number): Promise<LiberarMesaDto>;
  acessar(codigo: string, idMesa: number): Promise<SessaoMesaDto>;
  sessao(token: string): Promise<AtendimentoMesaDto>;
  sair(token: string): Promise<void>;
  categoriasCardapio(token: string): Promise<CategoriaCardapio[]>;
  produtosCardapio(token: string, categoria?: CategoriaCardapio): Promise<ProdutoResumoDto[]>;
  detalheProduto(token: string, idProduto: number): Promise<ProdutoResumoDto>;
  confirmarPedido(idComanda: number, input: CriarPedidoInput, token: string, key: string): Promise<{ dto: PedidoConfirmadoDto; replay: boolean }>;
  listarPedidosComanda(idComanda: number, token: string): Promise<PedidoConfirmadoDto[]>;
  listarPedidosComandaInterno?(idComanda: number): Promise<PedidoConfirmadoDto[]>;
  criarChamada(idComanda: number, token: string): Promise<ChamadaDto>;
  listarChamados(): Promise<ChamadaDto[]>;
  concluirChamada(idChamada: number): Promise<ChamadaDto>;
  extratoComanda(idComanda: number, token: string): Promise<ExtratoComandaDto>;
}
export function erroBanco(error: unknown): Error {
  if (error instanceof ErroApi) return error;
  const code = (error as { code?: string })?.code;
  if (code === 'P2002') return new ErroApi(409, 'CONFLITO', 'Já existe um registro ou vínculo com estes dados.');
  if (code === 'P2003') return new ErroApi(409, 'VINCULO_INVALIDO', 'O vínculo informado não está disponível.');
  if (code === 'P2025') return new ErroApi(404, 'NAO_ENCONTRADO', 'Registro não encontrado.');
  if (['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2034', 'P2028'].includes(code ?? ''))
    return new ErroApi(503, 'BANCO_INDISPONIVEL', 'Não foi possível concluir a operação. Tente novamente.');
  return error instanceof Error ? error : new Error('Erro interno.');
}
export class PrismaSprintService implements SprintService {
  private pedidosIdempotentes = new Map<string, { fingerprint: string; idPedido: number; idComanda: number }>();
  constructor(private db: () => PrismaClient, private sessionSeconds = 28800) {}

  async mesaDispositivo(token: string, idMesaInicial: number) {
    const vinculo = await this.db().dispositivoMesa.findUnique({ where: { tokenHash: hash(token) }, include: { mesa: true } });
    const mesa = vinculo?.mesa ?? await this.db().mesa.findUnique({ where: { idMesa: idMesaInicial } });
    exigir(mesa && !mesa.excluidaEm, 404, 'MESA_INEXISTENTE', 'Mesa não encontrada.');
    return { idMesa: mesa.idMesa, numero: mesa.numero };
  }

  async configurarDispositivo(token: string, numero: number) {
    const mesa = await this.db().mesa.findUnique({ where: { numero } });
    exigir(mesa && !mesa.excluidaEm, 404, 'MESA_INEXISTENTE', 'Não existe mesa com este número.');
    await this.db().dispositivoMesa.upsert({ where: { tokenHash: hash(token) },
      create: { tokenHash: hash(token), idMesa: mesa.idMesa }, update: { idMesa: mesa.idMesa } });
    return { idMesa: mesa.idMesa, numero: mesa.numero };
  }

  private async transacao<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try { return await this.db().$transaction(run, { isolationLevel: 'ReadCommitted' }); }
      catch (error) {
        // Reexecuta toda a transação após colisão de criação de cartão/chave ou deadlock.
        if (attempt < 2 && ['P2002', 'P2034'].includes((error as { code?: string }).code ?? '')) continue;
        throw erroBanco(error);
      }
    }
  }
  private async bloquearMesa(tx: Prisma.TransactionClient, idMesa: number) {
    const rows = await tx.$queryRaw<{ id_mesa: number }[]>`SELECT id_mesa FROM mesa WHERE id_mesa = ${idMesa} FOR UPDATE`;
    exigir(rows.length, 404, 'MESA_INEXISTENTE', 'Mesa não encontrada.');
    const mesa = await tx.mesa.findUniqueOrThrow({ where: { idMesa } });
    exigir(!mesa.excluidaEm, 404, 'MESA_INEXISTENTE', 'Mesa não encontrada.');
    return mesa;
  }
  async buscarCliente(cpf: string) {
    const cliente = await this.db().cliente.findUnique({ where: { cpf } });
    exigir(cliente, 404, 'CLIENTE_INEXISTENTE', 'Cliente não encontrado.');
    return cliente;
  }
  async criarCliente(input: CriarClienteInput) {
    const data = { ...input, telefone: telefone(input.telefone) };
    try { return await this.db().cliente.create({ data }); }
    catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ErroApi(409, 'CPF_DUPLICADO', 'CPF já cadastrado.');
      throw error;
    }
  }
  async listarMesas(): Promise<MesaDto[]> {
    const mesas = await this.db().mesa.findMany({ where: { excluidaEm: null }, orderBy: { numero: 'asc' }, include: { _count: { select: { comandas: { where: filtroAtivo } } } } });
    return mesas.map(mesa => ({ idMesa: mesa.idMesa, numero: mesa.numero, status: mesa.status, comandasAtivas: mesa._count.comandas }));
  }
  async detalheMesa(idMesa: number): Promise<MesaDetalheDto> {
    const mesa = await this.db().mesa.findUnique({ where: { idMesa }, include: {
      comandas: { where: filtroAtivo, orderBy: { idComanda: 'asc' }, include: { cliente: true, cartao: true } }
    } });
    exigir(mesa && !mesa.excluidaEm, 404, 'MESA_INEXISTENTE', 'Mesa não encontrada.');
    return { idMesa, numero: mesa.numero, status: mesa.status, comandasAtivas: mesa.comandas.length,
      atendimentos: mesa.comandas.map(c => ({ idComanda: c.idComanda, nomeCliente: c.cliente.nome,
        cpfMascarado: `***.${c.cliente.cpf.slice(3, 6)}.${c.cliente.cpf.slice(6, 9)}-**`, codigoCartao: c.cartao?.codigo ?? null })) };
  }
  async abrir(input: AbrirAtendimentoInput, key: string) {
    const fingerprint = hash(JSON.stringify([input.idCliente, input.idMesa, input.codigoCartao, input.confirmarMesaOcupada === true]));
    return this.transacao(async tx => {
      const mesa = await this.bloquearMesa(tx, input.idMesa);
      const anterior = await tx.comanda.findUnique({ where: { chaveAbertura: key }, include: { cartao: true } });
      if (anterior) {
        exigir(anterior.hashAbertura === fingerprint, 409, 'CHAVE_REUTILIZADA', 'Esta chave já foi usada para outra abertura.');
        return { dto: atendimento(anterior), replay: true };
      }
      exigir(mesa.status !== 'MANUTENCAO', 409, 'MESA_INDISPONIVEL', 'Mesa em manutenção.');
      const quantidade = await tx.comanda.count({ where: { idMesa: input.idMesa, ...filtroAtivo } });
      exigir((mesa.status !== 'OCUPADA' && quantidade === 0) || input.confirmarMesaOcupada === true,
        409, 'CONFIRMACAO_NECESSARIA', 'Confirme a inclusão de outra comanda nesta mesa ocupada.');
      exigir(await tx.cliente.findUnique({ where: { idCliente: input.idCliente } }), 404, 'CLIENTE_INEXISTENTE', 'Cliente não encontrado.');
      let cartao = await tx.cartao.findUnique({ where: { codigo: input.codigoCartao } });
      if (!cartao) cartao = await tx.cartao.create({ data: { codigo: input.codigoCartao } });
      await tx.$queryRaw`SELECT id_cartao FROM cartao WHERE id_cartao = ${cartao.idCartao} FOR UPDATE`;
      exigir(!await tx.vinculoCartao.findUnique({ where: { idCartao: cartao.idCartao } }), 409, 'CARTAO_EM_USO', 'Esta comanda física já está em uso.');
      const comanda = await tx.comanda.create({ data: {
        idCliente: input.idCliente, idMesa: input.idMesa, idCartao: cartao.idCartao,
        chaveAbertura: key, hashAbertura: fingerprint, status: 'ABERTA'
      }, include: { cartao: true } });
      await tx.vinculoCartao.create({ data: { idCartao: cartao.idCartao, idComanda: comanda.idComanda } });
      await tx.mesa.update({ where: { idMesa: input.idMesa }, data: { status: 'OCUPADA' } });
      return { dto: atendimento(comanda), replay: false };
    });
  }
  async reservar(idMesa: number): Promise<MesaDto> {
    return this.transacao(async tx => {
      const mesa = await this.bloquearMesa(tx, idMesa);
      const count = await tx.comanda.count({ where: { idMesa, ...filtroAtivo } });
      exigir(mesa.status === 'LIVRE' && count === 0, 409, 'MESA_INDISPONIVEL', 'Somente mesas livres podem ser reservadas.');
      const updated = await tx.mesa.update({ where: { idMesa }, data: { status: 'RESERVADA' } });
      return { ...updated, comandasAtivas: 0 };
    });
  }
  async liberar(idMesa: number): Promise<LiberarMesaDto> {
    return this.transacao(async tx => {
      const mesa = await this.bloquearMesa(tx, idMesa);
      exigir(mesa.status !== 'MANUTENCAO', 409, 'MESA_INDISPONIVEL', 'Mesa em manutenção não pode ser liberada por este fluxo.');
      const now = new Date();
      await tx.chamada.updateMany({ where: { idMesa, status: 'PENDENTE' }, data: { status: 'CANCELADA', finalizadaEm: now } });
      await tx.sessaoMesa.updateMany({ where: { comanda: { idMesa }, revogadaEm: null }, data: { revogadaEm: now } });
      await tx.vinculoCartao.deleteMany({ where: { comanda: { idMesa } } });
      const closed = await tx.comanda.updateMany({ where: { idMesa, ...filtroAtivo }, data: { status: 'FECHADA', dataFechamento: now } });
      await tx.mesa.update({ where: { idMesa }, data: { status: 'LIVRE' } });
      return { idMesa, status: 'LIVRE', comandasEncerradas: closed.count };
    });
  }
  async acessar(codigo: string, idMesa: number): Promise<SessaoMesaDto> {
    return this.transacao(async tx => {
      const mesa = await this.bloquearMesa(tx, idMesa);
      const cartao = await tx.cartao.findUnique({ where: { codigo }, include: { vinculoAtivo: { include: { comanda: { include: { cliente: true } } } } } });
      exigir(cartao, 404, 'CARTAO_INEXISTENTE', 'Não encontramos esse cartão.');
      const c = cartao.vinculoAtivo?.comanda;
      exigir(c, 409, 'SEM_ATENDIMENTO', 'Este cartão não possui atendimento ativo.');
      exigir(ativos.some(status => status === c.status) && c.dataFechamento === null, 409, 'COMANDA_ENCERRADA', 'Comanda encerrada.');
      exigir(c.idMesa === idMesa, 403, 'MESA_INCORRETA', 'Esta comanda pertence a outra mesa.');
      exigir(mesa.status === 'OCUPADA', 409, 'MESA_INDISPONIVEL', 'Mesa indisponível para acesso.');
      const token = randomBytes(32).toString('base64url');
      const expiraEm = new Date(Date.now() + this.sessionSeconds * 1000);
      await tx.sessaoMesa.create({ data: { tokenHash: hash(token), idComanda: c.idComanda, expiraEm } });
      return { token, expiraEm: expiraEm.toISOString(), idComanda: c.idComanda, codigoCartao: codigo,
        idMesa, numeroMesa: mesa.numero, nomeCliente: c.cliente.nome };
    });
  }
  async sessao(token: string): Promise<AtendimentoMesaDto> {
    const session = await this.db().sessaoMesa.findUnique({ where: { tokenHash: hash(token) },
      include: { comanda: { include: { cliente: true, cartao: true, mesa: true, vinculoAtivo: true } } } });
    exigir(session && !session.revogadaEm && session.expiraEm.getTime() > Date.now(),
      401, 'SESSAO_INVALIDA', 'Sessão ausente, expirada ou revogada.');
    const c = session.comanda;
    exigir(ativos.some(status => status === c.status) && c.dataFechamento === null
      && c.vinculoAtivo && c.vinculoAtivo.idCartao === c.idCartao && c.cartao && !c.mesa.excluidaEm && c.mesa.status === 'OCUPADA',
      401, 'SESSAO_INVALIDA', 'Atendimento encerrado ou alterado. Identifique seu cartão novamente.');
    return { expiraEm: session.expiraEm.toISOString(), idComanda: c.idComanda, codigoCartao: c.cartao.codigo,
      idMesa: c.idMesa, numeroMesa: c.mesa.numero, nomeCliente: c.cliente.nome };
  }
  async sair(token: string) {
    const now = new Date();
    const result = await this.db().sessaoMesa.updateMany({ where: { tokenHash: hash(token), revogadaEm: null, expiraEm: { gt: now } }, data: { revogadaEm: now } });
    exigir(result.count, 401, 'SESSAO_INVALIDA', 'Sessão ausente, expirada ou revogada.');
  }
  async categoriasCardapio(token: string): Promise<CategoriaCardapio[]> {
    await this.sessao(token);
    const rows = await this.db().categoria.findMany({ where: { ativo: true }, orderBy: { nome: 'asc' } });
    return rows.map(c => c.idCategoria);
  }
  async categoriasDetalhadas(token: string) {
    await this.sessao(token);
    return this.db().categoria.findMany({ where: { ativo: true }, orderBy: { nome: 'asc' } });
  }
  async produtosCardapio(token: string, categoria?: CategoriaCardapio): Promise<ProdutoResumoDto[]> {
    await this.sessao(token);
    const produtos = await this.db().produto.findMany({
      where: { ativo: true, excluidoEm: null, grupo: { ativo: true }, ...(categoria ? { categoria } : {}) },
      include: { grupo: true },
      orderBy: [{ categoria: 'asc' }, { nome: 'asc' }, { idProduto: 'asc' }]
    });
    return produtos.map(produtoResumo);
  }
  async detalheProduto(token: string, idProduto: number): Promise<ProdutoResumoDto> {
    await this.sessao(token);
    const produto = await this.db().produto.findUnique({ where: { idProduto }, include: { grupo: true } });
    exigir(produto && !produto.excluidoEm, 404, 'PRODUTO_INEXISTENTE', 'Produto não encontrado.');
    return produtoResumo(produto);
  }
  async confirmarPedido(idComanda: number, input: CriarPedidoInput, token: string, key: string): Promise<{ dto: PedidoConfirmadoDto; replay: boolean }> {
    exigir(input.itens.length > 0, 400, 'PEDIDO_VAZIO', 'Adicione ao menos um item antes de confirmar o pedido.');
    const normalizedItens = input.itens.map(item => ({
      idProduto: item.idProduto,
      quantidade: item.quantidade,
      observacao: item.observacao?.trim() ? item.observacao.trim() : null
    }));
    const fingerprint = hash(JSON.stringify([idComanda, normalizedItens]));
    const keyScope = `${idComanda}:${key}`;
    return this.transacao(async tx => {
      const session = await tx.sessaoMesa.findUnique({
        where: { tokenHash: hash(token) },
        include: { comanda: { include: { cartao: true, mesa: true, vinculoAtivo: true } } }
      });
      exigir(session && !session.revogadaEm && session.expiraEm.getTime() > Date.now(),
        401, 'SESSAO_INVALIDA', 'Sessão ausente, expirada ou revogada.');
      const c = session.comanda;
      exigir(ativos.some(status => status === c.status) && c.dataFechamento === null
        && c.vinculoAtivo && c.vinculoAtivo.idCartao === c.idCartao && c.cartao && c.mesa.status === 'OCUPADA',
        401, 'SESSAO_INVALIDA', 'Atendimento encerrado ou alterado. Identifique seu cartão novamente.');
      exigir(c.idComanda === idComanda, 403, 'COMANDA_INCORRETA', 'A sessão não pertence à comanda informada.');

      await this.bloquearMesa(tx, c.idMesa);
      const comandaAtual = await tx.comanda.findUniqueOrThrow({ where: { idComanda }, include: { mesa: true } });
      exigir(ativos.some(status => status === comandaAtual.status) && comandaAtual.dataFechamento === null && comandaAtual.mesa.status === 'OCUPADA',
        409, 'COMANDA_ENCERRADA', 'Comanda encerrada.');
      exigir(comandasAceitamPedido.some(status => status === comandaAtual.status),
        409, 'PEDIDOS_BLOQUEADOS', 'Novos pedidos estão bloqueados para esta comanda.');

      const cached = this.pedidosIdempotentes.get(keyScope);
      if (cached) {
        exigir(cached.fingerprint === fingerprint, 409, 'CHAVE_REUTILIZADA', 'Esta chave já foi usada para outro pedido.');
        const existente = await tx.pedido.findUnique({
          where: { idPedido: cached.idPedido },
          include: { itens: { include: { produto: true }, orderBy: { idItem: 'asc' } }, comanda: { include: { mesa: true } } }
        });
        if (existente) {
          return { dto: this.montarPedidoDto(existente), replay: true };
        }
      }

      const idsUnicos = [...new Set(normalizedItens.map(i => i.idProduto))];
      const referencias = await tx.produto.findMany({ where: { idProduto: { in: idsUnicos } }, select: { categoria: true } });
      // Serializa confirmação e inativação, sempre na mesma ordem de categorias.
      for (const categoria of [...new Set(referencias.map(p => p.categoria))].sort()) {
        await tx.$queryRaw`SELECT id_categoria FROM categoria WHERE id_categoria = ${categoria} FOR UPDATE`;
      }
      for (const idProduto of idsUnicos.sort((a, b) => a - b)) {
        await tx.$queryRaw`SELECT id_produto FROM produto WHERE id_produto = ${idProduto} FOR UPDATE`;
      }
      const produtos = await tx.produto.findMany({ where: { idProduto: { in: idsUnicos } }, include: { grupo: true } });
      // Uma edição pode mover o produto enquanto aguardamos os locks. Não confirmar
      // usando uma categoria que esta transação não bloqueou e revalidou.
      const categoriasBloqueadas = new Set(referencias.map(p => p.categoria));
      exigir(produtos.every(p => categoriasBloqueadas.has(p.categoria)), 409, 'PRODUTO_ALTERADO', 'A categoria de um produto foi alterada. Atualize o cardápio e tente novamente.');
      const mapaProdutos = new Map(produtos.map(p => [p.idProduto, p]));
      for (const item of normalizedItens) {
        const p = mapaProdutos.get(item.idProduto);
        exigir(p, 404, 'PRODUTO_INEXISTENTE', 'Produto não encontrado.');
        exigir(p.ativo && !p.excluidoEm && p.grupo.ativo, 409, 'PRODUTO_INDISPONIVEL', `O item "${p.nome}" está indisponível no momento.`);
      }

      const dataHora = new Date();
      const criado = await tx.pedido.create({
        data: {
          idComanda,
          dataHora,
          status: 'RECEBIDO',
          itens: {
            create: normalizedItens.map(item => ({
              idProduto: item.idProduto,
              nomeProduto: mapaProdutos.get(item.idProduto)!.nome,
              precoUnitario: mapaProdutos.get(item.idProduto)!.preco,
              categoriaHistorica: mapaProdutos.get(item.idProduto)!.categoria,
              nomeCategoriaHistorica: mapaProdutos.get(item.idProduto)!.grupo.nome,
              setorHistorico: mapaProdutos.get(item.idProduto)!.setor,
              quantidade: item.quantidade,
              observacao: item.observacao,
              status: 'RECEBIDO'
            }))
          }
        },
        include: { itens: { include: { produto: true }, orderBy: { idItem: 'asc' } }, comanda: { include: { mesa: true } } }
      });

      if (comandaAtual.status === 'ABERTA') {
        await tx.comanda.update({ where: { idComanda }, data: { status: 'EM_CONSUMO' } });
      }

      this.pedidosIdempotentes.set(keyScope, { fingerprint, idPedido: criado.idPedido, idComanda });
      return { dto: this.montarPedidoDto(criado), replay: false };
    });
  }
  async listarPedidosComanda(idComanda: number, token: string): Promise<PedidoConfirmadoDto[]> {
    const sessao = await this.sessao(token);
    exigir(sessao.idComanda === idComanda, 403, 'COMANDA_INCORRETA', 'A sessão não pertence à comanda informada.');
    return this.listarPedidosComandaInterno(idComanda);
  }
  async criarChamada(idComanda: number, token: string): Promise<ChamadaDto> {
    return this.transacao(async tx => {
      const sessao = await tx.sessaoMesa.findUnique({ where: { tokenHash: hash(token) }, include: { comanda: { include: { mesa: true, cartao: true, vinculoAtivo: true } } } });
      exigir(sessao && !sessao.revogadaEm && sessao.expiraEm.getTime() > Date.now(), 401, 'SESSAO_INVALIDA', 'Sessão ausente, expirada ou revogada.');
      const c = sessao.comanda;
      exigir(ativos.some(s => s === c.status) && c.dataFechamento === null && c.vinculoAtivo && c.vinculoAtivo.idCartao === c.idCartao && c.cartao && c.mesa.status === 'OCUPADA', 401, 'SESSAO_INVALIDA', 'Atendimento encerrado ou alterado. Identifique seu cartão novamente.');
      exigir(c.idComanda === idComanda, 403, 'COMANDA_INCORRETA', 'A sessão não pertence à comanda informada.');
      await this.bloquearMesa(tx, c.idMesa);
      const atual = await tx.sessaoMesa.findUnique({ where: { tokenHash: hash(token) }, include: { comanda: { include: { mesa: true, cartao: true, vinculoAtivo: true } } } });
      exigir(atual && !atual.revogadaEm && atual.expiraEm.getTime() > Date.now(), 401, 'SESSAO_INVALIDA', 'Sessão ausente, expirada ou revogada.');
      const comandaAtual = atual.comanda;
      exigir(comandaAtual.idComanda === idComanda && ativos.some(s => s === comandaAtual.status) && comandaAtual.dataFechamento === null
        && comandaAtual.vinculoAtivo && comandaAtual.vinculoAtivo.idCartao === comandaAtual.idCartao && comandaAtual.cartao && comandaAtual.mesa.status === 'OCUPADA',
        401, 'SESSAO_INVALIDA', 'Atendimento encerrado ou alterado. Identifique seu cartão novamente.');
      const existente = await tx.chamada.findFirst({ where: { idMesa: c.idMesa, status: 'PENDENTE' }, include: { mesa: true } });
      const chamada = existente ?? await tx.chamada.create({ data: { idMesa: c.idMesa }, include: { mesa: true } });
      return this.chamadaDto(chamada);
    });
  }
  async listarChamados(): Promise<ChamadaDto[]> {
    const rows = await this.db().chamada.findMany({ where: { status: 'PENDENTE' }, include: { mesa: true }, orderBy: [{ criadaEm: 'asc' }, { idChamada: 'asc' }] });
    return rows.map(row => this.chamadaDto(row));
  }
  async concluirChamada(idChamada: number): Promise<ChamadaDto> {
    return this.transacao(async tx => {
      const row = await tx.chamada.findUnique({ where: { idChamada }, include: { mesa: true } });
      exigir(row, 404, 'CHAMADA_INEXISTENTE', 'Chamada não encontrada.');
      await this.bloquearMesa(tx, row.idMesa);
      const updated = await tx.chamada.updateMany({ where: { idChamada, status: 'PENDENTE' }, data: { status: 'CONCLUIDA', finalizadaEm: new Date() } });
      exigir(updated.count === 1, 409, 'CHAMADA_CONCLUIDA', 'A chamada já foi concluída ou cancelada.');
      const result = await tx.chamada.findUniqueOrThrow({ where: { idChamada }, include: { mesa: true } });
      return this.chamadaDto(result);
    });
  }
  async extratoComanda(idComanda: number, token: string): Promise<ExtratoComandaDto> {
    const pedidos = await this.listarPedidosComanda(idComanda, token);
    const itens = pedidos.flatMap(p => p.itens.map(i => ({ idItem: i.idItem, idPedido: p.idPedido, nomeProduto: i.nomeProduto, quantidade: i.quantidade, precoUnitario: i.precoUnitario, subtotal: i.subtotal, status: i.status })));
    const totalCentavos = itens.reduce((sum, i) => sum + Math.round(i.subtotal * 100), 0);
    return { idComanda, itens, total: totalCentavos / 100 };
  }
  private chamadaDto(row: { idChamada: number; idMesa: number; status: 'PENDENTE' | 'CONCLUIDA' | 'CANCELADA'; criadaEm: Date; mesa: { numero: number } }): ChamadaDto {
    return { idChamada: row.idChamada, idMesa: row.idMesa, numeroMesa: row.mesa.numero, status: row.status, criadaEm: row.criadaEm.toISOString() };
  }
  async listarPedidosComandaInterno(idComanda: number): Promise<PedidoConfirmadoDto[]> {
    const comanda = await this.db().comanda.findUnique({
      where: { idComanda },
      include: { mesa: true }
    });
    exigir(comanda && ativos.some(s => s === comanda.status) && comanda.dataFechamento === null && comanda.mesa.status === 'OCUPADA',
      409, 'COMANDA_ENCERRADA', 'Comanda encerrada.');
    const pedidos = await this.db().pedido.findMany({
      where: { idComanda },
      include: { itens: { include: { produto: true }, orderBy: { idItem: 'asc' } }, comanda: { include: { mesa: true } } },
      orderBy: [{ dataHora: 'asc' }, { idPedido: 'asc' }]
    });
    return pedidos.map(p => this.montarPedidoDto(p));
  }
  private montarPedidoDto(pedido: {
    idPedido: number;
    idComanda: number;
    dataHora: Date;
    status: string;
    comanda: { idMesa: number; mesa: { numero: number } };
    itens: Array<{ idItem: number; idProduto: number; quantidade: number; observacao: string | null; status: string; nomeProduto?: string | null; precoUnitario?: Prisma.Decimal | null; produto: Produto }>;
  }): PedidoConfirmadoDto {
    const itens = pedido.itens.map(item => {
      const precoUnitario = Number(item.precoUnitario ?? item.produto.preco);
      const subtotal = Math.round(precoUnitario * item.quantidade * 100) / 100;
      return {
        idItem: item.idItem,
        idProduto: item.idProduto,
        nomeProduto: item.nomeProduto ?? item.produto.nome,
        quantidade: item.quantidade,
        precoUnitario,
        subtotal,
        observacao: item.observacao,
        setor: item.produto.setor,
        status: statusPreparo(item.status)
      };
    });
    const total = Math.round(itens.reduce((acc, i) => acc + i.subtotal, 0) * 100) / 100;
    const status: StatusPreparo = itens.length ? statusAgregado(itens.map(i => i.status)) : 'RECEBIDO';
    return {
      idPedido: pedido.idPedido,
      idComanda: pedido.idComanda,
      idMesa: pedido.comanda.idMesa,
      numeroMesa: pedido.comanda.mesa.numero,
      status,
      dataHora: pedido.dataHora.toISOString(),
      total,
      itens
    };
  }
}

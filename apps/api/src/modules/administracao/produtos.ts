import { Router } from 'express';
import type { ComandasAbertasDto, CriarProdutoInput, ProdutoGestaoDto, RelatorioProdutosDto, SetorOperacional } from '@restaurante/contracts';
import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { exigir, idRota, nome, objeto, observacaoItem } from '../validacao';
import { transacao, valorMonetario } from '../caixa/service';
import { validarImagem } from '../../imagens';
export function setorProduto(v: unknown): SetorOperacional {
  exigir(v === 'COZINHA' || v === 'BAR', 400, 'SETOR_INVALIDO', 'Selecione cozinha ou bar.'); return v;
}
function centavos(valor: { toFixed(decimalPlaces?: number): string } | null): bigint {
  if (!valor) return 0n;
  return BigInt(valor.toFixed(2).replace('.', ''));
}
function centavosRelatorio(valor: Prisma.Decimal | string | null): bigint {
  if (valor === null) return 0n;
  const decimal = typeof valor === 'string' ? new Prisma.Decimal(valor) : valor;
  return BigInt(decimal.toFixed(2).replace('.', ''));
}
function meiaNoiteSaoPaulo(data: string) {
  const [ano, mes, dia] = data.split('-').map(Number);
  const alvo = Date.UTC(ano, mes - 1, dia);
  let instante = alvo;
  const formato = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  for (let i = 0; i < 3; i++) {
    const partes = Object.fromEntries(formato.formatToParts(new Date(instante)).map(p => [p.type, p.value]));
    const local = Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day), Number(partes.hour), Number(partes.minute), Number(partes.second));
    instante += alvo - local;
  }
  return new Date(instante);
}
function entrada(v: unknown): CriarProdutoInput {
  const b = objeto(v);
  exigir(Object.keys(b).every(k => ['nome', 'descricao', 'preco', 'categoria', 'setor', 'ativo', 'imagemPath'].includes(k)), 400, 'ENTRADA_INVALIDA', 'Campos do produto inválidos.');
  exigir(typeof b.ativo === 'boolean', 400, 'STATUS_INVALIDO', 'Informe a disponibilidade do produto.');
  exigir(typeof b.categoria === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(b.categoria), 400, 'CATEGORIA_INVALIDA', 'Selecione uma categoria existente.');
  const preco = valorMonetario(b.preco);
  exigir(preco > 0, 400, 'PRECO_INVALIDO', 'O preço do produto deve ser maior que zero.');
  return { nome: nome(b.nome), descricao: observacaoItem(b.descricao), preco, categoria: b.categoria, setor: setorProduto(b.setor), ativo: b.ativo, imagemPath: b.imagemPath as string | null | undefined };
}
export class PrismaProdutosService {
  constructor(private db: () => PrismaClient) {}
  private dto(p: { idProduto: number; nome: string; descricao: string | null; preco: { toNumber(): number }; categoria: string; setor: SetorOperacional; ativo: boolean; imagemPath: string | null; grupo: { nome: string; ativo: boolean } }): ProdutoGestaoDto {
    return { idProduto: p.idProduto, nome: p.nome, descricao: p.descricao, preco: p.preco.toNumber(), categoria: p.categoria, setor: p.setor, ativo: p.ativo, imagemPath: p.imagemPath, nomeCategoria: p.grupo.nome, categoriaAtiva: p.grupo.ativo };
  }
  async listar() { return (await this.db().produto.findMany({ where: { excluidoEm: null }, include: { grupo: true }, orderBy: [{ nome: 'asc' }, { idProduto: 'asc' }] })).map(p => this.dto(p)); }
  async categoriasHistoricas() {
    const [atuais, usadas] = await Promise.all([
      this.db().categoria.findMany({ orderBy: { nome: 'asc' } }),
      this.db().itemPedido.findMany({ where: { categoriaHistorica: { not: null }, nomeCategoriaHistorica: { not: null } }, select: { categoriaHistorica: true, nomeCategoriaHistorica: true }, distinct: ['categoriaHistorica', 'nomeCategoriaHistorica'] })
    ]);
    const categorias = new Map(atuais.map(c => [c.idCategoria, { idCategoria: c.idCategoria, nome: c.nome, ativo: c.ativo }]));
    for (const c of usadas) if (c.categoriaHistorica && c.nomeCategoriaHistorica && !categorias.has(c.categoriaHistorica)) categorias.set(c.categoriaHistorica, { idCategoria: c.categoriaHistorica, nome: c.nomeCategoriaHistorica, ativo: false });
    return [...categorias.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }
  async comandasAbertas(): Promise<ComandasAbertasDto> {
    const rows = await this.db().comanda.findMany({
      where: { status: { in: ['ABERTA', 'EM_CONSUMO', 'CONTA_SOLICITADA'] }, dataFechamento: null },
      include: { mesa: true, pedidos: { include: { itens: { select: { quantidade: true, precoUnitario: true } } } } },
      orderBy: [{ dataAbertura: 'asc' }, { idComanda: 'asc' }]
    });
    let totalCentavos = 0n;
    const comandas = rows.map(c => {
      const cents = c.pedidos.flatMap(p => p.itens).reduce((sum, i) => sum + centavos(i.precoUnitario) * BigInt(i.quantidade), 0n);
      totalCentavos += cents;
      return { idComanda: c.idComanda, numeroMesa: c.mesa.numero, dataAbertura: c.dataAbertura.toISOString(), status: c.status, totalParcial: Number(cents) / 100 };
    });
    return { comandas, totalComandas: comandas.length, mesasOcupadas: new Set(comandas.map(c => c.numeroMesa)).size, totalParcial: Number(totalCentavos) / 100 };
  }
  async desempenho(inicio: string, fim: string, categoria?: string, setor?: SetorOperacional): Promise<RelatorioProdutosDto> {
    const valido = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
    exigir(valido(inicio) && valido(fim) && inicio <= fim, 400, 'PERIODO_INVALIDO', 'Informe um período válido, com início anterior ou igual ao fim.');
    if (categoria !== undefined) exigir(/^[A-Za-z0-9_-]{1,32}$/.test(categoria), 400, 'CATEGORIA_INVALIDA', 'Categoria inválida.');
    if (setor !== undefined) setorProduto(setor);
    const diaSeguinte = new Date(Date.UTC(Number(fim.slice(0, 4)), Number(fim.slice(5, 7)) - 1, Number(fim.slice(8, 10)) + 1)).toISOString().slice(0, 10);
    const de = meiaNoiteSaoPaulo(inicio), ate = meiaNoiteSaoPaulo(diaSeguinte);
    const filtroCategoria = categoria ? Prisma.sql`AND i.categoria_historica = ${categoria}` : Prisma.empty;
    const filtroSetor = setor ? Prisma.sql`AND i.setor_historico = ${setor}` : Prisma.empty;
    const rows = await this.db().$queryRaw<Array<{ idProduto: number; nomeProduto: string | null; categoria: string | null; nomeCategoria: string | null; setor: SetorOperacional | null; quantidadeVendida: bigint | number; totalConsumo: Prisma.Decimal | string | null }>>(Prisma.sql`
      SELECT i.id_produto AS idProduto, i.nome_produto AS nomeProduto,
        i.categoria_historica AS categoria, i.nome_categoria_historica AS nomeCategoria,
        i.setor_historico AS setor, SUM(i.quantidade) AS quantidadeVendida,
        SUM(i.preco_unitario * i.quantidade) AS totalConsumo
      FROM item_pedido i
      INNER JOIN pedido p ON p.id_pedido = i.id_pedido
      INNER JOIN comanda c ON c.id_comanda = p.id_comanda
      INNER JOIN pagamento pg ON pg.id_comanda = c.id_comanda
      WHERE c.status = 'PAGA' AND pg.pago_em >= ${de} AND pg.pago_em < ${ate}
        ${filtroCategoria} ${filtroSetor}
      GROUP BY i.id_produto, i.nome_produto, i.categoria_historica,
        i.nome_categoria_historica, i.setor_historico
      ORDER BY quantidadeVendida DESC, nomeProduto ASC, idProduto ASC,
        categoria ASC, nomeCategoria ASC, setor ASC`);
    let totalConsumoCentavos = 0n;
    const produtos = rows.map(p => {
      const cents = centavosRelatorio(p.totalConsumo); totalConsumoCentavos += cents;
      return { idProduto: Number(p.idProduto), nomeProduto: p.nomeProduto ?? 'Produto sem nome histórico', categoria: p.categoria, nomeCategoria: p.nomeCategoria, setor: p.setor, quantidadeVendida: Number(p.quantidadeVendida), totalConsumo: Number(cents) / 100 };
    });
    return { inicio, fim, totalQuantidade: produtos.reduce((s, p) => s + p.quantidadeVendida, 0), totalConsumo: Number(totalConsumoCentavos) / 100, produtos };
  }
  async criar(value: unknown) {
    const data = entrada(value);
    data.imagemPath = await validarImagem(data.imagemPath);
    return transacao(this.db(), async tx => {
      await tx.$queryRaw`SELECT id_categoria FROM categoria WHERE id_categoria = ${data.categoria} FOR UPDATE`;
      exigir(await tx.categoria.findUnique({ where: { idCategoria: data.categoria } }), 400, 'CATEGORIA_INVALIDA', 'Categoria não encontrada.');
      return this.dto(await tx.produto.create({ data, include: { grupo: true } }));
    });
  }
  async alterar(idProduto: number, value: unknown) {
    const data = entrada(value);
    data.imagemPath = await validarImagem(data.imagemPath);
    return transacao(this.db(), async tx => {
      await tx.$queryRaw`SELECT id_categoria FROM categoria WHERE id_categoria = ${data.categoria} FOR UPDATE`;
      exigir(await tx.categoria.findUnique({ where: { idCategoria: data.categoria } }), 400, 'CATEGORIA_INVALIDA', 'Categoria não encontrada.');
      await tx.$queryRaw`SELECT id_produto FROM produto WHERE id_produto = ${idProduto} FOR UPDATE`;
      const p = await tx.produto.findUnique({ where: { idProduto } });
      exigir(p && !p.excluidoEm, 404, 'PRODUTO_INEXISTENTE', 'Produto não encontrado.');
      if (p.setor !== data.setor) {
        const pendentes = await tx.itemPedido.count({ where: { idProduto, status: { not: 'ENTREGUE' }, pedido: { comanda: { status: { in: ['ABERTA', 'EM_CONSUMO', 'CONTA_SOLICITADA'] }, dataFechamento: null } } } });
        exigir(pendentes === 0, 409, 'SETOR_EM_USO', 'Este produto tem itens não entregues em atendimentos ativos.');
      }
      // Também preserva itens legados inseridos sem snapshot por ferramentas externas.
      await tx.itemPedido.updateMany({ where: { idProduto, precoUnitario: null }, data: { precoUnitario: p.preco } });
      await tx.itemPedido.updateMany({ where: { idProduto, nomeProduto: null }, data: { nomeProduto: p.nome } });
      return this.dto(await tx.produto.update({ where: { idProduto }, data, include: { grupo: true } }));
    });
  }
  async excluir(idProduto: number) {
    return transacao(this.db(), async tx => {
      await tx.$queryRaw`SELECT id_produto FROM produto WHERE id_produto = ${idProduto} FOR UPDATE`;
      const p = await tx.produto.findUnique({ where: { idProduto } });
      exigir(p && !p.excluidoEm, 404, 'PRODUTO_INEXISTENTE', 'Produto não encontrado.');
      await tx.produto.update({ where: { idProduto }, data: { ativo: false, excluidoEm: new Date() } });
    });
  }
  async setor(idProduto: number, setor: SetorOperacional) {
    setorProduto(setor);
    return transacao(this.db(), async tx => {
      // Confirmação de pedido também bloqueia estas linhas, em ordem de ID.
      await tx.$queryRaw`SELECT id_produto FROM produto WHERE id_produto = ${idProduto} FOR UPDATE`;
      const p = await tx.produto.findUnique({ where: { idProduto }, include: { grupo: true } });
      exigir(p && !p.excluidoEm, 404, 'PRODUTO_INEXISTENTE', 'Produto não encontrado.');
      if (p.setor === setor) return this.dto(p);
      const count = await tx.itemPedido.count({ where: { idProduto, status: { not: 'ENTREGUE' }, pedido: { comanda: { status: { in: ['ABERTA', 'EM_CONSUMO', 'CONTA_SOLICITADA'] }, dataFechamento: null } } } });
      exigir(count === 0, 409, 'SETOR_EM_USO', 'Este produto tem itens não entregues em atendimentos ativos.');
      return this.dto(await tx.produto.update({ where: { idProduto }, data: { setor }, include: { grupo: true } }));
    });
  }
}
export function produtosRoutes(service: PrismaProdutosService) {
  const router = Router();
  router.get('/relatorios/categorias', async (_req, res) => res.json(await service.categoriasHistoricas()));
  router.get('/comandas', async (_req, res) => res.json(await service.comandasAbertas()));
  router.get('/relatorios/produtos', async (req, res) => {
    exigir(req.query.categoria === undefined || typeof req.query.categoria === 'string', 400, 'CATEGORIA_INVALIDA', 'Informe uma única categoria.');
    exigir(req.query.setor === undefined || typeof req.query.setor === 'string', 400, 'SETOR_INVALIDO', 'Informe um único setor.');
    const inicio = typeof req.query.inicio === 'string' ? req.query.inicio : '';
    const fim = typeof req.query.fim === 'string' ? req.query.fim : '';
    const categoria = typeof req.query.categoria === 'string' && req.query.categoria ? req.query.categoria : undefined;
    const setor = typeof req.query.setor === 'string' ? req.query.setor as SetorOperacional : undefined;
    res.json(await service.desempenho(inicio, fim, categoria, setor));
  });
  router.get('/produtos', async (_req, res) => res.json(await service.listar()));
  router.post('/produtos', async (req, res) => res.status(201).json(await service.criar(req.body)));
  router.patch('/produtos/:idProduto', async (req, res) => res.json(await service.alterar(idRota(req.params.idProduto), req.body)));
  router.delete('/produtos/:idProduto', async (req, res) => { await service.excluir(idRota(req.params.idProduto)); res.sendStatus(204); });
  router.patch('/produtos/:idProduto/setor', async (req, res) => {
    const b = objeto(req.body); exigir(Object.keys(b).length === 1 && 'setor' in b, 400, 'ENTRADA_INVALIDA', 'Informe somente o setor.');
    res.json(await service.setor(idRota(req.params.idProduto), setorProduto(b.setor)));
  });
  return router;
}

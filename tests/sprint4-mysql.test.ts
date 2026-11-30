import { PrismaCategoriasService } from '../apps/api/src/modules/administracao/service';
import { PrismaGarcomService } from '../apps/api/src/modules/garcom/service';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import mariadb from 'mariadb';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../apps/api/src/generated/prisma/client';
import { PrismaSprintService } from '../apps/api/src/modules/sprint-service';
import { PrismaOperacaoService } from '../apps/api/src/modules/operacao/service';
import { PrismaProdutosService } from '../apps/api/src/modules/administracao/produtos';
import { PrismaCaixaService } from '../apps/api/src/modules/caixa/service';
import { createApp } from '../apps/api/src/app';
import { mysqlTestConfig } from './helpers/mysql';

test('MySQL Sprint 4/5: produtos, comandas abertas, relatório, fechamento e pagamentos', { skip: process.env.RUN_MYSQL_TESTS !== '1' }, async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const url = new URL(process.env.TEST_DATABASE_URL), database = 'sprint04_test_' + randomBytes(8).toString('hex');
  const connection = await mariadb.createConnection({ ...mysqlTestConfig(url), multipleStatements: true });
  let created = false, db: PrismaClient | undefined;
  try {
    await connection.query('CREATE DATABASE ' + database); created = true; await connection.query('USE ' + database);
    for (const name of (await readdir('apps/api/prisma/migrations', { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort()) await connection.query(await readFile('apps/api/prisma/migrations/' + name + '/migration.sql', 'utf8'));
    url.pathname = '/' + database; db = new PrismaClient({ adapter: new PrismaMariaDb(mysqlTestConfig(url, true)) }); const client = db;
    const sprint = new PrismaSprintService(() => client, 600), caixa = new PrismaCaixaService(() => client), produtos = new PrismaProdutosService(() => client), operacao = new PrismaOperacaoService(() => client);
    const cliente = await sprint.criarCliente({ nome: 'Cliente fictício', cpf: '12345678909', telefone: '0000000000' });
    const mesa = await db.mesa.create({ data: { numero: 8 } });
    let seq = 10000;
    async function abrir() { const codigo = String(seq++); const a = await sprint.abrir({ idMesa: mesa.idMesa, idCliente: cliente.idCliente, codigoCartao: codigo, confirmarMesaOcupada: true }, 'sprint04-abertura-' + codigo); return { id: a.dto.idComanda, s: await sprint.acessar(codigo, mesa.idMesa) }; }
    const a = await abrir(), b = await abrir();
    const produto = await produtos.criar({ nome: 'Prato', descricao: 'Descrição', preco: 0.05, categoria: 'PRATO', setor: 'COZINHA', ativo: true });
    const bebida = await produtos.criar({ nome: 'Bebida', descricao: null, preco: 12.35, categoria: 'BEBIDA', setor: 'BAR', ativo: true });
    const novoPedido = (id: number, token: string, idProduto = produto.idProduto) => sprint.confirmarPedido(id, { itens: [{ idProduto, quantidade: 1 }] }, token, 'pedido-sprint04-' + randomBytes(8).toString('hex'));
    await t.test('cadastro valida campos, categorias e disponibilidade; pedido misto segue o setor real', async () => {
      await assert.rejects(produtos.criar({ nome: 'Preço zero', descricao: null, preco: 0, categoria: 'PRATO', setor: 'COZINHA', ativo: true }), { code: 'PRECO_INVALIDO' });
      for (const patch of [{ preco: -1 }, { preco: 0.001 }, { categoria: 'inexistente' }, { setor: 'CAIXA' }, { ativo: 'sim' }, { nome: '' }]) await assert.rejects(produtos.criar({ nome: 'Inválido', preco: 1, categoria: 'PRATO', setor: 'BAR', ativo: true, ...patch }));
      const oculto = await produtos.criar({ nome: 'Inativo', preco: 1, categoria: 'PRATO', setor: 'BAR', ativo: false });
      assert.ok(!(await sprint.produtosCardapio(a.s.token)).some(p => p.idProduto === oculto.idProduto));
      const misto = await sprint.confirmarPedido(a.id, { itens: [{ idProduto: produto.idProduto, quantidade: 1 }, { idProduto: bebida.idProduto, quantidade: 1 }] }, a.s.token, 'sprint04-pedido-misto');
      assert.deepEqual(misto.dto.itens.map(i => i.setor), ['COZINHA', 'BAR']);
      const historicos = await db!.itemPedido.findMany({ where: { idPedido: misto.dto.idPedido } });
      assert.deepEqual(historicos.map(i => [i.categoriaHistorica, i.nomeCategoriaHistorica, i.setorHistorico]), [['PRATO', 'Prato', 'COZINHA'], ['BEBIDA', 'Bebida', 'BAR']]);
      const abertas = await produtos.comandasAbertas(); assert.equal(abertas.totalComandas, 2); assert.equal(abertas.mesasOcupadas, 1); assert.equal(abertas.totalParcial, 12.4);
      assert.equal(abertas.comandas.find(c => c.idComanda === b.id)?.totalParcial, 0);
      await assert.rejects(produtos.setor(produto.idProduto, 'BAR'), { code: 'SETOR_EM_USO' });
      assert.equal((await operacao.listar('BAR'))[0].idItem, misto.dto.itens[1].idItem);
    });
    await t.test('fechamento valida sessão, persiste forma, repete sem duplicar e bloqueia pedidos', async () => {
      await assert.rejects(caixa.solicitar(a.id, b.s.token, 'PIX'), { code: 'COMANDA_INCORRETA' });
      await assert.rejects(caixa.solicitar(a.id, 'ausente', 'PIX'), { code: 'SESSAO_INVALIDA' });
      const r = await caixa.solicitar(a.id, a.s.token, 'PIX'); assert.equal(r.status, 'CONTA_SOLICITADA');
      assert.equal((await produtos.comandasAbertas()).comandas.find(c => c.idComanda === a.id)?.status, 'CONTA_SOLICITADA');
      assert.deepEqual(await caixa.solicitar(a.id, a.s.token, 'PIX'), r);
      await assert.rejects(caixa.solicitar(a.id, a.s.token, 'CREDITO'), { code: 'FECHAMENTO_JA_SOLICITADO' });
      await assert.rejects(novoPedido(a.id, a.s.token), { code: 'PEDIDOS_BLOQUEADOS' });
      assert.equal((await caixa.listar()).length, 1); assert.equal((await caixa.detalhe(a.id)).total, 12.4);
      assert.equal((await caixa.avisos()).solicitacoes.length, 1);
      assert.doesNotMatch(JSON.stringify(await caixa.detalhe(a.id)), /cpf|telefone/);
    });
    await t.test('pré-conta congela valores, controla versões, não quita e avisos sobrevivem outro serviço', async () => {
      const p1 = await caixa.emitir(a.id, []), p2 = await caixa.emitir(a.id, [{ nome: 'Serviço', tipo: 'PERCENTUAL', valor: 10 }, { nome: 'Música', tipo: 'FIXA', valor: 2.1 }]);
      assert.equal(p2.total, 15.74); assert.equal(await db!.pagamento.count(), 0);
      assert.equal((await sprint.sessao(a.s.token)).idComanda, a.id);
      await assert.rejects(caixa.chamar(a.id, p1.idPreconta), { code: 'PRECONTA_DESATUALIZADA' });
      await assert.rejects(caixa.pagar(a.id, p2.idPreconta), { code: 'ITENS_PENDENTES' });
      assert.equal(await db!.pagamento.count(), 0);
      const avisos = await Promise.all([caixa.chamar(a.id, p2.idPreconta), caixa.chamar(a.id, p2.idPreconta)]);
      assert.equal(avisos[0].idCobranca, avisos[1].idCobranca);
      const novo = new PrismaCaixaService(() => client); assert.equal((await novo.avisos()).cobrancas.length, 1);
      await assert.rejects(caixa.emitir(a.id, []), { code: 'COBRANCA_PENDENTE' });
      await novo.concluir(avisos[0].idCobranca); assert.equal(await db!.pagamento.count(), 0);
      assert.equal((await caixa.documentoEmitido(p2.idPreconta)).total, 15.74);
      // Edição do cadastro não muda o preço contratado nem a pré-conta.
      await db!.produto.update({ where: { idProduto: bebida.idProduto }, data: { preco: 15 } });
      assert.equal((await caixa.detalhe(a.id)).subtotal, 12.4);
      await assert.rejects(caixa.pagar(a.id, p2.idPreconta), { code: 'ITENS_PENDENTES' });
      await db!.produto.update({ where: { idProduto: bebida.idProduto }, data: { preco: 12.35 } });
    });
    await t.test('pagamento concorrente único preserva outra comanda, sessões, cartões e histórico', async () => {
      const itens = await db!.itemPedido.findMany({ where: { pedido: { idComanda: a.id } }, include: { produto: true } });
      for (const i of itens) { await operacao.avancar(i.produto.setor, i.idItem, { statusAtual: 'RECEBIDO', status: 'EM_PREPARO' }); await operacao.avancar(i.produto.setor, i.idItem, { statusAtual: 'EM_PREPARO', status: 'PRONTO' }); await operacao.avancar('GARCOM', i.idItem, { statusAtual: 'PRONTO', status: 'ENTREGUE' }); }
      await sprint.criarChamada(a.id, a.s.token);
      const p = (await caixa.detalhe(a.id)).preconta!;
      const resultados = await Promise.allSettled([caixa.pagar(a.id, p.idPreconta), caixa.pagar(a.id, p.idPreconta)]);
      assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
      assert.equal((resultados.find(r => r.status === 'rejected') as PromiseRejectedResult).reason.code, 'PAGAMENTO_DUPLICADO');
      assert.equal(await db!.pagamento.count(), 1); assert.equal((await db!.mesa.findUniqueOrThrow({ where: { idMesa: mesa.idMesa } })).status, 'OCUPADA');
      await assert.rejects(sprint.sessao(a.s.token), { code: 'SESSAO_INVALIDA' }); assert.equal((await sprint.sessao(b.s.token)).idComanda, b.id);
      assert.equal(await db!.vinculoCartao.count({ where: { idComanda: b.id } }), 1); assert.equal(await db!.vinculoCartao.count({ where: { idComanda: a.id } }), 0);
      assert.equal(await db!.chamada.count({ where: { status: 'PENDENTE' } }), 1);
      const partesDia = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(p => [p.type, p.value]));
      const hoje = `${partesDia.year}-${partesDia.month}-${partesDia.day}`;
      const relatorio = await produtos.desempenho(hoje, hoje);
      assert.equal(relatorio.totalQuantidade, 2); assert.equal(relatorio.totalConsumo, 12.4);
      assert.deepEqual(new Set(relatorio.produtos.map(p => p.nomeCategoria)), new Set(['Prato', 'Bebida']));
      const filtroPrato = await produtos.desempenho(hoje, hoje, 'PRATO');
      assert.equal(filtroPrato.totalQuantidade, 1); assert.equal(filtroPrato.totalConsumo, 0.05);
      const filtroBar = await produtos.desempenho(hoje, hoje, undefined, 'BAR');
      assert.equal(filtroBar.totalQuantidade, 1); assert.equal(filtroBar.totalConsumo, 12.35);
      assert.equal((await produtos.comandasAbertas()).comandas.some(c => c.idComanda === a.id), false);
      await novoPedido(b.id, b.s.token);
      await db!.itemPedido.updateMany({ where: { pedido: { idComanda: b.id } }, data: { status: 'ENTREGUE' } });
      await caixa.solicitar(b.id, b.s.token, 'DINHEIRO'); const pb = await caixa.emitir(b.id, []);
      assert.equal((await caixa.pagar(b.id, pb.idPreconta)).mesaLiberada, true);
      assert.equal((await sprint.listarMesas())[0].status, 'LIVRE'); assert.equal(await db!.chamada.count({ where: { status: 'CANCELADA' } }), 1);
      assert.equal(await db!.itemPedido.count(), 3); assert.equal((await db!.comanda.findUniqueOrThrow({ where: { idComanda: a.id } })).status, 'PAGA');
      assert.equal((await caixa.listar()).length, 0); assert.equal((await caixa.avisos()).solicitacoes.length, 0);
      await produtos.setor(produto.idProduto, 'BAR');
    });
    await t.test('fechamento versus pedido e setor versus pedido são serializados sem perder itens', async () => {
      const c = await abrir();
      await novoPedido(c.id, c.s.token);
      await Promise.allSettled([novoPedido(c.id, c.s.token), caixa.solicitar(c.id, c.s.token, 'DEBITO')]);
      assert.equal((await caixa.fechamento(c.id, c.s.token)).status, 'CONTA_SOLICITADA');
      const count = await db!.pedido.count({ where: { idComanda: c.id } });
      await assert.rejects(novoPedido(c.id, c.s.token), { code: 'PEDIDOS_BLOQUEADOS' });
      assert.equal(await db!.pedido.count({ where: { idComanda: c.id } }), count);
      const d = await abrir(); const p = await produtos.criar({ nome: 'Concorrente', preco: 1, categoria: 'PRATO', setor: 'COZINHA', ativo: true });
      const results = await Promise.allSettled([novoPedido(d.id, d.s.token, p.idProduto), produtos.setor(p.idProduto, 'BAR')]);
      assert.equal(results[0].status, 'fulfilled');
      const setor = (await db!.produto.findUniqueOrThrow({ where: { idProduto: p.idProduto } })).setor;
      if (results[1].status === 'rejected') assert.equal(setor, 'COZINHA'); else assert.equal(setor, 'BAR');
      await assert.rejects(produtos.setor(p.idProduto, setor === 'BAR' ? 'COZINHA' : 'BAR'), { code: 'SETOR_EM_USO' });
    });
    await t.test('HTTP valida sessão/total e SSE reconcilia avisos persistidos', async () => {
      const app = createApp(async () => {}, { service: sprint, operacao, caixa, produtos }); const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
      const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api';
      const controller = new AbortController();
      try {
        assert.equal((await fetch(base + '/atendimentos/1/solicitar-fechamento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"formaPagamento":"PIX"}' })).status, 401);
        assert.equal((await fetch(base + '/caixa/comandas/1/pagamento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"idPreconta":1,"total":0.01}' })).status, 400);
        assert.equal((await fetch(base + '/administracao/produtos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"preco":-1}' })).status, 400);
        const r = await fetch(base + '/garcom/contas/eventos', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        const reader = r.body!.getReader(); let text = ''; const decoder = new TextDecoder();
        while (!text.includes('event: contas')) text += decoder.decode((await reader.read()).value, { stream: true });
        assert.ok(text.includes('solicitacoes')); controller.abort(); await reader.cancel().catch(() => {});
        const antigas = await fetch(base + '/caixa/precontas/1'); assert.equal(antigas.status, 200);
      } finally { controller.abort(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
    });
    await t.test('falha depois de registrar pagamento reverte tudo; últimas comandas concorrentes liberam uma vez', async () => {
      const m = await db!.mesa.create({ data: { numero: 99 } });
      const abrirOutra = async (codigoCartao: string) => { const c = await sprint.abrir({ idMesa: m.idMesa, idCliente: cliente.idCliente, codigoCartao, confirmarMesaOcupada: true }, 'rollback-abertura-' + codigoCartao); return { id: c.dto.idComanda, s: await sprint.acessar(codigoCartao, m.idMesa) }; };
      const x = await abrirOutra('20001'), y = await abrirOutra('20002');
      for (const c of [x, y]) { await novoPedido(c.id, c.s.token); await db!.itemPedido.updateMany({ where: { pedido: { idComanda: c.id } }, data: { status: 'ENTREGUE' } }); await caixa.solicitar(c.id, c.s.token, 'CREDITO'); }
      const px = await caixa.emitir(x.id, []), py = await caixa.emitir(y.id, []);
      await connection.query("CREATE TRIGGER falha_quitacao BEFORE UPDATE ON comanda FOR EACH ROW BEGIN IF NEW.status='PAGA' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='falha de teste'; END IF; END");
      try { await assert.rejects(caixa.pagar(x.id, px.idPreconta)); } finally { await connection.query('DROP TRIGGER falha_quitacao'); }
      assert.equal(await db!.pagamento.count({ where: { idComanda: x.id } }), 0);
      assert.equal((await sprint.sessao(x.s.token)).idComanda, x.id);
      assert.equal(await db!.vinculoCartao.count({ where: { idComanda: x.id } }), 1);
      assert.equal((await db!.comanda.findUniqueOrThrow({ where: { idComanda: x.id } })).status, 'CONTA_SOLICITADA');
      const r = await Promise.all([caixa.pagar(x.id, px.idPreconta), caixa.pagar(y.id, py.idPreconta)]);
      assert.equal(r.filter(p => p.mesaLiberada).length, 1);
      assert.equal((await db!.mesa.findUniqueOrThrow({ where: { idMesa: m.idMesa } })).status, 'LIVRE');
      const antiga = await caixa.documentoEmitido(px.idPreconta); assert.equal(antiga.idComanda, x.id);
      const z = await abrirOutra('20003'); await novoPedido(z.id, z.s.token); await db!.itemPedido.updateMany({ where: { pedido: { idComanda: z.id } }, data: { status: 'ENTREGUE' } }); await caixa.solicitar(z.id, z.s.token, 'PIX'); const pz = await caixa.emitir(z.id, []);
      await Promise.all([caixa.pagar(z.id, pz.idPreconta), abrirOutra('20004')]);
      assert.equal((await db!.mesa.findUniqueOrThrow({ where: { idMesa: m.idMesa } })).status, 'OCUPADA');
      assert.equal(await db!.comanda.count({ where: { idMesa: m.idMesa, status: { in: ['ABERTA', 'EM_CONSUMO', 'CONTA_SOLICITADA'] } } }), 1);
    });
    await t.test('conta zerada é bloqueada; edição e exclusão preservam consumo e histórico', async () => {
      const categorias = new PrismaCategoriasService(() => client), garcom = new PrismaGarcomService(() => client);
      const c = await abrir();
      await assert.rejects(caixa.solicitar(c.id, c.s.token, 'PIX'), { code: 'CONTA_ZERADA' });
      assert.equal((await caixa.fechamento(c.id, c.s.token)).status, 'ABERTA');
      await assert.rejects(produtos.criar({ nome: 'Cortesia', descricao: null, preco: 0, categoria: 'PRATO', setor: 'COZINHA', ativo: true }), { code: 'PRECO_INVALIDO' });
      // Registro legado inserido diretamente para preservar a cobertura da conta zerada.
      const gratisDb = await db!.produto.create({ data: { nome: 'Cortesia legada', preco: 0, categoria: 'PRATO', setor: 'COZINHA' } });
      const gratis = { idProduto: gratisDb.idProduto };
      await novoPedido(c.id, c.s.token, gratis.idProduto);
      await assert.rejects(caixa.solicitar(c.id, c.s.token, 'PIX'), { code: 'CONTA_ZERADA' });
      const cat = await categorias.criar('Categoria temporária'); await categorias.excluir(cat.idCategoria);
      assert.ok(!(await categorias.listar()).some(x => x.idCategoria === cat.idCategoria));
      await assert.rejects(categorias.excluir('PRATO'), { code: 'CATEGORIA_EM_USO' });
      const input = { nome: 'Produto original', descricao: 'Descrição', preco: 10, categoria: 'PRATO', setor: 'COZINHA' as const, ativo: true };
      const p = await produtos.criar(input); await novoPedido(c.id, c.s.token, p.idProduto);
      await assert.rejects(produtos.alterar(p.idProduto, { ...input, setor: 'BAR' }), { code: 'SETOR_EM_USO' });
      await produtos.alterar(p.idProduto, { ...input, nome: 'Produto editado', preco: 25, descricao: 'Nova descrição', categoria: 'BEBIDA' });
      assert.equal((await sprint.extratoComanda(c.id, c.s.token)).total, 10);
      const pedidos = await sprint.listarPedidosComanda(c.id, c.s.token); assert.equal(pedidos.at(-1)!.itens[0].nomeProduto, 'Produto original');
      assert.equal((await garcom.comanda(c.id)).total, 10);
      await caixa.solicitar(c.id, c.s.token, 'PIX'); const documento = await caixa.emitir(c.id, []); assert.equal(documento.total, 10);
      await produtos.excluir(p.idProduto);
      assert.ok(!(await produtos.listar()).some(x => x.idProduto === p.idProduto));
      assert.ok(!(await sprint.produtosCardapio(c.s.token)).some(x => x.idProduto === p.idProduto));
      await assert.rejects(produtos.alterar(p.idProduto, input), { code: 'PRODUTO_INEXISTENTE' });
      const outra = await abrir(); await assert.rejects(novoPedido(outra.id, outra.s.token, p.idProduto), { code: 'PRODUTO_INDISPONIVEL' });
      assert.ok((await operacao.listar('COZINHA')).some(x => x.nomeProduto === 'Produto original'));
      await db!.itemPedido.updateMany({ where: { pedido: { idComanda: c.id } }, data: { status: 'ENTREGUE' } });
      const pagamento = await caixa.pagar(c.id, documento.idPreconta);
      const historico = await caixa.pagamentos(); assert.equal(historico[0].idPagamento, pagamento.idPagamento);
      const detalhe = await caixa.pagamento(pagamento.idPagamento); assert.equal(detalhe.preconta.total, 10); assert.equal(detalhe.preconta.itens.at(-1)!.nomeProduto, 'Produto original');
      assert.ok((await caixa.pagamentos(pagamento.idPagamento)).every(x => x.idPagamento < pagamento.idPagamento));
      await assert.rejects(caixa.pagamento(4294967295), { code: 'PAGAMENTO_INEXISTENTE' });
    });
  } finally { await db?.$disconnect(); if (created) await connection.query('DROP DATABASE ' + database); await connection.end(); }
});

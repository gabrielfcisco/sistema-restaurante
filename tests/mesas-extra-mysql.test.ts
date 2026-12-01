import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import mariadb from 'mariadb';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../apps/api/src/generated/prisma/client';
import { PrismaMesasService } from '../apps/api/src/modules/administracao/mesas';
import { PrismaSprintService } from '../apps/api/src/modules/sprint-service';
import { PrismaCaixaService } from '../apps/api/src/modules/caixa/service';
import { PrismaGarcomService } from '../apps/api/src/modules/garcom/service';
import { mysqlTestConfig } from './helpers/mysql';

test('MySQL extra: gestão de mesas, concorrência e histórico preservado', { skip: process.env.RUN_MYSQL_TESTS !== '1' }, async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const url = new URL(process.env.TEST_DATABASE_URL), database = 'mesas_extra_test_' + randomBytes(8).toString('hex');
  const connection = await mariadb.createConnection({ ...mysqlTestConfig(url), multipleStatements: true });
  let created = false, db: PrismaClient | undefined;
  try {
    await connection.query('CREATE DATABASE ' + database); created = true; await connection.query('USE ' + database);
    for (const name of (await readdir('apps/api/prisma/migrations', { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort()) await connection.query(await readFile('apps/api/prisma/migrations/' + name + '/migration.sql', 'utf8'));
    url.pathname = '/' + database; db = new PrismaClient({ adapter: new PrismaMariaDb(mysqlTestConfig(url, true)) }); const client = db;
    const mesas = new PrismaMesasService(() => client), sprint = new PrismaSprintService(() => client), caixa = new PrismaCaixaService(() => client);
    const cliente = await sprint.criarCliente({ nome: 'Cliente fictício', cpf: '12345678909', telefone: '0000000000' });
    let codigo = 20000;
    const abrir = (idMesa: number) => { const cartao = String(codigo++); return sprint.abrir({ idCliente: cliente.idCliente, idMesa, codigoCartao: cartao, confirmarMesaOcupada: true }, 'mesas-extra-abertura-' + cartao); };
    await t.test('número positivo único, renumeração mantém ID e dispositivo, manutenção bloqueia abertura', async () => {
      for (const numero of [0, -1, 1.5, '4', 4294967296]) await assert.rejects(mesas.criar({ numero }), { code: 'NUMERO_MESA_INVALIDO' });
      await assert.rejects(mesas.criar({ numero: 4, status: 'OCUPADA' }), { code: 'ENTRADA_INVALIDA' });
      const m = await mesas.criar({ numero: 4 });
      await assert.rejects(mesas.criar({ numero: 4 }), { code: 'NUMERO_MESA_DUPLICADO' });
      await sprint.configurarDispositivo('dispositivo-ficticio', 4);
      assert.equal((await mesas.alterar(m.idMesa, { numero: 7 })).idMesa, m.idMesa);
      assert.equal((await sprint.mesaDispositivo('dispositivo-ficticio', m.idMesa)).numero, 7);
      await assert.rejects(mesas.alterar(m.idMesa, { status: 'LIVRE' }), { code: 'ENTRADA_INVALIDA' });
      await mesas.alterar(m.idMesa, { manutencao: true });
      await assert.rejects(abrir(m.idMesa), { code: 'MESA_INDISPONIVEL' });
      assert.equal((await mesas.alterar(m.idMesa, { manutencao: false })).status, 'LIVRE');
      const disputa = await Promise.allSettled([mesas.criar({ numero: 55 }), mesas.criar({ numero: 55 })]);
      assert.equal(disputa.filter(r => r.status === 'fulfilled').length, 1);
      await assert.rejects(mesas.alterar(m.idMesa, { numero: 55 }), { code: 'NUMERO_MESA_DUPLICADO' });
    });
    await t.test('todas as comandas ativas bloqueiam mudanças; exclusão mantém pagamento e pedidos', async () => {
      const m = await mesas.criar({ numero: 8 }), atendimento = await abrir(m.idMesa);
      for (const status of ['ABERTA', 'EM_CONSUMO', 'CONTA_SOLICITADA'] as const) {
        await client.comanda.update({ where: { idComanda: atendimento.dto.idComanda }, data: { status } });
        await assert.rejects(mesas.alterar(m.idMesa, { numero: 9 }), { code: 'MESA_EM_USO' });
        await assert.rejects(mesas.alterar(m.idMesa, { manutencao: true }), { code: 'MESA_EM_USO' });
        await assert.rejects(mesas.excluir(m.idMesa), { code: 'MESA_EM_USO' });
      }
      await client.comanda.update({ where: { idComanda: atendimento.dto.idComanda }, data: { status: 'ABERTA' } });
      const sessao = await sprint.acessar(atendimento.dto.codigoCartao!, m.idMesa);
      const produto = await client.produto.create({ data: { nome: 'Prato fictício', preco: 10, categoria: 'PRATO', setor: 'COZINHA' } });
      const pedido = await sprint.confirmarPedido(atendimento.dto.idComanda, { itens: [{ idProduto: produto.idProduto, quantidade: 1 }] }, sessao.token, 'mesas-extra-pedido-0001');
      await client.itemPedido.updateMany({ where: { idPedido: pedido.dto.idPedido }, data: { status: 'ENTREGUE' } });
      await caixa.solicitar(atendimento.dto.idComanda, sessao.token, 'PIX');
      const preconta = await caixa.emitir(atendimento.dto.idComanda, []);
      const pago = await caixa.pagar(atendimento.dto.idComanda, preconta.idPreconta);
      await mesas.excluir(m.idMesa);
      assert.equal((await mesas.listar()).some(x => x.idMesa === m.idMesa), false);
      assert.equal((await sprint.listarMesas()).some(x => x.idMesa === m.idMesa), false);
      assert.equal((await caixa.pagamento(pago.idPagamento)).numeroMesa, 8);
      assert.equal(await client.itemPedido.count({ where: { idPedido: pedido.dto.idPedido } }), 1);
      await assert.rejects(abrir(m.idMesa), { code: 'MESA_INEXISTENTE' });
      await assert.rejects(sprint.reservar(m.idMesa), { code: 'MESA_INEXISTENTE' });
      await assert.rejects(sprint.liberar(m.idMesa), { code: 'MESA_INEXISTENTE' });
      await assert.rejects(sprint.configurarDispositivo('novo-ficticio', 8), { code: 'MESA_INEXISTENTE' });
      await assert.rejects(new PrismaGarcomService(() => client).mesa(8, true), { code: 'MESA_INEXISTENTE' });
      await assert.rejects(mesas.criar({ numero: 8 }), { code: 'NUMERO_MESA_DUPLICADO' });
    });
    await t.test('abertura concorrente com manutenção ou exclusão nunca deixa atendimento em mesa indisponível', async () => {
      for (const acao of ['manutencao', 'exclusao']) {
        const m = await mesas.criar({ numero: acao === 'manutencao' ? 20 : 21 });
        const resultados = await Promise.allSettled([abrir(m.idMesa), acao === 'manutencao' ? mesas.alterar(m.idMesa, { manutencao: true }) : mesas.excluir(m.idMesa)]);
        assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
        const atual = await client.mesa.findUniqueOrThrow({ where: { idMesa: m.idMesa } });
        const ativas = await client.comanda.count({ where: { idMesa: m.idMesa, dataFechamento: null } });
        assert.ok(ativas === 0 || (atual.status === 'OCUPADA' && !atual.excluidaEm));
      }
    });
  } finally {
    await db?.$disconnect();
    if (created) await connection.query('DROP DATABASE ' + database);
    await connection.end();
  }
});

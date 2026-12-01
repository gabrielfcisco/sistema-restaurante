import { Router } from 'express';
import type { MesaDto } from '@restaurante/contracts';
import type { PrismaClient } from '../../generated/prisma/client';
import { ErroApi, exigir, idRota, objeto } from '../validacao';
import { transacao } from '../caixa/service';
import { PrismaSprintService } from '../sprint-service';

export function numeroMesa(value: unknown): number {
  exigir(typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 4294967295,
    400, 'NUMERO_MESA_INVALIDO', 'Informe um número inteiro positivo para a mesa.');
  return value;
}
export class PrismaMesasService {
  constructor(private db: () => PrismaClient) {}
  listar(): Promise<MesaDto[]> { return new PrismaSprintService(this.db).listarMesas(); }
  private async numeroUnico<T>(run: () => Promise<T>): Promise<T> {
    try { return await run(); }
    catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ErroApi(409, 'NUMERO_MESA_DUPLICADO', 'Este número já pertence a uma mesa, inclusive no histórico. Escolha outro número.');
      throw error;
    }
  }
  async criar(value: unknown): Promise<MesaDto> {
    const body = objeto(value);
    exigir(Object.keys(body).length === 1 && 'numero' in body, 400, 'ENTRADA_INVALIDA', 'Informe somente o número da mesa.');
    const numero = numeroMesa(body.numero);
    const mesa = await this.numeroUnico(() => this.db().mesa.create({ data: { numero } }));
    return { idMesa: mesa.idMesa, numero: mesa.numero, status: mesa.status, comandasAtivas: 0 };
  }
  async alterar(idMesa: number, value: unknown): Promise<MesaDto> {
    const body = objeto(value);
    exigir(Object.keys(body).length === 1 && ('numero' in body || 'manutencao' in body), 400, 'ENTRADA_INVALIDA', 'Informe o número ou a manutenção da mesa.');
    const numero = 'numero' in body ? numeroMesa(body.numero) : undefined;
    if ('manutencao' in body) exigir(typeof body.manutencao === 'boolean', 400, 'STATUS_INVALIDO', 'Informe se a mesa está em manutenção.');
    return this.modificar(idMesa, async (tx, mesa) => {
      // Mantém uma reserva ao editar o número. Sair de manutenção devolve a mesa livre.
      const status = body.manutencao === true ? 'MANUTENCAO' : body.manutencao === false && mesa.status === 'MANUTENCAO' ? 'LIVRE' : mesa.status;
      if (numero !== undefined) {
        const existente = await tx.mesa.findUnique({ where: { numero } });
        exigir(!existente || existente.idMesa === idMesa, 409, 'NUMERO_MESA_DUPLICADO', 'Este número já pertence a uma mesa, inclusive no histórico. Escolha outro número.');
      }
      const updated = await tx.mesa.update({ where: { idMesa }, data: { numero, status } });
      return { idMesa, numero: updated.numero, status: updated.status, comandasAtivas: 0 };
    });
  }
  async excluir(idMesa: number) {
    await this.modificar(idMesa, async tx => {
      const agora = new Date();
      await tx.chamada.updateMany({ where: { idMesa, status: 'PENDENTE' }, data: { status: 'CANCELADA', finalizadaEm: agora } });
      await tx.mesa.update({ where: { idMesa }, data: { excluidaEm: agora } });
    });
  }
  private async modificar<T>(idMesa: number, run: (tx: import('../../generated/prisma/client').Prisma.TransactionClient, mesa: import('../../generated/prisma/client').Mesa) => Promise<T>) {
    return transacao(this.db(), async tx => {
      await tx.$queryRaw`SELECT id_mesa FROM mesa WHERE id_mesa = ${idMesa} FOR UPDATE`;
      const mesa = await tx.mesa.findUnique({ where: { idMesa } });
      exigir(mesa && !mesa.excluidaEm, 404, 'MESA_INEXISTENTE', 'Mesa não encontrada.');
      const abertas = await tx.comanda.count({ where: { idMesa, status: { in: ['ABERTA', 'EM_CONSUMO', 'CONTA_SOLICITADA'] } } });
      exigir(abertas === 0, 409, 'MESA_EM_USO', 'Esta mesa tem comandas abertas. Finalize os atendimentos antes de alterá-la ou excluí-la.');
      return run(tx, mesa);
    });
  }
}
export function mesasGestaoRoutes(service: PrismaMesasService) {
  const router = Router();
  router.get('/mesas', async (_req, res) => res.json(await service.listar()));
  router.post('/mesas', async (req, res) => res.status(201).json(await service.criar(req.body)));
  router.patch('/mesas/:idMesa', async (req, res) => res.json(await service.alterar(idRota(req.params.idMesa), req.body)));
  router.delete('/mesas/:idMesa', async (req, res) => { await service.excluir(idRota(req.params.idMesa)); res.sendStatus(204); });
  return router;
}

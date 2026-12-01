import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import type { HealthResponse } from '@restaurante/contracts';
import { PrismaSprintService, erroBanco, type SprintService } from './modules/sprint-service';
import { sprintRoutes } from './modules/sprint-routes';
import { accessConfig, type AccessConfig } from './modules/autorizacao';
import { ErroApi } from './modules/validacao';
import { getPrisma } from './database/prisma';
import { PrismaOperacaoService, type OperacaoService } from './modules/operacao/service';
import { FilaFeed } from './modules/operacao/feed';
import { operacaoRoutes } from './modules/operacao/routes';
import { PrismaGarcomService, type GarcomService } from './modules/garcom/service';
import { garcomRoutes } from './modules/garcom/routes';
import { PrismaCategoriasService, type CategoriasService } from './modules/administracao/service';
import { administracaoRoutes } from './modules/administracao/routes';
import { PrismaProdutosService, produtosRoutes } from './modules/administracao/produtos';
import { PrismaCaixaService } from './modules/caixa/service';
import { caixaRoutes } from './modules/caixa/routes';
import { diretorioImagens, imagensRoutes } from './imagens';
import { PrismaMesasService, mesasGestaoRoutes } from './modules/administracao/mesas';

export function createApp(checkDatabase: () => Promise<void>, options: { service?: SprintService; access?: AccessConfig; operacao?: OperacaoService; filaIntervalMs?: number; garcom?: GarcomService; categorias?: CategoriasService; caixa?: PrismaCaixaService; produtos?: PrismaProdutosService } = {}) {
  const app = express();
  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:5176,http://localhost:5177,http://localhost:5178,http://localhost:5179').split(',').map(s => s.trim());
  app.disable('x-powered-by');
  app.use(cors({ origin(origin, callback) {
    // Apps desktop empacotados (file://) não enviam cookies ou credenciais.
    callback(null, !origin || origin === 'null' || origins.includes(origin));
  } }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/assets/cardapio', express.static(diretorioImagens, { dotfiles: 'deny', setHeaders(res) { res.setHeader('X-Content-Type-Options', 'nosniff'); } }));
  app.use('/api/administracao', imagensRoutes());
  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok', service: 'restaurante-api' } satisfies HealthResponse);
  });
  app.get('/api/ready', async (_request, response) => {
    try { await checkDatabase(); response.json({ status: 'ok', database: 'connected' }); }
    catch { response.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Banco de dados indisponível.' } }); }
  });
  const access = options.access ?? accessConfig();
  const operacao = options.operacao ?? new PrismaOperacaoService(getPrisma);
  const sprint = options.service ?? new PrismaSprintService(getPrisma, access.sessionSeconds);
  const feed = new FilaFeed(operacao, options.filaIntervalMs, sprint);
  app.use('/api', sprintRoutes(sprint, access, feed));
  app.use('/api/cozinha', operacaoRoutes('COZINHA', operacao, feed));
  app.use('/api/bar', operacaoRoutes('BAR', operacao, feed));
  app.use('/api/garcom', garcomRoutes(options.garcom ?? new PrismaGarcomService(getPrisma), operacao, feed));
  app.use('/api/administracao', administracaoRoutes(options.categorias ?? new PrismaCategoriasService(getPrisma)));
  app.use('/api/administracao', produtosRoutes(options.produtos ?? new PrismaProdutosService(getPrisma)));
  app.use('/api/administracao', mesasGestaoRoutes(new PrismaMesasService(getPrisma)));
  app.use('/api', caixaRoutes(options.caixa ?? new PrismaCaixaService(getPrisma)));
  app.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' } });
  });
  const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
    void _next;
    const mapped = erroBanco(error);
    if (mapped instanceof ErroApi) {
      response.status(mapped.status).json({ error: { code: mapped.code, message: mapped.message } });
      return;
    }
    const status = error.type === 'entity.parse.failed' ? 400 : error.type === 'entity.too.large' ? 413 : 500;
    response.status(status).json({ error: { code: status === 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST', message: status === 500 ? 'Erro interno.' : 'Requisição inválida.' } });
  };
  app.use(handleError);
  return app;
}

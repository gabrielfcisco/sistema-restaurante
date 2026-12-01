# Contratos da API — Sprint 01

## EXTRA-01 — gestão de mesas

`GET/POST /administracao/mesas` e `PATCH/DELETE /administracao/mesas/:idMesa` implementados. Cadastro recebe `{numero}`, edição recebe `{numero}` ou `{manutencao:boolean}`. Exclusão lógica preserva histórico. Comandas ativas bloqueiam edição/exclusão; mesas excluídas não aparecem nas consultas operacionais. Contratos, erros e limites em [história extra](historia-extra-mesas.md).

## Sprint 5 — contratos implementados

Critérios e decisões estão em [sprint-05.md](sprint-05.md). US-27/29 reutilizam Produtos e validam preço maior que zero. US-28/30 acrescentam as consultas documentadas ao fim deste arquivo. A migration de classificação histórica ainda não foi aplicada a banco.

## Sprint 4 — contratos implementados

US-20/22/23/24/25/26 estão implementadas. Contratos finais, códigos de conflito, versões da pré-conta, taxas, SSE, confirmação de recebimento e migration estão em [Sprint 4 — entrega funcional](sprint-04.md#entrega-funcional--25112026). A tabela de contratos finais desse documento é a referência destas rotas. Caixa/administração/garçom são exclusivos da rede interna; fechamento da mesa exige sua própria sessão. Pagamento finaliza somente uma comanda e libera mesa só após a última ativa. Nenhum valor/total enviado na chamada de pagamento é aceito.

Regra atual de correção no preparo: cozinha e bar podem mover um item do próprio setor uma etapa por vez, nos dois sentidos: RECEBIDO ↔ EM_PREPARO ↔ PRONTO. Arrastar e os botões usam o mesmo PATCH com o status de origem. Voltar de PRONTO retira o item da fila do garçom; ENTREGUE permanece final. Esta regra prevalece sobre a descrição histórica abaixo.

## Contratos finais — US-15, US-17 e US-19

Base `/api`, sem login para garçom/administração, somente em rede interna. Configurar HOST/firewall e CORS; CORS sozinho não limita o acesso à rede. Estas rotas estão implementadas e substituem as propostas correspondentes da Sprint 3:

| Método/rota | Entrada e retorno |
|---|---|
| GET `/garcom/itens-prontos` | `ItemFilaDto[]`, apenas PRONTO de ambos os setores e comandas ativas, ordenados por chegada/pedido/item. |
| PATCH `/garcom/itens/:idItem/status` | `{statusAtual:"PRONTO",status:"ENTREGUE"}` → `StatusItemDto`. Conflito 409 se já alterado/encerrado; 404 inexistente. Item e agregado atualizam atomicamente. |
| GET `/garcom/eventos` | SSE `fila` com `{itens:[]}`, `indisponivel` em falha, heartbeat 15s/retry 3s; reconciliação no servidor a cada 2s enquanto conectado, igual aos painéis existentes. |
| GET `/garcom/mesas?numero=8` | Busca por número público → `MesaGarcomDto` com idMesa, numeroMesa e comandas ativas (id/status/abertura). Mesa inexistente 404; mesa sem comanda retorna lista vazia. |
| GET `/garcom/mesas/:idMesa/comandas` | Mesmo DTO por ID interno. |
| GET `/garcom/comandas/:idComanda` | `ComandaGarcomDto`, pedidos/itens/status, preços/subtotais e total parcial em Decimal convertido para número JSON. Inclui entregues. Encerrada 409, inexistente 404. Sem dados pessoais. |
| GET `/administracao/categorias` | `CategoriaDto[]`: idCategoria textual estável, nome e ativo. |
| POST `/administracao/categorias` | `{nome}` → 201 CategoriaDto ativa. |
| PATCH `/administracao/categorias/:idCategoria` | `{nome?,ativo?}` → 200 CategoriaDto; requer pelo menos um campo. |
| GET `/cardapio/categorias/detalhes` | Bearer de sessão; categorias ativas com ID/nome/status, inclusive sem produtos. |

Nome obrigatório após trim, até 120 caracteres, único sem diferenciar caixa (`utf8mb4_unicode_ci`, também insensível a acentos conforme convenção do banco). Duplicidade retorna 409 CATEGORIA_DUPLICADA; entrada inválida 400. Não há DELETE nem gerenciamento de produtos.

`GET /cardapio/categorias` preserva array de chaves textuais; produtos preservam `categoria` e acrescentam `nomeCategoria`. Categorias inativas ocultam produtos; detalhe informa indisponibilidade e confirmação rejeita com 409 PRODUTO_INDISPONIVEL, serializada com a alteração da categoria. Produtos/histórico não são removidos. Cozinha/bar mantêm PRONTO visível até entrega pelo garçom e rejeitam ENTREGUE (409); essa responsabilidade substitui a etapa final anterior da Sprint 2.

As rotas de catálogo/pedidos (US-07 a US-11) e as rotas operacionais das US-12/13 estão implementadas. Para filas, SSE, transições, compatibilidade e testes, consulte [cozinha e bar](us-12-us-13.md). As propostas antigas abaixo são mantidas como referência histórica da preparação; não representam o estado atual quando divergirem dos contratos finais.

Base `/api`, JSON. Rotas organizadas em `apps/api/src/modules/{clientes,mesas,comandas,acessos}/routes.ts`, registradas por `sprint-routes.ts`. Autorização compartilhada em `autorizacao.ts` e transações em `sprint-service.ts`; DTOs em `packages/contracts/src/index.ts`. Não inclui interfaces, leitura da câmera, pedidos ou pagamento.

## Configuração e autorização

Rotas da recepção exigem `Authorization: Bearer <RECEPCAO_API_TOKEN>`. O token deve ser exclusivo e ter pelo menos 32 caracteres. É uma credencial de instalação para esta sprint, não um login individual de funcionário. Não a embutir em código-fonte ou arquivos VITE públicos; provisionar no dispositivo autorizado. Usar HTTPS fora de localhost.

`MESA_DEVICE_TOKENS` é um JSON que relaciona ID interno da mesa à credencial exclusiva do seu dispositivo. Exemplo estrutural: `{"8":"<segredo exclusivo de pelo menos 32 caracteres>"}`. Tokens reais nunca devem ser commitados. A falta de configuração bloqueia o acesso (503); credencial ausente ou incorreta retorna 401. Cada token deve usar caracteres alfanuméricos, ponto, sublinhado, til ou hífen.

O POST de acesso exige a credencial do dispositivo como Bearer. A mesa é obtida dessa configuração no servidor. O código físico de cinco dígitos, sozinho, não autoriza dispositivos desconhecidos. Limite de 10 tentativas por minuto por mesa, em memória nesta instância; ao escalar para múltiplas instâncias, compartilhar o limitador. DELETE usa o token da sessão, não a credencial de instalação.

## Rotas da recepção

| Método e rota | Entrada | Retorno |
|---|---|---|
| POST /clientes/busca | `{ cpf }` | 200 ClienteDto; 404 CLIENTE_INEXISTENTE |
| POST /clientes | `{ nome, cpf, telefone }` | 201 ClienteDto; 409 CPF_DUPLICADO |
| GET /mesas | Sem corpo | 200 MesaDto[] ordenada pelo número |
| GET /mesas/:idMesa | ID interno | 200 MesaDetalheDto, com todos os atendimentos ativos e CPF mascarado |
| POST /atendimentos | `{ idCliente, idMesa, codigoCartao, confirmarMesaOcupada? }` + cabeçalho Idempotency-Key | 201 AtendimentoDto; 200 ao repetir a mesma abertura |
| POST /mesas/:idMesa/reservar | ID interno | 200 MesaDto, estado RESERVADA |
| POST /mesas/:idMesa/liberar | ID interno | 200 `{ idMesa, status: "LIVRE", comandasEncerradas }` |

CPF aceita 11 dígitos ou a máscara completa e valida dígitos verificadores. Nome obrigatório, até 120 caracteres. Telefone obrigatório, texto não vazio de até 32 caracteres, com espaços externos removidos. Sem restrição adicional de DDD/país ou máscara nesta entrega. ClienteDto inclui telefone; cadastros legados podem retornar null. Código físico é string de exatamente cinco dígitos, preservando zeros à esquerda. O servidor não sorteia códigos: recebe o que já está impresso.

Idempotency-Key: gerar uma chave por intenção de abertura (por exemplo UUID), entre 16 e 128 caracteres alfanuméricos, hífen ou sublinhado. Reutilizar a mesma chave ao reenviar após timeout. Mesma chave e mesmos dados retornam a comanda anterior; dados diferentes retornam 409 CHAVE_REUTILIZADA. Mesmo após liberar a mesa, repetir essa chave não reabre atendimento; uma nova intenção exige nova chave. A resposta de replay reflete o estado atual da comanda original.

Abertura aceita mesa livre/reservada e muda para OCUPADA. Mesa ocupada requer `confirmarMesaOcupada: true`, inclusive se foi ocupada depois de carregar o mapa. Manutenção é bloqueada. Código inexistente é cadastrado na mesma transação; existente disponível é reutilizado; em uso retorna 409 CARTAO_EM_USO. O resumo não grava atendimento antes da confirmação.

Reserva somente de mesa LIVRE e sem comandas ativas; não inclui agenda, nome ou horário. Liberação fecha todas as comandas ABERTA/EM_CONSUMO/CONTA_SOLICITADA, registra fechamento, remove vínculos ativos de cartões, revoga sessões e deixa LIVRE. Repetir liberação em mesa livre é seguro. Reserva sem atendimento é simplesmente retirada. Manutenção é bloqueada. Não registra pagamento nem apaga histórico.

## Acesso na mesa

`POST /acessos/mesa`, Bearer do dispositivo, corpo `{ "codigoCartao": "58324" }`:

```json
{
  "token": "<token temporário>",
  "expiraEm": "2026-10-03T23:00:00.000Z",
  "idComanda": 1,
  "codigoCartao": "58324",
  "idMesa": 8,
  "numeroMesa": 8,
  "nomeCliente": "Cliente fictício"
}
```

Retorna 201. QR e digitação enviam o mesmo código. Se o corpo também enviar idMesa, ele precisa coincidir com a configuração do dispositivo; nunca define a autorização.

Bloqueios: 404 CARTAO_INEXISTENTE, 409 SEM_ATENDIMENTO, 409 COMANDA_ENCERRADA, 403 MESA_INCORRETA ou 409 MESA_INDISPONIVEL. Nenhum desses erros retorna nome, mesa de outro cliente ou token. A ausência de vínculo ativo sempre bloqueia acesso.

Token aleatório de 256 bits; somente SHA-256 é persistido. Expiração configurável por MESA_SESSION_SECONDS (padrão técnico 28800 segundos, 8 horas; intervalo 60–86400). Futuras rotas autenticadas por sessão devem conferir hash, expiração, revogação e vínculo ativo; não tratar o token como autorização permanente.

`DELETE /acessos/mesa`, Bearer da sessão: 204, revoga somente aquela sessão. Ausente/expirada/revogada: 401. O aplicativo limpa seus dados locais ao sair. Liberação da mesa revoga todas as sessões dos seus atendimentos.

`GET /acessos/mesa`, Bearer da sessão: 200 AtendimentoMesaDto, com identificação e expiração, sem retornar token. Revalida expiração, revogação, vínculo atual, estado da comanda e da mesa. Sessão inválida retorna 401 SESSAO_INVALIDA. O app da mesa consulta a cada 15 segundos.

## Erros e operação

Formato `{ "error": { "code": "CARTAO_EM_USO", "message": "Esta comanda física já está em uso." } }`.

400 entrada inválida; 401 credencial/sessão inválida; 403 mesa incorreta; 404 inexistente; 409 conflito; 429 excesso de tentativas; 503 indisponibilidade/configuração ausente. Erros inesperados retornam 500 sem stack trace. Respostas de negócio usam Cache-Control: no-store. Não registrar CPF, telefone, códigos ou tokens em logs.

Rotas técnicas públicas existentes: GET /health (processo), GET /ready (banco, 200/503).

Não há GET /cartoes/disponiveis: a recepção digita o código físico. Cancelamento individual, CRUD de mesas, login individual e demais sprints não foram adicionados.

## Sprint 2 — referência da preparação (US-07 a US-13, Grupo 9)

Esta tabela registra o desenho original. US-07 a US-13 já estão implementadas; em caso de divergência, prevalecem as seções de contrato final e `docs/us-12-us-13.md`. Não usar a tabela como lista de rotas ainda pendentes.

| História | Método e rota planejada | Permissão | Dados/resultado |
|---|---|---|---|
| US-07 | GET `/cardapio/categorias` | Sessão ativa da mesa | Categorias presentes em produtos ativos, para navegação conforme Figma. |
| US-07 | GET `/cardapio/produtos?categoria=:id` | Sessão ativa da mesa | Produtos ativos da categoria; imagem apontada por chave relativa persistida. |
| US-08 | GET `/cardapio/produtos/:idProduto` | Sessão ativa da mesa | Nome, descrição, preço e disponibilidade; produto desativado informa indisponibilidade. |
| US-09/10/11 | POST `/atendimentos/:idComanda/pedidos` | Sessão ativa vinculada à comanda | **Implementado:** `{itens:[{idProduto,quantidade,observacao?}]}` + `Idempotency-Key`; cada confirmação cria pedido novo na mesma comanda, sem reenviar linhas antigas. Servidor recalcula preço e grava pedido/itens por setor atomicamente (201 novo / 200 replay). |
| US-12 | GET `/cozinha/itens` | Sem login (painel na rede interna) | Itens COZINHA não entregues (`RECEBIDO`, `EM_PREPARO`, `PRONTO`), com mesa/comanda/horário, ordenados por `Pedido.dataHora`; PRONTO fica visível para concluir entrega. |
| US-12 | GET `/cozinha/eventos` (SSE) | Sem login (painel na rede interna) | Eventos de itens novos e mudanças de status; GET `/cozinha/itens` fornece snapshot/reconciliação. |
| US-12 | PATCH `/cozinha/itens/:idItem/status` | Sem login (painel na rede interna) | Avança item COZINHA uma etapa; sequência RECEBIDO → EM_PREPARO → PRONTO → ENTREGUE. |
| US-13 | GET `/bar/itens` | Sem login (painel na rede interna) | Itens BAR não entregues (`RECEBIDO`, `EM_PREPARO`, `PRONTO`), com mesa/comanda/horário, ordenados por `Pedido.dataHora`; PRONTO fica visível para concluir entrega. |
| US-13 | GET `/bar/eventos` (SSE) | Sem login (painel na rede interna) | Eventos de itens novos e mudanças de status; GET `/bar/itens` fornece snapshot/reconciliação. |
| US-13 | PATCH `/bar/itens/:idItem/status` | Sem login (painel na rede interna) | Avança item BAR uma etapa; sequência RECEBIDO → EM_PREPARO → PRONTO → ENTREGUE. |

Itens são roteados pelo `Produto.setor` no servidor: COZINHA ou BAR. Não aceitar `setor` enviado no corpo. Cada confirmação cria um novo Pedido dentro da mesma comanda; itens antigos ficam no histórico/fechamento e nunca são reenviados às filas. Painéis avançam apenas itens do seu setor em sequência e publicam mudanças via SSE. O status agregado do Pedido é o estágio menos avançado de seus itens, recalculado na mesma transação da mudança do item; quando todos estão `ENTREGUE`, o Pedido também fica `ENTREGUE`. Por decisão do Grupo 9, os painéis não exigem login; implantar em rede interna, configurando `HOST` e `CORS_ORIGINS`. GET da fila é o snapshot/reconciliação. Imagem genérica de teste deve ser commitada em `assets/cardapio/` e sua chave relativa persistida em Produto por migration aditiva; upload/admin e imagens reais são futuros.

## Sprint 3 — rotas e propostas (US-14 a US-19 e US-21)

As rotas das **US-14**, **US-16**, **US-18** e **US-21** estão implementadas. US-18 persiste chamadas, expõe o snapshot e eventos SSE para o garçom e conclui chamadas por PATCH; o POST de chamada usa lock da mesa para retornar a pendência existente. A liberação cancela chamadas pendentes atomicamente. US-21 expõe extrato autenticado com itens de pedidos confirmados e preços do produto. Verifique os detalhes e a migration em [`docs/sprint-03.md`](sprint-03.md). Preserve os contratos finais existentes da Sprint 1/2.

| US-18 | POST `/atendimentos/:idComanda/chamados` | Bearer da sessão vinculada | 201 `ChamadaDto`; chamada pendente existente da mesa é retornada sem duplicar. |
| US-18 | GET `/garcom/chamados` | Sem login, rede interna | Snapshot das chamadas pendentes, ordenado por criação. |
| US-18 | GET `/garcom/eventos` (SSE) | Sem login, rede interna | Eventos `chamados` com snapshot da fila; reconexão pode usar GET. |
| US-18 | PATCH `/garcom/chamados/:idChamada/status` | Sem login, rede interna | `{status:"CONCLUIDA"}`; conflito se já concluída/cancelada. |
| US-21 | GET `/atendimentos/:idComanda/extrato` | Bearer da sessão vinculada | Itens de pedidos confirmados, qualquer status, com quantidade, preço, subtotal e total em moeda. |

## Extensões de gestão e caixa — 26/11/2026

- `POST /administracao/imagens`: corpo binário PNG/JPEG/WebP, Content-Type correspondente, até 5 MB. Retorna 201 `{ imagemPath }`; leitura pública na rede interna por `GET /assets/{imagemPath}`. Assinatura/tipo validados e nomes UUID gerados no servidor.
- `POST /administracao/produtos` aceita `imagemPath` opcional, nulo para nenhuma foto. `PATCH /administracao/produtos/:idProduto` recebe os mesmos dados completos; preserva snapshots nos pedidos e bloqueia mudança de setor com itens não entregues.
- `DELETE /administracao/produtos/:idProduto`: 204, exclusão lógica, sem apagar pedidos/pagamentos; produto deixa gestão/cardápio e não aceita novo pedido/edição.
- `DELETE /administracao/categorias/:idCategoria`: 204; 409 `CATEGORIA_EM_USO` se houver produtos vinculados, inclusive históricos.
- `GET /caixa/pagamentos?antes=id`: até 30 pagamentos, id decrescente, resumo com ids, mesa, nome do cliente, data, forma e valor. Cursor exclusivo `antes` para próxima página.
- `GET /caixa/pagamentos/:idPagamento`: resumo e `preconta` persistida com itens e taxas, sem recalcular o passado. 404 para pagamento inexistente.
- Solicitar fechamento, emitir pré-conta e pagar rejeitam consumo zero com 409 `CONTA_ZERADA`. Não há quitação fictícia nem inclusão de carrinho não confirmado.

Nome e preço são gravados em ItemPedido ao confirmar. Extratos, filas e contas leem esses valores. A migração preenche o legado com os valores disponíveis antes da edição; não reconstrói preços históricos desconhecidos.
# Sprint 5 — Administração

- `GET /administracao/comandas` retorna `{ comandas, totalComandas, mesasOcupadas, totalParcial }`. Cada registro contém `idComanda`, `numeroMesa`, `dataAbertura`, `status` e `totalParcial`. São ativas `ABERTA`, `EM_CONSUMO` e `CONTA_SOLICITADA` sem fechamento.
- `GET /administracao/relatorios/categorias` retorna categorias existentes e categorias presentes em snapshots históricos, para permitir filtrar vendas mesmo após inativação ou remoção do cadastro.
- `GET /administracao/relatorios/produtos?inicio=YYYY-MM-DD&fim=YYYY-MM-DD&categoria=...&setor=...` retorna `{ inicio, fim, totalQuantidade, totalConsumo, produtos }`. A janela de dias considera `America/Sao_Paulo`, início inclusivo e dia seguinte ao fim exclusivo. Apenas comandas com status `PAGA` e pagamento persistido participam; a seleção do período usa `Pagamento.pagoEm`.
- Cada produto do relatório traz `idProduto`, `nomeProduto`, `categoria`, `nomeCategoria`, `setor`, `quantidadeVendida` e `totalConsumo`. Filtros aplicam snapshots de classificação do item antes da agregação. Campos históricos nulos são exibidos como “Histórico não registrado”; não há backfill pelo cadastro atual.
- `ItemPedido` recebe `categoriaHistorica`, `nomeCategoriaHistorica` e `setorHistorico` ao confirmar o pedido. Migration aditiva `20261130000000_sprint5_historico_produtos`, sem backfill.
- Cadastro/edição de Produto exige preço maior que zero; validadores monetários de taxas mantêm a aceitação de zero.

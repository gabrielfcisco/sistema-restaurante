# Sprint 5 — US-27 a US-30

Adição de 30/11/2026: [EXTRA-01 — Gerenciar mesas](historia-extra-mesas.md), fora das quatro histórias e dos 48 pontos originais, com pontuação a definir.

Preparação autorizada em 28/11/2026. Escopo solicitado: as quatro histórias restantes, **48 pontos**. Em 30/11/2026, o responsável pediu explicitamente a implementação funcional das quatro histórias, avançando além da etapa de preparação. O estado entregue está registrado ao final deste documento; não aplicar a migration em banco operacional ou desconhecido.

## Fonte e critérios

Fonte: `cartoes_UNICA_PLANILHA_DUPLEX.xlsx`, aba `Imprimir`, fora do monorepo. Conteúdo transcrito abaixo para um clone autocontido, com acentuação normalizada. Frentes US-27/28: A314:A324 e H314:H324; versos: H339:H349 e A339:A349. Frentes US-29/30: A351:A361 e H351:H361; versos: H376:H386 e A376:A386. Os versos da impressão duplex têm posições invertidas: conferir o identificador, não a coluna.

### US-27 — preço e disponibilidade (5 pontos)

Como administrador, eu quero alterar preço e disponibilidade dos itens para refletir mudanças do restaurante. O administrador pode atualizar valores e retirar itens indisponíveis do cardápio.

Critérios de aceite:
- Permitir editar preço.
- Permitir alterar disponibilidade.
- Itens indisponíveis não devem poder ser pedidos.
- Alterações devem refletir no cardápio do cliente.

Tarefas do cartão: implementar tela de edição conforme Figma; criar/ajustar endpoint PATCH de item; atualizar cache/listagem após edição; validar preço positivo e status válido; testar impacto da indisponibilidade no pedido.

### US-28 — comandas abertas (3 pontos)

Como gerente, eu quero visualizar comandas abertas para acompanhar o movimento do restaurante. O gerente acompanha em tempo real as comandas ativas, mesas ocupadas e valores parciais.

Critérios de aceite:
- Listar comandas abertas.
- Mostrar mesa e horário de abertura.
- Mostrar total parcial da comanda.
- Comandas finalizadas não devem aparecer como abertas.

Tarefas do cartão: implementar dashboard operacional conforme Figma; consumir endpoint de comandas abertas; filtrar status ativo; calcular/exibir total parcial por comanda; testar listagem com comandas abertas e finalizadas.

### US-29 — gestão de itens (20 pontos)

Como gerente, eu quero gerenciar itens do cardápio para manter produtos, preços e disponibilidade atualizados. O gerente deve ter uma visão completa dos produtos cadastrados, podendo consultar, editar e inativar itens do cardápio.

Critérios de aceite:
- Listar todos os itens do cardápio.
- Permitir editar dados de um item existente.
- Permitir ativar ou inativar um item.
- Alterações devem refletir no cardápio exibido ao cliente.

Tarefas do cartão: implementar painel conforme Figma; consumir listagem de produtos; criar/ajustar endpoints de edição e ativação/inativação; validar preço, descrição, categoria, setor e status; testar atualização no cardápio do tablet.

### US-30 — desempenho dos produtos (20 pontos)

Como gerente, eu quero consultar o desempenho dos itens do cardápio para decidir quais produtos manter, ajustar ou remover. O gerente visualiza quais produtos foram mais pedidos a partir dos itens registrados nas comandas.

Critérios de aceite:
- Listar produtos pedidos em um período.
- Mostrar quantidade vendida por produto.
- Permitir filtrar por categoria ou setor.
- Considerar apenas pedidos vinculados a comandas válidas.

Tarefas do cartão: implementar relatório conforme Figma; criar query agregada usando produto, item_pedido, pedido e comanda; criar/ajustar endpoint com período/categoria/setor; calcular quantidade vendida e total por produto; testar agregação com dados conhecidos no banco.

## Decisões confirmadas pelo responsável — 28/11/2026

- Reaproveitar a implementação de produtos da Sprint 4 nas US-27/29, revisando critérios e completando lacunas. Não criar outro CRUD ou aplicativo.
- US-28/30 pertencem ao app Administração existente, sem login, somente na rede interna. Adaptar telas ao padrão atual onde o Figma não detalhar o fluxo. Isso não autoriza expor rotas na internet; CORS não limita rede por si só.
- Preço de produto deve ser **maior que zero** na Sprint 5, substituindo a aceitação atual de zero. Essa mudança fica para a implementação, incluindo cadastro, edição, interface e testes; não alterar o validador monetário genérico usado por taxas de forma indiscriminada.
- US-30 conta somente comandas pagas e usa a **data do pagamento** para o período. Conta solicitada e fechamento manual sem pagamento não são venda.
- Guardar categoria e setor históricos no momento da confirmação de cada novo item. Edição posterior do cadastro não deve mudar a classificação da venda passada.
- Nos pedidos antigos sem esses campos, mostrar **“Histórico não registrado”**. Não preencher com o cadastro atual nem inventar o passado. Esses registros continuam no relatório sem filtro de classificação; um filtro por categoria/setor conhecido não deve atribuí-los a esse grupo.
- Preservar decisões anteriores: snapshots de nome/preço, exclusão lógica de produtos, múltiplas comandas por mesa, pagamento individual, bloqueio de mudança de setor com itens não entregues e bloqueio de conta zerada.

## Diagnóstico da base

| História | Evidência atual | Trabalho restante |
|---|---|---|
| US-27 | `apps/administracao/src/Produtos.tsx` edita preço/disponibilidade; `apps/api/src/modules/administracao/produtos.ts` persiste e lista produtos não excluídos, inclusive inativos. | Exigir preço positivo, verificar atualização do tablet e rejeição de item tornado indisponível enquanto está no carrinho. |
| US-28 | Administração tem navegação Comandas desabilitada. Garçom já consulta comandas por mesa; caixa lista contas solicitadas. | Visão conjunta de todas as comandas ativas com atualização automática; lista do caixa não cobre esta história. |
| US-29 | Formulário edita nome, descrição, preço, categoria, setor, disponibilidade e foto. Exclusão é lógica. | Validar critérios completos, estados de erro e atualização do cardápio; reaproveitar tudo que já funciona. |
| US-30 | Navegação Relatórios desabilitada; não foi localizado relatório agregado nos módulos atuais. ItemPedido guarda nome/preço, mas não categoria/setor. | Snapshot histórico adicional, migration incremental sem backfill fictício, agregação de vendas pagas, filtros e interface. |

`tests/sprint4-mysql.test.ts` já verifica edição/exclusão preservando consumo/histórico e usa produto gratuito para testar conta zerada. Ao exigir preço positivo, adaptar esse cenário para um registro legado criado diretamente no banco descartável; preservar a proteção de conta zerada. A base tem testes de cadastro e indisponibilidade, mas isso não substitui a validação final dos quatro cartões.

## Desenho técnico proposto para implementação

As propostas abaixo não são contratos já publicados. Usar API comum, `packages/contracts`, `packages/api-client` e componentes existentes. Não acrescentar dependências, apps ou bancos separados.

### Comandas abertas

- Proposta: GET `/administracao/comandas`, retornando identificação da comanda, mesa pública, abertura, status e total parcial calculado no servidor.
- Reutilizar definição de atividade: `ABERTA`, `EM_CONSUMO`, `CONTA_SOLICITADA`, sem data de fechamento. Excluir `PAGA` e `FECHADA`; não filtrar apenas `ABERTA`.
- Total parcial é consumo confirmado, inclusive itens ainda em preparo, pelos preços preservados dos itens; não inclui carrinho nem taxas de pré-conta. Usar Decimal/centavos, sem recalcular pelo cadastro editado.
- Contar mesas distintas para o indicador de ocupação, evitando contar duas comandas na mesma mesa como duas mesas. Manter comandas sem consumo com total zero.
- Preferir atualização automática seguindo o padrão operacional existente, com snapshot/reconciliação e indicação de falha; não aparentar tempo real com uma consulta única. Pagamento, abertura e pedido devem refletir na lista.

### Relatório de desempenho

- Proposta: GET `/administracao/relatorios/produtos?inicio=YYYY-MM-DD&fim=YYYY-MM-DD&categoria=...&setor=...`.
- Datas representam dias do restaurante em `America/Sao_Paulo`; converter para intervalo com início inclusivo e início do dia seguinte ao fim exclusivo. Validar datas reais e ordem, sem depender do fuso da máquina. Conferir a convenção efetiva de persistência dos DateTime na implementação.
- Relacionar pagamento único, comanda paga, pedidos e itens. Agregar `SUM(quantidade)` e soma de quantidade × preço histórico por produto, com filtros históricos aplicados antes da agregação. Não contar linhas como unidades nem multiplicar resultados por joins de pré-contas/cobranças.
- Total por produto representa consumo, sem ratear taxas sobre os produtos. Não chamar esse total de lucro ou faturamento líquido. Ordenação proposta: quantidade decrescente, desempate estável por produto.
- Produtos inativos/excluídos permanecem nas vendas históricas; produto sem venda no período não precisa de linha. Não juntar produtos diferentes só porque têm o mesmo nome.
- Migration futura: campos históricos anuláveis em ItemPedido para categoria (chave e nome) e setor. Preencher novos itens na mesma transação que nome/preço. Não usar relação mutável como única fonte histórica nem atualizar snapshots ao editar produto.
- Oferecer categorias históricas na filtragem, inclusive inativas, e apresentar ausência de classificação como “Histórico não registrado”. Não reconstruir categoria/setor antigos a partir do cadastro ou do status do item.
- Preservar a limitação já documentada de preços legados: a migration anterior registrou valores disponíveis, não recuperou preços desconhecidos.
- Respostas sem vendas devem ser vazias com total zero; falha de API deve aparecer como falha, nunca como ausência de vendas.

## Sequência e tarefas

1. Conferir a base e os critérios US-27/29; ajustar validação de preço e atualização do cardápio mantendo o formulário compartilhado.
2. Definir DTOs e serviço da US-28; conectar Comandas e seus indicadores à API, com estados carregando/vazio/erro e atualização automática.
3. Preparar snapshot de categoria/setor e migration incremental para US-30; revisar efeito em confirmação de pedidos e compatibilidade do legado.
4. Implementar e validar query da US-30 com dados conhecidos; conectar período, categoria e setor em Relatórios.
5. Testar integração, atualizar contratos finais e registrar evidência por critério antes de dar aceite.

US-27/29 compartilham trabalho e não justificam duplicar serviços. US-28 pode avançar independentemente do relatório. US-30 depende dos snapshots novos e das regras confirmadas de pagamento e legado. Os pontos originais somam 48, mesmo com trabalho adiantado; não reestimar sem negociação.

## Verificações previstas

- US-27/29: preço zero/negativo/mais de duas casas; campos inválidos; produto e categoria inativos; reativação; edição durante carrinho aberto; indisponibilidade concorrente com confirmação; conservação do preço/nome e da classificação dos itens anteriores.
- US-28: múltiplas comandas na mesma mesa, comanda sem pedidos, todos os status ativos, pagamento de uma sem esconder a outra, exclusão de encerradas, atualização após novo pedido, falha e recuperação da API.
- US-30: unidades e valores conhecidos; pagamento em dia diferente do pedido; limites de meia-noite; datas inválidas; filtros separados/combinados; produto renomeado/reclassificado/inativado/excluído; histórico ausente; fechamento manual e contas não pagas excluídos; taxas não incorporadas ao consumo por produto; nenhuma duplicação após várias pré-contas.
- Após implementação: `npm run check`, suítes MySQL pertinentes em banco descartável e validação visual desktop/tablet. Não aplicar migrations no banco operacional como parte da preparação.

## Referências visuais e limites

Ver [figma-sprint-05.md](figma-sprint-05.md). A preparação não ativa telas com dados fictícios. Reutilizar Administração e as telas reais de Produtos; não recriar o aplicativo. Gráficos adicionais, exportação de relatórios, estoque, lucro, estorno e autenticação individual não constam destes cartões.

Instruções de continuidade: `.agents/agents/api-sprint5.md` e AGENTS dos módulos. Novas dúvidas de negócio devem ser levadas ao responsável; propostas técnicas não autorizam inventar critérios de aceite.

## Entrega funcional — 30/11/2026

- **US-27/29:** formulário e persistência existentes de Produtos foram mantidos; a API agora rejeita preço zero/negativo e a tela informa o mínimo de R$ 0,01. A confirmação de pedido já revalida disponibilidade no servidor, inclusive quando o item ficou indisponível com o carrinho aberto.
- **US-28:** Administração habilita Comandas, com consulta agregada pela API, total parcial dos itens confirmados por snapshots de preço, mesas distintas e atualização/reconciliação a cada cinco segundos. A tela mostra carregamento, vazio e falha de API.
- **US-30:** Administração habilita Relatórios. A API considera somente comandas pagas e filtra pela data do pagamento, em dias de `America/Sao_Paulo`; agrega unidades e consumo pelos preços históricos, sem taxas. Filtros usam classificação histórica e os registros antigos sem classificação aparecem como “Histórico não registrado”.
- **Persistência:** migration incremental `20261130000000_sprint5_historico_produtos` acrescenta snapshots anuláveis de chave/nome de categoria e setor em `ItemPedido`; novos itens os recebem na transação de confirmação. A migration não faz backfill; foi validada em bancos descartáveis durante a revisão.
- **Rotas:** `GET /administracao/comandas`; `GET /administracao/relatorios/produtos?inicio=YYYY-MM-DD&fim=YYYY-MM-DD&categoria=...&setor=...`.
- **Verificação em 30/11/2026:** Node 24.21.0; `npm run check` com `RUN_MYSQL_TESTS=1` e URL local de testes passou: lint, tipos, 49 testes sem skips, builds de todos os apps e schema Prisma. As suítes criam e removem bancos descartáveis, sem aplicar migrations no banco operacional.

## Revisão de aceite — 30/11/2026

- US-27/29: edição e exclusão de produtos, atualização no tablet, validação de preço positivo e preservação do consumo anterior conferidos nos testes de integração e Electron.
- US-28: múltiplas comandas por mesa, total parcial, comanda sem consumo, status ativo e retirada após pagamento conferidos. Electron confirmou a reconciliação automática após quitação.
- US-30: quantidades/valores, filtros históricos separados e combinados, produto excluído/reclassificado, legado sem classificação, exclusão de comandas não pagas, taxas fora do consumo e limites de meia-noite de São Paulo conferidos com dados conhecidos. Datas inválidas são rejeitadas.
- Corrigidos o período apresentado (usa o resultado consultado) e a identidade das linhas quando há renomeação de produto. Fixture de categorias passou a definir explicitamente os nomes esperados.
- `npm run test:sprint4:desktop` ampliado para Comandas/Relatórios: passou com banco/API descartáveis, incluindo relatório de R$ 99,80 sem as taxas do pagamento de R$ 110,89, legado e filtro sem vendas. Capturas de Comandas e Relatórios revisadas; relatório também verificado em 760 px, sem overflow horizontal.
- `node scripts/test-mesas-desktop.mjs`: passou, incluindo cadastro, duplicidade, renumeração, manutenção, bloqueios, exclusão e mapa da recepção. EXTRA-01 permanece fora dos 48 pontos originais.
- Nenhuma lacuna impeditiva de aceite identificada nas quatro histórias. Outros ambientes precisam aplicar as migrations pendentes em destino conhecido e gerar o cliente Prisma antes de iniciar a API.

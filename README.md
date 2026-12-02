# Sistema de restaurante — Grupo 9

**Distribuição Windows e Android:** instaladores do servidor e dos cinco módulos Windows, APKs Mesa/Garçom e configuração de conexão implementados. Consulte o [guia de instalação e compilação](docs/instalacao.md) e o [escopo e critérios de homologação](docs/distribuicao-aplicativos.md). A validação em Windows limpo e Android físico permanece necessária antes do uso em atendimento real.

**História extra — Mesas:** Administração oferece mapa compartilhado com a recepção, cadastro, edição do número, manutenção e exclusão com histórico preservado. Mesas com comandas abertas não podem ser alteradas/excluídas. [Critérios, execução e testes](docs/historia-extra-mesas.md). Nos outros ambientes, conferir o banco e aplicar `db:deploy`, gerar o cliente com `db:generate` e reiniciar a API.

**Sprint 5 implementada — 30/11/2026:** US-27/28/29/30 (48 pontos). Administração inclui gestão de produtos com preço mínimo, acompanhamento de comandas abertas e relatório de desempenho sobre comandas pagas. [Critérios, contratos e migration](docs/sprint-05.md) e [referências visuais](docs/figma-sprint-05.md). A migration incremental aguarda aplicação somente em banco de desenvolvimento conhecido.

**Sprint 4 finalizada em 26/11/2026:** US-20/22/23/24/25/26 (50 pontos), com produtos/setor, fechamento, caixa, pré-conta, taxas, pagamentos e liberação da mesa. Consulte [contratos, migration e execução](docs/sprint-04.md#entrega-funcional--25112026).

**Sprint 3 integrada.** Cozinha e bar avançam o preparo até PRONTO. O garçom recebe chamados e retirada, confirma a entrega e consulta o consumo por mesa/comanda. O cliente acompanha os pedidos, chama o garçom e consulta o extrato da própria comanda. A administração gerencia categorias persistidas.

Em um novo ambiente de desenvolvimento, confira o destino e aplique as migrations de categorias e chamados antes de iniciar a API. Execute `npm run db:generate` para atualizar o cliente Prisma. Garçom usa a API na porta 3333 do mesmo host no navegador. Configure `VITE_API_URL` para outro endereço e autorize as origens internas em `CORS_ORIGINS` (garçom 5177, administração 5178).

Verificações: `npm run check`; `RUN_MYSQL_TESTS=1` com `TEST_DATABASE_URL` local para integração; `npm run test:sprint3:desktop` após build, com a mesma variável, testa interfaces Electron ocultas contra banco/API descartáveis. Veja contratos finais em `docs/contratos-api.md` e resultados em `docs/sprint-03.md`.

Monorepo com API Node/Express e aplicativos React/Electron separados. Sprint 2: os painéis da cozinha (US-12) e do bar (US-13) estão implementados sobre a base da Sprint 1. Mesa, recepção, cozinha e bar compartilham a mesma API e o banco MySQL.

## Começar

Pré-requisitos: **Node 24 LTS**, npm 10 ou superior; MySQL 8 para trabalhar com persistência. O Node 20.17 encontrado nesta máquina é antigo para esta base. Confira `node --version` antes de instalar. Não há instalação global de Electron ou Prisma.

Na pasta `sistema-restaurante`:

```sh
npm ci
npm run setup
npm run setup:sprint
npm run dev
```

`setup` copia os exemplos de ambiente sem sobrescrever arquivos existentes. `setup:sprint` provisiona credenciais locais da recepção e da mesa 1, fora da interface React. Configure o banco e aplique as migrations em um banco de desenvolvimento conhecido antes de usar os atendimentos. `dev` inicia a API, os apps desktop e o servidor web móvel do garçom. O telefone deve estar na mesma rede local; abra no navegador o endereço de rede exibido pelo Vite. Garçom e Administração estão integrados à API da Sprint 3. Cozinha e bar consultam suas filas sem login e atualizam por SSE; confira [execução, migration e testes das US-12/13](docs/us-12-us-13.md).

Ao trocar de branch ou receber alterações de dependências, execute `npm ci` novamente na raiz `sistema-restaurante`. Isso atualiza os vínculos dos pacotes internos, incluindo `@restaurante/desktop`. A inicialização verifica a versão do Node e esse pacote antes de abrir as janelas.

Para executar separadamente, use um terminal para cada comando:

```sh
npm run dev:api
npm run dev:recepcao
npm run dev:mesa
npm run dev:cozinha
npm run dev:bar
npm run dev:administracao
npm run dev:garcom
npm run dev:caixa
```

Garçom roda em uma janela Electron com proporções de celular e também pode ser aberto pelo navegador do telefone na rede local usando o endereço `Network` exibido pelo Vite. Administração também roda em Electron.

Caixa usa a porta 5179 e integra contas, pré-contas e pagamentos à API comum. `npm run dev` também o inicia. Após atualizar a branch, execute `npm ci` para reconhecer o workspace novo. Para API em outro host, configure `VITE_API_URL` no ambiente do caixa (exemplo em `apps/caixa/.env.example`). Acrescente `http://localhost:5179` às origens de desenvolvimento em `CORS_ORIGINS` para consumir a API; o exemplo foi atualizado, arquivos `.env` existentes não são sobrescritos.

## API da sprint 1

A API do Felipe está integrada às telas de cadastro/busca, abertura, mapa e gerenciamento de mesas, identificação por QR/código e saída da sessão. Veja [contratos da API](docs/contratos-api.md) e [configuração e demonstração das interfaces](docs/interfaces.md). GET /acessos/mesa revalida o acesso temporário. Configure RECEPCAO_API_TOKEN e MESA_DEVICE_TOKENS em apps/api/.env e provisione as credenciais desktop. Gere o cliente com `npm run db:generate` e aplique migrations somente após conferir o banco de destino.

## Banco

Crie um banco **de desenvolvimento** chamado `gerenciamento_restaurante` e configure `DATABASE_URL` em `apps/api/.env`. Credenciais não são incluídas nos frontends.

```sh
npm run db:deploy
npm run db:seed
```

`db:deploy` aplica migrations pendentes; não execute contra um banco desconhecido. O seed cria seis mesas se faltarem e preserva as existentes. Não cria cartões ou clientes: a nova modelagem de cartões e os cadastros pertencem à sprint. Bancos que já aplicaram a migration inicial mantêm o mesmo histórico, agora em `apps/api/prisma`.

`GET http://127.0.0.1:3333/api/health` verifica o processo. `GET /api/ready` consulta o banco e retorna 503 quando indisponível. Não confundir servidor iniciado com banco conectado.

## Comandos

| Comando | Objetivo |
|---|---|
| `npm run check` | Lint, tipos, testes, builds e validação do schema |
| `npm run build` | Gera API em `dist` e interfaces em `dist` de cada app |
| `npm start -w @restaurante/api` | Inicia API compilada |
| `npm start -w @restaurante/recepcao` | Abre interface compilada no Electron |
| `npm start -w @restaurante/mesa` | Abre interface compilada no Electron |
| `npm run package:recepcao` | Gera pasta executável desktop da recepção |
| `npm run package:mesa` | Gera pasta executável desktop da mesa |
| `npm run package:cozinha` | Gera pasta executável desktop da cozinha |
| `npm run package:bar` | Gera pasta executável desktop do bar |
| `npm run package:administracao` | Gera pasta executável desktop da administração |
| `npm run package:caixa` | Gera pasta executável desktop do caixa |
| `npm run db:generate` | Gera cliente Prisma após mudança de schema |
| `npm run db:migrate` | Cria/aplica migration em banco de desenvolvimento |
| `npm run db:studio` | Abre inspeção local do banco |

Os comandos `package:*` geram distribuição em pasta (`release/`), ainda sem instalador assinado. O backend é executado separadamente e não é embutido nos aplicativos.

## Organização e continuidade

- [Arquitetura e expansão](docs/arquitetura.md)
- [Sprint 4: histórias, implementação e execução](docs/sprint-04.md)
- [US-12 e US-13: cozinha e bar](docs/us-12-us-13.md)
- [Sprint 3: preparação das US-14 a US-19 e US-21](docs/sprint-03.md)
- [Interfaces, configuração desktop e demonstração da sprint](docs/interfaces.md)
- [Ambiente e dois computadores](docs/ambiente.md)
- [Sprint 01 e divisão entre cinco integrantes](docs/sprint-01.md)
- [Contratos da API](docs/contratos-api.md)
- [Modelagem e migration da sprint](docs/banco.md)

`apps/api` contém o backend único. Os aplicativos compartilham contratos, cliente HTTP e componentes operacionais. O legado em `legacy/nextjs` não é executado.

Caixa e produtos estão funcionais. Antes de executar, gere o cliente Prisma e aplique `20261125000000_fechamento_pagamento` somente em banco conhecido de desenvolvimento. Banco compartilhado do grupo não foi migrado nesta entrega.

## Ajustes de gestão — 26/11/2026

Administração permite editar nome, descrição, preço, categoria, setor, disponibilidade e foto de produtos; a exclusão preserva pedidos antigos. Categorias sem produtos vinculados podem ser excluídas. O Caixa oferece histórico recolhido, lista resumida e detalhes dos pagamentos. Conta com consumo zero é bloqueada.

Após atualizar, execute `npm run db:generate` e, no banco de desenvolvimento conferido, `npm run db:deploy`, antes de reiniciar `npm run dev`. A migration `20261126000000_gestao_produtos` adiciona foto/exclusão e snapshots de nome/preço dos itens. Os valores antigos são inicializados pelo cadastro disponível na migração; pagamentos já emitidos usam seus próprios documentos persistidos. Fotos enviadas (PNG/JPEG/WebP até 5 MB) ficam em `assets/cardapio/uploads/`, ignoradas pelo Git e incluídas no backup da instalação.

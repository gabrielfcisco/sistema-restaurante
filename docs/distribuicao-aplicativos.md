# Distribuição Windows e Android

Plano técnico preparado em 30/11/2026 na branch local `finalizacao-apps`, seguido de implementação autorizada pelo responsável. O histórico de planejamento abaixo registra decisões e critérios; não autoriza alterar o banco operacional. Instruções atuais de instalação e compilação em [instalação](instalacao.md).

## Implementação em 01/12/2026

Correção do servidor 0.2.1: o teste inicial dentro de `release/` permitia resolver `@restaurante/contracts` no workspace pai, mascarando sua ausência na instalação. A falha foi reproduzida fora do repositório e o pacote passou a ser incorporado ao build via `noExternal`. O novo teste externo passou com a API corrigida. `npm run check` passou (34 testes, 5 suítes MySQL opcionais ignoradas nessa execução); os 51 testes completos abaixo são do ciclo anterior, não da instalação no PC do usuário. O novo instalador permite retomar a falha após provisionamento do banco, sem reinicializá-lo. A confirmação final do serviço instalado depende da execução do instalador corrigido.

Dois instaladores Windows x64 e dois APKs release implementados. Conexão persistente antes de inicializar HTTP/SSE; bridge desktop e plugin Android preservam credenciais fora do frontend. Servidor inclui Node/MySQL, migrations, WinSW, painel e firewall limitado à rede privada. Dados ficam fora dos binários e a desinstalação os preserva. Login e backup continuam fora do escopo.

`npm run check` passou; a execução adicional com MySQL descartável passou os 51 testes sem ignorados. Os cinco pacotes ASAR passaram abertura, configuração e persistência; APKs foram compilados e suas assinaturas verificadas. Instalação dos serviços/reinício em Windows limpo e testes em Android físico ainda não foram homologados. Não tratar geração dos arquivos como aprovação para atendimento real.

A atualização compatível de dependências foi aplicada sem forçar troca de versão principal. A auditoria ainda aponta dependências de ferramentas de empacotamento e `effect` transitivo do CLI Prisma (GHSA-7589-6fvf-x4pw); o CLI acompanha o servidor para migrations. A correção automática proposta exigia mudança incompatível e não foi aplicada. Reavaliar esse alerta antes da homologação de produção.

## Decisões confirmadas

- Um PC Windows hospeda API e MySQL e pode executar também Caixa e Recepção. Na faculdade, os módulos desktop podem funcionar todos nesse PC.
- Windows: Recepção, Caixa, Administração, Cozinha e Bar. Android: Mesa e Garçom, em APKs separados.
- Ambientes informados pelo responsável: Windows 11 e Android 17. São os alvos de teste inicial; a arquitetura do PC ainda precisa ser verificada. Não representam uma definição de versão mínima suportada.
- Um instalador do Servidor; outro dos Aplicativos Windows, com seleção de módulos e atalhos individuais.
- Rede local, sem dependência de internet durante a operação. Não há fila de pedidos/pagamentos offline nesta etapa.
- Login de funcionários e backup ficam fora do escopo por decisão do responsável. Não acrescentar esses fluxos ao painel.
- Preservar o código e o fluxo existentes de troca de mesa. Isso não substitui o provisionamento técnico da credencial do dispositivo.

## Diagnóstico do repositório

| Área | Base existente | Trabalho necessário |
|---|---|---|
| Windows | Electron e `electron-builder --dir` nos apps; isolamento do renderer | Verificar pacote fora do monorepo e montar instalador com componentes |
| Conexão | Bridge em `packages/desktop`; alguns apps usam `VITE_API_URL`/localhost; Garçom deduz hostname | Configuração persistente em tempo de execução, antes de criar clientes HTTP/SSE |
| Servidor | API compilada com tsup, iniciada por Node; health e readiness | Distribuir runtime/dependências e registrar serviço Windows; painel separado |
| Banco | MySQL/Prisma e migrations incrementais | Provisionamento de instalação nova e procedimento explícito para instalação existente |
| Fotos | Caminho relativo no banco; diretório calculado a partir do código em `imagens.ts` | Diretório de dados configurável, fora dos binários, preservando caminhos relativos |
| Android | React/Vite; adaptador de câmera web em Mesa; Garçom responsivo | Projetos Capacitor, configuração nativa, credenciais, permissões e APKs assinados |
| Atualizações | Migrations e builds disponíveis | Versões, compatibilidade API/apps e atualização preservando configuração, fotos e banco |

Fontes locais: packages dos apps, `packages/desktop/src/{index,transport}.mjs`, `apps/api/src/server.ts`, `apps/api/src/imagens.ts`, `apps/api/prisma.config.ts`, `apps/mesa/src/platform/camera.ts` e `apps/garcom/src/App.tsx`.

## Desenho proposto

### Servidor Windows

Distribuir a API existente com runtime Node privado e dependências de produção necessárias, incluindo cliente Prisma gerado e ferramentas de migration. Não exigir Node/npm global nem usar Vite/tsx de desenvolvimento na instalação.

API como serviço Windows, com WinSW como candidato a wrapper; MySQL como serviço separado. Fixar versões e verificar requisitos/licenças dos binários antes de redistribuir. Serviço da API depende do banco e precisa recuperar conexão após reinício. O fechamento do painel não encerra os serviços.

Painel local: estado dos serviços, teste real de readiness, versão, endereço de conexão, iniciar/parar/reiniciar e diagnóstico resumido. Comandos de controle ficam locais, com elevação do Windows quando necessária; não criar endpoint remoto de execução de comandos. Logs com rotação, sem tokens ou dados pessoais.

Binários em Program Files; banco, fotos, configurações e logs em uma pasta própria sob ProgramData, com permissões adequadas ao serviço. Credenciais geradas por instalação; usuário de banco da aplicação separado do provisionamento. MySQL acessível somente no PC central; somente a API atende a rede local. Regra de firewall limitada à rede privada/sub-rede local.

No PC atual, detectar MySQL/portas/diretórios existentes e não reinstalar, reinicializar ou migrar o banco automaticamente. Preparar primeiro ambiente isolado. Adoção dos dados atuais será procedimento próprio, após identificar a instância correta.

### Aplicativos Windows

Manter os cinco apps Electron separados. Proposta: usar as pastas produzidas por electron-builder como entrada de um instalador Inno Setup com seleção de componentes. Primeiro validar um pacote para verificar workspaces/dependências, caminhos e inicialização sem o repositório.

Primeiro uso permite informar servidor e testar conexão. No PC central, localhost é uma opção; nos demais, endereço do PC central. Persistir configuração fora dos binários, por usuário, e permitir corrigir o endereço sem recompilar. Recriar HTTP/SSE ao trocar servidor e limpar sessões incompatíveis; não reenviar operações ao servidor errado.

Recepção conserva sua credencial de instalação. A ausência de login de funcionários não autoriza remover tokens existentes. O mecanismo de provisionamento deve fornecer as credenciais sem editar JSON manualmente e sem incluí-las no instalador universal.

### Android

Usar Capacitor para reaproveitar React/Vite de Mesa e Garçom, com conteúdo empacotado no APK. Não carregar a interface a partir de um servidor Vite nem adaptar Electron para Android.

Configurar servidor no primeiro uso. Mesa precisa de armazenamento privado da credencial de dispositivo, preservando autenticação por cartão/sessão e troca de mesa atual. Adaptar apenas a integração de plataforma; não criar regras de pedidos no código nativo.

Validar câmera/QR, digitação alternativa, teclado, botão Voltar, suspensão/retomada e reconexão SSE. Retomar o app exige reconciliar estado com a API. Não prometer notificações ou funcionamento contínuo em segundo plano nesta entrega.

A política de HTTP local/HTTPS exige uma prova real no WebView: Android possui restrições de tráfego sem TLS e não basta copiar a configuração do navegador. Definir transporte e configuração de confiança antes de fechar o APK de distribuição; não desabilitar validação de certificados genericamente.

Gerar APKs release com identificadores estáveis e assinatura preservada entre atualizações. Guardar chaves/senhas fora do Git. A versão mínima Android será definida após conhecer os dispositivos e selecionar a versão compatível do Capacitor.

### Instalação e atualização

Instalação nova: conferir requisitos e conflitos, provisionar banco exclusivo, aplicar migrations e dados iniciais mínimos, configurar credenciais, registrar serviços e testar readiness. Não levar `.env`, dados reais ou configurações desta máquina nos pacotes.

Atualização inicial será manual por novo instalador/APK. Preservar dados, fotos, configuração e credenciais; não executar seed que sobrescreva cadastros. Aplicar migrations em janela sem atendimento e somente na instância identificada. Falha de migration interrompe atualização; não anunciar sucesso nem prometer downgrade automático de schema. Sem backup, não há garantia de recuperação de uma atualização destrutiva — não introduzir migrations destrutivas neste trabalho.

Desinstalação remove binários, atalhos e serviços próprios, preservando os dados por padrão. Não remover MySQL compartilhado com outros sistemas. Não incluir serviço de atualização automática nesta primeira entrega.

## Sequência de implementação

1. **Conexão e caminhos:** configuração compartilhada em tempo de execução, provisionamento de credenciais e diretórios persistentes. Provar dois PCs apontando para a mesma API.
2. **Servidor:** pacote independente, serviços e painel local; instalação isolada com MySQL e reinício do Windows.
3. **Windows:** empacotar os cinco módulos e criar seleção no instalador; validar usuário sem Node e sem repositório.
4. **Android:** prova de conectividade e câmera em aparelho real, seguida dos dois APKs release e teste de atualização.
5. **Entrega integrada:** validar instalação limpa, atualização, desinstalação preservando dados e fluxo completo entre dispositivos; escrever guia de instalação/operação.

Cada fase deve produzir resultado testável antes da seguinte. Não publicar na main nem aplicar no banco atual como consequência de escrever este plano.

## Critérios de conclusão

- Windows limpo instala e executa sem terminal, Node global ou checkout; módulos escolhidos recebem atalhos corretos.
- PC central reinicia e atende clientes antes de abrir o painel; fechar painel/caixa não derruba servidor.
- Cliente em outro PC e Android configuram servidor sem recompilação. Endereço errado, banco parado e servidor desligado têm mensagens distintas e recuperação verificável.
- Mesa envia pedido; Cozinha/Bar preparam; Garçom entrega; Caixa paga; Administração reflete valores e histórico, inclusive em dispositivos distintos.
- Interrupção/reconexão não duplica pedidos nem pagamentos; não mostra sucesso para operação não confirmada.
- APK release instala, acessa câmera com consentimento, retoma após suspensão e atualiza mantendo configuração; teste em Android real obrigatório.
- Atualização preserva dados e fotos; desinstalação não apaga banco; conflito com MySQL existente não modifica a instalação alheia.
- `npm run check`, testes MySQL descartáveis e testes dos pacotes passam. Testes em desenvolvimento não substituem testes dos instaladores.

## Informações necessárias antes de fechar compatibilidade

- Windows 11 e Android 17 confirmados pelo responsável. Verificar arquitetura do PC e compatibilidade das ferramentas antes de fixar requisitos mínimos; Windows x64 é apenas alvo inicial proposto.
- Identidade visual/nome definitivo dos instaladores e responsável por guardar as chaves de assinatura. Certificado Windows ainda não definido; não prometer instalador assinado ou ausência de avisos do sistema.
- Endereço estável do PC central (reserva DHCP ou configuração da rede) e decisão de transporte após prova Android.

## Referências técnicas consultadas

- [Capacitor em projeto web existente](https://capacitorjs.com/docs/getting-started) e [Android](https://capacitorjs.com/docs/android).
- [Inno Setup: componentes](https://jrsoftware.org/ishelp/topic_componentstasksparams.htm).
- [WinSW](https://github.com/winsw/winsw).
- [MySQL: distribuição ZIP Windows](https://dev.mysql.com/doc/refman/8.0/en/windows-install-archive.html) e [serviço Windows](https://dev.mysql.com/doc/refman/8.0/en/windows-start-service.html).
- [Android: configuração de rede](https://developer.android.com/privacy-and-security/security-config) e [assinatura de apps](https://developer.android.com/studio/publish/app-signing).

As referências fundamentam a proposta; versões finais, requisitos e redistribuição serão conferidos na implementação.

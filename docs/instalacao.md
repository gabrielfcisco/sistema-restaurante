# Instalação — Restaurante Grupo 9

Servidor 0.2.1 e aplicativos 0.2.0, Windows 11 x64 e Android 17. A instalação funciona na rede local; não é necessário Node, npm, Java ou o repositório nos dispositivos finais. Internet é necessária para preparar as ferramentas de compilação, não para o atendimento. Sem pedidos offline, login de funcionários ou backup automático, conforme escopo aprovado.

## Arquivos

- `release/instaladores/Restaurante-Servidor-0.2.1.exe`: API, MySQL próprio, serviços automáticos e painel de controle.
- `release/instaladores/Restaurante-Aplicativos-0.2.0.exe`: seleção de Recepção, Caixa, Administração, Cozinha e Bar.
- `release/android/Restaurante-mesa-0.2.0.apk` e `Restaurante-garcom-0.2.0.apk`: APKs release assinados com chave local persistente.

Os instaladores Windows não têm assinatura de editor comercial; o Windows pode solicitar confirmação de origem. Não desative a proteção do sistema globalmente. Confirme a procedência dos arquivos.

## PC central

1. Use uma rede privada confiável. Reserve um endereço IP para o PC central no roteador e mantenha o PC ligado, sem suspensão durante o atendimento.
2. Encerre o servidor de desenvolvimento se estiver usando a porta 3333. Execute o instalador **Servidor** como administrador. Ele provisiona um MySQL exclusivo em `127.0.0.1:33306`, sem alterar o MySQL de desenvolvimento na porta 3306.
3. Abra **Restaurante Servidor**. O painel mostra o estado real da API/banco, endereços de acesso, comandos de iniciar/parar/reiniciar, diagnóstico e credenciais.
4. Instale **Aplicativos** nesse PC e selecione Caixa, Recepção ou os módulos desejados. O mesmo PC pode operar esses módulos e hospedar o servidor.
5. No primeiro uso informe `http://127.0.0.1:3333/api`, teste e salve. Na Recepção, copie a credencial fornecida pelo painel do servidor.

O serviço `RestauranteApi` depende de `RestauranteMySQL`; ambos iniciam com o Windows. Fechar o painel ou o Caixa não encerra o servidor. O painel requer elevação administrativa para controlar serviços e mostrar credenciais.

Dados, fotos, logs e configuração ficam em `%ProgramData%\RestauranteGrupo9`, com acesso restrito a administradores e SYSTEM. Banco inicial contém somente a mesa 1 e categorias das migrations; não inclui clientes ou cardápio de demonstração. Cadastre produtos, mesas e cartões pelos fluxos existentes.

## Outros computadores e Android

Na Mesa, o botão **Conexão** foi removido. Para reconfigurar, na tela de identificação toque em **Escanear QR Code** e leia um QR cujo conteúdo seja exatamente `admconexao`. Confirme a abertura e configure endereço/credencial no diálogo habitual. O comando funciona mesmo sem acesso ao servidor e não é acionado pela digitação manual. Guarde esse QR com os responsáveis pela configuração. No primeiro uso, o diálogo continua abrindo automaticamente. Garçom e demais módulos mantêm o botão Conexão.

Instale os módulos Windows desejados e informe o endereço **do PC central**, por exemplo `http://192.168.1.10:3333/api`. Não use localhost nos outros dispositivos. O botão **Conexão** permite corrigir o endereço; a mudança reinicia a interface e descarta rascunhos locais.

Instale cada APK no Android autorizando a instalação apenas para a origem usada na transferência. Conecte ao mesmo Wi-Fi do servidor e informe seu endereço. Aceite a permissão de rede local solicitada no Android 17. No app Mesa, informe a credencial do dispositivo fornecida pelo painel; para outras mesas, cadastre primeiro a mesa e gere sua credencial informando o número da mesa no painel. A troca de mesa continua usando o código já existente no aplicativo. O Garçom não exige credencial de funcionário.

A Mesa solicita acesso à câmera para ler QR; a digitação do código continua disponível. Configuração e credencial da Mesa são armazenadas pelo código nativo, sem inclusão no APK universal. O conteúdo visual está dentro do APK; o servidor fornece dados e imagens.

O firewall abre somente TCP 3333 para a sub-rede local no perfil Privado. Não encaminhe a porta no roteador para a internet. Rede de convidados/isolamento de clientes Wi-Fi pode impedir a conexão. O MySQL não recebe conexões externas.

## Atualização e diagnóstico

Correção 0.2.1: o servidor 0.2.0 deixou `@restaurante/contracts` como import externo sem distribuí-lo. Isso causava `ERR_MODULE_NOT_FOUND` fora do repositório. A 0.2.1 incorpora o pacote ao JavaScript compilado e testa a inicialização em uma pasta temporária fora do workspace. Para corrigir, execute o instalador 0.2.1 como administrador no mesmo diretório da instalação anterior, sem desinstalar ou apagar dados; depois abra o painel e confira **Pronto para atender**. Não é necessário reinstalar os aplicativos Windows nem os APKs.

O instalador pode retomar uma instalação marcada como incompleta somente quando o MySQL já foi provisionado, tem serviço registrado e não conserva o arquivo SQL de inicialização. Confere a autenticação, reaplica apenas migrations pendentes e cria a mesa inicial somente se a tabela estiver vazia; não recria o banco nem troca credenciais.

Atualize fora do horário de atendimento usando o novo instalador. As migrations são aplicadas à instância identificada; o instalador preserva dados e fotos. Desinstalar remove serviços/binários, mas preserva `%ProgramData%\RestauranteGrupo9`. Não apague essa pasta para tentar corrigir um erro. Instalação incompleta interrompe novas tentativas de inicialização para evitar sobrescrever dados; consulte os logs antes de reparar.

O painel oferece diagnóstico e os logs ficam em `%ProgramData%\RestauranteGrupo9\logs`. Conflitos das portas 3333/33306 interrompem uma instalação nova. Para falha de conexão, confira endereço, serviço, rede privada, firewall e permissão Android. Não há recuperação automática de dados nem garantia de reversão de migration.

APKs futuros devem manter o identificador, a chave de assinatura e aumentar `RESTAURANTE_VERSION_CODE`. Preserve `.tools/assinatura/restaurante.jks` e `.tools/assinatura/android.json` em local seguro sob responsabilidade do projeto. Não enviar esses arquivos junto dos APKs ou ao Git; perdê-los impede atualizar a instalação existente com a mesma identidade.

## Compilar novamente

No Windows de desenvolvimento, execute `npm ci` e `npm run db:generate`. Use Node compatível com o projeto, JDK 24, Android SDK com plataforma 37, build-tools 37.0.0 e platform-tools, Inno Setup e MySQL 8.0 para Windows. As ferramentas não são versionadas.

Preparação das entradas do empacotamento:

- `.tools/RestauranteApi.exe`: WinSW 2.12.0, variante NET461, do projeto oficial.
- `.tools/vc_redist.x64.exe`: redistribuível Microsoft Visual C++ x64 oficial.
- `.tools/inno/ISCC.exe`: Inno Setup 7.1.1; alternativamente defina `ISCC`.
- `RESTAURANTE_MYSQL_BIN`: diretório de distribuição MySQL contendo `bin`, `lib`, `share` e `docs`; nunca a pasta de dados.
- `JAVA_HOME`: JDK 24; `ANDROID_HOME`: SDK, com padrão `.tools/android-sdk`.

```powershell
npm.cmd run check
$env:RESTAURANTE_MYSQL_BIN='C:/Program Files/MySQL/MySQL Server 8.0'
npm.cmd run package:server
npm.cmd run package:apps
$env:JAVA_HOME='C:/Program Files/Java/jdk-24'
npm.cmd run package:android
node scripts/test-distribution-server.mjs --desktop --suite
```

O teste de distribuição cria seu próprio banco em `.tools/servidor-teste-*`, exige a porta 33306 livre e não instala serviços. Valida migrations, reexecução, readiness, credenciais, abertura dos ASAR e suíte MySQL. Nunca execute em paralelo com o servidor instalado. Os diretórios temporários ficam ignorados pelo Git para diagnóstico. `node scripts/test-server-standalone.mjs` copia a API e suas dependências para o diretório temporário do Windows, fora do workspace, e verifica inicialização e health sem acessar o banco operacional; esse teste também é obrigatório no empacotamento do servidor.

## Homologação antes de atendimento real

Builds e testes automatizados não comprovam instalação limpa. Ainda é necessário testar, em Windows de homologação, instalação/atualização/desinstalação, reinício automático, permissão de firewall e uso entre PCs; e, em Android físico, instalação, câmera, permissão de rede, botão Voltar, suspensão/reconexão e atualização preservando configuração. Execute o ciclo mesa → preparo → garçom → caixa entre dispositivos antes de usar em um restaurante.

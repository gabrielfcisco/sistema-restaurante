# Distribuição

Implementação autorizada em 30/11/2026. Dois instaladores Windows e APKs Mesa/Garçom. Serviços e banco de distribuição usam nomes/diretórios próprios; nunca substituir a instância de desenvolvimento. Não versionar binários de terceiros, tokens ou chaves de assinatura. Atualização/desinstalação preserva dados. Sem login/backup nesta etapa. Testes de instalação de serviços exigem Windows descartável ou autorização específica para a máquina de operação.

Servidor 0.2.1 incorpora `@restaurante/contracts` via tsup noExternal. O pacote contém valores usados em runtime, não somente tipos. Teste obrigatório fora do repositório em `scripts/test-server-standalone.mjs`; iniciar dentro de release/ não detecta dependências resolvidas pelo workspace pai. Retomada de instalação incompleta nunca pode reinicializar MySQL, substituir credenciais ou remover dados.

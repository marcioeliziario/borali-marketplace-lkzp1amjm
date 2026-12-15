# Borali em homologação

Base 0d6e10b7040544b6647b0fa701996644c5dfc039. Pacote novo, exclusivo para Linux amd64. Não copiar o checkout para o servidor. O .env rastreado na origem fica fora do arquivo de build. Revisar eventuais credenciais históricas com o responsável.

## Preparar no computador de build

Usar Node 24.22.3, pnpm 11.25.0, Git, curl, unzip e Docker Compose v2. A partir desta pasta em checkout limpo, executar

```sh
./prepare.sh
docker compose up --build -d --wait
./smoke.sh
```

O script usa HEAD e aplica a desativação do checkout somente na cópia temporária. PocketBase 0.36.0 com hash fixado, 20 migrações originais e uma exclusiva com cidade fictícia. Usar somente volume novo ou deste ambiente. Sem contas provisionadas. Hooks de cobranças e de testes internos excluídos. Nginx permite consulta e autenticação de usuários, bloqueia gravações de negócio. Esta fase limita a homologação pela interface a leitura.

## VPS e proxy

Transferir apenas esta pasta incluindo .stage por SSH autenticado, conferir hashes e guardar versões em diretórios separados. Registrar estado e respostas dos serviços existentes. Confirmar ausência de colisão de nomes e de rota, arquitetura, caminho real do Caddyfile e como o proxy é recriado.

```sh
export COMPOSE_FILE=compose.yaml:compose.edge.yaml
docker compose config --quiet
docker compose up -d --build --wait
./smoke.sh
```

Sem portas publicadas. Reservar borali-hom_edge ao web e ao Caddy. Conectar apenas o container Caddy confirmado a essa rede e registrar a rede externa na definição persistente do proxy. Preservar as demais redes. Não reiniciar o proxy compartilhado. O banco fica apenas em borali-hom_private.

Salvar cópia com permissões e hash do Caddyfile e da definição do proxy fora da árvore importada. Substituir o IP documental do fragmento pelo CIDR autorizado. Usar DNS direto, sem CDN. Validar candidato completo com caddy validate --adapter caddyfile --config no mesmo ambiente do proxy antes de instalar. Conferir hash original novamente. Aplicar por caddy reload com o arquivo completo, respeitando os bind mounts. Criar A borali-hom para 189.12.115.224 somente se livre, sem substituir registros. Verificar resolução, certificado e 403 externo, 200 interno autorizado e saúde dos demais serviços.

Em falha, desfazer somente o registro criado, restaurar a cópia validada se não houver edição concorrente e recarregar. Desconectar a rede adicional e reverter sua declaração. Parar apenas esta composição com docker compose stop e preservar o volume. Revalidar os demais serviços.

## Backup e restauração

Em janela de manutenção executar ./backup.sh /caminho/privado/nome-unico.tgz com o mesmo COMPOSE_FILE. Há parada breve do banco. Guardar arquivo e .sha256 fora do servidor em armazenamento cifrado. Executar ./restore-test.sh com o mesmo caminho absoluto e arquivo confiável. O teste usa volume temporário, sem rede externa, confirma a cidade de teste e remove apenas a cópia.

## Evidências locais

Build Vite e nginx -t aprovados. Suite do repositório em banco descartável com hooks originais passou 17/17 cenários, além dos testes de notificações e PWA. Na composição restrita, smoke.sh verificou SPA, saúde, leitura da cidade e bloqueios. Backup restaurado separadamente e cidade presente após recriação dos containers. Fragmento validado isoladamente com Caddy 2. Validação remota pendente.

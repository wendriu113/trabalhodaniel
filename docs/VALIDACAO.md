# Verificação da entrega

## Fotos e notas fiscais no portal do cliente — 21/11/2026

O portal lista os anexos da própria OS e permite abrir fotos/notas, sem controles
de upload. Administradores adicionam os arquivos; dados internos permanecem
privados. Fotos ImgBB de até 5 MB são acessíveis por link, com metadados protegidos.
Notas novas PDF/JPG/PNG de até 750 KiB (768.000 bytes) ficam privadas no Firestore:
metadados com `documentPath` e `content/file` com `Bytes` são gravados atomicamente.

No navegador, o PDF é baixado. No celular, o cache usa `expo-file-system` e a
abertura usa `expo-sharing` do SDK 57. O leitor de `storagePath` é preservado;
arquivos antigos não foram movidos ou apagados. Sua leitura real depende do
bucket e do plano disponível, sem upgrade automático.

| Verificação desta etapa | Resultado |
| --- | --- |
| Lint e TypeScript | Passaram; lint do serviço repetido após o ajuste final de mensagem |
| Testes unitários e integração | 13 unitários e 22 emulados passaram (20 regras, 1 backend e 1 migração) |
| Regras: própria OS, outro cliente, visitante e perfil bloqueado | Passaram, incluindo namespace, token antigo, atomicidade e limite de 750 KiB |
| E2E: upload, foto e download da nota na conta de cliente | 3 testes passaram; download PDF conferido byte a byte, recarga e troca de cliente verificadas |
| Backup remoto das regras Firestore | Salvo em `.cache/firestore-rules-before-client-attachments.rules`; correspondia à publicação anterior |
| Publicação e conferência das novas regras Firestore | Publicadas em `ddm1-ceddf`; fonte remota igual à local, conferida às 16:12 BRT em `.cache/attachments-rules-verification.json` |
| Regras Storage no emulador e estado da publicação real | Testadas no emulador; não publicadas no bucket real |
| Bundle Android Hermes | Gerado em `.cache/client-attachments-android`; não equivale à execução no aparelho |
| Execução Android/iOS, cache e compartilhamento | Não testada em aparelho |

O bucket configurado retornou HTTP 404 em sondagem sem autenticação; a consulta
remota de regras Storage expirou. Nenhum bucket foi criado e o plano não foi
alterado. Notas novas usam somente Firestore; a disponibilidade de arquivos
legados no Storage continua condicionada ao serviço real.

As capturas do portal foram conferidas em `docs/screenshots/cliente-anexos.png`.
Evidências desta etapa: `.cache/attachments-e2e.log`,
`.cache/attachments-rules-backend.log` e `.cache/attachments-deploy.log`.
Os resultados abaixo pertencem às etapas anteriores.
Para rollback, preserve o código atual e republique somente o backup remoto
conferido. Isso não apaga notas novas; pode bloquear sua leitura. O app anterior
não lê `documentPath`, então a reversão exige app e regras coordenados, mantendo
os leitores dos três formatos. Nenhuma reversão de dados é automática.

## Aba Clientes do administrador e login — 21/11/2026

A aba abre com lista e busca por nome, telefone ou placa. Cadastro e edição
usam modais; o detalhe reúne veículos e acesso. A conta é selecionada por e-mail,
com UID interno. Alterar a busca limpa a seleção antes de liberar acesso.
O login oferece somente e-mail/senha; o cadastro público **Criar conta** permanece.

Lint, TypeScript e 13 testes unitários passaram. Os 3 testes E2E passaram com
Auth/Firestore/Storage em `demo-sgo`: cadastro público, cancelamento de formulários,
criação/edição do cliente, duas placas, colagem de placa com hífen, edição do modelo,
busca, vínculo por e-mail, portal, OS, fotos simuladas, financeiro e diagnóstico de erro.
Foram conferidas as capturas da lista e do detalhe em 390 e 1280 pixels, sem
rolagem horizontal. Evidências: `.cache/clientes-ui-e2e-final.log` e
`docs/screenshots/clientes-{lista,detalhe}-{mobile,desktop}.png`.

Esta alteração reutiliza os serviços e as regras publicados anteriormente.
Os testes desta etapa usam emuladores; não demonstram execução nativa ou uma
gravação com conta real. Contas e vínculos antigos foram preservados.

## Adaptação Spark sem Functions — 21/11/2026

O código atual usa Firebase Authentication e Firestore diretamente pelo SDK.
Administradores autorizados por custom claim salvam clientes e veículos sob
Security Rules; o cliente cria a conta com e-mail/senha e registra
`accessRequests/{uid}`. O administrador verifica a identidade e vincula UID e
cliente em transação. Cadastro público não concede papel administrativo nem
permite escolher o cadastro de cliente.

As Functions anteriores permanecem como código legado, fora de `firebase.json`,
da inicialização do app e dos emuladores usados nos testes ativos. Perfis antigos
com credencial inicial continuam bloqueados: o aplicativo não altera a senha nem
remove `mustChangePassword`. Perfis já ativos e vínculos legados são preservados;
a revisão de contas requer operação administrativa confiável.

Os resultados abaixo pertencem à adaptação Spark. As seções históricas mantêm
os resultados das etapas anteriores; o diagnóstico `functions/internal` não
descreve o fluxo atual.

| Verificação desta adaptação | Resultado |
| --- | --- |
| Lint e TypeScript | Passaram |
| Testes unitários | 13 passaram, incluindo diagnóstico Firestore |
| Regras, backend e migração em `demo-sgo` | 17 passaram: 15 + 1 + 1, na mesma execução com `--test-concurrency=1`, sem Functions |
| E2E web | 3 passaram; duas placas, vínculo, OS, financeiro, foto e recarga |
| ImgBB no E2E | API e CDN simuladas; checagens de acesso/diagnóstico sem exposição dos dados testados |
| Smoke test Python/Playwright via skill `webapp-testing` | Passou em mobile/desktop no site local `8081`: login, cadastro e validação, sem escritas em produção |
| Bundle web e `git diff --check` | Passaram |
| Bundle Android Hermes | Gerado em `.cache/spark-android-dist`; não executado no aparelho |
| Backup das regras remotas | Salvo em `.cache/firestore-rules-before-spark.rules` |
| Publicação das novas regras em `ddm1-ceddf` | Concluída em 21/11/2026, às 14:15 BRT; compilação e saída `0` em `.cache/spark-deploy-rules.exit` |
| Comparação da fonte das regras remotas | Fonte publicada igual à local; conferida às 14:16 BRT em `.cache/spark-rules-verification.json` |
| Leitura anônima no Firebase real após publicação | HTTP 403 em clientes, veículos, projeções e dados internos; sem escritas |
| Fluxo completo real: login Auth e salvar cliente | Não testado nesta execução |
| Execução Expo em Android/iOS e vídeo | Pendentes |

Os testes usaram `demo-sgo` e ImgBB simulado quando indicado,
sem enviar documentos de clientes à API externa. As capturas do smoke test estão
em `.cache/webapp-testing-live/spark-*.png`. Os comandos atuais não iniciam
Cloud Functions; Auth, Firestore e Storage usam portas 9099, 8080 e 9199.
Storage nos emuladores não comprova disponibilidade do bucket real no Spark.
As regras validadas atendem este protótipo; devem passar por revisão de segurança
antes da distribuição ampla em produção.
A publicação incluiu somente `firestore:rules`, sem Functions, Storage, índices
ou alteração de plano.

Fotos novas mantêm ImgBB e `imageUrl`. Notas e anexos antigos preservam
`storagePath`, mas não têm funcionamento garantido no Spark: os
[requisitos atuais do Firebase Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)
exigem Blaze. Não houve migração ou exclusão automática de arquivos para
contornar essa limitação.

O backup remoto anterior à publicação está salvo no arquivo indicado acima.
O rollback deve republicar
esse conteúdo conferido usando `firestore.rules`, preservando também o arquivo
local Spark. Restaurar regras não reverte dados; vínculos existentes não devem
ser reatribuídos para contornar um bloqueio. O README detalha o procedimento
e a migração aditiva das ordens antigas.

## Histórico do diagnóstico dos avisos — 21/11/2026, antes da adaptação Spark

As quatro chamadas de Cloud Functions passaram a identificar operação, função,
código, projeto, região, destino e mensagem recebida do Firebase. O aviso é
selecionável para cópia; argumentos e `details` não entram no aviso ou no log
do formatador. Quando o SDK informa somente `internal`, a causa permanece
explicitamente indeterminada.

Lint, TypeScript, 12 testes unitários e 3 testes de navegador passaram. O novo
E2E simulou uma resposta HTTP 500 ao salvar cliente, conferiu o diagnóstico
exibido, a ausência de senha/CPF/token dos detalhes e a ausência de gravação do
cliente. Os testes de navegador usaram `demo-sgo`; nenhuma publicação na nuvem
foi realizada nesta alteração. Captura: `.cache/webapp-diagnostics/error-saving-customer.png`.

## Histórico da configuração — 20/11/2026

Projeto existente: `ddm1-ceddf`. App WEB registrado: `SGO Oficina (Expo)`, App ID
`1:712200203547:web:cba48a7ebbe7d1462637be`. O Firebase JS SDK e a persistência da
sessão no React Native foram preservados.

| Verificação | Resultado |
| --- | --- |
| Registro do app Firebase | Concluído |
| Configuração local | `.env` configurado; `.firebaserc` aponta para `ddm1-ceddf` |
| Authentication | E-mail/senha habilitado; publicação concluída |
| Firestore | `(default)` criado em Standard, `southamerica-east1`; regras locais publicadas; índices não alterados |
| Verificação SDK real: Authentication | Conta aleatória inexistente retornou `auth/invalid-credential`; provedor ativo |
| Verificação SDK real: Firestore | Leitura anônima recusada com `permission-denied` |
| Cloud Functions | Não publicadas: habilitar Artifact Registry exige o plano Blaze |
| Primeiro administrador | Conta e custom claim não provisionadas |
| Storage | Não provisionado/verificado nesta execução |
| Fotos do reparo | ImgBB configurado; URL no Firestore, miniatura e modal |
| Lint (`npm run lint`) | Passou |
| TypeScript (`npm run typecheck`) | Passou |
| Domínio e serviço ImgBB (`npm test`) | 9 testes passaram |
| Regras Firestore e Storage (`scripts/run-local-checks.ps1`) | 8 testes passaram em `demo-sgo` |
| E2E web (`scripts/run-local-checks.ps1 -E2E`) | 2 testes passaram; ImgBB simulado, persistência e visualização após recarga |
| Exportação web | Bundle gerado pelo E2E em `.cache/e2e-dist` |
| Exportação Android | Bundle Hermes gerado em `.cache/imgbb-native` |
| Verificação de espaços (`git diff --check`) | Passou |
| Execução em Android/iOS | Não validada nesta execução |

O `.env` anterior foi preservado em
`.cache/firebase-setup/env.before-ddm1-ceddf`. O `.env.example` contém os
identificadores públicos do novo app; a API key deve ser obtida com a CLI ao
preparar outra cópia. Nenhuma conta ou documento de `ddm7-22ce5` foi migrado para
o novo projeto.

Os 19 testes desta execução usam emuladores e uma chave ImgBB fictícia; o E2E
intercepta o upload e a imagem, sem enviar dados de teste à API externa. Não foram
repetidos os testes separados de backend/migração nem a exportação iOS.
As verificações reais pelo SDK não criaram usuários ou documentos. A publicação
de `auth,firestore:rules` terminou com sucesso. O cadastro de acesso do cliente
e a troca inicial de senha dependiam das Cloud Functions publicadas, cuja
publicação exigia o plano Blaze para habilitar Artifact Registry; notas fiscais e
fotos antigas dependiam do Storage. Não foi validado o fluxo completo do cliente
na nuvem nem o funcionamento em Android/iOS.

As regras para `imageUrl` foram publicadas em `ddm1-ceddf`, mantendo acesso
administrativo aos metadados e compatibilidade com `storagePath`. As regras
anteriores estão preservadas em `.cache/firestore-rules-before-imgbb.rules`.

Um teste separado enviou uma imagem PNG de 1 pixel à API real do ImgBB com
expiração automática de 600 segundos; a API aceitou a chave e retornou uma URL
válida. A leitura dessa URL encerrou a conexão sem resposta no Node, curl e
Chrome deste ambiente. Portanto, o upload real foi confirmado, mas a exibição
pela CDN real continua pendente de validação em outra conexão/dispositivo.
Nenhuma imagem de cliente ou documento da oficina foi enviada nesse teste.

## Correção da inicialização Metro — 20/11/2026

O erro `metro/src/lib/TerminalReporter` foi reproduzido com Expo 52.0.49,
CLI 0.22.28 e Metro 0.84.5, enquanto React Native e módulos Expo já pertenciam
à linha SDK 57. O Expo foi restaurado para `~57.0.24` (instalado 57.0.33,
CLI 57.0.34), com React Native 0.86.3 preservado. Firebase voltou para a linha
12 (12.19.0) e seu pacote de testes para 5 (5.0.2), compatíveis com o SDK atual.

`npx expo install --check`, lint, TypeScript, 9 testes de domínio/ImgBB e 8
testes de regras passaram. O servidor iniciado com `expo start --clear`
respondeu HTTP 200 em `/status` com `packager-status:running`; o bundle Android
de desenvolvimento também retornou HTTP 200. O E2E completo registrado acima
pertence à etapa anterior de integração ImgBB e não foi repetido nesta correção.
Essas verificações não substituem a execução no aparelho.

## Histórico — 19/09/2026, projeto `ddm7-22ce5`

Executada em 19/09/2026, Windows, Node.js 24.14 e Expo SDK 57.

| Verificação | Resultado |
| --- | --- |
| TypeScript (`npm run typecheck`) | Passou |
| Compatibilidade (`npx expo install --check`) | Dependências compatíveis |
| Validações e financeiro (`npm test`) | 5 testes passaram |
| Regras Firestore e Storage | 6 testes passaram nos emuladores |
| Fluxo pela interface | Passou no Chrome, viewport 390 × 844 |
| Exportação web | Bundle gerado |
| Exportação Android/iOS | Bundles Hermes gerados |

O fluxo de interface testa: validação de login vazio, criação de conta, criação de OS com datas escolhidas, orçamento, avanço de etapa no modal, upload e visualização de foto, receita e despesa, saldo e filtro por período, recarga com sessão preservada, clientes, cancelar/confirmar logout, segunda conta sem acesso aos dados da primeira e novo login da primeira conta. A automação bloqueia chamadas fora de localhost.

As regras testam leitura/escrita entre contas, visitante não autenticado, campos inválidos, datas invertidas, valores negativos, avanço fora de sequência, adulteração de histórico, metadados de anexos e tipo/tamanho dos arquivos.

### Capturas históricas

- [Login](screenshots/login.png)
- [Home](screenshots/home.png)
- [Ordem de serviço](screenshots/ordem.png)
- [Financeiro](screenshots/financeiro.png)

### Pendências registradas naquela execução

- Ativar Authentication com e-mail/senha no projeto Firebase real: a tentativa de conexão recebeu `auth/configuration-not-found`.
- Conferir a criação do Firestore e publicar as regras fornecidas. A CLI local não possui conta autorizada para publicar.
- Habilitar Storage/plano necessário se quiser usar anexos na nuvem.
- Executar no dispositivo Android/iOS para validar calendário, permissões, teclado e persistência nativos. Gerar bundles não equivale a instalar e testar no aparelho.

Os testes funcionais e de regras usaram emuladores; não comprovaram a configuração do console Firebase real. As tentativas na nuvem não criaram contas com sucesso. Naquela execução, o `.env` apontava para `ddm7-22ce5`.

O npm reportou 18 avisos moderados em dependências transitivas de ferramentas. Não foi aplicado `audit fix --force`, que propunha versões incompatíveis do Expo. O pacote temporário de leitura do PDF foi removido das dependências da entrega.

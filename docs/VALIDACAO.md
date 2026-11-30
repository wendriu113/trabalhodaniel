# Verificação da entrega

## Carregamento do módulo de arquivos no Android — 29/11/2026

Após o ajuste do envio, o aparelho relatou `Requiring unknown module "1375"`
no carregamento tardio de `expo-file-system`, seguido por construtor indefinido.
O fragmento servido continha o módulo `Paths.ts` com esse ID; não havia
evidência de dependência ausente. O serviço passou a importar `File` e `Paths`
estaticamente, tanto no envio quanto na abertura de notas, e o Metro foi
reiniciado com `--clear` para descartar o estado de carregamento anterior.

Lint, TypeScript e 14 testes passaram. O pacote inicial Android foi solicitado
ao Metro com `lazy=true` e retornou HTTP 200, incluindo `index`, `Paths` e `File`
do pacote de arquivos e sem importação dinâmica desse pacote no serviço.
Metadados: `.cache/metro-module-review/static-metadata.json`. O inspector
aceitou recarregar o aparelho, mas não disponibilizou avaliação de JavaScript;
o envio completo no dispositivo continua dependendo de confirmação prática.

O E2E web principal também passou após a importação estática, incluindo fotos
e notas fiscais. Log: `.cache/metro-fix/e2e.log`.

## Envio de imagens no Android — 29/11/2026

O Expo 57 instala `expo/fetch` como transporte padrão no celular. Seu
serializador rejeita o descritor antigo `{ uri, name, type }` antes de acessar
a rede; o tratamento de erro mostrava essa rejeição como falha de conexão ao
ImgBB. O envio agora usa `File` de `expo-file-system` no Android/iOS e `Blob`
na web, ambos compatíveis com o multipart do Expo. A leitura nativa deixa de
usar `fetch(uri).blob()`, removendo a cópia desnecessária e seu aviso.

Lint, TypeScript e 14 testes passaram. O novo teste executa o serviço com a
interface de arquivo Android simulada e o serializador real do Expo instalado:
falhava antes da correção e passou depois, cobrindo foto, bytes da nota fiscal,
tamanho real e descrição obrigatória. Esse teste não equivale a um envio
completo executado no aparelho físico.

O E2E web principal também passou, incluindo envio/abertura de foto e envio,
leitura privada e download da nota fiscal. O cenário usa os emuladores
`demo-sgo` e respostas simuladas do ImgBB, sem gravar dados no projeto real.
Log: `.cache/imgbb-native/e2e.log`.

## Seleção de cliente e veículo na nova OS — 29/11/2026

O formulário oferece **Selecionar cliente e veículo**, com busca por nome,
modelo ou placa e uma opção por veículo. A seleção preenche os quatro campos;
cancelar ou fechar preserva a escolha anterior. A placa continua aceitando
digitação direta e o vínculo permanece bloqueado na edição. A lista reutiliza
os clientes e veículos ativos já carregados, sem novas consultas ou migração.

Lint, TypeScript, 13 testes unitários e o E2E principal passaram. O navegador
confirmou busca por cliente/modelo/placa com hífen ou espaço, resultado vazio,
seleção, preenchimento automático, cancelamento/X, placa direta e edição.
Captura mobile: `.cache/order-selector/mobile.png`; log: `.cache/order-selector-e2e.log`.
Os testes usaram emuladores `demo-sgo`; não houve alteração de regras ou dados reais.

## Remoção individual de acesso — 29/11/2026

Cada e-mail em **Acesso ao aplicativo** oferece **Remover**. O modal identifica
a conta e exige **Confirmar remoção**; **Cancelar** não grava alterações.
`unlinkCustomerAccount` confere administrador e vínculo atual na transação,
marca o perfil com `accessRevokedAt`/`accessRevokedBy` e atualiza o cliente para
coordenar operações concorrentes. Conta Auth, UID, senha, primeiro `ownerUid`,
solicitação, cliente, veículos, ordens, anexos e financeiro são preservados.
Os outros e-mails continuam com acesso.

As regras bloqueiam a conta revogada e impedem falsificar a marca, alterar
credenciais ou apagar apenas os marcadores para reativar o acesso. O portal
apresenta **Acesso removido**. O administrador pode desfazer a remoção por um
vínculo completo no mesmo cliente ou vincular a conta a outro cliente ativo;
perfil, solicitação e destino precisam permanecer coerentes no mesmo commit.
Contas ativas sem revogação continuam impedidas de trocar de cliente ativo.

Lint, TypeScript, 13 testes unitários, 40 testes de regras/serviços/migração e
os seis cenários E2E web passaram em `demo-sgo`. Foram confirmados cancelamento,
remoção de apenas uma entre duas contas, bloqueio de dados e arquivos para essa
conta, preservação do outro acesso, reativação e reutilização. O cenário anterior
de exclusão/reutilização do cliente também passou. Execução nativa não foi
demonstrada nesta etapa.

As regras Firestore foram publicadas em `ddm1-ceddf` em **29/11/2026, às 18:35 BRT**.
A fonte remota foi conferida idêntica à local; leituras anônimas de clientes,
perfis e ordens retornaram HTTP 403. Nenhum acesso real foi removido pelos testes.
As regras Storage foram validadas em emulador, mas não publicadas: não existe
release Storage no projeto; não houve provisionamento de bucket ou mudança de plano.
Backup remoto anterior: `.cache/remove-access/backup-2026-11-29T21-30-46-464Z/`.
Evidências em `.cache/remove-access/`: `validation.log`, `results.json`,
`deploy.log` e `remote-verification.json`.

A mudança é aditiva, sem migração em lote. Para reverter a interface mantendo
revogações, preserve as verificações novas nas regras: a versão anterior não
entende os marcadores e sua republicação isolada pode reabrir acessos removidos.
Para desfazer uma remoção, use o vínculo administrativo completo descrito no README.

## Vários e-mails e reutilização de acesso — 29/11/2026

O cadastro lista todos os e-mails com perfil e solicitação vinculados e oferece
**Adicionar acesso** mesmo quando já existe um vínculo. Cada conta mantém um
único cliente ativo. Após excluir o cliente anterior, o administrador pode
selecionar a mesma conta em outro cadastro: UID, e-mail, senha, criação do perfil
e restrições das credenciais são preservados. A transação altera somente o
cliente do perfil/solicitação, remove a suspensão e atualiza o cliente de destino.
`ownerUid` permanece como referência histórica do primeiro vínculo.

As regras exigem administrador, destino ativo, origem explicitamente excluída e
perfil/solicitação coerentes no mesmo commit. Reatribuição com origem ativa,
gravações parciais, alteração de papel ou credenciais e autoatribuição pelo
cliente são recusadas. Os documentos antigos, anexos, informações internas e
financeiro permanecem na origem. O portal reinicia seu estado ao mudar de cliente
e a conta transferida passa a consultar somente o novo vínculo.

Lint, TypeScript, 13 testes unitários, 38 testes de regras/serviços/migração e os
seis cenários E2E web passaram em `demo-sgo`. O cenário novo confirmou dois
e-mails no mesmo cliente, login de ambos, exclusão da origem, reutilização do
primeiro e-mail com a mesma senha e UID, suspensão do segundo até nova liberação
e preservação dos registros antigos. Contas sem perfil também podem ser
selecionadas quando a solicitação aponta para um cliente explicitamente excluído;
a seleção usa as marcas reais dos clientes, sem inferir exclusão pela lista ativa.

As regras foram publicadas em `ddm1-ceddf` em **29/11/2026, às 18:18 BRT**,
somente com `firestore:rules`. A fonte remota foi conferida idêntica à local;
leituras anônimas de clientes, perfis e ordens retornaram HTTP 403. Não houve
reatribuição de contas reais, mudança de senha, migração em lote ou alteração de
plano. O backup remoto anterior está em
`.cache/customer-access/backup-2026-11-29T21-12-56-990Z/`.
Evidências: `.cache/customer-access/validation.log`, `results.json`, `deploy.log`
e `remote-verification.json`. A reversão administrativa está documentada no
README; as regras do protótipo continuam sujeitas à revisão antes de distribuição
ampla. Execução nativa não foi demonstrada nesta etapa.

## Pagamento de ordens anteriores aos campos de cobrança — 29/11/2026

A leitura do registro informado confirmou a ausência de `totalCents` e
`paidCents`, com orçamento interno válido de R$ 246,00, cliente ativo e veículo
vinculado corretamente. Nenhuma receita estava ligada à ordem. A tela calculava
o orçamento por compatibilidade, mas o serviço gravava somente `paidCents`;
faltava `totalCents` no documento final exigido pelas regras. O mesmo
`permission-denied` foi reproduzido no emulador antes da correção.

`registerOrderPayment` agora consulta o orçamento interno quando falta o total,
valida os valores e grava `totalCents`, `paidCents` e a receita na mesma
transação. Total e pagamentos existentes são preservados; datas inválidas e
valores acima do saldo são rejeitados. O mesmo identificador não duplica o
pagamento e não pode ser reaproveitado para outra ordem ou valor.

Lint, TypeScript, 13 testes unitários e os três testes de serviço de
pagamento/exclusão passaram. A regressão web confirmou a quitação de R$ 246,00
em ordem antiga, uma única receita e preservação de histórico, orçamento
interno e anexos. O teste de pagamento foi repetido e aprovado após acrescentar
a rejeição de identificadores com outra ordem ou valor.

Os testes usaram `demo-sgo` nos emuladores. O projeto real foi somente
consultado: nenhum pagamento, migração ou alteração de cadastro foi executado
nele. A correção não altera nem republica regras; a cobrança antiga é completada
quando o administrador confirma o pagamento pelo app. Evidências privadas em
`.cache/payment-investigation/`: `reproduction.log`, `service-tests.log`,
`e2e.log` e `payment-final.log`.

## Exclusão lógica de clientes e ordens — 29/11/2026

O administrador pode excluir clientes com conta vinculada, veículos ou ordens,
e ordens com pagamentos, fotos ou notas. A operação acrescenta `deletedAt`,
`deletedBy` e `updatedAt`, preservando os documentos e os lançamentos financeiros.
Clientes excluídos, seus veículos e ordens saem das listas ativas. Ordens
excluídas também saem do portal; seus anexos novos não são mais disponibilizados
ao cliente. Perfis associados ao cliente recebem `customerDeletedAt` na mesma
transação e o portal apresenta **Cadastro excluído**. A conta Auth é preservada.

As regras exigem custom claim administrativa, preservam os demais campos e
impedem exclusão física de clientes/ordens, reativação pelo SDK e novas edições,
vínculos, pagamentos ou anexos em registros excluídos. A exclusão de cliente com
perfil principal vinculado exige suspender esse perfil no mesmo commit. Clientes
continuam consultando somente os documentos públicos do próprio vínculo; o app
filtra a marca de exclusão sem exigir migração dos documentos antigos.

Lint, TypeScript, 13 testes unitários, 33 testes de regras/serviços de exclusão
e os cinco cenários E2E web passaram. A interface confirmou cancelamento,
exclusão de OS paga/com nota, permanência do pagamento no financeiro, remoção
das listas/portal e suspensão do cliente vinculado. Os testes usaram somente
`demo-sgo` nos emuladores; execução nativa e exclusão com conta real não foram
demonstradas nesta etapa. A exportação web foi gerada pelo E2E.

As regras Firestore foram publicadas em `ddm1-ceddf` em 29/11/2026, às **14:12 BRT**,
somente com `firestore:rules`. A fonte remota foi conferida como idêntica à local;
leituras anônimas de clientes, ordens e dados internos retornaram HTTP 403.
Nenhum cadastro, conta, arquivo ou lançamento real foi excluído nos testes.
O backup remoto anterior está em
`.cache/soft-delete-rules-before-2026-11-29T17-02-13-455Z/`.
Evidências: `.cache/soft-delete-verification.log`,
`.cache/soft-delete-e2e-final.log`, `.cache/soft-delete-deploy.log` e
`.cache/soft-delete-remote-verification.json`.

As regras Storage foram validadas localmente, mas não publicadas: o projeto não
apresentou release Storage e a consulta dos buckets falhou. Não houve mudança de
plano nem provisionamento de bucket. Arquivos Storage legados continuam sujeitos
à configuração do serviço. Novas notas permanecem no Firestore e fotos no ImgBB.
A reversão das marcas em ambiente confiável está descrita no README; não há
reescrita em lote, restauração automática ou mudança de titularidade. As seções
abaixo registram o comportamento histórico, anterior a esta exclusão lógica.

## Exclusão administrativa de clientes e veículos — 27/11/2026

O detalhe do cliente oferece **Excluir cliente** e uma lixeira com a placa para
**Excluir veículo**. Os modais identificam o cadastro, permitem cancelar e exigem
confirmação; envio repetido e fechamento durante a gravação ficam bloqueados.
Somente a custom claim administrativa autoriza a exclusão no Firestore.

`deleteCustomer` exige ausência de veículos/projeções, ordens, perfis e solicitações
de acesso vinculados. Conta associada ou ordem legada pelo identificador/telefone
bloqueiam a exclusão. `deleteVehicle` confere ordens pelo identificador, placa e
registros legados; identificadores antigos e projeção inconsistente são preservados.
A exclusão do veículo privado e da projeção pública ocorre na mesma transação;
nenhuma conta Authentication, ordem ou cadastro do cliente é removido nessa operação.

A criação de veículo toca o cliente elegível à exclusão. A criação de OS toca os
cadastros elegíveis de cliente e veículo; as transações concorrentes repetem as
consultas de vínculos. As regras usam `getAfter` para impedir a criação de uma OS
no mesmo lote que remove seu cliente/veículo. Não há alteração de modelo ou migração.

Lint, TypeScript, 13 testes unitários, 33 testes emulados de regras/serviços/backend/
migração e cinco cenários E2E passaram. A interface confirmou cancelamento,
exclusão física e bloqueios de vínculos, mantendo o fluxo anterior de ordens e
anexos. Evidências: `.cache/delete-customers/checks-0.log` e `checks-1.log`.
Os testes usam `demo-sgo`; nenhum dado real foi excluído.
O backup remoto desta etapa está em `.cache/delete-customers/before.rules`,
com a release em `before.json`. Os logs ficam na mesma pasta.

Publicação concluída somente em `firestore:rules` no projeto `ddm1-ceddf`, sem
alterar Authentication, Storage, Functions, índices ou plano. A fonte remota foi
conferida e corresponde à local às 23:09 BRT de 27/11/2026. A release está em
`.cache/delete-customers/published.json`, e a saída da publicação em `deploy.log`.

As regras são um protótipo que restringe a exclusão à administração, preserva
contas vinculadas e exige a remoção atômica das projeções de veículo; devem ser
revisadas antes da distribuição ampla. Para reverter, preserve a fonte atual e
republique somente o backup remoto. Restaurar regras não recupera cadastros cuja
exclusão tenha sido confirmada. A execução nativa no aparelho continua pendente.

## Exclusão administrativa de ordens — 27/11/2026

O administrador abre **Excluir ordem** nos detalhes, pode cancelar e precisa
confirmar a remoção definitiva. `deleteOrder` verifica sessão e custom claim,
consulta anexos no servidor e exclui ordem pública, dados internos e atualizações
na mesma transação. Clientes e visitantes não recebem autorização de exclusão.

Ordens com pagamentos, anexos em qualquer namespace, original legado ou dados de
pagamento antigos não são excluídas. Clientes, veículos e contas são preservados.
O upload de anexos toca atomicamente o pai elegível à exclusão; se concorrer com a
transação, ela confere os anexos novamente. O upload em ordens anteriores aos
campos financeiros mantém o documento original e não exige migração.

Lint, TypeScript, 13 testes unitários e 28 testes emulados de regras, serviço,
backend e migração passaram. A suíte de interface inclui cancelamento, remoção
física com retorno à lista, preservação dos vínculos e bloqueios por pagamentos,
anexos e campos antigos, além de upload de nota em ordem anterior ao financeiro.
Os quatro cenários de interface passaram: três na rodada geral e o cenário do portal
na repetição direcionada após corrigir expectativas antigas do teste (pagamento
vinculado à OS e abertura dos detalhes após navegação). A primeira tentativa de
rodar regras e interface no mesmo emulador deixou fixtures parciais; a repetição
isolou o banco de interface. Evidências: `.cache/delete-admin/checks-0.log`,
`e2e-final.log` e `e2e-portal-final.log`. Os testes usam exclusivamente `demo-sgo`;
nenhum documento real foi excluído. A execução nativa no aparelho não foi realizada.

O backup das regras remotas de `ddm1-ceddf` está em
`.cache/delete-admin/before.rules`, com release e data em `before.json`. A fonte
remota anterior ainda não continha os campos financeiros já usados pelo código
local (`totalCents`, `paidCents`, `movements.orderId`). A publicação alinhou
essa validação ao app. Documentos antigos continuam preservados; nenhuma migração
automática de pagamentos é feita. O script reversível de atualização dos campos
financeiros permanece separado em `scripts/migrate-order-billing.mjs`.

As regras foram publicadas com sucesso somente em `firestore:rules`. A leitura da
fonte remota confirmou igualdade com a local às 20:34 BRT de 27/11/2026, conforme
`.cache/delete-admin/published.json`; saída da publicação em `deploy.log`.
Authentication, Storage, Functions, índices e plano não foram alterados.

As regras são um protótipo com autorização por claim administrativa, recusa para
clientes/visitantes e exclusão atômica do par público/interno; devem ser revisadas
antes de distribuição ampla. Para reverter as permissões, preserve também a fonte
atual e republique somente o backup remoto; isso não recupera ordens que um
administrador já tenha confirmado excluir. Não há alteração de modelo nesta etapa.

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

# SGO · Oficina

Expo SDK 57, React Native, React, TypeScript, Firebase Authentication, Firestore
e ImgBB para fotos. O fluxo principal usa o plano Spark sem Cloud Functions.
Notas fiscais novas ficam privadas no Firestore; fotos e notas aparecem ao
cliente da própria ordem. O leitor Storage preserva os anexos antigos, sujeito
à disponibilidade do bucket e aos requisitos de plano do serviço.

## Projeto Firebase e adaptação Spark — 21/11/2026

O aplicativo usa o projeto existente **`ddm1-ceddf`**. O app Firebase **WEB**
`SGO Oficina (Expo)` foi registrado com o App ID
`1:712200203547:web:cba48a7ebbe7d1462637be`, compatível com o Firebase JS SDK já
usado no Expo. A configuração local `.env` foi preenchida e `.firebaserc` aponta
para esse projeto. O arquivo anterior foi preservado em
`.cache/firebase-setup/env.before-ddm1-ceddf`, fora do controle de versão.

Na configuração de 20/11/2026, Authentication com e-mail/senha foi habilitado e o Firestore `(default)` foi
criado em `southamerica-east1`, na edição Standard para preservar a integração
existente. A publicação de `auth,firestore:rules` terminou com sucesso; os índices
não foram alterados. Uma tentativa pelo SDK com conta aleatória inexistente
retornou `auth/invalid-credential`, confirmando o provedor ativo. Uma leitura
anônima do Firestore foi recusada com `permission-denied`, como esperado. Essas
verificações não criaram usuários ou documentos.

Na adaptação para Spark de 21/11/2026, clientes e veículos passaram a ser salvos
pelo SDK do Firestore, com autorização e validação pelas Security Rules.
O cliente cria sua própria conta com e-mail/senha; o responsável da oficina
confere a identidade e vincula o UID ao cadastro. O app não chama Cloud Functions,
e `functions/` permanece como código legado fora de `firebase.json` e dos
emuladores usados pelos testes.

O primeiro administrador e sua custom claim precisam de provisionamento em
ambiente confiável. Lint, TypeScript, testes locais e verificações de navegador
passaram; os detalhes estão em [`docs/VALIDACAO.md`](docs/VALIDACAO.md).
O backup remoto está salvo em `.cache/firestore-rules-before-spark.rules`.
Na etapa anterior, as regras foram publicadas em `ddm1-ceddf` em 21/11/2026, às 14:15 BRT,
somente com `firestore:rules`, sem alterar plano, Functions, Storage ou índices;
a fonte remota foi conferida com a versão daquela etapa. Leituras anônimas continuaram
recusadas com HTTP 403. O fluxo completo no
Firebase real e a execução no aparelho continuam pendentes. Indicar um bucket
no `.env` não comprova disponibilidade do Storage. As regras deste protótipo
exigem revisão antes de distribuição ampla em produção.

A liberação de anexos ao cliente amplia as regras de leitura de arquivos da
própria OS. O estado dos testes e da publicação dessa alteração está em
`docs/VALIDACAO.md`; os resultados anteriores não validam automaticamente o fluxo novo.

A troca de projeto não transfere contas, arquivos ou documentos de `ddm7-22ce5`,
que permanecem no projeto original. Nenhuma migração entre projetos foi executada.

## Histórico do diagnóstico do erro ao salvar — projeto `ddm7-22ce5`

O código original gravava em `users/{uid}/orders/{id}` e usava o UID da sessão.
Os campos enviados correspondiam às regras locais. Antes das alterações, os seis
testes originais passaram nos emuladores, inclusive criação de OS. Portanto,
**não foi possível reproduzir a falha de criação no ambiente local**.

Na investigação anterior, o `.env` apontava para `ddm7-22ce5` e a CLI não possuía
conta Google autorizada. Não foi possível consultar as regras publicadas, o usuário que falhou ou os logs
da operação real. Não seria correto afirmar que a causa exata em produção foi
confirmada. O erro `permission-denied` confirma rejeição da autorização, mas
sozinho não identifica a condição da regra que falhou.

Problemas confirmados no código anterior: qualquer usuário cadastrado entrava
no painel da oficina, não existiam perfis, regras bloqueavam edição dos dados
da OS e não havia separação entre conteúdo interno e conteúdo do cliente.
O novo fluxo verifica sessão e autorização administrativa, valida os vínculos e
salva as partes pública e interna atomicamente. Em desenvolvimento, o erro
técnico é registrado no console; a interface apresenta uma mensagem compreensível.

Para concluir o diagnóstico real: entrar com uma conta administrativa autorizada,
confirmar o projeto no console Firebase, comparar as regras publicadas com este
repositório, executar a gravação e verificar o código/stack no console de
desenvolvimento. Não alterar regras para permitir acesso público.

## Executar

Requisitos: Node 22.13+ para as ferramentas Expo. Os testes locais também
funcionam com Node 24. Java 21 é necessário para os emuladores.

```powershell
npm ci
npm start
# navegador
npm run web
```

Nesta cópia, o `.env` já foi configurado para `ddm1-ceddf`. Em uma nova instalação,
copie `.env.example` para `.env` e preencha a API key pública retornada pelo comando:

```powershell
npx -y firebase-tools@latest apps:sdkconfig WEB 1:712200203547:web:cba48a7ebbe7d1462637be --project ddm1-ceddf
```

Não use credenciais administrativas nesses campos. Depois de mudar variáveis,
reinicie com `npx expo start --clear`.

### Compatibilidade do Expo e Metro

O projeto usa Expo SDK 57, React Native 0.86.3 e Firebase 12. O erro
`ERR_PACKAGE_PATH_NOT_EXPORTED` com `metro/src/lib/TerminalReporter` foi
reproduzido quando Expo 52 estava instalado junto aos módulos da linha 57.
As versões foram alinhadas em `package.json` e `package-lock.json`.

Use `npm ci` para reproduzir a instalação do lock e `npx expo install --check`
para conferir a compatibilidade antes de iniciar com `npx expo start --clear`.

## Firebase real e primeiro administrador

1. Authentication com e-mail/senha e Firestore `(default)` já foram configurados
   em `ddm1-ceddf`, conforme o estado acima.
2. Confira e publique as regras do fluxo Spark, preservando antes uma cópia
   das regras remotas. Clientes, veículos e vínculo de acesso não exigem
   publicação de Functions nem mudança de plano.
3. Crie a conta do responsável no console Authentication, ou use uma conta
   existente cuja identidade tenha sido conferida. Copie o UID.
4. Em uma estação confiável, configure Application Default Credentials com
   permissões administrativas mínimas necessárias no projeto. Alternativamente,
   `GOOGLE_APPLICATION_CREDENTIALS` aponta para uma credencial fora do repositório.
   **Nunca use uma variável `EXPO_PUBLIC_*` para credenciais administrativas.**
5. Execute a simulação, confira projeto/UID e depois aplique:

```powershell
node scripts/admin-access.mjs ddm1-ceddf UID_DO_RESPONSAVEL
node scripts/admin-access.mjs ddm1-ceddf UID_DO_RESPONSAVEL --apply
```

O script preserva claims existentes e adiciona `admin: true`. Ter `role: admin`
em um documento não concede privilégios. Não há autocadastro administrativo no
aplicativo. Depois da autorização, saia e entre novamente.

Revise as regras existentes se este Firebase também servir outros aplicativos.
Antes da publicação, obtenha a versão **remota** ativa pelo Console Firebase ou
pela API Firebase Rules e salve o conteúdo em um arquivo privado, por exemplo
`.cache/firestore-rules-before-spark.rules`. Registre o projeto, a data e a
release correspondente; uma cópia do arquivo local não substitui esse backup.
Publique explicitamente com uma conta Google autorizada:

```powershell
npx -y firebase-tools@latest login
npx -y firebase-tools@latest deploy --project ddm1-ceddf --only firestore:rules
```

Se for necessário desfazer a publicação, preserve também a versão Spark local,
copie o arquivo de backup remoto para `firestore.rules` e repita o comando de
publicação de regras. Depois restaure o arquivo local de trabalho. Esse rollback
restaura somente regras, não apaga documentos; confirme a segurança da versão a
restaurar e não use regras antigas de outro projeto que abriam acesso indevido.
Auth e índices só precisam de publicação separada quando forem alterados.

A validação e o estado da publicação desta execução constam em
`docs/VALIDACAO.md`; os passos acima não afirmam que já foram executados.

## Pagamentos de ordens antigas

Ao registrar um pagamento, uma ordem sem `totalCents` recebe o total calculado
da mão de obra e dos materiais já salvos em `serviceOrderInternal`. O valor
anterior de `paidCents` é preservado; em registros antigos sem esse campo, começa
em zero. Total, valor pago e receita são salvos na mesma transação. Repetir o
mesmo envio não duplica a receita. Orçamentos inválidos exigem revisão antes da
gravação; as regras e permissões administrativas permanecem aplicadas.

## Exclusão administrativa de ordens

Nos detalhes da OS, **Excluir ordem** abre a confirmação com **Cancelar** e
**Confirmar exclusão**. Somente contas com a custom claim `admin: true` podem
excluir. O serviço confere a sessão e marca `serviceOrders/{id}` com
`deletedAt`, `deletedBy` e `updatedAt` na mesma transação. A ordem sai das listas
administrativas e do portal do cliente, e o painel retorna à lista após a
confirmação do Firestore. Repetir a exclusão não altera a marca original.

Essa exclusão lógica também permite retirar ordens com pagamentos, fotos, notas
ou cópia de um original legado. Os documentos públicos e internos, atualizações,
anexos e originais permanecem no banco; pagamentos registrados continuam no
financeiro. A ordem excluída não aceita edição, andamento, pagamentos ou anexos
novos. Ordens existentes somente no formato legado continuam sob o procedimento
administrativo de migração.

Para demonstrar o CRUD, use dados fictícios e confira que a ordem desaparece da
lista e do portal sem alterar os lançamentos financeiros já registrados.
O estado dos testes e da publicação das regras consta em `docs/VALIDACAO.md`.

## Exclusão administrativa de clientes e veículos

Na aba **Clientes**, abra o cadastro. **Excluir cliente** solicita confirmação e
marca `customers/{id}` com `deletedAt`, `deletedBy` e `updatedAt`. O cliente, seus
veículos e suas ordens deixam as listas ativas, inclusive quando há conta
vinculada ou atendimentos anteriores. Os perfis relacionados recebem
`customerDeletedAt` na mesma transação, suspendendo o acesso ao portal. Contas
do Authentication, UIDs, solicitações de acesso, veículos, ordens, anexos,
histórico e lançamentos financeiros são preservados. O cadastro excluído não
aceita novas ordens, veículos ou vinculação de conta.

As contas liberadas pela exclusão podem ser selecionadas pelo administrador em
outro cadastro ativo. Elas mantêm o mesmo e-mail, UID e senha. Os atendimentos,
anexos e lançamentos do cliente excluído permanecem associados à origem.

A lixeira de cada veículo mantém a exclusão física segura de **Excluir veículo**,
com placa e modelo na confirmação. Veículos com ordens atuais/antigas ou
identificadores legados não são excluídos. Quando permitida, a remoção apaga
`vehicles` e `customerVehicles` na mesma transação, preservando o cliente e sua
conta no Authentication. **Cancelar** fecha os modais sem gravar; confirmar
aguarda o Firestore. Somente contas com a custom claim administrativa podem
realizar essas operações.

A mudança de clientes e ordens é aditiva: documentos anteriores não são
regravados em lote; recebem as marcas somente quando o administrador confirma a
exclusão. Para reverter uma exclusão lógica, confira identidade e vínculos, faça
backup e use um ambiente administrativo confiável para remover `deletedAt` e
`deletedBy` das entidades e `customerDeletedAt` dos perfis ainda vinculados ao
cadastro restaurado. Atualize
`updatedAt` das entidades com `serverTimestamp`, sem mudar UIDs, titularidade ou
lançamentos financeiros. Essa reversão não deve remover outras restrições das
credenciais. Não há interface de restauração nem restauração automática.
Consulte `docs/VALIDACAO.md` para testes e publicação das regras.

## Como cadastrar acesso de cliente

1. O responsável entra com seu e-mail/senha e a custom claim `admin: true`.
   Na aba **Clientes**, usa **Novo cliente** para salvar nome e telefone no
   modal. A lista oferece busca por nome, telefone ou placa; tocar no cliente
   abre seu cadastro. **Editar cliente** altera os dados e **Adicionar veículo**
   abre o formulário de placa/modelo. O SDK mantém `customers`, `vehicles` e
   `customerVehicles` sob as mesmas regras de autorização e consistência.
2. O cliente toca em **Criar conta**, informa e-mail e uma senha de 8 a 128
   caracteres, com letras e números, e confirma a senha. O cadastro cria apenas
   a conta no Firebase Authentication, sem perfil ou permissão administrativa.
3. Em **Acesso não liberado**, o app registra `accessRequests/{uid}` com e-mail
   e data. O e-mail e o UID ficam selecionáveis para apresentar à oficina.
4. Após conferir a identidade do titular, o administrador abre **Vincular acesso**
   no cadastro do cliente, busca a conta pelo e-mail, seleciona-a e toca em
   **Liberar acesso**. O UID é tratado internamente. A transação cria o perfil,
   associa a conta ao cliente e marca a solicitação vinculada. O cliente passa
   a consultar apenas seus veículos e informações públicas das ordens.
5. Para autorizar outra pessoa no mesmo cliente, use **Adicionar acesso** e
   repita a conferência e a seleção do e-mail. A seção **Acesso ao aplicativo**
   lista todos os e-mails vinculados. Cada pessoa usa sua própria conta.
6. Depois de excluir o cadastro anterior ou remover individualmente seu acesso,
   selecione a mesma conta no novo cliente e confirme **Liberar acesso**.
   A transação altera `customerId` no
   perfil e `linkedCustomerId` na solicitação, remove as marcas de suspensão e
   preserva UID, senha, datas e estado das credenciais. O acesso passa a seguir
   o novo cadastro, mantendo o histórico do anterior na origem.
7. Para retirar somente um e-mail, toque em **Remover** ao lado dele. O modal
   identifica a conta e oferece **Cancelar** e **Confirmar remoção**. A conta
   continua no Authentication, mas perde acesso aos veículos, ordens e anexos
   daquele cliente. O cliente, seu histórico e os demais e-mails são preservados.
   O perfil recebe `accessRevokedAt` e `accessRevokedBy`; `ownerUid` permanece
   como referência histórica, sem mudar a titularidade dos registros.
8. Para desfazer a remoção, use **Adicionar acesso** ou **Vincular acesso**,
   confira a identidade e selecione novamente a conta. Ela pode voltar ao mesmo
   cliente ou ser vinculada a outro cliente ativo, com a mesma senha.

O UID identifica a conta; um e-mail apresentado na tela não comprova por si só
a identidade do titular. O cadastro público não permite escolher `role`,
`customerId` ou privilégios. Um cliente pode ter vários e-mails autorizados,
enquanto cada conta permanece ligada a apenas um cliente ativo. A transferência
administrativa exige que o cadastro de origem tenha sido excluído ou que o acesso
daquela conta tenha sido removido explicitamente. Uma conta ainda autorizada em
outro cliente ativo permanece protegida. As marcas de revogação são verificadas
pelas regras do Firestore e do Storage, sem depender de esconder o e-mail na tela.

O ícone de edição de cada veículo abre o modal com a placa bloqueada para edição
e permite alterar o modelo. Placas são normalizadas para maiúsculas,
sem espaços/traços, aceitando os formatos antigo e Mercosul. Troca de placa,
titularidade e recuperação de conta exigem revisão administrativa dos vínculos.

A tela de login usa somente e-mail e senha; a opção de login por placa foi
removida. Contas, perfis e vínculos antigos são preservados. Perfis com credencial
inicial, ou sem confirmação explícita de liberação, recebem o aviso
**Acesso antigo precisa de revisão**.
O app não altera a senha nem remove esse bloqueio. O responsável deve conferir
a identidade e revisar a recuperação/migração em ambiente confiável; não há
desbloqueio ou reatribuição automática para uma conta nova.

Falhas das operações de clientes exibem operação, serviço Firestore, código,
projeto e caminho afetado. O aviso pode ser selecionado e copiado. Senhas,
CPF, tokens, argumentos e `details` não são expostos pelo formatador de erros.

## Fotos e notas fiscais para o cliente

As fotos do reparo (`kind: foto`) são enviadas por `POST` e `FormData` para a
[API do ImgBB](https://api.imgbb.com/), em `src/services/imgbb.ts`. O aplicativo
aceita JPG/PNG de até 5 MB e valida a URL HTTPS de `i.ibb.co` retornada pelo serviço.
`src/services/attachments.ts` salva `imageUrl`, descrição, nome, tipo, tamanho e
datas no Firestore. A lista mostra uma miniatura; **Abrir foto** exibe a imagem
no modal. Somente administradores adicionam anexos. O cliente vinculado pode
consultar os metadados e abrir os arquivos da própria OS; dados internos e
financeiro continuam exclusivos da oficina.

Configure `EXPO_PUBLIC_IMGBB_API_KEY` no `.env` ignorado pelo Git e reinicie com
`npx expo start --clear`. O campo permanece vazio no `.env.example`; não copie a
chave real para o código ou para a documentação. Variáveis `EXPO_PUBLIC_*` entram
no bundle Expo: a chave de upload é acessível no aplicativo distribuído e não é
uma credencial administrativa Firebase. Em produção, se a chave precisar ser
mantida em segredo, o upload deverá passar por um backend confiável.

Fotos no ImgBB ficam acessíveis a quem tiver o link, independentemente da sessão
Firebase. Os metadados no Firestore continuam protegidos pelas regras.

Notas fiscais novas (`kind: nota`) aceitam PDF, JPG e PNG de até **750 KiB
(768.000 bytes)**. Elas não são enviadas ao ImgBB ou ao Storage: os metadados
com `documentPath` e o conteúdo `Bytes` em `content/file` são gravados no
Firestore no mesmo lote atômico. A leitura exige administrador ou cliente
vinculado à OS. O limite reserva espaço dentro do documento Firestore de 1 MiB.

No navegador, **Abrir nota** baixa o PDF com o nome do arquivo. No celular,
`expo-file-system` prepara o arquivo no cache e `expo-sharing` abre as opções
nativas de compartilhamento. O módulo segue o Expo SDK 57; o funcionamento em
aparelho ainda precisa ser demonstrado. Notas em imagem abrem no modal.

O formato é aditivo: anexos antigos conservam `storagePath` e seu leitor Storage;
fotos novas usam `imageUrl`, e notas novas usam `documentPath`. Nenhum arquivo
anterior foi movido ou apagado. O acesso ao Storage legado continua dependendo
do bucket e do plano disponível, sem upgrade automático. Consulte os
[requisitos oficiais do Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)
e o estado da publicação das regras em `docs/VALIDACAO.md`.

Para reverter esta alteração, preserve código/regras atuais e a cópia das regras
**remotas** anterior à publicação. Republicar esse backup não apaga documentos
novos; pode bloquear sua leitura. Coordene a versão do app e das regras: o app
anterior não lê `documentPath`, então restaurá-lo sozinho deixa as notas novas
sem abertura correta. Mantenha os três leitores durante a transição e confira
cada formato antes de distribuir a versão revertida. Nada é revertido ou excluído
automaticamente.

O upload ImgBB e a gravação Firestore são operações separadas. O app verifica
sessão, permissão administrativa, ordem e arquivo antes do envio, mas uma falha
posterior do Firestore ainda pode deixar a foto hospedada sem vínculo com a OS.
A API v1 documenta upload, mas não um endpoint REST de exclusão; o aplicativo
não promete remoção automática nem atomicidade entre os serviços. `delete_url`
não é gravado nos documentos de anexos.

## Coleções e regras

| Caminho | Conteúdo e acesso |
| --- | --- |
| `users/{uid}` | Perfil de cliente, `customerId` e estado das credenciais; `customerDeletedAt` suspende o portal após exclusão do cliente, e `accessRevokedAt`/`accessRevokedBy` registram a remoção individual. Leitura própria/admin; admin cria o vínculo ou reassocia após exclusão da origem ou remoção explícita do acesso, sob validação das regras. Cliente não edita o perfil. |
| `accessRequests/{uid}` | E-mail e data de criação imutáveis; `linkedCustomerId` acompanha o vínculo atual. Cliente cria/lê sua solicitação; admin vincula ou reassocia após exclusão da origem ou remoção explícita do acesso. A remoção individual preserva a solicitação. Sem senha ou CPF. |
| `customers/{id}` | Nome, telefone, UID histórico do primeiro vínculo e datas; `deletedAt`/`deletedBy` registram exclusão lógica. Administradores gravam pelo SDK, sob validação das regras. Sem CPF. |
| `vehicles/{plate}` | Modelo, `customerId` e vínculos preservados. Administradores gravam pelo SDK junto da projeção pública. |
| `customerVehicles/{plate}` | Projeção somente com placa, modelo e `customerId`. Cliente vinculado pode ler. |
| `serviceOrders/{id}` | Veículo, placa, vínculos, datas, status, observações públicas e histórico público; `deletedAt`/`deletedBy` retiram a OS das listas e do portal. Cliente vinculado lê; admin grava. |
| `serviceOrderInternal/{id}` | Nome/telefone, descrição administrativa, orçamento e observações internas. Somente administradores. |
| `serviceOrderUpdates/{id}` | Evento público imutável ligado à OS/cliente, autor e data. Cliente vinculado lê; admin cria. |
| `users/{uid}/orders/{id}` | Ordens legadas preservadas, leitura administrativa até migração. |
| `users/{uid}/orders/{id}/attachments` | Metadados: `imageUrl` para fotos, `documentPath` para notas novas e `storagePath` legado. Admin adiciona; cliente ativo lê apenas os anexos da própria OS no caminho do autor correto. |
| `users/{uid}/orders/{id}/attachments/{attachmentId}/content/file` | Conteúdo privado `Bytes` de uma nota nova, gravado atomicamente com os metadados. Mesma autorização de leitura da OS; cliente não escreve. |
| `users/{uid}/movements/{id}` | Financeiro legado mantido por conta administrativa. |

`ownerUid` preserva o primeiro UID vinculado como referência histórica e não
limita a quantidade de contas autorizadas. A regra compara o `customerId` do
documento com o
perfil **não editável pelo cliente**, vinculado ao UID autenticado. Isso atende
também os perfis legados já liberados. Ordens abertas antes do vínculo
podem ter `ownerUid` vazio e ficam corretamente associadas pelo `customerId`.

Clientes não escrevem ordens, status, perfis ou veículos. Visitantes não acessam
dados. Campos desconhecidos não entram nos documentos públicos pela API cliente.
Informações internas ficam fisicamente separadas: não dependem de esconder campos
na tela. Rotas administrativas não são montadas na sessão de cliente. Fotos e
notas da própria OS aparecem em consulta; financeiro e informações internas
permanecem administrativos. A previsão de entrega pode
ser nula, sem criar um prazo fictício.

## Migração e recuperação

Nenhuma ordem antiga é apagada. O painel administrativo continua exibindo ordens
legadas e seus anexos, em modo de consulta até a associação segura.

A adaptação Spark é aditiva: clientes, veículos, perfis, vínculos e arquivos
existentes são preservados, sem migração em lote para os acessos adicionais ou
para a remoção individual de acesso.
Perfis antigos válidos mantêm seus campos e credenciais ao serem reassociados
após a exclusão da origem ou a remoção explícita do acesso. Perfis administrativos
e perfis de cliente com
`mustChangePassword` verdadeiro ou ausente continuam exigindo revisão em
ambiente confiável. Não marque `mustChangePassword: false` apenas para contornar
uma falha de acesso.

Antes de reatribuir uma conta, preserve um backup de `users/{uid}`,
`accessRequests/{uid}` e dos metadados dos cadastros envolvidos. Para desfazer
uma associação incorreta, suspenda o acesso, confira a identidade e os vínculos
atuais e revise o backup em ambiente administrativo confiável, preservando
alterações posteriores. Se a origem tiver sido excluída, uma reversão para ela
deve manter o perfil suspenso. Não reabra o cadastro nem remova as restrições de
credenciais automaticamente. Ordens, notas internas, anexos e lançamentos
financeiros permanecem na origem e não são copiados para o novo cliente.

Regras anteriores que não verificam `accessRevokedAt` podem reabrir o acesso de
uma conta removida, mesmo se a marca continuar no perfil. Para reverter somente
a interface, preserve as verificações de revogação nas regras Firestore e
Storage; não republique uma versão anterior sem adaptá-las. Para desfazer uma
remoção individual, prefira o fluxo completo de **Adicionar acesso** ou
**Vincular acesso**, com identidade conferida, em vez de apagar marcas isoladas.

Cadastre clientes e veículos e crie um mapeamento **revisado manualmente**:

```json
[{ "uid": "UID_ORIGINAL", "orderId": "ID_ORIGINAL", "customerId": "CLIENTE_CADASTRADO", "vehicleId": "ABC1D23" }]
```

```powershell
node scripts/migrate-orders.mjs ddm1-ceddf mapping.json
node scripts/migrate-orders.mjs ddm1-ceddf mapping.json --apply
```

O script valida placa/titularidade, recusa destinos existentes e IDs duplicados,
grava backup privado em `.cache/migration-backups` **antes** de escrever e usa uma
transação por ordem. Originais/anexos ficam intactos. Histórico antigo não era
classificado como público: suas notas são preservadas em `internalNotes`, sem
publicação automática. Status antigos e suas etapas continuam sendo exibidos.
Históricos grandes não são truncados: o script interrompe para revisão.

Essa migração trata ordens legadas dentro do projeto informado; ela não copia
dados de outro projeto Firebase. Não execute um mapeamento de `ddm7-22ce5` em
`ddm1-ceddf` supondo que as contas e documentos antigos já existam no destino.

Se ocorrer falha no meio, as ordens já copiadas permanecem íntegras; retire do
mapeamento somente os destinos conferidos e repita as pendentes. Não apague nada
automaticamente. Recuperação: use o backup para conferir cada destino e os
originais ainda existentes. Se precisar reverter uma associação incorreta, suspenda
o acesso da conta afetada no Auth e revise o mapeamento com Admin SDK/console
confiável e backup, preservando também as atualizações recebidas após a cópia.
Não use regras originais sem perfis seguros para recuperar uma
migração de dados. O rollback da publicação Spark é separado e usa a cópia
remota conferida descrita acima.
Antes de uma migração real, faça um backup privado dos documentos e, quando o
serviço estiver disponível, dos arquivos Storage. Exportação gerenciada depende
dos requisitos do projeto/plano e não é pré-requisito para usar o app no Spark.

## Testar

```powershell
npm run lint
npm run typecheck
npm test
powershell -ExecutionPolicy Bypass -File scripts/run-local-checks.ps1
powershell -ExecutionPolicy Bypass -File scripts/run-local-checks.ps1 -Backend
powershell -ExecutionPolicy Bypass -File scripts/run-local-checks.ps1 -E2E
```

Para preparar testes de integração e scripts administrativos em uma instalação
nova, execute `npm ci --prefix functions`. Esse diretório fornece o Admin SDK
somente às ferramentas locais; o app e os emuladores atuais não executam Functions.

Os scripts usam `demo-sgo`, nunca o Firebase real. No Windows, encontram o Java
preparado em `.cache/java21`; se necessário, execute `scripts/setup-test-java.ps1`.
O E2E gera o bundle Expo e usa Chrome instalado, com viewport móvel e desktop.
Os emuladores precisam das portas 8080, 9099 e 9199 livres. Functions não é
iniciado pelo fluxo atual de testes; a porta 5001 não é necessária.

Na etapa anterior passaram 13 testes unitários, 17 testes de regras/backend/migração
e 3 E2E em `demo-sgo`, sem Functions. ImgBB/API e CDN foram simulados no E2E.
O smoke test Python/Playwright da skill `webapp-testing` passou em mobile/desktop
no site local, sem escritas em produção. Capturas: `.cache/webapp-testing-live/spark-*.png`.
O bundle Android Hermes foi gerado em `.cache/spark-android-dist`; isso não é
execução em dispositivo. Fluxo real completo, teste nativo e vídeo permanecem
pendentes. A validação de fotos/notas no portal é registrada separadamente em
`docs/VALIDACAO.md`; os números anteriores não comprovam as novas permissões.

Para usar manualmente os emuladores, defina `EXPO_PUBLIC_USE_EMULATORS=true`, execute
`scripts/run-local-checks.ps1 -StartOnly` e, em outro terminal, `npm run web`.

## Variáveis de ambiente

No app: `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`,
`EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`,
`EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID`,
`EXPO_PUBLIC_USE_EMULATORS`, `EXPO_PUBLIC_EMULATOR_HOST` e
`EXPO_PUBLIC_IMGBB_API_KEY`. Modelo: `.env.example`.
No dispositivo físico, o host dos emuladores deve ser o IP do computador.
Não existe segredo administrativo no bundle Expo. Os scripts de administração/migração usam
ADC ou `GOOGLE_APPLICATION_CREDENTIALS` somente na estação confiável.

## Graphify

Ambiente Python isolado em `.cache/graphify-venv`. Mapa e relatório em
`graphify-out/graph.html` e `graphify-out/GRAPH_REPORT.md`.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/graphify.ps1 query "authentication"
powershell -ExecutionPolicy Bypass -File scripts/graphify.ps1 update .
```

Use `/graphify` para refazer também a análise semântica da documentação.
`.graphifyignore` exclui segredos, dependências e arquivos gerados. O grafo é uma
ajuda de navegação, não uma prova de segurança nem substituto dos testes.

## Arquivos principais alterados

`AGENTS.md`, `README.md`, configuração Firebase/regras, `src/config/firebase.ts`,
contextos de sessão/dados, tipos, serviços, login, clientes, painel do cliente,
formulário/detalhes/lista de ordens, navegação, anexos e mensagens de erro.
`functions/` é código legado preservado e não faz parte da configuração ativa.
`RegisterScreen.tsx` oferece cadastro de cliente no Auth sem conceder acesso
administrativo. Scripts administrativos/migração/Graphify e testes permanecem
organizados separadamente. A execução e os limites dos testes devem ser
conferidos em `docs/VALIDACAO.md`; documentos anteriores mantêm seu histórico.

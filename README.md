# SGO · Oficina

Aplicativo de gestão de oficina desenvolvido com Expo, React Native, TypeScript e Firebase. Centraliza clientes, veículos, ordens de serviço, andamento dos reparos, pagamentos e anexos. O cliente acompanha os próprios atendimentos pelo aplicativo.

Este guia usa nomes e endereços fictícios. Cada pessoa configura o próprio ambiente, sem depender do computador nem das contas do autor.

## Funcionalidades

- Cadastro, login e logout com Firebase Authentication.
- Cadastro, consulta, edição e exclusão de clientes, veículos e ordens.
- Busca e seleção de cliente/veículo por nome, modelo ou placa.
- Histórico das etapas do reparo, orçamento, pagamentos e saldo.
- Registro de receitas e despesas, com filtro por período.
- Envio de fotos pelo ImgBB e inclusão de notas fiscais.
- Portal do cliente com acesso restrito aos atendimentos vinculados.
- Vários e-mails autorizados por cliente, com inclusão e remoção de acessos.
- Confirmações em Modal e seleção de datas com DateTimePicker.

Clientes e ordens usam **exclusão lógica**: deixam as listas ativas, preservando o histórico e o financeiro. Veículos sem atendimentos ou vínculos antigos podem ser excluídos fisicamente. Remover um acesso não apaga a conta no Authentication.

## Tecnologias e arquitetura

| Tecnologia | Uso |
| --- | --- |
| Expo SDK 57 e React Native 0.86 | Aplicativo Android/iOS e versão web |
| React 19 e TypeScript | Interface, tipagem e regras de negócio |
| React Navigation | Navegação por abas e pilhas de telas |
| Firebase Authentication | Contas, sessão e identificação do usuário |
| Cloud Firestore | Cadastros, ordens, histórico e financeiro |
| ImgBB | Hospedagem das fotos |
| DateTimePicker | Calendário nativo; na web, campo de data do navegador |

A interface chama serviços TypeScript, que usam o Firebase JS SDK e a API do ImgBB. As regras do Firestore verificam as permissões no servidor. Informações internas da oficina ficam separadas dos documentos consultáveis pelo cliente.

O fluxo atual do aplicativo **não depende de Cloud Functions**. A pasta `functions/` mantém código legado e as dependências administrativas utilizadas por scripts e testes.

## Compatibilidade

| Ambiente | Requisitos |
| --- | --- |
| Windows, macOS ou Linux | Node.js, npm e terminal |
| Navegador | Navegador atualizado; execute a versão web |
| Android físico | Expo Go compatível com o SDK 57 |
| Emulador Android | Android Studio e dispositivo virtual configurado |
| iPhone/iPad | Ambiente Expo compatível com o SDK 57; consulte as instruções atuais da Expo |
| Simulador iOS | macOS com Xcode |

Pode abrir a pasta em VS Code, Cursor, Android Studio ou outro editor. Os comandos são os mesmos. O aplicativo precisa de um navegador ou ambiente Expo compatível: não abre dentro de qualquer aplicativo de celular.

Há validação prática da versão web e do Android. Existe configuração iOS, mas este guia não afirma que todos os aparelhos iOS foram testados. Escolha a versão correspondente ao SDK 57 na [página oficial do Expo Go](https://expo.dev/go).

## 1. Preparar o computador

Instale:

- **Node.js 24.3 ou superior da linha 24**, com npm. A linha 22 também é compatível a partir da versão 22.13.
- Git, se for clonar o repositório.
- **JDK 21** para executar os emuladores Firebase, com Java no `PATH` e `JAVA_HOME` configurado.
- Expo Go no celular, se for testar em dispositivo físico.

As versões devem respeitar a [compatibilidade do SDK Expo](https://docs.expo.dev/versions/latest/). Java não é necessário para usar apenas a versão web/celular conectada a um Firebase real.

Confira no terminal:

```sh
node --version
npm --version
java -version
```

Baixe o ZIP do código ou clone o repositório, substituindo `URL_DO_REPOSITORIO` pelo endereço correto:

```sh
git clone URL_DO_REPOSITORIO sgo-oficina
cd sgo-oficina
npm ci
npm ci --prefix functions
```

Se baixou o ZIP, abra o terminal na pasta que contém `package.json` e execute apenas os dois comandos `npm ci`. O segundo instala o Admin SDK para ferramentas locais, sem incorporá-lo ao aplicativo.

Crie a configuração com este comando, compatível com PowerShell, macOS e Linux:

```sh
node -e "const fs=require('node:fs');fs.copyFileSync('.env.example','.env',fs.constants.COPYFILE_EXCL)"
```

Se aparecer `EEXIST`, o `.env` já existe: revise o arquivo existente. O comando evita sobrescrevê-lo.

### Como preencher o arquivo de ambiente

Use o `.env.example` como modelo e preencha somente o seu `.env`. As instruções abaixo cobrem todas as variáveis do modelo. Para testar com emuladores, os seis campos Firebase podem ficar vazios; para conectar à nuvem, obtenha os valores do seu próprio projeto.

#### Firebase: onde encontrar os seis campos

1. Entre no [Firebase Console](https://console.firebase.google.com/) com uma conta que tenha acesso ao projeto.
2. Selecione o projeto e abra a engrenagem → **Configurações do projeto → Geral**.
3. Em **Seus aplicativos**, selecione o aplicativo **Web** (`</>`). Se não houver, use **Adicionar aplicativo → Web**, escolha um nome e conclua o registro. Firebase Hosting não é necessário para obter essa configuração.
4. Em **Configuração do SDK / Firebase SDK snippet**, escolha **Config** para visualizar o objeto `firebaseConfig`.
5. Copie os campos desse objeto para as variáveis correspondentes da tabela. Esse caminho também está descrito na [ajuda oficial do Firebase](https://support.google.com/firebase/answer/7015592/download-firebase-config-file-or-object).

| Variável no `.env` | Campo do `firebaseConfig` | Como preencher |
| --- | --- | --- |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | `apiKey` | Copie a chave do aplicativo Web. Não use chave privada, token ou credencial do Admin SDK. |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | `authDomain` | Copie o domínio informado, sem acrescentar `https://` ou caminhos. |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | `projectId` | Copie o ID textual do projeto; não use o nome de exibição nem o número do projeto. |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | `storageBucket` | Copie o nome exato do bucket, sem `gs://`. O sufixo pode variar; não monte o valor manualmente. |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` | Copie o identificador numérico como texto. Este projeto não utiliza notificações push. |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | `appId` | Copie o ID do aplicativo Web, identificado por `:web:`. Não use `measurementId`, pacote Android ou identificador iOS. |

Todos os valores devem vir da configuração do **mesmo aplicativo Web no mesmo projeto**. Este código usa o Firebase JS SDK também no celular: não precisa de `google-services.json`, `GoogleService-Info.plist` nem JSON de conta de serviço para preencher esses seis campos. Consulte os [campos da configuração Web](https://firebase.google.com/docs/web/learn-more#config-object).

Se preferir consultar pela CLI, substitua os dois identificadores pelos seus valores:

```sh
npx -y firebase-tools@latest login
npx -y firebase-tools@latest apps:list WEB --project SEU_PROJECT_ID
npx -y firebase-tools@latest apps:sdkconfig WEB APP_ID_WEB --project SEU_PROJECT_ID
```

O segundo comando lista os aplicativos Web; use o App ID correspondente no terceiro. A saída contém a configuração para fazer o mesmo mapeamento da tabela.

No `.env`, escreva uma variável por linha, no formato `NOME=valor`, copiando apenas o valor do campo, sem a sintaxe JavaScript do objeto e sem vírgula no final. No Firebase real, `apiKey`, `authDomain`, `projectId` e `appId` são exigidos pela inicialização atual. O bucket é utilizado nos anexos legados do Storage; fotos e notas novas seguem o fluxo descrito neste guia.

A chave da configuração Firebase identifica o projeto e não concede acesso administrativo. A autorização dos dados depende da autenticação e das regras; veja a [explicação oficial sobre chaves Firebase](https://firebase.google.com/docs/projects/api-keys#general-info).

#### ImgBB: obter a chave de upload

1. Acesse o [ImgBB](https://imgbb.com/), crie sua conta se necessário e faça login.
2. Com a conta conectada, abra a [página da API](https://api.imgbb.com/) e obtenha a **API key** disponibilizada para sua conta.
3. Copie a chave para `EXPO_PUBLIC_IMGBB_API_KEY` no seu `.env`. Use somente a chave, sem endereço de imagem, link de exclusão ou trecho de uma requisição de exemplo.

Essa chave é necessária para enviar fotos, inclusive quando o Firebase é emulado. Ela é enviada no campo `key` da API. Se não for testar fotos, pode deixar a variável vazia. Como tem prefixo `EXPO_PUBLIC_`, ela integra o aplicativo distribuído e não deve ser tratada como segredo de servidor.

#### Valores escolhidos localmente

Estas variáveis não são obtidas nos sites dos serviços:

| Variável | Como definir |
| --- | --- |
| `EXPO_PUBLIC_USE_EMULATORS` | Escreva `true` para os emuladores locais ou `false` para o Firebase real. Use esses valores literais, sem substituir por `sim`, `1` ou `yes`. |
| `EXPO_PUBLIC_EMULATOR_HOST` | Use `127.0.0.1` no navegador/simulador iOS e no Android físico por USB com `adb reverse`; no emulador do Android Studio, use `10.0.2.2`. Informe somente o endereço, sem protocolo, porta ou barra. Só é utilizado no modo emulado; consulte as instruções de conexão mais abaixo. |
| `ADMIN_PASSWORD` | Escolha sua própria senha para o administrador de demonstração, com pelo menos 8 caracteres, letras e números. No seu `.env`, descomente a linha `# ADMIN_PASSWORD=` e preencha o valor. Não é uma chave fornecida pelo Firebase. |

`ADMIN_PASSWORD` é lida somente pelo script `seed-admin.mjs`, que pode criar ou redefinir a senha da conta informada. Ela não concede privilégios sozinha e não deve receber o prefixo `EXPO_PUBLIC_`. Se usar `#` ou espaços na senha, envolva o valor em aspas duplas no `.env`. O procedimento para conceder acesso administrativo em um projeto real está na opção B.

Depois de alterar projeto, modo ou host, pare o Metro e execute `npx expo start --clear`; recarregue completamente o aplicativo e faça login novamente. Deixe o `.env.example` sem credenciais e mantenha o `.env` fora do Git.

## 2. Opção A: testar localmente, sem projeto Firebase real

O aplicativo usa o projeto fictício `demo-sgo`, sem recursos de produção. No `.env`, mantenha:

```dotenv
EXPO_PUBLIC_USE_EMULATORS=true
EXPO_PUBLIC_EMULATOR_HOST=127.0.0.1
```

Não precisa preencher as variáveis `EXPO_PUBLIC_FIREBASE_*` nesse modo.

### Terminal 1: iniciar os emuladores

```sh
npx -y firebase-tools@latest emulators:start --project demo-sgo --only auth,firestore,storage --export-on-exit=.firebase-data
```

Aguarde os serviços ficarem prontos. O painel fica em [localhost:4000](http://localhost:4000).

| Serviço | Porta |
| --- | --- |
| Firestore | 8080 |
| Authentication | 9099 |
| Storage | 9199 |
| Painel dos emuladores | 4000 |
| Expo/Metro | 8081, normalmente |

Encerre com `Ctrl+C` e aguarde a exportação. Nas próximas execuções, se `.firebase-data/firebase-export-metadata.json` existir, acrescente `--import=.firebase-data` para recuperar os dados. Sem importar, os emuladores iniciam sem os cadastros anteriores.

Este guia usa a CLI atual e os três emuladores necessários. O atalho legado `npm run emulators` também inicia Functions e não é o fluxo indicado aqui.

### Terminal 2: criar o administrador local

No seu `.env`, acrescente `ADMIN_PASSWORD=` e preencha uma senha de teste criada por você, com pelo menos 8 caracteres, incluindo letras e números. Não envie esse arquivo ao Git.

```sh
npm run seed:admin -- demo-sgo administrador@example.test
```

O endereço é fictício e serve somente ao emulador. Entre com ele e com a senha definida. O script concede a custom claim `admin: true`; se a conta local já existir, também redefine a senha. Não use esse comando para cadastrar clientes.

### Terminal 2: abrir a versão web

```sh
npm run web
```

Abra o endereço mostrado pelo Expo. Deixe os terminais do Expo e dos emuladores abertos.

Para uma primeira demonstração: cadastre um cliente, adicione um veículo, abra uma ordem, atualize uma etapa e registre um pagamento. O banco começa vazio; o comando de administrador não cria clientes nem ordens de exemplo.

**Fotos continuam usando um serviço real:** mesmo no modo local, o ImgBB exige internet e chave própria. Sem a chave, as demais funções podem ser utilizadas, mas o envio de fotos não funciona.

## 3. Executar no celular ou emulador

### Android físico com Firebase local, por USB

O `firebase.json` limita os emuladores a `127.0.0.1`. Mudar apenas o host para o IP da rede não permite o acesso pelo Wi-Fi.

1. Instale o Android SDK Platform-Tools e disponibilize `adb` no terminal.
2. Ative a depuração USB no Android, conecte o cabo e autorize o computador.
3. Confira o aparelho e encaminhe as portas:

```sh
adb devices
adb reverse tcp:8080 tcp:8080
adb reverse tcp:9099 tcp:9099
adb reverse tcp:9199 tcp:9199
adb reverse tcp:8081 tcp:8081
```

Mantenha o host do `.env` em `127.0.0.1`, deixe os emuladores ligados e execute:

```sh
npx expo start --localhost --clear
```

Abra no Expo Go o endereço `exp://127.0.0.1:8081`. Se o Metro escolher outra porta, ajuste o endereço e o respectivo `adb reverse`.

### Emulador do Android Studio

Depois de criar o administrador local pelo computador, altere no `.env`:

```dotenv
EXPO_PUBLIC_EMULATOR_HOST=10.0.2.2
```

Ligue o dispositivo virtual e execute:

```sh
npm run android
```

O endereço `10.0.2.2` permite ao emulador Android alcançar o computador. Para executar novamente o script de administrador no computador, volte o host para `127.0.0.1` antes de usá-lo.

### Celular pela rede com Firebase real

Configure a opção B abaixo. Conecte computador e celular à mesma rede e execute:

```sh
npm start
```

Abra o endereço/QR code no Expo Go compatível. Consulte as [instruções oficiais de execução](https://docs.expo.dev/get-started/start-developing/) para os detalhes de cada plataforma, inclusive autenticação do Expo Go no iOS.

No macOS com Xcode e simulador iOS configurados, use `npm run ios`. O simulador pode acessar os emuladores locais em `127.0.0.1`. No iPhone físico, a configuração local de rede precisa de ajustes adicionais; o caminho documentado para celular pela rede utiliza Firebase real.

## 4. Opção B: configurar seu próprio Firebase

Nos comandos abaixo, substitua `SEU_PROJECT_ID` pelo ID do seu projeto e `UID_DA_CONTA` pelo usuário correto.

1. No [Firebase Console](https://console.firebase.google.com/), crie ou selecione um projeto sob sua responsabilidade.
2. Registre um aplicativo **Web** para obter a configuração usada pelo Firebase JS SDK, inclusive no Android/iOS deste projeto.
3. Habilite **Authentication → E-mail/senha**.
4. Crie o **Cloud Firestore**, banco `(default)`, edição Standard, compatível com o código e as regras existentes.
5. Copie os dados públicos da configuração Web para os campos correspondentes do seu `.env`, seguindo [como preencher o arquivo de ambiente](#como-preencher-o-arquivo-de-ambiente), e defina `EXPO_PUBLIC_USE_EMULATORS=false`.
6. Publique as regras e os índices antes de cadastrar dados pelo aplicativo:

```sh
npx -y firebase-tools@latest login
npx -y firebase-tools@latest deploy --project SEU_PROJECT_ID --only firestore:rules,firestore:indexes
```

Informe sempre `--project` nos comandos de nuvem: o alias existente em `.firebaserc` pode pertencer a outro ambiente. Não é necessário fazer deploy no modo local.

Fotos novas usam ImgBB; notas novas usam Firestore. Cloud Storage é mantido para anexos legados. Se precisar deles, configure seu próprio bucket, preencha `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` e publique também as regras de Storage. A disponibilidade e os requisitos de cobrança desse serviço dependem do projeto.

### Autorizar o primeiro administrador no Firebase real

1. Crie a conta pelo cadastro do aplicativo ou pelo Authentication e obtenha seu UID.
2. Em um computador confiável, configure as [credenciais do Admin SDK](https://firebase.google.com/docs/admin/setup#initialize_the_sdk_in_non-google_environments), por Application Default Credentials, com as permissões necessárias. Para usar sua conta Google, instale a Google Cloud CLI e siga a [configuração local de ADC](https://cloud.google.com/docs/authentication/set-up-adc-local-dev-environment), executando `gcloud auth application-default login`. O login da Firebase CLI, sozinho, não configura essas credenciais.
3. Use um terminal sem variáveis `FIREBASE_AUTH_EMULATOR_HOST`/`FIRESTORE_EMULATOR_HOST` de testes. Confira a simulação:

```sh
node scripts/admin-access.mjs SEU_PROJECT_ID UID_DA_CONTA
```

Depois de conferir a conta e o projeto exibidos, aplique:

```sh
node scripts/admin-access.mjs SEU_PROJECT_ID UID_DA_CONTA --apply
```

Saia e entre novamente no aplicativo para renovar o token. O painel exige a [custom claim `admin: true`](https://firebase.google.com/docs/auth/admin/custom-claims); editar um campo `role` no Firestore não concede essa autorização.

Credenciais administrativas ficam somente no ambiente confiável, fora do repositório e do aplicativo.

## 5. Configurar imagens e anexos

Obtenha sua chave na [API do ImgBB](https://api.imgbb.com/) e preencha `EXPO_PUBLIC_IMGBB_API_KEY` no seu `.env`. Recarregue o aplicativo após alterar a configuração.

Para enviar: abra uma ordem como administrador → **Adicionar anexo** → escolha o tipo → selecione o arquivo → informe a descrição e a data → **Salvar anexo**.

| Tipo | Limite aplicado pelo aplicativo | Armazenamento |
| --- | --- | --- |
| Foto JPG/PNG | 5 MiB; descrição de 3 a 300 caracteres | ImgBB; URL e metadados no Firestore |
| Nota PDF/JPG/PNG | 750 KiB; descrição de 3 a 300 caracteres | Conteúdo e metadados protegidos no Firestore |

Fotos do ImgBB podem ser acessadas por quem possuir o link. No fluxo atual, a chave de upload também integra o cliente: mantê-la no `.env` evita publicá-la no Git, mas não a torna secreta no aplicativo distribuído.

## 6. Cadastro, login e acesso dos clientes

1. O cliente usa **Criar conta** e cadastra e-mail e senha.
2. O Authentication cria a conta; isso não concede acesso administrativo nem a um cadastro da oficina.
3. A conta sem vínculo registra uma solicitação de acesso.
4. O administrador confere a identidade, abre o cliente correspondente e usa **Vincular acesso** (ou **Adicionar acesso**, se já houver outra conta) para fazer a associação.
5. O cliente passa a consultar seus veículos, ordens, histórico e anexos.

Um cliente pode ter mais de um e-mail autorizado; cada conta mantém um cliente ativo. Remover acesso preserva a conta para eventual vinculação autorizada posterior. Ambos os perfis têm confirmação ao sair da conta.

## 7. Organização do código

```text
src/
  components/   Componentes compartilhados, Modal, datas e anexos
  config/       Firebase e persistência da autenticação
  contexts/     Sessão, permissões e assinaturas de dados
  navigation/   Rotas, abas e navegação
  screens/      Telas administrativas, autenticação e portal do cliente
  services/     Clientes, ordens, pagamentos e anexos
  utils/        Validações, datas, valores e erros
  theme.ts      Cores e estilos compartilhados
  types.ts      Tipos do domínio
scripts/        Administração, migração e ferramentas locais
tests/          Testes unitários, de regras, integração e navegação web
functions/      Código legado e dependências administrativas
docs/           Material técnico e registros de validação
```

| O que procurar | Arquivo |
| --- | --- |
| Cadastro, login e logout | [AuthContext.tsx](src/contexts/AuthContext.tsx) |
| Configuração Firebase | [firebase.ts](src/config/firebase.ts) |
| CRUD de clientes/veículos | [customers.ts](src/services/customers.ts) |
| Ordens e pagamentos | [orders.ts](src/services/orders.ts) |
| Integração de fotos | [imgbb.ts](src/services/imgbb.ts) e [attachments.ts](src/services/attachments.ts) |
| Modal reutilizável | [ui.tsx](src/components/ui.tsx) |
| Calendário nativo/web | [DateField.tsx](src/components/DateField.tsx) e [DateField.web.tsx](src/components/DateField.web.tsx) |
| Autorização dos dados | [firestore.rules](firestore.rules) e [storage.rules](storage.rules) |

## 8. Verificações e testes

Na raiz do projeto:

```sh
npm run lint
npm run typecheck
npm test
```

Para testar regras, com JDK 21 disponível e portas dos emuladores livres:

```sh
npm run test:rules
```

Para testar a navegação web completa, instale o Google Chrome e execute:

```sh
npx -y firebase-tools@latest emulators:exec --project demo-sgo --only auth,firestore,storage "npm run test:e2e"
```

Pare os emuladores iniciados manualmente antes desses comandos para evitar conflito de portas. Os testes de integração usam `demo-sgo`; os E2E simulam o ImgBB, portanto não comprovam o envio real de imagens. Teste também em dispositivo físico antes de apresentar ou distribuir o aplicativo.

## 9. Problemas comuns

| Sintoma | O que conferir |
| --- | --- |
| `node`, `npm`, `java` ou `adb` não encontrado | Instalação e `PATH`; reabra o terminal depois de instalar |
| Expo Go incompatível | Use a versão correspondente ao SDK 57 |
| Módulo desconhecido após trocar dependências | Pare o Metro, execute `npm ci` e reinicie com `npx expo start --clear` |
| Emuladores não iniciam | JDK 21, portas disponíveis e download inicial com internet |
| Celular não alcança Firebase local | Confira USB/`adb reverse`; `127.0.0.1` no celular normalmente aponta ao próprio aparelho |
| Tela sem acesso após cadastrar | É necessário vincular a conta ao cliente ou conceder a claim administrativa |
| Permissão negada ao salvar | Confira sessão, projeto, vínculo, claim e regras publicadas; não libere o banco para contornar o erro |
| Falha de foto no ImgBB | Chave, conexão com API/CDN, tipo/tamanho do arquivo e descrição válida |
| Mudança no `.env` sem efeito | Recarregue completamente; ao trocar Firebase real/emulado, pare o Metro, limpe o cache e faça novo login |

## 10. Compartilhar o projeto

O [.env.example](.env.example) contém somente campos de configuração e valores locais fictícios. O `.gitignore` exclui `.env`, suas variantes, dependências, caches, exportações dos emuladores, capturas e vídeos gerados.

Variáveis `EXPO_PUBLIC_*` são incorporadas ao aplicativo e podem ser lidas por quem o executa, conforme a [documentação de variáveis da Expo](https://docs.expo.dev/guides/environment-variables/). Nunca coloque senha administrativa, chave privada, JSON de conta de serviço ou token pessoal nessas variáveis.

Compartilhe código e configuração de exemplo, usando dados fictícios nas demonstrações. Se uma credencial já tiver sido publicada, removê-la do README ou adicioná-la ao `.gitignore` não a remove do histórico: revogue/substitua a credencial e revise o histórico antes de tornar o repositório público.

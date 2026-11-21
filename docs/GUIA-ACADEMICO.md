# Guia de apresentação — SGO

## Problema e proposta

Ordens, fotos, orçamentos e comprovantes podem ficar dispersos entre papel e WhatsApp. O SGO reúne atendimentos de uma oficina de chapeamento e pintura, organiza as etapas do reparo e permite ao cliente acompanhar as informações publicadas pela oficina. O financeiro registra receitas e despesas separadamente.

O aplicativo usa Expo, React Native e TypeScript. A organização separa **apresentação** (screens/components), **aplicação** (contexts/services/validações) e **dados** (Firebase Authentication, Firestore e ImgBB). Security Rules autorizam os documentos no servidor. Dados internos ficam separados dos documentos disponíveis ao cliente.

O fluxo principal usa Spark sem Cloud Functions. Fotos usam ImgBB; notas fiscais novas ficam privadas no Firestore. O cliente consulta os anexos da própria OS, enquanto somente administradores os adicionam. As funções anteriores e o leitor Storage permanecem como legado; a disponibilidade dos arquivos Storage depende do bucket e dos requisitos de plano.

## Correspondência com os requisitos

| Requisito da atividade | Evidência e situação |
| --- | --- |
| Tema livre | Gestão de oficina de chapeamento e pintura |
| Mínimo de 5 telas | Login, Cadastro, Home, Ordens, Detalhes, Clientes, Financeiro e Conta, além dos formulários e portal do cliente |
| Cadastro, login e logout Firebase | `AuthContext.tsx`, `LoginScreen.tsx`, `RegisterScreen.tsx` e telas de saída; cadastro público cria somente a conta Auth |
| Firestore com CRUD completo | Há criação, leitura e edição de clientes, veículos e ordens. Exclusão de documentos de negócio ainda não foi implementada: Delete permanece pendente |
| Imagens por API | `services/imgbb.ts` envia fotos; `services/attachments.ts` grava URL e metadados; miniatura e modal exibem a foto |
| Pelo menos um Modal | Atualização do andamento, inclusão/visualização de anexos e confirmação de saída administrativa |
| Pelo menos um DateTimePicker | `components/DateField.tsx` nas datas de ordens, atualizações, anexos e financeiro |
| Organização em pastas | `src/screens`, `components`, `contexts`, `services`, `navigation`, `config`, `utils` e tipos compartilhados |
| Navegação funcional | Stack com rotas condicionais à sessão e Bottom Tabs administrativas em `navigation/AppNavigator.tsx` |
| Qualidade e funcionamento | Lint, TypeScript e testes locais aprovados; escopo e limites registrados em `VALIDACAO.md` |

Código implementado não substitui a demonstração no Expo. A atividade pede código-fonte, vídeo e apresentação em **30 de novembro**. Este guia não comprova a gravação do vídeo ou a realização do seminário.

## Roteiro de demonstração

Prepare uma conta administrativa autorizada por custom claim e use apenas dados fictícios. Uma conta criada pelo botão público **Criar conta** não abre o painel.

1. Abra **Criar conta** e demonstre a validação de senha de 12 a 128 caracteres, com letras e números, e a confirmação. Cadastre uma conta de cliente com e-mail/senha.
2. Mostre **Acesso não liberado**, e-mail e UID selecionáveis. Explique que `accessRequests/{uid}` registra a solicitação sem guardar a senha.
3. Saia e entre com a conta administrativa já autorizada. Na aba **Clientes**, toque em **Novo cliente** e salve **Ana Souza** e telefone no modal. No cadastro, use **Adicionar veículo** para incluir **Chevrolet Onix 2020**, placa **ABC1D23**. Mostre a busca da lista, **Editar cliente** e o ícone de edição do veículo; a placa permanece bloqueada e o modelo pode ser alterado.
4. Explique a conferência de identidade antes da liberação. Em **Vincular acesso**, busque a conta pelo e-mail, selecione-a e toque em **Liberar acesso**. O UID é usado internamente, sem digitação no formulário administrativo.
5. Abra uma ordem para esse cliente/veículo. Descreva **reparo e pintura do para-lama dianteiro esquerdo**. Escolha entrada e previsão de entrega no calendário e mostre a rejeição de uma entrega anterior à entrada.
6. Informe mão de obra **1.200,00** e materiais **350,50**. Mostre o total **R$ 1.550,50**, salve e consulte os dados. Edite a ordem e confira a atualização persistida.
7. Em **Atualizar andamento**, informe observação pública e data, confirme no modal e mostre o histórico. Explique quais informações serão visíveis ao cliente.
8. Com a chave ImgBB configurada, envie uma foto fictícia do reparo e uma nota fiscal fictícia PDF de até 750 KiB. Confira a miniatura da foto, abra o modal e recarregue. Explique que fotos ImgBB são acessíveis por link; a nota nova fica privada no Firestore e não é enviada ao ImgBB.
9. No Financeiro, registre receita **500,00** e despesa **100,00**. Mostre saldo **400,00** e filtro por período. Demonstre o logout administrativo com confirmação.
10. Entre com a conta de cliente vinculada e mostre veículos, status, previsão, histórico, fotos e notas da própria OS. Abra a foto e baixe a nota no navegador. O cliente não possui botão para adicionar anexos. Orçamento, financeiro e observações internas permanecem administrativos; outra conta não pode consultar esses anexos.

O roteiro demonstra Create, Read e Update. Não apresente Delete como concluído sem implementação e validação. No celular, o calendário é o DateTimePicker nativo; no navegador, `.web.tsx` usa HTML. Execute também no Expo em Android/iOS para comprovar o comportamento nativo.

## Trechos centrais para explicar

Em `src/config/firebase.ts`, `initializeApp` recebe a configuração pública do `.env`; `getFirestore` obtém o banco e `createAuth` escolhe a persistência da plataforma. Não há credenciais administrativas no app.

Em `src/contexts/AuthContext.tsx`, `onIdTokenChanged` acompanha a sessão e as claims. `createUserWithEmailAndPassword`, `signInWithEmailAndPassword` e `signOut` executam cadastro, login e logout. Authentication gerencia a senha; o cadastro não cria perfil com `role` ou `customerId`. Rotas administrativas dependem da custom claim `admin: true`, atribuída em ambiente confiável.

Em `src/services/customers.ts`, o administrador salva cliente/veículo pelo SDK. Transações preservam vínculos e mantêm a projeção pública consistente. `requestClientAccess` cria a solicitação da conta atual; `linkCustomerAccount` vincula o UID ao cliente apenas na sessão administrativa, com validação também pelas regras. E-mail ajuda a localizar a conta; a identidade deve ser conferida pela oficina.

Em `src/services/orders.ts`, `createOrder` usa transação e ID estável para que repetir um envio não duplique a OS. Dados públicos e internos são gravados em documentos separados. `Timestamp.fromDate` converte a data escolhida; `serverTimestamp` registra o momento da gravação.

Em `src/contexts/DataContext.tsx`, `onSnapshot` mantém listas administrativas atualizadas; o retorno dos efeitos remove as assinaturas ao sair. `ClientScreen.tsx` consulta projeções públicas filtradas pelo `customerId` do perfil e reutiliza `Attachments.tsx` em cada OS, em modo de consulta. O cliente não escolhe nem edita esse vínculo. A chave por UID descarta o estado da sessão anterior.

Em `src/screens/OrderDetailScreen.tsx`, o modal guarda observação e data em estado local. Confirmar chama `advanceOrder`; a transação confere o status para detectar atualização concorrente antes de alterar o histórico.

Em `src/components/DateField.tsx`, DateTimePicker recebe `value`, `mode="date"`, `minimumDate` e `onChange`. No Android, somente a seleção confirmada altera a data. O Metro seleciona `DateField.web.tsx` no navegador.

Em `src/services/imgbb.ts`, `FormData` é enviado por `POST` à [API do ImgBB](https://api.imgbb.com/). A resposta é validada antes de salvar `imageUrl` no Firestore. `Attachments.tsx` mostra miniatura e foto no modal. JPG/PNG têm limite de 5 MB no app. Quem possui um link ImgBB pode abri-lo; os metadados são protegidos e o portal consulta apenas a própria OS.

A chave ImgBB fica no `.env` ignorado pelo Git, mas `EXPO_PUBLIC_*` entra no bundle e é acessível no app distribuído. Upload e metadados não formam uma transação entre serviços: uma falha Firestore após o upload pode deixar foto hospedada sem vínculo com a OS. O app não promete exclusão automática dessa imagem.

Notas fiscais novas aceitam PDF/JPG/PNG de até **750 KiB (768.000 bytes)**. `services/attachments.ts` grava metadados com `documentPath` e os dados `Bytes` em `content/file` no mesmo lote Firestore. As regras autorizam a leitura somente à administração ou ao cliente ativo da própria OS. Novas notas não usam ImgBB nem Storage.

No navegador, `openAttachmentDocument` baixa o PDF; no celular, usa cache do `expo-file-system` e `expo-sharing` do SDK 57. Essa parte nativa ainda precisa de demonstração em aparelho. Notas em imagem abrem no modal. Anexos antigos com `storagePath` preservam o leitor Storage, sem movimentação ou exclusão, sujeitos ao bucket e aos [requisitos do serviço](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024).

Em `src/utils/domain.ts`, valores monetários são convertidos para centavos inteiros; strings inválidas são rejeitadas em vez de convertidas silenciosamente para zero.

## Preservação e limites

- O login usa somente e-mail/senha; a opção por placa foi removida da interface. Contas e vínculos antigos são preservados. Perfis com credencial inicial continuam bloqueados e exigem revisão da oficina; o app não remove esse bloqueio.
- A adaptação é aditiva. Novas solicitações não substituem perfis ou titulares existentes. Troca de conta, placa ou titularidade exige revisão administrativa, identidade conferida e backup. O painel não reatribui vínculos legados.
- Ordens antigas continuam disponíveis à administração. O script de migração usa mapeamento conferido, simulação e backup antes de criar cópias. Originais e notas internas são preservados. Consulte o procedimento do README.
- Antes de publicar regras novas, guarde a versão remota em arquivo privado. Republicar o backup não apaga notas novas, mas pode bloquear sua leitura. O app anterior não lê `documentPath`: reversão exige coordenar app/regras e manter os três leitores, sem ação automática sobre dados. Emuladores não comprovam a publicação remota.
- O orçamento soma mão de obra e materiais; o financeiro registra pagamentos separadamente. Delete de documentos de negócio continua pendente.

## Dificuldades e avaliação manual

Explique as dificuldades efetivamente encontradas: alinhar Expo/Metro, identificar a dependência de Functions indisponíveis no Spark, separar autenticação de autorização, preservar vínculos e tratar falha na gravação da URL após o upload ImgBB. Mostre soluções no código e indique limites ainda não validados.

- Abra calendários no Android/iOS, confirme e cancele a seleção.
- Confira campos com teclado aberto, fonte ampliada e leitura de erros.
- Cancele a escolha de arquivo e confirme que nenhum anexo foi registrado.
- Envie foto fictícia ao ImgBB, abra o modal e confira novamente após recarga.
- Cadastre uma nota fictícia, baixe o PDF na conta de cliente e confira que outra conta não acessa o arquivo. No aparelho, valide a abertura das opções nativas e o cancelamento.
- Teste login incorreto, conta sem vínculo e perda de conexão.
- Feche e reabra o app para verificar persistência da sessão.
- Confira criação/edição dos documentos no Firestore e separação dos dados públicos e internos.

Na validação anterior da adaptação Spark passaram 13 testes unitários, 17 de regras/backend/migração e 3 E2E sem Functions; API/CDN ImgBB foram simuladas. O smoke test da skill `webapp-testing` passou no site local em mobile/desktop sem escritas em produção. Esses resultados são históricos: a validação das novas permissões, da nota privada e da visualização pelo cliente está registrada separadamente em `VALIDACAO.md`.

O bundle Android Hermes anterior foi gerado, mas execução nativa, vídeo e fluxo completo no Firebase real permanecem pendentes. A liberação de anexos altera regras Firestore e Storage; o estado da publicação atual está em `VALIDACAO.md`, sem mudança de plano. As regras do protótipo exigem revisão antes da distribuição ampla em produção. Testes e bundles não substituem a demonstração no aparelho, o vídeo nem a participação no seminário.

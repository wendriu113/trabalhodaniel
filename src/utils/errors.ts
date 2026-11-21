export type FunctionErrorContext = {
  operation: string;
  functionName: string;
  projectId: string;
  region: string;
  endpoint: string;
};
export type OperationErrorContext = { operation: string; service: string; projectId: string; path: string };

export function errorMessage(error: unknown): string {
  const failure = error as { code?: string; message?: string; functionContext?: FunctionErrorContext; operationContext?: OperationErrorContext } | null;
  const code = failure?.code;
  const context = failure?.functionContext;
  const messages: Record<string, string> = {
    'auth/invalid-credential': 'Login ou senha incorretos. Confira os dados informados.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/email-already-in-use': 'Este e-mail já está cadastrado. Entre na sua conta.',
    'auth/weak-password': 'Escolha uma senha com pelo menos 12 caracteres, incluindo letras e números.',
    'auth/invalid-email': 'Informe um e-mail válido.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    'auth/network-request-failed': 'Não foi possível conectar. Confira sua internet e tente novamente.',
    'auth/operation-not-allowed': 'Ative o login por e-mail e senha no console do Firebase.',
    'auth/configuration-not-found': 'Ative o Authentication e o login por e-mail/senha no console do projeto Firebase.',
    'permission-denied': 'Sua conta não tem permissão para esta operação. Entre novamente; se continuar, peça ao administrador para conferir a liberação e as regras publicadas.',
    'functions/unavailable': 'O serviço da oficina está indisponível. Tente novamente mais tarde.',
    'functions/internal': 'A chamada à Cloud Function falhou sem informar a causa exata. Confira a publicação da função, a conexão/CORS e os logs do Firebase.',
    'functions/not-found': 'Registro ou serviço não encontrado. Confira a publicação das funções da oficina.',
    'functions/unauthenticated': 'Sua sessão expirou. Saia e entre novamente.',
    'auth/user-disabled': 'Este acesso ainda não foi liberado. Consulte a oficina.',
    'unavailable': 'O banco está indisponível. Confira sua conexão e tente novamente.',
    'storage/unauthorized': 'Sem permissão para este arquivo. Confira as regras de armazenamento.',
    'storage/retry-limit-exceeded': 'O envio demorou demais. Confira a conexão e tente novamente.',
    'storage/quota-exceeded': 'O armazenamento atingiu sua cota. Verifique o projeto Firebase.',
  };
  const serverMessage = typeof failure?.message === 'string' ? failure.message.slice(0, 800) : 'Nenhuma mensagem recebida.';
  const knownServerError = code && ['functions/invalid-argument', 'functions/already-exists', 'functions/failed-precondition', 'functions/permission-denied'].includes(code);
  const message = knownServerError ? serverMessage : code ? messages[code] ?? `Não foi possível concluir (${code}). Tente novamente.` : error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.';
  const operation = failure?.operationContext;
  const text = operation ? [
    `Falha ao ${operation.operation}.`, `Serviço: ${operation.service}`, `Código: ${code || 'não informado'}`,
    `Projeto: ${operation.projectId}`, `Caminho: ${operation.path}`, `Retorno: ${serverMessage}`,
    ...(message !== serverMessage ? [message] : []),
  ].join('\n') : context ? [
    `Falha ao ${context.operation}.`,
    `Função: ${context.functionName}`,
    `Código: ${code || 'não informado'}`,
    `Projeto: ${context.projectId}`,
    `Região: ${context.region}`,
    `Destino: ${context.endpoint}`,
    `Retorno do Firebase: ${serverMessage}`,
    ...(message !== serverMessage ? [message] : []),
  ].join('\n') : message;
  // Registre somente o diagnóstico exibido, nunca o objeto com details/payload/credenciais.
  if (typeof __DEV__ !== 'undefined' && __DEV__) console.error('[SGO] Falha na operação', text);
  return text;
}

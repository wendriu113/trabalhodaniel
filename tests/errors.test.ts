import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage, type FunctionErrorContext } from '../src/utils/errors';

const context: FunctionErrorContext = {
  operation: 'salvar cliente', functionName: 'saveCustomer', projectId: 'ddm1-ceddf', region: 'southamerica-east1',
  endpoint: 'https://southamerica-east1-ddm1-ceddf.cloudfunctions.net/saveCustomer',
};
afterEach(() => mock.restoreAll());

test('erro de Firestore identifica caminho e preserva diagnóstico sem incluir payload', () => {
  const error = Object.assign(new Error('Missing or insufficient permissions.'), {
    code: 'permission-denied',
    operationContext: { operation: 'salvar cliente', service: 'Firestore', projectId: 'demo-sgo', path: 'customers/teste' },
    details: { password: 'SENHA-PRIVADA', token: 'TOKEN-PRIVADO' },
  });
  const message = errorMessage(error);
  for (const value of ['Falha ao salvar cliente.', 'Serviço: Firestore', 'Código: permission-denied', 'Projeto: demo-sgo', 'Caminho: customers/teste', 'Retorno: Missing or insufficient permissions.']) assert.ok(message.includes(value), value);
  for (const value of ['SENHA-PRIVADA', 'TOKEN-PRIVADO', 'functions/', 'Blaze']) assert.ok(!message.includes(value), value);
});

test('erro de Functions identifica operação, código e destino sem inventar a causa', () => {
  const error = Object.assign(new Error('internal'), { code: 'functions/internal', functionContext: context, details: { cpf: 'CPF-PRIVADO', password: 'SENHA-PRIVADA', token: 'TOKEN-PRIVADO' } });
  const message = errorMessage(error);
  for (const value of ['Falha ao salvar cliente.', 'Função: saveCustomer', 'Código: functions/internal', 'Projeto: ddm1-ceddf', 'Região: southamerica-east1', `Destino: ${context.endpoint}`, 'Retorno do Firebase: internal', 'sem informar a causa exata']) assert.ok(message.includes(value), value);
  for (const value of ['CPF-PRIVADO', 'SENHA-PRIVADA', 'TOKEN-PRIVADO', '404', 'Blaze']) assert.ok(!message.includes(value), value);
});

test('erro de validação mantém retorno do backend e identifica endpoint do emulador', () => {
  const endpoint = 'http://127.0.0.1:5001/demo-sgo/southamerica-east1/saveVehicle';
  const error = Object.assign(new Error('Placa inválida.'), { code: 'functions/invalid-argument', functionContext: { ...context, operation: 'salvar veículo', functionName: 'saveVehicle', projectId: 'demo-sgo', endpoint } });
  const message = errorMessage(error);
  assert.ok(message.includes('Falha ao salvar veículo.'));
  assert.ok(message.includes('Placa inválida.'));
  assert.ok(message.includes(endpoint));
  assert.ok(!message.includes('ddm1-ceddf'));
  assert.equal(errorMessage(new Error('Informe um CPF válido.')), 'Informe um CPF válido.');
});

test('console de desenvolvimento não recebe objeto bruto nem dados sensíveis em details', () => {
  const globals = globalThis as typeof globalThis & { __DEV__?: boolean };
  const previous = globals.__DEV__;
  globals.__DEV__ = true;
  const logger = mock.method(console, 'error', () => {});
  try {
    const error = Object.assign(new Error('internal'), { code: 'functions/internal', functionContext: context, details: { password: 'SEGREDO-DO-TESTE' } });
    const message = errorMessage(error);
    assert.deepEqual(logger.mock.calls[0]?.arguments, ['[SGO] Falha na operação', message]);
    assert.ok(!JSON.stringify(logger.mock.calls).includes('SEGREDO-DO-TESTE'));
  } finally {
    if (previous === undefined) delete globals.__DEV__;
    else globals.__DEV__ = previous;
  }
});

import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { firebase } from '../config/firebase';
import { normalizePlate, requireText, validPlate } from '../utils/domain';
import type { OperationErrorContext } from '../utils/errors';

function validId(value: string) {
  const id = requireText(value, 'Identificador', 1, 128);
  if (id.includes('/')) throw new Error('Identificador inválido.');
  return id;
}
async function requireAdmin() {
  const user = firebase().auth.currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente.');
  if ((await user.getIdTokenResult()).claims.admin !== true) throw new Error('Apenas administradores podem realizar esta operação.');
  return user;
}
async function firestoreOperation<T>(operation: string, path: string, action: () => Promise<T>): Promise<T> {
  try { return await action(); }
  catch (error) {
    const failure = error as { code?: string; message?: string } | null;
    const operationContext: OperationErrorContext = { operation, service: 'Firestore', projectId: firebase().auth.app.options.projectId || 'não informado', path };
    throw Object.assign(new Error(failure?.message || 'Nenhuma mensagem recebida.'), { code: failure?.code, operationContext });
  }
}

export async function saveCustomer(input: { id: string; name: string; phone: string }) {
  const id = validId(input.id);
  return firestoreOperation('salvar cliente', `customers/${id}`, async () => {
    const user = await requireAdmin();
    const name = requireText(input.name, 'Nome do cliente', 2, 160), phone = input.phone.replace(/\D/g, '');
    if (!/^\d{10,11}$/.test(phone)) throw new Error('Informe telefone com DDD, com 10 ou 11 dígitos.');
    const ref = doc(firebase().db, 'customers', id);
    await runTransaction(firebase().db, async tx => {
      const previous = await tx.get(ref);
      if (previous.exists()) tx.update(ref, { name, phone, updatedAt: serverTimestamp() });
      else tx.set(ref, { name, phone, ownerUid: '', createdBy: user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    });
  });
}
export async function saveVehicle(input: { customerId: string; plate: string; model: string }) {
  const plate = normalizePlate(input.plate), customerId = validId(input.customerId);
  return firestoreOperation('salvar veículo', `vehicles/${plate}`, async () => {
    const user = await requireAdmin();
    if (!validPlate(plate)) throw new Error('Informe uma placa válida.');
    const model = requireText(input.model, 'Modelo do veículo', 2, 160), db = firebase().db;
    const ref = doc(db, 'vehicles', plate);
    await runTransaction(db, async tx => {
      const [customer, vehicle] = await Promise.all([tx.get(doc(db, 'customers', customerId)), tx.get(ref)]);
      if (!customer.exists()) throw new Error('Cliente não encontrado.');
      if (vehicle.exists() && vehicle.data().customerId !== customerId) throw new Error('Esta placa já pertence a outro cliente.');
      tx.set(doc(db, 'customerVehicles', plate), { plate, model, customerId });
      if (vehicle.exists()) tx.update(ref, { model, updatedAt: serverTimestamp() });
      else tx.set(ref, { plate, model, customerId, ownerUid: customer.data().ownerUid || '', userId: customer.data().ownerUid || '', createdBy: user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    });
  });
}

export async function requestClientAccess() {
  const user = firebase().auth.currentUser;
  if (!user?.email) throw new Error('Entre com uma conta de e-mail e senha para solicitar acesso.');
  return firestoreOperation('solicitar vínculo da conta', `accessRequests/${user.uid}`, async () => {
    const ref = doc(firebase().db, 'accessRequests', user.uid);
    await runTransaction(firebase().db, async tx => {
      const request = await tx.get(ref);
      if (!request.exists()) tx.set(ref, { email: user.email, createdAt: serverTimestamp() });
    });
  });
}

export async function linkCustomerAccount(input: { customerId: string; uid: string }) {
  const customerId = validId(input.customerId), uid = validId(input.uid);
  return firestoreOperation('vincular conta do cliente', `customers/${customerId} / users/${uid}`, async () => {
    await requireAdmin();
    const db = firebase().db, customerRef = doc(db, 'customers', customerId), profileRef = doc(db, 'users', uid), requestRef = doc(db, 'accessRequests', uid);
    await runTransaction(db, async tx => {
      const [customer, profile, request] = await Promise.all([tx.get(customerRef), tx.get(profileRef), tx.get(requestRef)]);
      if (!customer.exists()) throw new Error('Cliente não encontrado.');
      if (!request.exists()) throw new Error('A conta deve se cadastrar e solicitar acesso antes do vínculo.');
      if (customer.data().ownerUid && customer.data().ownerUid !== uid) throw new Error('Este cliente já possui uma conta vinculada. A troca exige revisão administrativa dos vínculos.');
      if (request.data().linkedCustomerId && request.data().linkedCustomerId !== customerId) throw new Error('Esta conta já está vinculada a outro cliente.');
      if (profile.exists() && (profile.data().role !== 'client' || profile.data().customerId !== customerId || profile.data().mustChangePassword !== false)) throw new Error('A conta já possui um perfil diferente ou exige revisão do acesso antigo.');
      if (customer.data().ownerUid === uid && profile.exists() && request.data().linkedCustomerId === customerId) return;
      if (!profile.exists()) tx.set(profileRef, { role: 'client', customerId, mustChangePassword: false, credentialsValidAfter: 0, createdAt: serverTimestamp() });
      tx.update(customerRef, { ownerUid: uid, updatedAt: serverTimestamp() });
      tx.update(requestRef, { linkedCustomerId: customerId });
    });
  });
}

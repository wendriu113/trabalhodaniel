import { collection, collectionGroup, deleteField, doc, getDocsFromServer, limit, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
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
      if (previous.data()?.deletedAt) throw new Error('Este cliente foi excluído. Restaure o cadastro antes de editar.');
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
      if (customer.data().deletedAt) throw new Error('Este cliente foi excluído. Restaure o cadastro antes de salvar veículos.');
      if (vehicle.exists() && vehicle.data().customerId !== customerId) throw new Error('Esta placa já pertence a outro cliente.');
      tx.set(doc(db, 'customerVehicles', plate), { plate, model, customerId });
      if (vehicle.exists()) tx.update(ref, { model, updatedAt: serverTimestamp() });
      else {
        tx.set(ref, { plate, model, customerId, ownerUid: customer.data().ownerUid || '', userId: customer.data().ownerUid || '', createdBy: user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        // Faz uma exclusão concorrente do cliente conferir os vínculos novamente.
        if (customer.data().ownerUid === '') tx.update(customer.ref, { updatedAt: serverTimestamp() });
      }
    });
  });
}

export async function deleteCustomer(value: string) {
  const id = validId(value);
  return firestoreOperation('excluir cliente', `customers/${id}`, async () => {
    const user = await requireAdmin();
    const db = firebase().db, ref = doc(db, 'customers', id);
    await runTransaction(db, async tx => {
      const customer = await tx.get(ref);
      if (!customer.exists()) throw new Error('Cliente não encontrado.');
      if (customer.data().deletedAt) return;
      // ponytail: oficina pequena; revisão administrativa se houver mais de 400 perfis associados.
      const linked = await getDocsFromServer(query(collection(db, 'users'), where('customerId', '==', id), limit(401)));
      if (linked.size > 400) throw new Error('Este cliente possui muitos perfis associados. Solicite revisão administrativa antes de excluir.');
      const profiles = await Promise.all(linked.docs.map(profile => tx.get(profile.ref)));
      tx.update(ref, { deletedAt: serverTimestamp(), deletedBy: user.uid, updatedAt: serverTimestamp() });
      for (const profile of profiles) {
        if (profile.exists() && profile.data().role === 'client' && profile.data().customerId === id) {
          tx.update(profile.ref, { customerDeletedAt: serverTimestamp() });
        }
      }
    });
  });
}

export async function deleteVehicle(value: string) {
  const plate = normalizePlate(value);
  return firestoreOperation('excluir veículo', `vehicles/${plate}`, async () => {
    await requireAdmin();
    if (!validPlate(plate)) throw new Error('Informe uma placa válida.');
    const db = firebase().db, ref = doc(db, 'vehicles', plate), publicRef = doc(db, 'customerVehicles', plate);
    await runTransaction(db, async tx => {
      const [vehicle, projection] = await Promise.all([tx.get(ref), tx.get(publicRef)]);
      if (!vehicle.exists()) throw new Error('Veículo não encontrado.');
      const data = vehicle.data();
      if ('provisioningUid' in data || typeof data.ownerUid !== 'string' || data.userId !== data.ownerUid) throw new Error('Veículos com vínculo do formato anterior não podem ser excluídos.');
      if (projection.exists() && projection.data().customerId !== data.customerId) throw new Error('Os cadastros do veículo estão inconsistentes. Solicite revisão antes de excluir.');
      const [byVehicle, byPlate, legacy] = await Promise.all([
        getDocsFromServer(query(collection(db, 'serviceOrders'), where('vehicleId', '==', plate), limit(1))),
        getDocsFromServer(query(collection(db, 'serviceOrders'), where('plate', '==', plate), limit(1))),
        getDocsFromServer(collectionGroup(db, 'orders')),
      ]);
      if (!byVehicle.empty || !byPlate.empty || legacy.docs.some(item => normalizePlate(String(item.data().plate || '')) === plate)) throw new Error('Veículos com ordens de serviço atuais ou antigas não podem ser excluídos.');
      tx.delete(publicRef);
      tx.delete(ref);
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
      if (customer.data().deletedAt) throw new Error('Este cliente foi excluído. Restaure o cadastro antes de vincular uma conta.');
      if (!request.exists()) throw new Error('A conta deve se cadastrar e solicitar acesso antes do vínculo.');
      const previousCustomerId = profile.exists() ? profile.data().customerId : request.data().linkedCustomerId;
      const revoked = profile.exists() && !!profile.data().accessRevokedAt;
      if (profile.exists()) {
        if (profile.data().role !== 'client' || profile.data().mustChangePassword !== false) throw new Error('A conta já possui um perfil diferente ou exige revisão do acesso antigo.');
        if (typeof previousCustomerId !== 'string' || !previousCustomerId || request.data().linkedCustomerId !== previousCustomerId) throw new Error('Os vínculos desta conta estão inconsistentes. Solicite revisão administrativa.');
        if (previousCustomerId === customerId && !revoked) {
          if (profile.data().customerDeletedAt) throw new Error('Esta conta ainda possui o acesso suspenso. Solicite revisão administrativa.');
          return;
        }
      }
      if (previousCustomerId && !revoked) {
        const previousCustomer = await tx.get(doc(db, 'customers', validId(previousCustomerId)));
        if (!previousCustomer.exists() || !previousCustomer.data().deletedAt) throw new Error('Esta conta já está vinculada a outro cliente ativo. Exclua o cadastro anterior antes de reutilizar o acesso.');
      }
      if (profile.exists()) tx.update(profileRef, { customerId, customerDeletedAt: deleteField(), accessRevokedAt: deleteField(), accessRevokedBy: deleteField() });
      else tx.set(profileRef, { role: 'client', customerId, mustChangePassword: false, credentialsValidAfter: 0, createdAt: serverTimestamp() });
      // O primeiro UID fica como referência histórica; cada perfil autoriza seu próprio vínculo.
      tx.update(customerRef, { ...(customer.data().ownerUid === '' ? { ownerUid: uid } : {}), updatedAt: serverTimestamp() });
      tx.update(requestRef, { linkedCustomerId: customerId });
    });
  });
}

export async function unlinkCustomerAccount(input: { customerId: string; uid: string }) {
  const customerId = validId(input.customerId), uid = validId(input.uid);
  return firestoreOperation('remover acesso do cliente', `customers/${customerId} / users/${uid}`, async () => {
    const user = await requireAdmin();
    const db = firebase().db, customerRef = doc(db, 'customers', customerId), profileRef = doc(db, 'users', uid), requestRef = doc(db, 'accessRequests', uid);
    await runTransaction(db, async tx => {
      const [customer, profile, request] = await Promise.all([tx.get(customerRef), tx.get(profileRef), tx.get(requestRef)]);
      if (!customer.exists()) throw new Error('Cliente não encontrado.');
      if (customer.data().deletedAt) throw new Error('Este cliente foi excluído.');
      if (!profile.exists() || profile.data().role !== 'client' || profile.data().mustChangePassword !== false) throw new Error('A conta exige revisão administrativa antes de remover o acesso.');
      if (profile.data().customerId !== customerId || !request.exists() || request.data().linkedCustomerId !== customerId) throw new Error('O vínculo desta conta mudou. Atualize o cadastro antes de remover o acesso.');
      if (profile.data().accessRevokedAt) return;
      tx.update(profileRef, { accessRevokedAt: serverTimestamp(), accessRevokedBy: user.uid });
      tx.update(customerRef, { updatedAt: serverTimestamp() });
    });
  });
}

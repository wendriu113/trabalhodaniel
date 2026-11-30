import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, doc, getDoc, getDocs, query, where, orderBy, setDoc, updateDoc, deleteDoc, deleteField, Bytes, Timestamp, serverTimestamp, writeBatch, runTransaction } from 'firebase/firestore';
import { deleteObject, getBytes, listAll, ref, updateMetadata, uploadBytes } from 'firebase/storage';
let env: RulesTestEnvironment;
const date = Timestamp.fromDate(new Date(2026, 8, 19, 12));
const publicOrder = () => ({ customerId: 'c1', vehicleId: 'ABC1D23', ownerUid: 'alice', createdBy: 'admin', vehicle: 'Onix', plate: 'ABC1D23', entryDate: date, deliveryDate: date, status: 'Veículo recebido', publicNotes: '', history: [], totalCents: 40000, paidCents: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const internal = { customerName: 'Ana Souza', phone: '51999999999', description: 'Reparar pintura', laborCents: 30000, partsCents: 10000, internalNotes: 'Custo interno confidencial' };
const admin = () => env.authenticatedContext('admin', { admin: true }).firestore();
const customer = () => ({ name: 'Cliente novo', phone: '51999999999', ownerUid: '', createdBy: 'admin', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const clientProfile = (customerId = 'new') => ({ role: 'client', customerId, mustChangePassword: false, credentialsValidAfter: 0, createdAt: serverTimestamp() });
const vehicle = (plate = 'DEF2G34', customerId = 'new', ownerUid = '') => ({ plate, model: 'Onix', customerId, ownerUid, userId: ownerUid, createdBy: 'admin', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const note = (id = 'invoice') => ({ kind: 'nota', name: 'nota.pdf', caption: 'Nota fiscal do reparo', contentType: 'application/pdf', size: 2, occurredAt: date, createdAt: serverTimestamp(), documentPath: `users/admin/orders/os1/attachments/${id}/content/file` });
function noteBatch(db: ReturnType<typeof admin>, id = 'invoice', metadata: Record<string, unknown> = note(id), contents: Record<string, unknown> = { data: Bytes.fromUint8Array(new Uint8Array([1, 2])) }, contentId = 'file') {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users/admin/orders/os1/attachments', id), metadata);
  batch.set(doc(db, 'users/admin/orders/os1/attachments', id, 'content', contentId), contents);
  return batch;
}
async function requestAccess(uid = 'new-client') {
  const email = `${uid}@example.test`;
  const db = env.authenticatedContext(uid, { email }).firestore();
  await setDoc(doc(db, 'accessRequests', uid), { email, createdAt: serverTimestamp() });
  return db;
}
function vehicleBatch(db: ReturnType<typeof admin>, data: { plate: string; model: string; customerId: string } & Record<string, unknown> = vehicle()) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'vehicles', data.plate), data);
  batch.set(doc(db, 'customerVehicles', data.plate), { plate: data.plate, model: data.model, customerId: data.customerId });
  return batch;
}
function bindingBatch(db: ReturnType<typeof admin>, uid = 'new-client', profile: Record<string, unknown> = clientProfile(), requestChanges = { linkedCustomerId: 'new' }, customerChanges: Record<string, unknown> = { ownerUid: uid }) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'customers/new'), { ...customerChanges, updatedAt: serverTimestamp() });
  batch.set(doc(db, 'users', uid), profile);
  batch.update(doc(db, 'accessRequests', uid), requestChanges);
  return batch;
}
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-sgo',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
    storage: { host: '127.0.0.1', port: 9199, rules: readFileSync('storage.rules', 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore(); await env.clearStorage();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, 'users/alice'), { role: 'client', customerId: 'c1', mustChangePassword: false }),
      setDoc(doc(db, 'users/aliceSecondPlate'), { role: 'client', customerId: 'c1', mustChangePassword: false }),
      setDoc(doc(db, 'users/bob'), { role: 'client', customerId: 'c2', mustChangePassword: false }),
      setDoc(doc(db, 'users/initial'), { role: 'client', customerId: 'c1', mustChangePassword: true }),
      setDoc(doc(db, 'customers/c1'), { name: 'Ana', ownerUid: 'alice' }),
      setDoc(doc(db, 'vehicles/ABC1D23'), { plate: 'ABC1D23', customerId: 'c1' }),
    ]);
  });
});
after(async () => { await env?.cleanup(); });
test('administrador cria com transação (inclui leitura de documento inexistente), edita e consulta OS', async () => {
  const db = admin(), ref = doc(db, 'serviceOrders/os1');
  await assertSucceeds(runTransaction(db, async tx => {
    if (!(await tx.get(ref)).exists()) {
      tx.set(ref, publicOrder()); tx.set(doc(db, 'serviceOrderInternal/os1'), internal);
    }
  }));
  await assertSucceeds(updateDoc(ref, { publicNotes: 'Previsão confirmada', updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db, 'serviceOrderInternal/os1'), { internalNotes: 'Somente oficina' }));
  await assertSucceeds(getDocs(collection(db, 'serviceOrders')));
});

test('administrador exclui OS logicamente sem apagar dados internos ou histórico', async () => {
  const db = admin(), orderRef = doc(db, 'serviceOrders/os1'), privateRef = doc(db, 'serviceOrderInternal/os1');
  const eventRef = doc(db, 'serviceOrderUpdates/update1');
  const create = writeBatch(db);
  create.set(orderRef, publicOrder()); create.set(privateRef, internal);
  create.set(eventRef, { orderId: 'os1', customerId: 'c1', createdBy: 'admin', status: 'Veículo recebido', publicNotes: 'Recebido para reparo', occurredAt: date, createdAt: serverTimestamp() });
  await create.commit();
  await assertFails(deleteDoc(orderRef));
  await assertFails(deleteDoc(privateRef));
  await assertFails(deleteDoc(eventRef));
  const before = (await getDoc(orderRef)).data()!;
  const privateBefore = (await getDoc(privateRef)).data(), eventBefore = (await getDoc(eventRef)).data();
  await assertSucceeds(updateDoc(orderRef, { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() }));
  const deleted = (await getDoc(orderRef)).data()!;
  assert.equal(deleted.deletedBy, 'admin');
  assert.ok(deleted.deletedAt instanceof Timestamp);
  for (const [key, value] of Object.entries(before)) if (key !== 'updatedAt') assert.deepEqual(deleted[key], value);
  assert.deepEqual((await getDoc(privateRef)).data(), privateBefore);
  assert.deepEqual((await getDoc(eventRef)).data(), eventBefore);
  assert.equal((await getDoc(doc(db, 'customers/c1'))).exists(), true);
  assert.equal((await getDoc(doc(db, 'vehicles/ABC1D23'))).exists(), true);
});

test('cliente, visitante e papel admin no documento não autorizam exclusão da OS', async () => {
  const db = admin(), create = writeBatch(db);
  create.set(doc(db, 'serviceOrders/os1'), publicOrder());
  create.set(doc(db, 'serviceOrderInternal/os1'), internal);
  await create.commit();
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'users/impostor'), { role: 'admin' }));
  for (const actor of [env.authenticatedContext('alice').firestore(), env.authenticatedContext('bob').firestore(), env.authenticatedContext('impostor').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(updateDoc(doc(actor, 'serviceOrders/os1'), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() }));
    const remove = writeBatch(actor);
    remove.delete(doc(actor, 'serviceOrders/os1')); remove.delete(doc(actor, 'serviceOrderInternal/os1'));
    await assertFails(remove.commit());
    await assertFails(deleteDoc(doc(actor, 'serviceOrders/os1')));
  }
  assert.equal((await getDoc(doc(db, 'serviceOrders/os1'))).exists(), true);
});

test('exclusão lógica aceita OS com pagamentos e cópias migradas preservando os dados', async () => {
  const db = admin();
  for (const id of ['paid', 'migrated']) {
    const create = writeBatch(db);
    create.set(doc(db, 'serviceOrders', id), publicOrder());
    create.set(doc(db, 'serviceOrderInternal', id), internal);
    await create.commit();
  }
  await updateDoc(doc(db, 'serviceOrders/paid'), { paidCents: 100, updatedAt: serverTimestamp() });
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'users/admin/orders/migrated'), internal));
  for (const id of ['paid', 'migrated']) {
    const remove = writeBatch(db);
    remove.delete(doc(db, 'serviceOrders', id)); remove.delete(doc(db, 'serviceOrderInternal', id));
    await assertFails(remove.commit());
    const before = (await getDoc(doc(db, 'serviceOrders', id))).data()!;
    await assertSucceeds(updateDoc(doc(db, 'serviceOrders', id), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() }));
    const archived = (await getDoc(doc(db, 'serviceOrders', id))).data()!;
    assert.equal(archived.deletedBy, 'admin');
    for (const [key, value] of Object.entries(before)) if (key !== 'updatedAt') assert.deepEqual(archived[key], value);
    assert.equal((await getDoc(doc(db, 'serviceOrders', id))).exists(), true);
    assert.equal((await getDoc(doc(db, 'serviceOrderInternal', id))).exists(), true);
  }
  assert.equal((await getDoc(doc(db, 'users/admin/orders/migrated'))).exists(), true);
});

test('remover uma OS não autoriza excluir o histórico de outra ordem', async () => {
  const db = admin(), create = writeBatch(db);
  for (const id of ['os1', 'other']) {
    create.set(doc(db, 'serviceOrders', id), publicOrder());
    create.set(doc(db, 'serviceOrderInternal', id), internal);
  }
  create.set(doc(db, 'serviceOrderUpdates/other'), { orderId: 'other', customerId: 'c1', createdBy: 'admin', status: 'Veículo recebido', publicNotes: 'Recebido para reparo', occurredAt: date, createdAt: serverTimestamp() });
  await create.commit();
  const remove = writeBatch(db);
  remove.delete(doc(db, 'serviceOrders/os1')); remove.delete(doc(db, 'serviceOrderInternal/os1')); remove.delete(doc(db, 'serviceOrderUpdates/other'));
  await assertFails(remove.commit());
  assert.equal((await getDoc(doc(db, 'serviceOrderUpdates/other'))).exists(), true);
});

test('consulta global de anexos é administrativa e anexar não pode acompanhar a exclusão do pai', async () => {
  const db = admin(), create = writeBatch(db);
  create.set(doc(db, 'serviceOrders/os1'), publicOrder()); create.set(doc(db, 'serviceOrderInternal/os1'), internal);
  await create.commit();
  const attachment = { kind: 'foto', name: 'reparo.jpg', caption: 'Antes do reparo', imageUrl: 'https://i.ibb.co/abc/reparo.jpg', contentType: 'image/jpeg', size: 100, occurredAt: date, createdAt: serverTimestamp() };
  await setDoc(doc(db, 'users/other-admin/orders/os1/attachments/photo'), attachment);
  assert.equal((await assertSucceeds(getDocs(collectionGroup(db, 'attachments')))).size, 1);
  for (const actor of [env.authenticatedContext('alice').firestore(), env.authenticatedContext('impostor').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDocs(collectionGroup(actor, 'attachments')));
  }
  const removeAndUpload = writeBatch(db);
  removeAndUpload.delete(doc(db, 'serviceOrders/os1')); removeAndUpload.delete(doc(db, 'serviceOrderInternal/os1'));
  removeAndUpload.set(doc(db, 'users/admin/orders/os1/attachments/late-photo'), attachment);
  await assertFails(removeAndUpload.commit());
  assert.equal((await getDoc(doc(db, 'serviceOrders/os1'))).exists(), true);
});
test('cliente lê somente OS do seu vínculo; segunda placa do mesmo cliente também lê', async () => {
  await setDoc(doc(admin(), 'serviceOrders/os1'), publicOrder());
  for (const uid of ['alice', 'aliceSecondPlate']) {
    const db = env.authenticatedContext(uid).firestore();
    await assertSucceeds(getDoc(doc(db, 'serviceOrders/os1')));
    await assertSucceeds(getDocs(query(collection(db, 'serviceOrders'), where('customerId', '==', 'c1'))));
    await assertFails(getDocs(collection(db, 'serviceOrders')));
    await assertFails(getDocs(query(collection(db, 'serviceOrders'), where('customerId', '==', 'c2'))));
    await assertFails(setDoc(doc(db, 'serviceOrders/os2'), publicOrder()));
    await assertFails(updateDoc(doc(db, 'serviceOrders/os1'), { status: 'Entregue', updatedAt: serverTimestamp() }));
  }
  for (const db of [env.authenticatedContext('bob').firestore(), env.unauthenticatedContext().firestore(), env.authenticatedContext('initial').firestore()]) {
    await assertFails(getDoc(doc(db, 'serviceOrders/os1')));
    await assertFails(setDoc(doc(db, 'serviceOrders/os2'), publicOrder()));
  }
});
test('campos internos, perfis falsos e vínculos adulterados são bloqueados', async () => {
  const db = admin();
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  await setDoc(doc(db, 'serviceOrderInternal/os1'), internal);
  const client = env.authenticatedContext('alice').firestore();
  await assertFails(getDoc(doc(client, 'serviceOrderInternal/os1')));
  await assertFails(getDoc(doc(client, 'customers/c1')));
  await assertFails(getDoc(doc(client, 'vehicles/ABC1D23')));
  await assertFails(updateDoc(doc(client, 'users/alice'), { role: 'admin', customerId: 'c2', mustChangePassword: false }));
  await assertFails(setDoc(doc(db, 'users/admin'), { role: 'admin' }));
  await assertFails(setDoc(doc(db, 'serviceOrders/invalid'), { ...publicOrder(), internalNotes: 'secret' }));
  await assertFails(setDoc(doc(db, 'serviceOrders/invalid'), { ...publicOrder(), cpf: '52998224725' }));
  await assertFails(setDoc(doc(db, 'serviceOrders/invalid'), { ...publicOrder(), customerId: 'c2' }));
  await assertFails(setDoc(doc(db, 'serviceOrders/invalid'), { ...publicOrder(), deliveryDate: Timestamp.fromMillis(1) }));
  await assertFails(updateDoc(doc(db, 'serviceOrders/os1'), { createdBy: 'intruder', updatedAt: serverTimestamp() }));
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'users/impostor'), { role: 'admin' }));
  await assertFails(setDoc(doc(env.authenticatedContext('impostor').firestore(), 'serviceOrders/os2'), publicOrder()));
});
test('atualização pública é imutável e segue vínculo e status da OS', async () => {
  const db = admin(); await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  const event = { orderId: 'os1', customerId: 'c1', createdBy: 'admin', status: 'Em diagnóstico', publicNotes: 'Em avaliação', occurredAt: date, createdAt: serverTimestamp() };
  const batch = writeBatch(db);
  batch.update(doc(db, 'serviceOrders/os1'), { status: 'Em diagnóstico', updatedAt: serverTimestamp() });
  batch.set(doc(db, 'serviceOrderUpdates/update1'), event);
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDoc(doc(env.authenticatedContext('alice').firestore(), 'serviceOrderUpdates/update1')));
  await assertFails(getDoc(doc(env.authenticatedContext('bob').firestore(), 'serviceOrderUpdates/update1')));
  await assertFails(setDoc(doc(db, 'serviceOrderUpdates/update2'), { ...event, customerId: 'c2' }));
  await assertFails(updateDoc(doc(db, 'serviceOrderUpdates/update1'), { publicNotes: 'Alterado' }));
});
test('troca inicial bloqueia ID token antigo; nova autenticação libera dados', async () => {
  await setDoc(doc(admin(), 'serviceOrders/os1'), { ...publicOrder(), deliveryDate: null });
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'users/alice'), { credentialsValidAfter: 100 });
    await setDoc(doc(context.firestore(), 'customerVehicles/ABC1D23'), { plate: 'ABC1D23', model: 'Onix', customerId: 'c1' });
  });
  const old = env.authenticatedContext('alice', { auth_time: 99 }).firestore();
  const fresh = env.authenticatedContext('alice', { auth_time: 100 }).firestore();
  await assertFails(getDoc(doc(old, 'serviceOrders/os1')));
  await assertFails(getDoc(doc(old, 'customerVehicles/ABC1D23')));
  await assertSucceeds(getDoc(doc(fresh, 'serviceOrders/os1')));
  await assertSucceeds(getDocs(query(collection(fresh, 'customerVehicles'), where('customerId', '==', 'c1'))));
  await assertFails(getDoc(doc(env.authenticatedContext('bob').firestore(), 'customerVehicles/ABC1D23')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'customerVehicles/ABC1D23')));
});
test('financeiro e documentos legados não ficam disponíveis a clientes', async () => {
  const db = admin(), ref = doc(db, 'users/admin/movements/m1');
  const movement = { kind: 'receita', description: 'Pagamento', amountCents: 20000, occurredAt: date, createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(ref, movement));
  await assertFails(setDoc(ref, { ...movement, amountCents: -1 }));
  await assertFails(getDoc(doc(env.authenticatedContext('alice').firestore(), 'users/admin/movements/m1')));
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  const payment = writeBatch(db);
  payment.update(doc(db, 'serviceOrders/os1'), { paidCents: 20000, updatedAt: serverTimestamp() });
  payment.set(doc(db, 'users/admin/movements/payment'), { ...movement, orderId: 'os1' });
  await assertSucceeds(payment.commit());
  await assertFails(updateDoc(doc(db, 'serviceOrders/os1'), { paidCents: 50000, updatedAt: serverTimestamp() }));
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'users/alice/orders/legacy'), internal));
  await assertSucceeds(getDoc(doc(db, 'users/alice/orders/legacy')));
  await assertFails(getDoc(doc(env.authenticatedContext('alice').firestore(), 'users/alice/orders/legacy')));
});
test('anexos da OS permitem leitura do cliente; uploads Storage mantem validacao administrativa', async () => {
  const storage = env.authenticatedContext('admin', { admin: true }).storage();
  const path = 'users/admin/orders/os1/photo';
  await assertSucceeds(uploadBytes(ref(storage, path), new Uint8Array([1, 2]), { contentType: 'image/jpeg' }));
  await assertFails(getBytes(ref(env.authenticatedContext('alice').storage(), path)));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), path)));
  await assertFails(uploadBytes(ref(storage, path + '2'), new Uint8Array([1]), { contentType: 'text/html' }));
  await assertFails(uploadBytes(ref(storage, path + '2'), new Uint8Array(5242881), { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(storage, path + '2'), new Uint8Array(), { contentType: 'image/jpeg' }));
  const db = admin(); await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  const attachment = { kind: 'foto', name: 'reparo.jpg', caption: 'Antes do reparo', storagePath: path, contentType: 'image/jpeg', size: 100, occurredAt: date, createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(db, 'users/admin/orders/os1/attachments/photo'), attachment));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('alice').firestore(), 'users/admin/orders/os1/attachments/photo')));
  await assertSucceeds(getBytes(ref(env.authenticatedContext('alice').storage(), path)));
});

test('imagens ImgBB preservam esquema estrito e cliente le apenas anexos da propria OS', async () => {
  const db = admin(); await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  const path = 'users/admin/orders/os1/attachments/photo';
  const attachment = { kind: 'foto', name: 'reparo.jpg', caption: 'Antes do reparo', imageUrl: 'https://i.ibb.co/abc123/reparo.jpg', contentType: 'image/jpeg', size: 100, occurredAt: date, createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(db, path), attachment));
  await assertSucceeds(getDoc(doc(db, path)));
  await assertSucceeds(getDocs(collection(db, 'users/admin/orders/os1/attachments')));
  await assertSucceeds(setDoc(doc(db, path + '-png'), { ...attachment, contentType: 'image/png', imageUrl: 'https://i.ibb.co/abc123/reparo.png' }));
  const { imageUrl: _imageUrl, ...metadata } = attachment;
  await assertSucceeds(setDoc(doc(db, path + '-pdf'), { ...metadata, kind: 'nota', contentType: 'application/pdf', storagePath: 'users/admin/orders/os1/photo-pdf' }));
  for (const imageUrl of ['http://i.ibb.co/abc/reparo.jpg', 'https://example.com/reparo.jpg', 'https://i.ibb.co.evil.test/reparo.jpg', 'https://i.ibb.co@evil.test/reparo.jpg', 'https://i.ibb.co/', `https://i.ibb.co/${'a'.repeat(2048)}`, 'https://i.ibb.co/abc/reparo.jpg\n']) {
    await assertFails(setDoc(doc(db, path + '-invalid'), { ...attachment, imageUrl }));
  }
  for (const invalid of [
    { ...attachment, storagePath: 'users/admin/orders/os1/photo-invalid' },
    metadata,
    { ...attachment, contentType: 'application/pdf' },
    { ...attachment, kind: 'nota' },
    { ...attachment, size: 5242881 },
    { ...attachment, size: 0 },
    { ...attachment, caption: 'a'.repeat(301) },
    { ...attachment, delete_url: 'https://ibb.co/delete/private-token' },
  ]) await assertFails(setDoc(doc(db, path + '-invalid'), invalid));
  await assertFails(setDoc(doc(db, 'users/admin/orders/missing/attachments/photo'), attachment));
  for (const uid of ['alice', 'aliceSecondPlate']) {
    const client = env.authenticatedContext(uid).firestore();
    await assertSucceeds(getDoc(doc(client, path)));
    await assertSucceeds(getDoc(doc(client, path + '-pdf')));
    await assertSucceeds(getDocs(query(collection(client, 'users/admin/orders/os1/attachments'), orderBy('createdAt', 'desc'))));
    await assertFails(setDoc(doc(client, path + '-client'), attachment));
    await assertFails(updateDoc(doc(client, path), { caption: 'Alteracao do cliente' }));
    await assertFails(deleteDoc(doc(client, path)));
  }
  for (const client of [env.authenticatedContext('bob').firestore(), env.authenticatedContext('initial').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(client, path)));
    await assertFails(getDocs(collection(client, 'users/admin/orders/os1/attachments')));
    await assertFails(setDoc(doc(client, path + '-client'), attachment));
  }
  await assertFails(updateDoc(doc(db, path), { caption: 'Outra descrição' }));
  await assertFails(deleteDoc(doc(db, path)));
});

test('anexos nao liberam pastas de outro criador, ordens legadas, orfaos ou dados internos', async () => {
  const db = admin();
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  const attachment = { kind: 'foto', name: 'reparo.jpg', caption: 'Antes do reparo', imageUrl: 'https://i.ibb.co/abc/reparo.jpg', contentType: 'image/jpeg', size: 100, occurredAt: date, createdAt: serverTimestamp() };
  await setDoc(doc(db, 'users/admin/orders/os1/attachments/photo'), attachment);
  await setDoc(doc(db, 'users/other-admin/orders/os1/attachments/photo'), attachment);
  await env.withSecurityRulesDisabled(async context => {
    const privateDb = context.firestore();
    await setDoc(doc(privateDb, 'users/admin/orders/legacy'), internal);
    await setDoc(doc(privateDb, 'users/admin/orders/legacy/attachments/photo'), attachment);
    await setDoc(doc(privateDb, 'users/admin/orders/orphan/attachments/photo'), attachment);
    await setDoc(doc(privateDb, 'serviceOrders/other'), { ...publicOrder(), customerId: 'c2' });
    await setDoc(doc(privateDb, 'users/admin/orders/other/attachments/photo'), attachment);
  });
  const client = env.authenticatedContext('alice').firestore();
  for (const path of [
    'users/other-admin/orders/os1/attachments/photo', 'users/admin/orders/legacy/attachments/photo',
    'users/admin/orders/orphan/attachments/photo', 'users/admin/orders/other/attachments/photo',
    'users/admin/orders/os1', 'users/admin/orders/legacy', 'serviceOrderInternal/os1',
  ]) await assertFails(getDoc(doc(client, path)));
  await assertFails(getDocs(collection(client, 'users/other-admin/orders/os1/attachments')));
  await assertFails(getDocs(collection(client, 'users/admin/orders/other/attachments')));
  await assertFails(getDocs(collectionGroup(client, 'attachments')));
  await assertSucceeds(getDoc(doc(db, 'users/other-admin/orders/os1/attachments/photo')));
  await assertSucceeds(getDoc(doc(db, 'users/admin/orders/legacy/attachments/photo')));
});

test('anexos exigem perfil de cliente explicitamente liberado e token recente', async () => {
  const db = admin();
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  await setDoc(doc(db, 'users/admin/orders/os1/attachments/photo'), { kind: 'foto', name: 'reparo.jpg', caption: 'Antes do reparo', imageUrl: 'https://i.ibb.co/abc/reparo.jpg', contentType: 'image/jpeg', size: 100, occurredAt: date, createdAt: serverTimestamp() });
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'users/no-flag'), { role: 'client', customerId: 'c1' });
    await updateDoc(doc(context.firestore(), 'users/alice'), { credentialsValidAfter: 100 });
  });
  for (const actor of [env.authenticatedContext('no-flag').firestore(), env.authenticatedContext('unlinked').firestore(), env.authenticatedContext('alice', { auth_time: 99 }).firestore()]) {
    await assertFails(getDoc(doc(actor, 'users/admin/orders/os1/attachments/photo')));
    await assertFails(getDocs(collection(actor, 'users/admin/orders/os1/attachments')));
  }
  await assertSucceeds(getDoc(doc(env.authenticatedContext('alice', { auth_time: 100 }).firestore(), 'users/admin/orders/os1/attachments/photo')));
});

test('notas privadas no Firestore exigem metadata e bytes atomicos, validos e imutaveis', async () => {
  const db = admin(), metadataPath = 'users/admin/orders/os1/attachments/invoice', contentPath = `${metadataPath}/content/file`;
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  await assertFails(setDoc(doc(db, metadataPath), note()));
  await assertFails(setDoc(doc(db, contentPath), { data: Bytes.fromUint8Array(new Uint8Array([1, 2])) }));
  await assertSucceeds(noteBatch(db).commit());
  for (const uid of ['alice', 'aliceSecondPlate']) {
    const client = env.authenticatedContext(uid).firestore();
    const contents = await assertSucceeds(getDoc(doc(client, contentPath)));
    assert.deepEqual(contents.data()?.data.toUint8Array(), new Uint8Array([1, 2]));
    await assertSucceeds(getDoc(doc(client, metadataPath)));
    await assertFails(getDocs(collection(client, `${metadataPath}/content`)));
    await assertFails(setDoc(doc(client, contentPath), { data: Bytes.fromUint8Array(new Uint8Array([3, 4])) }));
    await assertFails(noteBatch(client, 'client-note').commit());
    await assertFails(updateDoc(doc(client, contentPath), { data: Bytes.fromUint8Array(new Uint8Array([3, 4])) }));
    await assertFails(deleteDoc(doc(client, contentPath)));
  }
  await assertFails(updateDoc(doc(db, contentPath), { data: Bytes.fromUint8Array(new Uint8Array([3, 4])) }));
  await assertFails(deleteDoc(doc(db, contentPath)));
  await assertFails(noteBatch(db, 'invalid', note('invalid'), { data: 'base64-string' }).commit());
  await assertFails(noteBatch(db, 'invalid', { ...note('invalid'), size: 0 }, { data: Bytes.fromUint8Array(new Uint8Array()) }).commit());
  await assertFails(noteBatch(db, 'invalid', { ...note('invalid'), size: 1 }).commit());
  await assertFails(noteBatch(db, 'invalid', { ...note('invalid'), size: 768001 }, { data: Bytes.fromUint8Array(new Uint8Array(768001)) }).commit());
  await assertFails(noteBatch(db, 'invalid', note('invalid'), { data: Bytes.fromUint8Array(new Uint8Array([1, 2])), customerId: 'c1' }).commit());
  await assertFails(noteBatch(db, 'invalid', note('invalid'), { data: Bytes.fromUint8Array(new Uint8Array([1, 2])) }, 'other').commit());
  for (const changes of [
    { kind: 'foto' }, { contentType: 'text/html' },
    { storagePath: 'users/admin/orders/os1/invalid' }, { imageUrl: 'https://i.ibb.co/abc/nota.png' },
    { documentPath: 'users/admin/orders/os1/attachments/invoice/content/file' }, { createdAt: date },
  ]) await assertFails(noteBatch(db, 'invalid', { ...note('invalid'), ...changes }).commit());
  await assertSucceeds(noteBatch(db, 'image-note', { ...note('image-note'), contentType: 'image/png', name: 'nota.png' }).commit());
  await assertSucceeds(noteBatch(db, 'boundary', { ...note('boundary'), size: 768000 }, { data: Bytes.fromUint8Array(new Uint8Array(768000)) }).commit());
});

test('bytes das notas nao vazam por outra pasta, outro cliente ou credenciais antigas', async () => {
  const db = admin(), metadataPath = 'users/admin/orders/os1/attachments/invoice', contentPath = `${metadataPath}/content/file`;
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  await noteBatch(db).commit();
  const forbiddenPaths = ['users/other-admin/orders/os1/attachments/invoice', 'users/admin/orders/orphan/attachments/invoice', 'users/admin/orders/legacy/attachments/invoice', 'users/admin/orders/other/attachments/invoice'];
  await env.withSecurityRulesDisabled(async context => {
    const privateDb = context.firestore(), contents = { data: Bytes.fromUint8Array(new Uint8Array([1, 2])) };
    await setDoc(doc(privateDb, 'users/admin/orders/legacy'), internal);
    await setDoc(doc(privateDb, 'serviceOrders/other'), { ...publicOrder(), customerId: 'c2' });
    await setDoc(doc(privateDb, 'users/no-flag'), { role: 'client', customerId: 'c1' });
    await updateDoc(doc(privateDb, 'users/alice'), { credentialsValidAfter: 100 });
    for (const path of forbiddenPaths) {
      await setDoc(doc(privateDb, path), { ...note(), documentPath: `${path}/content/file` });
      await setDoc(doc(privateDb, `${path}/content/file`), contents);
    }
    await setDoc(doc(privateDb, 'users/admin/orders/os1/attachments/unreferenced/content/file'), contents);
  });
  for (const actor of [env.authenticatedContext('bob').firestore(), env.authenticatedContext('initial').firestore(), env.authenticatedContext('no-flag').firestore(), env.authenticatedContext('unlinked').firestore(), env.authenticatedContext('alice', { auth_time: 99 }).firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(actor, metadataPath)));
    await assertFails(getDoc(doc(actor, contentPath)));
  }
  const fresh = env.authenticatedContext('alice', { auth_time: 100 }).firestore();
  await assertSucceeds(getDoc(doc(fresh, contentPath)));
  for (const path of forbiddenPaths) await assertFails(getDoc(doc(fresh, `${path}/content/file`)));
  await assertFails(getDoc(doc(fresh, 'users/admin/orders/os1/attachments/unreferenced/content/file')));
  await assertFails(getDocs(collectionGroup(fresh, 'content')));
});

test('Storage legado libera somente arquivo da propria OS para perfil ativo, sem listagem ou escrita cliente', async () => {
  const db = admin(), storage = env.authenticatedContext('admin', { admin: true }).storage();
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  const path = 'users/admin/orders/os1/invoice';
  const forbiddenPaths = ['users/other-admin/orders/os1/invoice', 'users/admin/orders/orphan/invoice', 'users/admin/orders/legacy/invoice', 'users/admin/orders/other/invoice'];
  for (const file of [path, ...forbiddenPaths]) await uploadBytes(ref(storage, file), new Uint8Array([1, 2]), { contentType: 'application/pdf' });
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'users/admin/orders/legacy'), internal);
    await setDoc(doc(context.firestore(), 'serviceOrders/other'), { ...publicOrder(), customerId: 'c2' });
    await setDoc(doc(context.firestore(), 'users/no-flag'), { role: 'client', customerId: 'c1' });
    await updateDoc(doc(context.firestore(), 'users/alice'), { credentialsValidAfter: 100 });
  });
  const fresh = env.authenticatedContext('alice', { auth_time: 100 }).storage();
  await assertSucceeds(getBytes(ref(fresh, path)));
  await assertSucceeds(getBytes(ref(env.authenticatedContext('aliceSecondPlate').storage(), path)));
  for (const file of forbiddenPaths) await assertFails(getBytes(ref(fresh, file)));
  for (const actor of [env.authenticatedContext('bob').storage(), env.authenticatedContext('initial').storage(), env.authenticatedContext('no-flag').storage(), env.authenticatedContext('unlinked').storage(), env.authenticatedContext('alice', { auth_time: 99 }).storage(), env.unauthenticatedContext().storage()]) {
    await assertFails(getBytes(ref(actor, path)));
  }
  await assertFails(listAll(ref(fresh, 'users/admin/orders/os1')));
  await assertFails(uploadBytes(ref(fresh, path + '-client'), new Uint8Array([1]), { contentType: 'application/pdf' }));
  await assertFails(updateMetadata(ref(fresh, path), { contentType: 'image/png' }));
  await assertFails(deleteObject(ref(fresh, path)));
});

test('cadastro direto de clientes exige admin, esquema valido e autoria imutavel', async () => {
  const db = admin(), path = doc(db, 'customers/new');
  await assertSucceeds(setDoc(path, customer()));
  await assertSucceeds(updateDoc(path, { name: 'Nome atualizado', phone: '51988888888', updatedAt: serverTimestamp() }));
  for (const invalid of [
    { ...customer(), name: 'A' }, { ...customer(), name: 'a'.repeat(161) },
    { ...customer(), phone: '51999-999999' }, { ...customer(), phone: 51999999999 },
    { ...customer(), ownerUid: 'alice' }, { ...customer(), createdBy: 'alice' },
    { ...customer(), createdAt: date }, { ...customer(), updatedAt: date },
    { ...customer(), internalNotes: 'privado' },
  ]) await assertFails(setDoc(doc(db, 'customers/invalid'), invalid));
  const { phone: _phone, ...missingPhone } = customer();
  await assertFails(setDoc(doc(db, 'customers/invalid'), missingPhone));
  for (const invalid of [
    { name: 'a'.repeat(161) }, { phone: 'abc' }, { phone: deleteField() },
    { createdBy: 'other' }, { createdAt: date }, { ownerUid: 'alice' },
    { cpf: '52998224725' }, { updatedAt: date },
  ]) await assertFails(updateDoc(path, { ...invalid, ...(Object.hasOwn(invalid, 'updatedAt') ? {} : { updatedAt: serverTimestamp() }) }));
  await assertSucceeds(getDocs(collection(db, 'customers')));
  for (const client of [env.authenticatedContext('alice').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(client, 'customers/new')));
    await assertFails(getDocs(collection(client, 'customers')));
    await assertFails(setDoc(doc(client, 'customers/other'), customer()));
    await assertFails(updateDoc(doc(client, 'customers/new'), { name: 'Alterado', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(client, 'customers/new')));
  }
  await assertFails(deleteDoc(path));
});

test('exclusão lógica de cliente exige claim administrativa e suspende os perfis sem apagar vínculos', async () => {
  const db = admin();
  await setDoc(doc(db, 'customers/new'), customer());
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'users/impostor'), { role: 'admin' }));
  for (const actor of [env.authenticatedContext('alice').firestore(), env.authenticatedContext('impostor').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(deleteDoc(doc(actor, 'customers/new')));
    await assertFails(updateDoc(doc(actor, 'customers/new'), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() }));
  }
  await assertFails(deleteDoc(doc(db, 'customers/c1')));
  assert.equal((await getDoc(doc(db, 'users/alice'))).data()?.customerId, 'c1');
  await assertFails(deleteDoc(doc(db, 'customers/new')));
  await assertSucceeds(updateDoc(doc(db, 'customers/new'), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() }));
  assert.equal((await getDoc(doc(db, 'customers/new'))).data()?.deletedBy, 'admin');
  for (const uid of ['alice', 'aliceSecondPlate']) await assertFails(updateDoc(doc(db, 'users', uid), { customerDeletedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'customers/c1'), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() }));
  const wrongProfile = writeBatch(db);
  wrongProfile.update(doc(db, 'customers/c1'), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() });
  wrongProfile.update(doc(db, 'users/aliceSecondPlate'), { customerDeletedAt: serverTimestamp() });
  await assertFails(wrongProfile.commit());
  const before = (await getDoc(doc(db, 'users/alice'))).data()!;
  const removeLinked = writeBatch(db);
  removeLinked.update(doc(db, 'customers/c1'), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() });
  for (const uid of ['alice', 'aliceSecondPlate']) removeLinked.update(doc(db, 'users', uid), { customerDeletedAt: serverTimestamp() });
  await assertSucceeds(removeLinked.commit());
  const profile = (await getDoc(doc(db, 'users/alice'))).data()!;
  for (const [key, value] of Object.entries(before)) assert.deepEqual(profile[key], value);
  assert.ok(profile.customerDeletedAt instanceof Timestamp);
  assert.equal((await getDoc(doc(db, 'customers/c1'))).data()?.ownerUid, 'alice');
  await assertFails(updateDoc(doc(db, 'users/alice'), { customerDeletedAt: deleteField() }));
  await assertFails(updateDoc(doc(db, 'users/alice'), { role: 'admin' }));
  await assertFails(updateDoc(doc(db, 'customers/c1'), { deletedAt: deleteField(), deletedBy: deleteField(), updatedAt: serverTimestamp() }));
  assert.equal((await getDoc(doc(db, 'customers/c1'))).exists(), true);
});

test('administrador exclui veículo e projeção juntos, sem permitir remoção parcial ou por cliente', async () => {
  const db = admin();
  await setDoc(doc(db, 'customers/new'), customer());
  await vehicleBatch(db).commit();
  const privateRef = doc(db, 'vehicles/DEF2G34'), publicRef = doc(db, 'customerVehicles/DEF2G34');
  await assertFails(deleteDoc(privateRef));
  await assertFails(deleteDoc(publicRef));
  for (const actor of [env.authenticatedContext('alice').firestore(), env.authenticatedContext('impostor').firestore(), env.unauthenticatedContext().firestore()]) {
    const remove = writeBatch(actor);
    remove.delete(doc(actor, 'vehicles/DEF2G34')); remove.delete(doc(actor, 'customerVehicles/DEF2G34'));
    await assertFails(remove.commit());
  }
  const otherAdmin = env.authenticatedContext('other-admin', { admin: true }).firestore();
  const remove = writeBatch(otherAdmin);
  remove.delete(doc(otherAdmin, 'vehicles/DEF2G34')); remove.delete(doc(otherAdmin, 'customerVehicles/DEF2G34'));
  await assertSucceeds(remove.commit());
  assert.equal((await getDoc(privateRef)).exists(), false);
  assert.equal((await getDoc(publicRef)).exists(), false);
  assert.equal((await getDoc(doc(db, 'customers/new'))).exists(), true);
});

test('exclusão administrativa preserva veículos com provisionamento ou identidade legados', async () => {
  const db = admin();
  await env.withSecurityRulesDisabled(async context => {
    const seed = context.firestore();
    for (const [plate, extra] of [['LEG1A23', { provisioningUid: 'reserved' }], ['LEG1234', { userId: 'legacy-login' }]] as const) {
      await setDoc(doc(seed, 'vehicles', plate), { ...vehicle(plate, 'c1', 'alice'), ...extra, createdAt: date, updatedAt: date });
      await setDoc(doc(seed, 'customerVehicles', plate), { plate, model: 'Onix', customerId: 'c1' });
    }
  });
  for (const plate of ['LEG1A23', 'LEG1234']) {
    const remove = writeBatch(db);
    remove.delete(doc(db, 'vehicles', plate)); remove.delete(doc(db, 'customerVehicles', plate));
    await assertFails(remove.commit());
    assert.equal((await getDoc(doc(db, 'vehicles', plate))).exists(), true);
    assert.equal((await getDoc(doc(db, 'customerVehicles', plate))).exists(), true);
  }
});

test('criação não pode deixar veículo ou ordem órfãos removendo o cadastro no mesmo lote', async () => {
  const db = admin();
  await setDoc(doc(db, 'customers/new'), customer());
  const createVehicleAndRemoveCustomer = vehicleBatch(db);
  createVehicleAndRemoveCustomer.delete(doc(db, 'customers/new'));
  await assertFails(createVehicleAndRemoveCustomer.commit());
  await vehicleBatch(db).commit();
  const order = { ...publicOrder(), customerId: 'new', vehicleId: 'DEF2G34', plate: 'DEF2G34', ownerUid: '' };
  const createOrderAndRemoveCustomer = writeBatch(db);
  createOrderAndRemoveCustomer.delete(doc(db, 'customers/new'));
  createOrderAndRemoveCustomer.set(doc(db, 'serviceOrders/os1'), order);
  await assertFails(createOrderAndRemoveCustomer.commit());
  const createOrderAndRemoveVehicle = writeBatch(db);
  createOrderAndRemoveVehicle.delete(doc(db, 'vehicles/DEF2G34'));
  createOrderAndRemoveVehicle.delete(doc(db, 'customerVehicles/DEF2G34'));
  createOrderAndRemoveVehicle.set(doc(db, 'serviceOrders/os1'), order);
  await assertFails(createOrderAndRemoveVehicle.commit());
  assert.equal((await getDoc(doc(db, 'customers/new'))).exists(), true);
  assert.equal((await getDoc(doc(db, 'vehicles/DEF2G34'))).exists(), true);
});

test('solicitacao de acesso identifica o email do token e permanece privada e imutavel para o cliente', async () => {
  const client = await requestAccess(), path = doc(client, 'accessRequests/new-client');
  await assertSucceeds(getDoc(path));
  await assertSucceeds(getDocs(collection(admin(), 'accessRequests')));
  await assertFails(getDoc(doc(client, 'users/alice')));
  await assertFails(getDocs(collection(client, 'accessRequests')));
  await assertFails(setDoc(doc(client, 'accessRequests/other'), { email: 'new-client@example.test', createdAt: serverTimestamp() }));
  for (const other of [env.authenticatedContext('other', { email: 'other@example.test' }).firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(other, 'accessRequests/new-client')));
    await assertFails(getDocs(collection(other, 'accessRequests')));
  }
  for (const invalid of [
    { email: 'spoof@example.test', createdAt: serverTimestamp() },
    { email: 'other@example.test', createdAt: date },
    { email: 'other@example.test', createdAt: serverTimestamp(), linkedCustomerId: 'c1' },
    { email: 'other@example.test', createdAt: serverTimestamp(), role: 'admin' },
    { email: 'other@example.test' },
  ]) await assertFails(setDoc(doc(env.authenticatedContext('other', { email: 'other@example.test' }).firestore(), 'accessRequests/other'), invalid));
  await assertFails(setDoc(doc(env.authenticatedContext('no-email').firestore(), 'accessRequests/no-email'), { email: '', createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'accessRequests/anonymous'), { email: 'anonymous@example.test', createdAt: serverTimestamp() }));
  for (const changes of [{ email: 'spoof@example.test' }, { linkedCustomerId: 'c1' }, { createdAt: serverTimestamp() }]) {
    await assertFails(updateDoc(path, changes));
    await assertFails(updateDoc(doc(admin(), 'accessRequests/new-client'), changes));
  }
  await assertFails(deleteDoc(path));
  await assertFails(deleteDoc(doc(admin(), 'accessRequests/new-client')));
});

test('vínculo permite várias contas com cliente, perfil e solicitação atômicos sem substituir o primeiro UID', async () => {
  const db = admin(), client = await requestAccess();
  await setDoc(doc(db, 'customers/new'), customer());
  await assertFails(updateDoc(doc(db, 'customers/new'), { ownerUid: 'new-client', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, 'users/new-client'), clientProfile()));
  await assertFails(updateDoc(doc(db, 'accessRequests/new-client'), { linkedCustomerId: 'new' }));
  const incomplete = writeBatch(db);
  incomplete.update(doc(db, 'customers/new'), { ownerUid: 'new-client', updatedAt: serverTimestamp() });
  incomplete.set(doc(db, 'users/new-client'), clientProfile());
  await assertFails(incomplete.commit());
  await assertFails(bindingBatch(client).commit());
  await assertSucceeds(runTransaction(db, async tx => {
    await tx.get(doc(db, 'customers/new'));
    await tx.get(doc(db, 'users/new-client'));
    await tx.get(doc(db, 'accessRequests/new-client'));
    tx.update(doc(db, 'customers/new'), { ownerUid: 'new-client', updatedAt: serverTimestamp() });
    tx.set(doc(db, 'users/new-client'), clientProfile());
    tx.update(doc(db, 'accessRequests/new-client'), { linkedCustomerId: 'new' });
  }));
  assert.equal((await getDoc(doc(db, 'customers/new'))).data()?.ownerUid, 'new-client');
  assert.equal((await getDoc(doc(client, 'users/new-client'))).data()?.customerId, 'new');
  assert.equal((await getDoc(doc(client, 'accessRequests/new-client'))).data()?.email, 'new-client@example.test');
  await assertSucceeds(updateDoc(doc(db, 'customers/new'), { name: 'Cliente vinculado', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'customers/new'), { ownerUid: '', updatedAt: serverTimestamp() }));
  const secondClient = await requestAccess('replacement');
  await assertFails(bindingBatch(db, 'replacement').commit());
  await assertSucceeds(bindingBatch(db, 'replacement', clientProfile(), { linkedCustomerId: 'new' }, {}).commit());
  assert.equal((await getDoc(doc(db, 'customers/new'))).data()?.ownerUid, 'new-client');
  await vehicleBatch(db, vehicle('DEF2G34', 'new', 'new-client')).commit();
  await setDoc(doc(db, 'serviceOrders/shared'), { ...publicOrder(), customerId: 'new', ownerUid: 'new-client', vehicleId: 'DEF2G34', plate: 'DEF2G34' });
  for (const actor of [client, secondClient]) {
    await assertSucceeds(getDoc(doc(actor, 'serviceOrders/shared')));
    await assertSucceeds(getDocs(query(collection(actor, 'customerVehicles'), where('customerId', '==', 'new'))));
    await assertFails(getDocs(query(collection(actor, 'serviceOrders'), where('customerId', '==', 'c1'))));
  }
  await assertFails(updateDoc(doc(db, 'accessRequests/new-client'), { linkedCustomerId: 'c2' }));
  await assertFails(updateDoc(doc(client, 'accessRequests/new-client'), { linkedCustomerId: 'c2' }));
  for (const actor of [db, client]) {
    await assertFails(updateDoc(doc(actor, 'users/new-client'), { customerId: 'c2' }));
    await assertFails(updateDoc(doc(actor, 'users/new-client'), { role: 'admin' }));
    await assertFails(updateDoc(doc(actor, 'users/new-client'), { mustChangePassword: true }));
    await assertFails(deleteDoc(doc(actor, 'users/new-client')));
  }
});

test('remover acesso exige admin e auditoria atômica; só um vínculo completo pode reativar ou transferir a conta', async () => {
  const db = admin(), client = await requestAccess();
  const remaining = await requestAccess('remaining');
  await setDoc(doc(db, 'customers/new'), customer());
  await bindingBatch(db).commit();
  await bindingBatch(db, 'remaining', clientProfile(), { linkedCustomerId: 'new' }, {}).commit();
  await vehicleBatch(db, vehicle('DEF2G34', 'new', 'new-client')).commit();
  await setDoc(doc(db, 'serviceOrders/os1'), { ...publicOrder(), customerId: 'new', vehicleId: 'DEF2G34', plate: 'DEF2G34' });
  await setDoc(doc(db, 'serviceOrderInternal/os1'), internal);
  await noteBatch(db).commit();
  const path = 'users/admin/orders/os1/invoice', contents = new Uint8Array([1, 2]);
  await uploadBytes(ref(env.authenticatedContext('admin', { admin: true }).storage(), path), contents, { contentType: 'application/pdf' });
  const profileBefore = (await getDoc(doc(db, 'users/new-client'))).data();
  const requestBefore = (await getDoc(doc(db, 'accessRequests/new-client'))).data();
  const otherProfile = (await getDoc(doc(db, 'users/remaining'))).data();
  const orderBefore = (await getDoc(doc(db, 'serviceOrders/os1'))).data();
  function revoke(actor = db, changes: Record<string, unknown> = {}, touch = true) {
    const batch = writeBatch(actor);
    if (touch) batch.update(doc(actor, 'customers/new'), { updatedAt: serverTimestamp() });
    batch.update(doc(actor, 'users/new-client'), { accessRevokedAt: serverTimestamp(), accessRevokedBy: 'admin', ...changes });
    return batch;
  }
  await assertFails(revoke(client).commit());
  await assertFails(revoke(remaining).commit());
  await assertFails(revoke(env.unauthenticatedContext().firestore()).commit());
  await assertFails(revoke(db, {}, false).commit());
  for (const changes of [
    { accessRevokedAt: date }, { accessRevokedBy: 'other' }, { customerId: 'c1' },
    { role: 'admin' }, { mustChangePassword: true }, { credentialsValidAfter: 10 }, { createdAt: date },
  ]) await assertFails(revoke(db, changes).commit());
  const changedRequest = revoke();
  changedRequest.update(doc(db, 'accessRequests/new-client'), { linkedCustomerId: 'c1' });
  await assertFails(changedRequest.commit());
  await requestAccess('forged');
  await assertFails(bindingBatch(db, 'forged', { ...clientProfile(), accessRevokedAt: serverTimestamp(), accessRevokedBy: 'admin' }, { linkedCustomerId: 'new' }, {}).commit());
  await env.withSecurityRulesDisabled(context => updateDoc(doc(context.firestore(), 'users/new-client'), { mustChangePassword: true }));
  await assertFails(revoke().commit());
  await env.withSecurityRulesDisabled(context => updateDoc(doc(context.firestore(), 'users/new-client'), { mustChangePassword: false }));
  await assertSucceeds(revoke().commit());
  const revoked = (await getDoc(doc(db, 'users/new-client'))).data()!;
  const { accessRevokedAt, accessRevokedBy, ...preservedProfile } = revoked;
  assert.ok(accessRevokedAt instanceof Timestamp); assert.equal(accessRevokedBy, 'admin');
  assert.deepEqual(preservedProfile, profileBefore);
  assert.deepEqual((await getDoc(doc(db, 'accessRequests/new-client'))).data(), requestBefore);
  assert.deepEqual((await getDoc(doc(db, 'users/remaining'))).data(), otherProfile);
  assert.equal((await getDoc(doc(db, 'customers/new'))).data()?.ownerUid, 'new-client');
  assert.equal((await getDoc(doc(db, 'customers/new'))).data()?.deletedAt, undefined);
  await assertSucceeds(getDoc(doc(client, 'users/new-client')));
  await assertFails(getDoc(doc(client, 'serviceOrders/os1')));
  await assertFails(getDocs(query(collection(client, 'serviceOrders'), where('customerId', '==', 'new'))));
  await assertFails(getDoc(doc(client, 'customerVehicles/DEF2G34')));
  await assertFails(getDoc(doc(client, 'users/admin/orders/os1/attachments/invoice/content/file')));
  await assertFails(getBytes(ref(env.authenticatedContext('new-client').storage(), path)));
  await assertSucceeds(getDoc(doc(remaining, 'serviceOrders/os1')));
  await assertSucceeds(getDoc(doc(remaining, 'users/admin/orders/os1/attachments/invoice/content/file')));
  await assertSucceeds(getBytes(ref(env.authenticatedContext('remaining').storage(), path)));
  await assertFails(revoke().commit());
  await assertFails(updateDoc(doc(client, 'users/new-client'), { accessRevokedAt: deleteField(), accessRevokedBy: deleteField() }));
  await assertFails(updateDoc(doc(db, 'users/new-client'), { accessRevokedAt: deleteField(), accessRevokedBy: deleteField() }));
  function regrant(customerId = 'new', changes: Record<string, unknown> = {}, clearAuthor = true) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'customers', customerId), { updatedAt: serverTimestamp() });
    batch.update(doc(db, 'users/new-client'), { customerId, accessRevokedAt: deleteField(), ...(clearAuthor ? { accessRevokedBy: deleteField() } : {}), ...changes });
    batch.update(doc(db, 'accessRequests/new-client'), { linkedCustomerId: customerId });
    return batch;
  }
  await assertFails(regrant('new', {}, false).commit());
  await assertFails(regrant('new', { credentialsValidAfter: 1 }).commit());
  await assertSucceeds(regrant().commit());
  assert.deepEqual((await getDoc(doc(db, 'users/new-client'))).data(), profileBefore);
  await assertSucceeds(getDoc(doc(client, 'serviceOrders/os1')));
  await assertSucceeds(getBytes(ref(env.authenticatedContext('new-client').storage(), path)));
  await setDoc(doc(db, 'customers/destination'), customer());
  await vehicleBatch(db, vehicle('RAC1A23', 'destination')).commit();
  await setDoc(doc(db, 'serviceOrders/new-access'), { ...publicOrder(), customerId: 'destination', vehicleId: 'RAC1A23', plate: 'RAC1A23' });
  await assertFails(regrant('destination').commit());
  await assertSucceeds(revoke().commit());
  await assertSucceeds(regrant('destination').commit());
  assert.deepEqual((await getDoc(doc(db, 'users/new-client'))).data(), { ...profileBefore, customerId: 'destination' });
  assert.deepEqual((await getDoc(doc(db, 'accessRequests/new-client'))).data(), { ...requestBefore, linkedCustomerId: 'destination' });
  await assertFails(getDoc(doc(client, 'serviceOrders/os1')));
  await assertSucceeds(getDoc(doc(client, 'serviceOrders/new-access')));
  await assertSucceeds(getDoc(doc(remaining, 'serviceOrders/os1')));
  assert.deepEqual((await getDoc(doc(db, 'serviceOrders/os1'))).data(), orderBefore);
  assert.deepEqual((await getDoc(doc(db, 'serviceOrderInternal/os1'))).data(), internal);
});

test('reutilizar conta exige origem excluída e vínculo atômico sem mudar credenciais ou liberar dados antigos', async () => {
  const db = admin(), client = await requestAccess('moving');
  await requestAccess('second');
  await setDoc(doc(db, 'customers/new'), customer());
  await setDoc(doc(db, 'customers/destination'), customer());
  await bindingBatch(db, 'moving', clientProfile()).commit();
  await bindingBatch(db, 'second', clientProfile(), { linkedCustomerId: 'new' }, {}).commit();
  await vehicleBatch(db, vehicle('DEF2G34', 'new', 'moving')).commit();
  await vehicleBatch(db, vehicle('REA1A23', 'destination')).commit();
  await setDoc(doc(db, 'serviceOrders/reuse-old'), { ...publicOrder(), customerId: 'new', vehicleId: 'DEF2G34', plate: 'DEF2G34' });
  await setDoc(doc(db, 'serviceOrders/reuse-new'), { ...publicOrder(), customerId: 'destination', vehicleId: 'REA1A23', plate: 'REA1A23' });
  const profileBefore = (await getDoc(doc(db, 'users/moving'))).data();
  const requestBefore = (await getDoc(doc(db, 'accessRequests/moving'))).data();
  const oldOrder = (await getDoc(doc(db, 'serviceOrders/reuse-old'))).data();
  function transfer(actor = db, changes: Record<string, unknown> = {}, part: 'both' | 'profile' | 'request' | 'untouched-target' = 'both') {
    const batch = writeBatch(actor);
    if (part !== 'untouched-target') batch.update(doc(actor, 'customers/destination'), { ownerUid: 'moving', updatedAt: serverTimestamp() });
    if (part !== 'request') batch.update(doc(actor, 'users/moving'), { customerId: 'destination', customerDeletedAt: deleteField(), ...changes });
    if (part !== 'profile') batch.update(doc(actor, 'accessRequests/moving'), { linkedCustomerId: 'destination' });
    return batch;
  }
  await assertFails(transfer().commit());
  const remove = writeBatch(db);
  remove.update(doc(db, 'customers/new'), { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() });
  for (const uid of ['moving', 'second']) remove.update(doc(db, 'users', uid), { customerDeletedAt: serverTimestamp() });
  await remove.commit();
  await assertFails(transfer(client).commit());
  await assertFails(transfer(env.unauthenticatedContext().firestore()).commit());
  for (const part of ['profile', 'request', 'untouched-target'] as const) await assertFails(transfer(db, {}, part).commit());
  for (const changes of [
    { role: 'admin' }, { credentialsValidAfter: 10 }, { createdAt: date },
    { mustChangePassword: true }, { email: 'outro@example.test' }, { customerDeletedAt: serverTimestamp() },
  ]) await assertFails(transfer(db, changes).commit());
  const changedRequest = transfer();
  changedRequest.update(doc(db, 'accessRequests/moving'), { email: 'outro@example.test' });
  await assertFails(changedRequest.commit());
  await env.withSecurityRulesDisabled(context => updateDoc(doc(context.firestore(), 'users/moving'), { mustChangePassword: true }));
  await assertFails(transfer().commit());
  await assertFails(transfer(db, { mustChangePassword: false }).commit());
  await env.withSecurityRulesDisabled(context => updateDoc(doc(context.firestore(), 'users/moving'), { mustChangePassword: false }));
  await assertSucceeds(transfer().commit());
  assert.deepEqual((await getDoc(doc(db, 'users/moving'))).data(), { ...profileBefore, customerId: 'destination' });
  assert.deepEqual((await getDoc(doc(db, 'accessRequests/moving'))).data(), { ...requestBefore, linkedCustomerId: 'destination' });
  assert.equal((await getDoc(doc(db, 'customers/new'))).data()?.ownerUid, 'moving');
  assert.deepEqual((await getDoc(doc(db, 'serviceOrders/reuse-old'))).data(), oldOrder);
  await assertSucceeds(getDoc(doc(client, 'serviceOrders/reuse-new')));
  await assertFails(getDoc(doc(client, 'serviceOrders/reuse-old')));
  await assertFails(getDocs(query(collection(client, 'serviceOrders'), where('customerId', '==', 'new'))));
  const second = env.authenticatedContext('second').firestore();
  await assertFails(getDoc(doc(second, 'serviceOrders/reuse-old')));
  await assertFails(getDoc(doc(second, 'serviceOrders/reuse-new')));
  await assertFails(updateDoc(doc(db, 'users/moving'), { customerId: 'new' }));
});

test('vinculo rejeita esquema adulterado, outra conta e qualquer autoescalacao', async () => {
  const db = admin(), client = await requestAccess();
  await setDoc(doc(db, 'customers/new'), customer());
  for (const profile of [
    { ...clientProfile(), role: 'admin' }, { ...clientProfile(), customerId: 'c1' },
    { ...clientProfile(), mustChangePassword: true }, { ...clientProfile(), credentialsValidAfter: 1 },
    { ...clientProfile(), credentialsValidAfter: '0' }, { ...clientProfile(), createdAt: date },
    { ...clientProfile(), email: 'unexpected@example.test' },
  ]) await assertFails(bindingBatch(db, 'new-client', profile).commit());
  const { mustChangePassword: _mustChangePassword, ...missingFlag } = clientProfile();
  await assertFails(bindingBatch(db, 'new-client', missingFlag).commit());
  await assertFails(bindingBatch(db, 'new-client', clientProfile(), { linkedCustomerId: 'c1' }).commit());
  const wrongEmail = writeBatch(db);
  wrongEmail.update(doc(db, 'customers/new'), { ownerUid: 'new-client', updatedAt: serverTimestamp() });
  wrongEmail.set(doc(db, 'users/new-client'), clientProfile());
  wrongEmail.update(doc(db, 'accessRequests/new-client'), { linkedCustomerId: 'new', email: 'hijacked@example.test' });
  await assertFails(wrongEmail.commit());
  const missingRequest = writeBatch(db);
  missingRequest.update(doc(db, 'customers/new'), { ownerUid: 'missing-request', updatedAt: serverTimestamp() });
  missingRequest.set(doc(db, 'users/missing-request'), clientProfile());
  await assertFails(missingRequest.commit());
  await assertFails(setDoc(doc(client, 'users/new-client'), clientProfile('c1')));
  await assertFails(setDoc(doc(client, 'users/new-client'), { role: 'admin' }));
  await assertFails(updateDoc(doc(db, 'users/alice'), { customerId: 'new', mustChangePassword: false }));
  await assertFails(updateDoc(doc(db, 'users/initial'), { mustChangePassword: false }));
  assert.equal((await getDoc(doc(db, 'customers/new'))).data()?.ownerUid, '');
});

test('veiculos exigem projeção publica atomica e herdam o titular do cliente', async () => {
  const db = admin();
  await setDoc(doc(db, 'customers/new'), customer());
  await assertFails(setDoc(doc(db, 'vehicles/DEF2G34'), vehicle()));
  await assertFails(setDoc(doc(db, 'customerVehicles/DEF2G34'), { plate: 'DEF2G34', model: 'Onix', customerId: 'new' }));
  await assertSucceeds(vehicleBatch(db).commit());
  await assertSucceeds(vehicleBatch(db, vehicle('GHI1234', 'c1', 'alice')).commit());
  for (const data of [
    { ...vehicle('JKL3M45'), ownerUid: 'alice', userId: 'alice' },
    { ...vehicle('JKL3M45'), userId: 'alice' },
    { ...vehicle('JKL3M45'), customerId: 'missing' },
    { ...vehicle('JKL3M45'), model: '' }, { ...vehicle('JKL3M45'), model: 'a'.repeat(161) },
    { ...vehicle('JKL3M45'), createdBy: 'alice' }, { ...vehicle('JKL3M45'), createdAt: date },
    { ...vehicle('JKL3M45'), updatedAt: date }, { ...vehicle('JKL3M45'), provisioningUid: 'reserved' },
    { ...vehicle('JKL3M45'), internalNotes: 'privado' }, vehicle('abc1234'), vehicle('ABC12D3'),
  ]) await assertFails(vehicleBatch(db, data).commit());
  const mismatch = writeBatch(db);
  mismatch.set(doc(db, 'vehicles/JKL3M45'), vehicle('JKL3M45'));
  mismatch.set(doc(db, 'customerVehicles/JKL3M45'), { plate: 'JKL3M45', model: 'Outro modelo', customerId: 'new' });
  await assertFails(mismatch.commit());
  const wrongPath = writeBatch(db);
  wrongPath.set(doc(db, 'vehicles/JKL3M45'), vehicle('NOP4Q56'));
  wrongPath.set(doc(db, 'customerVehicles/JKL3M45'), { plate: 'NOP4Q56', model: 'Onix', customerId: 'new' });
  await assertFails(wrongPath.commit());
  for (const actor of [env.authenticatedContext('alice').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(vehicleBatch(actor, vehicle('JKL3M45')).commit());
    await assertFails(getDoc(doc(actor, 'vehicles/GHI1234')));
    await assertFails(getDocs(collection(actor, 'vehicles')));
  }
});

test('edicao de modelo exige projeção correspondente e preserva todos os vinculos e metadados', async () => {
  const db = admin();
  await setDoc(doc(db, 'customers/new'), customer());
  await vehicleBatch(db).commit();
  const privateRef = doc(db, 'vehicles/DEF2G34'), publicRef = doc(db, 'customerVehicles/DEF2G34');
  await assertFails(updateDoc(privateRef, { model: 'Novo modelo', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(publicRef, { model: 'Novo modelo' }));
  const batch = writeBatch(db);
  batch.update(privateRef, { model: 'Novo modelo', updatedAt: serverTimestamp() });
  batch.update(publicRef, { model: 'Novo modelo' });
  await assertSucceeds(batch.commit());
  for (const changes of [
    { plate: 'GHI1234' }, { customerId: 'c1' }, { ownerUid: 'alice' }, { userId: 'alice' },
    { createdBy: 'alice' }, { createdAt: date }, { provisioningUid: 'reserved' },
    { model: 'a'.repeat(161) }, { model: deleteField() }, { updatedAt: date },
  ]) await assertFails(updateDoc(privateRef, { ...changes, ...(Object.hasOwn(changes, 'updatedAt') ? {} : { updatedAt: serverTimestamp() }) }));
  for (const changes of [{ customerId: 'c1' }, { phone: '51999999999' }, { ownerUid: 'alice' }, { model: deleteField() }]) {
    await assertFails(updateDoc(publicRef, changes));
  }
  await assertFails(deleteDoc(privateRef));
  await assertFails(deleteDoc(publicRef));
});

test('veiculo legado conserva identificadores distintos e provisioningUid sem expor dados internos', async () => {
  const db = admin();
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'vehicles/LEG1234'), { ...vehicle('LEG1234', 'c1', 'alice'), userId: 'legacy-login', provisioningUid: 'reserved', createdAt: date, updatedAt: date });
    await setDoc(doc(context.firestore(), 'customerVehicles/LEG1234'), { plate: 'LEG1234', model: 'Onix', customerId: 'c1' });
  });
  const batch = writeBatch(db);
  batch.update(doc(db, 'vehicles/LEG1234'), { model: 'Modelo corrigido', updatedAt: serverTimestamp() });
  batch.update(doc(db, 'customerVehicles/LEG1234'), { model: 'Modelo corrigido' });
  await assertSucceeds(batch.commit());
  for (const changes of [{ provisioningUid: deleteField() }, { provisioningUid: 'other' }, { userId: 'alice' }, { ownerUid: 'legacy-login' }]) {
    await assertFails(updateDoc(doc(db, 'vehicles/LEG1234'), { ...changes, updatedAt: serverTimestamp() }));
  }
  for (const uid of ['alice', 'aliceSecondPlate']) {
    const client = env.authenticatedContext(uid).firestore();
    const snapshot = await assertSucceeds(getDoc(doc(client, 'customerVehicles/LEG1234')));
    assert.deepEqual(snapshot.data(), { plate: 'LEG1234', model: 'Modelo corrigido', customerId: 'c1' });
    await assertSucceeds(getDocs(query(collection(client, 'customerVehicles'), where('customerId', '==', 'c1'))));
    await assertFails(getDocs(collection(client, 'customerVehicles')));
    await assertFails(getDocs(query(collection(client, 'customerVehicles'), where('customerId', '==', 'c2'))));
    await assertFails(getDoc(doc(client, 'vehicles/LEG1234')));
    await assertFails(updateDoc(doc(client, 'customerVehicles/LEG1234'), { model: 'Invadido' }));
  }
  for (const actor of [env.authenticatedContext('bob').firestore(), env.authenticatedContext('initial').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(actor, 'customerVehicles/LEG1234')));
  }
});

test('exclusão lógica não permite adulterar dados, reativar OS ou registrar pagamentos e anexos depois', async () => {
  const db = admin(), orderRef = doc(db, 'serviceOrders/os1');
  await setDoc(orderRef, publicOrder());
  await setDoc(doc(db, 'serviceOrderInternal/os1'), internal);
  await noteBatch(db).commit();
  const storage = env.authenticatedContext('admin', { admin: true }).storage(), path = 'users/admin/orders/os1/invoice';
  await uploadBytes(ref(storage, path), new Uint8Array([1, 2]), { contentType: 'application/pdf' });
  const payment = { kind: 'receita', description: 'Pagamento preservado', amountCents: 100, orderId: 'os1', occurredAt: date, createdAt: serverTimestamp() };
  const pay = writeBatch(db);
  pay.update(orderRef, { paidCents: 100, updatedAt: serverTimestamp() });
  pay.set(doc(db, 'users/admin/movements/payment'), payment);
  await pay.commit();
  const deletion = { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() };
  for (const changes of [
    { deletedBy: 'other' }, { deletedAt: date }, { updatedAt: date }, { deletedAt: deleteField() },
    { paidCents: 0 }, { totalCents: 100 }, { ownerUid: 'bob' },
  ]) {
    await assertFails(updateDoc(orderRef, { ...deletion, ...changes }));
  }
  await assertFails(setDoc(doc(db, 'serviceOrders/premarked'), { ...publicOrder(), ...deletion }));
  const movementBefore = (await getDoc(doc(db, 'users/admin/movements/payment'))).data();
  await assertSucceeds(updateDoc(orderRef, deletion));
  for (const changes of [
    { publicNotes: 'Alteração indevida' }, { paidCents: 200 },
    { deletedAt: deleteField(), deletedBy: deleteField() },
  ]) await assertFails(updateDoc(orderRef, { ...changes, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'serviceOrderInternal/os1'), { internalNotes: 'Alteração indevida' }));
  await assertFails(setDoc(doc(db, 'users/admin/movements/late'), payment));
  await assertFails(noteBatch(db, 'late').commit());
  await assertFails(setDoc(doc(db, 'serviceOrderUpdates/late'), { orderId: 'os1', customerId: 'c1', createdBy: 'admin', status: 'Veículo recebido', publicNotes: 'Indevido', occurredAt: date, createdAt: serverTimestamp() }));
  await assertFails(uploadBytes(ref(storage, path + '-late'), new Uint8Array([1]), { contentType: 'application/pdf' }));
  const client = env.authenticatedContext('alice').firestore();
  // A consulta histórica existente continua autorizada; a interface filtra a marca de exclusão.
  await assertSucceeds(getDocs(query(collection(client, 'serviceOrders'), where('customerId', '==', 'c1'))));
  await assertFails(getDoc(doc(client, 'users/admin/orders/os1/attachments/invoice/content/file')));
  await assertFails(getBytes(ref(env.authenticatedContext('alice').storage(), path)));
  assert.deepEqual((await getDoc(doc(db, 'users/admin/movements/payment'))).data(), movementBefore);
  assert.deepEqual((await getDoc(doc(db, 'serviceOrderInternal/os1'))).data(), internal);
  assert.equal((await getDoc(doc(db, 'users/admin/orders/os1/attachments/invoice/content/file'))).data()?.data.toUint8Array().length, 2);
});

test('cliente excluído perde acesso e não recebe veículos, ordens, vínculos ou anexos novos', async () => {
  const db = admin();
  await setDoc(doc(db, 'serviceOrders/os1'), publicOrder());
  await noteBatch(db).commit();
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'customerVehicles/ABC1D23'), { plate: 'ABC1D23', model: 'Onix', customerId: 'c1' }));
  const storage = env.authenticatedContext('admin', { admin: true }).storage(), path = 'users/admin/orders/os1/invoice';
  await uploadBytes(ref(storage, path), new Uint8Array([1, 2]), { contentType: 'application/pdf' });
  const deletion = { deletedAt: serverTimestamp(), deletedBy: 'admin', updatedAt: serverTimestamp() };
  await assertFails(updateDoc(doc(db, 'customers/c1'), { ...deletion, ownerUid: 'bob' }));
  await assertFails(setDoc(doc(db, 'customers/premarked'), { ...customer(), ...deletion }));
  await assertFails(updateDoc(doc(db, 'users/alice'), { customerDeletedAt: serverTimestamp(), role: 'admin' }));
  const remove = writeBatch(db);
  remove.update(doc(db, 'customers/c1'), deletion);
  for (const uid of ['alice', 'aliceSecondPlate']) remove.update(doc(db, 'users', uid), { customerDeletedAt: serverTimestamp() });
  await assertSucceeds(remove.commit());
  for (const uid of ['alice', 'aliceSecondPlate']) {
    const client = env.authenticatedContext(uid).firestore();
    await assertFails(getDoc(doc(client, 'serviceOrders/os1')));
    await assertFails(getDocs(query(collection(client, 'serviceOrders'), where('customerId', '==', 'c1'))));
    await assertFails(getDoc(doc(client, 'customerVehicles/ABC1D23')));
    await assertFails(getDoc(doc(client, 'users/admin/orders/os1/attachments/invoice/content/file')));
    await assertFails(getBytes(ref(env.authenticatedContext(uid).storage(), path)));
    await assertFails(updateDoc(doc(client, 'users', uid), { customerDeletedAt: deleteField() }));
    await assertSucceeds(getDoc(doc(client, 'users', uid)));
  }
  await assertFails(vehicleBatch(db, vehicle('DEL1A23', 'c1', 'alice')).commit());
  await assertFails(setDoc(doc(db, 'serviceOrders/late'), publicOrder()));
  await assertFails(updateDoc(doc(db, 'serviceOrders/os1'), { publicNotes: 'Não pode mudar', updatedAt: serverTimestamp() }));
  await assertFails(noteBatch(db, 'late').commit());
  await assertFails(uploadBytes(ref(storage, path + '-late'), new Uint8Array([1]), { contentType: 'application/pdf' }));
  await requestAccess('late-client');
  const binding = writeBatch(db);
  binding.set(doc(db, 'users/late-client'), clientProfile('c1'));
  binding.update(doc(db, 'accessRequests/late-client'), { linkedCustomerId: 'c1' });
  await assertFails(binding.commit());
});

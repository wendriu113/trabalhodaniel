import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.EXPO_PUBLIC_USE_EMULATORS = 'true';
process.env.EXPO_PUBLIC_EMULATOR_HOST = '127.0.0.1';
const { initializeApp: initAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const backend = initAdmin({ projectId: 'demo-sgo' }, 'delete-customer-tests');
let app: FirebaseApp | undefined;

after(async () => { if (app) await deleteApp(app); await deleteAdmin(backend); });

test('admin exclui clientes logicamente, suspende perfis vinculados e preserva dados; veículo sem referências pode ser removido', async () => {
  const { firebase } = await import('../src/config/firebase');
  const { saveCustomer, saveVehicle, deleteCustomer, deleteVehicle, linkCustomerAccount } = await import('../src/services/customers');
  const { auth } = firebase();
  app = auth.app;
  const db = getFirestore(backend), accounts = adminAuth(backend), suffix = Date.now(), password = 'ExcluirCliente123!';
  const admin = await accounts.createUser({ email: `delete-customer-admin-${suffix}@sgo.test`, password });
  const client = await accounts.createUser({ email: `delete-customer-client-${suffix}@sgo.test`, password });
  await accounts.setCustomUserClaims(admin.uid, { admin: true });
  await db.doc(`users/${client.uid}`).set({ role: 'admin' });

  await assert.rejects(deleteCustomer(`missing-${suffix}`), /sessão/i);
  await assert.rejects(deleteVehicle('DCA1A23'), /sessão/i);
  await signInWithEmailAndPassword(auth, client.email, password);
  await assert.rejects(deleteCustomer(`missing-${suffix}`), /administrador/i);
  await assert.rejects(deleteVehicle('DCA1A23'), /administrador/i);
  await signOut(auth);
  await signInWithEmailAndPassword(auth, admin.email, password);

  let counter = 0;
  async function customer(kind: string) {
    const id = `delete-customer-${kind}-${suffix}`, phone = `48${String((suffix + counter++) % 1_000_000_000).padStart(9, '0')}`;
    await saveCustomer({ id, name: `Cliente ${kind}`, phone });
    return { id, phone, ref: db.doc(`customers/${id}`) };
  }
  async function vehicle(customerId: string, plate: string) {
    await saveVehicle({ customerId, plate, model: 'Onix 2020' });
    return { ref: db.doc(`vehicles/${plate}`), publicRef: db.doc(`customerVehicles/${plate}`) };
  }
  const now = Timestamp.now();
  function order(customerId: string, plate: string, vehicleId = plate) {
    return { customerId, vehicleId, ownerUid: '', createdBy: admin.uid, vehicle: 'Onix 2020', plate,
      entryDate: now, deliveryDate: null, status: 'Veículo recebido', publicNotes: '', history: [],
      totalCents: 10000, paidCents: 0, createdAt: now, updatedAt: now };
  }

  const removable = await customer('removivel'), removableVehicle = await vehicle(removable.id, 'DCA1A23');
  assert.equal((await removable.ref.get()).exists, true);
  assert.equal((await removableVehicle.ref.get()).exists, true);
  const customerBeforeVehicleDelete = (await removable.ref.get()).data();
  await deleteVehicle('dca-1a23');
  assert.equal((await removableVehicle.ref.get()).exists, false);
  assert.equal((await removableVehicle.publicRef.get()).exists, false);
  assert.deepEqual((await removable.ref.get()).data(), customerBeforeVehicleDelete);
  await deleteCustomer(removable.id);
  const removedCustomer = (await removable.ref.get()).data();
  assert.equal(removedCustomer.deletedBy, admin.uid);
  assert.ok(removedCustomer.deletedAt instanceof Timestamp);
  const { deletedAt: _removedAt, deletedBy: _removedBy, updatedAt: _removedUpdatedAt, ...preservedCustomer } = removedCustomer;
  const { updatedAt: _previousUpdatedAt, ...previousCustomer } = customerBeforeVehicleDelete;
  assert.deepEqual(preservedCustomer, previousCustomer);
  await deleteCustomer(removable.id);
  assert.deepEqual((await removable.ref.get()).data(), removedCustomer);
  assert.equal((await accounts.getUser(admin.uid)).uid, admin.uid);
  assert.equal((await accounts.getUser(client.uid)).uid, client.uid);

  const protectedCustomer = await customer('ordens');
  for (const [plate, vehicleId] of [['DCB1A23', 'DCB1A23'], ['DCC1A23', 'outro-identificador']] as const) {
    const refs = await vehicle(protectedCustomer.id, plate);
    const orderRef = db.doc(`serviceOrders/delete-vehicle-${plate}-${suffix}`), data = order(protectedCustomer.id, plate, vehicleId);
    await orderRef.set(data);
    const before = (await refs.ref.get()).data(), projection = (await refs.publicRef.get()).data();
    await assert.rejects(deleteVehicle(plate), /ordem|ordens/i);
    assert.deepEqual((await refs.ref.get()).data(), before);
    assert.deepEqual((await refs.publicRef.get()).data(), projection);
    assert.deepEqual((await orderRef.get()).data(), data);
  }

  const legacyCustomer = await customer('legado'), legacyVehicle = await vehicle(legacyCustomer.id, 'DCD1A23');
  const legacyOrderRef = db.doc(`users/legacy-admin/orders/delete-vehicle-${suffix}`);
  await legacyOrderRef.set({ plate: 'dcd-1a23', description: 'Ordem anterior preservada' });
  await assert.rejects(deleteVehicle('DCD1A23'), /ordem|ordens|anterior|legad/i);
  assert.equal((await legacyVehicle.ref.get()).exists, true);
  assert.equal((await legacyVehicle.publicRef.get()).exists, true);
  assert.equal((await legacyOrderRef.get()).exists, true);

  for (const [plate, legacyData] of [['DCE1A23', { provisioningUid: 'conta-antiga' }], ['DCF1A23', { userId: 'conta-antiga' }]] as const) {
    const refs = await vehicle(legacyCustomer.id, plate);
    await refs.ref.update(legacyData);
    const before = (await refs.ref.get()).data();
    await assert.rejects(deleteVehicle(plate), /anterior|legad|víncul|vincul|revis/i);
    assert.deepEqual((await refs.ref.get()).data(), before);
    assert.equal((await refs.publicRef.get()).exists, true);
  }

  const inconsistent = await customer('inconsistente'), inconsistentVehicle = await vehicle(inconsistent.id, 'DCG1A23');
  await inconsistentVehicle.publicRef.update({ customerId: protectedCustomer.id });
  await assert.rejects(deleteVehicle('DCG1A23'), /consisten|víncul|vincul|revis/i);
  assert.equal((await inconsistentVehicle.ref.get()).exists, true);
  assert.equal((await inconsistentVehicle.publicRef.get()).data().customerId, protectedCustomer.id);

  const linked = await customer('vinculado');
  await linked.ref.update({ ownerUid: client.uid });
  const profile = { role: 'client', customerId: linked.id, mustChangePassword: false, credentialsValidAfter: 0, createdAt: now };
  await db.doc(`users/${client.uid}`).set(profile);
  const secondaryProfile = db.doc(`users/secondary-client-${suffix}`), unrelatedProfile = db.doc(`users/associated-admin-${suffix}`);
  await secondaryProfile.set(profile);
  await unrelatedProfile.set({ role: 'admin', customerId: linked.id });
  const linkedVehicle = await vehicle(linked.id, 'DCJ1A23'), linkedOrder = db.doc(`serviceOrders/linked-customer-${suffix}`);
  await linkedOrder.set({ ...order(linked.id, 'DCJ1A23'), paidCents: 500 });
  const paymentRef = db.doc(`users/${admin.uid}/movements/linked-customer-${suffix}`), requestRef = db.doc(`accessRequests/${client.uid}`);
  await paymentRef.set({ kind: 'receita', orderId: linkedOrder.id, description: 'Pagamento preservado', amountCents: 500, occurredAt: now, createdAt: now });
  await requestRef.set({ email: client.email, linkedCustomerId: linked.id, createdAt: now });
  const preservedRefs = [linkedVehicle.ref, linkedVehicle.publicRef, linkedOrder, paymentRef, requestRef, unrelatedProfile];
  const preservedData = await Promise.all(preservedRefs.map(async reference => (await reference.get()).data()));
  await deleteCustomer(linked.id);
  assert.equal((await linked.ref.get()).data().ownerUid, client.uid);
  assert.equal((await linked.ref.get()).data().deletedBy, admin.uid);
  for (const reference of [db.doc(`users/${client.uid}`), secondaryProfile]) {
    const { customerDeletedAt, ...preservedProfile } = (await reference.get()).data();
    assert.ok(customerDeletedAt instanceof Timestamp);
    assert.deepEqual(preservedProfile, profile);
  }
  for (const [index, reference] of preservedRefs.entries()) assert.deepEqual((await reference.get()).data(), preservedData[index]);
  assert.equal((await accounts.getUser(client.uid)).uid, client.uid);
  await assert.rejects(saveCustomer({ id: linked.id, name: 'Nome alterado', phone: linked.phone }), /excluído/i);
  await assert.rejects(saveVehicle({ customerId: linked.id, plate: 'DCJ1A23', model: 'Modelo alterado' }), /excluído/i);
  await assert.rejects(linkCustomerAccount({ customerId: linked.id, uid: client.uid }), /excluído/i);

  for (const kind of ['order', 'profile', 'request', 'projection', 'legacy-id', 'legacy-phone'] as const) {
    const target = await customer(kind);
    const before = (await target.ref.get()).data();
    let reference;
    if (kind === 'order') {
      reference = db.doc(`serviceOrders/delete-customer-${suffix}`);
      await reference.set(order(target.id, 'DCH1A23'));
    } else if (kind === 'profile') {
      reference = db.doc(`users/orphan-profile-${suffix}`);
      await reference.set({ ...profile, customerId: target.id });
    } else if (kind === 'request') {
      reference = db.doc(`accessRequests/orphan-request-${suffix}`);
      await reference.set({ email: 'solicitacao@sgo.test', linkedCustomerId: target.id, createdAt: now });
    } else if (kind === 'projection') {
      reference = db.doc('customerVehicles/DCI1A23');
      await reference.set({ plate: 'DCI1A23', model: 'Onix 2020', customerId: target.id });
    } else {
      reference = db.doc(`users/legacy-admin/orders/customer-${kind}-${suffix}`);
      await reference.set(kind === 'legacy-id' ? { customerId: target.id } : { phone: target.phone });
    }
    const referenceBefore = (await reference.get()).data();
    await deleteCustomer(target.id);
    const { deletedAt, deletedBy, updatedAt, ...preserved } = (await target.ref.get()).data();
    const { updatedAt: _previousUpdatedAt, ...original } = before;
    assert.ok(deletedAt instanceof Timestamp);
    assert.equal(deletedBy, admin.uid);
    assert.deepEqual(updatedAt, deletedAt);
    assert.deepEqual(preserved, original);
    if (kind === 'profile') {
      const { customerDeletedAt, ...preservedProfile } = (await reference.get()).data();
      assert.ok(customerDeletedAt instanceof Timestamp);
      assert.deepEqual(preservedProfile, referenceBefore);
    } else assert.deepEqual((await reference.get()).data(), referenceBefore);
  }

  await assert.rejects(deleteCustomer(`missing-${suffix}`), /não encontrad/i);
  await assert.rejects(deleteVehicle('DCZ9Z99'), /não encontrad/i);
  await assert.rejects(deleteCustomer('invalid/path'), /identificador/i);
  await assert.rejects(deleteVehicle('placa-invalida'), /placa/i);
  await signOut(auth);
});

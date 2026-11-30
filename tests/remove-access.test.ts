import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.EXPO_PUBLIC_USE_EMULATORS = 'true';
process.env.EXPO_PUBLIC_EMULATOR_HOST = '127.0.0.1';
const { initializeApp: initAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const backend = initAdmin({ projectId: 'demo-sgo' }, 'remove-access-tests');
let app: FirebaseApp | undefined;
after(async () => { if (app) await deleteApp(app); await deleteAdmin(backend); });

test('remover um acesso preserva cliente e outras contas, permite reativar ou reutilizar e rejeita vínculos desatualizados', async () => {
  const { firebase } = await import('../src/config/firebase');
  const { saveCustomer, saveVehicle, requestClientAccess, linkCustomerAccount, unlinkCustomerAccount } = await import('../src/services/customers');
  const { auth, db } = firebase();
  app = auth.app;
  const data = getFirestore(backend), accounts = adminAuth(backend), suffix = Date.now(), password = 'RemoverAcesso123!';
  const admin = await accounts.createUser({ email: `remove-access-admin-${suffix}@sgo.test`, password });
  const first = await accounts.createUser({ email: `remove-access-first-${suffix}@sgo.test`, password });
  const second = await accounts.createUser({ email: `remove-access-second-${suffix}@sgo.test`, password });
  await accounts.setCustomUserClaims(admin.uid, { admin: true });
  const sourceId = `remove-access-source-${suffix}`, targetId = `remove-access-target-${suffix}`;
  async function login(email: string) { await signOut(auth); await signInWithEmailAndPassword(auth, email, password); }
  await assert.rejects(unlinkCustomerAccount({ customerId: sourceId, uid: first.uid }), /sessão/i);
  for (const account of [first, second]) { await login(account.email); await requestClientAccess(); }
  await assert.rejects(unlinkCustomerAccount({ customerId: sourceId, uid: first.uid }), /administrador/i);
  await login(admin.email);
  for (const [id, name, plate] of [[sourceId, 'Cliente preservado', 'RMA1A23'], [targetId, 'Novo cliente', 'RMB1A23']]) {
    await saveCustomer({ id: id!, name: name!, phone: '51999999999' });
    await saveVehicle({ customerId: id!, plate: plate!, model: 'Onix 2020' });
  }
  const now = Timestamp.now(), sourceOrderId = `remove-access-order-${suffix}`, targetOrderId = `remove-access-other-order-${suffix}`;
  for (const [id, customerId, plate] of [[sourceOrderId, sourceId, 'RMA1A23'], [targetOrderId, targetId, 'RMB1A23']]) {
    await data.doc(`serviceOrders/${id}`).set({ customerId, vehicleId: plate, ownerUid: '', createdBy: admin.uid, vehicle: 'Onix 2020', plate,
      entryDate: now, deliveryDate: null, status: 'Em manutenção', publicNotes: 'Histórico preservado', history: [], totalCents: 10000, paidCents: 500, createdAt: now, updatedAt: now });
    await data.doc(`serviceOrderInternal/${id}`).set({ customerName: 'Cliente preservado', phone: '51999999999', description: 'Reparar pintura', laborCents: 10000, partsCents: 0, internalNotes: 'Informação interna' });
  }
  const paymentRef = data.doc(`users/${admin.uid}/movements/remove-access-payment-${suffix}`);
  await paymentRef.set({ kind: 'receita', orderId: sourceOrderId, description: 'Pagamento preservado', amountCents: 500, occurredAt: now, createdAt: now });
  await linkCustomerAccount({ customerId: sourceId, uid: first.uid });
  await linkCustomerAccount({ customerId: sourceId, uid: second.uid });
  const firstRef = data.doc(`users/${first.uid}`), requestRef = data.doc(`accessRequests/${first.uid}`), customerRef = data.doc(`customers/${sourceId}`);
  const originalProfile = (await firstRef.get()).data(), originalRequest = (await requestRef.get()).data();
  const references = [data.doc(`serviceOrders/${sourceOrderId}`), data.doc(`serviceOrderInternal/${sourceOrderId}`), data.doc('vehicles/RMA1A23'), paymentRef, data.doc(`users/${second.uid}`)];
  const originals = await Promise.all(references.map(async ref => (await ref.get()).data()));
  await assert.rejects(unlinkCustomerAccount({ customerId: targetId, uid: first.uid }), /vínculo.*mudou/i);
  await unlinkCustomerAccount({ customerId: sourceId, uid: first.uid });
  const revoked = (await firstRef.get()).data();
  const { accessRevokedAt, accessRevokedBy, ...preservedProfile } = revoked;
  assert.ok(accessRevokedAt instanceof Timestamp); assert.equal(accessRevokedBy, admin.uid);
  assert.deepEqual(preservedProfile, originalProfile);
  assert.deepEqual((await requestRef.get()).data(), originalRequest);
  assert.equal((await customerRef.get()).data().ownerUid, first.uid);
  assert.equal((await customerRef.get()).data().deletedAt, undefined);
  const customerAfter = (await customerRef.get()).data();
  await unlinkCustomerAccount({ customerId: sourceId, uid: first.uid });
  assert.deepEqual((await firstRef.get()).data(), revoked);
  assert.deepEqual((await customerRef.get()).data(), customerAfter);
  for (const [index, reference] of references.entries()) assert.deepEqual((await reference.get()).data(), originals[index]);
  await login(first.email);
  await assert.rejects(getDocFromServer(doc(db, 'serviceOrders', sourceOrderId)), /permission/i);
  await assert.rejects(getDocFromServer(doc(db, 'customerVehicles/RMA1A23')), /permission/i);
  assert.equal((await getDocFromServer(doc(db, 'users', first.uid))).data()?.accessRevokedBy, admin.uid);
  await login(second.email);
  assert.equal((await getDocFromServer(doc(db, 'serviceOrders', sourceOrderId))).exists(), true);
  await login(admin.email);
  await linkCustomerAccount({ customerId: sourceId, uid: first.uid });
  assert.deepEqual((await firstRef.get()).data(), originalProfile);
  await login(first.email);
  assert.equal((await getDocFromServer(doc(db, 'serviceOrders', sourceOrderId))).exists(), true);
  await login(admin.email);
  await unlinkCustomerAccount({ customerId: sourceId, uid: first.uid });
  await linkCustomerAccount({ customerId: targetId, uid: first.uid });
  assert.deepEqual((await firstRef.get()).data(), { ...originalProfile, customerId: targetId });
  assert.deepEqual((await requestRef.get()).data(), { ...originalRequest, linkedCustomerId: targetId });
  await assert.rejects(unlinkCustomerAccount({ customerId: sourceId, uid: first.uid }), /vínculo.*mudou/i);
  assert.equal((await firstRef.get()).data().accessRevokedAt, undefined);
  await assert.rejects(linkCustomerAccount({ customerId: targetId, uid: second.uid }), /outro cliente ativo/i);
  await login(first.email);
  assert.equal((await getDocFromServer(doc(db, 'serviceOrders', targetOrderId))).exists(), true);
  await assert.rejects(getDocFromServer(doc(db, 'serviceOrders', sourceOrderId)), /permission/i);
  assert.equal((await accounts.getUser(first.uid)).email, first.email);
  await login(second.email);
  assert.equal((await getDocFromServer(doc(db, 'serviceOrders', sourceOrderId))).exists(), true);
  for (const [index, reference] of references.entries()) assert.deepEqual((await reference.get()).data(), originals[index]);
  await signOut(auth);
});

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, where } from 'firebase/firestore';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.EXPO_PUBLIC_USE_EMULATORS = 'true';
process.env.EXPO_PUBLIC_EMULATOR_HOST = '127.0.0.1';
const { initializeApp: initAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const backend = initAdmin({ projectId: 'demo-sgo' }, 'customer-access-tests');
let app: FirebaseApp | undefined;
after(async () => { if (app) await deleteApp(app); await deleteAdmin(backend); });

test('vários e-mails acessam o cliente e cada conta só pode ser reutilizada após excluir o vínculo anterior', async () => {
  const { firebase } = await import('../src/config/firebase');
  const { saveCustomer, saveVehicle, requestClientAccess, linkCustomerAccount, deleteCustomer } = await import('../src/services/customers');
  const { auth, db } = firebase();
  app = auth.app;
  const accounts = adminAuth(backend), data = getFirestore(backend), suffix = Date.now(), password = 'AcessoMultiplo123!';
  const admin = await accounts.createUser({ email: `access-admin-${suffix}@sgo.test`, password });
  const first = await accounts.createUser({ email: `access-first-${suffix}@sgo.test`, password });
  const second = await accounts.createUser({ email: `access-second-${suffix}@sgo.test`, password });
  const orphan = await accounts.createUser({ email: `access-orphan-${suffix}@sgo.test`, password });
  const legacy = await accounts.createUser({ email: `access-legacy-${suffix}@sgo.test`, password });
  await accounts.setCustomUserClaims(admin.uid, { admin: true });
  const oldId = `access-old-${suffix}`, newId = `access-new-${suffix}`, thirdId = `access-third-${suffix}`;
  async function login(email: string) { await signOut(auth); await signInWithEmailAndPassword(auth, email, password); }

  await assert.rejects(linkCustomerAccount({ customerId: oldId, uid: first.uid }), /sessão/i);
  for (const account of [first, second, orphan, legacy]) {
    await login(account.email);
    await requestClientAccess();
    await assert.rejects(linkCustomerAccount({ customerId: oldId, uid: account.uid }), /administrador/i);
  }
  await login(admin.email);
  for (const [id, name] of [[oldId, 'Cliente anterior'], [newId, 'Cliente atual'], [thirdId, 'Outro cliente']]) {
    await saveCustomer({ id: id!, name: name!, phone: '51999999999' });
  }
  await saveVehicle({ customerId: oldId, plate: 'MAC1A23', model: 'Onix antigo' });
  await saveVehicle({ customerId: newId, plate: 'MAC2A23', model: 'Onix atual' });
  const now = Timestamp.now(), oldOrderId = `access-old-order-${suffix}`, newOrderId = `access-new-order-${suffix}`;
  for (const [id, customerId, plate] of [[oldOrderId, oldId, 'MAC1A23'], [newOrderId, newId, 'MAC2A23']]) {
    await data.doc(`serviceOrders/${id}`).set({ customerId, vehicleId: plate, ownerUid: '', createdBy: admin.uid, vehicle: 'Onix', plate,
      entryDate: now, deliveryDate: null, status: 'Em manutenção', publicNotes: 'Histórico preservado',
      history: [{ stage: 'Em manutenção', note: 'Reparo iniciado', occurredAt: now }], totalCents: 10000, paidCents: 500, createdAt: now, updatedAt: now });
    await data.doc(`serviceOrderInternal/${id}`).set({ customerName: 'Somente oficina', phone: '51999999999', description: 'Reparar pintura', laborCents: 10000, partsCents: 0, internalNotes: 'Informação interna' });
  }
  const paymentRef = data.doc(`users/${admin.uid}/movements/access-payment-${suffix}`);
  await paymentRef.set({ orderId: oldOrderId, kind: 'receita', description: 'Pagamento anterior', amountCents: 500, occurredAt: now, createdAt: now });

  await linkCustomerAccount({ customerId: oldId, uid: first.uid });
  await linkCustomerAccount({ customerId: oldId, uid: second.uid });
  const firstProfile = (await data.doc(`users/${first.uid}`).get()).data();
  const firstRequest = (await data.doc(`accessRequests/${first.uid}`).get()).data();
  const secondProfile = (await data.doc(`users/${second.uid}`).get()).data();
  const secondRequest = (await data.doc(`accessRequests/${second.uid}`).get()).data();
  const oldCustomer = (await data.doc(`customers/${oldId}`).get()).data();
  assert.equal(oldCustomer.ownerUid, first.uid);
  await linkCustomerAccount({ customerId: oldId, uid: second.uid });
  assert.deepEqual((await data.doc(`customers/${oldId}`).get()).data(), oldCustomer);
  await assert.rejects(linkCustomerAccount({ customerId: newId, uid: first.uid }), /outro cliente ativo/i);
  // Solicitação histórica sem perfil não permite tomar o acesso de um cliente ativo.
  await data.doc(`accessRequests/${orphan.uid}`).update({ linkedCustomerId: oldId });
  await assert.rejects(linkCustomerAccount({ customerId: newId, uid: orphan.uid }), /outro cliente ativo/i);

  for (const account of [first, second]) {
    await login(account.email);
    assert.equal((await getDocFromServer(doc(db, 'serviceOrders', oldOrderId))).exists(), true);
    assert.equal((await getDocsFromServer(query(collection(db, 'customerVehicles'), where('customerId', '==', oldId)))).size, 1);
    await assert.rejects(getDocFromServer(doc(db, 'serviceOrders', newOrderId)), /permission/i);
  }
  await login(admin.email);
  const preservedRefs = [data.doc(`serviceOrders/${oldOrderId}`), data.doc(`serviceOrderInternal/${oldOrderId}`), data.doc('vehicles/MAC1A23'), paymentRef];
  const preserved = await Promise.all(preservedRefs.map(async ref => (await ref.get()).data()));
  await deleteCustomer(oldId);
  for (const account of [first, second]) assert.ok((await data.doc(`users/${account.uid}`).get()).data().customerDeletedAt instanceof Timestamp);
  await linkCustomerAccount({ customerId: newId, uid: first.uid });
  assert.deepEqual((await data.doc(`users/${first.uid}`).get()).data(), { ...firstProfile, customerId: newId });
  assert.deepEqual((await data.doc(`accessRequests/${first.uid}`).get()).data(), { ...firstRequest, linkedCustomerId: newId });
  assert.equal((await data.doc(`customers/${oldId}`).get()).data().ownerUid, first.uid);
  assert.equal((await data.doc(`customers/${newId}`).get()).data().ownerUid, first.uid);
  await deleteCustomer(oldId);
  assert.equal((await data.doc(`users/${first.uid}`).get()).data().customerDeletedAt, undefined);
  for (const [index, reference] of preservedRefs.entries()) assert.deepEqual((await reference.get()).data(), preserved[index]);

  await login(first.email);
  assert.equal((await getDocFromServer(doc(db, 'serviceOrders', newOrderId))).exists(), true);
  await assert.rejects(getDocFromServer(doc(db, 'serviceOrders', oldOrderId)), /permission/i);
  await assert.rejects(getDocFromServer(doc(db, 'customerVehicles', 'MAC1A23')), /permission/i);
  await assert.rejects(getDocFromServer(doc(db, 'serviceOrderInternal', newOrderId)), /permission/i);
  await login(second.email);
  await assert.rejects(getDocFromServer(doc(db, 'serviceOrders', oldOrderId)), /permission/i);
  await assert.rejects(getDocFromServer(doc(db, 'serviceOrders', newOrderId)), /permission/i);
  await login(admin.email);
  await linkCustomerAccount({ customerId: newId, uid: second.uid });
  await linkCustomerAccount({ customerId: newId, uid: orphan.uid });
  assert.deepEqual((await data.doc(`users/${second.uid}`).get()).data(), { ...secondProfile, customerId: newId });
  assert.deepEqual((await data.doc(`accessRequests/${second.uid}`).get()).data(), { ...secondRequest, linkedCustomerId: newId });
  assert.equal((await data.doc(`customers/${newId}`).get()).data().ownerUid, first.uid);
  await assert.rejects(linkCustomerAccount({ customerId: thirdId, uid: second.uid }), /outro cliente ativo/i);

  // As credenciais antigas bloqueadas continuam exigindo revisão, mesmo com origem excluída.
  const legacyProfile = { role: 'client', customerId: oldId, mustChangePassword: true, credentialsValidAfter: 123, createdAt: now, customerDeletedAt: now };
  await data.doc(`users/${legacy.uid}`).set(legacyProfile);
  await data.doc(`accessRequests/${legacy.uid}`).update({ linkedCustomerId: oldId });
  await assert.rejects(linkCustomerAccount({ customerId: newId, uid: legacy.uid }), /revisão.*antigo/i);
  assert.deepEqual((await data.doc(`users/${legacy.uid}`).get()).data(), legacyProfile);
  await assert.rejects(linkCustomerAccount({ customerId: oldId, uid: first.uid }), /excluído/i);

  for (const account of [first, second, orphan]) {
    await login(account.email);
    assert.equal((await getDocFromServer(doc(db, 'serviceOrders', newOrderId))).exists(), true);
    assert.equal((await getDocsFromServer(query(collection(db, 'serviceOrders'), where('customerId', '==', newId)))).size, 1);
    await assert.rejects(getDocFromServer(doc(db, 'serviceOrders', oldOrderId)), /permission/i);
    assert.equal((await accounts.getUser(account.uid)).email, account.email);
    assert.equal((await accounts.getUser(account.uid)).customClaims?.admin, undefined);
  }
  await signOut(auth);
});

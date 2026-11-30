import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, setDoc, updateDoc, where } from 'firebase/firestore';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.EXPO_PUBLIC_USE_EMULATORS = 'true';
process.env.EXPO_PUBLIC_EMULATOR_HOST = '127.0.0.1';
const { initializeApp: initAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const backend = initAdmin({ projectId: 'demo-sgo' }, 'backend-tests');
let app: FirebaseApp | undefined;
after(async () => { if (app) await deleteApp(app); await deleteAdmin(backend); });

test('Spark permite cadastro e vínculo por admin, preserva duas placas e bloqueia alterações do cliente', async () => {
  // Importar depois das variáveis garante isolamento do projeto real e usa o mesmo SDK do aplicativo.
  const { firebase } = await import('../src/config/firebase');
  const { saveCustomer, saveVehicle, requestClientAccess, linkCustomerAccount } = await import('../src/services/customers');
  const { auth, db } = firebase();
  app = auth.app;
  const suffix = Date.now(), id = `c-${suffix}`, otherId = `other-${suffix}`;
  const clientEmail = `cliente-${suffix}@sgo.test`, clientPassword = 'ClienteTeste123!';
  const adminEmail = `admin-${suffix}@sgo.test`, adminPassword = 'AdminTeste123!';

  await assert.rejects(saveCustomer({ id, name: 'Intruso', phone: '51999999999' }), /sessão/i);
  const client = (await createUserWithEmailAndPassword(auth, clientEmail, clientPassword)).user;
  await requestClientAccess();
  const requestRef = getFirestore(backend).doc(`accessRequests/${client.uid}`);
  const request = (await requestRef.get()).data();
  assert.equal(request.email, clientEmail);
  assert.ok(request.createdAt);
  assert.equal((await getFirestore(backend).doc(`users/${client.uid}`).get()).exists, false);
  assert.notEqual((await adminAuth(backend).getUser(client.uid)).customClaims?.admin, true);
  await requestClientAccess();
  assert.deepEqual((await requestRef.get()).data(), request);
  await assert.rejects(setDoc(doc(db, 'users', client.uid), { role: 'admin' }), /permission/i);
  await assert.rejects(saveCustomer({ id, name: 'Intruso', phone: '51999999999' }), /administradores/i);
  await signOut(auth);

  const admin = await adminAuth(backend).createUser({ email: adminEmail, password: adminPassword });
  await adminAuth(backend).setCustomUserClaims(admin.uid, { admin: true });
  await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
  await assert.rejects(saveCustomer({ id, name: 'Ana Souza', phone: '123' }), /telefone/i);
  await saveCustomer({ id, name: 'Ana Souza', phone: '(51) 99999-9999' });
  const customerCreatedAt = (await getFirestore(backend).doc(`customers/${id}`).get()).data().createdAt;
  await saveCustomer({ id, name: 'Ana Souza Silva', phone: '51999999999' });
  await saveCustomer({ id: otherId, name: 'Outro cliente', phone: '51988888888' });
  await assert.rejects(saveVehicle({ customerId: id, plate: 'INVALIDA', model: 'Onix 2020' }), /placa/i);
  for (const plate of ['TST1A23', 'TST1234']) {
    await saveVehicle({ customerId: id, plate, model: 'Onix 2020' });
  }
  await saveVehicle({ customerId: id, plate: 'tst-1234', model: 'Gol 2019' });
  await assert.rejects(saveVehicle({ customerId: otherId, plate: 'TST1234', model: 'Tentativa' }), /outro cliente/i);
  await assert.rejects(linkCustomerAccount({ customerId: id, uid: `missing-${suffix}` }), /cadastrar.*solicitar/i);
  await linkCustomerAccount({ customerId: id, uid: client.uid });
  await linkCustomerAccount({ customerId: id, uid: client.uid });
  await assert.rejects(linkCustomerAccount({ customerId: otherId, uid: client.uid }), /outro cliente/i);
  const unrelatedUid = `unrelated-${suffix}`;
  await getFirestore(backend).doc(`accessRequests/${unrelatedUid}`).set({ email: 'outro@sgo.test', createdAt: request.createdAt });
  await linkCustomerAccount({ customerId: id, uid: unrelatedUid });
  assert.equal((await getFirestore(backend).doc(`users/${unrelatedUid}`).get()).data().customerId, id);

  const customer = (await getFirestore(backend).doc(`customers/${id}`).get()).data();
  const profile = (await getFirestore(backend).doc(`users/${client.uid}`).get()).data();
  assert.equal(customer.name, 'Ana Souza Silva');
  assert.equal(customer.phone, '51999999999');
  assert.equal(customer.createdBy, admin.uid);
  assert.deepEqual(customer.createdAt, customerCreatedAt);
  assert.equal(customer.ownerUid, client.uid);
  assert.equal(profile.role, 'client');
  assert.equal(profile.customerId, id);
  assert.equal(profile.mustChangePassword, false);
  assert.equal(profile.credentialsValidAfter, 0);
  assert.equal((await requestRef.get()).data().linkedCustomerId, id);
  assert.equal(JSON.stringify({ customer, profile, request }).includes(clientPassword), false);
  for (const plate of ['TST1A23', 'TST1234']) {
    const vehicle = (await getFirestore(backend).doc(`vehicles/${plate}`).get()).data();
    const projection = (await getFirestore(backend).doc(`customerVehicles/${plate}`).get()).data();
    assert.equal(vehicle.customerId, id);
    assert.equal(vehicle.createdBy, admin.uid);
    assert.deepEqual(projection, { plate, model: vehicle.model, customerId: id });
    assert.equal('cpf' in vehicle, false);
  }

  await signOut(auth);
  await signInWithEmailAndPassword(auth, clientEmail, clientPassword);
  await assert.rejects(getDocFromServer(doc(db, 'customers', id)), /permission/i);
  await assert.rejects(getDocFromServer(doc(db, 'vehicles', 'TST1234')), /permission/i);
  const visibleVehicles = await getDocsFromServer(query(collection(db, 'customerVehicles'), where('customerId', '==', id)));
  assert.equal(visibleVehicles.size, 2);
  assert.equal(visibleVehicles.docs.find(vehicle => vehicle.id === 'TST1234')?.data().model, 'Gol 2019');
  await assert.rejects(getDocFromServer(doc(db, 'customers', otherId)), /permission/i);
  await assert.rejects(saveCustomer({ id, name: 'Alteração indevida', phone: '51999999999' }), /administradores/i);
  await assert.rejects(saveVehicle({ customerId: id, plate: 'TST1234', model: 'Alteração indevida' }), /administradores/i);
  await assert.rejects(updateDoc(doc(db, 'users', client.uid), { role: 'admin' }), /permission/i);
  await assert.rejects(updateDoc(doc(db, 'accessRequests', client.uid), { linkedCustomerId: otherId }), /permission/i);
  await assert.rejects(updateDoc(doc(db, 'customers', id), { ownerUid: unrelatedUid }), /permission/i);
  await signOut(auth);
});

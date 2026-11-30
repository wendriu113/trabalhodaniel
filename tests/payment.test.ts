import { after, test } from 'node:test';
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
const backend = initAdmin({ projectId: 'demo-sgo' }, 'payment-tests');
let app: FirebaseApp | undefined;
after(async () => { if (app) await deleteApp(app); await deleteAdmin(backend); });

test('pagamento de OS antiga inicializa a cobrança e mantém valores, histórico e receita sem duplicação', async () => {
  const { firebase } = await import('../src/config/firebase');
  const { registerOrderPayment } = await import('../src/services/orders');
  const { auth } = firebase();
  app = auth.app;
  const db = getFirestore(backend), accounts = adminAuth(backend), suffix = Date.now(), password = 'PagamentoTeste123!';
  const admin = await accounts.createUser({ email: `payment-admin-${suffix}@sgo.test`, password });
  const client = await accounts.createUser({ email: `payment-client-${suffix}@sgo.test`, password });
  await accounts.setCustomUserClaims(admin.uid, { admin: true });
  await db.doc(`users/${client.uid}`).set({ role: 'admin' });
  const customerId = `payment-customer-${suffix}`, plate = 'PAY1A23', now = Timestamp.now();
  await db.doc(`customers/${customerId}`).set({ name: 'Cliente de pagamento', phone: '51999999999', ownerUid: '', createdBy: admin.uid, createdAt: now, updatedAt: now });
  await db.doc(`vehicles/${plate}`).set({ plate, model: 'Onix 2020', customerId, ownerUid: '', userId: '', createdBy: admin.uid, createdAt: now, updatedAt: now });
  await db.doc(`customerVehicles/${plate}`).set({ plate, model: 'Onix 2020', customerId });
  const baseOrder = { customerId, vehicleId: plate, ownerUid: '', createdBy: admin.uid, vehicle: 'Onix 2020', plate,
    entryDate: now, deliveryDate: null, status: 'Em manutenção', publicNotes: 'Etapa preservada',
    history: [{ stage: 'Em manutenção', note: 'Etapa preservada', occurredAt: now }], createdAt: now, updatedAt: now };
  const internal = { customerName: 'Cliente de pagamento', phone: '51999999999', description: 'Reparar pintura', laborCents: 20000, partsCents: 4600, internalNotes: 'Informações internas preservadas' };
  const ids = Object.fromEntries(['old', 'partial', 'current', 'missing-total'].map(kind => [kind, `payment-${kind}-${suffix}`]));
  for (const [kind, id] of Object.entries(ids)) {
    await db.doc(`serviceOrders/${id}`).set({ ...baseOrder, ...(kind === 'current' ? { totalCents: 30000, paidCents: 1000 } : kind === 'missing-total' ? { paidCents: 1000 } : {}) });
    await db.doc(`serviceOrderInternal/${id}`).set(internal);
  }
  const movement = (id: string) => db.doc(`users/${admin.uid}/movements/${id}`);
  const order = (id: string) => db.doc(`serviceOrders/${id}`);
  const paymentDate = new Date();
  await assert.rejects(registerOrderPayment(admin.uid, ids.old!, 'no-session', 'Pagamento', 24600, paymentDate), /sessão/i);
  await signInWithEmailAndPassword(auth, client.email, password);
  await assert.rejects(registerOrderPayment(client.uid, ids.old!, 'no-claim', 'Pagamento', 24600, paymentDate), /administrativo/i);
  await signOut(auth);
  await signInWithEmailAndPassword(auth, admin.email, password);

  const fullPaymentId = `full-${suffix}`;
  await registerOrderPayment(admin.uid, ids.old!, fullPaymentId, 'Quitação da ordem antiga', 24600, paymentDate);
  const paid = (await order(ids.old!).get()).data();
  assert.equal(paid.totalCents, 24600);
  assert.equal(paid.paidCents, 24600);
  for (const [key, value] of Object.entries(baseOrder)) if (key !== 'updatedAt') assert.deepEqual(paid[key], value, key);
  assert.deepEqual((await db.doc(`serviceOrderInternal/${ids.old}`).get()).data(), internal);
  const receipt = (await movement(fullPaymentId).get()).data();
  assert.equal(receipt.kind, 'receita'); assert.equal(receipt.amountCents, 24600); assert.equal(receipt.orderId, ids.old);
  await registerOrderPayment(admin.uid, ids.old!, fullPaymentId, 'Quitação da ordem antiga', 24600, paymentDate);
  assert.deepEqual((await order(ids.old!).get()).data(), paid);
  assert.deepEqual((await movement(fullPaymentId).get()).data(), receipt);
  assert.equal((await db.collection(`users/${admin.uid}/movements`).where('orderId', '==', ids.old).get()).size, 1);
  await assert.rejects(registerOrderPayment(admin.uid, ids.old!, fullPaymentId, 'Tentativa com valor alterado', 100, paymentDate), /já registrou outro pagamento/i);
  await assert.rejects(registerOrderPayment(admin.uid, ids.partial!, fullPaymentId, 'Tentativa em outra ordem', 24600, paymentDate), /já registrou outro pagamento/i);
  assert.deepEqual((await order(ids.old!).get()).data(), paid);
  assert.deepEqual((await movement(fullPaymentId).get()).data(), receipt);
  assert.deepEqual((await order(ids.partial!).get()).data(), baseOrder);

  await registerOrderPayment(admin.uid, ids.partial!, `partial-${suffix}`, 'Entrada do serviço', 10000, paymentDate);
  const partial = (await order(ids.partial!).get()).data();
  assert.equal(partial.totalCents, 24600); assert.equal(partial.paidCents, 10000);
  await assert.rejects(registerOrderPayment(admin.uid, ids.partial!, `excess-${suffix}`, 'Valor excedente', 14601, paymentDate), /saldo/i);
  assert.deepEqual((await order(ids.partial!).get()).data(), partial);
  assert.equal((await movement(`excess-${suffix}`).get()).exists, false);
  await registerOrderPayment(admin.uid, ids.partial!, `remaining-${suffix}`, 'Saldo restante', 14600, paymentDate);
  assert.equal((await order(ids.partial!).get()).data().paidCents, 24600);

  await registerOrderPayment(admin.uid, ids.current!, `current-${suffix}`, 'Pagamento atual', 500, paymentDate);
  const current = (await order(ids.current!).get()).data();
  assert.equal(current.totalCents, 30000); assert.equal(current.paidCents, 1500);
  await registerOrderPayment(admin.uid, ids['missing-total']!, `missing-total-${suffix}`, 'Pagamento com total antigo', 500, paymentDate);
  assert.equal((await order(ids['missing-total']!).get()).data().paidCents, 1500);
  assert.equal((await order(ids['missing-total']!).get()).data().totalCents, 24600);
  await assert.rejects(registerOrderPayment(admin.uid, ids.current!, `invalid-date-${suffix}`, 'Data inválida', 500, new Date(NaN)));
  await assert.rejects(registerOrderPayment(admin.uid, ids.current!, `invalid-value-${suffix}`, 'Valor inválido', 0, paymentDate), /maior/i);
  assert.deepEqual((await order(ids.current!).get()).data(), current);
  assert.equal((await movement(`invalid-date-${suffix}`).get()).exists, false);
  assert.equal((await movement(`invalid-value-${suffix}`).get()).exists, false);
  await signOut(auth);
});

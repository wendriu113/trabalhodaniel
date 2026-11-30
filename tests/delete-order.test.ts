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
const backend = initAdmin({ projectId: 'demo-sgo' }, 'delete-order-tests');
let app: FirebaseApp | undefined;
after(async () => { if (app) await deleteApp(app); await deleteAdmin(backend); });

test('exclusão administrativa marca a OS e preserva atendimento, pagamentos, anexos e legado', async () => {
  const { firebase } = await import('../src/config/firebase');
  const { deleteOrder, saveOrder, advanceOrder, registerOrderPayment } = await import('../src/services/orders');
  const { auth } = firebase();
  app = auth.app;
  const db = getFirestore(backend), suffix = Date.now();
  const accountAuth = adminAuth(backend), password = 'ExclusaoTeste123!';
  const admin = await accountAuth.createUser({ email: `delete-admin-${suffix}@sgo.test`, password });
  const author = await accountAuth.createUser({ email: `delete-author-${suffix}@sgo.test`, password });
  const client = await accountAuth.createUser({ email: `delete-client-${suffix}@sgo.test`, password });
  await accountAuth.setCustomUserClaims(admin.uid, { admin: true });
  await accountAuth.setCustomUserClaims(author.uid, { admin: true });
  // Um documento com role admin não substitui a custom claim confiável.
  await db.doc(`users/${client.uid}`).set({ role: 'admin' });
  const customerId = `delete-customer-${suffix}`, plate = 'DEL1A23', now = Timestamp.now();
  const customer = { name: 'Cliente preservado', phone: '51999999999', ownerUid: '', createdBy: author.uid, createdAt: now, updatedAt: now };
  const vehicle = { plate, model: 'Onix', customerId, ownerUid: '', userId: '', createdBy: author.uid, createdAt: now, updatedAt: now };
  await db.doc(`customers/${customerId}`).set(customer);
  await db.doc(`vehicles/${plate}`).set(vehicle);
  const order = { customerId, vehicleId: plate, ownerUid: '', createdBy: author.uid, vehicle: 'Onix', plate, entryDate: now, deliveryDate: null,
    status: 'Em manutenção', publicNotes: 'Reparo iniciado', history: [{ stage: 'Em manutenção', note: 'Reparo iniciado', occurredAt: now }], totalCents: 10000, paidCents: 0, createdAt: now, updatedAt: now };
  const internal = { customerName: customer.name, phone: customer.phone, description: 'Reparar pintura', laborCents: 10000, partsCents: 0, internalNotes: 'Somente oficina' };
  const { totalCents: _totalCents, paidCents: _paidCents, ...oldOrder } = order;
  const ids = Object.fromEntries(['empty', 'paid', 'photo', 'other-note', 'legacy', 'old-fields', 'untouched'].map(kind => [kind, `delete-${kind}-${suffix}`]));
  for (const [kind, id] of Object.entries(ids)) {
    await db.doc(`serviceOrders/${id}`).set(kind === 'old-fields' ? oldOrder : { ...order, paidCents: kind === 'paid' ? 100 : 0 });
    await db.doc(`serviceOrderInternal/${id}`).set(internal);
    await db.doc(`serviceOrderUpdates/${id}`).set({ orderId: id, customerId, createdBy: author.uid, status: order.status, publicNotes: order.publicNotes, occurredAt: now, createdAt: now });
  }
  const paymentPath = `users/${author.uid}/movements/delete-payment-${suffix}`;
  const payment = { kind: 'receita', description: 'Pagamento preservado', orderId: ids.paid, amountCents: 100, occurredAt: now, createdAt: now };
  await db.doc(paymentPath).set(payment);
  const photoPath = `users/${author.uid}/orders/${ids.photo}/attachments/photo`;
  const photo = { kind: 'foto', name: 'reparo.png', caption: 'Foto preservada', imageUrl: 'https://i.ibb.co/test/reparo.png', contentType: 'image/png', size: 2, occurredAt: now, createdAt: now };
  await db.doc(photoPath).set(photo);
  const notePath = `users/${admin.uid}/orders/${ids['other-note']}/attachments/note`;
  const note = { kind: 'nota', name: 'nota.pdf', caption: 'Nota preservada', documentPath: `${notePath}/content/file`, contentType: 'application/pdf', size: 2, occurredAt: now, createdAt: now };
  await db.doc(notePath).set(note);
  await db.doc(`${notePath}/content/file`).set({ data: Buffer.from([1, 2]) });
  const legacyPath = `users/${author.uid}/orders/${ids.legacy}`;
  await db.doc(legacyPath).set(internal);

  await assert.rejects(deleteOrder(admin.uid, ids.empty!), /sessão/i);
  await signInWithEmailAndPassword(auth, client.email, password);
  await assert.rejects(deleteOrder(client.uid, ids.empty!), /administrativo/i);
  assert.equal((await db.doc(`serviceOrders/${ids.empty}`).get()).exists, true);
  await signOut(auth);
  await signInWithEmailAndPassword(auth, admin.email, password);
  await assert.rejects(deleteOrder(author.uid, ids.empty!), /sessão/i);

  for (const kind of ['empty', 'paid', 'photo', 'other-note', 'legacy', 'old-fields']) {
    const id = ids[kind]!;
    const before = (await db.doc(`serviceOrders/${id}`).get()).data();
    await deleteOrder(admin.uid, id);
    const archived = (await db.doc(`serviceOrders/${id}`).get()).data();
    assert.equal(archived.deletedBy, admin.uid);
    assert.ok(archived.deletedAt instanceof Timestamp);
    const { deletedAt: _deletedAt, deletedBy: _deletedBy, updatedAt: _updatedAt, ...preserved } = archived;
    const { updatedAt: _previousUpdatedAt, ...previous } = before;
    assert.deepEqual(preserved, previous);
    assert.deepEqual((await db.doc(`serviceOrderInternal/${id}`).get()).data(), internal);
    assert.equal((await db.doc(`serviceOrderUpdates/${id}`).get()).exists, true);
    await deleteOrder(admin.uid, id);
    assert.deepEqual((await db.doc(`serviceOrders/${id}`).get()).data(), archived);
  }
  assert.equal((await db.doc(`serviceOrders/${ids.untouched}`).get()).data().deletedAt, undefined);
  assert.deepEqual((await db.doc(`customers/${customerId}`).get()).data(), customer);
  assert.deepEqual((await db.doc(`vehicles/${plate}`).get()).data(), vehicle);
  await assert.rejects(saveOrder(admin.uid, { ...order, ...internal }, ids.empty!, true), /excluída/i);
  await assert.rejects(saveOrder(admin.uid, { ...order, ...internal }, ids.empty!), /excluída/i);
  await assert.rejects(advanceOrder(admin.uid, ids.empty!, 'Em manutenção', 'Mais uma etapa', new Date()), /excluída/i);
  await assert.rejects(registerOrderPayment(admin.uid, ids.empty!, `rejected-payment-${suffix}`, 'Pagamento após exclusão', 100, new Date()), /excluída/i);
  assert.equal((await db.doc(`users/${admin.uid}/movements/rejected-payment-${suffix}`).get()).exists, false);
  assert.deepEqual((await db.doc(paymentPath).get()).data(), payment);
  assert.deepEqual((await db.doc(photoPath).get()).data(), photo);
  assert.deepEqual((await db.doc(notePath).get()).data(), note);
  assert.deepEqual((await db.doc(`${notePath}/content/file`).get()).data().data, Buffer.from([1, 2]));
  assert.deepEqual((await db.doc(legacyPath).get()).data(), internal);
  await db.doc(`customers/${customerId}`).update({ deletedAt: now, deletedBy: admin.uid });
  await assert.rejects(saveOrder(admin.uid, { ...order, ...internal }, ids.untouched!, true), /cliente foi excluído/i);
  await assert.rejects(advanceOrder(admin.uid, ids.untouched!, 'Em manutenção', 'Mais uma etapa', new Date()), /cliente foi excluído/i);
  await assert.rejects(registerOrderPayment(admin.uid, ids.untouched!, `rejected-customer-payment-${suffix}`, 'Pagamento após exclusão', 100, new Date()), /cliente foi excluído/i);
  await assert.rejects(deleteOrder(admin.uid, `missing-${suffix}`), /não foi encontrada/i);
  await signOut(auth);
});

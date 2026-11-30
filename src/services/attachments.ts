import { Linking, Platform } from 'react-native';
import { Bytes, collection, doc, getDoc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import { File, Paths } from 'expo-file-system';
import { firebase } from '../config/firebase';
import { requireText } from '../utils/domain';
import type { Attachment } from '../types';
import { isImgBBImageUrl, uploadImageToImgBB } from './imgbb';

export type PickedFile = { uri: string; name: string; contentType: string; size?: number };
export const MAX_FILE_SIZE = 5 * 1024 * 1024;
// Firestore limita cada documento a 1 MiB; reserve espaço para nomes e metadados.
export const MAX_NOTE_SIZE = 750 * 1024;

export async function uploadAttachment(uid: string, orderId: string, kind: 'foto' | 'nota', file: PickedFile, caption: string, date: Date) {
  const { auth, db } = firebase();
  if (!auth.currentUser) throw new Error('Sua sessão expirou. Entre novamente.');
  if ((await auth.currentUser.getIdTokenResult()).claims.admin !== true) throw new Error('Sua conta não tem permissão para adicionar anexos.');
  const cleanCaption = requireText(caption, 'Descrição do anexo', 3, 300);
  const name = requireText(file.name.trim().slice(0, 180), 'Nome do arquivo', 1, 180);
  if (!Number.isFinite(date.getTime())) throw new Error('Informe uma data válida para o anexo.');
  const occurredAt = Timestamp.fromDate(date);
  const allowed = kind === 'foto' ? ['image/jpeg', 'image/png'] : ['application/pdf', 'image/jpeg', 'image/png'];
  if (!allowed.includes(file.contentType)) throw new Error('Selecione um arquivo JPG, PNG ou, para nota fiscal, PDF.');
  if (kind === 'nota' && file.size !== undefined && file.size > MAX_NOTE_SIZE) throw new Error('A nota fiscal deve ter até 750 KB. Reduza o arquivo e tente novamente.');
  if (file.size !== undefined && (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_FILE_SIZE)) throw new Error('O arquivo está vazio ou excede 5 MB.');
  if (kind === 'foto' && !process.env.EXPO_PUBLIC_IMGBB_API_KEY?.trim()) throw new Error('Configure a chave do ImgBB para enviar fotos.');
  const [order, legacyOrder] = await Promise.all([getDoc(doc(db, 'serviceOrders', orderId)), getDoc(doc(db, 'users', uid, 'orders', orderId))]);
  if (!order.exists() && !legacyOrder.exists()) throw new Error('A ordem de serviço não foi encontrada.');
  if (order.data()?.deletedAt) throw new Error('Esta ordem foi excluída e não pode receber anexos.');
  const customerId = order.data()?.customerId ?? legacyOrder.data()?.customerId;
  if (customerId && (await getDoc(doc(db, 'customers', customerId))).data()?.deletedAt) throw new Error('O cliente desta ordem foi excluído.');
  // Expo aceita Blob/File no multipart; o objeto antigo { uri, name, type } não é suportado.
  const blob = Platform.OS === 'web'
    ? await (await fetch(file.uri)).blob()
    : new File(file.uri);
  try {
    if (kind === 'nota' && blob.size > MAX_NOTE_SIZE) throw new Error('A nota fiscal deve ter até 750 KB. Reduza o arquivo e tente novamente.');
    if (!blob.size || blob.size > MAX_FILE_SIZE) throw new Error('O arquivo está vazio ou excede 5 MB.');
    const attachmentRef = doc(collection(db, 'users', uid, 'orders', orderId, 'attachments'));
    const metadata = { kind, name, caption: cleanCaption, contentType: file.contentType, size: blob.size, occurredAt, createdAt: serverTimestamp() };
    const batch = writeBatch(db);
    // As regras conferem novamente a ordem e o cliente ao confirmar o lote.
    if (order.exists() && order.data().paidCents === 0) batch.update(order.ref, { updatedAt: serverTimestamp() });
    if (kind === 'foto') {
      const body = new FormData();
      body.append('image', blob, name);
      body.append('name', attachmentRef.id);
      const imageUrl = await uploadImageToImgBB(body);
      batch.set(attachmentRef, { ...metadata, imageUrl });
    } else {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.length !== blob.size) throw new Error('O arquivo mudou durante a leitura. Selecione a nota novamente.');
      const contentRef = doc(attachmentRef, 'content', 'file');
      batch.set(attachmentRef, { ...metadata, documentPath: contentRef.path });
      batch.set(contentRef, { data: Bytes.fromUint8Array(bytes) });
    }
    await batch.commit();
  } finally { (blob as Blob & { close?: () => void }).close?.(); }
}
export async function attachmentUrl(attachment: Attachment): Promise<string> {
  if (attachment.imageUrl) {
    if (!isImgBBImageUrl(attachment.imageUrl)) throw new Error('A imagem deste anexo possui um endereço inválido.');
    return attachment.imageUrl;
  }
  if (attachment.documentPath) {
    const bytes = await documentBytes(attachment);
    return `data:${attachment.contentType};base64,${bytes.toBase64()}`;
  }
  if (!attachment.storagePath) throw new Error('O arquivo deste anexo não foi encontrado.');
  return getDownloadURL(ref(firebase().storage, attachment.storagePath));
}

async function documentBytes(attachment: Attachment): Promise<Bytes> {
  const { auth, db } = firebase(), sessionUid = auth.currentUser?.uid;
  if (!sessionUid) throw new Error('Sua sessão expirou. Entre novamente.');
  if (!attachment.documentPath || !/^users\/[^/]+\/orders\/[^/]+\/attachments\/[^/]+\/content\/file$/.test(attachment.documentPath)) throw new Error('O endereço desta nota fiscal é inválido.');
  const snapshot = await getDoc(doc(db, attachment.documentPath));
  if (auth.currentUser?.uid !== sessionUid) throw new Error('A sessão mudou. Entre novamente para abrir a nota.');
  const data = snapshot.data()?.data;
  if (!(data instanceof Bytes) || data.toUint8Array().length !== attachment.size) throw new Error('A nota fiscal não foi encontrada ou está incompleta.');
  return data;
}

export async function openAttachmentDocument(attachment: Attachment): Promise<void> {
  const { auth } = firebase(), sessionUid = auth.currentUser?.uid;
  if (!sessionUid) throw new Error('Sua sessão expirou. Entre novamente.');
  const checkSession = () => { if (auth.currentUser?.uid !== sessionUid) throw new Error('A sessão mudou. Entre novamente para abrir a nota.'); };
  if (!attachment.documentPath) { const uri = await attachmentUrl(attachment); checkSession(); await Linking.openURL(uri); return; }
  const bytes = (await documentBytes(attachment)).toUint8Array();
  checkSession();
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: attachment.contentType }));
    const link = document.createElement('a');
    link.href = url; link.download = attachment.name; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    const Sharing = await import('expo-sharing');
    if (!await Sharing.isAvailableAsync()) throw new Error('Este aparelho não permite abrir ou compartilhar o documento.');
    checkSession();
    const file = new File(Paths.cache, `sgo-${sessionUid.replace(/[^A-Za-z0-9_-]/g, '')}-${attachment.id.replace(/[^A-Za-z0-9_-]/g, '')}.pdf`);
    file.create({ overwrite: true }); file.write(bytes);
    await Sharing.shareAsync(file.uri, { mimeType: attachment.contentType, dialogTitle: attachment.caption, UTI: 'com.adobe.pdf' });
  }
}

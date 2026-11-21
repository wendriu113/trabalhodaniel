import { useEffect, useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { firebase } from '../config/firebase';
import { useAuth } from '../contexts/AuthContext';
import { attachmentUrl, openAttachmentDocument, uploadAttachment, type PickedFile } from '../services/attachments';
import type { Attachment } from '../types';
import { colors, shared } from '../theme';
import { dateLabel, localDay } from '../utils/domain';
import { errorMessage } from '../utils/errors';
import { Button, Chip, Field, FormModal, Icon, Loading, Notice } from './ui';
import { DateField } from './DateField';

export function Attachments({ orderId, ownerUid }: { orderId: string; ownerUid: string }) {
  const { user, isAdmin } = useAuth();
  const [items, setItems] = useState<Attachment[]>([]), [error, setError] = useState('');
  const [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(''), [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<'foto' | 'nota'>('foto'), [file, setFile] = useState<PickedFile | null>(null);
  const [caption, setCaption] = useState(''), [date, setDate] = useState(localDay(new Date()));
  const [modalError, setModalError] = useState(''), [success, setSuccess] = useState('');
  const [preview, setPreview] = useState<{ uri: string; name: string } | null>(null);
  const saving = useRef(false), generation = useRef(0);
  useEffect(() => {
    const version = ++generation.current;
    setItems([]); setError(''); setLoadError(''); setLoading(true); setPreview(null); setOpen(false); setFile(null); setModalError(''); setSuccess('');
    if (!user) { setLoading(false); return; }
    const stop = onSnapshot(query(collection(firebase().db, 'users', ownerUid, 'orders', orderId, 'attachments'), orderBy('createdAt', 'desc')),
      snap => { if (version === generation.current) { setItems(snap.docs.map(d => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }) as Attachment)); setLoading(false); setLoadError(''); } },
      e => { if (version === generation.current) { setItems([]); setLoading(false); setLoadError(errorMessage(e)); } });
    return () => { generation.current++; stop(); };
  }, [user?.uid, ownerUid, orderId, attempt]);
  async function pick() {
    if (!isAdmin) return;
    setModalError('');
    try {
      if (kind === 'foto') {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75 });
        if (!result.canceled && result.assets[0]) {
          const asset = result.assets[0];
          setFile({ uri: asset.uri, name: asset.fileName || 'foto-reparo.jpg', contentType: asset.mimeType || 'image/jpeg', size: asset.fileSize });
        }
      } else {
        const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true });
        if (!result.canceled && result.assets[0]) {
          const asset = result.assets[0];
          setFile({ uri: asset.uri, name: asset.name, contentType: asset.mimeType || 'application/pdf', size: asset.size });
        }
      }
    } catch (e) { setModalError(errorMessage(e)); }
  }
  async function save() {
    if (!user || !isAdmin || saving.current) return;
    if (!file) { setModalError('Selecione um arquivo.'); return; }
    saving.current = true; setBusy(true); setModalError('');
    try { await uploadAttachment(ownerUid, orderId, kind, file, caption, date); setOpen(false); setSuccess('Anexo salvo na ordem de serviço.'); }
    catch (e) { setModalError(errorMessage(e)); } finally { saving.current = false; setBusy(false); }
  }
  async function show(item: Attachment) {
    const version = generation.current;
    setError('');
    try {
      if (item.contentType.startsWith('image/')) {
        const uri = await attachmentUrl(item);
        if (version === generation.current) setPreview({ uri, name: item.caption });
      } else await openAttachmentDocument(item);
    } catch (e) { if (version === generation.current) setError(errorMessage(e)); }
  }
  return <View style={shared.card}>
    <Text style={shared.heading}>Fotos e notas fiscais</Text>
    <Text style={shared.muted}>{isAdmin ? 'Fotos e notas fiscais ficam disponíveis ao cliente desta ordem.' : 'Veja os registros do reparo e as notas fiscais desta ordem.'}</Text>
    <Notice text={loadError} />{loadError && <Button title="Tentar carregar anexos novamente" variant="secondary" onPress={() => setAttempt(value => value + 1)} />}
    <Notice text={error} /><Notice text={success} success />
    {loading ? <Loading label="Carregando anexos…" /> : !loadError && !items.length && <Text style={shared.muted}>Nenhum anexo nesta ordem.</Text>}
    {items.map(item => <View key={item.id} style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14, gap: 9 }}>
      <View style={shared.row}><Icon name={item.kind === 'foto' ? 'image-outline' : 'document-text-outline'} /><View style={{ flex: 1 }}><Text style={shared.label}>{item.caption}</Text><Text style={shared.muted}>{dateLabel(item.occurredAt.toDate())} · {Math.ceil(item.size / 1024)} KB</Text></View></View>
      {item.imageUrl && <Image source={{ uri: item.imageUrl }} accessibilityLabel={`Miniatura: ${item.caption}`} style={{ width: '100%', height: 160, borderRadius: 10 }} resizeMode="cover" />}
      <Button title={`Abrir ${item.kind === 'foto' ? 'foto' : 'nota'}: ${item.name}`} variant="secondary" onPress={() => show(item)} />
    </View>)}
    {isAdmin && <><Button title="Adicionar anexo" icon="attach-outline" variant="secondary" onPress={() => { setFile(null); setCaption(''); setDate(localDay(new Date())); setModalError(''); setSuccess(''); setOpen(true); }} />
    <FormModal title="Adicionar anexo" visible={open} busy={busy} onClose={() => setOpen(false)}>
      <View style={shared.row}><Chip title="Foto do reparo" selected={kind === 'foto'} onPress={() => { if (!busy) { setKind('foto'); setFile(null); } }} /><Chip title="Nota fiscal" selected={kind === 'nota'} onPress={() => { if (!busy) { setKind('nota'); setFile(null); } }} /></View>
      <Text style={shared.muted}>{kind === 'foto' ? 'JPG e PNG. Até 5 MB por foto.' : 'PDF, JPG e PNG. Até 750 KB por nota fiscal.'}</Text>
      {kind === 'foto' && <Text style={shared.muted}>As fotos são hospedadas no ImgBB e ficam acessíveis por link.</Text>}
      <Button title={file ? 'Trocar arquivo' : 'Selecionar arquivo'} onPress={pick} variant="secondary" disabled={busy} />
      {file && <Text style={shared.body}>{file.name}</Text>}
      <Field label="Descrição do anexo" value={caption} onChangeText={setCaption} maxLength={300} editable={!busy} />
      <DateField label={kind === 'foto' ? 'Data da foto' : 'Data de emissão da nota'} value={date} onChange={setDate} />
      <Notice text={modalError} /><Button title="Salvar anexo" onPress={save} busy={busy} />
    </FormModal></>}
    <FormModal title={preview?.name || 'Foto do reparo'} visible={!!preview} onClose={() => setPreview(null)}>
      {preview && <Image source={{ uri: preview.uri }} accessibilityLabel={preview.name} style={{ width: '100%', height: 320 }} resizeMode="contain" onError={() => { setPreview(null); setError('Não foi possível carregar a foto. Confira sua conexão e tente novamente.'); }} />}
    </FormModal>
  </View>;
}

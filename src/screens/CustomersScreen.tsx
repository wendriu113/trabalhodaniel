import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { firebase } from '../config/firebase';
import { useData } from '../contexts/DataContext';
import { Button, EmptyState, Field, FormModal, Icon, Loading, Notice, PageHeading, Screen } from '../components/ui';
import { colors, shared } from '../theme';
import { saveCustomer, saveVehicle, linkCustomerAccount } from '../services/customers';
import { normalizePlate } from '../utils/domain';
import type { ClientAccessRequest, Customer, Vehicle } from '../types';
import { errorMessage } from '../utils/errors';

const phoneLabel = (value: string) => value.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

export function CustomersScreen() {
  const { customers, vehicles, loading, error: loadError, retry } = useData();
  const [selected, setSelected] = useState(''), [search, setSearch] = useState('');
  const [modal, setModal] = useState<'customer' | 'vehicle' | 'access' | null>(null);
  const [name, setName] = useState(''), [phone, setPhone] = useState('');
  const [plate, setPlate] = useState(''), [model, setModel] = useState(''), [editingVehicle, setEditingVehicle] = useState(false);
  const [uid, setUid] = useState(''), [accountSearch, setAccountSearch] = useState('');
  const [requests, setRequests] = useState<ClientAccessRequest[]>([]), [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState(''), [requestsAttempt, setRequestsAttempt] = useState(0);
  const [error, setError] = useState(''), [success, setSuccess] = useState(''), [busy, setBusy] = useState(false);
  const customerId = useRef(''), saving = useRef(false);

  useEffect(() => {
    setRequestsLoading(true); setRequestsError('');
    return onSnapshot(collection(firebase().db, 'accessRequests'), snapshot => {
      setRequests(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as ClientAccessRequest));
      setRequestsLoading(false); setRequestsError('');
    }, e => { setRequestsLoading(false); setRequestsError(errorMessage(e)); });
  }, [requestsAttempt]);

  const current = customers.find(customer => customer.id === selected);
  const currentVehicles = vehicles.filter(vehicle => vehicle.customerId === selected).sort((a, b) => a.plate.localeCompare(b.plate));
  const linkedAccount = requests.find(request => request.id === current?.ownerUid);
  const matchingCustomers = customers.filter(customer => {
    const plates = vehicles.filter(vehicle => vehicle.customerId === customer.id).map(vehicle => vehicle.plate).join(' ');
    const query = search.trim().toLowerCase();
    const digits = query.replace(/\D/g, '');
    return `${customer.name} ${customer.phone} ${plates}`.toLowerCase().includes(query)
      || (!!digits && /^[\d\s()+.-]+$/.test(query) && customer.phone.includes(digits));
  }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const pendingAccounts = requests.filter(request => !request.linkedCustomerId && request.email.toLowerCase().includes(accountSearch.trim().toLowerCase()))
    .sort((a, b) => a.email.localeCompare(b.email));
  const chosenAccount = pendingAccounts.find(account => account.id === uid);

  function openCustomer(customer?: Customer) {
    customerId.current = customer?.id || doc(collection(firebase().db, 'customers')).id;
    setName(customer?.name || ''); setPhone(customer?.phone || '');
    setError(''); setSuccess(''); setModal('customer');
  }
  function openVehicle(vehicle?: Vehicle) {
    setPlate(vehicle?.plate || ''); setModel(vehicle?.model || ''); setEditingVehicle(!!vehicle);
    setError(''); setSuccess(''); setModal('vehicle');
  }
  function closeModal() { if (!saving.current) { setModal(null); setError(''); } }
  async function submit() {
    if (saving.current || !modal) return;
    saving.current = true; setBusy(true); setError(''); setSuccess('');
    try {
      if (modal === 'customer') {
        await saveCustomer({ id: customerId.current, name, phone });
        setSelected(customerId.current); setSuccess('Cliente salvo.');
      } else if (modal === 'vehicle') {
        await saveVehicle({ customerId: selected, plate, model }); setSuccess('Veículo salvo.');
      } else if (modal === 'access') {
        await linkCustomerAccount({ customerId: selected, uid }); setSuccess('Acesso liberado.');
      }
      setModal(null);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); saving.current = false; }
  }

  return <Screen>
    {current ? <>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar para clientes" onPress={() => { setSelected(''); setSuccess(''); }} style={[shared.row, styles.back]}><Icon name="arrow-back-outline" /><Text style={shared.label}>Voltar para clientes</Text></Pressable>
      <View style={shared.between}><View style={styles.grow}><PageHeading title={current.name} subtitle={phoneLabel(current.phone)} /></View><Pressable accessibilityRole="button" accessibilityLabel="Editar cliente" onPress={() => openCustomer(current)} style={styles.edit}><Icon name="create-outline" /></Pressable></View>
      <Notice text={loadError} />{loadError && <Button title="Tentar novamente" onPress={retry} />}
      <Notice text={success} success />
      <View style={shared.card}>
        <Text style={shared.heading}>Veículos</Text>
        {!currentVehicles.length && <Text style={shared.muted}>Adicione o primeiro veículo deste cliente.</Text>}
        {currentVehicles.map(vehicle => <View key={vehicle.id} style={styles.vehicleRow}>
          <Icon name="car-outline" /><View style={styles.grow}><Text style={shared.label}>{vehicle.plate}</Text><Text style={shared.muted}>{vehicle.model}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Editar veículo ${vehicle.plate}`} onPress={() => openVehicle(vehicle)} style={{ padding: 12 }}><Icon name="create-outline" /></Pressable>
        </View>)}
        <Button title="Adicionar veículo" icon="add-outline" variant="secondary" onPress={() => openVehicle()} />
      </View>
      <View style={shared.card}>
        <View style={shared.row}><Icon name={current.ownerUid ? 'checkmark-circle-outline' : 'person-circle-outline'} color={current.ownerUid ? colors.green : colors.muted} /><Text style={shared.heading}>Acesso ao aplicativo</Text></View>
        {current.ownerUid ? <><Text style={styles.accessReady}>Acesso vinculado</Text>{linkedAccount && <Text selectable style={shared.body}>{linkedAccount.email}</Text>}</> : <>
          <Text style={shared.muted}>Vincule a conta do cliente para ele acompanhar seus veículos.</Text>
          <Button title="Vincular acesso" variant="secondary" onPress={() => { setUid(''); setAccountSearch(''); setError(''); setSuccess(''); setModal('access'); }} />
        </>}
      </View>
    </> : <>
      <PageHeading title="Clientes" subtitle="Encontre um cliente ou cadastre um novo." />
      <Button title="Novo cliente" icon="person-add-outline" onPress={() => openCustomer()} />
      <Field label="Buscar cliente" placeholder="Nome, telefone ou placa" value={search} onChangeText={setSearch} autoCorrect={false} />
      <Notice text={loadError} />{loadError && <Button title="Tentar novamente" onPress={retry} />}
      {loading ? <Loading /> : !customers.length ? <EmptyState icon="people-outline" title="Nenhum cliente cadastrado" description="Toque em Novo cliente para começar." /> : !matchingCustomers.length ? <EmptyState icon="search-outline" title="Nenhum cliente encontrado" description="Tente outro nome, telefone ou placa." /> : <View style={styles.list}>
        {matchingCustomers.map(customer => {
          const count = vehicles.filter(vehicle => vehicle.customerId === customer.id).length;
          return <Pressable key={customer.id} accessibilityRole="button" accessibilityLabel={`Abrir cliente ${customer.name}`} accessibilityHint="Ver cadastro, veículos e acesso" onPress={() => { setSelected(customer.id); setSuccess(''); }}
            style={({ pressed }) => [styles.customerRow, pressed && styles.pressed]}>
            <View style={styles.grow}><Text style={shared.heading}>{customer.name}</Text><Text style={shared.muted}>{phoneLabel(customer.phone)}</Text><Text style={shared.muted}>{count} {count === 1 ? 'veículo' : 'veículos'}</Text></View>
            <Icon name="chevron-forward" color={colors.muted} />
          </Pressable>;
        })}
      </View>}
    </>}

    <FormModal visible={!!modal} title={modal === 'customer' ? (current ? 'Editar cliente' : 'Novo cliente') : modal === 'vehicle' ? (editingVehicle ? 'Editar veículo' : 'Adicionar veículo') : 'Vincular acesso'} busy={busy} onClose={closeModal}>
      {modal === 'customer' && <>
        <Field label="Nome do cliente" placeholder="Nome completo" value={name} onChangeText={setName} maxLength={160} editable={!busy} autoCapitalize="words" />
        <Field label="Telefone com DDD" placeholder="Ex.: 51999999999" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={18} editable={!busy} />
      </>}
      {modal === 'vehicle' && <>
        <Field label="Placa" placeholder="ABC1D23" value={plate} onChangeText={value => setPlate(normalizePlate(value))} autoCapitalize="characters" editable={!busy && !editingVehicle} hint={editingVehicle ? 'A placa identifica o veículo e permanece a mesma.' : undefined} />
        <Field label="Modelo do veículo" placeholder="Ex.: Onix 2020" value={model} onChangeText={setModel} maxLength={160} editable={!busy} />
      </>}
      {modal === 'access' && <>
        <Text style={shared.muted}>O cliente deve criar uma conta com e-mail e senha. Confirme a identidade do titular antes de liberar o acesso.</Text>
        <Field label="Buscar conta por e-mail" placeholder="E-mail do cliente" value={accountSearch} onChangeText={value => { setAccountSearch(value); setUid(''); }} autoCapitalize="none" keyboardType="email-address" autoCorrect={false} editable={!busy} />
        {requestsLoading ? <Loading label="Buscando contas…" /> : requestsError ? <><Notice text={requestsError} /><Button title="Buscar contas novamente" variant="secondary" onPress={() => setRequestsAttempt(value => value + 1)} /></> : pendingAccounts.length ? pendingAccounts.map(account => <Pressable key={account.id} accessibilityRole="button" accessibilityLabel={`Selecionar conta ${account.email}`} accessibilityState={{ selected: uid === account.id, disabled: busy }} disabled={busy} onPress={() => setUid(account.id)}
          style={({ pressed }) => [styles.accountRow, uid === account.id && styles.selectedAccount, pressed && styles.pressed]}>
          <Text style={[shared.body, styles.grow]}>{account.email}</Text><Icon name={uid === account.id ? 'radio-button-on' : 'radio-button-off'} />
        </Pressable>) : <Text style={shared.muted}>{accountSearch ? 'Nenhuma conta disponível com esse e-mail.' : 'Nenhuma conta aguardando vínculo. Peça ao cliente para criar uma conta no aplicativo.'}</Text>}
      </>}
      <Notice text={error} />
      <Button title={modal === 'customer' ? 'Salvar cliente' : modal === 'vehicle' ? 'Salvar veículo' : 'Liberar acesso'} busy={busy} disabled={modal === 'access' && (!chosenAccount || requestsLoading || !!requestsError)} onPress={submit} />
      <Button title="Cancelar" variant="secondary" disabled={busy} onPress={closeModal} />
    </FormModal>
  </Screen>;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  back: { alignSelf: 'flex-start', minHeight: 44 },
  edit: { padding: 12, backgroundColor: colors.pale, borderRadius: 10 },
  list: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 16, overflow: 'hidden' },
  customerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, minHeight: 64, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, padding: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 10 },
  selectedAccount: { backgroundColor: colors.pale, borderColor: colors.blue },
  accessReady: { color: colors.green, fontSize: 16, fontWeight: '600' },
  pressed: { backgroundColor: colors.pale },
});

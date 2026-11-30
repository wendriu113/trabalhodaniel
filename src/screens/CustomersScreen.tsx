import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { firebase } from '../config/firebase';
import { useData } from '../contexts/DataContext';
import { Button, EmptyState, Field, FormModal, Icon, Loading, Notice, PageHeading, Screen } from '../components/ui';
import { colors, shared } from '../theme';
import { saveCustomer, saveVehicle, linkCustomerAccount, unlinkCustomerAccount, deleteCustomer, deleteVehicle } from '../services/customers';
import { normalizePlate } from '../utils/domain';
import type { ClientAccessRequest, Customer, UserProfile, Vehicle } from '../types';
import { errorMessage } from '../utils/errors';

const phoneLabel = (value: string) => value.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

export function CustomersScreen() {
  const { customers, deletedCustomerIds, vehicles, loading, error: loadError, retry } = useData();
  const [selected, setSelected] = useState(''), [search, setSearch] = useState('');
  const [modal, setModal] = useState<'customer' | 'vehicle' | 'access' | 'removeAccess' | 'deleteCustomer' | 'deleteVehicle' | null>(null);
  const [name, setName] = useState(''), [phone, setPhone] = useState('');
  const [plate, setPlate] = useState(''), [model, setModel] = useState(''), [editingVehicle, setEditingVehicle] = useState(false);
  const [uid, setUid] = useState(''), [accountSearch, setAccountSearch] = useState('');
  const [requests, setRequests] = useState<ClientAccessRequest[]>([]), [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState(''), [requestsAttempt, setRequestsAttempt] = useState(0);
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({}), [profilesLoading, setProfilesLoading] = useState(true), [profilesError, setProfilesError] = useState('');
  const [error, setError] = useState(''), [success, setSuccess] = useState(''), [busy, setBusy] = useState(false);
  const customerId = useRef(''), saving = useRef(false);

  useEffect(() => {
    setRequestsLoading(true); setRequestsError(''); setProfilesLoading(true); setProfilesError('');
    const stopRequests = onSnapshot(collection(firebase().db, 'accessRequests'), snapshot => {
      setRequests(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as ClientAccessRequest));
      setRequestsLoading(false); setRequestsError('');
    }, e => { setRequests([]); setRequestsLoading(false); setRequestsError(errorMessage(e)); });
    const stopProfiles = onSnapshot(collection(firebase().db, 'users'), snapshot => {
      setProfiles(Object.fromEntries(snapshot.docs.map(item => [item.id, item.data() as UserProfile])));
      setProfilesLoading(false); setProfilesError('');
    }, e => { setProfiles({}); setProfilesLoading(false); setProfilesError(errorMessage(e)); });
    return () => { stopRequests(); stopProfiles(); };
  }, [requestsAttempt]);

  const current = customers.find(customer => customer.id === selected);
  const currentVehicles = vehicles.filter(vehicle => vehicle.customerId === selected).sort((a, b) => a.plate.localeCompare(b.plate));
  const linkedAccounts = requests.filter(request => request.linkedCustomerId === current?.id && profiles[request.id]?.role === 'client'
    && profiles[request.id]?.customerId === current?.id && profiles[request.id]?.mustChangePassword === false
    && !profiles[request.id]?.customerDeletedAt && !profiles[request.id]?.accessRevokedAt)
    .sort((a, b) => a.email.localeCompare(b.email));
  const accountsLoading = requestsLoading || profilesLoading, accountsError = requestsError || profilesError;
  const matchingCustomers = customers.filter(customer => {
    const plates = vehicles.filter(vehicle => vehicle.customerId === customer.id).map(vehicle => vehicle.plate).join(' ');
    const query = search.trim().toLowerCase();
    const digits = query.replace(/\D/g, '');
    return `${customer.name} ${customer.phone} ${plates}`.toLowerCase().includes(query)
      || (!!digits && /^[\d\s()+.-]+$/.test(query) && customer.phone.includes(digits));
  }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const pendingAccounts = requests.filter(request => {
    const profile = profiles[request.id];
    const available = !request.linkedCustomerId ? !profile : (deletedCustomerIds.includes(request.linkedCustomerId) || !!profile?.accessRevokedAt)
      && (!profile || (profile.role === 'client' && profile.mustChangePassword === false && profile.customerId === request.linkedCustomerId));
    return available && request.email.toLowerCase().includes(accountSearch.trim().toLowerCase());
  })
    .sort((a, b) => a.email.localeCompare(b.email));
  const chosenAccount = pendingAccounts.find(account => account.id === uid);
  const removingAccount = requests.find(account => account.id === uid);

  function openCustomer(customer?: Customer) {
    if (saving.current) return;
    customerId.current = customer?.id || doc(collection(firebase().db, 'customers')).id;
    setName(customer?.name || ''); setPhone(customer?.phone || '');
    setError(''); setSuccess(''); setModal('customer');
  }
  function openVehicle(vehicle?: Vehicle) {
    if (saving.current) return;
    setPlate(vehicle?.plate || ''); setModel(vehicle?.model || ''); setEditingVehicle(!!vehicle);
    setError(''); setSuccess(''); setModal('vehicle');
  }
  function openDelete(vehicle?: Vehicle) {
    if (saving.current || !current) return;
    setError(''); setSuccess('');
    if (vehicle) { setPlate(vehicle.plate); setModel(vehicle.model); setModal('deleteVehicle'); }
    else { setName(current.name); setModal('deleteCustomer'); }
  }
  function openRemoveAccess(account: ClientAccessRequest) {
    if (saving.current || !current) return;
    setUid(account.id); setError(''); setSuccess(''); setModal('removeAccess');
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
      } else if (modal === 'removeAccess') {
        await unlinkCustomerAccount({ customerId: selected, uid }); setSuccess('Acesso removido.');
      } else if (modal === 'deleteCustomer') {
        await deleteCustomer(selected); setSelected(''); setSuccess('Cliente excluído.');
      } else if (modal === 'deleteVehicle') {
        await deleteVehicle(plate); setSuccess('Veículo excluído.');
      }
      setModal(null);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); saving.current = false; }
  }

  return <Screen>
    {current ? <>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar para clientes" disabled={busy} onPress={() => { setSelected(''); setSuccess(''); }} style={[shared.row, styles.back]}><Icon name="arrow-back-outline" /><Text style={shared.label}>Voltar para clientes</Text></Pressable>
      <View style={shared.between}><View style={styles.grow}><PageHeading title={current.name} subtitle={phoneLabel(current.phone)} /></View><Pressable accessibilityRole="button" accessibilityLabel="Editar cliente" disabled={busy} onPress={() => openCustomer(current)} style={styles.edit}><Icon name="create-outline" /></Pressable></View>
      <Notice text={loadError} />{loadError && <Button title="Tentar novamente" onPress={retry} />}
      <Notice text={success} success />
      <View style={shared.card}>
        <Text style={shared.heading}>Veículos</Text>
        {!currentVehicles.length && <Text style={shared.muted}>Adicione o primeiro veículo deste cliente.</Text>}
        {currentVehicles.map(vehicle => <View key={vehicle.id} style={styles.vehicleRow}>
          <Icon name="car-outline" /><View style={styles.grow}><Text style={shared.label}>{vehicle.plate}</Text><Text style={shared.muted}>{vehicle.model}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Editar veículo ${vehicle.plate}`} disabled={busy} onPress={() => openVehicle(vehicle)} style={{ padding: 12 }}><Icon name="create-outline" /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Excluir veículo ${vehicle.plate}`} disabled={busy} onPress={() => openDelete(vehicle)} style={{ padding: 12 }}><Icon name="trash-outline" color={colors.red} /></Pressable>
        </View>)}
        <Button title="Adicionar veículo" icon="add-outline" variant="secondary" disabled={busy} onPress={() => openVehicle()} />
      </View>
      <View style={shared.card}>
        <View style={shared.row}><Icon name={linkedAccounts.length ? 'checkmark-circle-outline' : 'person-circle-outline'} color={linkedAccounts.length ? colors.green : colors.muted} /><Text style={shared.heading}>Acesso ao aplicativo</Text></View>
        {accountsLoading ? <Loading label="Carregando acessos…" /> : accountsError ? <Notice text={accountsError} /> : linkedAccounts.length ? <>
          <Text style={styles.accessReady}>{linkedAccounts.length === 1 ? 'Acesso vinculado' : `${linkedAccounts.length} acessos vinculados`}</Text>
          {linkedAccounts.map(account => <View key={account.id} style={shared.between}>
            <Text selectable style={[shared.body, styles.grow]}>{account.email}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remover acesso de ${account.email}`} disabled={busy} onPress={() => openRemoveAccess(account)} style={({ pressed }) => [styles.removeAccess, pressed && styles.pressed]}>
              <Icon name="trash-outline" color={colors.red} size={18} /><Text style={styles.removeText}>Remover</Text>
            </Pressable>
          </View>)}
        </> : <Text style={shared.muted}>Vincule uma conta para acompanhar os veículos deste cliente.</Text>}
        <Button title={linkedAccounts.length ? 'Adicionar acesso' : 'Vincular acesso'} variant="secondary" disabled={busy} onPress={() => { setUid(''); setAccountSearch(''); setError(''); setSuccess(''); setModal('access'); }} />
      </View>
      <Button title="Excluir cliente" icon="trash-outline" variant="danger" disabled={busy} onPress={() => openDelete()} />
    </> : <>
      <PageHeading title="Clientes" subtitle="Encontre um cliente ou cadastre um novo." />
      <Button title="Novo cliente" icon="person-add-outline" disabled={busy} onPress={() => openCustomer()} />
      <Field label="Buscar cliente" placeholder="Nome, telefone ou placa" value={search} onChangeText={setSearch} autoCorrect={false} />
      <Notice text={loadError} />{loadError && <Button title="Tentar novamente" onPress={retry} />}
      <Notice text={success} success />
      {loading ? <Loading /> : !customers.length ? <EmptyState icon="people-outline" title="Nenhum cliente cadastrado" description="Toque em Novo cliente para começar." /> : !matchingCustomers.length ? <EmptyState icon="search-outline" title="Nenhum cliente encontrado" description="Tente outro nome, telefone ou placa." /> : <View style={styles.list}>
        {matchingCustomers.map(customer => {
          const count = vehicles.filter(vehicle => vehicle.customerId === customer.id).length;
          return <Pressable key={customer.id} accessibilityRole="button" accessibilityLabel={`Abrir cliente ${customer.name}`} accessibilityHint="Ver cadastro, veículos e acesso" disabled={busy} onPress={() => { setSelected(customer.id); setSuccess(''); }}
            style={({ pressed }) => [styles.customerRow, pressed && styles.pressed]}>
            <View style={styles.grow}><Text style={shared.heading}>{customer.name}</Text><Text style={shared.muted}>{phoneLabel(customer.phone)}</Text><Text style={shared.muted}>{count} {count === 1 ? 'veículo' : 'veículos'}</Text></View>
            <Icon name="chevron-forward" color={colors.muted} />
          </Pressable>;
        })}
      </View>}
    </>}

    <FormModal visible={modal === 'removeAccess'} title="Remover acesso" busy={busy} onClose={closeModal}>
      <Text style={shared.body}>Remover o acesso de {removingAccount?.email}?</Text>
      <Text style={shared.muted}>Somente esta conta perderá o acesso aos veículos e serviços deste cliente. O cadastro, o histórico e os outros acessos serão preservados. A conta poderá ser vinculada novamente com a mesma senha.</Text>
      <Notice text={error} />
      <Button title="Cancelar" variant="secondary" disabled={busy} onPress={closeModal} />
      <Button title="Confirmar remoção" variant="danger" busy={busy} disabled={!removingAccount} onPress={submit} />
    </FormModal>
    <FormModal visible={modal === 'deleteCustomer' || modal === 'deleteVehicle'} title={modal === 'deleteCustomer' ? 'Excluir cliente' : 'Excluir veículo'} busy={busy} onClose={closeModal}>
      <Text style={shared.body}>{modal === 'deleteCustomer' ? `Excluir o cadastro de ${name}?` : `Excluir o veículo ${plate} (${model})? Esta ação é definitiva.`}</Text>
      <Text style={shared.muted}>{modal === 'deleteCustomer' ? 'O cliente, seus veículos e suas ordens sairão das listas, e o acesso ao portal será suspenso. Os dados, a conta e o histórico financeiro ficam preservados.' : 'Veículos com ordens de serviço ou vínculos do formato anterior são preservados. A conta e o cadastro do cliente continuam disponíveis.'}</Text>
      <Notice text={error} />
      <Button title="Cancelar" variant="secondary" disabled={busy} onPress={closeModal} />
      <Button title="Confirmar exclusão" variant="danger" busy={busy} onPress={submit} />
    </FormModal>
    <FormModal visible={modal === 'customer' || modal === 'vehicle' || modal === 'access'} title={modal === 'customer' ? (current ? 'Editar cliente' : 'Novo cliente') : modal === 'vehicle' ? (editingVehicle ? 'Editar veículo' : 'Adicionar veículo') : 'Vincular acesso'} busy={busy} onClose={closeModal}>
      {modal === 'customer' && <>
        <Field label="Nome do cliente" placeholder="Nome completo" value={name} onChangeText={setName} maxLength={160} editable={!busy} autoCapitalize="words" />
        <Field label="Telefone com DDD" placeholder="Ex.: 51999999999" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={18} editable={!busy} />
      </>}
      {modal === 'vehicle' && <>
        <Field label="Placa" placeholder="ABC1D23" value={plate} onChangeText={value => setPlate(normalizePlate(value))} autoCapitalize="characters" editable={!busy && !editingVehicle} hint={editingVehicle ? 'A placa identifica o veículo e permanece a mesma.' : undefined} />
        <Field label="Modelo do veículo" placeholder="Ex.: Onix 2020" value={model} onChangeText={setModel} maxLength={160} editable={!busy} />
      </>}
      {modal === 'access' && <>
        <Text style={shared.muted}>Você pode vincular vários e-mails ao mesmo cliente. Cada pessoa deve criar sua conta no app. Uma conta liberada pela remoção do acesso ou exclusão do cliente anterior pode ser reutilizada com a mesma senha. Confirme a identidade antes de liberar o acesso.</Text>
        <Field label="Buscar conta por e-mail" placeholder="E-mail do cliente" value={accountSearch} onChangeText={value => { setAccountSearch(value); setUid(''); }} autoCapitalize="none" keyboardType="email-address" autoCorrect={false} editable={!busy} />
        {accountsLoading ? <Loading label="Buscando contas…" /> : accountsError ? <><Notice text={accountsError} /><Button title="Buscar contas novamente" variant="secondary" onPress={() => setRequestsAttempt(value => value + 1)} /></> : pendingAccounts.length ? pendingAccounts.map(account => <Pressable key={account.id} accessibilityRole="button" accessibilityLabel={`Selecionar conta ${account.email}`} accessibilityState={{ selected: uid === account.id, disabled: busy }} disabled={busy} onPress={() => setUid(account.id)}
          style={({ pressed }) => [styles.accountRow, uid === account.id && styles.selectedAccount, pressed && styles.pressed]}>
          <View style={styles.grow}><Text style={shared.body}>{account.email}</Text>{profiles[account.id]?.accessRevokedAt ? <Text style={shared.muted}>Disponível após remoção do acesso.</Text> : account.linkedCustomerId && deletedCustomerIds.includes(account.linkedCustomerId) && <Text style={shared.muted}>Disponível após exclusão do cliente anterior.</Text>}</View><Icon name={uid === account.id ? 'radio-button-on' : 'radio-button-off'} />
        </Pressable>) : <Text style={shared.muted}>{accountSearch ? 'Nenhuma conta disponível com esse e-mail.' : 'Nenhuma conta aguardando vínculo. Peça ao cliente para criar uma conta no aplicativo.'}</Text>}
      </>}
      <Notice text={error} />
      <Button title={modal === 'customer' ? 'Salvar cliente' : modal === 'vehicle' ? 'Salvar veículo' : 'Liberar acesso'} busy={busy} disabled={modal === 'access' && (!chosenAccount || accountsLoading || !!accountsError)} onPress={submit} />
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
  removeAccess: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8 },
  removeText: { color: colors.red, fontWeight: '600' },
  pressed: { backgroundColor: colors.pale },
});

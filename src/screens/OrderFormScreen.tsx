import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Timestamp } from 'firebase/firestore';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { Button, EmptyState, Field, FormModal, Icon, Loading, Notice, PageHeading, Screen } from '../components/ui';
import { DateField } from '../components/DateField';
import { shared } from '../theme';
import { localDay, money, normalizePlate, parseMoney, requireText, validateDates } from '../utils/domain';
import { errorMessage } from '../utils/errors';
import { saveOrder, newOrderId } from '../services/orders';
import type { RootStackParams } from '../navigation/types';

const searchText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function OrderFormScreen({ navigation, route }: NativeStackScreenProps<RootStackParams, 'NovaOrdem'>) {
  const { user } = useAuth();
  const { orders, vehicles, customers, loading, error: loadError, retry } = useData();
  const existing = orders.find(o => o.id === route.params?.id);
  const [vehicle, setVehicle] = useState(existing?.vehicle || ''), [plate, setPlate] = useState(existing?.plate || ''), [description, setDescription] = useState(existing?.description || '');
  const linkedVehicle = vehicles.find(v => v.plate === normalizePlate(plate));
  const customer = customers.find(c => c.id === linkedVehicle?.customerId);
  const customerName = customer?.name || '', phone = customer?.phone || '';
  const [publicNotes, setPublicNotes] = useState(existing?.publicNotes || ''), [internalNotes, setInternalNotes] = useState(existing?.internalNotes || '');
  const [entryDate, setEntryDate] = useState(existing?.entryDate.toDate() || localDay(new Date()));
  const [deliveryDate, setDeliveryDate] = useState(existing?.deliveryDate?.toDate() || localDay(new Date(Date.now() + 7 * 86400000)));
  const [hasEstimate, setHasEstimate] = useState(!!existing?.deliveryDate);
  const [labor, setLabor] = useState(existing ? (existing.laborCents / 100).toFixed(2).replace('.', ',') : '0,00'), [parts, setParts] = useState(existing ? (existing.partsCents / 100).toFixed(2).replace('.', ',') : '0,00');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false), [search, setSearch] = useState('');
  const id = useRef<string | null>(null), saving = useRef(false);
  const available = vehicles.flatMap(item => {
    const owner = customers.find(value => value.id === item.customerId);
    return owner ? [{ vehicle: item, customer: owner }] : [];
  });
  const query = searchText(search), plateQuery = normalizePlate(search);
  const matches = available.filter(item => searchText(`${item.customer.name} ${item.vehicle.model} ${item.vehicle.plate}`).includes(query)
    || item.vehicle.plate.includes(plateQuery))
    .sort((a, b) => a.customer.name.localeCompare(b.customer.name, 'pt-BR') || a.vehicle.plate.localeCompare(b.vehicle.plate));
  function selectPlate(value: string) {
    const normalized = normalizePlate(value), found = vehicles.find(item => item.plate === normalized);
    setPlate(normalized); setError('');
    if (found) setVehicle(found.model);
  }
  let total = 'Preencha os valores';
  try { total = money(parseMoney(labor) + parseMoney(parts)); } catch { /* O formulário mostrará o erro ao salvar. */ }
  async function submit() {
    if (!user || saving.current) return;
    setError('');
    try {
      if (!customer || !linkedVehicle) throw new Error('Cadastre o cliente e o veículo na aba Clientes antes de salvar a ordem.');
      const digits = phone.replace(/\D/g, '');
      if (!/^\d{10,11}$/.test(digits)) throw new Error('Informe o telefone com DDD, com 10 ou 11 dígitos.');
      validateDates(entryDate, hasEstimate ? deliveryDate : entryDate);
      const input = { customerId: customer.id, vehicleId: linkedVehicle.id, publicNotes: publicNotes.trim(), internalNotes: internalNotes.trim(), customerName: requireText(customerName, 'Nome do cliente'), phone: digits,
        vehicle: requireText(vehicle, 'Veículo'), plate: normalizePlate(plate), description: requireText(description, 'Serviço', 5, 2000),
        entryDate: Timestamp.fromDate(entryDate), deliveryDate: hasEstimate ? Timestamp.fromDate(deliveryDate) : null, laborCents: parseMoney(labor), partsCents: parseMoney(parts) };
      saving.current = true; setBusy(true); id.current ??= existing?.id || newOrderId(user.uid);
      await saveOrder(user.uid, input, id.current, !!existing);
      navigation.replace('Detalhes', { id: id.current });
    } catch (e) { setError(errorMessage(e)); } finally { saving.current = false; setBusy(false); }
  }
  return <Screen>
    <PageHeading title={existing ? 'Editar atendimento' : 'Novo atendimento'} subtitle={existing ? 'Atualize as informações do atendimento.' : 'Busque pelo cliente ou veículo, ou informe a placa de um veículo cadastrado.'} />
    <View style={shared.card}><Text style={shared.heading}>Cliente e veículo</Text>
      {!existing && <Button title="Selecionar cliente e veículo" icon="search-outline" variant="secondary" disabled={busy} onPress={() => { setSearch(''); setSelecting(true); }} />}
      <Field label="Nome do cliente" value={customerName} editable={false} />
      <Field label="Telefone com DDD" value={phone} editable={false} />
      <Field label="Veículo" placeholder="Ex.: Chevrolet Onix 2020 · prata" value={vehicle} onChangeText={setVehicle} maxLength={160} editable={!busy} />
      <Field label="Placa" placeholder="ABC1D23" value={plate} onChangeText={selectPlate} autoCapitalize="characters" editable={!busy && !existing} />
    </View>
    <FormModal title="Selecionar cliente e veículo" visible={selecting} busy={busy} onClose={() => setSelecting(false)}>
      <Field label="Buscar por cliente, veículo ou placa" placeholder="Ex.: Ana, Onix ou ABC1D23" value={search} onChangeText={setSearch} autoCorrect={false} autoCapitalize="none" editable={!busy} />
      <Notice text={loadError} />
      {loadError && <Button title="Tentar novamente" variant="secondary" onPress={retry} />}
      {loading ? <Loading label="Carregando clientes e veículos…" /> : matches.length ? matches.map(item =>
        <Pressable key={item.vehicle.id} accessibilityRole="button" accessibilityLabel={`Selecionar veículo ${item.vehicle.plate} de ${item.customer.name}`} accessibilityState={{ selected: linkedVehicle?.id === item.vehicle.id, disabled: busy }} disabled={busy}
          onPress={() => { selectPlate(item.vehicle.plate); setSelecting(false); }} style={({ pressed }) => [shared.card, { opacity: pressed ? 0.7 : 1 }]}>
          <View style={shared.row}><Icon name="car-outline" /><View style={{ flex: 1, gap: 4 }}><Text style={shared.label}>{item.vehicle.plate} · {item.vehicle.model}</Text><Text style={shared.muted}>{item.customer.name}</Text></View><Icon name={linkedVehicle?.id === item.vehicle.id ? 'checkmark-circle' : 'chevron-forward'} /></View>
        </Pressable>) : <EmptyState title={available.length ? 'Nenhum veículo encontrado' : 'Nenhum veículo cadastrado'} description={available.length ? 'Tente outro nome de cliente, modelo ou placa.' : 'Cadastre o cliente e seu veículo na aba Clientes para criar uma ordem.'} />}
      <Button title="Cancelar" variant="secondary" disabled={busy} onPress={() => setSelecting(false)} />
    </FormModal>
    <View style={shared.card}><Text style={shared.heading}>Serviço e prazo</Text>
      <Field label="Descrição do serviço" placeholder="Ex.: Reparar e pintar o para-lama dianteiro esquerdo." value={description} onChangeText={setDescription} multiline maxLength={2000} editable={!busy} />
      <DateField label="Data de entrada" value={entryDate} onChange={setEntryDate} />
      <Button title={hasEstimate ? 'Remover previsão de entrega' : 'Definir previsão de entrega'} variant="secondary" disabled={busy} onPress={() => setHasEstimate(v => !v)} />
      {hasEstimate && <DateField label="Previsão de entrega" value={deliveryDate} onChange={setDeliveryDate} minimumDate={entryDate} />}
      <Field label="Observação pública" value={publicNotes} onChangeText={setPublicNotes} multiline maxLength={2000} editable={!busy} hint="Visível para o cliente." />
      <Field label="Informações internas" value={internalNotes} onChangeText={setInternalNotes} multiline maxLength={4000} editable={!busy} hint="Somente administradores podem ler este campo." />
    </View>
    <View style={shared.card}><Text style={shared.heading}>Orçamento inicial</Text>
      <Field label="Mão de obra (R$)" value={labor} onChangeText={setLabor} keyboardType="decimal-pad" editable={!busy} />
      <Field label="Peças e materiais (R$)" value={parts} onChangeText={setParts} keyboardType="decimal-pad" editable={!busy} />
      <View style={shared.between}><Text style={shared.label}>Total previsto</Text><Text style={shared.heading}>{total}</Text></View>
      <Text style={shared.muted}>O orçamento não gera uma receita. Registre o recebimento na aba Financeiro.</Text>
    </View>
    <Notice text={error} />
    <Button title="Salvar ordem de serviço" busy={busy} icon="checkmark" onPress={submit} />
  </Screen>;
}

import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { firebase } from '../config/firebase';
import { Button, EmptyState, FormModal, Icon, Loading, Notice, PageHeading, Screen } from '../components/ui';
import { shared, colors } from '../theme';
import { type ServiceOrder, type Vehicle } from '../types';
import { clientStage, dateLabel, money } from '../utils/domain';
import { errorMessage } from '../utils/errors';
import { requestClientAccess } from '../services/customers';
import { Attachments } from '../components/Attachments';
import { StatusBadge } from '../components/OrderCard';

function ClientLogoutButton({ variant = 'primary' }: { variant?: 'primary' | 'secondary' }) {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function leave() {
    if (busy) return;
    setBusy(true); setError('');
    try { await logout(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <>
    <Button title="Sair da conta" variant={variant} disabled={busy} onPress={() => { setError(''); setOpen(true); }} />
    <FormModal title="Sair da conta?" visible={open} onClose={() => setOpen(false)} busy={busy}>
      <Text style={shared.body}>Você precisará fazer login novamente para acessar sua conta.</Text>
      <Notice text={error} />
      <Button title="Confirmar saída" variant="danger" busy={busy} onPress={leave} />
      <Button title="Continuar na conta" variant="secondary" disabled={busy} onPress={() => setOpen(false)} />
    </FormModal>
  </>;
}

export function NoAccessScreen() {
  const { user, profile, error } = useAuth();
  const [failure, setFailure] = useState('');
  const [pending, setPending] = useState(true), [requested, setRequested] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setPending(true); setFailure(''); setRequested(false);
    requestClientAccess().then(() => { if (active) setRequested(true); }).catch(e => { if (active) setFailure(errorMessage(e)); }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [user?.uid, attempt]);
  return <Screen style={{ maxWidth: 640 }}>
    <PageHeading title={profile?.accessRevokedAt ? 'Acesso removido' : 'Acesso não liberado'} subtitle={profile?.accessRevokedAt ? 'O acesso deste e-mail ao cliente foi removido. O responsável pela oficina pode liberar um novo vínculo para esta conta.' : 'Apresente os dados abaixo ao responsável da oficina. Após verificar sua identidade, ele poderá vincular sua conta ao cadastro de cliente.'} />
    <View style={shared.card}><Text style={shared.label}>E-mail da conta:</Text><Text selectable style={shared.body}>{user?.email || 'Não informado'}</Text><Text style={shared.label}>UID da conta:</Text><Text selectable style={shared.body}>{user?.uid}</Text></View>
    <Notice text={failure || error} />
    {requested && <Notice success text="Solicitação registrada. O acesso será liberado aqui quando a oficina concluir o vínculo." />}
    <Button title="Tentar novamente" variant="secondary" busy={pending} onPress={() => setAttempt(value => value + 1)} />
    <ClientLogoutButton />
  </Screen>;
}
export function InitialPasswordScreen() {
  return <Screen style={{ maxWidth: 520 }}><PageHeading title="Acesso antigo precisa de revisão" subtitle="Esta conta ainda usa uma credencial inicial. Para usar uma conta com e-mail e senha pessoal, a oficina precisa verificar sua identidade e revisar o vínculo antigo em ambiente administrativo. Essa troca não é automática no aplicativo." />
    <ClientLogoutButton />
  </Screen>;
}
export function ClientScreen() {
  const { profile } = useAuth();
  const [orders, setOrders] = useState<ServiceOrder[]>([]), [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [error, setError] = useState(''), [pending, setPending] = useState(2), [attempt, setAttempt] = useState(0);
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  useEffect(() => {
    setOrders([]); setVehicles([]); setPending(2); setError(''); setOpenOrderId(null);
    if (!profile?.customerId || profile.customerDeletedAt || profile.accessRevokedAt) { setPending(0); return; }
    const subscribe = <T,>(name: string, setter: (rows: T[]) => void) => {
      let first = true;
      const ready = () => { if (first) { first = false; setPending(n => n - 1); } };
      return onSnapshot(query(collection(firebase().db, name), where('customerId', '==', profile.customerId)), snapshot => {
        setter(snapshot.docs.filter(d => !d.data().deletedAt).map(d => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }) as T)); ready();
      }, e => { setter([]); setError(errorMessage(e)); ready(); });
    };
    const stops = [subscribe('serviceOrders', setOrders), subscribe('customerVehicles', setVehicles)];
    return () => stops.forEach(stop => stop());
  }, [profile?.customerId, profile?.customerDeletedAt, profile?.accessRevokedAt, attempt]);
  if (profile?.accessRevokedAt) return <NoAccessScreen />;
  if (profile?.customerDeletedAt) return <Screen style={{ maxWidth: 640 }}>
    <PageHeading title="Cadastro excluído" subtitle="A oficina excluiu seu cadastro. O acesso aos veículos e serviços foi suspenso. Entre em contato com o responsável se precisar recuperar o acesso." />
    <Notice text={error} />
    <ClientLogoutButton />
  </Screen>;
  return <Screen><View style={shared.between}><Icon name="car-sport-outline" size={40} /><ClientLogoutButton variant="secondary" /></View>
    <PageHeading title="Meus veículos" subtitle="Acompanhe os serviços e as informações publicadas pela oficina." />
    <Notice text={error} />{error && <Button title="Tentar novamente" onPress={() => setAttempt(n => n + 1)} />}
    {pending > 0 ? <Loading /> : !error && <>
      {vehicles.map(v => <View key={v.id} style={shared.card}><Text style={shared.heading}>{v.plate}</Text><Text style={shared.body}>{v.model}</Text></View>)}
      {!orders.length && <EmptyState title="Nenhum serviço em andamento" description="As ordens dos seus veículos aparecerão aqui quando a oficina iniciar um atendimento." />}
      {[...orders].sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()).map(order => {
        const open = openOrderId === order.id, visibleStatus = clientStage(order.status);
        return <View key={order.id} style={[shared.card, { borderLeftWidth: 4, borderLeftColor: order.status === 'Entregue' ? colors.green : colors.blue }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${open ? 'Fechar' : 'Abrir'} ordem ${order.plate}`} accessibilityState={{ expanded: open }} onPress={() => setOpenOrderId(open ? null : order.id)} style={({ pressed }) => ({ gap: 14, opacity: pressed ? 0.7 : 1 })}>
          <View style={shared.between}><Text selectable style={shared.muted}>OS #{order.id.slice(-6).toUpperCase()}</Text><StatusBadge status={visibleStatus} /></View>
          <View style={shared.between}><View style={{ flex: 1, gap: 4 }}><Text style={shared.heading}>{order.vehicle}</Text><Text style={shared.muted}>{order.plate}</Text></View><Icon name={open ? 'chevron-up' : 'chevron-forward'} size={20} /></View>
          <View style={[shared.between, { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }]}><Text style={shared.muted}>{order.deliveryDate ? `Entrega · ${dateLabel(order.deliveryDate.toDate())}` : 'Sem previsão de entrega'}</Text></View>
        </Pressable>
        {open && <View style={{ gap: 14, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14 }}>
        <Text style={shared.muted}>Entrada: {dateLabel(order.entryDate.toDate())}</Text>
        <View style={{ backgroundColor: colors.pale, padding: 14, borderRadius: 10, gap: 5 }}><Text style={shared.label}>Etapa atual</Text><Text style={shared.body}>{visibleStatus}</Text></View>
        <View style={{ gap: 8 }}><View style={shared.between}><Text style={shared.muted}>Valor do serviço</Text><Text style={shared.label}>{money(order.totalCents || 0)}</Text></View><View style={shared.between}><Text style={shared.muted}>Valor pago</Text><Text style={shared.body}>{money(order.paidCents || 0)}</Text></View><View style={shared.between}><Text style={shared.label}>Saldo restante</Text><Text style={shared.heading}>{money(Math.max(0, (order.totalCents || 0) - (order.paidCents || 0)))}</Text></View></View>
        {!!order.publicNotes && <><Text style={shared.label}>Observações da oficina</Text><Text style={shared.body}>{order.publicNotes}</Text></>}
        <Text style={shared.label}>Histórico de atualizações</Text>
        {order.history.length ? order.history.map((event, index) => <Text key={index} style={shared.muted}>{dateLabel(event.occurredAt.toDate())} · {clientStage(event.stage)}{'\n'}{event.note}</Text>) : <Text style={shared.muted}>Veículo recebido pela oficina.</Text>}
        <Attachments orderId={order.id} ownerUid={order.createdBy} />
        </View>}
      </View>;
      })}
    </>}
  </Screen>;
}

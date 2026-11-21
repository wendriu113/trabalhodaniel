import { useState } from 'react';
import { Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../contexts/AuthContext';
import { Button, Field, Icon, Notice, Screen } from '../components/ui';
import { colors, shared } from '../theme';
import { errorMessage } from '../utils/errors';
import { validEmail } from '../utils/domain';
import type { RootStackParams } from '../navigation/types';

export function LoginScreen({ navigation }: NativeStackScreenProps<RootStackParams, 'Login'>) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setError('');
    if (!validEmail(email) || !password) { setError('Informe um e-mail válido e sua senha.'); return; }
    setBusy(true);
    try { await login(email, password); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <Screen style={{ maxWidth: 520, paddingTop: 30 }}>
    <View style={{ backgroundColor: colors.navy, padding: 28, borderRadius: 22, gap: 18 }}>
      <View style={shared.row}><View style={{ backgroundColor: '#FFFFFF', padding: 12, borderRadius: 14 }}><Icon name="build-outline" size={27} color={colors.navy} /></View><Text style={{ fontSize: 42, color: '#FFFFFF', fontWeight: '900', letterSpacing: -2 }}>SGO</Text></View>
      <Text style={{ fontSize: 28, fontWeight: '700', color: '#FFFFFF', lineHeight: 34 }}>{'Sua oficina,\ncom tudo no lugar.'}</Text>
      <Text style={{ color: '#D4E6FA', fontSize: 15, lineHeight: 23 }}>Do primeiro atendimento à entrega do veículo. Organize os serviços e acompanhe cada reparo.</Text>
      <View style={{ height: 5, flexDirection: 'row', gap: 5 }}>{[1, 2, 3, 4, 5, 6].map(i => <View key={i} style={{ flex: 1, backgroundColor: i < 4 ? '#90BCEB' : '#38608A', borderRadius: 3 }} />)}</View>
    </View>
    <View style={{ gap: 8 }}><Text accessibilityRole="header" style={shared.title}>Entre na sua conta</Text><Text style={shared.muted}>Entre com seu e-mail e senha para acessar a oficina ou acompanhar seu veículo.</Text></View>
    <Notice text={error} />
    <Field label="E-mail" placeholder="voce@exemplo.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} editable={!busy} />
    <Field label="Senha" placeholder="Sua senha" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} autoComplete="current-password" editable={!busy} onSubmitEditing={submit} />
    <Button title={showPassword ? 'Ocultar senha' : 'Mostrar senha'} variant="secondary" disabled={busy} onPress={() => setShowPassword(s => !s)} />
    <Button title="Entrar" icon="arrow-forward-outline" onPress={submit} busy={busy} />
    <Button title="Criar conta" variant="secondary" onPress={() => navigation.navigate('Cadastro')} disabled={busy} />
    <Text style={[shared.muted, { textAlign: 'center', fontSize: 12 }]}>Sistema de Gestão para Oficina de Chapeamento e Pintura</Text>
  </Screen>;
}

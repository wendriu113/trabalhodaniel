import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../contexts/AuthContext';
import { Button, Field, Notice, PageHeading, Screen } from '../components/ui';
import type { RootStackParams } from '../navigation/types';
import { validEmail } from '../utils/domain';
import { errorMessage } from '../utils/errors';

export function RegisterScreen({ navigation }: NativeStackScreenProps<RootStackParams, 'Cadastro'>) {
  const { register } = useAuth();
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit() {
    setError('');
    if (!validEmail(email)) { setError('Informe um e-mail válido.'); return; }
    if (password.length < 12 || password.length > 128 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) { setError('A senha deve ter de 12 a 128 caracteres, com letras e números.'); return; }
    if (password !== confirmation) { setError('As senhas não coincidem.'); return; }
    setBusy(true);
    try { await register(email, password); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return <Screen style={{ maxWidth: 520 }}>
    <PageHeading title="Crie sua conta" subtitle="Depois do cadastro, a oficina verificará sua identidade e vinculará a conta ao seu cadastro de cliente." />
    <Notice text={error} />
    <Field label="E-mail" placeholder="voce@exemplo.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} editable={!busy} />
    <Field label="Senha" hint="De 12 a 128 caracteres, com letras e números." value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoComplete="new-password" autoCorrect={false} maxLength={128} editable={!busy} />
    <Field label="Confirmar senha" value={confirmation} onChangeText={setConfirmation} secureTextEntry={!showPassword} autoCapitalize="none" autoComplete="new-password" autoCorrect={false} maxLength={128} editable={!busy} onSubmitEditing={submit} />
    <Button title={showPassword ? 'Ocultar senha' : 'Mostrar senha'} variant="secondary" disabled={busy} onPress={() => setShowPassword(value => !value)} />
    <Button title="Cadastrar" icon="person-add-outline" busy={busy} onPress={submit} />
    <Button title="Voltar para entrar" variant="secondary" disabled={busy} onPress={() => navigation.navigate('Login')} />
  </Screen>;
}

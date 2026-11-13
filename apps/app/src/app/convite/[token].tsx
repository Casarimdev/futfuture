import {
  INVITE_DEAD_HINTS,
  MEMBER_NAME_FIELD_HINTS,
  fieldErrors,
  inviteExpiryLabel,
  invitePath,
  isInviteToken,
  memberNameSchema,
  roleInSentence,
  teamErrorMessage,
  type InviteRole,
  type MemberNameInput,
} from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { FormMessage } from '../../auth/FormMessage';
import { Button, Text, TextField } from '../../components';
import { AuthFrame } from '../../frame/AuthFrame';
import { setPendingHref } from '../../lib/pendingHref';
import { acceptInvite, previewInvite, type InvitePreview } from '../../team/api';
import { useTheme } from '../../theme';

type InviteView =
  | { status: 'loading' }
  | { status: 'ready'; preview: InvitePreview }
  | { status: 'accepting'; preview: InvitePreview }
  | { status: 'error'; message: string; hint: string | null; network: boolean }
  | { status: 'accepted'; role: InviteRole };

const DEAD = new Set<string>(INVITE_DEAD_HINTS);

/**
 * Tela do link do convite. Fora dos guardas (abre logado ou não, com ou sem escola). Sem login:
 * criar conta ou entrar; o endereço fica só na memória (pendingHref) e a porta de entrada volta
 * para cá. Logado: prévia (escola, função, validade) e "Entrar na equipe". Depois de aceitar,
 * router.replace: o token sai do endereço e do histórico.
 */
export default function InviteRoute() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const token = typeof params.token === 'string' ? params.token : '';
  const validFormat = isInviteToken(token);
  const router = useRouter();
  const theme = useTheme();
  const { initializing, session, schoolPending, hasSchool, checkSchoolNow, signOut } = useAuth();
  const userId = session?.user.id ?? null;
  const [attempt, setAttempt] = useState(0);
  // O resultado guarda de que conta e de que tentativa é: o de outra vale como "carregando".
  const key = `${userId ?? ''}:${attempt}`;
  const [state, setState] = useState<{ key: string; view: InviteView } | null>(null);
  const view: InviteView = state?.key === key ? state.view : { status: 'loading' };
  const setView = (next: InviteView) => setState({ key, view: next });
  // Nome e apelido de quem aceita: ficam guardados se a pessoa voltar de um erro de rede.
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [nameErrors, setNameErrors] = useState<Partial<Record<keyof MemberNameInput, string>>>({});

  // Logado: busca a prévia (de novo a cada conta e a cada "Tentar de novo").
  useEffect(() => {
    if (!userId || !validFormat) return;
    let active = true;
    const fetchedFor = `${userId}:${attempt}`;
    void previewInvite(token).then((result) => {
      if (!active) return;
      setState({
        key: fetchedFor,
        view:
          result.error === null
            ? { status: 'ready', preview: result.data }
            : {
                status: 'error',
                message: result.error,
                hint: result.hint,
                network: result.network,
              },
      });
    });
    return () => {
      active = false;
    };
  }, [userId, token, validFormat, attempt]);

  // Aceitou e a escola já apareceu no app: troca o endereço (o token sai do histórico).
  const acceptedRole = view.status === 'accepted' ? view.role : null;
  useEffect(() => {
    if (acceptedRole && hasSchool) {
      router.replace(acceptedRole === 'coach' ? '/chamada' : '/inicio');
    }
  }, [acceptedRole, hasSchool, router]);

  // Abrindo o app (a abertura cobre a tela): espera a sessão e a escola.
  if (initializing || (session && schoolPending)) return null;

  function goHome() {
    router.replace(hasSchool ? '/inicio' : '/');
  }

  if (!validFormat) {
    return (
      <AuthFrame>
        <Text variant="title" accessibilityRole="header">
          Convite não encontrado
        </Text>
        <FormMessage message={teamErrorMessage({ hint: 'invite_not_found' })} tone="error" />
        <Button label="Ir para o FUTFuture" variant="secondary" onPress={goHome} />
      </AuthFrame>
    );
  }

  if (!session) {
    const remember = (href: '/criar-conta' | '/entrar') => {
      // Só na memória: depois de entrar, a porta de entrada traz de volta para cá. replace (e não
      // push): esta cópia do endereço, com o token, sai do histórico.
      setPendingHref(invitePath(token));
      router.replace(href);
    };
    return (
      <AuthFrame>
        <Text variant="title" accessibilityRole="header">
          Convite para a equipe
        </Text>
        <Text>
          Uma escolinha convidou você para a equipe no FUTFuture. Para aceitar, crie sua conta ou
          entre com a que você já tem. Depois disso, o convite continua daqui.
        </Text>
        <Button label="Criar conta" onPress={() => remember('/criar-conta')} />
        <Button label="Já tenho conta" variant="secondary" onPress={() => remember('/entrar')} />
      </AuthFrame>
    );
  }

  if (view.status === 'loading' || view.status === 'accepted') {
    return (
      <AuthFrame>
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando o convite" />
      </AuthFrame>
    );
  }

  if (view.status === 'error') {
    const otherSchool = view.hint === 'member_of_other_school';
    return (
      <AuthFrame>
        <Text variant="title" accessibilityRole="header">
          {view.hint === 'already_member'
            ? 'Você já está na equipe'
            : 'Não deu para usar este convite'}
        </Text>
        <FormMessage message={view.message} tone="error" />
        {view.network || (view.hint !== null && !DEAD.has(view.hint)) ? (
          <Button label="Tentar de novo" onPress={() => setAttempt((current) => current + 1)} />
        ) : null}
        {otherSchool ? (
          <Button label="Sair e usar outra conta" onPress={() => void signOut()} />
        ) : null}
        <Button
          label={hasSchool ? 'Ir para o início' : 'Ir para o FUTFuture'}
          variant="secondary"
          onPress={goHome}
        />
      </AuthFrame>
    );
  }

  const { preview } = view;
  const email = session.user.email;
  return (
    <AuthFrame>
      <Text variant="title" accessibilityRole="header">
        Entrar na equipe
      </Text>
      <Text>
        A {preview.schoolName} convidou você para a equipe no FUTFuture, na função de{' '}
        {roleInSentence(preview.role)}.
      </Text>
      <Text variant="caption" color="inkMuted">
        {`O convite vale até ${inviteExpiryLabel(preview.expiresAt)}.`}
        {email ? ` Você vai entrar com ${email}.` : ''}
      </Text>
      <TextField
        label="Nome completo"
        value={fullName}
        onChangeText={setFullName}
        error={nameErrors.fullName}
        hint="Nome e sobrenome."
        autoCapitalize="words"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="name"
        textContentType="name"
      />
      <TextField
        label="Apelido (opcional)"
        value={nickname}
        onChangeText={setNickname}
        error={nameErrors.nickname}
        hint="Como você aparece para a equipe. Ex.: Prof. Léo"
        autoCapitalize="words"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        textContentType="nickname"
      />
      <Button
        label="Entrar na equipe"
        loading={view.status === 'accepting'}
        onPress={async () => {
          const parsed = memberNameSchema.safeParse({ fullName, nickname });
          if (!parsed.success) {
            setNameErrors(fieldErrors<keyof MemberNameInput>(parsed.error));
            return;
          }
          setNameErrors({});
          setView({ status: 'accepting', preview });
          const result = await acceptInvite(token, parsed.data);
          // O banco confere o nome com as mesmas regras; se recusar, o erro vai no campo.
          const nameField =
            result.error !== null && result.hint ? MEMBER_NAME_FIELD_HINTS[result.hint] : undefined;
          if (result.error !== null && nameField) {
            setNameErrors({ [nameField]: result.error });
            setView({ status: 'ready', preview });
            return;
          }
          if (result.error !== null) {
            setView({
              status: 'error',
              message: result.error,
              hint: result.hint,
              network: result.network,
            });
            return;
          }
          setView({ status: 'accepted', role: result.data.role });
          try {
            // A escola nova entra no app; o efeito acima troca o endereço quando ela aparecer.
            await checkSchoolNow();
          } catch {
            // Aceitou, mas a conferência falhou (internet): a porta de entrada confere de novo.
            router.replace('/');
          }
        }}
      />
      <Button label="Usar outra conta" variant="secondary" onPress={() => void signOut()} />
    </AuthFrame>
  );
}

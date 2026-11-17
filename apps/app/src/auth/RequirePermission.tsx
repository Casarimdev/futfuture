import type { RolePermissions } from '@futfuture/shared';
import { useRouter, type Href } from 'expo-router';
import { Lock } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Button, EmptyState, FrameHeader, Screen } from '../components';
import { usePermissions } from './usePermissions';

interface RequirePermissionProps {
  permission: keyof RolePermissions;
  /** Título da tela, igual ao da tela de verdade ("Novo aluno"). */
  title: string;
  /** O que a pessoa tentou fazer, no infinitivo ("cadastrar alunos"). */
  action: string;
  /** Para onde o voltar e o botão levam ("/alunos"). */
  fallbackHref: Href;
  /** Nome da tela de destino, no botão ("Voltar para Alunos"). */
  fallbackLabel: string;
  children: ReactNode;
}

/**
 * Rota que o papel não pode usar (ex.: o coach abrindo /alunos/novo por link direto): diz o
 * porquê e leva de volta. A tela de verdade nem monta (não lê nada do banco). Quem decide de
 * verdade é o RLS; isto só evita um formulário que o banco recusaria.
 */
export function RequirePermission({
  permission,
  title,
  action,
  fallbackHref,
  fallbackLabel,
  children,
}: RequirePermissionProps) {
  const permissions = usePermissions();
  const router = useRouter();
  if (permissions[permission]) return <>{children}</>;
  return (
    <Screen top={<FrameHeader title={title} fallbackHref={fallbackHref} />}>
      <EmptyState
        Icon={Lock}
        testID="not-allowed"
        message={`${permission === 'manageTeam' || permission === 'editSchool' ? 'Só o dono da escola' : 'Só o dono ou um administrador da escola'} pode ${action}. Se precisar, fale com o dono.`}
      >
        <Button
          label={`Voltar para ${fallbackLabel}`}
          variant="secondary"
          onPress={() => router.replace(fallbackHref)}
        />
      </EmptyState>
    </Screen>
  );
}

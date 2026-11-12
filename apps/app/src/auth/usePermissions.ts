import { rolePermissions, type RolePermissions } from '@futfuture/shared';
import { useAuth } from './AuthProvider';

/**
 * O que o papel do usuário pode fazer, para esconder botões e telas. Sem escola, nada. Quem
 * decide de verdade é o RLS.
 */
export function usePermissions(): RolePermissions {
  const { school } = useAuth();
  return rolePermissions(school?.role ?? 'coach');
}

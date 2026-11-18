import type { RolePermissions } from '@futfuture/shared';
import type { Href } from 'expo-router';
import {
  CalendarCheck,
  House,
  Layers,
  Megaphone,
  Settings,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';

export interface NavItem {
  label: string;
  Icon: LucideIcon;
  /** Sem `href`: ainda não existe; aparece desabilitado com "Em breve". */
  href?: Href & string;
  /** Só aparece para quem tem esta permissão (ex.: o coach não vê o Financeiro). */
  requires?: keyof RolePermissions;
  /**
   * `false`: fica só no menu lateral da web, fora da barra inferior do celular (a Equipe, que no
   * celular fica no fim do Início, junto de "Meus dados"). A barra tem no máximo 5 itens.
   */
  bottomNav?: boolean;
}

/** Menu lateral da web, na ordem do desenho. */
export const SIDEBAR_ITEMS: readonly NavItem[] = [
  { label: 'Início', Icon: House, href: '/inicio' },
  { label: 'Chamada', Icon: CalendarCheck, href: '/chamada' },
  { label: 'Turmas', Icon: Layers, href: '/turmas' },
  { label: 'Alunos', Icon: Users, href: '/alunos' },
  { label: 'Financeiro', Icon: Wallet, href: '/financeiro', requires: 'viewFinance' },
  // Fora da barra do celular (já tem 5 itens): lá, o botão fica no fim do Início.
  { label: 'Comunicados', Icon: Megaphone, href: '/comunicados', bottomNav: false },
  { label: 'Equipe', Icon: UserCog, href: '/equipe', requires: 'manageTeam', bottomNav: false },
  // Cor e escudo da página dos pais (tarefa 17). No celular, no fim do Início.
  {
    label: 'Configurações',
    Icon: Settings,
    href: '/configuracoes',
    requires: 'editSchool',
    bottomNav: false,
  },
];

/** Itens do menu lateral que o papel do usuário vê. */
export function sidebarItemsFor(permissions: RolePermissions): readonly NavItem[] {
  return SIDEBAR_ITEMS.filter((item) => !item.requires || permissions[item.requires]);
}

/**
 * Barra inferior do celular: o que já existe e é de uso semanal (no máximo 5 itens: Início,
 * Chamada, Turmas, Alunos e Financeiro; a Equipe fica no fim do Início).
 */
export const BOTTOM_NAV_ITEMS = SIDEBAR_ITEMS.filter(
  (item): item is NavItem & { href: Href & string } =>
    item.href !== undefined && item.bottomNav !== false,
);

/** Itens da barra inferior que o papel do usuário vê. */
export function bottomNavItemsFor(permissions: RolePermissions) {
  return BOTTOM_NAV_ITEMS.filter((item) => !item.requires || permissions[item.requires]);
}

/** As telas raiz, onde a barra inferior aparece. Nas outras, o topo tem o voltar. */
export function isRootPath(pathname: string): boolean {
  return BOTTOM_NAV_ITEMS.some((item) => item.href === pathname);
}

/** Item ativo: o da seção da tela (ex.: `/turmas/123` → Turmas). */
export function activeHref(pathname: string): string | undefined {
  // Todos os itens com endereço (a Equipe não está na barra, mas fica marcada no menu lateral).
  return SIDEBAR_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  )?.href;
}

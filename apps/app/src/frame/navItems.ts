import type { RolePermissions } from '@futfuture/shared';
import type { Href } from 'expo-router';
import {
  CalendarCheck,
  House,
  Layers,
  Megaphone,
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
}

/** Menu lateral da web, na ordem do desenho. */
export const SIDEBAR_ITEMS: readonly NavItem[] = [
  { label: 'Início', Icon: House, href: '/inicio' },
  { label: 'Chamada', Icon: CalendarCheck, href: '/chamada' },
  { label: 'Turmas', Icon: Layers, href: '/turmas' },
  { label: 'Alunos', Icon: Users, href: '/alunos' },
  { label: 'Financeiro', Icon: Wallet, requires: 'viewFinance' },
  { label: 'Comunicados', Icon: Megaphone },
  { label: 'Equipe', Icon: UserCog, href: '/equipe', requires: 'manageTeam' },
];

/** Itens do menu lateral que o papel do usuário vê. */
export function sidebarItemsFor(permissions: RolePermissions): readonly NavItem[] {
  return SIDEBAR_ITEMS.filter((item) => !item.requires || permissions[item.requires]);
}

/** Barra inferior do celular: só o que já existe (no máximo 5 itens). */
export const BOTTOM_NAV_ITEMS = SIDEBAR_ITEMS.filter(
  (item): item is NavItem & { href: Href & string } => item.href !== undefined,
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
  return BOTTOM_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  )?.href;
}

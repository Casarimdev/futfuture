import type { Href } from 'expo-router';
import {
  CalendarCheck,
  House,
  Layers,
  Megaphone,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';

export interface NavItem {
  label: string;
  Icon: LucideIcon;
  /** Sem `href`: ainda não existe; aparece desabilitado com "Em breve". */
  href?: Href & string;
}

/** Menu lateral da web, na ordem do desenho. */
export const SIDEBAR_ITEMS: readonly NavItem[] = [
  { label: 'Início', Icon: House, href: '/inicio' },
  { label: 'Chamada', Icon: CalendarCheck, href: '/chamada' },
  { label: 'Turmas', Icon: Layers, href: '/turmas' },
  { label: 'Alunos', Icon: Users, href: '/alunos' },
  { label: 'Financeiro', Icon: Wallet },
  { label: 'Comunicados', Icon: Megaphone },
];

/** Barra inferior do celular: só o que já existe (no máximo 5 itens). */
export const BOTTOM_NAV_ITEMS = SIDEBAR_ITEMS.filter(
  (item): item is NavItem & { href: Href & string } => item.href !== undefined,
);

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

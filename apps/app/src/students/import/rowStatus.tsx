import type { PreviewRow } from '@futfuture/shared';
import {
  CircleAlert,
  CircleCheck,
  Copy,
  FileText,
  TriangleAlert,
  UserCheck,
  type LucideIcon,
} from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '../../components';
import { useTheme, type ColorName } from '../../theme';

export type RowStatusKind = PreviewRow['status'] | 'warning';

interface StatusLook {
  /** A palavra do status (sempre junto do ícone, nunca só a cor). */
  label: string;
  Icon: LucideIcon;
  color: ColorName;
}

const LOOKS: Record<RowStatusKind, StatusLook> = {
  ok: { label: 'Pronto para entrar', Icon: CircleCheck, color: 'success' },
  warning: { label: 'Pronto, com aviso', Icon: CircleAlert, color: 'warning' },
  error: { label: 'Com problema', Icon: TriangleAlert, color: 'danger' },
  already_registered: { label: 'Já cadastrado', Icon: UserCheck, color: 'inkMuted' },
  duplicate_in_file: { label: 'Repetido na planilha', Icon: Copy, color: 'inkMuted' },
  template_example: { label: 'Linha de exemplo do modelo', Icon: FileText, color: 'inkMuted' },
};

export function rowStatusKind(row: PreviewRow): RowStatusKind {
  return row.status === 'ok' && row.warnings.length > 0 ? 'warning' : row.status;
}

export function rowStatusLook(kind: RowStatusKind): StatusLook {
  return LOOKS[kind];
}

/** Ícone do status, na cor do status. A palavra vai no texto da linha. */
export function RowStatusIcon({ kind }: { kind: RowStatusKind }) {
  const theme = useTheme();
  const { Icon, color } = LOOKS[kind];
  return (
    <Icon
      testID={`row-status-${kind}`}
      color={theme.colors[color]}
      size={theme.size.icon}
      strokeWidth={theme.line.icon}
    />
  );
}

/** Contador com ícone e palavra ("12 alunos para entrar"), nunca só a cor. */
export function StatusCount({ kind, text }: { kind: RowStatusKind; text: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={text}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
    >
      <RowStatusIcon kind={kind} />
      <Text>{text}</Text>
    </View>
  );
}

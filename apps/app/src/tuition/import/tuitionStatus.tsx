import type { TuitionPreviewStatus } from '@futfuture/shared';
import {
  CircleCheck,
  Copy,
  Equal,
  FileText,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '../../components';
import { useTheme, type ColorName } from '../../theme';

interface StatusLook {
  /** A palavra do status (sempre junto do ícone, nunca só a cor). */
  label: string;
  Icon: LucideIcon;
  color: ColorName;
}

const LOOKS: Record<TuitionPreviewStatus, StatusLook> = {
  ok: { label: 'Valor novo', Icon: CircleCheck, color: 'success' },
  unchanged: { label: 'Mesmo valor', Icon: Equal, color: 'inkMuted' },
  error: { label: 'Com problema', Icon: TriangleAlert, color: 'danger' },
  duplicate_in_file: { label: 'Repetido na planilha', Icon: Copy, color: 'inkMuted' },
  template_example: { label: 'Linha de exemplo do modelo', Icon: FileText, color: 'inkMuted' },
};

export function tuitionStatusLook(status: TuitionPreviewStatus): StatusLook {
  return LOOKS[status];
}

export function TuitionStatusIcon({ status }: { status: TuitionPreviewStatus }) {
  const theme = useTheme();
  const { Icon, color } = LOOKS[status];
  return (
    <Icon
      testID={`tuition-status-${status}`}
      color={theme.colors[color]}
      size={theme.size.icon}
      strokeWidth={theme.line.icon}
    />
  );
}

/** Contador com ícone e palavra ("12 valores novos"), nunca só a cor. */
export function TuitionStatusCount({
  status,
  text,
}: {
  status: TuitionPreviewStatus;
  text: string;
}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={text}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
    >
      <TuitionStatusIcon status={status} />
      <Text>{text}</Text>
    </View>
  );
}

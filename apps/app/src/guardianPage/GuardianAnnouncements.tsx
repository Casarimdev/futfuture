import {
  GUARDIAN_PAGE_MESSAGES,
  guardianAnnouncementMeta,
  type GuardianAnnouncements,
} from '@futfuture/shared';
import { View } from 'react-native';
import { Card, Text } from '../components';
import { useTheme } from '../theme';

/**
 * Comunicados que chegaram ao responsável (tarefa 17, bloco 3), os mais novos antes: título,
 * para quem e quando, e o texto inteiro com as quebras de linha.
 */
export function GuardianAnnouncementsSection({
  announcements,
  timeZone,
  today,
}: {
  announcements: GuardianAnnouncements;
  timeZone: string;
  today: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[3] }}>
      <Text variant="heading" accessibilityRole="header">
        Comunicados
      </Text>
      {announcements.items.length === 0 ? (
        <Card hoverable={false}>
          <Text color="inkMuted">{GUARDIAN_PAGE_MESSAGES.noAnnouncements}</Text>
        </Card>
      ) : (
        announcements.items.map((item) => (
          <Card
            key={item.id}
            hoverable={false}
            style={{ gap: theme.space[2] }}
            testID={`announcement-${item.id}`}
          >
            <Text variant="bodyStrong" accessibilityRole="header">
              {item.title}
            </Text>
            <Text variant="caption" color="inkMuted">
              {guardianAnnouncementMeta(item, timeZone, today)}
            </Text>
            <Text selectable>{item.body}</Text>
          </Card>
        ))
      )}
    </View>
  );
}

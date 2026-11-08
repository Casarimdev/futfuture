import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Text } from '../components';
import { focusRing, useFocusVisible, useReducedMotion, useTheme, webTransition } from '../theme';
import { FAQ } from './content';
import { SectionTitle, Wrap, sectionSpace, useLandingLayout } from './layout';
import { Reveal } from './motion';

/** Largura da coluna das perguntas (880 no desenho, com as margens). */
const FAQ_MAX = 880;

export function Faq() {
  const theme = useTheme();
  const { narrow } = useLandingLayout();
  // A primeira pergunta começa aberta, como no desenho; abrir outra fecha a anterior.
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Wrap
      style={{
        maxWidth: FAQ_MAX,
        paddingTop: theme.space[10],
        paddingBottom: sectionSpace(theme, narrow) + theme.space[8],
        gap: theme.space[8],
      }}
    >
      <Reveal>
        <SectionTitle size="md">{FAQ.title}</SectionTitle>
      </Reveal>
      <Card
        hoverable={false}
        style={{ borderRadius: theme.radius.xl, padding: 0, gap: 0, overflow: 'hidden' }}
      >
        {FAQ.items.map((item, index) => (
          <FaqItem
            key={item.q}
            index={index}
            question={item.q}
            answer={item.a}
            open={open === index}
            last={index === FAQ.items.length - 1}
            onToggle={() => setOpen(open === index ? null : index)}
          />
        ))}
      </Card>
    </Wrap>
  );
}

function FaqItem({
  index,
  question,
  answer,
  open,
  last,
  onToggle,
}: {
  index: number;
  question: string;
  answer: string;
  open: boolean;
  last: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  const answerId = `resposta-${index}`;
  return (
    <View
      style={
        last
          ? null
          : { borderBottomWidth: theme.line.border, borderBottomColor: theme.colors.border }
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        aria-controls={open ? answerId : undefined}
        onPress={onToggle}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        testID={`faq-${index}`}
        style={[
          styles.question,
          {
            minHeight: theme.space[16],
            gap: theme.space[4],
            paddingVertical: theme.space[4] + theme.space[1] / 2,
            paddingHorizontal: theme.space[6],
            backgroundColor: hovered ? theme.colors.surface : theme.colors.surfaceRaised,
          },
          focusRing(theme, focusVisible),
          focusVisible && { outlineOffset: -theme.line.focus * 2 },
          webTransition('background-color', theme.motion.rowHover),
        ]}
      >
        <Text variant="heading" style={styles.shrink}>
          {question}
        </Text>
        <ChevronDown
          aria-hidden
          color={theme.colors.inkMuted}
          size={theme.space[5]}
          strokeWidth={theme.line.icon + 0.4}
          style={[
            { transform: [{ rotate: open ? '180deg' : '0deg' }] },
            reducedMotion ? null : webTransition('transform', theme.motion.hover),
          ]}
        />
      </Pressable>
      {open ? (
        <View nativeID={answerId} role="region" aria-label={question}>
          <Text
            color="inkMuted"
            style={{
              paddingHorizontal: theme.space[6],
              paddingBottom: theme.space[5] + theme.space[1] / 2,
            }}
          >
            {answer}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  question: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
});

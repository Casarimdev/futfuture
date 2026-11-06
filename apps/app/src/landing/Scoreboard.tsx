import { StyleSheet } from 'react-native';
import { Text } from '../components';
import { useTheme } from '../theme';
import { HOW_IT_WORKS } from './content';
import { Grid, cardPadding, useLandingLayout } from './layout';
import { Reveal } from './motion';

/** Os números do produto (30 s, 3 min, 0). */
export function Scoreboard() {
  const theme = useTheme();
  const { wide } = useLandingLayout();
  return (
    <Grid
      columns={wide ? 3 : 1}
      gap={theme.space[5]}
      items={HOW_IT_WORKS.facts.map((fact, index) => ({
        key: fact.value,
        node: (
          <Reveal
            delay={index * 80}
            style={[
              styles.fill,
              {
                borderRadius: theme.radius.xl,
                backgroundColor: theme.colors.frame,
                padding: cardPadding(theme),
                gap: theme.space[1] + theme.space[1] / 2,
              },
            ]}
          >
            <Text variant="displayFact" color="onFrame">
              {fact.value}
            </Text>
            <Text variant="body" color="onFrameMuted">
              {fact.text}
            </Text>
          </Reveal>
        ),
      }))}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});

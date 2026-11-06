import {
  Clock,
  Download,
  Mail,
  MessageCircle,
  ShieldCheck,
  UserX,
  Wifi,
  type LucideIcon,
} from 'lucide-react-native';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from '../components';
import { Logo } from '../frame/Logo';
import { useTheme, type ColorName } from '../theme';
import type { ContactAction } from './contact';
import { FOOTER, HOW_IT_WORKS, PILOT, PROBLEM, TRUST } from './content';
import {
  Eyebrow,
  Grid,
  Heading,
  SectionTitle,
  Wrap,
  cardPadding,
  sectionGap,
  sectionSpace,
  useLandingLayout,
} from './layout';
import { Reveal } from './motion';

const problemTones: Record<
  (typeof PROBLEM.items)[number]['tone'],
  { Icon: LucideIcon; color: ColorName; background: ColorName }
> = {
  danger: { Icon: MessageCircle, color: 'danger', background: 'dangerTint' },
  warning: { Icon: Clock, color: 'warning', background: 'warningTint' },
  brand: { Icon: UserX, color: 'brand', background: 'brandTint' },
};

/** Quadrado com o ícone (48 no desenho). */
function IconTile({
  Icon,
  color,
  background,
  size,
}: {
  Icon: LucideIcon;
  color: ColorName;
  background: ColorName;
  size: number;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.center,
        {
          width: size,
          height: size,
          borderRadius: theme.radius.md + theme.space[1] / 2,
          backgroundColor: theme.colors[background],
        },
      ]}
    >
      <Icon
        aria-hidden
        color={theme.colors[color]}
        size={theme.size.icon}
        strokeWidth={theme.line.icon}
      />
    </View>
  );
}

export function ProblemSection() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  return (
    <Wrap
      style={{
        paddingTop: sectionSpace(theme, narrow) + theme.space[8],
        paddingBottom: theme.space[10],
        gap: sectionGap(theme),
      }}
    >
      <Reveal style={{ gap: theme.space[4], maxWidth: theme.size.formMax + theme.space[10] }}>
        <Eyebrow>{PROBLEM.eyebrow}</Eyebrow>
        <SectionTitle>{PROBLEM.title}</SectionTitle>
      </Reveal>
      <Grid
        columns={wide ? 3 : 1}
        gap={theme.space[5]}
        items={PROBLEM.items.map((item, index) => {
          const tone = problemTones[item.tone];
          return {
            key: item.title,
            node: (
              <Reveal delay={index * 80} style={styles.fill}>
                <Card
                  style={[
                    styles.fill,
                    {
                      borderRadius: theme.radius.xl,
                      padding: cardPadding(theme),
                      gap: theme.space[3] + theme.space[1] / 2,
                    },
                  ]}
                >
                  <IconTile {...tone} size={theme.size.touch + theme.space[1]} />
                  <Heading level={3} variant="title">
                    {item.title}
                  </Heading>
                  <Text color="inkMuted">{item.text}</Text>
                </Card>
              </Reveal>
            ),
          };
        })}
      />
    </Wrap>
  );
}

export function HowItWorks() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  return (
    <Wrap style={{ paddingVertical: sectionSpace(theme, narrow), gap: sectionGap(theme) }}>
      <Reveal style={{ gap: theme.space[4], maxWidth: theme.size.formMax }}>
        <Eyebrow>{HOW_IT_WORKS.eyebrow}</Eyebrow>
        <SectionTitle>{HOW_IT_WORKS.title}</SectionTitle>
      </Reveal>
      <Grid
        columns={wide ? 3 : 1}
        gap={theme.space[5]}
        items={HOW_IT_WORKS.steps.map((step, index) => ({
          key: step.number,
          node: (
            <Reveal delay={index * 80} style={{ gap: theme.space[4] }}>
              <Text variant="displayStep" color="brand" aria-hidden>
                {step.number}
              </Text>
              <Heading
                level={3}
                variant="title"
                accessibilityLabel={`Passo ${index + 1}: ${step.title}`}
              >
                {step.title}
              </Heading>
              <Text color="inkMuted">{step.text}</Text>
            </Reveal>
          ),
        }))}
      />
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
    </Wrap>
  );
}

const trustIcons: Record<(typeof TRUST.items)[number]['icon'], LucideIcon> = {
  shield: ShieldCheck,
  download: Download,
  wifi: Wifi,
};

export function TrustSection() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  return (
    <Wrap style={{ paddingVertical: sectionSpace(theme, narrow) }}>
      <Reveal
        style={{
          borderRadius: theme.radius.xxl,
          backgroundColor: theme.colors.frame,
          padding: narrow ? theme.space[6] : theme.space[10] + theme.space[2],
          gap: theme.space[8],
        }}
      >
        <View style={{ gap: theme.space[3], maxWidth: theme.size.formMax }}>
          <Eyebrow color="frameAccent">{TRUST.eyebrow}</Eyebrow>
          <SectionTitle size="sm" color="onFrame">
            {TRUST.title}
          </SectionTitle>
        </View>
        <Grid
          columns={wide ? 3 : 1}
          gap={theme.space[6]}
          items={TRUST.items.map((item) => {
            const Icon = trustIcons[item.icon];
            return {
              key: item.title,
              node: (
                <View style={{ gap: theme.space[2] + theme.space[1] / 2 }}>
                  <View
                    style={[
                      styles.center,
                      {
                        width: theme.size.touch,
                        height: theme.size.touch,
                        borderRadius: theme.radius.md,
                        backgroundColor: theme.colors.frameAccentTint,
                      },
                    ]}
                  >
                    <Icon
                      aria-hidden
                      color={theme.colors.frameAccent}
                      size={theme.space[5] + theme.space[1] / 2}
                      strokeWidth={theme.line.icon}
                    />
                  </View>
                  <Heading level={3} variant="heading" color="onFrame">
                    {item.title}
                  </Heading>
                  <Text color="onFrameMuted">{item.text}</Text>
                </View>
              ),
            };
          })}
        />
      </Reveal>
    </Wrap>
  );
}

export function PilotCta({ contact }: { contact: ContactAction | null }) {
  const theme = useTheme();
  const { narrow } = useLandingLayout();
  return (
    <Wrap style={{ paddingTop: theme.space[10], paddingBottom: sectionSpace(theme, narrow) }}>
      <Reveal
        style={[
          styles.pilot,
          {
            borderRadius: theme.radius.xxl,
            backgroundColor: theme.colors.brand,
            boxShadow: theme.shadow.brandBlock,
            paddingVertical: narrow ? theme.space[8] : theme.space[10] + theme.space[4],
            paddingHorizontal: narrow ? theme.space[6] : theme.space[10] + theme.space[2],
            gap: theme.space[8],
          },
        ]}
      >
        <View
          style={{
            gap: theme.space[3] + theme.space[1] / 2,
            maxWidth: theme.size.formMax - theme.space[16] - theme.space[4],
            flexShrink: 1,
          }}
        >
          <Eyebrow color="brandTint">{PILOT.eyebrow}</Eyebrow>
          <SectionTitle size="md" color="onBrand">
            {PILOT.title}
          </SectionTitle>
          <Text variant="landingLead" color="brandTint">
            {PILOT.text}
          </Text>
        </View>
        {contact ? (
          <Button
            label={contact.label}
            variant="onBrand"
            size="large"
            accessibilityRole="link"
            href={contact.href}
            hrefAttrs={
              contact.kind === 'whatsapp'
                ? { target: '_blank', rel: 'noopener noreferrer' }
                : undefined
            }
            Icon={contact.kind === 'whatsapp' ? MessageCircle : Mail}
            onPress={() => {
              // Na web o <a> abre sozinho; no app, pelo sistema.
              if (Platform.OS !== 'web') void Linking.openURL(contact.href);
            }}
            testID="pilot-contact"
          />
        ) : null}
      </Reveal>
    </Wrap>
  );
}

export function LandingFooter() {
  const theme = useTheme();
  return (
    <View
      role="contentinfo"
      style={{
        backgroundColor: theme.colors.frame,
        paddingVertical: theme.space[10] + theme.space[2],
      }}
    >
      <Wrap style={[styles.footer, { gap: theme.space[6] }]}>
        <Logo heading={false} />
        {/* Sem link por enquanto: as páginas de termos e privacidade ainda não existem (decisão do Lucas, 06/11). */}
        <View style={[styles.wrapRow, { gap: theme.space[6] }]}>
          {FOOTER.links.map((label) => (
            <Text key={label} variant="landingNav" color="onFrameMuted">
              {label}
            </Text>
          ))}
        </View>
        <Text variant="label" color="onFrameMuted">
          {FOOTER.copyright(new Date().getFullYear())}
        </Text>
      </Wrap>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
  pilot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});

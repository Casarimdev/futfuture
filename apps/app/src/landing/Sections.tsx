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
import Svg, { Circle } from 'react-native-svg';
import { Button, Text } from '../components';
import { Logo } from '../frame/Logo';
import { useTheme, type ColorName } from '../theme';
import type { ContactAction } from './contact';
import { FlipCard } from './FlipCard';
import { TrustDemo } from './TrustDemo';
import { CLOSING, FOOTER, PILOT, PROBLEM, TRUST } from './content';
import {
  Eyebrow,
  Grid,
  Heading,
  SectionTitle,
  Wrap,
  sectionGap,
  sectionSpace,
  useLandingLayout,
} from './layout';
import { Reveal, RevealGroup, STAGGER } from './motion';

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
      <RevealGroup style={{ gap: theme.space[4], maxWidth: theme.size.formMax + theme.space[10] }}>
        <Eyebrow>{PROBLEM.eyebrow}</Eyebrow>
        <SectionTitle>{PROBLEM.title}</SectionTitle>
      </RevealGroup>
      <Grid
        columns={wide ? 3 : 1}
        gap={theme.space[5]}
        items={PROBLEM.items.map((item, index) => {
          const tone = problemTones[item.tone];
          return {
            key: item.title,
            node: (
              <Reveal delay={STAGGER * (index + 2)} style={styles.fill}>
                <FlipCard
                  problem={item}
                  icon={<IconTile {...tone} size={theme.size.touch + theme.space[1]} />}
                />
              </Reveal>
            ),
          };
        })}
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
        <View
          style={{
            flexDirection: wide ? 'row' : 'column',
            alignItems: wide ? 'center' : 'stretch',
            gap: theme.space[10],
          }}
        >
          <View style={{ flex: wide ? 1 : undefined, gap: theme.space[6] }}>
            {TRUST.items.map((item) => {
              const Icon = trustIcons[item.icon];
              return (
                <View key={item.title} style={[styles.trustRow, { gap: theme.space[4] }]}>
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
                  <View style={[styles.fill, { gap: theme.space[1] }]}>
                    <Heading level={3} variant="heading" color="onFrame">
                      {item.title}
                    </Heading>
                    <Text color="onFrameMuted">{item.text}</Text>
                  </View>
                </View>
              );
            })}
          </View>
          <View style={{ flex: wide ? 1 : undefined }}>
            <TrustDemo />
          </View>
        </View>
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

/** Meio-campo visto de cima, parado (linhas do campo do hero), no fundo do apito final. */
function CenterCircle({ size }: { size: number }) {
  const theme = useTheme();
  const r = size / 2;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none">
      <Circle
        cx={r}
        cy={r}
        r={r * 0.62}
        stroke={theme.colors.pitchLine}
        strokeWidth={theme.line.focus}
      />
      <Circle cx={r} cy={r} r={theme.space[1]} fill={theme.colors.pitchLine} />
    </Svg>
  );
}

/**
 * Apito final: depois do FAQ, quem leu tudo (o visitante mais interessado) recebe o último
 * convite, com o mesmo contato do programa de fundadoras, sobre o meio-campo do hero.
 */
export function ClosingCta({ contact }: { contact: ContactAction | null }) {
  const theme = useTheme();
  const { narrow } = useLandingLayout();
  const circle = narrow ? theme.size.contentMax * 0.7 : theme.size.contentMax;
  return (
    <Wrap style={{ paddingBottom: sectionSpace(theme, narrow) }}>
      <Reveal
        style={[
          styles.closing,
          {
            borderRadius: theme.radius.xxl,
            backgroundColor: theme.colors.frame,
            paddingVertical: narrow ? theme.space[16] : theme.space[16] + theme.space[8],
            paddingHorizontal: narrow ? theme.space[6] : theme.space[10],
          },
        ]}
      >
        {/* Linha do meio-campo e círculo central: decorativos. */}
        <View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          <View
            style={[
              styles.halfway,
              { width: theme.line.focus, backgroundColor: theme.colors.pitchLine },
            ]}
          />
          <View style={StyleSheet.absoluteFill}>
            <View style={[styles.fill, styles.center]}>
              <CenterCircle size={circle} />
            </View>
          </View>
        </View>
        <RevealGroup style={[styles.center, { gap: theme.space[4], maxWidth: theme.size.formMax }]}>
          <Eyebrow color="frameAccent">{CLOSING.eyebrow}</Eyebrow>
          <SectionTitle size="md" color="onFrame" align="center">
            {CLOSING.title}
          </SectionTitle>
          <Text variant="landingLead" color="onFrameMuted" style={styles.centerText}>
            {CLOSING.text}
          </Text>
          {contact ? (
            <View style={{ marginTop: theme.space[4] }}>
              <Button
                label={contact.label}
                variant="primaryOnFrame"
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
                  if (Platform.OS !== 'web') void Linking.openURL(contact.href);
                }}
                testID="closing-contact"
              />
            </View>
          ) : null}
        </RevealGroup>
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
  closing: { overflow: 'hidden', alignItems: 'center' },
  trustRow: { flexDirection: 'row', alignItems: 'flex-start' },
  halfway: { position: 'absolute', top: 0, bottom: 0 },
  centerText: { textAlign: 'center' },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});

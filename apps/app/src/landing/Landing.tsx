import { useRouter } from 'expo-router';
import Head from 'expo-router/head';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { readContact } from '../lib/env';
import { useReducedMotion, useTheme } from '../theme';
import { AudienceTabs } from './AudienceTabs';
import { contactAction } from './contact';
import { DemoStateProvider } from './demoState';
import { NAV_LINKS, SEO, type SectionId } from './content';
import { Faq } from './Faq';
import { FeaturesBento } from './Features';
import { Hero } from './Hero';
import { LandingHeader, headerHeight } from './LandingHeader';
import { Section, SectionRegistryProvider, useLandingLayout } from './layout';
import { MobileCta, showMobileCta, type Span } from './MobileCta';
import { HowItWorks } from './HowItWorks';
import { ClosingCta, LandingFooter, PilotCta, ProblemSection, TrustSection } from './Sections';
import { SportsMarquee } from './SportsMarquee';

/** Seção em que a pessoa está: a última cujo começo já chegou ao cabeçalho (com folga). */
export function activeSection(
  positions: Partial<Record<SectionId, number>>,
  scrollY: number,
  offset: number,
): SectionId | null {
  let active: SectionId | null = null;
  let best = -Infinity;
  for (const { id } of NAV_LINKS) {
    const y = positions[id];
    if (y === undefined) continue;
    if (y - offset <= scrollY && y > best) {
      best = y;
      active = id;
    }
  }
  return active;
}

/**
 * Landing pública (só na web, sem login): vende o produto e leva para "Entrar". Desenho aprovado
 * em docs/design/landing/ (tarefa 29).
 */
export function Landing() {
  const theme = useTheme();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const mainRef = useRef<ComponentRef<typeof View>>(null);
  const positions = useRef<Partial<Record<SectionId, number>>>({});
  const [active, setActive] = useState<SectionId | null>(null);
  const { narrow } = useLandingLayout();
  const { height } = useWindowDimensions();
  const heroEnd = useRef(0);
  const [ctaVisible, setCtaVisible] = useState(false);
  const contact = useMemo(() => contactAction(readContact()), []);
  // As posições são medidas dentro do <main>, que começa logo abaixo do cabeçalho fixo: rolar até
  // a posição deixa a seção encostada embaixo dele. Folga para marcar a seção um pouco antes.
  const slack = theme.space[16];

  const heights = useRef<Record<string, number>>({});
  const register = useCallback((id: string, y: number, height: number) => {
    positions.current[id as SectionId] = y;
    heights.current[id] = height;
  }, []);

  const scrollTo = useCallback(
    (id: SectionId) => {
      const y = positions.current[id];
      if (y === undefined) return;
      scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: !reducedMotion });
    },
    [reducedMotion],
  );

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = activeSection(positions.current, event.nativeEvent.contentOffset.y, slack);
    setActive((current) => (current === next ? current : next));
    // Posições medidas dentro do <main>: somam a altura do cabeçalho para virar posição na rolagem.
    const header = headerHeight(theme.size.touch, theme.space[1]);
    const span = (id: 'piloto' | 'fechamento') => {
      const top = positions.current[id];
      return top === undefined
        ? null
        : { top: top + header, bottom: top + header + (heights.current[id] ?? 0) };
    };
    const blockers = [span('piloto'), span('fechamento')].filter((s): s is Span => s !== null);
    const show = showMobileCta(
      narrow,
      event.nativeEvent.contentOffset.y,
      height,
      heroEnd.current + header,
      blockers,
    );
    setCtaVisible((current) => (current === show ? current : show));
  }

  return (
    <View style={[styles.fill, { backgroundColor: theme.colors.surface }]}>
      <Head>
        <title>{SEO.title}</title>
        <meta name="description" content={SEO.description} />
      </Head>
      <ScrollView
        ref={scrollRef}
        stickyHeaderIndices={[0]}
        onScroll={onScroll}
        scrollEventThrottle={100}
        testID="landing"
      >
        <LandingHeader
          active={active}
          onNavigate={scrollTo}
          onEnter={() => router.push('/entrar')}
          onTop={() => scrollRef.current?.scrollTo({ y: 0, animated: !reducedMotion })}
          onSkip={() => mainRef.current?.focus()}
        />
        <DemoStateProvider>
          <SectionRegistryProvider value={register}>
            {/* tabIndex -1: recebe o foco do "Pular para o conteúdo" sem entrar no Tab. */}
            <View
              ref={mainRef}
              role="main"
              nativeID="conteudo"
              tabIndex={-1}
              style={styles.noOutline}
            >
              <View onLayout={(event) => (heroEnd.current = event.nativeEvent.layout.height)}>
                <Hero onPrimary={() => scrollTo('piloto')} onSecondary={() => scrollTo('como')} />
              </View>
              <SportsMarquee />
              <ProblemSection />
              <Section id="como">
                <HowItWorks />
              </Section>
              <Section id="recursos">
                <FeaturesBento />
              </Section>
              <Section id="pais">
                <AudienceTabs />
              </Section>
              <TrustSection />
              <Section id="piloto">
                <PilotCta contact={contact} />
              </Section>
              <Section id="perguntas">
                <Faq />
              </Section>
              <Section id="fechamento">
                <ClosingCta contact={contact} />
              </Section>
            </View>
          </SectionRegistryProvider>
        </DemoStateProvider>
        <LandingFooter />
      </ScrollView>
      <MobileCta visible={ctaVisible} onPress={() => scrollTo('piloto')} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // O foco no <main> vem do "Pular para o conteúdo": o que importa é o próximo Tab, sem anel no bloco todo.
  noOutline: { outlineStyle: 'none' } as object,
});

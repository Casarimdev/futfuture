import {
  DEFAULT_SCHOOL_COLOR,
  SCHOOL_BRAND_MESSAGES,
  SCHOOL_COLOR_PRESETS,
  normalizeSchoolColor,
} from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { SchoolSummary } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import {
  Button,
  Card,
  ConfirmCard,
  FrameHeader,
  Screen,
  SelectableChip,
  Skeleton,
  Text,
  TextField,
} from '../components';
import { buttonStyle } from '../components/Button';
import { SchoolHeader } from '../guardianPage/SchoolHeader';
import { SchoolThemeProvider, useTheme } from '../theme';
import { schoolSettingsApi, type SchoolBrand, type SchoolSettingsApi } from './api';
import { pickSchoolLogo as defaultPickLogo, type PickLogoResult } from './pickLogo';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; brand: SchoolBrand };

type Notice = { tone: 'info' | 'error'; text: string } | null;

interface SchoolSettingsViewProps {
  school: SchoolSummary;
  api?: SchoolSettingsApi;
  pickLogo?: () => Promise<PickLogoResult>;
}

/**
 * Configurações da escola (tarefa 17, bloco 4), só para o owner: a cor e o escudo da página
 * dos pais, com a prévia do topo e do botão naquela cor. As telas do dono continuam no azul do
 * FUTFuture; a cor da escola só aparece na prévia.
 */
export function SchoolSettingsView({
  school,
  api = schoolSettingsApi,
  pickLogo = defaultPickLogo,
}: SchoolSettingsViewProps) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const fetchBrand = useCallback(async () => {
    const result = await api.getSchoolBrand(school.id);
    setLoad(
      result.error === null
        ? { status: 'ready', brand: result.data }
        : { status: 'error', message: result.error },
    );
  }, [api, school.id]);

  useFocusEffect(
    useCallback(() => {
      void fetchBrand();
    }, [fetchBrand]),
  );

  let content;
  if (load.status === 'loading') {
    content = (
      <Card>
        <Skeleton accessibilityLabel="Carregando as configurações" />
      </Card>
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void fetchBrand();
          }}
        />
      </>
    );
  } else {
    content = (
      <BrandForm
        key={`${load.brand.brandColor ?? ''}:${load.brand.logoPath ?? ''}`}
        school={school}
        brand={load.brand}
        api={api}
        pickLogo={pickLogo}
        onChange={(brand) => setLoad({ status: 'ready', brand })}
      />
    );
  }

  return (
    <Screen top={<FrameHeader title="Configurações" fallbackHref="/inicio" />}>{content}</Screen>
  );
}

function BrandForm({
  school,
  brand,
  api,
  pickLogo,
  onChange,
}: {
  school: SchoolSummary;
  brand: SchoolBrand;
  api: SchoolSettingsApi;
  pickLogo: () => Promise<PickLogoResult>;
  onChange: (brand: SchoolBrand) => void;
}) {
  const theme = useTheme();
  const saved = brand.brandColor ?? DEFAULT_SCHOOL_COLOR;
  const savedPreset = SCHOOL_COLOR_PRESETS.find((preset) => preset.value === saved);
  const [preset, setPreset] = useState<string | null>(savedPreset ? savedPreset.value : null);
  const [custom, setCustom] = useState(savedPreset ? '' : saved);
  const [colorError, setColorError] = useState<string | null>(null);
  const [colorNotice, setColorNotice] = useState<Notice>(null);
  const [savingColor, setSavingColor] = useState(false);
  const [logoNotice, setLogoNotice] = useState<Notice>(null);
  const [busyLogo, setBusyLogo] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // A cor da prévia: a escolhida, ou o código digitado quando ele é válido.
  const typed = preset === null ? normalizeSchoolColor(custom) : null;
  const chosen = preset ?? typed;
  const previewColor = chosen ?? saved;

  async function saveColor(color: string | null) {
    if (savingColor) return;
    setColorNotice(null);
    setSavingColor(true);
    const result = await api.saveSchoolColor(school.id, color);
    setSavingColor(false);
    if (result.error !== null) {
      setColorNotice({ tone: 'error', text: result.error });
      return;
    }
    onChange({ ...brand, brandColor: color });
  }

  function onSaveColor() {
    setColorError(null);
    if (!chosen) {
      setColorError(SCHOOL_BRAND_MESSAGES.colorInvalid);
      return;
    }
    // O azul padrão é o mesmo que não ter cor: a página segue o padrão se ele mudar.
    void saveColor(chosen === DEFAULT_SCHOOL_COLOR ? null : chosen);
  }

  async function onPickLogo() {
    if (busyLogo) return;
    setLogoNotice(null);
    setConfirmRemove(false);
    const picked = await pickLogo();
    if (picked.status === 'canceled') return;
    if (picked.status === 'error') {
      setLogoNotice({ tone: 'error', text: picked.message });
      return;
    }
    setBusyLogo(true);
    const result = await api.uploadSchoolLogo(
      school.id,
      { bytes: picked.bytes, type: picked.type },
      brand.logoPath,
    );
    setBusyLogo(false);
    if (result.error !== null) {
      setLogoNotice({ tone: 'error', text: result.error });
      return;
    }
    onChange({ ...brand, logoPath: result.data.logoPath, logoUrl: result.data.logoUrl });
  }

  async function onRemoveLogo() {
    if (busyLogo || !brand.logoPath) return;
    setLogoNotice(null);
    setBusyLogo(true);
    const result = await api.removeSchoolLogo(school.id, brand.logoPath);
    setBusyLogo(false);
    if (result.error !== null) {
      setLogoNotice({ tone: 'error', text: result.error });
      return;
    }
    onChange({ ...brand, logoPath: null, logoUrl: null });
  }

  return (
    <>
      <Card hoverable={false} style={{ gap: theme.space[4] }}>
        <View style={{ gap: theme.space[1] }}>
          <Text variant="heading" accessibilityRole="header">
            Cor da escola
          </Text>
          <Text color="inkMuted">
            Aparece no topo e no botão principal da página dos pais. Nas suas telas continua o azul
            do FUTFuture.
          </Text>
        </View>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Cor da escola"
          style={[styles.wrap, { gap: theme.space[2] }]}
        >
          {SCHOOL_COLOR_PRESETS.map((item) => (
            <SelectableChip
              key={item.value}
              label={item.name}
              role="radio"
              checked={preset === item.value}
              onPress={() => {
                setPreset(item.value);
                setColorError(null);
              }}
            />
          ))}
          <SelectableChip
            label="Outra cor"
            role="radio"
            checked={preset === null}
            onPress={() => setPreset(null)}
          />
        </View>
        {preset === null ? (
          <TextField
            label="Código da cor"
            value={custom}
            onChangeText={(text) => {
              setCustom(text);
              setColorError(null);
            }}
            placeholder={DEFAULT_SCHOOL_COLOR}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            error={colorError ?? undefined}
          />
        ) : null}
        <BrandPreview color={previewColor} name={school.name} logoUrl={brand.logoUrl} />
        {colorNotice ? (
          <View accessibilityLiveRegion="polite">
            <FormMessage message={colorNotice.text} tone={colorNotice.tone} />
          </View>
        ) : brand.brandColor === (chosen === DEFAULT_SCHOOL_COLOR ? null : chosen) ? (
          <View accessibilityLiveRegion="polite">
            <Text color="inkMuted">
              {brand.brandColor ? 'Esta é a cor salva.' : 'A página usa o azul padrão.'}
            </Text>
          </View>
        ) : null}
        <Button label="Salvar cor" loading={savingColor} onPress={onSaveColor} />
        {brand.brandColor ? (
          <Button
            label="Voltar ao azul padrão"
            variant="secondary"
            onPress={() => void saveColor(null)}
          />
        ) : null}
      </Card>

      <Card hoverable={false} style={{ gap: theme.space[4] }}>
        <View style={{ gap: theme.space[1] }}>
          <Text variant="heading" accessibilityRole="header">
            Escudo da escola
          </Text>
          <Text color="inkMuted">
            Opcional. PNG, JPG ou WebP de até 1 MB. Sem escudo, a página mostra as iniciais da
            escola.
          </Text>
        </View>
        {brand.logoUrl ? (
          <View
            style={[
              styles.logoBox,
              {
                width: theme.size.touch * 2,
                height: theme.size.touch * 2,
                borderRadius: theme.radius.md,
                borderWidth: theme.line.border,
                borderColor: theme.colors.border,
                padding: theme.space[2],
              },
            ]}
          >
            <Image
              testID="settings-logo"
              source={{ uri: brand.logoUrl }}
              resizeMode="contain"
              accessibilityLabel={`Escudo da ${school.name}`}
              style={styles.fill}
            />
          </View>
        ) : null}
        {logoNotice ? (
          <View accessibilityLiveRegion="polite">
            <FormMessage message={logoNotice.text} tone={logoNotice.tone} />
          </View>
        ) : null}
        <Button
          label={brand.logoPath ? 'Trocar escudo' : 'Enviar escudo'}
          variant="secondary"
          loading={busyLogo}
          onPress={() => void onPickLogo()}
        />
        {brand.logoPath ? (
          confirmRemove ? (
            <ConfirmCard
              title="Remover o escudo?"
              message="A página dos pais volta a mostrar as iniciais da escola. Dá para enviar outro escudo depois."
              actions={[
                { label: 'Remover escudo', loading: busyLogo, onPress: () => void onRemoveLogo() },
                { label: 'Cancelar', onPress: () => setConfirmRemove(false) },
              ]}
            />
          ) : (
            <Button
              label="Remover escudo"
              variant="secondary"
              onPress={() => {
                setLogoNotice(null);
                setConfirmRemove(true);
              }}
            />
          )
        ) : null}
      </Card>
    </>
  );
}

/**
 * Prévia da página dos pais na cor escolhida: o topo e o botão principal (só desenho, sem
 * ação). Com cor clara, mostra a borda e diz por quê.
 */
function BrandPreview({
  color,
  name,
  logoUrl,
}: {
  color: string;
  name: string;
  logoUrl: string | null;
}) {
  return (
    <SchoolThemeProvider schoolColor={color}>
      <PreviewBody name={name} logoUrl={logoUrl} />
    </SchoolThemeProvider>
  );
}

function PreviewBody({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const theme = useTheme();
  return (
    <View testID="brand-preview" style={{ gap: theme.space[3] }}>
      <Text variant="label" color="inkMuted">
        Prévia da página dos pais
      </Text>
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        aria-hidden
        style={{ gap: theme.space[3] }}
      >
        <SchoolHeader name={name} logoUrl={logoUrl} preview />
        <View
          testID="brand-preview-button"
          style={buttonStyle(theme, {
            variant: 'primary',
            pressed: false,
            disabled: false,
            focused: false,
          })}
        >
          <Text variant="label" bold color="onBrand">
            Copiar código Pix
          </Text>
        </View>
      </View>
      {theme.schoolOutline ? (
        <Text color="inkMuted" testID="brand-outline-note">
          {SCHOOL_BRAND_MESSAGES.colorOutline}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  logoBox: { alignSelf: 'flex-start' },
  fill: { flex: 1 },
});

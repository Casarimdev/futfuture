// Gera src/theme/tokens.ts a partir de design/tokens.json (a fonte da verdade do visual).
// Rode com: pnpm --filter @futfuture/app theme:generate
import { readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../../../design/tokens.json', import.meta.url);
const target = new URL('../src/theme/tokens.ts', import.meta.url);

const tokens = JSON.parse(readFileSync(source, 'utf8'));

// "brand-strong" → "brandStrong"
const camel = (name) => name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
// "16px" → 16
const px = (value) => {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value);
  if (!match) throw new Error(`Valor sem px em design/tokens.json: ${value}`);
  return Number(match[1]);
};
// "-1.5px" → -1.5 (espaçamento entre letras pode ser negativo)
const signedPx = (value) => {
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
  if (!match) throw new Error(`Valor sem px em design/tokens.json: ${value}`);
  return Number(match[1]);
};
// "space-4" → 4, "radius-md" → "md", "size-touch" → "touch"
const suffix = (name, prefix) => {
  const rest = name.slice(prefix.length + 1);
  return /^\d+$/.test(rest) ? Number(rest) : camel(rest);
};
const scale = (group, prefix, parse = px) =>
  Object.fromEntries(group.tokens.map((t) => [suffix(t.name, prefix), parse(t.value)]));
// "120ms" → 120
const ms = (value) => {
  const match = /^(\d+)ms$/.exec(value);
  if (!match) throw new Error(`Duração sem ms em design/tokens.json: ${value}`);
  return Number(match[1]);
};
// Sombra no formato do CSS, que o boxShadow do React Native aceita como está.
const asIs = (value) => value;

const themeIds = tokens.color.themes.map((t) => t.id);
const colors = Object.fromEntries(
  themeIds.map((id) => [
    id,
    Object.fromEntries(tokens.color.tokens.map((t) => [camel(t.name), t.value[id]])),
  ]),
);

const typeScale = Object.fromEntries(
  tokens.type.groups.flatMap((group) =>
    group.styles.map((s) => [
      camel(s.name),
      {
        family: group.family,
        fontSize: px(s.fontSize),
        lineHeight: px(s.lineHeight),
        fontWeight: s.fontWeight,
        ...(s.letterSpacing ? { letterSpacing: signedPx(s.letterSpacing) } : {}),
      },
    ]),
  ),
);

const output = `// Arquivo gerado por scripts/generate-theme.mjs a partir de design/tokens.json. Não edite à mão.
// Para mudar um valor, edite design/tokens.json e rode: pnpm --filter @futfuture/app theme:generate

export const colors = ${JSON.stringify(colors)} as const;

export const space = ${JSON.stringify(scale(tokens.spacing, 'space'))} as const;

export const radius = ${JSON.stringify(scale(tokens.radius, 'radius'))} as const;

export const size = ${JSON.stringify(scale(tokens.size, 'size'))} as const;

export const shadow = ${JSON.stringify(scale(tokens.shadow, 'shadow', asIs))} as const;

/** Durações em milissegundos. */
export const motion = ${JSON.stringify(scale(tokens.motion, 'motion', ms))} as const;

export const typeScale = ${JSON.stringify(typeScale)} as const;
`;

writeFileSync(target, output);
console.log('Tema gerado em src/theme/tokens.ts');

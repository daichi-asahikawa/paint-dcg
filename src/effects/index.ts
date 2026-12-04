import type {
  CardDefinition,
  CardEffectDefinition,
  CardEffectRegistry,
} from '../types/paint';
import { CARD_IDS } from './cardIds';

export { CARD_IDS } from './cardIds';
export * from './shared';

interface CardEffectModule {
  default?: CardEffectDefinition;
  effect?: CardEffectDefinition;
}

/**
 * src/effects/cards/*.ts に配置された個別カード効果ファイルをすべて自動読み込みする
 * （新しいカードを追加する際も index.ts の編集は不要）
 */
const cardModules = import.meta.glob<CardEffectModule>('./cards/*.ts', {
  eager: true,
});

export const CARD_USE_EFFECTS: CardEffectRegistry = {};

export const CARD_NAME_TO_EFFECT_KEY: Record<string, string> = {
  // 旧実装互換エイリアス
  赤の力: CARD_IDS.POWER_RED,
  青の力: CARD_IDS.POWER_BLUE,
  黄の力: CARD_IDS.POWER_YELLOW,
  緑の力: CARD_IDS.POWER_GREEN,
  紫の力: CARD_IDS.POWER_MAGENTA,
};

for (const mod of Object.values(cardModules)) {
  const def = mod.default ?? mod.effect;
  if (!def) continue;
  CARD_USE_EFFECTS[def.key] = def;
  CARD_NAME_TO_EFFECT_KEY[def.displayName] = def.key;
}

export function resolveCardEffect(
  card: CardDefinition,
  registry: CardEffectRegistry = CARD_USE_EFFECTS
): CardEffectDefinition | undefined {
  if (registry[card.id]) return registry[card.id];
  const byNameKey = CARD_NAME_TO_EFFECT_KEY[card.name.trim()];
  if (byNameKey && registry[byNameKey]) return registry[byNameKey];
  return undefined;
}

/** テストや外部モジュールからの動的登録用 */
export function registerCardEffect(
  definition: CardEffectDefinition,
  cardIdAliases: string[] = []
): void {
  CARD_USE_EFFECTS[definition.key] = definition;
  CARD_NAME_TO_EFFECT_KEY[definition.displayName] = definition.key;
  for (const alias of cardIdAliases) {
    CARD_USE_EFFECTS[alias] = definition;
  }
}

export function getImplementedEffectKeys(): string[] {
  return Object.keys(CARD_USE_EFFECTS);
}
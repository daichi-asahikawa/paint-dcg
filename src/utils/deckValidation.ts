import { PAINT_MASTER_MAP } from '../data/paints';
import type { CardDefinition, DeckList, GameFormat } from '../types/paint';

export interface FormatRuleSpec {
  format: GameFormat;
  labelJa: string;
  exactDeckSize: number;
  maxCopiesPerCard: number;
  exactLifeCapacity: number;
}

export const FORMAT_RULES: Record<GameFormat, FormatRuleSpec> = {
  sketch: {
    format: 'sketch',
    labelJa: 'スケッチルール',
    exactDeckSize: 20,
    maxCopiesPerCard: 2,
    exactLifeCapacity: 30,
  },
  dessin: {
    format: 'dessin',
    labelJa: 'デッサンルール',
    exactDeckSize: 40,
    maxCopiesPerCard: 4,
    exactLifeCapacity: 60,
  },
};

export interface DeckValidationResult {
  valid: boolean;
  deckCount: number;
  requiredDeckCount: number;
  lifeBuildCapacity: number;
  requiredLifeCapacity: number;
  darkPaintCount: number;
  errors: string[];
  warnings: string[];
}

/** ライフ束の構築容量合計を算出（dark は基本容量の2倍） */
export function calculateLifeBuildCapacity(paintIds: string[]): {
  totalBuildCapacity: number;
  darkPaintCount: number;
  unknownPaintIds: string[];
} {
  let totalBuildCapacity = 0;
  let darkPaintCount = 0;
  const unknownPaintIds: string[] = [];

  for (const pid of paintIds) {
    const master = PAINT_MASTER_MAP[pid];
    if (!master) {
      unknownPaintIds.push(pid);
      continue;
    }
    totalBuildCapacity += master.buildCapacity;
    if (master.color === 'dark') {
      darkPaintCount += 1;
    }
  }

  return { totalBuildCapacity, darkPaintCount, unknownPaintIds };
}

/**
 * デッキ（storage）とライフ束（life）を構築レギュレーションに対して厳密検証する。
 * 同名カード判定はカード定義があれば name 優先（同名異IDにも対応）、なければ cardId で集計する。
 */
export function validateDeckAndLife(
  deck: DeckList,
  cardMap: Record<string, CardDefinition>
): DeckValidationResult {
  const rule = FORMAT_RULES[deck.format];
  const errors: string[] = [];
  const warnings: string[] = [];

  const deckCount = deck.cardIds.length;
  if (deckCount !== rule.exactDeckSize) {
    errors.push(
      `デッキ枚数が ${deckCount} 枚です（${rule.labelJa}はちょうど ${rule.exactDeckSize} 枚必要です）。`
    );
  }

  const countByName = new Map<string, number>();
  let illustCount = 0;
  for (const cid of deck.cardIds) {
    const def = cardMap[cid];
    if (!def) {
      errors.push(`未登録のカードIDが含まれています: ${cid}`);
      continue;
    }
    if (def.category === 'illust' && (def.subtype ?? 'normal') === 'normal') {
      illustCount += 1;
    }
    const key = def.name.trim() || def.id;
    countByName.set(key, (countByName.get(key) ?? 0) + 1);
  }

  for (const [cardName, count] of countByName.entries()) {
    if (count > rule.maxCopiesPerCard) {
      errors.push(
        `「${cardName}」が ${count} 枚入っています（上限 ${rule.maxCopiesPerCard} 枚まで）。`
      );
    }
  }

  if (deckCount > 0 && illustCount === 0) {
    warnings.push(
      '通常のイラストカードが1枚も入っていません（攻撃手段がない可能性があります）。'
    );
  }

  const { totalBuildCapacity, darkPaintCount, unknownPaintIds } =
    calculateLifeBuildCapacity(deck.paintIds);

  if (unknownPaintIds.length > 0) {
    errors.push(
      `未登録の絵具IDが含まれています: ${Array.from(new Set(unknownPaintIds)).join(', ')}`
    );
  }

  if (totalBuildCapacity !== rule.exactLifeCapacity) {
    errors.push(
      `ライフ束の容量合計が ${totalBuildCapacity} です（${rule.labelJa}はちょうど ${rule.exactLifeCapacity} 必要です。黒の絵具は2倍計算）。`
    );
  }

  return {
    valid: errors.length === 0,
    deckCount,
    requiredDeckCount: rule.exactDeckSize,
    lifeBuildCapacity: totalBuildCapacity,
    requiredLifeCapacity: rule.exactLifeCapacity,
    darkPaintCount,
    errors,
    warnings,
  };
}

/**
 * 公式ルール説明書の「スケッチデッキ2つを合わせてデッサンデッキにする」操作の実装。
 * 同一デッキのコピー合体（sketchA, sketchA）にも対応。
 */
export function mergeTwoSketchDecksToDessin(
  sketchA: DeckList,
  sketchB: DeckList,
  mergedName?: string
): DeckList {
  return {
    name: mergedName ?? `${sketchA.name}＋${sketchB.name}（デッサン）`,
    format: 'dessin',
    cardIds: [...sketchA.cardIds, ...sketchB.cardIds],
    paintIds: [...sketchA.paintIds, ...sketchB.paintIds],
  };
}
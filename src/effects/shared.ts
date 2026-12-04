import {
  ALL_STICKER_IDS,
  STICKER_DEFINITIONS,
  type CanvasIllustration,
  type CardDefinition,
  type CardEffectDefinition,
  type EffectContext,
  type EngineActionResult,
  type GameState,
  type PlayerId,
  type StickerId,
} from '../types/paint';
import { CARD_IDS } from './cardIds';

export interface ResolvedIllustTarget {
  owner: PlayerId;
  illust: CanvasIllustration;
}

/* ============================================================================
 * 常在キーワード判定（gameEngine.ts と個別カードファイルの双方から参照）
 * ========================================================================== */

export const TAUNT_CARD_IDS = new Set<string>([
  CARD_IDS.MELONPAN_KAME,
  CARD_IDS.TOUGHNESS_DYNA,
  CARD_IDS.GUNKAN_SHIJIMI,
  CARD_IDS.CHOUKOU_IMOMUSHI,
  CARD_IDS.KAIGAN_NINGYO,
  CARD_IDS.HAT_TRICKER,
  CARD_IDS.NEKOMATA,
]);

export const PIERCE_CARD_IDS = new Set<string>([
  CARD_IDS.YAKUSAI_NO_KOKURYU,
  CARD_IDS.YAKUSAI_NO_YORYU,
]);

export const POISON_SEAL_CARD_IDS = new Set<string>([
  CARD_IDS.POISON_MUKADE,
  CARD_IDS.POISON_DRAGON,
]);

export const THORNS_DAMAGE_BY_CARD_ID: Record<string, number> = {
  [CARD_IDS.IBARA_NO_JOOU]: 2,
  [CARD_IDS.IBARA_NO_SHOUJO]: 1,
};

export const KAKITASU_REQUIRED_TAG_BY_CARD_ID: Record<string, string> = {
  [CARD_IDS.MEITOU_HACHIMONJI]: '戦士',
  [CARD_IDS.AKKI_REISHOU]: 'おばけ',
};

const CREATURE_RACE_TAGS = new Set<string>([
  'いきもの',
  'ドラゴン',
  '恐竜',
  'どうぶつ',
  'トカゲ',
  'とり',
  'むし',
  'かい',
  'ヤドカリ',
  'さかな',
  'かめ',
  'コウモリ',
  'こうもり',
  'イモリ',
  'ねこ',
  'フクロウ',
  'まじゅう',
  'カエル',
  'くも',
]);

export function isCreatureIllustration(def?: CardDefinition): boolean {
  if (!def || def.category !== 'illust') return false;
  if (def.subtype === 'haikei' || def.subtype === 'kakitasu') return false;
  return def.tags.some((t) => CREATURE_RACE_TAGS.has(t));
}

export function isEffectActive(illust: CanvasIllustration): boolean {
  return !illust.effectNegated;
}

export function hasTauntEffect(
  illust: CanvasIllustration,
  cardMap?: Record<string, CardDefinition>
): boolean {
  if (!isEffectActive(illust)) return false;
  if (TAUNT_CARD_IDS.has(illust.cardId)) return true;
  const def = cardMap?.[illust.cardId];
  return Boolean(
    def?.effectText.includes(
      '相手はこの効果ふせんと同じ効果ふせんが貼られてあるイラスト以外を攻撃できない'
    )
  );
}

export function hasNaturalPierce(
  illust: CanvasIllustration,
  cardMap?: Record<string, CardDefinition>
): boolean {
  if (!isEffectActive(illust)) return false;
  if (PIERCE_CARD_IDS.has(illust.cardId)) return true;
  const def = cardMap?.[illust.cardId];
  return Boolean(
    def?.keywords?.includes('pierce') ||
      def?.effectText.includes('このイラストの攻撃は防御ふせんを無視する')
  );
}

export function isTsuranukiradonActive(illust: CanvasIllustration): boolean {
  return isEffectActive(illust) && illust.cardId === CARD_IDS.TSURANUKIRADON;
}

export function isChariotActive(illust: CanvasIllustration): boolean {
  return isEffectActive(illust) && illust.cardId === CARD_IDS.CHARIOT;
}

export function isHyakkiYakouActive(state: GameState): boolean {
  for (const pid of ['p1', 'p2'] as const) {
    for (const c of state.players[pid].canvas) {
      if (
        c.cardId === CARD_IDS.HYAKKI_YAKOU &&
        isEffectActive(c) &&
        c.stickers.includes('sticker_7')
      ) {
        return true;
      }
    }
  }
  return false;
}

export function countAllStickersOnCanvas(
  state: GameState,
  stickerId: StickerId
): number {
  let count = 0;
  for (const pid of ['p1', 'p2'] as const) {
    for (const c of state.players[pid].canvas) {
      for (const s of c.stickers) {
        if (s === stickerId) count += 1;
      }
    }
  }
  return count;
}

export function getMadouZoufukukiBonus(
  state: GameState,
  actor: PlayerId
): number {
  let bonus = 0;
  for (const c of state.players[actor].canvas) {
    if (c.cardId === CARD_IDS.MADOU_ZOUFUKUKI && isEffectActive(c)) {
      bonus += c.stickers.filter((s) => s === 'magic').length;
    }
  }
  return bonus;
}

/* ============================================================================
 * ターゲット解決ヘルパー（各 cards/*.ts から利用）
 * ========================================================================== */

export function findIllustAnywhere(
  state: GameState,
  illustId?: string,
  preferredOwner?: PlayerId
): ResolvedIllustTarget | null {
  if (!illustId) return null;
  const order: PlayerId[] = preferredOwner
    ? [preferredOwner, preferredOwner === 'p1' ? 'p2' : 'p1']
    : ['p1', 'p2'];
  for (const owner of order) {
    const found = state.players[owner].canvas.find(
      (c) => c.instanceId === illustId
    );
    if (found) return { owner, illust: found };
  }
  return null;
}

export function resolveAnyCanvasIllust(
  ctx: EffectContext,
  options?: {
    preferSide?: 'own' | 'opponent';
    allowHaikei?: boolean;
    predicate?: (illust: CanvasIllustration, owner: PlayerId) => boolean;
  }
): ResolvedIllustTarget | null {
  const allowHaikei = options?.allowHaikei ?? true;
  const pred = options?.predicate ?? (() => true);

  const explicit = findIllustAnywhere(
    ctx.state,
    ctx.targetIllustId,
    ctx.targetOwner
  );
  if (explicit) {
    if (
      (allowHaikei || explicit.illust.subtype !== 'haikei') &&
      pred(explicit.illust, explicit.owner)
    ) {
      return explicit;
    }
    return null;
  }

  const opp = ctx.helpers.getOpponentId(ctx.actor);
  const allCandidates: ResolvedIllustTarget[] = [];
  const sideOrder: PlayerId[] =
    options?.preferSide === 'opponent'
      ? [opp, ctx.actor]
      : [ctx.actor, opp];

  for (const owner of sideOrder) {
    for (const illust of ctx.state.players[owner].canvas) {
      if (!allowHaikei && illust.subtype === 'haikei') continue;
      if (pred(illust, owner)) {
        allCandidates.push({ owner, illust });
      }
    }
  }

  if (allCandidates.length === 1) return allCandidates[0];
  if (options?.preferSide) {
    const targetSideOwner = options.preferSide === 'opponent' ? opp : ctx.actor;
    const sideOnly = allCandidates.filter((c) => c.owner === targetSideOwner);
    if (sideOnly.length === 1) return sideOnly[0];
  }
  return null;
}

export function resolveOwnCanvasIllust(
  ctx: EffectContext,
  options?: {
    allowHaikei?: boolean;
    predicate?: (illust: CanvasIllustration) => boolean;
  }
): ResolvedIllustTarget | null {
  return resolveAnyCanvasIllust(ctx, {
    preferSide: 'own',
    allowHaikei: options?.allowHaikei ?? true,
    predicate: (illust, owner) =>
      owner === ctx.actor &&
      (options?.predicate ? options.predicate(illust) : true),
  });
}

export function resolveAnyStickerId(raw?: string): StickerId | null {
  if (!raw) return null;
  if ((ALL_STICKER_IDS as string[]).includes(raw)) {
    return raw as StickerId;
  }
  for (const id of ALL_STICKER_IDS) {
    const def = STICKER_DEFINITIONS[id];
    if (def.name === raw || def.shortLabel === raw) return id;
  }
  return null;
}

/* ============================================================================
 * 頻出パターンの軽量ビルダー（個別ファイル内の重複記述を削減）
 * ========================================================================== */

export function makeStickerIdea(
  key: string,
  displayName: string,
  stickerId: StickerId
): CardEffectDefinition {
  const stickerName = STICKER_DEFINITIONS[stickerId].name;
  return {
    key,
    displayName,
    requiresTarget: 'any_illust',
    description: `キャンバスにあるイラスト1枚に「${stickerName}」シールを1枚貼る。`,
    triggers: {
      onUse: (ctx): EngineActionResult => {
        const target = resolveAnyCanvasIllust(ctx, {
          preferSide: 'own',
          allowHaikei: true,
        });
        if (!target) {
          return {
            ok: false,
            state: ctx.state,
            error: `「${displayName}」を貼るイラストをキャンバスから1枚選択してください。`,
          };
        }
        let next = ctx.helpers.attachSticker(
          ctx.state,
          target.owner,
          target.illust.instanceId,
          stickerId
        );
        const tName =
          ctx.helpers.getCardDef(target.illust.cardId)?.name ??
          target.illust.cardId;
        next = ctx.helpers.appendLog(
          next,
          ctx.actor,
          `「${displayName}」で「${tName}」に「${stickerName}」シールを1枚貼った。`
        );
        return { ok: true, state: next };
      },
    },
  };
}

export function makeTauntIllustDef(
  key: string,
  displayName: string
): CardEffectDefinition {
  return {
    key,
    displayName,
    requiresTarget: 'none',
    description:
      '相手はこの効果ふせんと同じ効果ふせんが貼られてあるイラスト以外を攻撃できない。',
    triggers: {
      continuous: (ctx) => ({ ok: true, state: ctx.state }),
    },
  };
}
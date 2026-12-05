import {
  BASE_PAINT_COLORS,
  COLORED_PAINT_COLORS,
  createPaintInstance,
  createTokenPaint,
} from '../data/paints';
import type {
  BattleLogEntry,
  CanvasIllustration,
  CardDefinition,
  CardEffectRegistry,
  CardInstance,
  ComputedIllustStats,
  DeckList,
  EffectEngineHelpers,
  EngineActionResult,
  GameActionEvent,
  GameFormat,
  GameState,
  PaintInstance,
  PendingPrompt,
  PlayerId,
  PlayerState,
  Recipe,
  RecipeEvaluationOptions,
  RecipeEvaluationResult,
  StatNote,
  StickerId,
} from '../types/paint';
import {
  CARD_IDS,
  CARD_USE_EFFECTS,
  KAKITASU_REQUIRED_TAG_BY_CARD_ID,
  POISON_SEAL_CARD_IDS,
  THORNS_DAMAGE_BY_CARD_ID,
  countAllStickersOnCanvas,
  getMadouZoufukukiBonus,
  hasNaturalPierce,
  hasTauntEffect,
  isChariotActive,
  isEffectActive,
  isHyakkiYakouActive,
  isTsuranukiradonActive,
  resolveCardEffect,
} from '../effects/index';

export const ENGINE_SCHEMA_VERSION = 2;

export const ENGINE_CONFIG = {
  vanishCanvasTokensOnTurnEnd: false,
  allowKakitasuOnHaikei: false,
  allowFirstTurnAttack: false,
  maxLogEntries: 120,
} as const;

let uidSeq = 0;
function nextUid(prefix: string): string {
  uidSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidSeq.toString(36)}`;
}

export function getOpponentId(playerId: PlayerId): PlayerId {
  return playerId === 'p1' ? 'p2' : 'p1';
}

export function hydrateCardMasterMap(
  cards: CardDefinition[]
): Record<string, CardDefinition> {
  return Object.fromEntries(cards.map((c) => [c.id, c]));
}

function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function bumpVersion(state: GameState): GameState {
  return {
    ...state,
    stateVersion: state.stateVersion + 1,
  };
}

function withLastAction(
  state: GameState,
  action: Omit<GameActionEvent, 'id' | 'timestamp'>
): GameState {
  return {
    ...state,
    lastAction: {
      ...action,
      id: nextUid('act'),
      timestamp: Date.now(),
    },
  };
}

function appendLogImmutable(
  state: GameState,
  actor: PlayerId | 'system',
  message: string
): GameState {
  const entry: BattleLogEntry = {
    id: nextUid('log'),
    turnNumber: state.turnNumber,
    actor,
    message,
    timestamp: Date.now(),
  };
  const nextLog = [...state.log, entry].slice(-ENGINE_CONFIG.maxLogEntries);
  return { ...state, log: nextLog };
}

function enqueuePendingPromptImmutable(
  state: GameState,
  prompt: Omit<PendingPrompt, 'id'>
): GameState {
  const fullPrompt: PendingPrompt = {
    ...prompt,
    id: nextUid('prm'),
  };
  if (!state.pendingPrompt) {
    return {
      ...state,
      pendingPrompt: fullPrompt,
    };
  }
  return {
    ...state,
    promptQueue: [...(state.promptQueue ?? []), fullPrompt],
  };
}

function advancePendingPromptImmutable(state: GameState): GameState {
  const queue = [...(state.promptQueue ?? [])];
  const nextPrompt = queue.shift() ?? null;
  return {
    ...state,
    pendingPrompt: nextPrompt,
    promptQueue: queue,
  };
}

/**
 * 誘発効果の選択プロンプト（オーバーフロー・水色の力・コダイトンボ・ビックリコウモリ・疾風のワイバーン・再生の大樹）を解決する
 */
export function resolvePendingPrompt(
  state: GameState,
  params: {
    playerId: PlayerId;
    cancelled?: boolean;
    selectedIds?: string[];
    cardMap: Record<string, CardDefinition>;
  }
): EngineActionResult {
  const prompt = state.pendingPrompt;
  if (!prompt) {
    return { ok: true, state };
  }
  if (prompt.playerId !== params.playerId) {
    return {
      ok: false,
      state,
      error: '現在別のプレイヤーが効果の対象を選択中です。',
    };
  }

  const { playerId, cancelled = false, selectedIds = [], cardMap } = params;
  const action = String(prompt.payload?.action ?? '');
  const sourceDef = cardMap[prompt.sourceCardId];
  const sourceName = sourceDef?.name ?? 'カード効果';

  if (cancelled) {
    if (!prompt.payload?.optional) {
      return {
        ok: false,
        state,
        error: `「${sourceName}」の対象選択はスキップできません。`,
      };
    }
    let next = advancePendingPromptImmutable(cloneState(state));
    next = appendLogImmutable(
      next,
      playerId,
      `${playerId.toUpperCase()}は「${sourceName}」の効果を発動しなかった。`
    );
    return { ok: true, state: bumpVersion(next) };
  }

  const helpers = buildEffectHelpers(cardMap);

  if (action === 'discard_hand') {
    const p = state.players[playerId];
    if (p.hand.length === 0) {
      const next = advancePendingPromptImmutable(cloneState(state));
      return { ok: true, state: bumpVersion(next) };
    }
    if (selectedIds.length < prompt.minCount) {
      return {
        ok: false,
        state,
        error: `捨てる手札を${prompt.minCount}枚選択してください。`,
      };
    }
    let next = advancePendingPromptImmutable(cloneState(state));
    const disc = helpers.discardHandCards(next, playerId, prompt.minCount, {
      preferredInstanceIds: selectedIds,
    });
    next = appendLogImmutable(
      disc.state,
      playerId,
      `「${sourceName}」の効果で手札1枚をゴミ箱へ捨てた。`
    );
    return { ok: true, state: bumpVersion(next) };
  }

  if (action === 'quick_draw_cyan') {
    const fromZone =
      prompt.payload?.fromZone === 'garbageCards' ? 'garbageCards' : 'hand';
    const cardInstanceId = String(prompt.payload?.cardInstanceId ?? '');
    const p = state.players[playerId];
    const zone = p[fromZone];
    const cardInst = zone.find((c) => c.instanceId === cardInstanceId);
    const cardDef = cardInst ? cardMap[cardInst.cardId] : undefined;

    if (!cardInst || !cardDef || cardDef.category !== 'illust') {
      const next = advancePendingPromptImmutable(cloneState(state));
      return { ok: true, state: bumpVersion(next) };
    }

    const uniquePaintIds = Array.from(new Set(selectedIds));
    const chosenPaints: PaintInstance[] = [];
    for (const pid of uniquePaintIds) {
      const found = p.palette.find((pt) => pt.instanceId === pid);
      if (!found) {
        return {
          ok: false,
          state,
          error: '選択された絵具がパレットに見つかりません。',
        };
      }
      if (!found.faceUp) {
        return {
          ok: false,
          state,
          error: '裏向きの絵具は使用できません。',
        };
      }
      chosenPaints.push(found);
    }

    const hasCyanOrDark = chosenPaints.some(
      (pt) => !pt.isToken && (pt.color === 'cyan' || pt.color === 'dark')
    );
    if (!hasCyanOrDark) {
      return {
        ok: false,
        state,
        error: '水色（または黒）の絵具を1枚以上含めて選択してください。',
      };
    }

    let next = advancePendingPromptImmutable(cloneState(state));
    const nextP = next.players[playerId];
    const paintIdSet = new Set(uniquePaintIds);

    nextP[fromZone] = nextP[fromZone].filter(
      (c) => c.instanceId !== cardInstanceId
    );
    nextP.palette = nextP.palette.filter(
      (pt) => !paintIdSet.has(pt.instanceId)
    );

    const subtype = cardDef.subtype ?? 'normal';
    const notes: StatNote[] =
      subtype === 'haikei'
        ? []
        : [
            ...cardDef.baseAtkNotes.map(
              (v): StatNote => ({
                id: nextUid('note'),
                kind: 'atk',
                value: v,
                source: 'base',
                sourceCardId: cardDef.id,
                duration: 'permanent',
              })
            ),
            ...cardDef.baseDefNotes.map(
              (v): StatNote => ({
                id: nextUid('note'),
                kind: 'def',
                value: v,
                source: 'base',
                sourceCardId: cardDef.id,
                duration: 'permanent',
              })
            ),
          ];

    const newIllust: CanvasIllustration = {
      instanceId: cardInst.instanceId,
      cardId: cardInst.cardId,
      subtype,
      attachedPaints: chosenPaints,
      attachedKakitasu: [],
      notes,
      stickers: [],
      hasAttackedThisTurn: false,
      attacksUsedThisTurn: 0,
      attackedTargetIdsThisTurn: [],
      activatedEffectIdsThisTurn: [],
      effectNegated: false,
      drawnTurn: next.turnNumber,
    };
    nextP.canvas.push(newIllust);

    const cap = chosenPaints.reduce((s, pt) => s + pt.baseCapacity, 0);
    next = appendLogImmutable(
      next,
      playerId,
      `${playerId.toUpperCase()}が「${cardDef.name}」の効果でレシピを無視してキャンバスに描いた（ライフ容量 ${cap}）！`
    );
    next = withLastAction(next, {
      actor: playerId,
      type: 'draw_illust',
      cardId: cardDef.id,
      targetIllustId: newIllust.instanceId,
      title: '🎨 効果で描いた！',
      subtitle: `「${cardDef.name}」（ライフ容量 ${cap}）`,
    });

    next = triggerTenNoIzumiIfApplicable(
      next,
      playerId,
      newIllust.instanceId,
      chosenPaints,
      cardMap
    );

    const effDef = resolveCardEffect(cardDef);
    if (effDef?.triggers.onDraw) {
      const effRes = effDef.triggers.onDraw({
        state: next,
        actor: playerId,
        sourceCard: cardDef,
        sourceIllustId: newIllust.instanceId,
        drawnPaints: chosenPaints,
        helpers,
      });
      if (effRes.ok) {
        next = checkLifeZeroWinner(effRes.state);
      }
    }

    return { ok: true, state: bumpVersion(next) };
  }

  if (action === 'saisei_no_taiju') {
    const p = state.players[playerId];
    const validPool = p.garbagePaints.filter((pt) => !pt.isToken);
    const needCount = Math.min(prompt.maxCount, validPool.length);

    if (needCount === 0) {
      const next = advancePendingPromptImmutable(cloneState(state));
      return { ok: true, state: bumpVersion(next) };
    }

    const uniqueIds = Array.from(new Set(selectedIds));
    const chosen: PaintInstance[] = [];
    for (const id of uniqueIds) {
      const found = validPool.find((pt) => pt.instanceId === id);
      if (found) chosen.push(found);
    }

    if (chosen.length !== needCount) {
      return {
        ok: false,
        state,
        error: `ゴミ箱から絵具を${needCount}枚選択してください（現在 ${chosen.length}枚）。`,
      };
    }

    let next = advancePendingPromptImmutable(cloneState(state));
    const nextP = next.players[playerId];
    const idSet = new Set(chosen.map((pt) => pt.instanceId));
    nextP.garbagePaints = nextP.garbagePaints.filter(
      (pt) => !idSet.has(pt.instanceId)
    );
    for (const pt of chosen) {
      nextP.palette.push({ ...pt, faceUp: false, sealed: false });
    }
    next = appendLogImmutable(
      next,
      playerId,
      `「再生の大樹」の効果でゴミ箱から絵具${chosen.length}枚をパレットに裏側で加えた！`
    );
    return { ok: true, state: bumpVersion(next) };
  }

  const next = advancePendingPromptImmutable(cloneState(state));
  return { ok: true, state: bumpVersion(next) };
}

export function shuffleArray<T>(
  items: readonly T[],
  rng: () => number = Math.random
): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ============================================================================
 * 絵具容量の部分和探索（死霊の四煙・紫色の力・キュアー・なたでここ用）
 * ========================================================================== */

function findExactCapacitySubset(
  paints: readonly PaintInstance[],
  targetCapacity: number
): PaintInstance[] | null {
  if (targetCapacity === 0) return [];
  if (paints.length === 0 || targetCapacity < 0) return null;

  const dp: Array<number[] | null> = Array(targetCapacity + 1).fill(null);
  dp[0] = [];

  for (let i = 0; i < paints.length; i += 1) {
    const cap = paints[i].baseCapacity;
    for (let s = targetCapacity; s >= cap; s -= 1) {
      if (dp[s] === null && dp[s - cap] !== null) {
        dp[s] = [...(dp[s - cap] as number[]), i];
      }
    }
    if (dp[targetCapacity] !== null) break;
  }

  const indices = dp[targetCapacity];
  return indices ? indices.map((idx) => paints[idx]) : null;
}

function findBestUpToCapacitySubset(
  paints: readonly PaintInstance[],
  maxCapacity: number
): PaintInstance[] {
  if (maxCapacity <= 0 || paints.length === 0) return [];
  const dp: Array<number[] | null> = Array(maxCapacity + 1).fill(null);
  dp[0] = [];

  for (let i = 0; i < paints.length; i += 1) {
    const cap = paints[i].baseCapacity;
    for (let s = maxCapacity; s >= cap; s -= 1) {
      if (dp[s] === null && dp[s - cap] !== null) {
        dp[s] = [...(dp[s - cap] as number[]), i];
      }
    }
  }

  for (let s = maxCapacity; s >= 0; s -= 1) {
    if (dp[s] !== null) {
      return (dp[s] as number[]).map((idx) => paints[idx]);
    }
  }
  return [];
}

/* ============================================================================
 * レシピ充足判定（百鬼夜行のトークン紫色化にも対応）
 * ========================================================================== */

export function evaluatePaletteForRecipe(
  selectedPaints: readonly PaintInstance[],
  recipe: Recipe,
  options: RecipeEvaluationOptions = {}
): RecipeEvaluationResult {
  const {
    ignoreRecipe = false,
    whiteMode = 'any-color',
    allowTokenForWhite = true,
    treatTokenAsColor,
  } = options;

  if (selectedPaints.length === 0) {
    return {
      ok: false,
      reason: '絵具を1枚以上選択する必要があります。',
      totalCapacity: 0,
      coloredDeficitCoveredByDark: 0,
      excessColoredCapacity: 0,
      remainingDarkCapacity: 0,
      whiteAvailableCapacity: 0,
    };
  }

  const totalCapacity = selectedPaints.reduce(
    (sum, p) => sum + p.baseCapacity,
    0
  );

  const hasFaceDown = selectedPaints.some((p) => !p.faceUp);
  if (hasFaceDown) {
    return {
      ok: false,
      reason: '裏向きの絵具はレシピの支払いに使用できません。',
      totalCapacity,
      coloredDeficitCoveredByDark: 0,
      excessColoredCapacity: 0,
      remainingDarkCapacity: 0,
      whiteAvailableCapacity: 0,
    };
  }

  if (ignoreRecipe) {
    return {
      ok: true,
      reason: 'OK（レシピ無視効果適用・絵具1枚以上確認済み）',
      totalCapacity,
      coloredDeficitCoveredByDark: 0,
      excessColoredCapacity: 0,
      remainingDarkCapacity: 0,
      whiteAvailableCapacity: totalCapacity,
    };
  }

  const capByColor: Record<string, number> = Object.fromEntries(
    BASE_PAINT_COLORS.map((c) => [c, 0])
  );
  let tokenCap = 0;

  for (const p of selectedPaints) {
    if (p.isToken || p.color === 'token') {
      if (treatTokenAsColor && treatTokenAsColor in capByColor) {
        capByColor[treatTokenAsColor] += p.baseCapacity;
      } else {
        tokenCap += p.baseCapacity;
      }
    } else if (p.color in capByColor) {
      capByColor[p.color] += p.baseCapacity;
    } else {
      return {
        ok: false,
        reason: `未知の絵具色が含まれています: ${String(p.color)}`,
        totalCapacity,
        coloredDeficitCoveredByDark: 0,
        excessColoredCapacity: 0,
        remainingDarkCapacity: 0,
        whiteAvailableCapacity: 0,
      };
    }
  }

  let coloredDeficit = 0;
  let excessColoredCapacity = 0;

  for (const c of COLORED_PAINT_COLORS) {
    const req = Math.max(0, recipe[c] ?? 0);
    const avail = capByColor[c];
    if (avail >= req) {
      excessColoredCapacity += avail - req;
    } else {
      coloredDeficit += req - avail;
    }
  }

  const reqDark = Math.max(0, recipe.dark ?? 0);
  if (capByColor.dark < reqDark + coloredDeficit) {
    return {
      ok: false,
      reason: `有色/黒の絵具容量が不足しています（不足: ${reqDark + coloredDeficit}, 黒: ${capByColor.dark}）。`,
      totalCapacity,
      coloredDeficitCoveredByDark: capByColor.dark,
      excessColoredCapacity,
      remainingDarkCapacity: 0,
      whiteAvailableCapacity: 0,
    };
  }

  const remainingDarkCapacity = capByColor.dark - reqDark - coloredDeficit;

  const reqWhite = Math.max(0, recipe.white ?? 0);
  let whiteAvailableCapacity = 0;
  if (whiteMode === 'strict-white-only') {
    whiteAvailableCapacity = capByColor.white;
  } else if (whiteMode === 'white-or-dark') {
    whiteAvailableCapacity =
      capByColor.white +
      (allowTokenForWhite ? tokenCap : 0) +
      remainingDarkCapacity;
  } else {
    whiteAvailableCapacity =
      capByColor.white +
      (allowTokenForWhite ? tokenCap : 0) +
      remainingDarkCapacity +
      excessColoredCapacity;
  }

  if (whiteAvailableCapacity < reqWhite) {
    return {
      ok: false,
      reason: `白枠の絵具容量が不足しています（必要: ${reqWhite}, 利用可能: ${whiteAvailableCapacity}）。`,
      totalCapacity,
      coloredDeficitCoveredByDark: coloredDeficit,
      excessColoredCapacity,
      remainingDarkCapacity,
      whiteAvailableCapacity,
    };
  }

  return {
    ok: true,
    reason: 'OK',
    totalCapacity,
    coloredDeficitCoveredByDark: coloredDeficit,
    excessColoredCapacity,
    remainingDarkCapacity,
    whiteAvailableCapacity,
  };
}

export function selectPaintsForDamage(
  attachedPaints: readonly PaintInstance[],
  damage: number
): PaintInstance[] {
  if (damage <= 0 || attachedPaints.length === 0) return [];
  const totalCap = attachedPaints.reduce((s, p) => s + p.baseCapacity, 0);
  if (totalCap <= damage) {
    return [...attachedPaints];
  }

  const n = attachedPaints.length;
  if (n <= 18) {
    let bestMask = 0;
    let bestTuple: [number, number, number, number] | null = null;

    const dfs = (
      idx: number,
      mask: number,
      capSum: number,
      darkCnt: number,
      nonTokenCnt: number,
      count: number
    ) => {
      if (capSum >= damage) {
        const tuple: [number, number, number, number] = [
          capSum - damage,
          darkCnt,
          nonTokenCnt,
          count,
        ];
        if (
          !bestTuple ||
          tuple[0] < bestTuple[0] ||
          (tuple[0] === bestTuple[0] && tuple[1] < bestTuple[1]) ||
          (tuple[0] === bestTuple[0] &&
            tuple[1] === bestTuple[1] &&
            tuple[2] < bestTuple[2]) ||
          (tuple[0] === bestTuple[0] &&
            tuple[1] === bestTuple[1] &&
            tuple[2] === bestTuple[2] &&
            tuple[3] < bestTuple[3])
        ) {
          bestTuple = tuple;
          bestMask = mask;
        }
        return;
      }
      if (idx >= n) return;
      if (
        bestTuple &&
        bestTuple[0] === 0 &&
        count >= bestTuple[3] &&
        darkCnt > bestTuple[1]
      ) {
        return;
      }

      const p = attachedPaints[idx];
      dfs(
        idx + 1,
        mask | (1 << idx),
        capSum + p.baseCapacity,
        darkCnt + (p.color === 'dark' ? 1 : 0),
        nonTokenCnt + (p.isToken ? 0 : 1),
        count + 1
      );
      dfs(idx + 1, mask, capSum, darkCnt, nonTokenCnt, count);
    };

    dfs(0, 0, 0, 0, 0, 0);
    const chosen: PaintInstance[] = [];
    for (let i = 0; i < n; i += 1) {
      if ((bestMask & (1 << i)) !== 0) {
        chosen.push(attachedPaints[i]);
      }
    }
    return chosen;
  }

  const ordered = [...attachedPaints].sort((a, b) => {
    if (a.isToken !== b.isToken) return a.isToken ? -1 : 1;
    if ((a.color === 'dark') !== (b.color === 'dark')) {
      return a.color === 'dark' ? 1 : -1;
    }
    return a.baseCapacity - b.baseCapacity;
  });
  const chosen: PaintInstance[] = [];
  let acc = 0;
  for (const p of ordered) {
    chosen.push(p);
    acc += p.baseCapacity;
    if (acc >= damage) break;
  }
  return chosen;
}

/* ============================================================================
 * ステータス動的計算・盤面判定
 * ========================================================================== */

function findIllustrationOwner(
  state: GameState,
  illustInstanceId: string
): PlayerId | null {
  if (state.players.p1.canvas.some((c) => c.instanceId === illustInstanceId)) {
    return 'p1';
  }
  if (state.players.p2.canvas.some((c) => c.instanceId === illustInstanceId)) {
    return 'p2';
  }
  return null;
}

export function computeIllustrationStats(
  state: GameState,
  illust: CanvasIllustration,
  cardMap?: Record<string, CardDefinition>
): ComputedIllustStats {
  if (illust.subtype === 'haikei') {
    return {
      atk: 0,
      def: 0,
      atkNotes: [],
      defNotes: [],
      lifeCapacity: illust.attachedPaints.reduce(
        (s, p) => s + p.baseCapacity,
        0
      ),
      hasPierce: false,
      maxAttacksPerTurn: 0,
    };
  }

  const owner = findIllustrationOwner(state, illust.instanceId);
  const magicStickerTotal = countAllStickersOnCanvas(state, 'magic');

  // 0以上の攻撃ふせん（威圧の書き換え対象）と、手動補助による負の補正値を分離
  let atkNotes: number[] = [];
  let negativeAtkAdjustments = 0;
  for (const n of illust.notes) {
    if (n.kind !== 'atk' || n.suppressed) continue;
    let val = n.value;
    if (
      n.source === 'base' &&
      illust.cardId === CARD_IDS.EAGLENIX &&
      isEffectActive(illust) &&
      owner
    ) {
      val = state.players[owner].hand.length;
    } else if (
      n.source === 'kakitasu' &&
      n.sourceCardId === CARD_IDS.SUTEKI_NA_STICK
    ) {
      val = magicStickerTotal;
    }
    if (val < 0) {
      negativeAtkAdjustments += val;
    } else {
      atkNotes.push(val);
    }
  }

  let defNotes: number[] = [];
  let negativeDefAdjustments = 0;
  for (const n of illust.notes) {
    if (n.kind !== 'def' || n.suppressed) continue;
    if (n.value < 0) {
      negativeDefAdjustments += n.value;
    } else {
      defNotes.push(n.value);
    }
  }

  // 武神ヤマト: 自身のかきたし1枚につき攻撃ふせん+1
  if (
    illust.cardId === CARD_IDS.BUSHIN_YAMATO &&
    isEffectActive(illust) &&
    illust.attachedKakitasu.length > 0
  ) {
    for (let i = 0; i < illust.attachedKakitasu.length; i += 1) {
      atkNotes.push(1);
    }
  }

  // ジャンヌダルク: わっかシール付きの自分のイラストすべてに ATK+1 / DEF+1
  if (owner && illust.stickers.includes('sticker_4')) {
    const jeanneCount = state.players[owner].canvas.filter(
      (c) => c.cardId === CARD_IDS.JEANNE_D_ARC && isEffectActive(c)
    ).length;
    for (let i = 0; i < jeanneCount; i += 1) {
      atkNotes.push(1);
      defNotes.push(1);
    }
  }

  let hasPierce = hasNaturalPierce(illust, cardMap);
  let maxAttacksPerTurn = 1;

  for (const mod of state.activeModifiers) {
    if (mod.targetIllustId && mod.targetIllustId !== illust.instanceId) {
      continue;
    }
    if (mod.type === 'SET_ALL_ATK_NOTES' && typeof mod.value === 'number') {
      atkNotes = atkNotes.map(() => mod.value as number);
    } else if (mod.type === 'ZERO_ALL_DEF_NOTES') {
      defNotes = defNotes.map(() => 0);
      negativeDefAdjustments = 0;
    } else if (
      mod.type === 'GRANT_PIERCE' &&
      mod.targetIllustId === illust.instanceId
    ) {
      hasPierce = true;
    } else if (
      mod.type === 'ALLOW_EXTRA_ATTACK' &&
      mod.targetIllustId === illust.instanceId
    ) {
      maxAttacksPerTurn += mod.value ?? 1;
    }
  }

  return {
    atk: Math.max(
      0,
      atkNotes.reduce((a, b) => a + b, 0) + negativeAtkAdjustments
    ),
    def: Math.max(
      0,
      defNotes.reduce((a, b) => a + b, 0) + negativeDefAdjustments
    ),
    atkNotes,
    defNotes,
    lifeCapacity: illust.attachedPaints.reduce(
      (s, p) => s + p.baseCapacity,
      0
    ),
    hasPierce,
    maxAttacksPerTurn,
  };
}

export function hasBlockingOpponentIllustration(
  state: GameState,
  defenderId: PlayerId
): boolean {
  return state.players[defenderId].canvas.some((c) => c.subtype !== 'haikei');
}

export function hasTauntOpponentIllustration(
  state: GameState,
  defenderId: PlayerId,
  cardMap?: Record<string, CardDefinition>
): boolean {
  return state.players[defenderId].canvas.some(
    (c) => c.subtype !== 'haikei' && hasTauntEffect(c, cardMap)
  );
}

function checkLifeZeroWinner(state: GameState): GameState {
  if (state.winner) return state;
  const p1Zero = state.players.p1.life.length === 0;
  const p2Zero = state.players.p2.life.length === 0;
  if (p1Zero && !p2Zero) {
    return appendLogImmutable(
      { ...state, winner: 'p2', winReason: 'life_zero' },
      'system',
      'P1のライフが0になりました。P2の勝利です！'
    );
  }
  if (p2Zero && !p1Zero) {
    return appendLogImmutable(
      { ...state, winner: 'p1', winReason: 'life_zero' },
      'system',
      'P2のライフが0になりました。P1の勝利です！'
    );
  }
  if (p1Zero && p2Zero) {
    const winner = getOpponentId(state.activePlayer);
    return appendLogImmutable(
      { ...state, winner, winReason: 'life_zero' },
      'system',
      `双方のライフが同時に0になりました。${winner.toUpperCase()}の勝利です。`
    );
  }
  return state;
}

/* ============================================================================
 * 初期化・ドロー・ライフ補充
 * ========================================================================== */

export function createInitialGameState(params: {
  format: GameFormat;
  p1Deck: DeckList;
  p2Deck: DeckList;
  firstPlayer?: PlayerId;
  rng?: () => number;
}): GameState {
  const rng = params.rng ?? Math.random;
  const firstPlayer: PlayerId =
    params.firstPlayer ?? (rng() < 0.5 ? 'p1' : 'p2');

  const buildPlayer = (deck: DeckList, tag: PlayerId): PlayerState => {
    const storageAll: CardInstance[] = shuffleArray(
      deck.cardIds.map((cardId, idx) => ({
        instanceId: `${tag}_card_${idx}_${nextUid('c')}`,
        cardId,
      })),
      rng
    );
    const initialHand = storageAll.slice(0, 4);
    const remainingStorage = storageAll.slice(4);
    const life = shuffleArray(
      deck.paintIds.map((paintId, idx) =>
        createPaintInstance(paintId, false, `${tag}_life_${idx}_${nextUid('l')}`)
      ),
      rng
    );

    return {
      storage: remainingStorage,
      hand: initialHand,
      life,
      palette: [],
      canvas: [],
      garbageCards: [],
      garbagePaints: [],
      hasChargedLifeThisTurn: false,
      lifeChargeStepDone: tag !== firstPlayer || life.length === 0,
      hasUsedItemThisTurn: false,
    };
  };

  const initialState: GameState = {
    schemaVersion: ENGINE_SCHEMA_VERSION,
    stateVersion: 1,
    format: params.format,
    turnNumber: 1,
    firstPlayer,
    activePlayer: firstPlayer,
    winner: null,
    winReason: null,
    players: {
      p1: buildPlayer(params.p1Deck, 'p1'),
      p2: buildPlayer(params.p2Deck, 'p2'),
    },
    promptQueue: [],
    pendingPrompt: null,
    activeModifiers: [],
    lastAction: null,
    log: [],
  };

  return appendLogImmutable(
    initialState,
    'system',
    `対戦開始（${params.format === 'sketch' ? 'スケッチ' : 'デッサン'}ルール）。先攻: ${firstPlayer.toUpperCase()}（先攻1ターン目はドロー不可${ENGINE_CONFIG.allowFirstTurnAttack ? '' : '・攻撃不可'}）。`
  );
}

export function drawCardFromStorage(
  state: GameState,
  playerId: PlayerId,
  count = 1,
  cardMap?: Record<string, CardDefinition>
): GameState {
  let next = cloneState(state);
  for (let i = 0; i < count; i += 1) {
    if (next.winner) break;
    const p = next.players[playerId];
    if (p.storage.length === 0) {
      const winner = getOpponentId(playerId);
      next.winner = winner;
      next.winReason = 'deck_out';
      next = appendLogImmutable(
        next,
        'system',
        `${playerId.toUpperCase()}がデッキからカードを引けなくなりました。${winner.toUpperCase()}の勝利です！`
      );
      break;
    }
    const [drawn, ...rest] = p.storage;
    p.storage = rest;
    p.hand.push(drawn);

    // ビックリコウモリ等のドロー時誘発（onCardDrawn）
    if (cardMap && cardMap[drawn.cardId]) {
      const cardDef = cardMap[drawn.cardId];
      const effectDef = resolveCardEffect(cardDef);
      if (effectDef?.triggers.onCardDrawn) {
        const res = effectDef.triggers.onCardDrawn({
          state: next,
          actor: playerId,
          sourceCard: cardDef,
          sourceCardInstanceId: drawn.instanceId,
          helpers: buildEffectHelpers(cardMap),
        });
        if (res.ok) {
          next = checkLifeZeroWinner(res.state);
        }
      }
    }
  }
  return next;
}

export function chargeLifeToPalette(
  state: GameState,
  playerId: PlayerId
): EngineActionResult {
  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }
  const player = state.players[playerId];
  if (player.hasChargedLifeThisTurn || player.lifeChargeStepDone) {
    return {
      ok: false,
      state,
      error: '絵具の補充はターン開始時にのみ行えます。',
    };
  }
  if (player.life.length === 0) {
    return { ok: false, state, error: 'ライフ束に絵具がありません。' };
  }

  let next = cloneState(state);
  const p = next.players[playerId];
  const [topPaint, ...restLife] = p.life;
  p.life = restLife;
  p.palette.push({ ...topPaint, faceUp: true });
  p.hasChargedLifeThisTurn = true;
  p.lifeChargeStepDone = true;
  next = appendLogImmutable(
    next,
    playerId,
    `${playerId.toUpperCase()}がライフから絵具（${topPaint.color}:${topPaint.baseCapacity}）をパレットへ補充。`
  );
  next = withLastAction(next, {
    actor: playerId,
    type: 'charge_life',
    title: '💧 絵具を補充',
    subtitle: `${playerId.toUpperCase()} がライフから容量${topPaint.baseCapacity}の絵具をパレットへ置いた`,
  });
  next = checkLifeZeroWinner(next);
  return { ok: true, state: bumpVersion(next) };
}

export function skipLifeChargeToPalette(
  state: GameState,
  playerId: PlayerId
): EngineActionResult {
  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }
  const player = state.players[playerId];
  if (player.hasChargedLifeThisTurn || player.lifeChargeStepDone) {
    return { ok: true, state };
  }

  let next = cloneState(state);
  next.players[playerId].lifeChargeStepDone = true;
  next = appendLogImmutable(
    next,
    playerId,
    `${playerId.toUpperCase()}はターン開始時の絵具補充を行わなかった。`
  );
  return { ok: true, state: bumpVersion(next) };
}

/* ============================================================================
 * 内部トリガー処理（天の泉・破壊時効果・再生の大樹・渓谷）
 * ========================================================================== */

function triggerTenNoIzumiIfApplicable(
  state: GameState,
  drawnIllustOwner: PlayerId,
  drawnIllustId: string,
  usedPaints: readonly PaintInstance[],
  cardMap: Record<string, CardDefinition>
): GameState {
  if (usedPaints.length === 0) return state;
  const onlyRealWhitePaints = usedPaints.every(
    (p) => !p.isToken && p.color === 'white'
  );
  if (!onlyRealWhitePaints) return state;

  let izumiCount = 0;
  for (const pid of ['p1', 'p2'] as const) {
    for (const c of state.players[pid].canvas) {
      if (c.cardId === CARD_IDS.TEN_NO_IZUMI && isEffectActive(c)) {
        izumiCount += 1;
      }
    }
  }
  if (izumiCount === 0) return state;

  let next = cloneState(state);
  const target = next.players[drawnIllustOwner].canvas.find(
    (c) => c.instanceId === drawnIllustId
  );
  if (!target) return state;

  for (let i = 0; i < izumiCount; i += 1) {
    target.stickers.push('sticker_4');
  }
  const tName = cardMap[target.cardId]?.name ?? target.cardId;
  return appendLogImmutable(
    next,
    drawnIllustOwner,
    `「天の泉」の効果！白絵具のみで描かれた「${tName}」に「わっか」シールを${izumiCount}枚貼った！`
  );
}

function destroyIllustrationInternal(
  state: GameState,
  owner: PlayerId,
  illustInstanceId: string,
  cardMap: Record<string, CardDefinition>,
  options?: {
    destroyedByAttack?: boolean;
    attackerOwner?: PlayerId;
    attackerIllustId?: string;
    sealAttachedPaints?: boolean;
  }
): GameState {
  let next = cloneState(state);
  const p = next.players[owner];
  const idx = p.canvas.findIndex((c) => c.instanceId === illustInstanceId);
  if (idx === -1) return next;

  const [removed] = p.canvas.splice(idx, 1);
  const removedName = cardMap[removed.cardId]?.name ?? removed.cardId;

  next.activeModifiers = next.activeModifiers.filter(
    (m) => m.targetIllustId !== removed.instanceId
  );

  p.garbageCards.unshift({
    instanceId: removed.instanceId,
    cardId: removed.cardId,
  });
  for (const kaki of removed.attachedKakitasu) {
    p.garbageCards.unshift({
      instanceId: kaki.instanceId,
      cardId: kaki.cardId,
    });
  }

  for (const pt of removed.attachedPaints) {
    if (pt.isToken) continue;
    if (options?.sealAttachedPaints) {
      p.garbagePaints.push({ ...pt, faceUp: false, sealed: true });
    } else {
      p.garbagePaints.unshift({ ...pt, faceUp: true, sealed: false });
    }
  }

  next = appendLogImmutable(
    next,
    'system',
    `「${removedName}」はゴミ箱へ送られた！`
  );

  const helpers = buildEffectHelpers(cardMap);

  // 1) 破壊されたイラスト自身の onDestroy 効果
  const removedDef = cardMap[removed.cardId];
  if (removedDef && isEffectActive(removed)) {
    const effectDef = resolveCardEffect(removedDef);
    if (effectDef?.triggers.onDestroy) {
      const res = effectDef.triggers.onDestroy({
        state: next,
        actor: owner,
        sourceCard: removedDef,
        sourceIllustId: removed.instanceId,
        destroyedIllust: removed,
        helpers,
      });
      if (res.ok) {
        next = checkLifeZeroWinner(res.state);
      }
    }
  }

  // 2) 再生の大樹（はいけい）：はっぱシール枚数だけゴミ箱から絵具を選んでパレットに裏側で加える
  const leafCount = removed.stickers.filter((s) => s === 'forest').length;
  if (leafCount > 0 && !next.winner) {
    const taijuCount = next.players[owner].canvas.filter(
      (c) => c.cardId === CARD_IDS.SAISEI_NO_TAIJU && isEffectActive(c)
    ).length;
    if (taijuCount > 0) {
      const validGarbagePaints = next.players[owner].garbagePaints.filter(
        (pt) => !pt.isToken
      );
      const recoverCount = Math.min(
        leafCount * taijuCount,
        validGarbagePaints.length
      );
      if (recoverCount > 0) {
        next = enqueuePendingPromptImmutable(next, {
          playerId: owner,
          sourceCardId: CARD_IDS.SAISEI_NO_TAIJU,
          kind: 'select_garbage_paint',
          message: `「再生の大樹」の効果：貼られていた「はっぱ」シール（${leafCount}枚）により、自分のゴミ箱から絵具を${recoverCount}枚選んでパレットに裏側で加えてください。`,
          minCount: recoverCount,
          maxCount: recoverCount,
          payload: {
            action: 'saisei_no_taiju',
            leafCount,
          },
        });
        next = appendLogImmutable(
          next,
          owner,
          `「再生の大樹」の効果誘発！自分のゴミ箱から絵具を${recoverCount}枚選択してください。`
        );
      }
    }
  }

  // 3) 渓谷（はいけい）
  if (
    options?.destroyedByAttack &&
    options.attackerOwner &&
    options.attackerIllustId &&
    !next.winner
  ) {
    let keikokuCount = 0;
    for (const pid of ['p1', 'p2'] as const) {
      for (const c of next.players[pid].canvas) {
        if (c.cardId === CARD_IDS.KEIKOKU && isEffectActive(c)) {
          keikokuCount += 1;
        }
      }
    }
    if (keikokuCount > 0) {
      const attacker = next.players[options.attackerOwner].canvas.find(
        (c) => c.instanceId === options.attackerIllustId
      );
      const dragonStickers = attacker
        ? attacker.stickers.filter((s) => s === 'sticker_5').length
        : 0;
      if (dragonStickers > 0) {
        const bonus = getMadouZoufukukiBonus(next, options.attackerOwner);
        for (let i = 0; i < keikokuCount; i += 1) {
          if (next.winner) break;
          const dmg = dragonStickers + bonus;
          next = applyDirectDamageToIllustrator(next, owner, dmg);
          next = appendLogImmutable(
            next,
            options.attackerOwner,
            `「渓谷」の効果発動！攻撃側の「ドラゴン」シール${dragonStickers}枚分（計${dmg}）のダメージを ${owner.toUpperCase()} に与えた！`
          );
        }
      }
    }
  }

  return next;
}

/* ============================================================================
 * イラストを描く・かきたし
 * ========================================================================== */

export function drawIllustrationToCanvas(
  state: GameState,
  params: {
    playerId: PlayerId;
    handInstanceId: string;
    selectedPalettePaintIds: string[];
    targetKakitasuIllustId?: string;
    targetIllustId?: string;
    targetOwner?: PlayerId;
    selectedIds?: string[];
    cardMap: Record<string, CardDefinition>;
    recipeOptions?: RecipeEvaluationOptions;
  }
): EngineActionResult {
  const {
    playerId,
    handInstanceId,
    selectedPalettePaintIds,
    targetKakitasuIllustId,
    targetIllustId,
    targetOwner,
    selectedIds,
    cardMap,
    recipeOptions,
  } = params;

  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }

  const player = state.players[playerId];
  const cardInst = player.hand.find((c) => c.instanceId === handInstanceId);
  if (!cardInst) {
    return { ok: false, state, error: '指定されたカードが手札に見つかりません。' };
  }
  const cardDef = cardMap[cardInst.cardId];
  if (!cardDef || cardDef.category !== 'illust') {
    return { ok: false, state, error: 'イラストカード以外は描けません。' };
  }

  const subtype = cardDef.subtype ?? 'normal';

  const ignoreModIndex = state.activeModifiers.findIndex(
    (m) => m.owner === playerId && m.type === 'IGNORE_NEXT_DRAW_RECIPE'
  );
  const hyakkiActive = isHyakkiYakouActive(state);
  const effectiveRecipeOptions: RecipeEvaluationOptions = {
    ...recipeOptions,
    ignoreRecipe:
      Boolean(recipeOptions?.ignoreRecipe) || ignoreModIndex !== -1,
    treatTokenAsColor:
      recipeOptions?.treatTokenAsColor ??
      (hyakkiActive ? 'magenta' : undefined),
  };

  const uniquePaintIds = Array.from(new Set(selectedPalettePaintIds));
  const selectedPaints: PaintInstance[] = [];
  for (const pid of uniquePaintIds) {
    const found = player.palette.find((p) => p.instanceId === pid);
    if (!found) {
      return { ok: false, state, error: 'パレットに存在しない絵具が選択されました。' };
    }
    selectedPaints.push(found);
  }

  const evalRes = evaluatePaletteForRecipe(
    selectedPaints,
    cardDef.recipe,
    effectiveRecipeOptions
  );
  if (!evalRes.ok) {
    return { ok: false, state, error: evalRes.reason };
  }

  if (subtype === 'kakitasu') {
    if (!targetKakitasuIllustId) {
      return {
        ok: false,
        state,
        error: '「かきたし」カードは対象となるキャンバス上のイラストを1枚選択してください。',
      };
    }
    const target = player.canvas.find(
      (c) => c.instanceId === targetKakitasuIllustId
    );
    if (!target) {
      return {
        ok: false,
        state,
        error: '「かきたし」の対象イラストがキャンバスに見つかりません。',
      };
    }
    if (target.subtype === 'haikei' && !ENGINE_CONFIG.allowKakitasuOnHaikei) {
      return {
        ok: false,
        state,
        error: '「はいけい」イラストには「かきたし」できません。',
      };
    }
    const requiredTag = KAKITASU_REQUIRED_TAG_BY_CARD_ID[cardDef.id];
    if (requiredTag) {
      const targetDef = cardMap[target.cardId];
      const hasRequiredTag =
        Boolean(targetDef?.tags.includes(requiredTag)) ||
        target.attachedKakitasu.some((k) =>
          Boolean(cardMap[k.cardId]?.tags.includes(requiredTag))
        );
      if (!hasRequiredTag) {
        return {
          ok: false,
          state,
          error: `「${cardDef.name}」は「${requiredTag}」タグふせんがあるイラストにのみ描き足せます。`,
        };
      }
    }
  }

  let next = cloneState(state);
  const p = next.players[playerId];
  const selectedIdSet = new Set(uniquePaintIds);

  p.hand = p.hand.filter((c) => c.instanceId !== handInstanceId);
  const movedPaints = p.palette.filter((pt) => selectedIdSet.has(pt.instanceId));
  p.palette = p.palette.filter((pt) => !selectedIdSet.has(pt.instanceId));

  if (ignoreModIndex !== -1) {
    const mod = next.activeModifiers[ignoreModIndex];
    if (mod.duration === 'untilConsumed') {
      next.activeModifiers.splice(ignoreModIndex, 1);
    }
  }

  let drawnIllustId: string;

  if (subtype === 'kakitasu' && targetKakitasuIllustId) {
    const target = p.canvas.find((c) => c.instanceId === targetKakitasuIllustId)!;
    drawnIllustId = target.instanceId;
    target.attachedKakitasu.push({
      instanceId: cardInst.instanceId,
      cardId: cardInst.cardId,
    });
    target.attachedPaints.push(...movedPaints);
    for (const v of cardDef.baseAtkNotes) {
      target.notes.push({
        id: nextUid('note'),
        kind: 'atk',
        value: v,
        source: 'kakitasu',
        sourceCardId: cardDef.id,
        duration: 'permanent',
      });
    }
    for (const v of cardDef.baseDefNotes) {
      target.notes.push({
        id: nextUid('note'),
        kind: 'def',
        value: v,
        source: 'kakitasu',
        sourceCardId: cardDef.id,
        duration: 'permanent',
      });
    }
    const baseName = cardMap[target.cardId]?.name ?? target.cardId;
    next = appendLogImmutable(
      next,
      playerId,
      `${playerId.toUpperCase()}が「${baseName}」に「${cardDef.name}」をかきたし（追加絵具容量+${evalRes.totalCapacity}）。`
    );
    next = withLastAction(next, {
      actor: playerId,
      type: 'kakitasu',
      cardId: cardDef.id,
      targetCardId: target.cardId,
      targetIllustId: target.instanceId,
      title: '➕ かきたし！',
      subtitle: `「${baseName}」に「${cardDef.name}」を重ねた（ライフ+${evalRes.totalCapacity}）`,
    });
  } else {
    const notes: StatNote[] =
      subtype === 'haikei'
        ? []
        : [
            ...cardDef.baseAtkNotes.map((v): StatNote => ({
              id: nextUid('note'),
              kind: 'atk',
              value: v,
              source: 'base',
              sourceCardId: cardDef.id,
              duration: 'permanent',
            })),
            ...cardDef.baseDefNotes.map((v): StatNote => ({
              id: nextUid('note'),
              kind: 'def',
              value: v,
              source: 'base',
              sourceCardId: cardDef.id,
              duration: 'permanent',
            })),
          ];

    const newIllust: CanvasIllustration = {
      instanceId: cardInst.instanceId,
      cardId: cardInst.cardId,
      subtype,
      attachedPaints: movedPaints,
      attachedKakitasu: [],
      notes,
      stickers: [],
      hasAttackedThisTurn: false,
      attacksUsedThisTurn: 0,
      attackedTargetIdsThisTurn: [],
      activatedEffectIdsThisTurn: [],
      effectNegated: false,
      drawnTurn: next.turnNumber,
    };
    p.canvas.push(newIllust);
    drawnIllustId = newIllust.instanceId;
    next = appendLogImmutable(
      next,
      playerId,
      `${playerId.toUpperCase()}が${subtype === 'haikei' ? 'はいけい' : 'イラスト'}「${cardDef.name}」を描いた（ライフ容量 ${evalRes.totalCapacity}）。`
    );
    next = withLastAction(next, {
      actor: playerId,
      type: 'draw_illust',
      cardId: cardDef.id,
      targetIllustId: newIllust.instanceId,
      title:
        subtype === 'haikei' ? '🏞 はいけいを描いた！' : '🎨 イラストを描いた！',
      subtitle: `「${cardDef.name}」（ライフ容量 ${evalRes.totalCapacity}）`,
    });
  }

  next = triggerTenNoIzumiIfApplicable(
    next,
    playerId,
    drawnIllustId,
    movedPaints,
    cardMap
  );

  const effectDef = resolveCardEffect(cardDef);
  if (effectDef?.triggers.onDraw) {
    const effRes = effectDef.triggers.onDraw({
      state: next,
      actor: playerId,
      sourceCard: cardDef,
      sourceIllustId: drawnIllustId,
      targetIllustId,
      targetOwner,
      selectedIds,
      drawnPaints: movedPaints,
      helpers: buildEffectHelpers(cardMap),
    });
    if (effRes.ok) {
      next = checkLifeZeroWinner(effRes.state);
    }
  }

  return { ok: true, state: bumpVersion(next) };
}

/* ============================================================================
 * 効果ハンドラへ注入するヘルパー群（個別 cards/*.ts が利用）
 * ========================================================================== */

function buildEffectHelpers(
  cardMap: Record<string, CardDefinition>
): EffectEngineHelpers {
  return {
    enqueuePrompt: (st, prompt) => enqueuePendingPromptImmutable(st, prompt),
    getCardDef: (cardId) => cardMap[cardId],
    getOpponentId,
    computeStats: (st, illust) => computeIllustrationStats(st, illust, cardMap),
    getEffectDamageBonus: (st, actor) => getMadouZoufukukiBonus(st, actor),
    drawCards: (st, pid, count) => drawCardFromStorage(st, pid, count, cardMap),

    addStatNote: (st, owner, illustInstanceId, note) => {
      const next = cloneState(st);
      const target = next.players[owner].canvas.find(
        (c) => c.instanceId === illustInstanceId
      );
      if (target && target.subtype !== 'haikei') {
        target.notes.push({ ...note, id: nextUid('note') });
      }
      return next;
    },

    attachSticker: (st, owner, illustInstanceId, stickerId) => {
      const next = cloneState(st);
      const target = next.players[owner].canvas.find(
        (c) => c.instanceId === illustInstanceId
      );
      if (target) {
        target.stickers.push(stickerId);
      }
      return next;
    },

    removeSticker: (st, owner, illustInstanceId, stickerId, count = 1) => {
      const next = cloneState(st);
      const target = next.players[owner].canvas.find(
        (c) => c.instanceId === illustInstanceId
      );
      if (target) {
        let remain = count;
        target.stickers = target.stickers.filter((s) => {
          if (s === stickerId && remain > 0) {
            remain -= 1;
            return false;
          }
          return true;
        });
      }
      return next;
    },

    addModifier: (st, modifier) => {
      const next = cloneState(st);
      next.activeModifiers.push({ ...modifier, id: nextUid('mod') });
      return next;
    },

    moveTopLifeToPalette: (st, pid, count, opts) => {
      const faceUp = opts?.faceUp ?? true;
      let next = cloneState(st);
      const p = next.players[pid];
      for (let i = 0; i < count; i += 1) {
        if (p.life.length === 0) break;
        const [top, ...rest] = p.life;
        p.life = rest;
        p.palette.push({ ...top, faceUp });
      }
      return checkLifeZeroWinner(next);
    },

    sealTopLife: (st, pid, count) => {
      let next = cloneState(st);
      const p = next.players[pid];
      for (let i = 0; i < count; i += 1) {
        if (p.life.length === 0) break;
        const [top, ...rest] = p.life;
        p.life = rest;
        p.garbagePaints.push({ ...top, faceUp: false, sealed: true });
      }
      return checkLifeZeroWinner(next);
    },

    revealTopLifeAndBranch: (st, pid, matchColor) => {
      let next = cloneState(st);
      const p = next.players[pid];
      if (p.life.length === 0) {
        return { state: next, matched: false };
      }
      const [top, ...rest] = p.life;
      p.life = rest;
      const matched = !top.isToken && top.color === matchColor;
      if (matched) {
        p.palette.push({ ...top, faceUp: false });
      } else {
        p.garbagePaints.push({ ...top, faceUp: false, sealed: true });
      }
      next = checkLifeZeroWinner(next);
      return { state: next, matched, paint: top };
    },

    addTokenToPalette: (st, pid, count) => {
      const next = cloneState(st);
      for (let i = 0; i < count; i += 1) {
        next.players[pid].palette.push(createTokenPaint());
      }
      return next;
    },

    addPaintsToIllustration: (st, owner, illustInstanceId, paints) => {
      const next = cloneState(st);
      const target = next.players[owner].canvas.find(
        (c) => c.instanceId === illustInstanceId
      );
      if (target) {
        target.attachedPaints.push(
          ...paints.map((pt) => ({ ...pt, faceUp: true, sealed: false }))
        );
      }
      return next;
    },

    addTokensToIllustration: (st, owner, illustInstanceId, count) => {
      const next = cloneState(st);
      const target = next.players[owner].canvas.find(
        (c) => c.instanceId === illustInstanceId
      );
      if (target) {
        for (let i = 0; i < count; i += 1) {
          target.attachedPaints.push(createTokenPaint());
        }
      }
      return next;
    },

    moveTopLifeToIllustration: (st, actor, targetOwner, targetIllustId) => {
      let next = cloneState(st);
      const actorP = next.players[actor];
      const target = next.players[targetOwner].canvas.find(
        (c) => c.instanceId === targetIllustId
      );
      if (!target || actorP.life.length === 0) return next;
      const [top, ...rest] = actorP.life;
      actorP.life = rest;
      target.attachedPaints.push({ ...top, faceUp: true, sealed: false });
      return checkLifeZeroWinner(next);
    },

    removePaintsFromIllustration: (
      st,
      owner,
      illustInstanceId,
      count,
      destination,
      preferredPaintIds
    ) => {
      let next = cloneState(st);
      const p = next.players[owner];
      const target = p.canvas.find((c) => c.instanceId === illustInstanceId);
      if (!target || target.attachedPaints.length === 0 || count <= 0) {
        return { state: next, removedCount: 0, destroyed: false };
      }

      const toRemove: PaintInstance[] = [];
      const chosenIds = new Set<string>();

      if (preferredPaintIds && preferredPaintIds.length > 0) {
        for (const pid of preferredPaintIds) {
          if (toRemove.length >= count) break;
          const found = target.attachedPaints.find(
            (pt) => pt.instanceId === pid && !chosenIds.has(pt.instanceId)
          );
          if (found) {
            toRemove.push(found);
            chosenIds.add(found.instanceId);
          }
        }
      }
      if (toRemove.length < count) {
        const remaining = target.attachedPaints
          .filter((pt) => !chosenIds.has(pt.instanceId))
          .sort((a, b) => b.baseCapacity - a.baseCapacity);
        for (const pt of remaining) {
          if (toRemove.length >= count) break;
          toRemove.push(pt);
          chosenIds.add(pt.instanceId);
        }
      }

      target.attachedPaints = target.attachedPaints.filter(
        (pt) => !chosenIds.has(pt.instanceId)
      );

      for (const pt of toRemove) {
        if (pt.isToken) continue;
        if (destination === 'garbage') {
          p.garbagePaints.unshift({ ...pt, faceUp: true, sealed: false });
        } else {
          p.palette.push({ ...pt, faceUp: false, sealed: false });
        }
      }

      let destroyed = false;
      if (target.attachedPaints.length === 0) {
        destroyed = true;
        next = destroyIllustrationInternal(next, owner, illustInstanceId, cardMap);
      }

      return { state: next, removedCount: toRemove.length, destroyed };
    },

    destroyIllustration: (st, owner, illustInstanceId, options) =>
      destroyIllustrationInternal(st, owner, illustInstanceId, cardMap, options),

    stripAddedNotesAndStickers: (st, owner, illustInstanceId) => {
      const next = cloneState(st);
      const target = next.players[owner].canvas.find(
        (c) => c.instanceId === illustInstanceId
      );
      if (!target) {
        return {
          state: next,
          removedNotes: 0,
          removedStickers: 0,
          removedMods: 0,
        };
      }
      const beforeNotes = target.notes.length;
      target.notes = target.notes.filter((n) => n.source !== 'added');
      const removedNotes = beforeNotes - target.notes.length;

      const removedStickers = target.stickers.length;
      target.stickers = [];

      const beforeMods = next.activeModifiers.length;
      next.activeModifiers = next.activeModifiers.filter(
        (m) => m.targetIllustId !== target.instanceId
      );
      const removedMods = beforeMods - next.activeModifiers.length;

      return { state: next, removedNotes, removedStickers, removedMods };
    },

    searchStorageToHand: (st, pid, categoryFilter, preferredInstanceId) => {
      const next = cloneState(st);
      const p = next.players[pid];
      const matches = (ci: CardInstance) => {
        if (categoryFilter === 'any') return true;
        return cardMap[ci.cardId]?.category === categoryFilter;
      };

      let idx = -1;
      if (preferredInstanceId) {
        idx = p.storage.findIndex(
          (c) => c.instanceId === preferredInstanceId && matches(c)
        );
      }
      if (idx === -1) {
        idx = p.storage.findIndex(matches);
      }
      if (idx === -1) {
        p.storage = shuffleArray(p.storage);
        return { state: next };
      }

      const [picked] = p.storage.splice(idx, 1);
      p.hand.push(picked);
      p.storage = shuffleArray(p.storage);
      return { state: next, foundCard: cardMap[picked.cardId] };
    },

    recoverGarbageCardToHand: (st, pid, categoryFilter, preferredInstanceId) => {
      const next = cloneState(st);
      const p = next.players[pid];
      const matches = (ci: CardInstance) => {
        if (categoryFilter === 'any') return true;
        return cardMap[ci.cardId]?.category === categoryFilter;
      };

      let idx = -1;
      if (preferredInstanceId) {
        idx = p.garbageCards.findIndex(
          (c) => c.instanceId === preferredInstanceId && matches(c)
        );
      }
      if (idx === -1) {
        idx = p.garbageCards.findIndex(matches);
      }
      if (idx === -1) {
        return { state: next };
      }

      const [picked] = p.garbageCards.splice(idx, 1);
      p.hand.push(picked);
      return { state: next, foundCard: cardMap[picked.cardId] };
    },

    returnGarbageCardToStorageBottom: (st, pid, preferredInstanceId) => {
      const next = cloneState(st);
      const p = next.players[pid];
      if (p.garbageCards.length === 0) return { state: next };

      let idx = preferredInstanceId
        ? p.garbageCards.findIndex((c) => c.instanceId === preferredInstanceId)
        : 0;
      if (idx === -1) idx = 0;

      const [picked] = p.garbageCards.splice(idx, 1);
      p.storage.push(picked);
      return { state: next, foundCard: cardMap[picked.cardId] };
    },

    discardHandCards: (st, pid, count, opts) => {
      let next = cloneState(st);
      let discardedCount = 0;
      const discardedInstances: CardInstance[] = [];

      for (let i = 0; i < count; i += 1) {
        const p = next.players[pid];
        if (p.hand.length === 0) break;

        let idx = -1;
        if (opts?.random) {
          idx = Math.floor(Math.random() * p.hand.length);
        } else if (opts?.preferredInstanceIds?.length) {
          for (const pref of opts.preferredInstanceIds) {
            const foundIdx = p.hand.findIndex((c) => c.instanceId === pref);
            if (foundIdx !== -1) {
              idx = foundIdx;
              break;
            }
          }
        }
        if (idx === -1) {
          idx = p.hand.findIndex(
            (c) =>
              c.cardId === CARD_IDS.PHOENIX ||
              c.cardId === CARD_IDS.SHIPPUU_WYVERN
          );
          if (idx === -1) idx = p.hand.length - 1;
        }

        const [discarded] = p.hand.splice(idx, 1);
        p.garbageCards.unshift(discarded);
        discardedCount += 1;
        discardedInstances.push(discarded);
      }

      const helpers = buildEffectHelpers(cardMap);
      for (const inst of discardedInstances) {
        const def = cardMap[inst.cardId];
        if (!def) continue;
        const eff = resolveCardEffect(def);
        if (eff?.triggers.onDiscard) {
          const res = eff.triggers.onDiscard({
            state: next,
            actor: pid,
            sourceCard: def,
            sourceCardInstanceId: inst.instanceId,
            helpers,
          });
          if (res.ok) {
            next = checkLifeZeroWinner(res.state);
          }
        }
      }

      return { state: next, discardedCount };
    },

    sealExactCapacityFromGarbage: (
      st,
      pid,
      targetCapacity,
      preferredPaintIds
    ) => {
      const next = cloneState(st);
      const p = next.players[pid];
      const faceUpPool = p.garbagePaints.filter((pt) => pt.faceUp && !pt.sealed);

      let chosen: PaintInstance[] | null = null;
      if (preferredPaintIds && preferredPaintIds.length > 0) {
        const idSet = new Set(preferredPaintIds);
        const picked = faceUpPool.filter((pt) => idSet.has(pt.instanceId));
        const sum = picked.reduce((s, pt) => s + pt.baseCapacity, 0);
        if (sum === targetCapacity) {
          chosen = picked;
        }
      }
      if (!chosen) {
        chosen = findExactCapacitySubset(faceUpPool, targetCapacity);
      }
      if (!chosen) {
        return {
          ok: false,
          state: st,
          error: `ゴミ箱の表側絵具から合計容量ちょうど${targetCapacity}になる組み合わせがありません。`,
        };
      }

      const chosenSet = new Set(chosen.map((pt) => pt.instanceId));
      const remaining: PaintInstance[] = [];
      const newlySealed: PaintInstance[] = [];
      for (const pt of p.garbagePaints) {
        if (chosenSet.has(pt.instanceId)) {
          newlySealed.push({ ...pt, faceUp: false, sealed: true });
        } else {
          remaining.push(pt);
        }
      }
      p.garbagePaints = [...remaining, ...newlySealed];
      return { ok: true, state: next };
    },

    unsealExactCapacityFromGarbage: (
      st,
      pid,
      targetCapacity,
      preferredPaintIds
    ) => {
      const next = cloneState(st);
      const p = next.players[pid];
      const sealedPool = p.garbagePaints.filter((pt) => pt.sealed || !pt.faceUp);

      let chosen: PaintInstance[] | null = null;
      if (preferredPaintIds && preferredPaintIds.length > 0) {
        const idSet = new Set(preferredPaintIds);
        const picked = sealedPool.filter((pt) => idSet.has(pt.instanceId));
        const sum = picked.reduce((s, pt) => s + pt.baseCapacity, 0);
        if (sum === targetCapacity) {
          chosen = picked;
        }
      }
      if (!chosen) {
        chosen = findExactCapacitySubset(sealedPool, targetCapacity);
      }
      if (!chosen) {
        return {
          ok: false,
          state: st,
          error: `ゴミ箱の封彩済み絵具から合計容量ちょうど${targetCapacity}になる組み合わせがありません。`,
        };
      }

      const chosenSet = new Set(chosen.map((pt) => pt.instanceId));
      const newlyFaceUp: PaintInstance[] = [];
      const rest: PaintInstance[] = [];
      for (const pt of p.garbagePaints) {
        if (chosenSet.has(pt.instanceId)) {
          newlyFaceUp.push({ ...pt, faceUp: true, sealed: false });
        } else {
          rest.push(pt);
        }
      }
      p.garbagePaints = [...newlyFaceUp, ...rest];
      return { ok: true, state: next };
    },

    returnGarbagePaintsToLife: (st, pid, maxCapacity, preferredPaintIds) => {
      const next = cloneState(st);
      const p = next.players[pid];
      const pool = p.garbagePaints.filter((pt) => !pt.isToken);
      if (pool.length === 0) {
        return { state: next, restoredCount: 0, restoredCapacity: 0 };
      }

      let chosen: PaintInstance[] = [];
      if (preferredPaintIds && preferredPaintIds.length > 0) {
        const idSet = new Set(preferredPaintIds);
        const picked = pool.filter((pt) => idSet.has(pt.instanceId));
        const sum = picked.reduce((s, pt) => s + pt.baseCapacity, 0);
        if (picked.length > 0 && sum <= maxCapacity) {
          chosen = picked;
        }
      }
      if (chosen.length === 0) {
        // 封彩済み絵具を優先して容量合計6以下に最大化する
        const ordered = [...pool].sort((a, b) => {
          const sa = a.sealed || !a.faceUp ? 0 : 1;
          const sb = b.sealed || !b.faceUp ? 0 : 1;
          if (sa !== sb) return sa - sb;
          return b.baseCapacity - a.baseCapacity;
        });
        chosen = findBestUpToCapacitySubset(ordered, maxCapacity);
      }

      const chosenSet = new Set(chosen.map((pt) => pt.instanceId));
      p.garbagePaints = p.garbagePaints.filter(
        (pt) => !chosenSet.has(pt.instanceId)
      );
      for (const pt of chosen) {
        p.life.push({ ...pt, faceUp: false, sealed: false });
      }
      p.life = shuffleArray(p.life);

      const restoredCapacity = chosen.reduce((s, pt) => s + pt.baseCapacity, 0);
      return {
        state: next,
        restoredCount: chosen.length,
        restoredCapacity,
      };
    },

    moveGarbagePaintsToPaletteFaceDown: (st, pid, count, preferredPaintIds) => {
      const next = cloneState(st);
      const p = next.players[pid];
      const pool = p.garbagePaints.filter((pt) => !pt.isToken);
      if (pool.length === 0 || count <= 0) {
        return { state: next, movedCount: 0 };
      }

      const chosen: PaintInstance[] = [];
      const chosenSet = new Set<string>();
      if (preferredPaintIds && preferredPaintIds.length > 0) {
        for (const id of preferredPaintIds) {
          if (chosen.length >= count) break;
          const found = pool.find(
            (pt) => pt.instanceId === id && !chosenSet.has(pt.instanceId)
          );
          if (found) {
            chosen.push(found);
            chosenSet.add(found.instanceId);
          }
        }
      }
      if (chosen.length < count) {
        const ordered = pool
          .filter((pt) => !chosenSet.has(pt.instanceId))
          .sort((a, b) => {
            const sa = a.sealed || !a.faceUp ? 1 : 0;
            const sb = b.sealed || !b.faceUp ? 1 : 0;
            if (sa !== sb) return sa - sb;
            return b.baseCapacity - a.baseCapacity;
          });
        for (const pt of ordered) {
          if (chosen.length >= count) break;
          chosen.push(pt);
          chosenSet.add(pt.instanceId);
        }
      }

      p.garbagePaints = p.garbagePaints.filter(
        (pt) => !chosenSet.has(pt.instanceId)
      );
      for (const pt of chosen) {
        p.palette.push({ ...pt, faceUp: false, sealed: false });
      }
      return { state: next, movedCount: chosen.length };
    },

    searchLifePaintsToPaletteFaceDown: (
      st,
      pid,
      maxCapacity,
      preferredPaintIds
    ) => {
      let next = cloneState(st);
      const p = next.players[pid];
      if (p.life.length === 0) {
        return { state: next, movedCount: 0, movedCapacity: 0 };
      }

      let chosen: PaintInstance[] = [];
      if (preferredPaintIds && preferredPaintIds.length > 0) {
        const idSet = new Set(preferredPaintIds);
        const picked = p.life.filter((pt) => idSet.has(pt.instanceId));
        const sum = picked.reduce((s, pt) => s + pt.baseCapacity, 0);
        if (picked.length > 0 && sum <= maxCapacity) {
          chosen = picked;
        }
      }
      if (chosen.length === 0) {
        // ライフが0になって自爆しない範囲を優先して容量合計4以下に近づける
        const safePool = p.life.length > 1 ? p.life.slice(0, -1) : [];
        const ordered = [...safePool].sort(
          (a, b) => b.baseCapacity - a.baseCapacity
        );
        chosen = findBestUpToCapacitySubset(ordered, maxCapacity);
      }

      const chosenSet = new Set(chosen.map((pt) => pt.instanceId));
      p.life = shuffleArray(p.life.filter((pt) => !chosenSet.has(pt.instanceId)));
      for (const pt of chosen) {
        p.palette.push({ ...pt, faceUp: false, sealed: false });
      }
      next = checkLifeZeroWinner(next);

      const movedCapacity = chosen.reduce((s, pt) => s + pt.baseCapacity, 0);
      return {
        state: next,
        movedCount: chosen.length,
        movedCapacity,
      };
    },

    flipFaceDownPalettePaintsUp: (st, pid, maxCount, preferredPaintIds) => {
      const next = cloneState(st);
      const p = next.players[pid];
      const downPaints = p.palette.filter((pt) => !pt.faceUp && !pt.isToken);
      if (downPaints.length === 0 || maxCount <= 0) {
        return { state: next, flippedCount: 0 };
      }

      const chosenSet = new Set<string>();
      if (preferredPaintIds && preferredPaintIds.length > 0) {
        for (const id of preferredPaintIds) {
          if (chosenSet.size >= maxCount) break;
          if (downPaints.some((pt) => pt.instanceId === id)) {
            chosenSet.add(id);
          }
        }
      }
      if (chosenSet.size < maxCount) {
        const remaining = downPaints
          .filter((pt) => !chosenSet.has(pt.instanceId))
          .sort((a, b) => b.baseCapacity - a.baseCapacity);
        for (const pt of remaining) {
          if (chosenSet.size >= maxCount) break;
          chosenSet.add(pt.instanceId);
        }
      }

      for (const pt of p.palette) {
        if (chosenSet.has(pt.instanceId)) {
          pt.faceUp = true;
        }
      }
      return { state: next, flippedCount: chosenSet.size };
    },

    reviveGarbageIllustNegated: (
      st,
      pid,
      excludeInstanceId,
      preferredCardInstanceId,
      preferredPaintIds
    ) => {
      let next = cloneState(st);
      const p = next.players[pid];

      // レシピ無視であっても最低1枚の表向き絵具が必要（公式ルール）
      const faceUpPalette = p.palette.filter((pt) => pt.faceUp);
      if (faceUpPalette.length === 0) {
        return { state: next };
      }

      const candidates = p.garbageCards.filter((c) => {
        if (excludeInstanceId && c.instanceId === excludeInstanceId) return false;
        const def = cardMap[c.cardId];
        return (
          def?.category === 'illust' && (def.subtype ?? 'normal') !== 'kakitasu'
        );
      });
      if (candidates.length === 0) {
        return { state: next };
      }

      let picked = preferredCardInstanceId
        ? candidates.find((c) => c.instanceId === preferredCardInstanceId)
        : undefined;
      if (!picked) {
        // 攻撃力が高い通常イラストを優先蘇生
        picked = [...candidates].sort((a, b) => {
          const da = cardMap[a.cardId];
          const db = cardMap[b.cardId];
          const sa = (da?.baseAtkNotes ?? []).reduce((x, y) => x + y, 0);
          const sb = (db?.baseAtkNotes ?? []).reduce((x, y) => x + y, 0);
          return sb - sa;
        })[0];
      }

      let chosenPaints: PaintInstance[] = [];
      if (preferredPaintIds && preferredPaintIds.length > 0) {
        const idSet = new Set(preferredPaintIds);
        chosenPaints = faceUpPalette.filter((pt) => idSet.has(pt.instanceId));
      }
      if (chosenPaints.length === 0) {
        const smallest = [...faceUpPalette].sort((a, b) => {
          if (a.isToken !== b.isToken) return a.isToken ? -1 : 1;
          return a.baseCapacity - b.baseCapacity;
        })[0];
        chosenPaints = [smallest];
      }

      const paintIdSet = new Set(chosenPaints.map((pt) => pt.instanceId));
      p.palette = p.palette.filter((pt) => !paintIdSet.has(pt.instanceId));
      p.garbageCards = p.garbageCards.filter(
        (c) => c.instanceId !== picked!.instanceId
      );

      const cardDef = cardMap[picked.cardId]!;
      const subtype = cardDef.subtype ?? 'normal';
      const notes: StatNote[] =
        subtype === 'haikei'
          ? []
          : [
              ...cardDef.baseAtkNotes.map((v): StatNote => ({
                id: nextUid('note'),
                kind: 'atk',
                value: v,
                source: 'base',
                sourceCardId: cardDef.id,
                duration: 'permanent',
              })),
              ...cardDef.baseDefNotes.map((v): StatNote => ({
                id: nextUid('note'),
                kind: 'def',
                value: v,
                source: 'base',
                sourceCardId: cardDef.id,
                duration: 'permanent',
              })),
            ];

      const revivedIllust: CanvasIllustration = {
        instanceId: picked.instanceId,
        cardId: picked.cardId,
        subtype,
        attachedPaints: chosenPaints,
        attachedKakitasu: [],
        notes,
        stickers: [],
        hasAttackedThisTurn: false,
        attacksUsedThisTurn: 0,
        attackedTargetIdsThisTurn: [],
        activatedEffectIdsThisTurn: [],
        effectNegated: true,
        drawnTurn: next.turnNumber,
      };
      p.canvas.push(revivedIllust);

      next = triggerTenNoIzumiIfApplicable(
        next,
        pid,
        revivedIllust.instanceId,
        chosenPaints,
        cardMap
      );
      return { state: next, revivedName: cardDef.name };
    },

    quickDrawWithCyanPaint: (st, pid, fromZone, cardInstanceId) => {
      const next = cloneState(st);
      const p = next.players[pid];

      // 水色絵具（または黒ワイルドカード）が表側で1枚以上必要
      const cyanOrDark = p.palette
        .filter(
          (pt) =>
            pt.faceUp && !pt.isToken && (pt.color === 'cyan' || pt.color === 'dark')
        )
        .sort((a, b) => {
          if (a.color !== b.color) return a.color === 'cyan' ? -1 : 1;
          return a.baseCapacity - b.baseCapacity;
        });
      if (cyanOrDark.length === 0) {
        return { state: st, drawn: false };
      }

      const zone = p[fromZone];
      const cardIdx = zone.findIndex((c) => c.instanceId === cardInstanceId);
      if (cardIdx === -1) {
        return { state: st, drawn: false };
      }

      const [cardInst] = zone.splice(cardIdx, 1);
      const cardDef = cardMap[cardInst.cardId];
      if (!cardDef || cardDef.category !== 'illust') {
        return { state: st, drawn: false };
      }

      const chosenPaint = cyanOrDark[0];
      p.palette = p.palette.filter(
        (pt) => pt.instanceId !== chosenPaint.instanceId
      );

      const subtype = cardDef.subtype ?? 'normal';
      const notes: StatNote[] = [
        ...cardDef.baseAtkNotes.map((v): StatNote => ({
          id: nextUid('note'),
          kind: 'atk',
          value: v,
          source: 'base',
          sourceCardId: cardDef.id,
          duration: 'permanent',
        })),
        ...cardDef.baseDefNotes.map((v): StatNote => ({
          id: nextUid('note'),
          kind: 'def',
          value: v,
          source: 'base',
          sourceCardId: cardDef.id,
          duration: 'permanent',
        })),
      ];

      p.canvas.push({
        instanceId: cardInst.instanceId,
        cardId: cardInst.cardId,
        subtype,
        attachedPaints: [chosenPaint],
        attachedKakitasu: [],
        notes,
        stickers: [],
        hasAttackedThisTurn: false,
        attacksUsedThisTurn: 0,
        attackedTargetIdsThisTurn: [],
        activatedEffectIdsThisTurn: [],
        effectNegated: false,
        drawnTurn: next.turnNumber,
      });

      return { state: next, drawn: true };
    },

    endTurnNow: (st, pid) => {
      const res = endTurn(st, pid, cardMap);
      return res.ok ? res.state : st;
    },

    dealDamageToIllustration: (st, defenderOwner, targetIllustId, damage, opts) =>
      applyDirectDamageToIllustration(st, {
        defenderOwner,
        targetIllustId,
        damage,
        pierce: opts?.pierce ?? false,
        sealDiscardedPaints: opts?.sealDiscardedPaints ?? false,
        cardMap,
      }),

    dealDamageToIllustrator: (st, defenderOwner, damage, opts) =>
      applyDirectDamageToIllustrator(st, defenderOwner, damage, {
        sealDiscardedPaints: opts?.sealDiscardedPaints ?? false,
      }),

    appendLog: (st, actor, message) => appendLogImmutable(st, actor, message),
  };
}

/* ============================================================================
 * アイデア・アイテム・起動効果
 * ========================================================================== */

export function useIdeaCard(
  state: GameState,
  params: {
    playerId: PlayerId;
    handInstanceId: string;
    selectedPalettePaintIds: string[];
    cardMap: Record<string, CardDefinition>;
    targetIllustId?: string;
    targetOwner?: PlayerId;
    selectedIds?: string[];
    effectRegistry?: CardEffectRegistry;
    recipeOptions?: RecipeEvaluationOptions;
  }
): EngineActionResult {
  const {
    playerId,
    handInstanceId,
    selectedPalettePaintIds,
    cardMap,
    targetIllustId,
    targetOwner,
    selectedIds,
    effectRegistry = CARD_USE_EFFECTS,
    recipeOptions,
  } = params;

  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }

  const player = state.players[playerId];
  const cardInst = player.hand.find((c) => c.instanceId === handInstanceId);
  if (!cardInst) {
    return { ok: false, state, error: '手札にそのアイデアカードがありません。' };
  }
  const cardDef = cardMap[cardInst.cardId];
  if (!cardDef || cardDef.category !== 'idea') {
    return { ok: false, state, error: 'アイデアカードではありません。' };
  }

  const isKahitsu = cardDef.id === CARD_IDS.KAHITSU;
  const uniquePaintIds = Array.from(new Set(selectedPalettePaintIds));
  const selectedPaints: PaintInstance[] = [];
  for (const pid of uniquePaintIds) {
    const found = player.palette.find((p) => p.instanceId === pid);
    if (!found) {
      return { ok: false, state, error: 'パレットに存在しない絵具が選択されました。' };
    }
    selectedPaints.push(found);
  }

  const hasRecipeRequirement = Object.values(cardDef.recipe).some(
    (v) => (v ?? 0) > 0
  );
  if (hasRecipeRequirement && !isKahitsu) {
    const hyakkiActive = isHyakkiYakouActive(state);
    const evalRes = evaluatePaletteForRecipe(selectedPaints, cardDef.recipe, {
      ...recipeOptions,
      treatTokenAsColor:
        recipeOptions?.treatTokenAsColor ??
        (hyakkiActive ? 'magenta' : undefined),
    });
    if (!evalRes.ok) {
      return { ok: false, state, error: evalRes.reason };
    }
  }

  let next = cloneState(state);
  const p = next.players[playerId];
  const selectedIdSet = new Set(uniquePaintIds);

  // 「加筆」は選んだパレット絵具を裏返さずイラストライフへ直接移動させるためここでは裏返さない
  let vanishedTokens = 0;
  if (!isKahitsu && uniquePaintIds.length > 0) {
    p.palette = p.palette.flatMap((pt) => {
      if (!selectedIdSet.has(pt.instanceId)) return [pt];
      if (pt.isToken) {
        vanishedTokens += 1;
        return [];
      }
      return [{ ...pt, faceUp: false }];
    });
  }

  p.hand = p.hand.filter((c) => c.instanceId !== handInstanceId);
  p.garbageCards.unshift(cardInst);

  next = appendLogImmutable(
    next,
    playerId,
    `${playerId.toUpperCase()}がアイデア「${cardDef.name}」を使用${vanishedTokens > 0 ? `（トークン${vanishedTokens}個消滅）` : ''}。`
  );

  const effectDef = resolveCardEffect(cardDef, effectRegistry);
  if (effectDef?.triggers.onUse) {
    const effectiveSelectedIds =
      isKahitsu && (!selectedIds || selectedIds.length === 0)
        ? uniquePaintIds
        : selectedIds;
    const effectRes = effectDef.triggers.onUse({
      state: next,
      actor: playerId,
      sourceCard: cardDef,
      targetIllustId,
      targetOwner,
      selectedIds: effectiveSelectedIds,
      helpers: buildEffectHelpers(cardMap),
    });
    if (!effectRes.ok) {
      return { ok: false, state, error: effectRes.error };
    }
    next = checkLifeZeroWinner(effectRes.state);
  } else {
    next = appendLogImmutable(
      next,
      'system',
      `「${cardDef.name}」は自動効果未登録です。必要に応じて手動補助メニューから効果を処理してください。`
    );
  }

  next = withLastAction(next, {
    actor: playerId,
    type: 'use_idea',
    cardId: cardDef.id,
    targetIllustId,
    title: '✨ アイデア発動！',
    subtitle: `「${cardDef.name}」${cardDef.effectText ? ` — ${cardDef.effectText.slice(0, 34)}` : ''}`,
  });

  return { ok: true, state: bumpVersion(next) };
}

export function useItemCard(
  state: GameState,
  params: {
    playerId: PlayerId;
    handInstanceId: string;
    cardMap: Record<string, CardDefinition>;
    targetIllustId?: string;
    targetOwner?: PlayerId;
    selectedIds?: string[];
    effectRegistry?: CardEffectRegistry;
  }
): EngineActionResult {
  const {
    playerId,
    handInstanceId,
    cardMap,
    targetIllustId,
    targetOwner,
    selectedIds,
    effectRegistry = CARD_USE_EFFECTS,
  } = params;

  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }

  const player = state.players[playerId];
  if (player.hasUsedItemThisTurn) {
    return {
      ok: false,
      state,
      error: 'アイテムは自分の手番に1度しか使用できません。',
    };
  }

  const cardInst = player.hand.find((c) => c.instanceId === handInstanceId);
  if (!cardInst) {
    return { ok: false, state, error: '手札にそのアイテムカードがありません。' };
  }
  const cardDef = cardMap[cardInst.cardId];
  if (!cardDef || cardDef.category !== 'item') {
    return { ok: false, state, error: 'アイテムカードではありません。' };
  }

  let next = cloneState(state);
  const p = next.players[playerId];
  p.hasUsedItemThisTurn = true;
  p.hand = p.hand.filter((c) => c.instanceId !== handInstanceId);
  p.garbageCards.unshift(cardInst);

  next = appendLogImmutable(
    next,
    playerId,
    `${playerId.toUpperCase()}がアイテム「${cardDef.name}」を使用。`
  );

  const effectDef = resolveCardEffect(cardDef, effectRegistry);
  if (effectDef?.triggers.onUse) {
    const effectRes = effectDef.triggers.onUse({
      state: next,
      actor: playerId,
      sourceCard: cardDef,
      targetIllustId,
      targetOwner,
      selectedIds,
      helpers: buildEffectHelpers(cardMap),
    });
    if (!effectRes.ok) {
      return { ok: false, state, error: effectRes.error };
    }
    next = checkLifeZeroWinner(effectRes.state);
  } else {
    next = appendLogImmutable(
      next,
      'system',
      `「${cardDef.name}」は自動効果未登録です。手動補助メニューから効果を処理してください。`
    );
  }

  next = withLastAction(next, {
    actor: playerId,
    type: 'use_item',
    cardId: cardDef.id,
    targetIllustId,
    title: '🎒 アイテム使用！',
    subtitle: `「${cardDef.name}」${cardDef.effectText ? ` — ${cardDef.effectText.slice(0, 34)}` : ''}`,
  });

  return { ok: true, state: bumpVersion(next) };
}

/**
 * キャンバス上イラストの起動効果（自分の手番に1度：大翼のヒッポグリフ・入道雲 等）
 */
export function activateIllustrationEffect(
  state: GameState,
  params: {
    playerId: PlayerId;
    sourceIllustId: string;
    cardMap: Record<string, CardDefinition>;
    targetIllustId?: string;
    targetOwner?: PlayerId;
    selectedIds?: string[];
    effectRegistry?: CardEffectRegistry;
  }
): EngineActionResult {
  const {
    playerId,
    sourceIllustId,
    cardMap,
    targetIllustId,
    targetOwner,
    selectedIds,
    effectRegistry = CARD_USE_EFFECTS,
  } = params;

  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }

  const illust = state.players[playerId].canvas.find(
    (c) => c.instanceId === sourceIllustId
  );
  if (!illust) {
    return { ok: false, state, error: '発動元のイラストが見つかりません。' };
  }
  if (!isEffectActive(illust)) {
    return {
      ok: false,
      state,
      error: 'このイラストの効果ふせんは剥がされているため発動できません。',
    };
  }
  if (illust.activatedEffectIdsThisTurn.includes(illust.cardId)) {
    return {
      ok: false,
      state,
      error: 'このイラストの起動効果はこのターンすでに使用済みです。',
    };
  }

  const cardDef = cardMap[illust.cardId];
  if (!cardDef) {
    return { ok: false, state, error: 'カード定義が見つかりません。' };
  }
  const effectDef = resolveCardEffect(cardDef, effectRegistry);
  if (!effectDef?.triggers.activated) {
    return {
      ok: false,
      state,
      error: `「${cardDef.name}」には起動効果がありません。`,
    };
  }

  let next = cloneState(state);
  const mutIllust = next.players[playerId].canvas.find(
    (c) => c.instanceId === sourceIllustId
  )!;
  mutIllust.activatedEffectIdsThisTurn.push(illust.cardId);

  const effRes = effectDef.triggers.activated({
    state: next,
    actor: playerId,
    sourceCard: cardDef,
    sourceIllustId,
    targetIllustId,
    targetOwner,
    selectedIds,
    helpers: buildEffectHelpers(cardMap),
  });
  if (!effRes.ok) {
    return { ok: false, state, error: effRes.error };
  }

  next = checkLifeZeroWinner(effRes.state);
  next = withLastAction(next, {
    actor: playerId,
    type: 'activate_effect',
    cardId: cardDef.id,
    targetIllustId,
    title: '⚡ 起動効果発動！',
    subtitle: `「${cardDef.name}」の能力を発動した`,
  });

  return { ok: true, state: bumpVersion(next) };
}

/* ============================================================================
 * 封彩・ダメージ・戦闘・ターン終了
 * ========================================================================== */

export function sealGarbageForToken(
  state: GameState,
  playerId: PlayerId,
  garbagePaintIds: string[]
): EngineActionResult {
  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }

  const uniqueIds = Array.from(new Set(garbagePaintIds));
  if (uniqueIds.length === 0) {
    return { ok: false, state, error: '封彩するゴミ箱の絵具を選択してください。' };
  }

  const player = state.players[playerId];
  const chosen: PaintInstance[] = [];
  for (const pid of uniqueIds) {
    const found = player.garbagePaints.find((p) => p.instanceId === pid);
    if (!found) {
      return { ok: false, state, error: '指定された絵具がゴミ箱にありません。' };
    }
    if (found.sealed || !found.faceUp) {
      return { ok: false, state, error: 'すでに封彩（裏側）済みの絵具は選べません。' };
    }
    chosen.push(found);
  }

  const sumCap = chosen.reduce((s, p) => s + p.baseCapacity, 0);
  if (sumCap < 2) {
    return {
      ok: false,
      state,
      error: `封彩には合計容量2以上が必要です（現在の選択合計: ${sumCap}）。`,
    };
  }

  let next = cloneState(state);
  const p = next.players[playerId];
  const idSet = new Set(uniqueIds);

  const remainingFaceUp: PaintInstance[] = [];
  const newlySealed: PaintInstance[] = [];
  for (const pt of p.garbagePaints) {
    if (idSet.has(pt.instanceId)) {
      newlySealed.push({ ...pt, faceUp: false, sealed: true });
    } else {
      remainingFaceUp.push(pt);
    }
  }
  p.garbagePaints = [...remainingFaceUp, ...newlySealed];
  p.palette.push(createTokenPaint());

  next = appendLogImmutable(
    next,
    playerId,
    `${playerId.toUpperCase()}がゴミ箱の絵具（合計容量${sumCap}）を封彩し、トークン絵具を1個生成。`
  );
  next = withLastAction(next, {
    actor: playerId,
    type: 'seal_token',
    title: '🔮 封彩 → トークン生成',
    subtitle: `${playerId.toUpperCase()} が絵具容量${sumCap}を封彩してトークンを生成`,
  });

  return { ok: true, state: bumpVersion(next) };
}

export function applyDirectDamageToIllustration(
  state: GameState,
  params: {
    defenderOwner: PlayerId;
    targetIllustId: string;
    damage: number;
    pierce?: boolean;
    sealDiscardedPaints?: boolean;
    destroyedByAttack?: boolean;
    attackerOwner?: PlayerId;
    attackerIllustId?: string;
    cardMap?: Record<string, CardDefinition>;
    manualDiscardPaintIds?: string[];
  }
): GameState {
  const {
    defenderOwner,
    targetIllustId,
    damage,
    pierce = false,
    sealDiscardedPaints = false,
    destroyedByAttack = false,
    attackerOwner,
    attackerIllustId,
    cardMap = {},
    manualDiscardPaintIds,
  } = params;

  let next = cloneState(state);
  const defPlayer = next.players[defenderOwner];
  const targetIdx = defPlayer.canvas.findIndex(
    (c) => c.instanceId === targetIllustId
  );
  if (targetIdx === -1) return next;

  const target = defPlayer.canvas[targetIdx];
  const stats = computeIllustrationStats(next, target, cardMap);
  const mitigation = pierce ? 0 : stats.def;
  let netDamage = Math.max(0, damage - mitigation);
  const targetName = cardMap[target.cardId]?.name ?? target.cardId;

  if (netDamage <= 0) {
    return appendLogImmutable(
      next,
      'system',
      `「${targetName}」は防御ふせん（${mitigation}）によりダメージを完全に防いだ！`
    );
  }

  // シェルグソクムシ: 効果ふせんを剥がしてダメージを無効化
  if (
    target.cardId === CARD_IDS.SHELL_GUSOKUMUSHI &&
    isEffectActive(target)
  ) {
    target.effectNegated = true;
    return appendLogImmutable(
      next,
      defenderOwner,
      `「${targetName}」の効果発動！効果ふせんを剥がして ${netDamage} ダメージを完全に無効化した！`
    );
  }

  // 城下町（はいけい）: バトルシールを1枚剥がすごとにダメージを2軽減
  const hasJoukamachi = defPlayer.canvas.some(
    (c) => c.cardId === CARD_IDS.JOUKAMACHI && isEffectActive(c)
  );
  if (hasJoukamachi) {
    const battleCount = target.stickers.filter((s) => s === 'battle').length;
    if (battleCount > 0) {
      const toSpend = Math.min(battleCount, Math.ceil(netDamage / 2));
      let remain = toSpend;
      target.stickers = target.stickers.filter((s) => {
        if (s === 'battle' && remain > 0) {
          remain -= 1;
          return false;
        }
        return true;
      });
      const reduced = toSpend * 2;
      netDamage = Math.max(0, netDamage - reduced);
      next = appendLogImmutable(
        next,
        defenderOwner,
        `「城下町」の効果！「${targetName}」の「バトル」シールを${toSpend}枚剥がし、ダメージを${reduced}軽減（残ダメージ ${netDamage}）。`
      );
      if (netDamage <= 0) {
        return next;
      }
    }
  }

  let toDiscard: PaintInstance[];
  if (manualDiscardPaintIds && manualDiscardPaintIds.length > 0) {
    const manualSet = new Set(manualDiscardPaintIds);
    const manualChosen = target.attachedPaints.filter((p) =>
      manualSet.has(p.instanceId)
    );
    const manualSum = manualChosen.reduce((s, p) => s + p.baseCapacity, 0);
    toDiscard =
      manualSum >= netDamage
        ? manualChosen
        : selectPaintsForDamage(target.attachedPaints, netDamage);
  } else {
    toDiscard = selectPaintsForDamage(target.attachedPaints, netDamage);
  }

  const discardSet = new Set(toDiscard.map((p) => p.instanceId));
  target.attachedPaints = target.attachedPaints.filter(
    (p) => !discardSet.has(p.instanceId)
  );

  let vanishedTokens = 0;
  for (const pt of toDiscard) {
    if (pt.isToken) {
      vanishedTokens += 1;
    } else if (sealDiscardedPaints) {
      defPlayer.garbagePaints.push({ ...pt, faceUp: false, sealed: true });
    } else {
      defPlayer.garbagePaints.unshift({ ...pt, faceUp: true, sealed: false });
    }
  }

  const lostCap = toDiscard.reduce((s, p) => s + p.baseCapacity, 0);
  next = appendLogImmutable(
    next,
    'system',
    `「${targetName}」に${pierce ? '貫通' : ''}${netDamage}ダメージ（絵具容量${lostCap}を${sealDiscardedPaints ? '封彩' : '破棄'}${vanishedTokens > 0 ? `／トークン${vanishedTokens}消滅` : ''}）。`
  );

  if (target.attachedPaints.length === 0) {
    next = destroyIllustrationInternal(next, defenderOwner, targetIllustId, cardMap, {
      destroyedByAttack,
      attackerOwner,
      attackerIllustId,
      sealAttachedPaints: sealDiscardedPaints,
    });
  }

  return next;
}

export function applyDirectDamageToIllustrator(
  state: GameState,
  defenderOwner: PlayerId,
  damage: number,
  options?: { sealDiscardedPaints?: boolean }
): GameState {
  if (damage <= 0) return state;
  const sealDiscarded = Boolean(options?.sealDiscardedPaints);
  let next = cloneState(state);
  const defPlayer = next.players[defenderOwner];

  let revealedCap = 0;
  let revealedCount = 0;
  while (revealedCap < damage && defPlayer.life.length > 0) {
    const [topPaint, ...rest] = defPlayer.life;
    defPlayer.life = rest;
    revealedCap += topPaint.baseCapacity;
    revealedCount += 1;
    if (sealDiscarded) {
      defPlayer.garbagePaints.push({
        ...topPaint,
        faceUp: false,
        sealed: true,
      });
    } else {
      defPlayer.garbagePaints.unshift({
        ...topPaint,
        faceUp: true,
        sealed: false,
      });
    }
  }

  next = appendLogImmutable(
    next,
    'system',
    `${defenderOwner.toUpperCase()}に${damage}ダメージ！ライフから${revealedCount}枚（合計容量${revealedCap}）をゴミ箱へ${sealDiscarded ? '封彩' : '破棄'}。`
  );
  return checkLifeZeroWinner(next);
}

/**
 * イラストによる攻撃処理
 */
export function attackWithIllustration(
  state: GameState,
  params: {
    attackerOwner: PlayerId;
    attackerIllustId: string;
    targetIllustId?: string;
    cardMap: Record<string, CardDefinition>;
  }
): EngineActionResult {
  const { attackerOwner, attackerIllustId, targetIllustId, cardMap } = params;

  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== attackerOwner) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }
  if (
    !ENGINE_CONFIG.allowFirstTurnAttack &&
    state.turnNumber === 1 &&
    attackerOwner === state.firstPlayer
  ) {
    return {
      ok: false,
      state,
      error: '先攻1ターン目は攻撃できません。',
    };
  }

  const atkPlayer = state.players[attackerOwner];
  const attacker = atkPlayer.canvas.find(
    (c) => c.instanceId === attackerIllustId
  );
  if (!attacker) {
    return { ok: false, state, error: '攻撃側のイラストが見つかりません。' };
  }
  if (attacker.subtype === 'haikei') {
    return { ok: false, state, error: '「はいけい」イラストは攻撃できません。' };
  }

  // 天界の巨神像: 「わっか」シール未貼付なら攻撃不可
  if (
    attacker.cardId === CARD_IDS.TENKAI_NO_KYOSHINZOU &&
    isEffectActive(attacker) &&
    !attacker.stickers.includes('sticker_4')
  ) {
    return {
      ok: false,
      state,
      error: '「天界の巨神像」は「わっか」シールが貼られていないため攻撃できません。',
    };
  }

  const defenderOwner = getOpponentId(attackerOwner);
  const opponentHasBlockers = hasBlockingOpponentIllustration(
    state,
    defenderOwner
  );
  const opponentHasTaunt = hasTauntOpponentIllustration(
    state,
    defenderOwner,
    cardMap
  );
  const attackerIsChariot = isChariotActive(attacker);
  const attackerIsTsuranuki = isTsuranukiradonActive(attacker);

  const atkStats = computeIllustrationStats(state, attacker, cardMap);
  const usedAttacks =
    typeof attacker.attacksUsedThisTurn === 'number'
      ? attacker.attacksUsedThisTurn
      : attacker.hasAttackedThisTurn
        ? 1
        : 0;
  const attackedTargets = attacker.attackedTargetIdsThisTurn ?? [];

  if (attackerIsChariot && targetIllustId) {
    if (attackedTargets.includes(targetIllustId)) {
      return {
        ok: false,
        state,
        error: '「チャリオット」はこのターンすでにその相手イラストへ攻撃済みです。',
      };
    }
  } else if (usedAttacks >= atkStats.maxAttacksPerTurn) {
    return {
      ok: false,
      state,
      error: 'このイラストはこのターンすでに攻撃上限に達しています。',
    };
  }

  if (!targetIllustId) {
    if (opponentHasTaunt) {
      return {
        ok: false,
        state,
        error:
          '相手のキャンバスに攻撃誘導（挑発）を持つイラストが存在するため、イラストレーターへ直接攻撃できません。',
      };
    }
    if (opponentHasBlockers && !attackerIsTsuranuki) {
      return {
        ok: false,
        state,
        error:
          '相手のキャンバスにイラストが存在するため、イラストレーターへ直接攻撃できません。',
      };
    }
  }

  if (targetIllustId) {
    const defender = state.players[defenderOwner].canvas.find(
      (c) => c.instanceId === targetIllustId
    );
    if (!defender) {
      return { ok: false, state, error: '攻撃対象のイラストが見つかりません。' };
    }
    if (defender.subtype === 'haikei') {
      return {
        ok: false,
        state,
        error: '「はいけい」イラストは攻撃対象に選べません。',
      };
    }
    // 挑発7種の強制ターゲット検証
    if (
      hasTauntOpponentIllustration(state, defenderOwner, cardMap) &&
      !hasTauntEffect(defender, cardMap)
    ) {
      return {
        ok: false,
        state,
        error:
          '相手のキャンバスに攻撃誘導効果を持つイラストが存在するため、そちらを攻撃する必要があります。',
      };
    }
  }

  let next = cloneState(state);
  const attackerMut = next.players[attackerOwner].canvas.find(
    (c) => c.instanceId === attackerIllustId
  )!;
  attackerMut.attacksUsedThisTurn = usedAttacks + 1;
  attackerMut.hasAttackedThisTurn = true;
  if (targetIllustId) {
    attackerMut.attackedTargetIdsThisTurn = [
      ...(attackerMut.attackedTargetIdsThisTurn ?? []),
      targetIllustId,
    ];
  }

  const attackerCardDef = cardMap[attacker.cardId];
  const attackerName = attackerCardDef?.name ?? attacker.cardId;
  const sealByAttack =
    isEffectActive(attacker) && POISON_SEAL_CARD_IDS.has(attacker.cardId);

  // 攻撃時誘発効果（犬神など）
  if (attackerCardDef && isEffectActive(attacker)) {
    const atkEff = resolveCardEffect(attackerCardDef);
    if (atkEff?.triggers.onAttack) {
      const res = atkEff.triggers.onAttack({
        state: next,
        actor: attackerOwner,
        sourceCard: attackerCardDef,
        sourceIllustId: attacker.instanceId,
        targetIllustId,
        targetOwner: defenderOwner,
        helpers: buildEffectHelpers(cardMap),
      });
      if (!res.ok) {
        return { ok: false, state, error: res.error };
      }
      next = checkLifeZeroWinner(res.state);
      if (next.winner) {
        return { ok: true, state: bumpVersion(next) };
      }
    }
  }

  if (targetIllustId) {
    const defender = next.players[defenderOwner].canvas.find(
      (c) => c.instanceId === targetIllustId
    );
    if (!defender) {
      return { ok: true, state: bumpVersion(next) };
    }
    const defStats = computeIllustrationStats(next, defender, cardMap);
    const netDamage = Math.max(
      0,
      atkStats.atk - (atkStats.hasPierce ? 0 : defStats.def)
    );
    const defName = cardMap[defender.cardId]?.name ?? defender.cardId;
    const defCardId = defender.cardId;
    const thornsBase = isEffectActive(defender)
      ? (THORNS_DAMAGE_BY_CARD_ID[defender.cardId] ?? 0)
      : 0;

    next = appendLogImmutable(
      next,
      attackerOwner,
      `「${attackerName}」（ATK ${atkStats.atk}）が「${defName}」へ攻撃！`
    );
    next = applyDirectDamageToIllustration(next, {
      defenderOwner,
      targetIllustId,
      damage: atkStats.atk,
      pierce: atkStats.hasPierce,
      sealDiscardedPaints: sealByAttack,
      destroyedByAttack: true,
      attackerOwner,
      attackerIllustId,
      cardMap,
    });

    // 茨の女王・茨の少女の反射貫通ダメージ
    if (thornsBase > 0 && !next.winner) {
      const thornsBonus = getMadouZoufukukiBonus(next, defenderOwner);
      const totalThorns = thornsBase + thornsBonus;
      next = appendLogImmutable(
        next,
        defenderOwner,
        `「${defName}」の反撃効果！攻撃した「${attackerName}」に${totalThorns}の貫通ダメージ！`
      );
      next = applyDirectDamageToIllustration(next, {
        defenderOwner: attackerOwner,
        targetIllustId: attackerIllustId,
        damage: totalThorns,
        pierce: true,
        cardMap,
      });
    }

    const destroyed = !next.players[defenderOwner].canvas.some(
      (c) => c.instanceId === targetIllustId
    );
    next = withLastAction(next, {
      actor: attackerOwner,
      type: 'attack_illust',
      cardId: attacker.cardId,
      targetCardId: defCardId,
      attackerIllustId,
      targetIllustId,
      targetPlayer: defenderOwner,
      damage: netDamage,
      title: destroyed ? '💥 攻撃・撃破！' : '⚔️ イラストへ攻撃！',
      subtitle: `「${attackerName}」→「${defName}」（${netDamage > 0 ? `${netDamage}ダメージ` : '防御で0ダメージ'}）`,
    });
  } else {
    const directDamage =
      attackerIsTsuranuki && opponentHasBlockers ? 1 : atkStats.atk;
    next = appendLogImmutable(
      next,
      attackerOwner,
      `「${attackerName}」（ATK ${directDamage}${attackerIsTsuranuki && opponentHasBlockers ? '／ツラヌキラドン効果' : ''}）が ${defenderOwner.toUpperCase()} へ直接攻撃！`
    );
    next = applyDirectDamageToIllustrator(next, defenderOwner, directDamage, {
      sealDiscardedPaints: sealByAttack,
    });
    next = withLastAction(next, {
      actor: attackerOwner,
      type: 'attack_player',
      cardId: attacker.cardId,
      attackerIllustId,
      targetPlayer: defenderOwner,
      damage: directDamage,
      title: '🔥 直接攻撃！',
      subtitle: `「${attackerName}」が ${defenderOwner.toUpperCase()} へ ${directDamage} ダメージ！`,
    });
  }

  return { ok: true, state: bumpVersion(next) };
}

export function endTurn(
  state: GameState,
  playerId: PlayerId,
  cardMap?: Record<string, CardDefinition>
): EngineActionResult {
  if (state.winner) {
    return { ok: false, state, error: '対戦はすでに終了しています。' };
  }
  if (state.activePlayer !== playerId) {
    return { ok: false, state, error: '自分の手番ではありません。' };
  }

  let next = cloneState(state);

  for (const pid of ['p1', 'p2'] as const) {
    for (const illust of next.players[pid].canvas) {
      illust.notes = illust.notes.filter((n) => n.duration !== 'untilEndOfTurn');
      illust.hasAttackedThisTurn = false;
      illust.attacksUsedThisTurn = 0;
      illust.attackedTargetIdsThisTurn = [];
      illust.activatedEffectIdsThisTurn = [];
    }
  }
  next.activeModifiers = next.activeModifiers.filter(
    (m) => m.duration !== 'untilEndOfTurn'
  );

  const activeP = next.players[playerId];
  const beforePaletteTokens = activeP.palette.filter((pt) => pt.isToken).length;
  activeP.palette = activeP.palette.filter((pt) => !pt.isToken);
  if (beforePaletteTokens > 0) {
    next = appendLogImmutable(
      next,
      'system',
      `ターン終了により ${playerId.toUpperCase()} のパレット上のトークン絵具 ${beforePaletteTokens} 個が消滅。`
    );
  }

  if (ENGINE_CONFIG.vanishCanvasTokensOnTurnEnd) {
    for (const illust of activeP.canvas) {
      illust.attachedPaints = illust.attachedPaints.filter((pt) => !pt.isToken);
    }
  }

  const nextPlayer = getOpponentId(playerId);
  next.activePlayer = nextPlayer;
  next.turnNumber += 1;
  next.players[nextPlayer].hasChargedLifeThisTurn = false;
  next.players[nextPlayer].lifeChargeStepDone =
    next.players[nextPlayer].life.length === 0;
  next.players[nextPlayer].hasUsedItemThisTurn = false;

  next = appendLogImmutable(
    next,
    'system',
    `--- ターン ${next.turnNumber}: ${nextPlayer.toUpperCase()} の手番 ---`
  );

  // パレットの裏側絵具を表向き化 → 1ドロー
  next.players[nextPlayer].palette = next.players[nextPlayer].palette.map(
    (pt) => ({ ...pt, faceUp: true })
  );

  // ターン開始時処理：1ドロー → パレット裏側絵具を表向き化
  // （ビックリコウモリがターン開始時ドローで即出しできるよう、パレット表向き化は先に実施してもよいが説明書順に合わせてドロー後に表向き化。ただしドロー前から表側の水色絵具があれば即反応する）
  next = drawCardFromStorage(next, nextPlayer, 1, cardMap);

  if (!next.winner) {
    next.players[nextPlayer].palette = next.players[nextPlayer].palette.map(
      (pt) => ({ ...pt, faceUp: true })
    );
  }

  next = withLastAction(next, {
    actor: playerId,
    type: 'end_turn',
    targetPlayer: nextPlayer,
    title: `🔄 TURN ${next.turnNumber}`,
    subtitle: `${nextPlayer.toUpperCase()} の手番に移行しました`,
  });

  return { ok: true, state: bumpVersion(next) };
}

/* ============================================================================
 * 手動補助アクション群（既存 ManualAssistModal 完全互換）
 * ========================================================================== */

export function manualAdjustStatNote(
  state: GameState,
  params: {
    actor: PlayerId;
    owner: PlayerId;
    illustInstanceId: string;
    kind: 'atk' | 'def';
    delta: number;
    duration?: 'permanent' | 'untilEndOfTurn';
  }
): EngineActionResult {
  let next = cloneState(state);
  const target = next.players[params.owner].canvas.find(
    (c) => c.instanceId === params.illustInstanceId
  );
  if (!target) {
    return { ok: false, state, error: '対象イラストが見つかりません。' };
  }
  if (params.delta === 0) return { ok: true, state };

  if (params.delta > 0) {
    let remain = params.delta;
    // 既存の手動マイナス補正があれば先に相殺する
    for (let i = target.notes.length - 1; i >= 0 && remain > 0; i -= 1) {
      const n = target.notes[i];
      if (
        n.kind === params.kind &&
        n.source === 'added' &&
        !n.sourceCardId &&
        n.value < 0
      ) {
        const absVal = Math.abs(n.value);
        if (absVal <= remain) {
          remain -= absVal;
          target.notes.splice(i, 1);
        } else {
          n.value += remain;
          remain = 0;
        }
      }
    }
    if (remain > 0) {
      target.notes.push({
        id: nextUid('mnote'),
        kind: params.kind,
        value: remain,
        source: 'added',
        duration: params.duration ?? 'permanent',
      });
    }
  } else {
    let remain = Math.abs(params.delta);
    // 手動追加のプラスふせんのみ相殺・除去（カード効果のふせんは変更しない）
    for (let i = target.notes.length - 1; i >= 0 && remain > 0; i -= 1) {
      const n = target.notes[i];
      if (
        n.kind === params.kind &&
        n.source === 'added' &&
        !n.sourceCardId &&
        n.value > 0
      ) {
        if (n.value <= remain) {
          remain -= n.value;
          target.notes.splice(i, 1);
        } else {
          n.value -= remain;
          remain = 0;
        }
      }
    }
    if (remain > 0) {
      target.notes.push({
        id: nextUid('mnote'),
        kind: params.kind,
        value: -remain,
        source: 'added',
        duration: params.duration ?? 'permanent',
      });
    }
  }

  next = appendLogImmutable(
    next,
    params.actor,
    `[手動補助] ${params.owner.toUpperCase()}のイラストの${params.kind === 'atk' ? '攻撃' : '防御'}ふせんを ${params.delta > 0 ? `+${params.delta}` : params.delta} 調整。`
  );
  return { ok: true, state: bumpVersion(next) };
}

export function manualToggleSticker(
  state: GameState,
  params: {
    actor: PlayerId;
    owner: PlayerId;
    illustInstanceId: string;
    stickerId: StickerId;
  }
): EngineActionResult {
  let next = cloneState(state);
  const target = next.players[params.owner].canvas.find(
    (c) => c.instanceId === params.illustInstanceId
  );
  if (!target) {
    return { ok: false, state, error: '対象イラストが見つかりません。' };
  }
  const has = target.stickers.includes(params.stickerId);
  target.stickers = has
    ? target.stickers.filter((s) => s !== params.stickerId)
    : [...target.stickers, params.stickerId];

  next = appendLogImmutable(
    next,
    params.actor,
    `[手動補助] シール(${params.stickerId})を${has ? '剥がした' : '貼付した'}。`
  );
  return { ok: true, state: bumpVersion(next) };
}

export function manualMoveCard(
  state: GameState,
  params: {
    actor: PlayerId;
    owner: PlayerId;
    from: 'storage' | 'hand' | 'garbageCards';
    to: 'storage' | 'hand' | 'garbageCards';
    cardInstanceId: string;
  }
): EngineActionResult {
  if (params.from === params.to) return { ok: true, state };
  let next = cloneState(state);
  const p = next.players[params.owner];
  const idx = p[params.from].findIndex(
    (c) => c.instanceId === params.cardInstanceId
  );
  if (idx === -1) {
    return { ok: false, state, error: '移動対象のカードが見つかりません。' };
  }
  const [card] = p[params.from].splice(idx, 1);
  p[params.to].unshift(card);

  next = appendLogImmutable(
    next,
    params.actor,
    `[手動補助] ${params.owner.toUpperCase()}のカードを ${params.from} → ${params.to} へ移動。`
  );
  return { ok: true, state: bumpVersion(next) };
}

export function manualFlipPalettePaint(
  state: GameState,
  params: { actor: PlayerId; owner: PlayerId; paintInstanceId: string }
): EngineActionResult {
  let next = cloneState(state);
  const p = next.players[params.owner];
  const idx = p.palette.findIndex(
    (pt) => pt.instanceId === params.paintInstanceId
  );
  if (idx === -1) {
    return { ok: false, state, error: '対象絵具が見つかりません。' };
  }
  const pt = p.palette[idx];
  if (pt.isToken && pt.faceUp) {
    p.palette.splice(idx, 1);
    next = appendLogImmutable(
      next,
      params.actor,
      '[手動補助] トークン絵具を裏返したため消滅。'
    );
  } else {
    pt.faceUp = !pt.faceUp;
    next = appendLogImmutable(
      next,
      params.actor,
      `[手動補助] パレット絵具を${pt.faceUp ? '表側' : '裏側'}へ反転。`
    );
  }
  return { ok: true, state: bumpVersion(next) };
}

export function manualCreateToken(
  state: GameState,
  actor: PlayerId,
  owner: PlayerId
): EngineActionResult {
  let next = cloneState(state);
  next.players[owner].palette.push(createTokenPaint());
  next = appendLogImmutable(
    next,
    actor,
    `[手動補助] ${owner.toUpperCase()}のパレットへトークン絵具を1個追加。`
  );
  return { ok: true, state: bumpVersion(next) };
}

export function manualRemoveCanvasIllustration(
  state: GameState,
  params: { actor: PlayerId; owner: PlayerId; illustInstanceId: string }
): EngineActionResult {
  let next = cloneState(state);
  const p = next.players[params.owner];
  const idx = p.canvas.findIndex((c) => c.instanceId === params.illustInstanceId);
  if (idx === -1) {
    return { ok: false, state, error: '対象イラストが見つかりません。' };
  }
  const [removed] = p.canvas.splice(idx, 1);
  next.activeModifiers = next.activeModifiers.filter(
    (m) => m.targetIllustId !== removed.instanceId
  );
  p.garbageCards.unshift({
    instanceId: removed.instanceId,
    cardId: removed.cardId,
  });
  for (const kaki of removed.attachedKakitasu) {
    p.garbageCards.unshift({
      instanceId: kaki.instanceId,
      cardId: kaki.cardId,
    });
  }
  for (const pt of removed.attachedPaints) {
    if (!pt.isToken) {
      p.garbagePaints.unshift({ ...pt, faceUp: true, sealed: false });
    }
  }
  next = appendLogImmutable(
    next,
    params.actor,
    `[手動補助] ${params.owner.toUpperCase()}のキャンバスからイラストをゴミ箱へ移動。`
  );
  return { ok: true, state: bumpVersion(next) };
}
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PAINT_COLOR_META } from '../data/paints';
import {
  CARD_IDS,
  countAllStickersOnCanvas,
  hasTauntEffect,
  isChariotActive,
  isEffectActive,
  isHyakkiYakouActive,
  isTsuranukiradonActive,
  resolveCardEffect,
} from '../effects/index';
import {
  ENGINE_CONFIG,
  activateIllustrationEffect,
  attackWithIllustration,
  chargeLifeToPalette,
  computeIllustrationStats,
  createInitialGameState,
  drawIllustrationToCanvas,
  endTurn,
  evaluatePaletteForRecipe,
  getOpponentId,
  hasBlockingOpponentIllustration,
  hasTauntOpponentIllustration,
  resolvePendingPrompt,
  sealGarbageForToken,
  skipLifeChargeToPalette,
  useIdeaCard,
  useItemCard,
} from '../engine/gameEngine';
import {
  STICKER_DEFINITIONS,
  type CanvasIllustration,
  type CardDefinition,
  type DeckList,
  type EngineActionResult,
  type GameActionEvent,
  type GameFormat,
  type GameState,
  type PaintColor,
  type PaintInstance,
  type PlayerId,
  type Recipe,
  type StickerId,
} from '../types/paint';
import {
  markImageUrlLoaded,
  resolveBoardAssetCandidates,
  resolveCardImageCandidates,
  resolvePaintImageCandidates,
  resolveStickerImageCandidates,
} from '../utils/gameAssets';
import {
  EffectSelectionModal,
  needsEffectSelectionModal,
  type EffectSelectionRequest,
  type EffectSelectionResult,
} from './EffectSelectionModal';
import { ManualAssistModal } from './ManualAssistModal';

export interface BoardProps {
  cardMap: Record<string, CardDefinition>;
  externalState?: GameState;
  onExternalDispatch?: (
    reducer: (curr: GameState) => EngineActionResult
  ) => Promise<boolean> | void;
  fixedPerspective?: PlayerId;
  maskOpponentPrivateZones?: boolean;
  initialFormat?: GameFormat;
  p1Deck?: DeckList;
  p2Deck?: DeckList;
  headerExtra?: React.ReactNode;
  topBanner?: React.ReactNode;
  /** 勝敗画面のメイン帰還ボタン（例: ロビーへ戻る / ホームへ戻る） */
  onExitMatch?: () => void;
  exitLabel?: string;
  /** 勝敗画面のサブ帰還ボタン（例: オンライン戦からホームへ戻る） */
  onSecondaryExit?: () => void;
  secondaryExitLabel?: string;
}

type InspectTarget =
  | { kind: 'canvas'; illust: CanvasIllustration; owner: PlayerId }
  | { kind: 'hand'; card: CardDefinition };

type DragHoverTarget =
  | { kind: 'illust'; targetId: string }
  | { kind: 'player' };

interface AttachedEffectNoteInfo {
  id: string;
  badge: string;
  title: string;
  text: string;
}

interface StatNoteChip {
  key: string;
  label: string;
  rawValue: number;
  effectiveValue: number;
  modifiedBy?: string;
  isNegative: boolean;
}

/** 盤面タップで事前選択済みならモーダルを省略して即発動できる単体イラスト対象カード */
const DIRECT_CANVAS_TARGET_CARD_IDS = new Set<string>([
  CARD_IDS.DECO_ANGEL,
  CARD_IDS.DECO_DRAGON,
  CARD_IDS.DECO_BATTLE,
  CARD_IDS.DECO_FOREST,
  CARD_IDS.DECO_MAGIC,
  CARD_IDS.DECO_SKY,
  CARD_IDS.DECO_SOUL,
  CARD_IDS.POWER_RED,
  CARD_IDS.POWER_BLUE,
  CARD_IDS.SUTEMI_NO_TOTSUGEKI,
  CARD_IDS.IATSU,
  CARD_IDS.FUDE,
  CARD_IDS.HASAMI,
  CARD_IDS.MIZUIRI_BAKETSU,
  CARD_IDS.DRAGO_DISASTER,
]);

const FallbackImg: React.FC<{
  candidates: string[];
  alt: string;
  className?: string;
}> = ({ candidates, alt, className = 'paint-card-img' }) => {
  const candidatesKey = candidates.join('|');
  const [idx, setIdx] = useState(0);
  const [retried, setRetried] = useState(false);

  useEffect(() => {
    setIdx(0);
    setRetried(false);
  }, [candidatesKey]);

  const safeIdx = Math.min(idx, Math.max(0, candidates.length - 1));
  const currentSrc = candidates[safeIdx] ?? '';
  const hasRealUrls =
    candidates.length > 1 && candidates.some((u) => !u.startsWith('data:'));

  useEffect(() => {
    if (!currentSrc.startsWith('data:') || retried || !hasRealUrls) return;
    const timer = window.setTimeout(() => {
      setRetried(true);
      setIdx(0);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [currentSrc, retried, hasRealUrls]);

  if (candidates.length === 0) return null;
  return (
    <img
      src={currentSrc}
      alt={alt}
      className={className}
      draggable={false}
      loading="eager"
      referrerPolicy="no-referrer"
      onLoad={() => markImageUrlLoaded(currentSrc)}
      onError={() =>
        setIdx((prev) => Math.min(prev + 1, candidates.length - 1))
      }
    />
  );
};

const StickerBadgeImg: React.FC<{ stickerId: StickerId }> = ({ stickerId }) => {
  const def = STICKER_DEFINITIONS[stickerId];
  const candidates = useMemo(
    () => resolveStickerImageCandidates(stickerId, 320),
    [stickerId]
  );
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [stickerId]);

  if (candidates.length === 0 || idx >= candidates.length) {
    return (
      <span
        style={{
          fontSize: 8,
          fontWeight: 800,
          padding: '1px 4px',
          borderRadius: 4,
          background: def.badgeColor,
          color: '#fff',
        }}
      >
        {def.shortLabel}
      </span>
    );
  }
  const currentSrc = candidates[idx];
  return (
    <img
      src={currentSrc}
      alt={def.name}
      title={def.name}
      className="paint-sticker-img"
      referrerPolicy="no-referrer"
      onLoad={() => markImageUrlLoaded(currentSrc)}
      onError={() => setIdx((prev) => prev + 1)}
    />
  );
};

const RecipePips: React.FC<{ recipe?: Recipe }> = ({ recipe }) => {
  if (!recipe) return null;
  const entries = (Object.entries(recipe) as Array<[PaintColor, number]>).filter(
    ([, v]) => typeof v === 'number' && v > 0
  );
  if (entries.length === 0) {
    return <span style={{ fontSize: 11, color: '#94a3b8' }}>なし</span>;
  }
  return (
    <span className="recipe-pips">
      {entries.map(([color, val]) => {
        const meta = PAINT_COLOR_META[color];
        return (
          <span
            key={color}
            className="recipe-pip"
            style={{ background: meta.bgHex, color: meta.textHex }}
          >
            {val}
          </span>
        );
      })}
    </span>
  );
};

export const SoloBoard: React.FC<BoardProps> = ({
  cardMap,
  externalState,
  onExternalDispatch,
  fixedPerspective,
  maskOpponentPrivateZones = false,
  initialFormat = 'sketch',
  p1Deck,
  p2Deck,
  headerExtra,
  topBanner,
  onExitMatch,
  exitLabel = 'ホームへ戻る',
  onSecondaryExit,
  secondaryExitLabel,
}) => {
  const [localState, setLocalState] = useState<GameState | null>(() => {
    if (externalState) return null;
    if (!p1Deck || !p2Deck) return null;
    return createInitialGameState({
      format: initialFormat,
      p1Deck,
      p2Deck,
      firstPlayer: 'p1',
    });
  });

  const state = externalState ?? localState;

  const [selectedHandId, setSelectedHandId] = useState<string | null>(null);
  const [selectedPaletteIds, setSelectedPaletteIds] = useState<string[]>([]);
  const [selectedAttackerId, setSelectedAttackerId] = useState<string | null>(
    null
  );
  const [selectedActivateId, setSelectedActivateId] = useState<string | null>(
    null
  );
  const [selectedEffectTarget, setSelectedEffectTarget] = useState<{
    instanceId: string;
    owner: PlayerId;
  } | null>(null);
  const [effectModalReq, setEffectModalReq] =
    useState<EffectSelectionRequest | null>(null);

  const [inspectTarget, setInspectTarget] = useState<InspectTarget | null>(
    null
  );
  const [garbageModalOpen, setGarbageModalOpen] = useState(false);
  const [selectedSealIds, setSelectedSealIds] = useState<string[]>([]);
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // アクション・エフェクト演出用（相手側にも自動再生）
  const [activeActionFx, setActiveActionFx] = useState<GameActionEvent | null>(
    null
  );
  const seenActionIdRef = useRef<string | null>(state?.lastAction?.id ?? null);

  useEffect(() => {
    const act = state?.lastAction;
    if (!act || act.id === seenActionIdRef.current) return;
    seenActionIdRef.current = act.id;
    setActiveActionFx(act);
    const timer = window.setTimeout(() => {
      setActiveActionFx((curr) => (curr?.id === act.id ? null : curr));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [state?.lastAction?.id]);

  // ダブルタップ＆ドラッグ矢印攻撃
  const lastTapRef = useRef<{ key: string; time: number } | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const oppCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const oppDirectRef = useRef<HTMLButtonElement | null>(null);
  const [dragAttack, setDragAttack] = useState<{
    attackerId: string;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    isDragging: boolean;
    hoverTarget: DragHoverTarget | null;
  } | null>(null);

  const fieldBgCandidates = useMemo(
    () => resolveBoardAssetCandidates('fieldBackground', 1200),
    []
  );
  const cardBackCandidates = useMemo(
    () => resolveBoardAssetCandidates('cardBackDeck', 320),
    []
  );

  if (!state) {
    return (
      <div className="dcg-page-shell" style={{ justifyContent: 'center' }}>
        <div className="dcg-glass-card">
          デッキが設定されていません。ホーム画面からデッキを選択してください。
        </div>
      </div>
    );
  }

  const viewer: PlayerId = fixedPerspective ?? state.activePlayer;
  const opponent: PlayerId = getOpponentId(viewer);
  const isMyTurn = state.activePlayer === viewer && !state.winner;
  const myState = state.players[viewer];
  const oppState = state.players[opponent];

  const myLifeCap = myState.life.reduce((s, p) => s + p.baseCapacity, 0);
  const oppLifeCap = oppState.life.reduce((s, p) => s + p.baseCapacity, 0);

  // ターン開始時の絵具補充確認モーダル（補充またはスキップするまで表示）
  const showTurnStartChargeModal =
    isMyTurn &&
    !state.pendingPrompt &&
    !myState.hasChargedLifeThisTurn &&
    !myState.lifeChargeStepDone &&
    myState.life.length > 0;

  const dispatch = async (reducer: (curr: GameState) => EngineActionResult) => {
    setToast(null);
    if (onExternalDispatch) {
      await onExternalDispatch(reducer);
      return;
    }
    const res = reducer(state);
    if (!res.ok) {
      setToast(res.error ?? '操作を実行できませんでした。');
      return;
    }
    setLocalState(res.state);
  };

  const selectedHandCard = myState.hand.find(
    (c) => c.instanceId === selectedHandId
  );
  const selectedHandDef = selectedHandCard
    ? cardMap[selectedHandCard.cardId]
    : undefined;
  const isKakitasuMode =
    selectedHandDef?.category === 'illust' &&
    selectedHandDef.subtype === 'kakitasu';
  const isSelectedItemBlocked =
    selectedHandDef?.category === 'item' && myState.hasUsedItemThisTurn;

  const hasRecipeIgnoreModifier = state.activeModifiers.some(
    (m) => m.owner === viewer && m.type === 'IGNORE_NEXT_DRAW_RECIPE'
  );
  const hyakkiActive = isHyakkiYakouActive(state);
  const selectedCardNeedsRecipe =
    selectedHandDef?.category === 'illust' ||
    (selectedHandDef?.category === 'idea' &&
      selectedHandDef.id !== CARD_IDS.KAHITSU &&
      Object.values(selectedHandDef.recipe).some((v) => (v ?? 0) > 0));

  const selectedPalettePaints = myState.palette.filter((p) =>
    selectedPaletteIds.includes(p.instanceId)
  );
  const liveRecipeEval =
    selectedHandDef && selectedCardNeedsRecipe
      ? evaluatePaletteForRecipe(selectedPalettePaints, selectedHandDef.recipe, {
          ignoreRecipe:
            selectedHandDef.category === 'illust' && hasRecipeIgnoreModifier,
          treatTokenAsColor: hyakkiActive ? 'magenta' : undefined,
        })
      : null;

  const checkDoubleTap = (key: string): boolean => {
    const now = Date.now();
    const isDouble =
      lastTapRef.current !== null &&
      lastTapRef.current.key === key &&
      now - lastTapRef.current.time < 320;
    lastTapRef.current = { key, time: now };
    return isDouble;
  };

  const oppHasBlockers = hasBlockingOpponentIllustration(state, opponent);
  const oppHasTaunt = hasTauntOpponentIllustration(state, opponent, cardMap);

  const canUnitAttack = (illust: CanvasIllustration): boolean => {
    if (!isMyTurn || illust.subtype === 'haikei') return false;
    if (
      !ENGINE_CONFIG.allowFirstTurnAttack &&
      state.turnNumber === 1 &&
      viewer === state.firstPlayer
    ) {
      return false;
    }
    if (
      illust.cardId === CARD_IDS.TENKAI_NO_KYOSHINZOU &&
      isEffectActive(illust) &&
      !illust.stickers.includes('sticker_4')
    ) {
      return false;
    }
    const stats = computeIllustrationStats(state, illust, cardMap);
    const used =
      typeof illust.attacksUsedThisTurn === 'number'
        ? illust.attacksUsedThisTurn
        : illust.hasAttackedThisTurn
          ? 1
          : 0;
    if (isChariotActive(illust)) {
      const attacked = illust.attackedTargetIdsThisTurn ?? [];
      const remainingOppTargets = oppState.canvas.filter(
        (c) =>
          c.subtype !== 'haikei' &&
          !attacked.includes(c.instanceId) &&
          (!oppHasTaunt || hasTauntEffect(c, cardMap))
      );
      if (remainingOppTargets.length > 0) return true;
      return !oppHasBlockers && used < stats.maxAttacksPerTurn;
    }
    return used < stats.maxAttacksPerTurn;
  };

  const canActivateEffect = (illust: CanvasIllustration): boolean => {
    if (!isMyTurn || !isEffectActive(illust)) return false;
    const def = cardMap[illust.cardId];
    if (!def) return false;
    const eff = resolveCardEffect(def);
    if (!eff?.triggers.activated) return false;
    return !illust.activatedEffectIdsThisTurn.includes(illust.cardId);
  };

  const activeAttackerId = dragAttack?.attackerId ?? selectedAttackerId;
  const activeAttackerIllust = activeAttackerId
    ? myState.canvas.find((c) => c.instanceId === activeAttackerId) ?? null
    : null;

  const canDirectAttack =
    Boolean(activeAttackerIllust) &&
    !oppHasTaunt &&
    (!oppHasBlockers ||
      (activeAttackerIllust
        ? isTsuranukiradonActive(activeAttackerIllust)
        : false));

  const selectedActivatableIllust = (() => {
    const id = selectedActivateId ?? selectedAttackerId;
    if (!id) return null;
    const found = myState.canvas.find((c) => c.instanceId === id);
    return found && canActivateEffect(found) ? found : null;
  })();

  const getAttachedEffectNotes = (
    illust: CanvasIllustration
  ): AttachedEffectNoteInfo[] => {
    const items: AttachedEffectNoteInfo[] = [];
    for (const mod of state.activeModifiers) {
      if (mod.targetIllustId !== illust.instanceId) continue;
      const srcDef = cardMap[mod.sourceCardId];
      if (mod.type === 'SET_ALL_ATK_NOTES') {
        const val = mod.value ?? 2;
        items.push({
          id: mod.id,
          badge: `効果:威圧(ATK${val})`,
          title: srcDef?.name ?? '威圧',
          text: `※このイラスト及びこのイラストに描き足されたイラストのすべての攻撃ふせんの値を「${val}」にする。`,
        });
      } else if (mod.type === 'ZERO_ALL_DEF_NOTES') {
        items.push({
          id: mod.id,
          badge: '効果:突撃(DEF0)',
          title: srcDef?.name ?? '捨て身の突撃',
          text: '防御ふせんをすべて攻撃ふせんとする（防御の値は0として扱う）。',
        });
      } else if (mod.type === 'GRANT_PIERCE') {
        items.push({
          id: mod.id,
          badge: '効果:貫通付与',
          title: srcDef?.name ?? '貫通付与',
          text: 'このイラストの攻撃は防御ふせんを無視する。',
        });
      } else if (mod.type === 'ALLOW_EXTRA_ATTACK') {
        items.push({
          id: mod.id,
          badge: `効果:追撃+${mod.value ?? 1}`,
          title: srcDef?.name ?? '追加攻撃',
          text: `このターンの攻撃回数上限 +${mod.value ?? 1}。`,
        });
      }
    }
    return items;
  };

  const buildNoteChips = (
    illust: CanvasIllustration,
    owner: PlayerId
  ): { atkChips: StatNoteChip[]; defChips: StatNoteChip[] } => {
    const magicCount = countAllStickersOnCanvas(state, 'magic');
    const setAtkMod = state.activeModifiers.find(
      (m) =>
        m.type === 'SET_ALL_ATK_NOTES' &&
        (!m.targetIllustId || m.targetIllustId === illust.instanceId)
    );
    const zeroDefMod = state.activeModifiers.find(
      (m) =>
        m.type === 'ZERO_ALL_DEF_NOTES' &&
        (!m.targetIllustId || m.targetIllustId === illust.instanceId)
    );

    const atkChips: StatNoteChip[] = [];
    const defChips: StatNoteChip[] = [];

    for (const n of illust.notes) {
      if (n.suppressed) continue;
      const srcName = n.sourceCardId ? cardMap[n.sourceCardId]?.name : undefined;

      if (n.kind === 'atk') {
        let rawVal = n.value;
        let label = '追加ふせん';
        if (n.source === 'base') {
          if (illust.cardId === CARD_IDS.EAGLENIX && isEffectActive(illust)) {
            rawVal = state.players[owner].hand.length;
            label = '基礎(手札枚数)';
          } else {
            label = '基礎';
          }
        } else if (n.source === 'kakitasu') {
          if (n.sourceCardId === CARD_IDS.SUTEKI_NA_STICK) {
            rawVal = magicCount;
            label = `かきたし(${srcName ?? 'ステッキ'}:まほう×${magicCount})`;
          } else {
            label = `かきたし(${srcName ?? 'かきたし'})`;
          }
        } else {
          label = srcName
            ? srcName
            : rawVal < 0
              ? '手動調整'
              : '手動ふせん';
        }

        const isNeg = rawVal < 0;
        const effVal =
          !isNeg && setAtkMod && typeof setAtkMod.value === 'number'
            ? setAtkMod.value
            : rawVal;
        atkChips.push({
          key: n.id,
          label,
          rawValue: rawVal,
          effectiveValue: effVal,
          modifiedBy:
            !isNeg && setAtkMod && effVal !== rawVal
              ? cardMap[setAtkMod.sourceCardId]?.name ?? '威圧'
              : undefined,
          isNegative: isNeg,
        });
      } else {
        const rawVal = n.value;
        let label = '追加ふせん';
        if (n.source === 'base') {
          label = '基礎';
        } else if (n.source === 'kakitasu') {
          label = `かきたし(${srcName ?? 'かきたし'})`;
        } else {
          label = srcName
            ? srcName
            : rawVal < 0
              ? '手動調整'
              : '手動ふせん';
        }
        const effVal = zeroDefMod ? 0 : rawVal;
        defChips.push({
          key: n.id,
          label,
          rawValue: rawVal,
          effectiveValue: effVal,
          modifiedBy:
            zeroDefMod && rawVal !== 0
              ? cardMap[zeroDefMod.sourceCardId]?.name ?? '捨て身の突撃'
              : undefined,
          isNegative: rawVal < 0,
        });
      }
    }

    // 常在効果による攻撃・防御ふせん（武神ヤマト・ジャンヌダルク）
    if (
      illust.cardId === CARD_IDS.BUSHIN_YAMATO &&
      isEffectActive(illust) &&
      illust.attachedKakitasu.length > 0
    ) {
      for (let i = 0; i < illust.attachedKakitasu.length; i += 1) {
        const effVal =
          setAtkMod && typeof setAtkMod.value === 'number'
            ? setAtkMod.value
            : 1;
        atkChips.push({
          key: `yamato_${i}`,
          label: `武神ヤマト(かきたし#${i + 1})`,
          rawValue: 1,
          effectiveValue: effVal,
          modifiedBy:
            setAtkMod && effVal !== 1
              ? cardMap[setAtkMod.sourceCardId]?.name ?? '威圧'
              : undefined,
          isNegative: false,
        });
      }
    }

    if (illust.stickers.includes('sticker_4')) {
      const jeanneCount = state.players[owner].canvas.filter(
        (c) => c.cardId === CARD_IDS.JEANNE_D_ARC && isEffectActive(c)
      ).length;
      for (let i = 0; i < jeanneCount; i += 1) {
        const effAtk =
          setAtkMod && typeof setAtkMod.value === 'number'
            ? setAtkMod.value
            : 1;
        atkChips.push({
          key: `jeanne_atk_${i}`,
          label: 'ジャンヌダルク(わっか)',
          rawValue: 1,
          effectiveValue: effAtk,
          modifiedBy:
            setAtkMod && effAtk !== 1
              ? cardMap[setAtkMod.sourceCardId]?.name ?? '威圧'
              : undefined,
          isNegative: false,
        });
        defChips.push({
          key: `jeanne_def_${i}`,
          label: 'ジャンヌダルク(わっか)',
          rawValue: 1,
          effectiveValue: zeroDefMod ? 0 : 1,
          modifiedBy: zeroDefMod
            ? cardMap[zeroDefMod.sourceCardId]?.name ?? '捨て身の突撃'
            : undefined,
          isNegative: false,
        });
      }
    }

    return { atkChips, defChips };
  };

  const clearSelections = () => {
    setSelectedHandId(null);
    setSelectedPaletteIds([]);
    setSelectedAttackerId(null);
    setSelectedActivateId(null);
    setSelectedEffectTarget(null);
    setEffectModalReq(null);
  };

  const togglePaletteId = (pid: string) => {
    setSelectedPaletteIds((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  };

  const executePlayWithSelection = async (
    cardInstId: string,
    cardDef: CardDefinition,
    paletteIds: string[],
    selection?: EffectSelectionResult,
    kakitasuTargetId?: string
  ) => {
    if (cardDef.category === 'illust') {
      await dispatch((curr) =>
        drawIllustrationToCanvas(curr, {
          playerId: viewer,
          handInstanceId: cardInstId,
          selectedPalettePaintIds: paletteIds,
          targetKakitasuIllustId: kakitasuTargetId,
          targetIllustId: selection?.targetIllustId,
          targetOwner: selection?.targetOwner,
          selectedIds: selection?.selectedIds,
          cardMap,
        })
      );
      clearSelections();
      return;
    }
    if (cardDef.category === 'idea') {
      await dispatch((curr) =>
        useIdeaCard(curr, {
          playerId: viewer,
          handInstanceId: cardInstId,
          selectedPalettePaintIds: paletteIds,
          targetIllustId: selection?.targetIllustId,
          targetOwner: selection?.targetOwner,
          selectedIds: selection?.selectedIds,
          cardMap,
        })
      );
      clearSelections();
      return;
    }
    if (cardDef.category === 'item') {
      await dispatch((curr) =>
        useItemCard(curr, {
          playerId: viewer,
          handInstanceId: cardInstId,
          targetIllustId: selection?.targetIllustId,
          targetOwner: selection?.targetOwner,
          selectedIds: selection?.selectedIds,
          cardMap,
        })
      );
      clearSelections();
    }
  };

  const handleExecutePlay = async (kakitasuTargetId?: string) => {
    if (!selectedHandCard || !selectedHandDef) return;

    // 選択モーダルを開く前に、アイテム1ターン1回制限を事前チェック
    if (selectedHandDef.category === 'item' && myState.hasUsedItemThisTurn) {
      setToast('アイテムは自分の手番に1度しか使用できません。');
      return;
    }

    if (selectedHandDef.category === 'illust') {
      if (
        !kakitasuTargetId &&
        needsEffectSelectionModal(selectedHandDef, 'draw_illust', state, viewer)
      ) {
        setEffectModalReq({
          trigger: 'draw_illust',
          cardDef: selectedHandDef,
          sourceHandInstanceId: selectedHandCard.instanceId,
        });
        return;
      }
      await executePlayWithSelection(
        selectedHandCard.instanceId,
        selectedHandDef,
        selectedPaletteIds,
        undefined,
        kakitasuTargetId
      );
      return;
    }

    const trigger =
      selectedHandDef.category === 'idea' ? 'use_idea' : 'use_item';

    if (
      selectedEffectTarget &&
      DIRECT_CANVAS_TARGET_CARD_IDS.has(selectedHandDef.id)
    ) {
      await executePlayWithSelection(
        selectedHandCard.instanceId,
        selectedHandDef,
        selectedPaletteIds,
        {
          targetIllustId: selectedEffectTarget.instanceId,
          targetOwner: selectedEffectTarget.owner,
        }
      );
      return;
    }

    if (needsEffectSelectionModal(selectedHandDef, trigger, state, viewer)) {
      setEffectModalReq({
        trigger,
        cardDef: selectedHandDef,
        sourceHandInstanceId: selectedHandCard.instanceId,
        initialSelectedIds:
          selectedHandDef.id === CARD_IDS.KAHITSU
            ? selectedPaletteIds
            : undefined,
      });
      return;
    }

    await executePlayWithSelection(
      selectedHandCard.instanceId,
      selectedHandDef,
      selectedPaletteIds,
      selectedEffectTarget
        ? {
            targetIllustId: selectedEffectTarget.instanceId,
            targetOwner: selectedEffectTarget.owner,
          }
        : undefined
    );
  };

  const handleTriggerActivatedEffect = async (illust: CanvasIllustration) => {
    const def = cardMap[illust.cardId];
    if (!def) return;
    if (needsEffectSelectionModal(def, 'activated', state, viewer)) {
      setInspectTarget(null);
      setEffectModalReq({
        trigger: 'activated',
        cardDef: def,
        sourceIllustId: illust.instanceId,
      });
      return;
    }
    await dispatch((curr) =>
      activateIllustrationEffect(curr, {
        playerId: viewer,
        sourceIllustId: illust.instanceId,
        cardMap,
      })
    );
    clearSelections();
  };

  const handleConfirmEffectModal = async (result: EffectSelectionResult) => {
    const req = effectModalReq;
    if (!req) return;
    setEffectModalReq(null);

    if (req.trigger === 'activated' && req.sourceIllustId) {
      await dispatch((curr) =>
        activateIllustrationEffect(curr, {
          playerId: viewer,
          sourceIllustId: req.sourceIllustId!,
          targetIllustId: result.targetIllustId,
          targetOwner: result.targetOwner,
          selectedIds: result.selectedIds,
          cardMap,
        })
      );
      clearSelections();
      return;
    }

    if (req.sourceHandInstanceId) {
      await executePlayWithSelection(
        req.sourceHandInstanceId,
        req.cardDef,
        selectedPaletteIds,
        result
      );
    }
  };

  // 1人回し時はどちらのプレイヤーの誘発でも操作可能にし、オンライン対戦時は自分のプロンプトのみ開く
  const activePromptActor: PlayerId | null = state.pendingPrompt
    ? fixedPerspective
      ? state.pendingPrompt.playerId === viewer
        ? viewer
        : null
      : state.pendingPrompt.playerId
    : null;

  const handleConfirmPendingPrompt = async (result: EffectSelectionResult) => {
    if (!state.pendingPrompt || !activePromptActor) return;
    await dispatch((curr) =>
      resolvePendingPrompt(curr, {
        playerId: activePromptActor,
        cancelled: false,
        selectedIds: result.selectedIds,
        cardMap,
      })
    );
  };

  const handleCancelPendingPrompt = async () => {
    if (!state.pendingPrompt || !activePromptActor) return;
    await dispatch((curr) =>
      resolvePendingPrompt(curr, {
        playerId: activePromptActor,
        cancelled: true,
        cardMap,
      })
    );
  };

  const isOpponentIllustValidAttackTarget = (
    oppIllust: CanvasIllustration,
    attacker: CanvasIllustration | null
  ): boolean => {
    if (!attacker || oppIllust.subtype === 'haikei') return false;
    if (oppHasTaunt && !hasTauntEffect(oppIllust, cardMap)) return false;
    if (
      isChariotActive(attacker) &&
      (attacker.attackedTargetIdsThisTurn ?? []).includes(oppIllust.instanceId)
    ) {
      return false;
    }
    return true;
  };

  const detectDragTarget = (
    clientX: number,
    clientY: number,
    attacker: CanvasIllustration | null
  ): DragHoverTarget | null => {
    for (const c of oppState.canvas) {
      if (!isOpponentIllustValidAttackTarget(c, attacker)) continue;
      const el = oppCardRefs.current[c.instanceId];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return { kind: 'illust', targetId: c.instanceId };
      }
    }
    const allowDirect =
      !oppHasTaunt &&
      (!oppHasBlockers ||
        (attacker ? isTsuranukiradonActive(attacker) : false));
    if (allowDirect && oppDirectRef.current) {
      const rect = oppDirectRef.current.getBoundingClientRect();
      if (
        clientX >= rect.left - 12 &&
        clientX <= rect.right + 12 &&
        clientY >= rect.top - 12 &&
        clientY <= rect.bottom + 12
      ) {
        return { kind: 'player' };
      }
    }
    return null;
  };

  const handleMyUnitPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    illust: CanvasIllustration
  ) => {
    if (!canUnitAttack(illust)) return;
    const boardRect = boardRef.current?.getBoundingClientRect();
    if (!boardRect) return;
    const cardRect = e.currentTarget.getBoundingClientRect();
    const startX = cardRect.left + cardRect.width / 2 - boardRect.left;
    const startY = cardRect.top + cardRect.height / 2 - boardRect.top;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragAttack({
      attackerId: illust.instanceId,
      startX,
      startY,
      currentX: e.clientX - boardRect.left,
      currentY: e.clientY - boardRect.top,
      isDragging: false,
      hoverTarget: null,
    });
  };

  const handleMyUnitPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragAttack || !boardRef.current) return;
    const boardRect = boardRef.current.getBoundingClientRect();
    const cx = e.clientX - boardRect.left;
    const cy = e.clientY - boardRect.top;
    const dist = Math.hypot(cx - dragAttack.startX, cy - dragAttack.startY);
    const dragging = dragAttack.isDragging || dist > 14;
    const attacker =
      myState.canvas.find((c) => c.instanceId === dragAttack.attackerId) ??
      null;
    const hoverTarget = dragging
      ? detectDragTarget(e.clientX, e.clientY, attacker)
      : null;
    setDragAttack({
      ...dragAttack,
      currentX: cx,
      currentY: cy,
      isDragging: dragging,
      hoverTarget,
    });
  };

  const handleMyUnitPointerUp = async (
    e: React.PointerEvent<HTMLDivElement>,
    illust: CanvasIllustration
  ) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (dragAttack && dragAttack.isDragging) {
      const attacker =
        myState.canvas.find((c) => c.instanceId === dragAttack.attackerId) ??
        null;
      const target = detectDragTarget(e.clientX, e.clientY, attacker);
      const attackerId = dragAttack.attackerId;
      setDragAttack(null);
      if (target?.kind === 'illust') {
        await dispatch((curr) =>
          attackWithIllustration(curr, {
            attackerOwner: viewer,
            attackerIllustId: attackerId,
            targetIllustId: target.targetId,
            cardMap,
          })
        );
        setSelectedAttackerId(null);
      } else if (target?.kind === 'player') {
        await dispatch((curr) =>
          attackWithIllustration(curr, {
            attackerOwner: viewer,
            attackerIllustId: attackerId,
            cardMap,
          })
        );
        setSelectedAttackerId(null);
      }
      return;
    }
    setDragAttack(null);
    await handleTapMyCanvasCard(illust);
  };

  const handleTapMyCanvasCard = async (illust: CanvasIllustration) => {
    if (checkDoubleTap(`my_${illust.instanceId}`)) {
      setInspectTarget({ kind: 'canvas', illust, owner: viewer });
      return;
    }
    if (isMyTurn && isKakitasuMode && liveRecipeEval?.ok) {
      await handleExecutePlay(illust.instanceId);
      return;
    }
    if (
      isMyTurn &&
      selectedHandDef &&
      (selectedHandDef.category === 'idea' ||
        selectedHandDef.category === 'item')
    ) {
      setSelectedEffectTarget((prev) =>
        prev?.instanceId === illust.instanceId
          ? null
          : { instanceId: illust.instanceId, owner: viewer }
      );
      return;
    }
    if (canUnitAttack(illust)) {
      setSelectedHandId(null);
      setSelectedActivateId(null);
      setSelectedAttackerId((prev) =>
        prev === illust.instanceId ? null : illust.instanceId
      );
      return;
    }
    if (canActivateEffect(illust)) {
      setSelectedHandId(null);
      setSelectedAttackerId(null);
      setSelectedActivateId((prev) =>
        prev === illust.instanceId ? null : illust.instanceId
      );
      return;
    }
    setInspectTarget({ kind: 'canvas', illust, owner: viewer });
  };

  const handleTapOpponentCanvasCard = async (illust: CanvasIllustration) => {
    if (checkDoubleTap(`opp_${illust.instanceId}`)) {
      setInspectTarget({ kind: 'canvas', illust, owner: opponent });
      return;
    }
    if (isMyTurn && selectedAttackerId && illust.subtype !== 'haikei') {
      await dispatch((curr) =>
        attackWithIllustration(curr, {
          attackerOwner: viewer,
          attackerIllustId: selectedAttackerId,
          targetIllustId: illust.instanceId,
          cardMap,
        })
      );
      setSelectedAttackerId(null);
      return;
    }
    if (
      isMyTurn &&
      selectedHandDef &&
      (selectedHandDef.category === 'idea' ||
        selectedHandDef.category === 'item')
    ) {
      setSelectedEffectTarget((prev) =>
        prev?.instanceId === illust.instanceId
          ? null
          : { instanceId: illust.instanceId, owner: opponent }
      );
      return;
    }
    setInspectTarget({ kind: 'canvas', illust, owner: opponent });
  };

  const handOverlapPx =
    myState.hand.length > 5 ? -Math.min(28, (myState.hand.length - 5) * 6) : 4;
  const paletteOverlapPx =
    myState.palette.length > 6
      ? -Math.min(18, (myState.palette.length - 6) * 4)
      : 3;

  const faceUpGarbagePaints = myState.garbagePaints.filter(
    (p) => p.faceUp && !p.sealed
  );
  const sealedGarbagePaints = myState.garbagePaints.filter(
    (p) => p.sealed || !p.faceUp
  );
  const sealCapSum = faceUpGarbagePaints
    .filter((p) => selectedSealIds.includes(p.instanceId))
    .reduce((s, p) => s + p.baseCapacity, 0);

  const oppFieldBgUrl = fieldBgCandidates[0];
  const myLastGarbageCard = myState.garbageCards[0];
  const oppLastGarbageCard = oppState.garbageCards[0];

  const myLifeWasHit =
    activeActionFx?.type === 'attack_player' &&
    activeActionFx.targetPlayer === viewer;
  const oppLifeWasHit =
    activeActionFx?.type === 'attack_player' &&
    activeActionFx.targetPlayer === opponent;

  const renderPaletteCard = (
    pt: PaintInstance,
    interactive: boolean,
    isSelected = false
  ) => (
    <button
      key={pt.instanceId}
      type="button"
      className={`paint-palette-card ${
        isSelected ? 'paint-palette-card--selected' : ''
      } ${!pt.faceUp ? 'paint-palette-card--facedown' : ''}`}
      disabled={!interactive || !pt.faceUp}
      onClick={() => interactive && togglePaletteId(pt.instanceId)}
    >
      <FallbackImg
        candidates={
          pt.faceUp
            ? resolvePaintImageCandidates(pt, 320)
            : cardBackCandidates
        }
        alt={pt.faceUp ? `${pt.color}${pt.baseCapacity}` : '裏絵具'}
      />
    </button>
  );

  const renderUnitKeywordBadges = (
    c: CanvasIllustration,
    stats: ReturnType<typeof computeIllustrationStats>,
    isOwn: boolean
  ) => {
    const badges: Array<{ key: string; label: string; bg: string; color: string }> = [];
    if (c.effectNegated) {
      badges.push({
        key: 'negated',
        label: '効果無',
        bg: '#475569',
        color: '#e2e8f0',
      });
    } else {
      if (hasTauntEffect(c, cardMap)) {
        badges.push({
          key: 'taunt',
          label: '🛡挑発',
          bg: '#0284c7',
          color: '#ffffff',
        });
      }
      if (stats.hasPierce) {
        badges.push({
          key: 'pierce',
          label: '貫通',
          bg: '#dc2626',
          color: '#ffffff',
        });
      }
      if (isOwn && canActivateEffect(c)) {
        badges.push({
          key: 'activate',
          label: '⚡起動',
          bg: '#f59e0b',
          color: '#0f172a',
        });
      }
    }
    // 貼られている効果ふせん（威圧・捨て身の突撃 等）の明記バッジ
    const effectNotes = getAttachedEffectNotes(c);
    for (const en of effectNotes) {
      badges.push({
        key: en.id,
        label: en.badge,
        bg: '#ea580c',
        color: '#ffffff',
      });
    }
    if (c.attachedKakitasu.length > 0) {
      badges.push({
        key: 'kaki',
        label: `+${c.attachedKakitasu.length}`,
        bg: '#f97316',
        color: '#ffffff',
      });
    }
    if (badges.length === 0) return null;
    return (
      <div
        style={{
          position: 'absolute',
          top: 2,
          left: 2,
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          pointerEvents: 'none',
          maxWidth: 'calc(100% - 4px)',
        }}
      >
        {badges.map((b) => (
          <span
            key={b.key}
            style={{
              fontSize: 7.5,
              fontWeight: 900,
              padding: '1px 4px',
              borderRadius: 4,
              background: b.bg,
              color: b.color,
              lineHeight: 1.2,
              boxShadow: '0 1px 3px rgba(0,0,0,0.65)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {b.label}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div className="paint-app-shell" ref={boardRef}>
      {/* アクション・エフェクト カットイン演出 */}
      {activeActionFx && (
        <div
          key={activeActionFx.id}
          className={`paint-action-cutin ${
            activeActionFx.type === 'end_turn'
              ? 'paint-action-cutin--turn'
              : activeActionFx.actor !== viewer
                ? 'paint-action-cutin--opp'
                : ''
          }`}
        >
          {activeActionFx.cardId && cardMap[activeActionFx.cardId] && (
            <div style={{ width: 42, flexShrink: 0 }}>
              <div className="paint-card-frame">
                <FallbackImg
                  candidates={resolveCardImageCandidates(
                    cardMap[activeActionFx.cardId],
                    320
                  )}
                  alt={cardMap[activeActionFx.cardId].name}
                />
              </div>
            </div>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.06em',
                color: activeActionFx.actor !== viewer ? '#fda4af' : '#7dd3fc',
              }}
            >
              {activeActionFx.actor === viewer
                ? 'YOUR ACTION'
                : 'OPPONENT ACTION'}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 900, color: '#ffffff' }}>
              {activeActionFx.title}
            </div>
            <div
              style={{
                fontSize: 11,
                color: '#cbd5e1',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {activeActionFx.subtitle}
            </div>
          </div>
        </div>
      )}

      {/* 1) トップHUDバー */}
      <div>
        <header className="paint-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              className={`paint-badge ${
                isMyTurn ? 'paint-badge--turn' : 'paint-badge--wait'
              }`}
            >
              T{state.turnNumber}・{isMyTurn ? 'YOUR TURN' : 'OPPONENT'}
            </span>
            <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700 }}>
              {viewer.toUpperCase()}
            </span>
            {hyakkiActive && (
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 800,
                  padding: '1px 5px',
                  borderRadius: 999,
                  background: 'rgba(192, 38, 211, 0.28)',
                  color: '#f0abfc',
                  border: '1px solid rgba(217, 70, 239, 0.5)',
                }}
              >
                百鬼夜行中
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10 }}>
              相手手札 <strong>{oppState.hand.length}</strong>
              {maskOpponentPrivateZones ? '🔒' : ''}
            </span>
            {headerExtra}
          </div>
        </header>
        {topBanner}
      </div>

      {/* 2) 相手フィールド帯 */}
      <section
        className="paint-field-mat paint-field-mat--opp"
        aria-label="相手フィールド"
      >
        {oppFieldBgUrl && (
          <div
            className="paint-field-mat-bg"
            style={{ backgroundImage: `url(${oppFieldBgUrl})` }}
          />
        )}
        <div className="paint-field-mat-scrim" />
        <div className="paint-field-row">
          <div className="paint-zone-piles">
            <div className="paint-pile-slot">
              {oppState.storage.length > 0 && (
                <FallbackImg candidates={cardBackCandidates} alt="相手山札" />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">DECK</span>
                <span className="paint-pile-count">
                  {oppState.storage.length}
                </span>
              </div>
            </div>

            <button
              ref={oppDirectRef}
              type="button"
              className={`paint-pile-slot ${
                canDirectAttack ? 'paint-pile-slot--direct' : ''
              } ${oppLifeWasHit ? 'paint-pile-slot--hit' : ''}`}
              onClick={async () => {
                if (canDirectAttack && selectedAttackerId) {
                  await dispatch((curr) =>
                    attackWithIllustration(curr, {
                      attackerOwner: viewer,
                      attackerIllustId: selectedAttackerId,
                      cardMap,
                    })
                  );
                  setSelectedAttackerId(null);
                }
              }}
            >
              {oppState.life.length > 0 && (
                <FallbackImg candidates={cardBackCandidates} alt="相手ライフ" />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">
                  {canDirectAttack ? 'DIRECT' : 'LIFE'}
                </span>
                <span className="paint-pile-count paint-pile-count--life">
                  {oppLifeCap}
                </span>
              </div>
              {oppLifeWasHit && activeActionFx?.damage !== undefined && (
                <span className="paint-damage-pop">
                  -{activeActionFx.damage}
                </span>
              )}
            </button>

            <div className="paint-pile-slot">
              {oppLastGarbageCard && cardMap[oppLastGarbageCard.cardId] && (
                <FallbackImg
                  candidates={resolveCardImageCandidates(
                    cardMap[oppLastGarbageCard.cardId],
                    320
                  )}
                  alt="相手ゴミ箱"
                />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">TRASH</span>
                <span className="paint-pile-count">
                  {oppState.garbageCards.length + oppState.garbagePaints.length}
                </span>
              </div>
            </div>
          </div>

          <div
            className="paint-palette-tray"
            style={{ '--palette-overlap': '-8px' } as React.CSSProperties}
          >
            {oppState.palette.length === 0 ? (
              <span style={{ fontSize: 10, color: '#94a3b8', paddingLeft: 4 }}>
                相手パレット空
              </span>
            ) : (
              oppState.palette.map((pt) => renderPaletteCard(pt, false, false))
            )}
          </div>
        </div>
      </section>

      {/* 3) 相手キャンバス */}
      <section
        className="paint-canvas-area paint-canvas-area--opp"
        aria-label="相手キャンバス"
      >
        {oppState.canvas.length === 0 ? (
          <div className="paint-canvas-empty">
            相手キャンバスは空（直接攻撃可能）
          </div>
        ) : (
          oppState.canvas.map((c) => {
            const def = cardMap[c.cardId];
            const stats = computeIllustrationStats(state, c, cardMap);
            const targetable = isOpponentIllustValidAttackTarget(
              c,
              activeAttackerIllust
            );
            const isEffectSelected =
              selectedEffectTarget?.owner === opponent &&
              selectedEffectTarget.instanceId === c.instanceId;
            const isDragHovered =
              dragAttack?.hoverTarget?.kind === 'illust' &&
              dragAttack.hoverTarget.targetId === c.instanceId;
            const isHit =
              activeActionFx?.type === 'attack_illust' &&
              activeActionFx.targetIllustId === c.instanceId;
            const isSummoned =
              (activeActionFx?.type === 'draw_illust' ||
                activeActionFx?.type === 'kakitasu') &&
              activeActionFx.targetIllustId === c.instanceId;

            return (
              <div
                key={c.instanceId}
                ref={(el) => {
                  oppCardRefs.current[c.instanceId] = el;
                }}
                className={`paint-canvas-unit ${
                  c.subtype === 'haikei' ? 'paint-canvas-unit--haikei' : ''
                } ${isEffectSelected ? 'paint-canvas-unit--selected' : ''} ${
                  targetable || isDragHovered
                    ? 'paint-canvas-unit--targetable'
                    : ''
                } ${isHit ? 'paint-canvas-unit--hit' : ''} ${
                  isSummoned ? 'paint-canvas-unit--summon' : ''
                }`}
                onClick={() => handleTapOpponentCanvasCard(c)}
              >
                {isHit && activeActionFx?.damage !== undefined && (
                  <span className="paint-damage-pop">
                    {activeActionFx.damage > 0
                      ? `-${activeActionFx.damage}`
                      : 'GUARD'}
                  </span>
                )}
                {renderUnitKeywordBadges(c, stats, false)}
                {c.stickers.length > 0 && (
                  <div className="paint-unit-stickers">
                    {c.stickers.map((sid, idx) => (
                      <StickerBadgeImg
                        key={`${sid}_${idx}`}
                        stickerId={sid}
                      />
                    ))}
                  </div>
                )}
                <div className="paint-card-frame">
                  <FallbackImg
                    candidates={resolveCardImageCandidates(def, 320)}
                    alt={def?.name ?? c.cardId}
                  />
                </div>
                <div className="paint-unit-footer">
                  {c.subtype !== 'haikei' ? (
                    <>
                      <span className="dcg-stat-orb dcg-stat-orb--atk">
                        {stats.atk}
                      </span>
                      <span className="dcg-stat-orb dcg-stat-orb--def">
                        {stats.def}
                      </span>
                      <span className="dcg-stat-orb dcg-stat-orb--life">
                        ♥{stats.lifeCapacity}
                      </span>
                    </>
                  ) : (
                    <span
                      style={{
                        width: '100%',
                        textAlign: 'center',
                        fontSize: 9,
                        fontWeight: 800,
                        color: '#a5b4fc',
                      }}
                    >
                      はいけい ♥{stats.lifeCapacity}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* 4) 中央ガイドバー */}
      <div
        className={`paint-guide-bar ${
          state.winner
            ? 'paint-guide-bar--victory'
            : toast
              ? 'paint-guide-bar--alert'
              : ''
        }`}
      >
        <span className="paint-guide-text">
          {state.winner
            ? `🏆 勝者: ${state.winner.toUpperCase()} (${state.winReason})`
            : state.pendingPrompt && !activePromptActor
              ? `⏳ 相手が「${cardMap[state.pendingPrompt.sourceCardId]?.name ?? '効果'}」を選択中...`
              : toast
                ? `⚠ ${toast}`
              : isKakitasuMode
                ? liveRecipeEval?.ok
                  ? '✨ かきたし先の自分イラストをタップ！'
                  : `🎨 絵具を選択: ${liveRecipeEval?.reason ?? ''}`
                : selectedAttackerId
                  ? canDirectAttack
                    ? oppHasBlockers
                      ? '🎯 相手イラスト または 相手LIFE(1ダメ) をタップ！'
                      : '🎯 相手 LIFE をタップして直接攻撃！'
                    : oppHasTaunt
                      ? '🛡 挑発を持つ相手イラストをタップして攻撃'
                      : '⚔️ 攻撃対象の相手イラストをタップ'
                  : selectedActivatableIllust
                    ? `⚡ 「${cardMap[selectedActivatableIllust.cardId]?.name ?? ''}」の起動効果を発動できます`
                    : selectedHandDef
                      ? isSelectedItemBlocked
                        ? `${selectedHandDef.name}: このターンすでにアイテムを使用済みです`
                        : `${selectedHandDef.name}: ${
                            liveRecipeEval
                              ? liveRecipeEval.ok
                                ? '準備OK'
                                : liveRecipeEval.reason
                              : '使用可能'
                          }`
                      : 'ドラッグ矢印またはタップで攻撃・ダブルタップで詳細'}
        </span>

        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
          {selectedActivatableIllust && isMyTurn && (
            <button
              type="button"
              className="paint-btn paint-btn--gold"
              style={{ padding: '4px 10px', fontSize: 10.5 }}
              onClick={() =>
                handleTriggerActivatedEffect(selectedActivatableIllust)
              }
            >
              ⚡ 起動効果
            </button>
          )}
          {selectedActivateId && !selectedHandDef && (
            <button
              type="button"
              className="paint-btn paint-btn--ghost"
              style={{ padding: '4px 8px', fontSize: 10 }}
              onClick={() => {
                const found = myState.canvas.find(
                  (c) => c.instanceId === selectedActivateId
                );
                if (found) {
                  setInspectTarget({
                    kind: 'canvas',
                    illust: found,
                    owner: viewer,
                  });
                }
              }}
            >
              詳細
            </button>
          )}
          {selectedHandDef && (
            <button
              type="button"
              className="paint-btn paint-btn--ghost"
              style={{ padding: '4px 8px', fontSize: 10 }}
              onClick={() =>
                setInspectTarget({ kind: 'hand', card: selectedHandDef })
              }
            >
              詳細
            </button>
          )}
          {selectedHandDef && !isKakitasuMode && isMyTurn && (
            <button
              type="button"
              className="paint-btn paint-btn--gold"
              style={{ padding: '4px 11px', fontSize: 11 }}
              disabled={Boolean(
                (selectedCardNeedsRecipe && !liveRecipeEval?.ok) ||
                  isSelectedItemBlocked
              )}
              onClick={() => handleExecutePlay()}
            >
              {selectedHandDef.category === 'illust' ? '🎨 描く' : '✨ 使用'}
            </button>
          )}
        </div>
      </div>

      {/* 5) 自分キャンバス */}
      <section
        className="paint-canvas-area paint-canvas-area--self"
        aria-label="自分キャンバス"
      >
        {myState.canvas.length === 0 ? (
          <div className="paint-canvas-empty">
            手札のイラストとパレットの絵具を選んで「描く」
          </div>
        ) : (
          myState.canvas.map((c) => {
            const def = cardMap[c.cardId];
            const stats = computeIllustrationStats(state, c, cardMap);
            const ready = canUnitAttack(c);
            const activateReady = canActivateEffect(c);
            const exhausted =
              c.subtype !== 'haikei' && !ready && !activateReady;
            const isSelected =
              selectedAttackerId === c.instanceId ||
              selectedActivateId === c.instanceId ||
              (selectedEffectTarget?.owner === viewer &&
                selectedEffectTarget.instanceId === c.instanceId);
            const kakitasuReady =
              isKakitasuMode &&
              Boolean(liveRecipeEval?.ok) &&
              c.subtype !== 'haikei';
            const isHit =
              activeActionFx?.type === 'attack_illust' &&
              activeActionFx.targetIllustId === c.instanceId;
            const isSummoned =
              (activeActionFx?.type === 'draw_illust' ||
                activeActionFx?.type === 'kakitasu') &&
              activeActionFx.targetIllustId === c.instanceId;

            return (
              <div
                key={c.instanceId}
                className={`paint-canvas-unit ${
                  c.subtype === 'haikei' ? 'paint-canvas-unit--haikei' : ''
                } ${(ready || activateReady) && !isSelected ? 'paint-canvas-unit--ready' : ''} ${
                  isSelected ? 'paint-canvas-unit--selected' : ''
                } ${kakitasuReady ? 'paint-canvas-unit--targetable' : ''} ${
                  exhausted ? 'paint-canvas-unit--attacked' : ''
                } ${isHit ? 'paint-canvas-unit--hit' : ''} ${
                  isSummoned ? 'paint-canvas-unit--summon' : ''
                }`}
                onPointerDown={(e) => handleMyUnitPointerDown(e, c)}
                onPointerMove={handleMyUnitPointerMove}
                onPointerUp={(e) => handleMyUnitPointerUp(e, c)}
                onClick={() => {
                  if (!ready) void handleTapMyCanvasCard(c);
                }}
              >
                {isHit && activeActionFx?.damage !== undefined && (
                  <span className="paint-damage-pop">
                    {activeActionFx.damage > 0
                      ? `-${activeActionFx.damage}`
                      : 'GUARD'}
                  </span>
                )}
                {renderUnitKeywordBadges(c, stats, true)}
                {c.stickers.length > 0 && (
                  <div className="paint-unit-stickers">
                    {c.stickers.map((sid, idx) => (
                      <StickerBadgeImg
                        key={`${sid}_${idx}`}
                        stickerId={sid}
                      />
                    ))}
                  </div>
                )}
                <div className="paint-card-frame">
                  <FallbackImg
                    candidates={resolveCardImageCandidates(def, 320)}
                    alt={def?.name ?? c.cardId}
                  />
                </div>
                <div className="paint-unit-footer">
                  {c.subtype !== 'haikei' ? (
                    <>
                      <span className="dcg-stat-orb dcg-stat-orb--atk">
                        {stats.atk}
                      </span>
                      <span className="dcg-stat-orb dcg-stat-orb--def">
                        {stats.def}
                      </span>
                      <span className="dcg-stat-orb dcg-stat-orb--life">
                        ♥{stats.lifeCapacity}
                      </span>
                    </>
                  ) : (
                    <span
                      style={{
                        width: '100%',
                        textAlign: 'center',
                        fontSize: 9,
                        fontWeight: 800,
                        color: '#a5b4fc',
                      }}
                    >
                      はいけい ♥{stats.lifeCapacity}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* 6) 自分フィールド帯 */}
      <section
        className="paint-field-mat paint-field-mat--self"
        aria-label="自分フィールド"
      >
        {oppFieldBgUrl && (
          <div
            className="paint-field-mat-bg"
            style={{ backgroundImage: `url(${oppFieldBgUrl})` }}
          />
        )}
        <div className="paint-field-mat-scrim" />
        <div className="paint-field-row">
          <div className="paint-zone-piles">
            <button
              type="button"
              className="paint-pile-slot"
              onClick={() => {
                setSelectedSealIds([]);
                setGarbageModalOpen(true);
              }}
            >
              {myLastGarbageCard && cardMap[myLastGarbageCard.cardId] && (
                <FallbackImg
                  candidates={resolveCardImageCandidates(
                    cardMap[myLastGarbageCard.cardId],
                    320
                  )}
                  alt="自分ゴミ箱"
                />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">TRASH</span>
                <span className="paint-pile-count">
                  {myState.garbageCards.length + myState.garbagePaints.length}
                </span>
              </div>
            </button>

            {/* ライフ束（補充はターン開始時モーダルからのみ可能） */}
            <div
              className={`paint-pile-slot ${
                myLifeWasHit ? 'paint-pile-slot--hit' : ''
              }`}
            >
              {myState.life.length > 0 && (
                <FallbackImg candidates={cardBackCandidates} alt="自分ライフ" />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">LIFE</span>
                <span className="paint-pile-count paint-pile-count--life">
                  {myLifeCap}
                </span>
              </div>
              {myLifeWasHit && activeActionFx?.damage !== undefined && (
                <span className="paint-damage-pop">
                  -{activeActionFx.damage}
                </span>
              )}
            </div>

            <div className="paint-pile-slot">
              {myState.storage.length > 0 && (
                <FallbackImg candidates={cardBackCandidates} alt="自分山札" />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">DECK</span>
                <span className="paint-pile-count">
                  {myState.storage.length}
                </span>
              </div>
            </div>
          </div>

          <div
            className="paint-palette-tray"
            style={
              {
                '--palette-overlap': `${paletteOverlapPx}px`,
              } as React.CSSProperties
            }
          >
            {myState.palette.length === 0 ? (
              <span style={{ fontSize: 10, color: '#94a3b8', paddingLeft: 4 }}>
                パレット空（ターン開始時にライフから補充）
              </span>
            ) : (
              myState.palette.map((pt) =>
                renderPaletteCard(
                  pt,
                  isMyTurn,
                  selectedPaletteIds.includes(pt.instanceId)
                )
              )
            )}
          </div>
        </div>
      </section>

      {/* 7) 自分手札ファン */}
      <section
        className="paint-hand-fan"
        style={
          { '--hand-overlap': `${handOverlapPx}px` } as React.CSSProperties
        }
        aria-label="手札"
      >
        {myState.hand.map((c) => {
          const def = cardMap[c.cardId];
          const selected = selectedHandId === c.instanceId;
          return (
            <div
              key={c.instanceId}
              className={`paint-hand-card ${
                selected ? 'paint-hand-card--selected' : ''
              }`}
              onClick={() => {
                if (checkDoubleTap(`hand_${c.instanceId}`) && def) {
                  setInspectTarget({ kind: 'hand', card: def });
                  return;
                }
                setSelectedAttackerId(null);
                setSelectedActivateId(null);
                setSelectedHandId((prev) =>
                  prev === c.instanceId ? null : c.instanceId
                );
              }}
            >
              <FallbackImg
                candidates={resolveCardImageCandidates(def, 320)}
                alt={def?.name ?? c.cardId}
              />
            </div>
          );
        })}
      </section>

      {/* 8) 下部操作ドック */}
      <footer className="paint-action-dock">
        <button
          type="button"
          className="paint-btn"
          onClick={() => {
            setSelectedSealIds([]);
            setGarbageModalOpen(true);
          }}
        >
          ゴミ箱/封彩
        </button>
        <button
          type="button"
          className="paint-btn"
          onClick={() => setManualOpen(true)}
        >
          手動補助
        </button>
        <button
          type="button"
          className="paint-btn"
          onClick={() => setLogDrawerOpen(true)}
        >
          ログ({state.log.length})
        </button>
        <button
          type="button"
          className="paint-btn paint-btn--primary"
          disabled={!isMyTurn}
          onClick={async () => {
            clearSelections();
            await dispatch((curr) => endTurn(curr, viewer, cardMap));
          }}
        >
          ターン終了
        </button>
      </footer>

      {/* ドラッグ矢印攻撃SVGオーバーレイ */}
      {dragAttack?.isDragging && (
        <svg className="paint-attack-arrow-layer">
          <defs>
            <marker
              id="paint-arrow-head"
              markerWidth="10"
              markerHeight="10"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path
                d="M0,0 L0,6 L8,3 z"
                fill={dragAttack.hoverTarget ? '#f43f5e' : '#38bdf8'}
              />
            </marker>
          </defs>
          <line
            x1={dragAttack.startX}
            y1={dragAttack.startY}
            x2={dragAttack.currentX}
            y2={dragAttack.currentY}
            stroke={dragAttack.hoverTarget ? '#f43f5e' : '#38bdf8'}
            strokeWidth="5"
            strokeLinecap="round"
            markerEnd="url(#paint-arrow-head)"
          />
        </svg>
      )}

      {/* ターン開始時・絵具補充確認モーダル（ターン開始時のみ補充可能） */}
      {showTurnStartChargeModal && (
        <div className="paint-modal-backdrop">
          <div
            className="paint-modal-sheet"
            style={{ display: 'grid', gap: 12 }}
          >
            <div className="paint-modal-header" style={{ marginBottom: 0 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 900, color: '#fde047' }}>
                  💧 ターン {state.turnNumber} 開始：絵具の補充
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  ライフの上から絵具1枚をパレットに表側で加えることができます（補充できるのはターン開始時のみです）。
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                padding: 10,
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(148, 163, 184, 0.22)',
                fontSize: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 10, color: '#94a3b8' }}>現在の残りライフ</div>
                <div style={{ fontWeight: 900, color: '#fde047', fontSize: 14 }}>
                  {myState.life.length}枚（容量 {myLifeCap}）
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: '#94a3b8' }}>現在のパレット</div>
                <div style={{ fontWeight: 900, color: '#7dd3fc', fontSize: 14 }}>
                  {myState.palette.length}枚（表 {myState.palette.filter((p) => p.faceUp).length}枚）
                </div>
              </div>
            </div>

            {myState.life.length === 1 && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(244, 63, 94, 0.2)',
                  border: '1px solid rgba(251, 113, 133, 0.5)',
                  color: '#fecdd3',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                ⚠ ライフが残り1枚です！今補充するとライフが0になり敗北します。
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: 8 }}>
              <button
                type="button"
                className="paint-btn paint-btn--ghost"
                style={{ padding: '12px 10px', fontSize: 12.5 }}
                onClick={() =>
                  dispatch((curr) => skipLifeChargeToPalette(curr, viewer))
                }
              >
                補充しない
              </button>
              <button
                type="button"
                className="paint-btn paint-btn--gold"
                style={{ padding: '12px 10px', fontSize: 13 }}
                onClick={() =>
                  dispatch((curr) => chargeLifeToPalette(curr, viewer))
                }
              >
                💧 1枚補充する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 勝敗オーバーレイ */}
      {state.winner && (
        <div className="paint-outcome-overlay">
          <div
            style={{
              fontSize: 38,
              fontWeight: 900,
              letterSpacing: '0.12em',
              color: state.winner === viewer ? '#fbbf24' : '#fb7185',
            }}
          >
            {state.winner === viewer ? 'VICTORY' : 'DEFEAT'}
          </div>
          <div style={{ fontSize: 13, color: '#cbd5e1' }}>
            勝者: {state.winner.toUpperCase()}（{state.winReason}）
          </div>
          <div
            style={{
              display: 'grid',
              gap: 8,
              width: '100%',
              maxWidth: 260,
              marginTop: 6,
            }}
          >
            {!externalState && p1Deck && p2Deck && (
              <button
                type="button"
                className="paint-btn paint-btn--gold"
                style={{ padding: '11px 20px', fontSize: 13.5 }}
                onClick={() => {
                  clearSelections();
                  setLocalState(
                    createInitialGameState({
                      format: initialFormat,
                      p1Deck,
                      p2Deck,
                      firstPlayer: 'p1',
                    })
                  );
                }}
              >
                🔄 もう一度対戦する
              </button>
            )}
            {onExitMatch && (
              <button
                type="button"
                className="paint-btn paint-btn--primary"
                style={{ padding: '11px 20px', fontSize: 13.5 }}
                onClick={onExitMatch}
              >
                🚪 {exitLabel}
              </button>
            )}
            {onSecondaryExit && secondaryExitLabel && (
              <button
                type="button"
                className="paint-btn paint-btn--ghost"
                style={{ padding: '10px 20px', fontSize: 12.5 }}
                onClick={onSecondaryExit}
              >
                {secondaryExitLabel}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ゴミ箱＆封彩モーダル */}
      {garbageModalOpen && (
        <div
          className="paint-modal-backdrop"
          onClick={() => setGarbageModalOpen(false)}
        >
          <div
            className="paint-modal-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="paint-modal-header">
              <strong>ゴミ箱＆封彩（容量2以上 → トークン1個）</strong>
              <button
                type="button"
                className="paint-btn paint-btn--ghost"
                onClick={() => setGarbageModalOpen(false)}
              >
                閉じる
              </button>
            </div>

            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
              表側の絵具（タップで封彩対象を選択）
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 6,
                marginBottom: 12,
              }}
            >
              {faceUpGarbagePaints.length === 0 ? (
                <p style={{ fontSize: 12, color: '#64748b' }}>
                  封彩できる表側の絵具がありません。
                </p>
              ) : (
                faceUpGarbagePaints.map((pt) => {
                  const sel = selectedSealIds.includes(pt.instanceId);
                  return (
                    <button
                      key={pt.instanceId}
                      type="button"
                      className={`paint-palette-card ${
                        sel ? 'paint-palette-card--selected' : ''
                      }`}
                      style={{ flex: '0 0 46px', marginLeft: 0 }}
                      onClick={() =>
                        setSelectedSealIds((prev) =>
                          prev.includes(pt.instanceId)
                            ? prev.filter((x) => x !== pt.instanceId)
                            : [...prev, pt.instanceId]
                        )
                      }
                    >
                      <FallbackImg
                        candidates={resolvePaintImageCandidates(pt, 320)}
                        alt={`${pt.color}${pt.baseCapacity}`}
                      />
                    </button>
                  );
                })
              )}
            </div>

            {sealCapSum >= 4 && (
              <div
                style={{
                  marginBottom: 10,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(245, 158, 11, 0.18)',
                  border: '1px solid rgba(251, 191, 36, 0.55)',
                  color: '#fde68a',
                  fontSize: 11,
                  fontWeight: 700,
                  lineHeight: 1.45,
                }}
              >
                ⚠ 容量合計が {sealCapSum} 選択されています。1回の封彩で生成されるトークン絵具は容量に関わらず1個のみです（余剰分は繰り越されません）。
              </div>
            )}

            <button
              type="button"
              className="paint-btn paint-btn--gold"
              style={{ width: '100%', marginBottom: 14 }}
              disabled={!isMyTurn || sealCapSum < 2}
              onClick={async () => {
                await dispatch((curr) =>
                  sealGarbageForToken(curr, viewer, selectedSealIds)
                );
                setSelectedSealIds([]);
                setGarbageModalOpen(false);
              }}
            >
              選択容量 {sealCapSum} を封彩してトークン1個を生成
            </button>

            {sealedGarbagePaints.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div
                  style={{ fontSize: 11, color: '#c084fc', marginBottom: 6 }}
                >
                  封彩済みの絵具（{sealedGarbagePaints.length}枚 / 合計容量{' '}
                  {sealedGarbagePaints.reduce(
                    (s, pt) => s + pt.baseCapacity,
                    0
                  )}
                  ）
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {sealedGarbagePaints.map((pt) => (
                    <div
                      key={pt.instanceId}
                      style={{
                        width: 40,
                        opacity: 0.72,
                        filter: 'saturate(0.65)',
                      }}
                    >
                      <div className="paint-card-frame">
                        <FallbackImg
                          candidates={resolvePaintImageCandidates(pt, 320)}
                          alt={`封彩 ${pt.color}${pt.baseCapacity}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
              ゴミ箱のカード ({myState.garbageCards.length}枚)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {myState.garbageCards.map((gc) => {
                const def = cardMap[gc.cardId];
                return (
                  <div
                    key={gc.instanceId}
                    style={{ width: 52, cursor: 'pointer' }}
                    onClick={() =>
                      def && setInspectTarget({ kind: 'hand', card: def })
                    }
                  >
                    <div className="paint-card-frame">
                      <FallbackImg
                        candidates={resolveCardImageCandidates(def, 320)}
                        alt={def?.name ?? gc.cardId}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* カード拡大詳細モーダル（起動効果・ふせん内訳・効果ふせん明記・かきたし一覧付き） */}
      {inspectTarget && (
        <div
          className="paint-modal-backdrop"
          onClick={() => setInspectTarget(null)}
        >
          <div
            className="paint-modal-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const card =
                inspectTarget.kind === 'hand'
                  ? inspectTarget.card
                  : cardMap[inspectTarget.illust.cardId];
              if (!card) return null;
              const stats =
                inspectTarget.kind === 'canvas'
                  ? computeIllustrationStats(
                      state,
                      inspectTarget.illust,
                      cardMap
                    )
                  : null;
              const canActivateFromInspect =
                inspectTarget.kind === 'canvas' &&
                inspectTarget.owner === viewer &&
                canActivateEffect(inspectTarget.illust);
              const attachedEffects =
                inspectTarget.kind === 'canvas'
                  ? getAttachedEffectNotes(inspectTarget.illust)
                  : [];
              const noteChips =
                inspectTarget.kind === 'canvas' &&
                inspectTarget.illust.subtype !== 'haikei'
                  ? buildNoteChips(inspectTarget.illust, inspectTarget.owner)
                  : null;

              return (
                <>
                  <div className="paint-modal-header">
                    <strong>{card.name}</strong>
                    <button
                      type="button"
                      className="paint-btn paint-btn--ghost"
                      onClick={() => setInspectTarget(null)}
                    >
                      閉じる
                    </button>
                  </div>

                  {canActivateFromInspect &&
                    inspectTarget.kind === 'canvas' && (
                      <button
                        type="button"
                        className="paint-btn paint-btn--gold"
                        style={{ width: '100%', marginBottom: 12, padding: 10 }}
                        onClick={() =>
                          handleTriggerActivatedEffect(inspectTarget.illust)
                        }
                      >
                        ⚡ このイラストの起動効果を発動する
                      </button>
                    )}

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '124px 1fr',
                      gap: 12,
                      marginBottom: 12,
                    }}
                  >
                    <div className="paint-card-frame">
                      <FallbackImg
                        candidates={resolveCardImageCandidates(card, 600)}
                        alt={card.name}
                      />
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gap: 6,
                        alignContent: 'start',
                        fontSize: 12,
                      }}
                    >
                      <div
                        style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}
                      >
                        <span className="paint-badge paint-badge--turn">
                          {card.category}
                          {card.subtype ? ` / ${card.subtype}` : ''}
                        </span>
                        {inspectTarget.kind === 'canvas' &&
                          inspectTarget.illust.effectNegated && (
                            <span className="paint-badge paint-badge--offline">
                              効果ふせん剥がし済
                            </span>
                          )}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <span style={{ color: '#94a3b8', fontSize: 11 }}>
                          レシピ:
                        </span>
                        <RecipePips recipe={card.recipe} />
                      </div>
                      {stats && inspectTarget.kind === 'canvas' && (
                        <div
                          style={{
                            display: 'flex',
                            gap: 5,
                            flexWrap: 'wrap',
                          }}
                        >
                          <span className="dcg-stat-orb dcg-stat-orb--atk">
                            ⚔{stats.atk}
                          </span>
                          <span className="dcg-stat-orb dcg-stat-orb--def">
                            🛡{stats.def}
                          </span>
                          <span className="dcg-stat-orb dcg-stat-orb--life">
                            ♥{stats.lifeCapacity}
                          </span>
                        </div>
                      )}
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        タグ: {card.tags.join(' / ') || 'なし'}
                      </div>
                      {inspectTarget.kind === 'canvas' &&
                        inspectTarget.illust.stickers.length > 0 && (
                          <div
                            style={{
                              display: 'flex',
                              gap: 4,
                              flexWrap: 'wrap',
                            }}
                          >
                            {inspectTarget.illust.stickers.map((sid, idx) => (
                              <StickerBadgeImg
                                key={`${sid}_${idx}`}
                                stickerId={sid}
                              />
                            ))}
                          </div>
                        )}
                    </div>
                  </div>

                  {/* 貼られているふせんの内訳（1枚ずつ表示） */}
                  {noteChips && stats && (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: 10,
                        borderRadius: 10,
                        background: 'rgba(15, 23, 42, 0.85)',
                        border: '1px solid rgba(148, 163, 184, 0.24)',
                        display: 'grid',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          color: '#e2e8f0',
                        }}
                      >
                        📝 貼られているふせんの内訳
                      </div>
                      <div style={{ display: 'grid', gap: 4 }}>
                        <div style={{ fontSize: 10.5, color: '#fca5a5', fontWeight: 800 }}>
                          攻撃ふせん（合計 {stats.atk}）
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {noteChips.atkChips.length === 0 ? (
                            <span style={{ fontSize: 10.5, color: '#64748b' }}>
                              なし
                            </span>
                          ) : (
                            noteChips.atkChips.map((chip) => (
                              <span
                                key={chip.key}
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  padding: '3px 7px',
                                  borderRadius: 6,
                                  background: chip.isNegative
                                    ? 'rgba(100, 116, 139, 0.35)'
                                    : 'rgba(239, 68, 68, 0.22)',
                                  border: `1px solid ${
                                    chip.isNegative
                                      ? 'rgba(148, 163, 184, 0.45)'
                                      : 'rgba(248, 113, 113, 0.5)'
                                  }`,
                                  color: '#fecaca',
                                }}
                              >
                                {chip.label}:{' '}
                                {chip.modifiedBy ? (
                                  <>
                                    <span
                                      style={{
                                        textDecoration: 'line-through',
                                        opacity: 0.7,
                                      }}
                                    >
                                      {chip.rawValue}
                                    </span>
                                    {' → '}
                                    <strong style={{ color: '#fde047' }}>
                                      {chip.effectiveValue}
                                    </strong>
                                    ({chip.modifiedBy})
                                  </>
                                ) : (
                                  <strong>
                                    {chip.rawValue > 0 && chip.label !== '基礎'
                                      ? `+${chip.rawValue}`
                                      : chip.rawValue}
                                  </strong>
                                )}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'grid', gap: 4 }}>
                        <div style={{ fontSize: 10.5, color: '#93c5fd', fontWeight: 800 }}>
                          防御ふせん（合計 {stats.def}）
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {noteChips.defChips.length === 0 ? (
                            <span style={{ fontSize: 10.5, color: '#64748b' }}>
                              なし
                            </span>
                          ) : (
                            noteChips.defChips.map((chip) => (
                              <span
                                key={chip.key}
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  padding: '3px 7px',
                                  borderRadius: 6,
                                  background: chip.isNegative
                                    ? 'rgba(100, 116, 139, 0.35)'
                                    : 'rgba(59, 130, 246, 0.22)',
                                  border: `1px solid ${
                                    chip.isNegative
                                      ? 'rgba(148, 163, 184, 0.45)'
                                      : 'rgba(96, 165, 250, 0.5)'
                                  }`,
                                  color: '#bfdbfe',
                                }}
                              >
                                {chip.label}:{' '}
                                {chip.modifiedBy ? (
                                  <>
                                    <span
                                      style={{
                                        textDecoration: 'line-through',
                                        opacity: 0.7,
                                      }}
                                    >
                                      {chip.rawValue}
                                    </span>
                                    {' → '}
                                    <strong style={{ color: '#fde047' }}>
                                      {chip.effectiveValue}
                                    </strong>
                                    ({chip.modifiedBy})
                                  </>
                                ) : (
                                  <strong>
                                    {chip.rawValue > 0 && chip.label !== '基礎'
                                      ? `+${chip.rawValue}`
                                      : chip.rawValue}
                                  </strong>
                                )}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 追加で貼られている効果ふせんの明記（威圧・捨て身の突撃 等） */}
                  {inspectTarget.kind === 'canvas' &&
                    attachedEffects.length > 0 && (
                      <div style={{ marginBottom: 12, display: 'grid', gap: 6 }}>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            color: '#fdba74',
                          }}
                        >
                          📌 追加で貼られている効果ふせん（
                          {attachedEffects.length}枚）
                        </div>
                        {attachedEffects.map((ef) => (
                          <div
                            key={ef.id}
                            style={{
                              padding: '8px 10px',
                              borderRadius: 9,
                              background: 'rgba(234, 88, 12, 0.18)',
                              border: '1px solid rgba(251, 146, 60, 0.55)',
                              fontSize: 11.5,
                              lineHeight: 1.45,
                            }}
                          >
                            <div
                              style={{
                                fontWeight: 900,
                                color: '#fed7aa',
                                marginBottom: 2,
                              }}
                            >
                              【{ef.title}】
                            </div>
                            <div style={{ color: '#f8fafc' }}>{ef.text}</div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* かきたしされたイラスト一覧表示 */}
                  {inspectTarget.kind === 'canvas' &&
                    inspectTarget.illust.attachedKakitasu.length > 0 && (
                      <div style={{ marginBottom: 12 }}>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            color: '#fdba74',
                            marginBottom: 6,
                          }}
                        >
                          ➕ かきたしされたイラスト（
                          {inspectTarget.illust.attachedKakitasu.length}枚）
                        </div>
                        <div style={{ display: 'grid', gap: 6 }}>
                          {inspectTarget.illust.attachedKakitasu.map((kaki) => {
                            const kDef = cardMap[kaki.cardId];
                            const kAtk =
                              kDef?.baseAtkNotes.reduce((a, b) => a + b, 0) ??
                              0;
                            const kDefVal =
                              kDef?.baseDefNotes.reduce((a, b) => a + b, 0) ??
                              0;
                            return (
                              <div
                                key={kaki.instanceId}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '46px 1fr',
                                  gap: 8,
                                  padding: 7,
                                  borderRadius: 10,
                                  background: 'rgba(249, 115, 22, 0.12)',
                                  border: '1px solid rgba(251, 146, 60, 0.35)',
                                  alignItems: 'center',
                                }}
                              >
                                <div className="paint-card-frame">
                                  <FallbackImg
                                    candidates={resolveCardImageCandidates(
                                      kDef,
                                      320
                                    )}
                                    alt={kDef?.name ?? kaki.cardId}
                                  />
                                </div>
                                <div
                                  style={{
                                    fontSize: 11,
                                    display: 'grid',
                                    gap: 3,
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                    }}
                                  >
                                    <strong>{kDef?.name ?? kaki.cardId}</strong>
                                    <span className="dcg-stat-orb dcg-stat-orb--atk">
                                      +{kAtk}
                                    </span>
                                    <span className="dcg-stat-orb dcg-stat-orb--def">
                                      +{kDefVal}
                                    </span>
                                  </div>
                                  {kDef?.effectText && (
                                    <div
                                      style={{
                                        color: '#cbd5e1',
                                        fontSize: 10.5,
                                      }}
                                    >
                                      {kDef.effectText}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {inspectTarget.kind === 'canvas' && (
                    <div style={{ marginBottom: 10 }}>
                      <div
                        style={{
                          fontSize: 11,
                          color: '#94a3b8',
                          marginBottom: 5,
                        }}
                      >
                        重ねられた絵具（ライフ合計 {stats?.lifeCapacity ?? 0}）
                      </div>
                      <div
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}
                      >
                        {inspectTarget.illust.attachedPaints.map((pt) => (
                          <div key={pt.instanceId} style={{ width: 40 }}>
                            <div className="paint-card-frame">
                              <FallbackImg
                                candidates={resolvePaintImageCandidates(
                                  pt,
                                  320
                                )}
                                alt={`${pt.color}${pt.baseCapacity}`}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(15, 23, 42, 0.8)',
                      border: '1px solid rgba(148, 163, 184, 0.2)',
                      fontSize: 12.5,
                      lineHeight: 1.55,
                      whiteSpace: 'pre-wrap',
                      opacity:
                        inspectTarget.kind === 'canvas' &&
                        inspectTarget.illust.effectNegated
                          ? 0.55
                          : 1,
                    }}
                  >
                    {inspectTarget.kind === 'canvas' &&
                    inspectTarget.illust.effectNegated
                      ? `（元の効果ふせんは剥がされています）\n${card.effectText || '効果テキストなし'}`
                      : card.effectText || '効果テキストなし'}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* バトルログドロワー */}
      {logDrawerOpen && (
        <div
          className="paint-modal-backdrop"
          onClick={() => setLogDrawerOpen(false)}
        >
          <div
            className="paint-modal-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="paint-modal-header">
              <strong>バトルログ</strong>
              <button
                type="button"
                className="paint-btn paint-btn--ghost"
                onClick={() => setLogDrawerOpen(false)}
              >
                閉じる
              </button>
            </div>
            <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
              {[...state.log].reverse().map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.78)',
                    borderLeft: '3px solid #38bdf8',
                  }}
                >
                  <strong style={{ color: '#7dd3fc' }}>
                    [T{entry.turnNumber}]
                  </strong>{' '}
                  {entry.message}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* カード効果対象選択モーダル（事前選択＋誘発プロンプト共通） */}
      <EffectSelectionModal
        request={activePromptActor ? null : effectModalReq}
        pendingPrompt={activePromptActor ? state.pendingPrompt : null}
        state={state}
        actor={activePromptActor ?? viewer}
        cardMap={cardMap}
        onConfirm={
          activePromptActor
            ? handleConfirmPendingPrompt
            : handleConfirmEffectModal
        }
        onCancel={
          activePromptActor
            ? handleCancelPendingPrompt
            : () => setEffectModalReq(null)
        }
      />

      <ManualAssistModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        state={state}
        actor={viewer}
        cardMap={cardMap}
        onDispatch={dispatch}
      />
    </div>
  );
};
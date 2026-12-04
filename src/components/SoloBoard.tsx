import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PAINT_COLOR_META } from '../data/paints';
import {
  attackWithIllustration,
  chargeLifeToPalette,
  computeIllustrationStats,
  createInitialGameState,
  drawIllustrationToCanvas,
  endTurn,
  evaluatePaletteForRecipe,
  getOpponentId,
  hasBlockingOpponentIllustration,
  sealGarbageForToken,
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
  resolveBoardAssetCandidates,
  resolveCardImageCandidates,
  resolvePaintImageCandidates,
  resolveStickerImageCandidates,
} from '../utils/gameAssets';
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

const FallbackImg: React.FC<{
  candidates: string[];
  alt: string;
  className?: string;
}> = ({ candidates, alt, className = 'paint-card-img' }) => {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [candidates]);

  if (candidates.length === 0) return null;
  return (
    <img
      src={candidates[Math.min(idx, candidates.length - 1)]}
      alt={alt}
      className={className}
      draggable={false}
      loading="lazy"
      onError={() =>
        setIdx((prev) => Math.min(prev + 1, candidates.length - 1))
      }
    />
  );
};

const StickerBadgeImg: React.FC<{ stickerId: StickerId }> = ({ stickerId }) => {
  const def = STICKER_DEFINITIONS[stickerId];
  const candidates = useMemo(
    () => resolveStickerImageCandidates(stickerId, 160),
    [stickerId]
  );
  const [failed, setFailed] = useState(false);

  if (candidates.length === 0 || failed) {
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
  return (
    <img
      src={candidates[0]}
      alt={def.name}
      title={def.name}
      className="paint-sticker-img"
      onError={() => setFailed(true)}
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
  const [selectedEffectTarget, setSelectedEffectTarget] = useState<{
    instanceId: string;
    owner: PlayerId;
  } | null>(null);

  const [inspectTarget, setInspectTarget] = useState<InspectTarget | null>(
    null
  );
  const [garbageModalOpen, setGarbageModalOpen] = useState(false);
  const [selectedSealIds, setSelectedSealIds] = useState<string[]>([]);
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [dismissedLifePromptTurn, setDismissedLifePromptTurn] = useState<
    string | null
  >(null);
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
    () => resolveBoardAssetCandidates('cardBackDeck', 400),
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

  const turnPromptKey = `${state.turnNumber}_${viewer}`;
  const showLifePrompt =
    isMyTurn &&
    !myState.hasChargedLifeThisTurn &&
    myState.life.length > 0 &&
    dismissedLifePromptTurn !== turnPromptKey;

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

  const hasRecipeIgnoreModifier = state.activeModifiers.some(
    (m) => m.owner === viewer && m.type === 'IGNORE_NEXT_DRAW_RECIPE'
  );
  const selectedCardNeedsRecipe =
    selectedHandDef?.category === 'illust' ||
    (selectedHandDef?.category === 'idea' &&
      Object.values(selectedHandDef.recipe).some((v) => (v ?? 0) > 0));

  const selectedPalettePaints = myState.palette.filter((p) =>
    selectedPaletteIds.includes(p.instanceId)
  );
  const liveRecipeEval =
    selectedHandDef && selectedCardNeedsRecipe
      ? evaluatePaletteForRecipe(selectedPalettePaints, selectedHandDef.recipe, {
          ignoreRecipe:
            selectedHandDef.category === 'illust' && hasRecipeIgnoreModifier,
        })
      : null;

  // 先攻1ターン目も攻撃可能
  const canDirectAttack =
    !hasBlockingOpponentIllustration(state, opponent) &&
    Boolean(selectedAttackerId || dragAttack?.isDragging);

  const clearSelections = () => {
    setSelectedHandId(null);
    setSelectedPaletteIds([]);
    setSelectedAttackerId(null);
    setSelectedEffectTarget(null);
  };

  const togglePaletteId = (pid: string) => {
    setSelectedPaletteIds((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  };

  const handleExecutePlay = async (kakitasuTargetId?: string) => {
    if (!selectedHandCard || !selectedHandDef) return;
    if (selectedHandDef.category === 'illust') {
      await dispatch((curr) =>
        drawIllustrationToCanvas(curr, {
          playerId: viewer,
          handInstanceId: selectedHandCard.instanceId,
          selectedPalettePaintIds: selectedPaletteIds,
          targetKakitasuIllustId: kakitasuTargetId,
          cardMap,
        })
      );
      clearSelections();
      return;
    }
    if (selectedHandDef.category === 'idea') {
      await dispatch((curr) =>
        useIdeaCard(curr, {
          playerId: viewer,
          handInstanceId: selectedHandCard.instanceId,
          selectedPalettePaintIds: selectedPaletteIds,
          targetIllustId: selectedEffectTarget?.instanceId,
          targetOwner: selectedEffectTarget?.owner,
          cardMap,
        })
      );
      clearSelections();
      return;
    }
    if (selectedHandDef.category === 'item') {
      await dispatch((curr) =>
        useItemCard(curr, {
          playerId: viewer,
          handInstanceId: selectedHandCard.instanceId,
          targetIllustId: selectedEffectTarget?.instanceId,
          targetOwner: selectedEffectTarget?.owner,
          cardMap,
        })
      );
      clearSelections();
    }
  };

  const checkDoubleTap = (key: string): boolean => {
    const now = Date.now();
    const isDouble =
      lastTapRef.current !== null &&
      lastTapRef.current.key === key &&
      now - lastTapRef.current.time < 320;
    lastTapRef.current = { key, time: now };
    return isDouble;
  };

  const canUnitAttack = (illust: CanvasIllustration): boolean => {
    if (!isMyTurn || illust.subtype === 'haikei') return false;
    const stats = computeIllustrationStats(state, illust, cardMap);
    const used =
      typeof illust.attacksUsedThisTurn === 'number'
        ? illust.attacksUsedThisTurn
        : illust.hasAttackedThisTurn
          ? 1
          : 0;
    return used < stats.maxAttacksPerTurn;
  };

  const detectDragTarget = (
    clientX: number,
    clientY: number
  ): DragHoverTarget | null => {
    for (const c of oppState.canvas) {
      if (c.subtype === 'haikei') continue;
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
    if (
      !hasBlockingOpponentIllustration(state, opponent) &&
      oppDirectRef.current
    ) {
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
    const hoverTarget = dragging
      ? detectDragTarget(e.clientX, e.clientY)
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
      const target = detectDragTarget(e.clientX, e.clientY);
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
      (selectedHandDef.category === 'idea' || selectedHandDef.category === 'item')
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
      setSelectedAttackerId((prev) =>
        prev === illust.instanceId ? null : illust.instanceId
      );
    } else {
      setInspectTarget({ kind: 'canvas', illust, owner: viewer });
    }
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
      (selectedHandDef.category === 'idea' || selectedHandDef.category === 'item')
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
    myState.hand.length > 5
      ? -Math.min(28, (myState.hand.length - 5) * 6)
      : 4;
  const paletteOverlapPx =
    myState.palette.length > 6
      ? -Math.min(18, (myState.palette.length - 6) * 4)
      : 3;

  const faceUpGarbagePaints = myState.garbagePaints.filter(
    (p) => p.faceUp && !p.sealed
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
            ? resolvePaintImageCandidates(pt, 240)
            : cardBackCandidates
        }
        alt={pt.faceUp ? `${pt.color}${pt.baseCapacity}` : '裏絵具'}
      />
    </button>
  );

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
                    240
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
                color:
                  activeActionFx.actor !== viewer ? '#fda4af' : '#7dd3fc',
              }}
            >
              {activeActionFx.actor === viewer ? 'YOUR ACTION' : 'OPPONENT ACTION'}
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
                <span className="paint-pile-count">{oppState.storage.length}</span>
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
                    180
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
            const targetable =
              (Boolean(selectedAttackerId) ||
                dragAttack?.hoverTarget?.kind === 'illust') &&
              c.subtype !== 'haikei';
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
                } ${targetable || isDragHovered ? 'paint-canvas-unit--targetable' : ''} ${
                  isHit ? 'paint-canvas-unit--hit' : ''
                } ${isSummoned ? 'paint-canvas-unit--summon' : ''}`}
                onClick={() => handleTapOpponentCanvasCard(c)}
              >
                {isHit && activeActionFx?.damage !== undefined && (
                  <span className="paint-damage-pop">
                    {activeActionFx.damage > 0
                      ? `-${activeActionFx.damage}`
                      : 'GUARD'}
                  </span>
                )}
                {c.attachedKakitasu.length > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 2,
                      left: 2,
                      zIndex: 3,
                      fontSize: 8.5,
                      fontWeight: 900,
                      padding: '1px 4px',
                      borderRadius: 4,
                      background: '#f97316',
                      color: '#fff',
                    }}
                  >
                    +{c.attachedKakitasu.length}
                  </span>
                )}
                {c.stickers.length > 0 && (
                  <div className="paint-unit-stickers">
                    {c.stickers.map((sid) => (
                      <StickerBadgeImg key={sid} stickerId={sid} />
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
        {showLifePrompt && !selectedHandDef && !selectedAttackerId ? (
          <>
            <span>🎨 ライフから1枚パレットに補充しますか？</span>
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              <button
                type="button"
                className="paint-btn paint-btn--gold"
                style={{ padding: '4px 10px', fontSize: 11 }}
                onClick={async () => {
                  setDismissedLifePromptTurn(turnPromptKey);
                  await dispatch((curr) => chargeLifeToPalette(curr, viewer));
                }}
              >
                補充する
              </button>
              <button
                type="button"
                className="paint-btn paint-btn--ghost"
                style={{ padding: '4px 8px', fontSize: 10.5 }}
                onClick={() => setDismissedLifePromptTurn(turnPromptKey)}
              >
                しない
              </button>
            </div>
          </>
        ) : (
          <>
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {state.winner
                ? `🏆 勝者: ${state.winner.toUpperCase()} (${state.winReason})`
                : toast
                  ? `⚠ ${toast}`
                  : isKakitasuMode
                    ? liveRecipeEval?.ok
                      ? '✨ かきたし先の自分イラストをタップ！'
                      : `🎨 絵具を選択: ${liveRecipeEval?.reason ?? ''}`
                    : selectedAttackerId
                      ? canDirectAttack
                        ? '🎯 相手 LIFE をタップして直接攻撃！'
                        : '⚔️ 攻撃対象の相手イラストをタップ'
                      : selectedHandDef
                        ? `${selectedHandDef.name}: ${
                            liveRecipeEval
                              ? liveRecipeEval.ok
                                ? '準備OK'
                                : liveRecipeEval.reason
                              : '使用可能'
                          }`
                        : 'ドラッグ矢印またはタップで攻撃・ダブルタップで詳細'}
            </span>

            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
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
                    selectedCardNeedsRecipe && !liveRecipeEval?.ok
                  )}
                  onClick={() => handleExecutePlay()}
                >
                  {selectedHandDef.category === 'illust' ? '🎨 描く' : '✨ 使用'}
                </button>
              )}
            </div>
          </>
        )}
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
            const used =
              typeof c.attacksUsedThisTurn === 'number'
                ? c.attacksUsedThisTurn
                : c.hasAttackedThisTurn
                  ? 1
                  : 0;
            const exhausted =
              c.subtype !== 'haikei' && used >= stats.maxAttacksPerTurn;
            const isSelected =
              selectedAttackerId === c.instanceId ||
              selectedEffectTarget?.instanceId === c.instanceId;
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
                } ${ready && !isSelected ? 'paint-canvas-unit--ready' : ''} ${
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
                {c.stickers.length > 0 && (
                  <div className="paint-unit-stickers">
                    {c.stickers.map((sid) => (
                      <StickerBadgeImg key={sid} stickerId={sid} />
                    ))}
                  </div>
                )}
                {c.attachedKakitasu.length > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 2,
                      left: 2,
                      zIndex: 3,
                      fontSize: 8.5,
                      fontWeight: 900,
                      padding: '1px 4px',
                      borderRadius: 4,
                      background: '#f97316',
                      color: '#fff',
                    }}
                  >
                    +{c.attachedKakitasu.length}
                  </span>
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
                    180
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

            <button
              type="button"
              className={`paint-pile-slot ${
                isMyTurn &&
                !myState.hasChargedLifeThisTurn &&
                myState.life.length > 0
                  ? 'paint-pile-slot--clickable'
                  : ''
              } ${myLifeWasHit ? 'paint-pile-slot--hit' : ''}`}
              disabled={
                !isMyTurn ||
                myState.hasChargedLifeThisTurn ||
                myState.life.length === 0
              }
              onClick={() =>
                dispatch((curr) => chargeLifeToPalette(curr, viewer))
              }
            >
              {myState.life.length > 0 && (
                <FallbackImg candidates={cardBackCandidates} alt="自分ライフ" />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">
                  {myState.hasChargedLifeThisTurn ? 'LIFE' : '+LIFE'}
                </span>
                <span className="paint-pile-count paint-pile-count--life">
                  {myLifeCap}
                </span>
              </div>
              {myLifeWasHit && activeActionFx?.damage !== undefined && (
                <span className="paint-damage-pop">
                  -{activeActionFx.damage}
                </span>
              )}
            </button>

            <div className="paint-pile-slot">
              {myState.storage.length > 0 && (
                <FallbackImg candidates={cardBackCandidates} alt="自分山札" />
              )}
              <div className="paint-pile-badge">
                <span className="paint-pile-label">DECK</span>
                <span className="paint-pile-count">{myState.storage.length}</span>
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
                ← LIFEタップで絵具補充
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
        style={{ '--hand-overlap': `${handOverlapPx}px` } as React.CSSProperties}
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
                setSelectedHandId((prev) =>
                  prev === c.instanceId ? null : c.instanceId
                );
              }}
            >
              <FallbackImg
                candidates={resolveCardImageCandidates(def, 300)}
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
            await dispatch((curr) => endTurn(curr, viewer));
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

      {/* 勝敗オーバーレイ（ロビー・ホームへ戻るボタン完備） */}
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
                        candidates={resolvePaintImageCandidates(pt, 240)}
                        alt={`${pt.color}${pt.baseCapacity}`}
                      />
                    </button>
                  );
                })
              )}
            </div>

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
              選択容量 {sealCapSum} を封彩してトークン生成
            </button>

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
                        candidates={resolveCardImageCandidates(def, 200)}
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

      {/* カード拡大詳細モーダル（かきたしカード＆ステータス内訳表示付き） */}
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
                  ? computeIllustrationStats(state, inspectTarget.illust, cardMap)
                  : null;

              const noteBreakdown =
                inspectTarget.kind === 'canvas'
                  ? {
                      baseAtk: inspectTarget.illust.notes
                        .filter((n) => n.kind === 'atk' && n.source === 'base')
                        .reduce((s, n) => s + n.value, 0),
                      kakiAtk: inspectTarget.illust.notes
                        .filter(
                          (n) => n.kind === 'atk' && n.source === 'kakitasu'
                        )
                        .reduce((s, n) => s + n.value, 0),
                      addAtk: inspectTarget.illust.notes
                        .filter((n) => n.kind === 'atk' && n.source === 'added')
                        .reduce((s, n) => s + n.value, 0),
                      baseDef: inspectTarget.illust.notes
                        .filter((n) => n.kind === 'def' && n.source === 'base')
                        .reduce((s, n) => s + n.value, 0),
                      kakiDef: inspectTarget.illust.notes
                        .filter(
                          (n) => n.kind === 'def' && n.source === 'kakitasu'
                        )
                        .reduce((s, n) => s + n.value, 0),
                      addDef: inspectTarget.illust.notes
                        .filter((n) => n.kind === 'def' && n.source === 'added')
                        .reduce((s, n) => s + n.value, 0),
                    }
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
                      <span className="paint-badge paint-badge--turn">
                        {card.category}
                        {card.subtype ? ` / ${card.subtype}` : ''}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span style={{ color: '#94a3b8', fontSize: 11 }}>
                          レシピ:
                        </span>
                        <RecipePips recipe={card.recipe} />
                      </div>
                      {stats && inspectTarget.kind === 'canvas' && (
                        <>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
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
                          {noteBreakdown && (
                            <div
                              style={{
                                fontSize: 10,
                                color: '#cbd5e1',
                                lineHeight: 1.45,
                              }}
                            >
                              <div>
                                攻撃内訳: 基礎{noteBreakdown.baseAtk} + かきたし
                                {noteBreakdown.kakiAtk} + ふせん
                                {noteBreakdown.addAtk}
                              </div>
                              <div>
                                防御内訳: 基礎{noteBreakdown.baseDef} + かきたし
                                {noteBreakdown.kakiDef} + ふせん
                                {noteBreakdown.addDef}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        タグ: {card.tags.join(' / ') || 'なし'}
                      </div>
                      {inspectTarget.kind === 'canvas' &&
                        inspectTarget.illust.stickers.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {inspectTarget.illust.stickers.map((sid) => (
                              <StickerBadgeImg key={sid} stickerId={sid} />
                            ))}
                          </div>
                        )}
                    </div>
                  </div>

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
                              kDef?.baseAtkNotes.reduce((a, b) => a + b, 0) ?? 0;
                            const kDefVal =
                              kDef?.baseDefNotes.reduce((a, b) => a + b, 0) ?? 0;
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
                                      240
                                    )}
                                    alt={kDef?.name ?? kaki.cardId}
                                  />
                                </div>
                                <div style={{ fontSize: 11, display: 'grid', gap: 3 }}>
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
                                    <div style={{ color: '#cbd5e1', fontSize: 10.5 }}>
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
                      <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 5 }}>
                        重ねられた絵具（ライフ合計 {stats?.lifeCapacity ?? 0}）
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {inspectTarget.illust.attachedPaints.map((pt) => (
                          <div key={pt.instanceId} style={{ width: 40 }}>
                            <div className="paint-card-frame">
                              <FallbackImg
                                candidates={resolvePaintImageCandidates(pt, 220)}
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
                    }}
                  >
                    {card.effectText || '効果テキストなし'}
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
                  <strong style={{ color: '#7dd3fc' }}>[T{entry.turnNumber}]</strong>{' '}
                  {entry.message}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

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
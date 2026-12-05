import { useEffect, useMemo, useState } from 'react';
import { CARD_IDS } from '../effects/cardIds';
import { isCreatureIllustration } from '../effects/shared';
import { computeIllustrationStats, getOpponentId } from '../engine/gameEngine';
import {
  ALL_STICKER_IDS,
  STICKER_DEFINITIONS,
  type CanvasIllustration,
  type CardDefinition,
  type GameState,
  type PaintInstance,
  type PendingPrompt,
  type PlayerId,
  type StickerId,
} from '../types/paint';
import {
  resolveCardImageCandidates,
  resolvePaintImageCandidates,
  resolveStickerImageCandidates,
} from '../utils/gameAssets';

export type EffectModalTrigger =
  | 'use_idea'
  | 'use_item'
  | 'draw_illust'
  | 'activated';

export interface EffectSelectionResult {
  targetIllustId?: string;
  targetOwner?: PlayerId;
  selectedIds?: string[];
  cancelled?: boolean;
}

export interface EffectSelectionRequest {
  trigger: EffectModalTrigger;
  cardDef: CardDefinition;
  sourceHandInstanceId?: string;
  sourceIllustId?: string;
  initialSelectedIds?: string[];
}

interface EffectSelectionModalProps {
  request: EffectSelectionRequest | null;
  pendingPrompt?: PendingPrompt | null;
  state: GameState;
  actor: PlayerId;
  cardMap: Record<string, CardDefinition>;
  onConfirm: (result: EffectSelectionResult) => void;
  onCancel: () => void;
}

type ModalMode =
  | 'storage_illust'
  | 'storage_idea'
  | 'garbage_illust'
  | 'garbage_any_card'
  | 'hand_discard_1'
  | 'hand_discard_up_to_2'
  | 'any_player'
  | 'illust_or_player'
  | 'canvas_any_illust'
  | 'canvas_non_haikei'
  | 'canvas_own_dragon'
  | 'canvas_illust_plus_paints_1'
  | 'canvas_illust_plus_paints_2'
  | 'deco_seal_sheet'
  | 'shiryou_no_yonen'
  | 'power_magenta'
  | 'cure'
  | 'natadekoko'
  | 'coffee'
  | 'kahitsu'
  | 'petit_angel_draw'
  | 'prompt_quick_draw_cyan'
  | 'prompt_saisei_no_taiju'
  | 'none';

function resolveModalMode(
  cardId: string,
  trigger: EffectModalTrigger
): ModalMode {
  if (trigger === 'draw_illust') {
    switch (cardId) {
      case CARD_IDS.PETIT_ANGEL:
        return 'petit_angel_draw';
      case CARD_IDS.KOYOKU_HIPPOGRIFF:
        return 'canvas_any_illust';
      default:
        return 'none';
    }
  }

  if (trigger === 'activated') {
    switch (cardId) {
      case CARD_IDS.OOYOKU_HIPPOGRIFF:
        return 'illust_or_player';
      case CARD_IDS.NYUUDOUGUMO:
        return 'garbage_any_card';
      default:
        return 'none';
    }
  }

  switch (cardId) {
    case CARD_IDS.ENPITSU:
    case CARD_IDS.SHITAGAKI:
      return 'storage_illust';
    case CARD_IDS.KYOUKASHO:
      return 'storage_idea';
    case CARD_IDS.KAGAYAKU_KAKO:
      return 'garbage_illust';
    case CARD_IDS.CHIE_NO_KOUKAN:
      return 'hand_discard_up_to_2';
    case CARD_IDS.MOKUSHIROKU:
    case CARD_IDS.CHIE_NO_SOUSHITSU:
      return 'any_player';
    case CARD_IDS.POWER_YELLOW:
      return 'illust_or_player';
    case CARD_IDS.DECO_ANGEL:
    case CARD_IDS.DECO_DRAGON:
    case CARD_IDS.DECO_BATTLE:
    case CARD_IDS.DECO_FOREST:
    case CARD_IDS.DECO_MAGIC:
    case CARD_IDS.DECO_SKY:
    case CARD_IDS.DECO_SOUL:
    case CARD_IDS.FUDE:
    case CARD_IDS.HASAMI:
    case CARD_IDS.MIZUIRI_BAKETSU:
      return 'canvas_any_illust';
    case CARD_IDS.POWER_RED:
    case CARD_IDS.POWER_BLUE:
    case CARD_IDS.SUTEMI_NO_TOTSUGEKI:
    case CARD_IDS.IATSU:
      return 'canvas_non_haikei';
    case CARD_IDS.DRAGO_DISASTER:
      return 'canvas_own_dragon';
    case CARD_IDS.SHUUSEIEKI:
    case CARD_IDS.SHUUSEI:
      return 'canvas_illust_plus_paints_1';
    case CARD_IDS.SPOIT:
      return 'canvas_illust_plus_paints_2';
    case CARD_IDS.DECO_SEAL_SHEET:
      return 'deco_seal_sheet';
    case CARD_IDS.SHIRYOU_NO_YONEN:
      return 'shiryou_no_yonen';
    case CARD_IDS.POWER_MAGENTA:
      return 'power_magenta';
    case CARD_IDS.CURE:
      return 'cure';
    case CARD_IDS.NATADEKOKO:
      return 'natadekoko';
    case CARD_IDS.COFFEE:
      return 'coffee';
    case CARD_IDS.KAHITSU:
      return 'kahitsu';
    default:
      return 'none';
  }
}

function resolvePromptMode(prompt: PendingPrompt): ModalMode {
  const action = String(prompt.payload?.action ?? '');
  if (action === 'discard_hand') return 'hand_discard_1';
  if (action === 'quick_draw_cyan') return 'prompt_quick_draw_cyan';
  if (action === 'saisei_no_taiju') return 'prompt_saisei_no_taiju';
  return 'none';
}

export function needsEffectSelectionModal(
  cardDef: CardDefinition,
  trigger: EffectModalTrigger,
  state: GameState,
  actor: PlayerId
): boolean {
  const mode = resolveModalMode(cardDef.id, trigger);
  if (mode === 'none') return false;

  const me = state.players[actor];
  const opp = state.players[getOpponentId(actor)];
  if (mode === 'canvas_any_illust' && trigger === 'draw_illust') {
    return me.canvas.length + opp.canvas.length > 0;
  }
  return true;
}

function SafeImage({
  candidates,
  alt,
  className,
  style,
}: {
  candidates: string[];
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [idx, setIdx] = useState(0);
  const candidatesKey = candidates.join('|');
  const src = candidates[idx] ?? candidates[candidates.length - 1] ?? '';

  useEffect(() => {
    setIdx(0);
  }, [candidatesKey]);

  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      referrerPolicy="no-referrer"
      onError={() => {
        if (idx + 1 < candidates.length) {
          setIdx((prev) => prev + 1);
        }
      }}
    />
  );
}

interface CanvasEntry {
  owner: PlayerId;
  illust: CanvasIllustration;
}

export function EffectSelectionModal({
  request,
  pendingPrompt = null,
  state,
  actor,
  cardMap,
  onConfirm,
  onCancel,
}: EffectSelectionModalProps) {
  const effectiveActor: PlayerId = pendingPrompt?.playerId ?? actor;
  const opp = getOpponentId(effectiveActor);

  const activeCardDef: CardDefinition | undefined = pendingPrompt
    ? cardMap[pendingPrompt.sourceCardId]
    : request?.cardDef;

  const mode: ModalMode = pendingPrompt
    ? resolvePromptMode(pendingPrompt)
    : request
      ? resolveModalMode(request.cardDef.id, request.trigger)
      : 'none';

  const [selectedIllust, setSelectedIllust] = useState<{
    owner: PlayerId;
    id: string;
  } | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerId | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedStickers, setSelectedStickers] = useState<StickerId[]>([]);

  useEffect(() => {
    setSelectedIllust(null);
    setSelectedPlayer(null);
    setSelectedStickers([]);

    if (pendingPrompt) {
      setSelectedIds([]);
      return;
    }

    setSelectedIds(request?.initialSelectedIds ?? []);
    if (!request) return;
    const m = resolveModalMode(request.cardDef.id, request.trigger);
    if (m === 'any_player') {
      setSelectedPlayer(opp);
    }
  }, [request, pendingPrompt?.id, opp]);

  const allCanvasEntries = useMemo<CanvasEntry[]>(() => {
    const list: CanvasEntry[] = [];
    for (const owner of [opp, effectiveActor] as const) {
      for (const illust of state.players[owner].canvas) {
        list.push({ owner, illust });
      }
    }
    return list;
  }, [state, effectiveActor, opp]);

  if ((!request && !pendingPrompt) || mode === 'none' || !activeCardDef) {
    return null;
  }

  const me = state.players[effectiveActor];
  const isMandatoryPrompt = Boolean(
    pendingPrompt && !pendingPrompt.payload?.optional
  );
  const isOptionalQuickDraw = Boolean(
    pendingPrompt && pendingPrompt.payload?.optional
  );

  const toggleId = (id: string, maxCount: number) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (maxCount === 1) return [id];
      if (prev.length >= maxCount) return prev;
      return [...prev, id];
    });
  };

  // ----- モード別候補データ -----
  const storageCandidates =
    mode === 'storage_illust'
      ? me.storage.filter((c) => cardMap[c.cardId]?.category === 'illust')
      : mode === 'storage_idea'
        ? me.storage.filter((c) => cardMap[c.cardId]?.category === 'idea')
        : [];

  const garbageCardCandidates =
    mode === 'garbage_illust'
      ? me.garbageCards.filter((c) => cardMap[c.cardId]?.category === 'illust')
      : mode === 'garbage_any_card'
        ? me.garbageCards
        : [];

  const handCandidates =
    mode === 'hand_discard_1' || mode === 'hand_discard_up_to_2'
      ? me.hand.filter((c) => c.instanceId !== request?.sourceHandInstanceId)
      : [];

  const canvasCandidates = allCanvasEntries.filter(({ owner, illust }) => {
    if (mode === 'canvas_non_haikei') return illust.subtype !== 'haikei';
    if (mode === 'canvas_own_dragon') {
      if (owner !== effectiveActor || illust.subtype === 'haikei') return false;
      const def = cardMap[illust.cardId];
      return Boolean(
        def?.tags.includes('ドラゴン') && isCreatureIllustration(def)
      );
    }
    if (
      mode === 'canvas_illust_plus_paints_1' ||
      mode === 'canvas_illust_plus_paints_2'
    ) {
      return illust.attachedPaints.length > 0;
    }
    return true;
  });

  const targetIllustObj = selectedIllust
    ? state.players[selectedIllust.owner].canvas.find(
        (c) => c.instanceId === selectedIllust.id
      ) ?? null
    : null;

  const paintPool: PaintInstance[] = (() => {
    switch (mode) {
      case 'canvas_illust_plus_paints_1':
      case 'canvas_illust_plus_paints_2':
        return targetIllustObj?.attachedPaints ?? [];
      case 'shiryou_no_yonen':
        return me.garbagePaints.filter((p) => p.faceUp && !p.sealed);
      case 'power_magenta':
        return me.garbagePaints.filter((p) => p.sealed || !p.faceUp);
      case 'cure':
      case 'prompt_saisei_no_taiju':
        return me.garbagePaints.filter((p) => !p.isToken);
      case 'natadekoko':
        return me.life;
      case 'coffee':
        return me.palette.filter((p) => !p.faceUp && !p.isToken);
      case 'kahitsu':
        return me.palette;
      case 'prompt_quick_draw_cyan':
        return me.palette.filter((p) => p.faceUp);
      default:
        return [];
    }
  })();

  const selectedPaints = paintPool.filter((p) =>
    selectedIds.includes(p.instanceId)
  );
  const selectedPaintCap = selectedPaints.reduce(
    (sum, p) => sum + p.baseCapacity,
    0
  );
  const hasCyanOrDarkSelected = selectedPaints.some(
    (p) => !p.isToken && (p.color === 'cyan' || p.color === 'dark')
  );

  // ----- 確定可否＆ガイド文 -----
  const { canConfirm, guideText, confirmPayload } = ((): {
    canConfirm: boolean;
    guideText: string;
    confirmPayload: () => EffectSelectionResult;
  } => {
    switch (mode) {
      case 'storage_illust':
      case 'storage_idea':
        return {
          canConfirm: selectedIds.length === 1 || storageCandidates.length === 0,
          guideText:
            mode === 'storage_illust'
              ? '山札から手札に加えるイラストを1枚選んでください。'
              : '山札から手札に加えるアイデアを1枚選んでください。',
          confirmPayload: () => ({ selectedIds }),
        };

      case 'garbage_illust':
      case 'garbage_any_card':
        return {
          canConfirm: selectedIds.length === 1,
          guideText:
            mode === 'garbage_illust'
              ? 'ゴミ箱から手札へ戻すイラストを1枚選んでください。'
              : 'ゴミ箱から山札の下へ戻すカードを1枚選んでください。',
          confirmPayload: () => ({ selectedIds }),
        };

      case 'hand_discard_1':
        return {
          canConfirm: selectedIds.length === 1 || handCandidates.length === 0,
          guideText:
            pendingPrompt?.message ??
            'ゴミ箱に捨てる手札を1枚選択してください。',
          confirmPayload: () => ({ selectedIds }),
        };

      case 'hand_discard_up_to_2':
        return {
          canConfirm: true,
          guideText: `ゴミ箱に捨てる手札を2枚まで選択してください（現在 ${selectedIds.length}/2 枚）。`,
          confirmPayload: () => ({ selectedIds }),
        };

      case 'prompt_quick_draw_cyan':
        return {
          canConfirm: selectedIds.length >= 1 && hasCyanOrDarkSelected,
          guideText:
            pendingPrompt?.message ??
            '水色（または黒）の絵具を1枚以上含めて選択してください。',
          confirmPayload: () => ({ selectedIds }),
        };

      case 'prompt_saisei_no_taiju': {
        const need = Math.min(
          pendingPrompt?.maxCount ?? 1,
          paintPool.length
        );
        return {
          canConfirm: selectedIds.length === need,
          guideText:
            pendingPrompt?.message ??
            `ゴミ箱から絵具を${need}枚選択してください（現在 ${selectedIds.length}/${need} 枚）。`,
          confirmPayload: () => ({ selectedIds }),
        };
      }

      case 'any_player':
        return {
          canConfirm: selectedPlayer !== null,
          guideText: '対象となるイラストレーターを選んでください。',
          confirmPayload: () => ({ targetOwner: selectedPlayer ?? opp }),
        };

      case 'illust_or_player':
        return {
          canConfirm: selectedIllust !== null || selectedPlayer !== null,
          guideText:
            '貫通ダメージを与える対象（プレイヤー1人 または キャンバス上のイラスト1枚）を選んでください。',
          confirmPayload: () =>
            selectedIllust
              ? {
                  targetIllustId: selectedIllust.id,
                  targetOwner: selectedIllust.owner,
                }
              : { targetOwner: selectedPlayer ?? opp },
        };

      case 'canvas_any_illust':
      case 'canvas_non_haikei':
      case 'canvas_own_dragon':
        return {
          canConfirm: selectedIllust !== null,
          guideText:
            mode === 'canvas_own_dragon'
              ? '攻撃力を参照する自分の「ドラゴン」イラストを1枚選んでください。'
              : '対象となるキャンバス上のイラストを1枚選んでください。',
          confirmPayload: () => ({
            targetIllustId: selectedIllust?.id,
            targetOwner: selectedIllust?.owner,
          }),
        };

      case 'petit_angel_draw':
        return {
          canConfirm: selectedIllust !== null,
          guideText:
            '「わっか」シールを1枚貼る対象を選んでください（描く「プチエンジェル」自身も選べます）。',
          confirmPayload: () => ({
            targetIllustId: selectedIllust?.id,
            targetOwner: selectedIllust?.owner,
          }),
        };

      case 'canvas_illust_plus_paints_1': {
        const needCount = targetIllustObj
          ? Math.min(1, targetIllustObj.attachedPaints.length)
          : 1;
        return {
          canConfirm:
            selectedIllust !== null && selectedIds.length === needCount,
          guideText:
            '①対象イラストを1枚選び、②ライフからゴミ箱へ捨てる絵具を1枚選んでください。',
          confirmPayload: () => ({
            targetIllustId: selectedIllust?.id,
            targetOwner: selectedIllust?.owner,
            selectedIds,
          }),
        };
      }

      case 'canvas_illust_plus_paints_2': {
        const needCount = targetIllustObj
          ? Math.min(2, targetIllustObj.attachedPaints.length)
          : 2;
        return {
          canConfirm:
            selectedIllust !== null &&
            selectedIds.length >= 1 &&
            selectedIds.length <= needCount,
          guideText: `①対象イラストを1枚選び、②持ち主のパレットへ裏側で移す絵具を最大${needCount}枚選んでください。`,
          confirmPayload: () => ({
            targetIllustId: selectedIllust?.id,
            targetOwner: selectedIllust?.owner,
            selectedIds,
          }),
        };
      }

      case 'deco_seal_sheet':
        return {
          canConfirm: selectedIllust !== null && selectedStickers.length === 2,
          guideText: `①対象イラストを1枚選び、②貼るシールを2枚選んでください（現在 ${selectedStickers.length}/2 枚）。`,
          confirmPayload: () => ({
            targetIllustId: selectedIllust?.id,
            targetOwner: selectedIllust?.owner,
            selectedIds: selectedStickers,
          }),
        };

      case 'shiryou_no_yonen':
        return {
          canConfirm: selectedIllust !== null && selectedPaintCap === 4,
          guideText: `①トークンを4枚加えるイラストを1枚選び、②ゴミ箱の表側絵具を合計容量ちょうど4になるよう選んでください（現在: ${selectedPaintCap}/4）。`,
          confirmPayload: () => ({
            targetIllustId: selectedIllust?.id,
            targetOwner: selectedIllust?.owner,
            selectedIds,
          }),
        };

      case 'power_magenta':
        return {
          canConfirm: selectedPaintCap === 6,
          guideText: `ゴミ箱の封彩済み絵具を合計容量ちょうど6になるよう選んでください（現在: ${selectedPaintCap}/6）。`,
          confirmPayload: () => ({ selectedIds }),
        };

      case 'cure':
        return {
          canConfirm: selectedIds.length > 0 && selectedPaintCap <= 6,
          guideText: `ゴミ箱からライフへ戻す絵具を合計容量6以下で選んでください（現在: ${selectedPaintCap}/6）。`,
          confirmPayload: () => ({ selectedIds }),
        };

      case 'natadekoko':
        return {
          canConfirm: selectedIds.length > 0 && selectedPaintCap <= 4,
          guideText: `ライフからパレットへ裏側で置く絵具を合計容量4以下で選んでください（現在: ${selectedPaintCap}/4）。`,
          confirmPayload: () => ({ selectedIds }),
        };

      case 'coffee':
        return {
          canConfirm: selectedIds.length <= 2,
          guideText: `表側にする裏向き絵具を2枚まで選んでください（現在: ${selectedIds.length}/2 枚）。`,
          confirmPayload: () => ({ selectedIds }),
        };

      case 'kahitsu':
        return {
          canConfirm: selectedIllust !== null && selectedIds.length > 0,
          guideText: `①対象イラストを1枚選び、②パレットからライフに加える絵具を1枚以上選んでください（現在: ${selectedIds.length}枚 / 容量+${selectedPaintCap}）。`,
          confirmPayload: () => ({
            targetIllustId: selectedIllust?.id,
            targetOwner: selectedIllust?.owner,
            selectedIds,
          }),
        };

      default:
        return {
          canConfirm: true,
          guideText: '',
          confirmPayload: () => ({}),
        };
    }
  })();

  const showPlayerSection =
    mode === 'any_player' || mode === 'illust_or_player';
  const showCanvasSection =
    mode === 'illust_or_player' ||
    mode === 'canvas_any_illust' ||
    mode === 'canvas_non_haikei' ||
    mode === 'canvas_own_dragon' ||
    mode === 'canvas_illust_plus_paints_1' ||
    mode === 'canvas_illust_plus_paints_2' ||
    mode === 'deco_seal_sheet' ||
    mode === 'shiryou_no_yonen' ||
    mode === 'kahitsu' ||
    mode === 'petit_angel_draw';

  const showCardListSection =
    mode === 'storage_illust' ||
    mode === 'storage_idea' ||
    mode === 'garbage_illust' ||
    mode === 'garbage_any_card' ||
    mode === 'hand_discard_1' ||
    mode === 'hand_discard_up_to_2';

  const showPaintSection =
    mode === 'canvas_illust_plus_paints_1' ||
    mode === 'canvas_illust_plus_paints_2' ||
    mode === 'shiryou_no_yonen' ||
    mode === 'power_magenta' ||
    mode === 'cure' ||
    mode === 'natadekoko' ||
    mode === 'coffee' ||
    mode === 'kahitsu' ||
    mode === 'prompt_quick_draw_cyan' ||
    mode === 'prompt_saisei_no_taiju';

  const cardListItems =
    mode === 'storage_illust' || mode === 'storage_idea'
      ? storageCandidates
      : mode === 'garbage_illust' || mode === 'garbage_any_card'
        ? garbageCardCandidates
        : handCandidates;

  const cardMaxSelect = mode === 'hand_discard_up_to_2' ? 2 : 1;
  const paintMaxSelect =
    mode === 'canvas_illust_plus_paints_1'
      ? 1
      : mode === 'canvas_illust_plus_paints_2' || mode === 'coffee'
        ? 2
        : mode === 'prompt_saisei_no_taiju'
          ? Math.min(pendingPrompt?.maxCount ?? 1, paintPool.length)
          : 99;

  return (
    <div
      className="paint-modal-backdrop"
      onClick={() => {
        if (!isMandatoryPrompt) onCancel();
      }}
    >
      <div
        className="paint-modal-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{ display: 'grid', gap: 12 }}
      >
        <div className="paint-modal-header" style={{ marginBottom: 0 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 900 }}>
              ✨ [{effectiveActor.toUpperCase()}] 「{activeCardDef.name}」の効果選択
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
              {guideText}
            </div>
          </div>
          {!isMandatoryPrompt && (
            <button
              type="button"
              className="paint-btn paint-btn--ghost"
              onClick={onCancel}
            >
              {isOptionalQuickDraw ? '出さない' : '閉じる'}
            </button>
          )}
        </div>

        {/* プレイヤー選択 */}
        {showPlayerSection && (
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1' }}>
              イラストレーターを選択
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
              }}
            >
              {[opp, effectiveActor].map((pid) => {
                const active = selectedPlayer === pid && !selectedIllust;
                const isSelf = pid === effectiveActor;
                return (
                  <button
                    key={pid}
                    type="button"
                    className={`paint-btn ${active ? 'paint-btn--gold' : ''}`}
                    style={{ padding: '10px 8px' }}
                    onClick={() => {
                      setSelectedPlayer(pid);
                      setSelectedIllust(null);
                    }}
                  >
                    {isSelf
                      ? `自分 (${pid.toUpperCase()})`
                      : `相手 (${pid.toUpperCase()})`}
                    ・ライフ{state.players[pid].life.length}枚
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* キャンバス上イラスト選択 */}
        {showCanvasSection && (
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1' }}>
              キャンバス上のイラストを選択
            </div>

            {mode === 'petit_angel_draw' && request?.sourceHandInstanceId && (
              <button
                type="button"
                className={`paint-btn ${
                  selectedIllust?.id === request.sourceHandInstanceId
                    ? 'paint-btn--gold'
                    : ''
                }`}
                onClick={() =>
                  setSelectedIllust({
                    owner: effectiveActor,
                    id: request.sourceHandInstanceId!,
                  })
                }
              >
                🪽 今描く「プチエンジェル」自身に「わっか」シールを貼る
              </button>
            )}

            {canvasCandidates.length === 0 ? (
              <div style={{ fontSize: 11, color: '#94a3b8', padding: 8 }}>
                条件に合うキャンバス上のイラストがありません。
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 8,
                }}
              >
                {canvasCandidates.map(({ owner, illust }) => {
                  const def = cardMap[illust.cardId];
                  const stats = computeIllustrationStats(state, illust, cardMap);
                  const active = selectedIllust?.id === illust.instanceId;
                  return (
                    <button
                      key={illust.instanceId}
                      type="button"
                      className={`db-pool-card ${active ? 'db-pool-card--selected' : ''}`}
                      style={{
                        textAlign: 'left',
                        borderColor: active ? '#fde047' : undefined,
                      }}
                      onClick={() => {
                        setSelectedIllust({ owner, id: illust.instanceId });
                        setSelectedPlayer(null);
                        if (
                          mode === 'canvas_illust_plus_paints_1' ||
                          mode === 'canvas_illust_plus_paints_2'
                        ) {
                          setSelectedIds([]);
                        }
                      }}
                    >
                      <div className="paint-card-frame">
                        <SafeImage
                          candidates={resolveCardImageCandidates(def, 320)}
                          alt={def?.name ?? illust.cardId}
                          className="paint-card-img"
                        />
                      </div>
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color:
                            owner === effectiveActor ? '#7dd3fc' : '#fda4af',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        [{owner === effectiveActor ? '自' : '相'}]{' '}
                        {def?.name ?? illust.cardId}
                      </div>
                      <div style={{ fontSize: 9.5, color: '#cbd5e1' }}>
                        {illust.subtype === 'haikei'
                          ? `はいけい / LIFE ${stats.lifeCapacity}`
                          : `ATK ${stats.atk} / DEF ${stats.def} / LIFE ${stats.lifeCapacity}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* カード一覧選択（山札・ゴミ箱・手札） */}
        {showCardListSection && (
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1' }}>
              カードを選択（{selectedIds.length} 枚選択中）
            </div>
            {cardListItems.length === 0 ? (
              <div style={{ fontSize: 11, color: '#94a3b8', padding: 8 }}>
                選択可能なカードがありません。
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 8,
                  maxHeight: '42dvh',
                  overflowY: 'auto',
                }}
              >
                {cardListItems.map((inst) => {
                  const def = cardMap[inst.cardId];
                  const active = selectedIds.includes(inst.instanceId);
                  return (
                    <button
                      key={inst.instanceId}
                      type="button"
                      className={`db-pool-card ${active ? 'db-pool-card--selected' : ''}`}
                      style={{
                        borderColor: active ? '#fde047' : undefined,
                      }}
                      onClick={() => toggleId(inst.instanceId, cardMaxSelect)}
                    >
                      <div className="paint-card-frame">
                        <SafeImage
                          candidates={resolveCardImageCandidates(def, 320)}
                          alt={def?.name ?? inst.cardId}
                          className="paint-card-img"
                        />
                      </div>
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: '#f8fafc',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {def?.name ?? inst.cardId}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 絵具選択 */}
        {showPaintSection && (
          <div style={{ display: 'grid', gap: 6 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 11,
                fontWeight: 800,
                color: '#cbd5e1',
              }}
            >
              <span>絵具を選択</span>
              <span style={{ color: '#fde047' }}>
                選択: {selectedIds.length}枚（合計容量 {selectedPaintCap}）
              </span>
            </div>

            {mode === 'prompt_quick_draw_cyan' &&
              selectedIds.length > 0 &&
              !hasCyanOrDarkSelected && (
                <div
                  style={{
                    fontSize: 10.5,
                    color: '#fecdd3',
                    background: 'rgba(244, 63, 94, 0.2)',
                    border: '1px solid rgba(251, 113, 133, 0.45)',
                    borderRadius: 6,
                    padding: '5px 8px',
                  }}
                >
                  ⚠ 水色（または黒）の絵具を最低1枚選択してください。
                </div>
              )}

            {paintPool.length === 0 ? (
              <div style={{ fontSize: 11, color: '#94a3b8', padding: 8 }}>
                {mode === 'canvas_illust_plus_paints_1' ||
                mode === 'canvas_illust_plus_paints_2'
                  ? '先に上のキャンバスイラストを1枚選択してください。'
                  : '選択可能な絵具がありません。'}
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  gap: 6,
                  maxHeight: '34dvh',
                  overflowY: 'auto',
                }}
              >
                {paintPool.map((pt) => {
                  const active = selectedIds.includes(pt.instanceId);
                  return (
                    <button
                      key={pt.instanceId}
                      type="button"
                      className={`db-pool-card ${active ? 'db-pool-card--selected' : ''}`}
                      style={{
                        padding: 3,
                        borderColor: active ? '#fde047' : undefined,
                      }}
                      onClick={() => toggleId(pt.instanceId, paintMaxSelect)}
                    >
                      <div className="paint-card-frame">
                        <SafeImage
                          candidates={resolvePaintImageCandidates(pt, 320)}
                          alt={`${pt.color} ${pt.baseCapacity}`}
                          className="paint-card-img"
                        />
                      </div>
                      <div
                        style={{
                          fontSize: 9.5,
                          fontWeight: 800,
                          textAlign: 'center',
                          color: pt.sealed ? '#c084fc' : '#f8fafc',
                        }}
                      >
                        容量{pt.baseCapacity}
                        {pt.sealed ? ' (封)' : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* デコシールシート */}
        {mode === 'deco_seal_sheet' && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 11,
                fontWeight: 800,
                color: '#cbd5e1',
              }}
            >
              <span>
                貼るシールを2枚選択（選択中:{' '}
                {selectedStickers.length > 0
                  ? selectedStickers
                      .map((s) => `「${STICKER_DEFINITIONS[s].name}」`)
                      .join('＋')
                  : 'なし'}
                ）
              </span>
              {selectedStickers.length > 0 && (
                <button
                  type="button"
                  className="paint-btn paint-btn--ghost"
                  style={{ padding: '2px 8px', fontSize: 10 }}
                  onClick={() => setSelectedStickers([])}
                >
                  リセット
                </button>
              )}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 6,
              }}
            >
              {ALL_STICKER_IDS.map((sid) => {
                const def = STICKER_DEFINITIONS[sid];
                const pickedCount = selectedStickers.filter(
                  (s) => s === sid
                ).length;
                return (
                  <button
                    key={sid}
                    type="button"
                    className="paint-btn"
                    style={{
                      flexDirection: 'column',
                      padding: 6,
                      borderColor: pickedCount > 0 ? '#fde047' : undefined,
                    }}
                    disabled={selectedStickers.length >= 2}
                    onClick={() =>
                      setSelectedStickers((prev) =>
                        prev.length < 2 ? [...prev, sid] : prev
                      )
                    }
                  >
                    <SafeImage
                      candidates={resolveStickerImageCandidates(sid, 320)}
                      alt={def.name}
                      style={{ width: 28, height: 28, objectFit: 'contain' }}
                    />
                    <span style={{ fontSize: 10 }}>
                      {def.name}
                      {pickedCount > 0 ? ` ×${pickedCount}` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* アクションフッター */}
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          {!isMandatoryPrompt && (
            <button
              type="button"
              className="paint-btn paint-btn--ghost"
              style={{ flex: 1 }}
              onClick={onCancel}
            >
              {isOptionalQuickDraw ? '出さない' : 'キャンセル'}
            </button>
          )}
          <button
            type="button"
            className="paint-btn paint-btn--primary"
            style={{ flex: 2 }}
            disabled={!canConfirm}
            onClick={() => onConfirm(confirmPayload())}
          >
            {isOptionalQuickDraw
              ? '🎨 選択した絵具で描く'
              : 'この内容で確定する'}
          </button>
        </div>
      </div>
    </div>
  );
}
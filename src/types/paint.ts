/**
 * PAINT DCG - 統合ドメイン型定義（全135枚カード効果・個別ファイル分割対応版）
 */

export type ColoredPaintColor =
  | 'red'
  | 'yellow'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'magenta';

export type PaintColor = 'white' | ColoredPaintColor | 'dark';

export type PaintColorOrToken = PaintColor | 'token';

export type PaintCapacity = 1 | 2 | 3;

export type GameFormat = 'sketch' | 'dessin';

export type PlayerId = 'p1' | 'p2';

export type CardCategory = 'illust' | 'idea' | 'item';

export type IllustSubtype = 'normal' | 'kakitasu' | 'haikei';

export interface GameActionEvent {
  id: string;
  actor: PlayerId;
  type:
    | 'draw_illust'
    | 'kakitasu'
    | 'use_idea'
    | 'use_item'
    | 'activate_effect'
    | 'attack_illust'
    | 'attack_player'
    | 'charge_life'
    | 'seal_token'
    | 'end_turn';
  cardId?: string;
  targetCardId?: string;
  attackerIllustId?: string;
  targetIllustId?: string;
  targetPlayer?: PlayerId;
  damage?: number;
  title: string;
  subtitle: string;
  timestamp: number;
}

/**
 * 全7種シールID
 * magic: まほう / battle: バトル / forest: はっぱ
 * sticker_4: わっか / sticker_5: ドラゴン / sticker_6: くも / sticker_7: たましい
 */
export type StickerId =
  | 'magic'
  | 'battle'
  | 'forest'
  | 'sticker_4'
  | 'sticker_5'
  | 'sticker_6'
  | 'sticker_7';

export interface StickerDefinition {
  id: StickerId;
  name: string;
  shortLabel: string;
  badgeColor: string;
  description: string;
  confirmedInSpec: boolean;
}

export const STICKER_DEFINITIONS: Record<StickerId, StickerDefinition> = {
  magic: {
    id: 'magic',
    name: 'まほう',
    shortLabel: 'まほう',
    badgeColor: '#F59E0B',
    description: 'アイデア「まほうのデコシール」等で貼付されるシール。',
    confirmedInSpec: true,
  },
  battle: {
    id: 'battle',
    name: 'バトル',
    shortLabel: 'バトル',
    badgeColor: '#2563EB',
    description: 'アイデア「戦のデコシール」等で貼付されるシール。',
    confirmedInSpec: true,
  },
  forest: {
    id: 'forest',
    name: 'はっぱ',
    shortLabel: 'はっぱ',
    badgeColor: '#16A34A',
    description: 'アイデア「森林のデコシール」等で貼付されるシール。',
    confirmedInSpec: true,
  },
  sticker_4: {
    id: 'sticker_4',
    name: 'わっか',
    shortLabel: 'わっか',
    badgeColor: '#EAB308',
    description: 'アイデア「天使のデコシール」等で貼付されるシール。',
    confirmedInSpec: true,
  },
  sticker_5: {
    id: 'sticker_5',
    name: 'ドラゴン',
    shortLabel: 'ドラゴン',
    badgeColor: '#DC2626',
    description: 'アイデア「竜のデコシール」等で貼付されるシール。',
    confirmedInSpec: true,
  },
  sticker_6: {
    id: 'sticker_6',
    name: 'くも',
    shortLabel: 'くも',
    badgeColor: '#06B6D4',
    description: 'アイデア「大空のデコシール」等で貼付されるシール。',
    confirmedInSpec: true,
  },
  sticker_7: {
    id: 'sticker_7',
    name: 'たましい',
    shortLabel: 'たましい',
    badgeColor: '#9333EA',
    description: 'アイデア「霊魂のデコシール」等で貼付されるシール。',
    confirmedInSpec: true,
  },
};

export const ALL_STICKER_IDS: StickerId[] = [
  'magic',
  'battle',
  'forest',
  'sticker_4',
  'sticker_5',
  'sticker_6',
  'sticker_7',
];

export type Recipe = Partial<Record<PaintColor, number>>;

export type WhiteMatchMode =
  | 'any-color'
  | 'white-or-dark'
  | 'strict-white-only';

export interface RecipeEvaluationOptions {
  ignoreRecipe?: boolean;
  whiteMode?: WhiteMatchMode;
  allowTokenForWhite?: boolean;
  /** 百鬼夜行など：トークン絵具を指定色として扱う */
  treatTokenAsColor?: PaintColor;
}

export interface RecipeEvaluationResult {
  ok: boolean;
  reason: string;
  totalCapacity: number;
  coloredDeficitCoveredByDark: number;
  excessColoredCapacity: number;
  remainingDarkCapacity: number;
  whiteAvailableCapacity: number;
}

export interface CardDefinition {
  id: string;
  name: string;
  category: CardCategory;
  subtype?: IllustSubtype;
  recipe: Recipe;
  baseAtkNotes: number[];
  baseDefNotes: number[];
  effectText: string;
  tags: string[];
  imageUrl?: string;
  driveFileId?: string;
  keywords?: string[];
  rawColorTheme?: string;
}

export interface PaintMaster {
  id: string;
  color: PaintColor;
  name: string;
  baseCapacity: PaintCapacity;
  buildCapacity: number;
  imageUrl?: string;
  driveFileId?: string;
}

export interface PaintInstance {
  instanceId: string;
  paintId: string;
  color: PaintColorOrToken;
  baseCapacity: PaintCapacity;
  isToken: boolean;
  faceUp: boolean;
  sealed?: boolean;
}

export interface CardInstance {
  instanceId: string;
  cardId: string;
}

export interface StatNote {
  id: string;
  kind: 'atk' | 'def';
  value: number;
  source: 'base' | 'kakitasu' | 'added';
  sourceCardId?: string;
  duration: 'permanent' | 'untilEndOfTurn';
  suppressed?: boolean;
}

export interface KakitasuAttachment {
  instanceId: string;
  cardId: string;
}

export interface CanvasIllustration {
  instanceId: string;
  cardId: string;
  subtype: IllustSubtype;
  attachedPaints: PaintInstance[];
  attachedKakitasu: KakitasuAttachment[];
  notes: StatNote[];
  /** 同一シールの複数枚貼付に対応 */
  stickers: StickerId[];
  hasAttackedThisTurn: boolean;
  attacksUsedThisTurn: number;
  /** このターン攻撃済みの相手イラストID一覧（チャリオット用） */
  attackedTargetIdsThisTurn?: string[];
  activatedEffectIdsThisTurn: string[];
  /** 過去思いの天使・シェルグソクムシ等により基礎効果ふせんが剥がされた状態 */
  effectNegated?: boolean;
  drawnTurn: number;
}

export interface PendingPrompt {
  id: string;
  playerId: PlayerId;
  sourceCardId: string;
  kind:
    | 'select_own_illust'
    | 'select_opponent_illust'
    | 'select_any_illust'
    | 'select_garbage_card'
    | 'select_palette_paints'
    | 'select_storage_card'
    | 'select_hand_card'
    | 'select_garbage_paint'
    | 'select_life_paint'
    | 'select_sticker'
    | 'manual_confirm';
  message: string;
  minCount: number;
  maxCount: number;
  payload?: Record<string, string | number | boolean>;
}

export interface ActiveModifier {
  id: string;
  owner: PlayerId;
  sourceCardId: string;
  type:
    | 'IGNORE_NEXT_DRAW_RECIPE'
    | 'GRANT_PIERCE'
    | 'SET_ALL_ATK_NOTES'
    | 'ZERO_ALL_DEF_NOTES'
    | 'ALLOW_EXTRA_ATTACK';
  targetIllustId?: string;
  value?: number;
  duration: 'untilEndOfTurn' | 'untilConsumed' | 'permanent';
}

export interface BattleLogEntry {
  id: string;
  turnNumber: number;
  actor: PlayerId | 'system';
  message: string;
  timestamp: number;
}

export interface PlayerState {
  storage: CardInstance[];
  hand: CardInstance[];
  life: PaintInstance[];
  palette: PaintInstance[];
  canvas: CanvasIllustration[];
  garbageCards: CardInstance[];
  garbagePaints: PaintInstance[];
  hasChargedLifeThisTurn: boolean;
  lifeChargeStepDone?: boolean;
  hasUsedItemThisTurn: boolean;
}

export type WinReason = 'life_zero' | 'deck_out' | 'resign' | 'disconnect';

export interface GameState {
  schemaVersion: number;
  stateVersion: number;
  format: GameFormat;
  turnNumber: number;
  firstPlayer: PlayerId;
  activePlayer: PlayerId;
  winner: PlayerId | null;
  winReason: WinReason | null;
  players: Record<PlayerId, PlayerState>;
  pendingPrompt: PendingPrompt | null;
  promptQueue?: PendingPrompt[];
  activeModifiers: ActiveModifier[];
  lastAction?: GameActionEvent | null;
  log: BattleLogEntry[];
}

export interface ComputedIllustStats {
  atk: number;
  def: number;
  atkNotes: number[];
  defNotes: number[];
  lifeCapacity: number;
  hasPierce: boolean;
  maxAttacksPerTurn: number;
}

export interface EngineActionResult {
  ok: boolean;
  state: GameState;
  error?: string;
}

export interface EffectEngineHelpers {
  getCardDef: (cardId: string) => CardDefinition | undefined;
  getOpponentId: (playerId: PlayerId) => PlayerId;
  computeStats: (
    state: GameState,
    illust: CanvasIllustration
  ) => ComputedIllustStats;
  getEffectDamageBonus: (state: GameState, actor: PlayerId) => number;
  drawCards: (
    state: GameState,
    playerId: PlayerId,
    count: number
  ) => GameState;
  addStatNote: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string,
    note: Omit<StatNote, 'id'>
  ) => GameState;
  attachSticker: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string,
    stickerId: StickerId
  ) => GameState;
  removeSticker: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string,
    stickerId: StickerId,
    count?: number
  ) => GameState;
  addModifier: (
    state: GameState,
    modifier: Omit<ActiveModifier, 'id'>
  ) => GameState;
  moveTopLifeToPalette: (
    state: GameState,
    playerId: PlayerId,
    count: number,
    options?: { faceUp?: boolean }
  ) => GameState;
  sealTopLife: (
    state: GameState,
    playerId: PlayerId,
    count: number
  ) => GameState;
  revealTopLifeAndBranch: (
    state: GameState,
    playerId: PlayerId,
    matchColor: PaintColor
  ) => { state: GameState; matched: boolean; paint?: PaintInstance };
  addTokenToPalette: (
    state: GameState,
    playerId: PlayerId,
    count: number
  ) => GameState;
  addPaintsToIllustration: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string,
    paints: PaintInstance[]
  ) => GameState;
  addTokensToIllustration: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string,
    count: number
  ) => GameState;
  moveTopLifeToIllustration: (
    state: GameState,
    actor: PlayerId,
    targetOwner: PlayerId,
    targetIllustId: string
  ) => GameState;
  removePaintsFromIllustration: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string,
    count: number,
    destination: 'garbage' | 'owner_palette_facedown',
    preferredPaintIds?: string[]
  ) => { state: GameState; removedCount: number; destroyed: boolean };
  destroyIllustration: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string,
    options?: {
      destroyedByAttack?: boolean;
      attackerOwner?: PlayerId;
      attackerIllustId?: string;
      sealAttachedPaints?: boolean;
    }
  ) => GameState;
  stripAddedNotesAndStickers: (
    state: GameState,
    owner: PlayerId,
    illustInstanceId: string
  ) => {
    state: GameState;
    removedNotes: number;
    removedStickers: number;
    removedMods: number;
  };
  searchStorageToHand: (
    state: GameState,
    playerId: PlayerId,
    categoryFilter: CardCategory | 'any',
    preferredInstanceId?: string
  ) => { state: GameState; foundCard?: CardDefinition };
  recoverGarbageCardToHand: (
    state: GameState,
    playerId: PlayerId,
    categoryFilter: CardCategory | 'any',
    preferredInstanceId?: string
  ) => { state: GameState; foundCard?: CardDefinition };
  returnGarbageCardToStorageBottom: (
    state: GameState,
    playerId: PlayerId,
    preferredInstanceId?: string
  ) => { state: GameState; foundCard?: CardDefinition };
  discardHandCards: (
    state: GameState,
    playerId: PlayerId,
    count: number,
    options?: { preferredInstanceIds?: string[]; random?: boolean }
  ) => { state: GameState; discardedCount: number };
  sealExactCapacityFromGarbage: (
    state: GameState,
    playerId: PlayerId,
    targetCapacity: number,
    preferredPaintIds?: string[]
  ) => { ok: boolean; state: GameState; error?: string };
  unsealExactCapacityFromGarbage: (
    state: GameState,
    playerId: PlayerId,
    targetCapacity: number,
    preferredPaintIds?: string[]
  ) => { ok: boolean; state: GameState; error?: string };
  returnGarbagePaintsToLife: (
    state: GameState,
    playerId: PlayerId,
    maxCapacity: number,
    preferredPaintIds?: string[]
  ) => { state: GameState; restoredCount: number; restoredCapacity: number };
  moveGarbagePaintsToPaletteFaceDown: (
    state: GameState,
    playerId: PlayerId,
    count: number,
    preferredPaintIds?: string[]
  ) => { state: GameState; movedCount: number };
  searchLifePaintsToPaletteFaceDown: (
    state: GameState,
    playerId: PlayerId,
    maxCapacity: number,
    preferredPaintIds?: string[]
  ) => { state: GameState; movedCount: number; movedCapacity: number };
  flipFaceDownPalettePaintsUp: (
    state: GameState,
    playerId: PlayerId,
    maxCount: number,
    preferredPaintIds?: string[]
  ) => { state: GameState; flippedCount: number };
  reviveGarbageIllustNegated: (
    state: GameState,
    playerId: PlayerId,
    excludeInstanceId?: string,
    preferredCardInstanceId?: string,
    preferredPaintIds?: string[]
  ) => { state: GameState; revivedName?: string };
  quickDrawWithCyanPaint: (
    state: GameState,
    playerId: PlayerId,
    fromZone: 'hand' | 'garbageCards',
    cardInstanceId: string
  ) => { state: GameState; drawn: boolean };
  endTurnNow: (state: GameState, playerId: PlayerId) => GameState;
  dealDamageToIllustration: (
    state: GameState,
    defenderOwner: PlayerId,
    targetIllustId: string,
    damage: number,
    options?: {
      pierce?: boolean;
      sealDiscardedPaints?: boolean;
      isEffectDamage?: boolean;
      sourceOwner?: PlayerId;
    }
  ) => GameState;
  dealDamageToIllustrator: (
    state: GameState,
    defenderOwner: PlayerId,
    damage: number,
    options?: {
      sealDiscardedPaints?: boolean;
      isEffectDamage?: boolean;
      sourceOwner?: PlayerId;
    }
  ) => GameState;
  appendLog: (
    state: GameState,
    actor: PlayerId | 'system',
    message: string
  ) => GameState;
  enqueuePrompt: (
    state: GameState,
    prompt: Omit<PendingPrompt, 'id'>
  ) => GameState;
}

export type EffectTrigger =
  | 'onUse'
  | 'onDraw'
  | 'onDestroy'
  | 'onDiscard'
  | 'onCardDrawn'
  | 'onAttack'
  | 'onDamaged'
  | 'onSeal'
  | 'activated'
  | 'continuous';

export interface EffectContext {
  state: GameState;
  actor: PlayerId;
  sourceCard: CardDefinition;
  sourceIllustId?: string;
  sourceCardInstanceId?: string;
  targetIllustId?: string;
  targetOwner?: PlayerId;
  selectedIds?: string[];
  drawnPaints?: PaintInstance[];
  attackerOwner?: PlayerId;
  attackerIllustId?: string;
  damageAmount?: number;
  destroyedIllust?: CanvasIllustration;
  helpers: EffectEngineHelpers;
}

export type CardEffectHandler = (ctx: EffectContext) => EngineActionResult;

export interface CardEffectDefinition {
  key: string;
  displayName: string;
  triggers: Partial<Record<EffectTrigger, CardEffectHandler>>;
  requiresTarget?:
    | 'own_illust'
    | 'opponent_illust'
    | 'any_illust'
    | 'any_player'
    | 'illust_or_player'
    | 'none';
  description?: string;
}

export type CardEffectRegistry = Record<string, CardEffectDefinition>;

export interface DeckList {
  name: string;
  format: GameFormat;
  cardIds: string[];
  paintIds: string[];
}

export interface SavedDeck extends DeckList {
  id: string;
  updatedAt: number;
}

export interface RoomPresence {
  uid: string;
  name: string;
  online: boolean;
  ready: boolean;
  lastChanged: number;
  deck?: DeckList;
}

export interface MatchRoomRecord {
  roomKey: string;
  passphraseHint: string;
  format: GameFormat;
  status: 'waiting' | 'playing' | 'finished';
  createdAt: number;
  updatedAt: number;
  players: {
    p1?: RoomPresence;
    p2?: RoomPresence;
  };
  gameState?: GameState | null;
}
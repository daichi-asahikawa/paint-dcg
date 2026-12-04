import { describe, expect, it } from 'vitest';
import { createPaintInstance, createTokenPaint } from '../../data/paints';
import {
  CardDefinition,
  DeckList,
  PaintInstance,
} from '../../types/paint';
import { validateDeckAndLife } from '../../utils/deckValidation';
import { hydrateGameState, sanitizeForRtdb } from '../../utils/rtdbHydration';
import {
  attackWithIllustration,
  chargeLifeToPalette,
  computeIllustrationStats,
  createInitialGameState,
  drawCardFromStorage,
  drawIllustrationToCanvas,
  endTurn,
  evaluatePaletteForRecipe,
  hydrateCardMasterMap,
  sealGarbageForToken,
  selectPaintsForDamage,
  useIdeaCard,
  useItemCard,
} from '../gameEngine';

/** テスト用モックカード定義（cards.json の実データではなく単体テスト専用の最小フィクスチャ） */
const MOCK_CARDS: CardDefinition[] = [
  {
    id: 'wyvern',
    name: 'ワイバーン',
    category: 'illust',
    subtype: 'normal',
    recipe: { red: 1, white: 3 },
    baseAtkNotes: [4],
    baseDefNotes: [1],
    effectText: '',
    tags: ['ドラゴン'],
  },
  {
    id: 'mock_kakitasu',
    name: 'テスト用かきたし',
    category: 'illust',
    subtype: 'kakitasu',
    recipe: { red: 1 },
    baseAtkNotes: [1],
    baseDefNotes: [2],
    effectText: '',
    tags: ['かきたし'],
  },
  {
    id: 'mock_haikei',
    name: 'テスト用はいけい',
    category: 'illust',
    subtype: 'haikei',
    recipe: { cyan: 1 },
    baseAtkNotes: [],
    baseDefNotes: [],
    effectText: '',
    tags: ['はいけい'],
  },
  {
    id: 'idea_desperate_charge',
    name: '捨て身の突撃',
    category: 'idea',
    recipe: { red: 1 },
    baseAtkNotes: [],
    baseDefNotes: [],
    effectText: '全防御を攻撃へ変換',
    tags: [],
  },
  {
    id: 'item_pencil',
    name: '鉛筆',
    category: 'item',
    recipe: {},
    baseAtkNotes: [],
    baseDefNotes: [],
    effectText: '2枚ドロー',
    tags: [],
  },
  {
    id: 'item_correction_fluid',
    name: '修正液',
    category: 'item',
    recipe: {},
    baseAtkNotes: [],
    baseDefNotes: [],
    effectText: '追加ふせんを消去',
    tags: [],
  },
];

const CARD_MAP = hydrateCardMasterMap(MOCK_CARDS);

function makePaint(
  color: 'white' | 'red' | 'blue' | 'cyan' | 'dark' | 'token',
  cap: 1 | 2 | 3
): PaintInstance {
  if (color === 'token') return createTokenPaint();
  return createPaintInstance(`paint_${color}_${cap}`, true);
}

/** Firebase RTDB の空配列削除を擬似再現するテストヘルパ */
function simulateRtdbStripEmpty(val: unknown): unknown {
  if (Array.isArray(val)) {
    const cleaned = val.map(simulateRtdbStripEmpty).filter((x) => x !== undefined);
    return cleaned.length === 0 ? undefined : cleaned;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const cv = simulateRtdbStripEmpty(v);
      if (cv !== undefined) out[k] = cv;
    }
    return Object.keys(out).length === 0 ? undefined : out;
  }
  return val;
}

describe('Phase 1: Deck & Life Validation', () => {
  it('counts dark paints at 2x capacity for Sketch (30) and enforces copy limits', () => {
    const sketchDeck: DeckList = {
      name: 'Test Sketch',
      format: 'sketch',
      cardIds: [
        ...Array(2).fill('wyvern'),
        ...Array(2).fill('mock_kakitasu'),
        ...Array(2).fill('mock_haikei'),
        ...Array(2).fill('idea_desperate_charge'),
        ...Array(2).fill('item_pencil'),
        ...Array(2).fill('item_correction_fluid'),
        ...Array(8).fill('wyvern'),
      ],
      paintIds: Array(5).fill('paint_dark_3'), // dark_3 (build=6) * 5 = 30
    };
    const res = validateDeckAndLife(sketchDeck, CARD_MAP);
    expect(res.lifeBuildCapacity).toBe(30);
    expect(res.darkPaintCount).toBe(5);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('ワイバーン'))).toBe(true);
  });
});

describe('Phase 2: Recipe Evaluation Rules', () => {
  it('forbids white and token paints from paying colored slots', () => {
    expect(
      evaluatePaletteForRecipe([makePaint('white', 3)], { red: 1 }).ok
    ).toBe(false);
    expect(
      evaluatePaletteForRecipe([makePaint('token', 1)], { red: 1 }).ok
    ).toBe(false);
  });

  it('allows dark wildcard to cover multiple colored deficits', () => {
    expect(
      evaluatePaletteForRecipe([makePaint('dark', 3)], { red: 2, blue: 1 }).ok
    ).toBe(true);
    expect(
      evaluatePaletteForRecipe([makePaint('dark', 2)], { red: 2, blue: 1 }).ok
    ).toBe(false);
  });

  it('allows excess colored capacity to fill white slots (official rulebook examples)', () => {
    expect(
      evaluatePaletteForRecipe(
        [makePaint('red', 3), makePaint('blue', 2)],
        { red: 2, blue: 2, white: 1 }
      ).ok
    ).toBe(true);
    expect(
      evaluatePaletteForRecipe(
        [makePaint('red', 2), makePaint('blue', 2)],
        { red: 1, white: 3 }
      ).ok
    ).toBe(true);
  });

  it('enforces strict-white-only rejecting tokens and colored paints', () => {
    expect(
      evaluatePaletteForRecipe(
        [makePaint('white', 1), makePaint('token', 1)],
        { white: 2 },
        { whiteMode: 'strict-white-only' }
      ).ok
    ).toBe(false);
    expect(
      evaluatePaletteForRecipe(
        [makePaint('white', 2)],
        { white: 2 },
        { whiteMode: 'strict-white-only' }
      ).ok
    ).toBe(true);
  });

  it('still requires at least 1 paint even when ignoreRecipe is true', () => {
    expect(
      evaluatePaletteForRecipe([], { red: 3 }, { ignoreRecipe: true }).ok
    ).toBe(false);
    expect(
      evaluatePaletteForRecipe(
        [makePaint('token', 1)],
        { red: 3 },
        { ignoreRecipe: true }
      ).ok
    ).toBe(true);
  });
});

describe('Phase 2 & 3: Combat, Kakitasu, Haikei, Seal, Deck-Out & RTDB Roundtrip', () => {
  it('selects optimal paints minimizing overkill and preserving dark paints', () => {
    const life = [
      makePaint('red', 3),
      makePaint('white', 2),
      makePaint('token', 1),
      makePaint('dark', 2),
    ];
    const d3 = selectPaintsForDamage(life, 3);
    expect(d3.reduce((s, p) => s + p.baseCapacity, 0)).toBe(3);
    expect(d3[0].color).toBe('red');

    const d4 = selectPaintsForDamage(life, 4);
    expect(d4.reduce((s, p) => s + p.baseCapacity, 0)).toBe(4);
    expect(d4.some((p) => p.color === 'dark')).toBe(false);
    expect(d4.some((p) => p.isToken)).toBe(true);
  });

  it('handles kakitasu + 捨て身の突撃 + 修正液 without corrupting base/kakitasu notes', () => {
    const baseDeck: DeckList = {
      name: 'D',
      format: 'sketch',
      cardIds: [
        'wyvern',
        'mock_kakitasu',
        'idea_desperate_charge',
        'item_correction_fluid',
        ...Array(16).fill('item_pencil'),
      ],
      paintIds: Array(10).fill('paint_red_3'),
    };
    let state = createInitialGameState({
      format: 'sketch',
      p1Deck: baseDeck,
      p2Deck: baseDeck,
      firstPlayer: 'p1',
      rng: () => 0.99,
    });

    state.players.p1.hand = [
      { instanceId: 'h_wyv', cardId: 'wyvern' },
      { instanceId: 'h_kaki', cardId: 'mock_kakitasu' },
      { instanceId: 'h_sutemi', cardId: 'idea_desperate_charge' },
      { instanceId: 'h_fluid', cardId: 'item_correction_fluid' },
    ];
    const p1 = makePaint('red', 3);
    const p2 = makePaint('blue', 2);
    const p3 = makePaint('red', 1);
    const p4 = makePaint('red', 1);
    state.players.p1.palette = [p1, p2, p3, p4];

    let res = drawIllustrationToCanvas(state, {
      playerId: 'p1',
      handInstanceId: 'h_wyv',
      selectedPalettePaintIds: [p1.instanceId, p2.instanceId],
      cardMap: CARD_MAP,
    });
    expect(res.ok).toBe(true);
    state = res.state;

    res = drawIllustrationToCanvas(state, {
      playerId: 'p1',
      handInstanceId: 'h_kaki',
      selectedPalettePaintIds: [p3.instanceId],
      targetKakitasuIllustId: 'h_wyv',
      cardMap: CARD_MAP,
    });
    expect(res.ok).toBe(true);
    state = res.state;

    const beforeStats = computeIllustrationStats(
      state,
      state.players.p1.canvas[0],
      CARD_MAP
    );
    expect(beforeStats.atk).toBe(5);
    expect(beforeStats.def).toBe(3);

    res = useIdeaCard(state, {
      playerId: 'p1',
      handInstanceId: 'h_sutemi',
      selectedPalettePaintIds: [p4.instanceId],
      targetIllustId: 'h_wyv',
      cardMap: CARD_MAP,
    });
    expect(res.ok).toBe(true);
    state = res.state;
    const sutemiStats = computeIllustrationStats(
      state,
      state.players.p1.canvas[0],
      CARD_MAP
    );
    expect(sutemiStats.atk).toBe(8);
    expect(sutemiStats.def).toBe(0);

    res = useItemCard(state, {
      playerId: 'p1',
      handInstanceId: 'h_fluid',
      targetIllustId: 'h_wyv',
      cardMap: CARD_MAP,
    });
    expect(res.ok).toBe(true);
    state = res.state;
    const afterFluid = computeIllustrationStats(
      state,
      state.players.p1.canvas[0],
      CARD_MAP
    );
    expect(afterFluid.atk).toBe(5);
  });

  it('enforces turn-1 attack lock, haikei direct attack, sealing, deck-out timing, and RTDB hydration', () => {
    const deck: DeckList = {
      name: 'D',
      format: 'sketch',
      cardIds: Array(20).fill('wyvern'),
      paintIds: Array(10).fill('paint_red_3'),
    };
    let state = createInitialGameState({
      format: 'sketch',
      p1Deck: deck,
      p2Deck: deck,
      firstPlayer: 'p1',
    });

    // 先攻1ターン目の攻撃禁止を検証
    state.players.p1.canvas.push({
      instanceId: 'p1_t1_wyv',
      cardId: 'wyvern',
      subtype: 'normal',
      attachedPaints: [makePaint('red', 3)],
      attachedKakitasu: [],
      notes: [
        {
          id: 'n_t1',
          kind: 'atk',
          value: 4,
          source: 'base',
          duration: 'permanent',
        },
      ],
      stickers: [],
      hasAttackedThisTurn: false,
      attacksUsedThisTurn: 0,
      activatedEffectIdsThisTurn: [],
      drawnTurn: 1,
    });
    const turn1Atk = attackWithIllustration(state, {
      attackerOwner: 'p1',
      attackerIllustId: 'p1_t1_wyv',
      cardMap: CARD_MAP,
    });
    expect(turn1Atk.ok).toBe(false);
    state.players.p1.canvas = [];

    // ライフ補充は1ターン1回まで
    const c1 = chargeLifeToPalette(state, 'p1');
    expect(c1.ok).toBe(true);
    const c2 = chargeLifeToPalette(c1.state, 'p1');
    expect(c2.ok).toBe(false);
    state = c1.state;

    // 封彩: 容量3+1=4でも生成されるトークンは1個のみ
    const g1 = makePaint('red', 3);
    const g2 = makePaint('white', 1);
    state.players.p1.garbagePaints = [g1, g2];
    const sealRes = sealGarbageForToken(state, 'p1', [
      g1.instanceId,
      g2.instanceId,
    ]);
    expect(sealRes.ok).toBe(true);
    expect(sealRes.state.players.p1.palette.filter((p) => p.isToken).length).toBe(1);

    // ターン終了 -> P1パレットのトークン消滅、P2が1枚ドロー
    const endRes = endTurn(sealRes.state, 'p1');
    expect(endRes.ok).toBe(true);
    expect(endRes.state.players.p1.palette.filter((p) => p.isToken).length).toBe(0);
    expect(endRes.state.activePlayer).toBe('p2');
    expect(endRes.state.players.p2.hand.length).toBe(5);

    // 相手の場が「はいけい」のみなら直接攻撃可能
    state = endRes.state;
    state.players.p1.canvas.push({
      instanceId: 'p1_bg',
      cardId: 'mock_haikei',
      subtype: 'haikei',
      attachedPaints: [makePaint('cyan', 1)],
      attachedKakitasu: [],
      notes: [],
      stickers: [],
      hasAttackedThisTurn: false,
      attacksUsedThisTurn: 0,
      activatedEffectIdsThisTurn: [],
      drawnTurn: 1,
    });
    state.players.p2.canvas.push({
      instanceId: 'p2_wyv',
      cardId: 'wyvern',
      subtype: 'normal',
      attachedPaints: [makePaint('red', 3)],
      attachedKakitasu: [],
      notes: [
        {
          id: 'n1',
          kind: 'atk',
          value: 4,
          source: 'base',
          duration: 'permanent',
        },
      ],
      stickers: [],
      hasAttackedThisTurn: false,
      attacksUsedThisTurn: 0,
      activatedEffectIdsThisTurn: [],
      drawnTurn: 2,
    });

    const directAtk = attackWithIllustration(state, {
      attackerOwner: 'p2',
      attackerIllustId: 'p2_wyv',
      cardMap: CARD_MAP,
    });
    expect(directAtk.ok).toBe(true);
    expect(directAtk.state.players.p1.life.length).toBeLessThan(
      state.players.p1.life.length
    );

    // デッキが0枚になった瞬間は敗北せず、次に引けなくなった瞬間に敗北
    const nearEmpty = JSON.parse(JSON.stringify(directAtk.state)) as typeof state;
    nearEmpty.players.p2.storage = [{ instanceId: 'last_1', cardId: 'wyvern' }];
    const afterLastDraw = drawCardFromStorage(nearEmpty, 'p2', 1);
    expect(afterLastDraw.players.p2.storage.length).toBe(0);
    expect(afterLastDraw.winner).toBeNull();
    const afterDeckOut = drawCardFromStorage(afterLastDraw, 'p2', 1);
    expect(afterDeckOut.winner).toBe('p1');
    expect(afterDeckOut.winReason).toBe('deck_out');

    // Phase 3 RTDB 空配列削除＋スパースオブジェクト復元テスト
    const rtdbPayload = simulateRtdbStripEmpty(
      sanitizeForRtdb(directAtk.state)
    ) as Record<string, unknown>;
    const restored = hydrateGameState(rtdbPayload);
    expect(Array.isArray(restored.players.p1.hand)).toBe(true);
    expect(Array.isArray(restored.players.p1.canvas[0].stickers)).toBe(true);
    expect(Array.isArray(restored.players.p1.canvas[0].attachedKakitasu)).toBe(true);
  });
});
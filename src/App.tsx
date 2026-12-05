import { useEffect, useMemo, useState } from 'react';
import rawCardsJson from './data/cards.json';
import { hydrateCardMasterMap } from './engine/gameEngine';
import { useMatchRoom } from './hooks/useMatchRoom';
import type {
  CardCategory,
  CardDefinition,
  DeckList,
  IllustSubtype,
  Recipe,
} from './types/paint';
import { FORMAT_RULES, validateDeckAndLife } from './utils/deckValidation';
import { DeckBuilder } from './components/DeckBuilder';
import { OnlineBoard } from './components/OnlineBoard';
import { OnlineLobby } from './components/OnlineLobby';
import { SoloBoard } from './components/SoloBoard';

type ScreenMode = 'home' | 'deck' | 'solo' | 'online';

const STORAGE_KEY_DECKS = 'paint_dcg_saved_decks_v2';

function normalizeCardsFromJson(raw: unknown): CardDefinition[] {
  if (!Array.isArray(raw)) return [];

  const result: CardDefinition[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.isDeleted === true) continue;

    const id = typeof obj.id === 'string' ? obj.id : '';
    const name = typeof obj.name === 'string' ? obj.name : '';
    if (!id || !name) continue;

    const rawCat = String(obj.category ?? obj.type ?? '');
    let category: CardCategory = 'illust';
    if (rawCat === 'idea' || rawCat === 'アイデア') {
      category = 'idea';
    } else if (rawCat === 'item' || rawCat === 'アイテム') {
      category = 'item';
    }

    const tags = Array.isArray(obj.tags)
      ? obj.tags.filter((t): t is string => typeof t === 'string')
      : [];

    let subtype: IllustSubtype | undefined;
    if (category === 'illust') {
      const rawSub = String(obj.subtype ?? '');
      if (rawSub === 'kakitasu' || tags.includes('かきたし')) {
        subtype = 'kakitasu';
      } else if (rawSub === 'haikei' || tags.includes('はいけい')) {
        subtype = 'haikei';
      } else {
        subtype = 'normal';
      }
    }

    let baseAtkNotes: number[] = [];
    let baseDefNotes: number[] = [];
    if (subtype !== 'haikei' && category === 'illust') {
      if (Array.isArray(obj.baseAtkNotes)) {
        baseAtkNotes = obj.baseAtkNotes.map((n) => Number(n) || 0);
      } else if (typeof obj.atk === 'number') {
        baseAtkNotes = [obj.atk];
      }
      if (Array.isArray(obj.baseDefNotes)) {
        baseDefNotes = obj.baseDefNotes.map((n) => Number(n) || 0);
      } else if (typeof obj.def === 'number') {
        baseDefNotes = [obj.def];
      }
    }

    const mainEffect = typeof obj.effectText === 'string' ? obj.effectText : '';
    const subEffect =
      typeof obj.subEffectText === 'string' ? obj.subEffectText : '';
    const effectText = [mainEffect, subEffect].filter(Boolean).join('\n');

    const imageUrl =
      typeof obj.imageUrl === 'string'
        ? obj.imageUrl
        : typeof obj.pngUrl === 'string'
          ? obj.pngUrl
          : typeof obj.illustUrl === 'string'
            ? obj.illustUrl
            : undefined;

    const recipe =
      obj.recipe && typeof obj.recipe === 'object'
        ? (obj.recipe as Recipe)
        : {};

    const keywords: string[] = [];
    if (effectText.includes('貫通')) keywords.push('pierce');

    result.push({
      id,
      name,
      category,
      ...(subtype ? { subtype } : {}),
      recipe,
      baseAtkNotes,
      baseDefNotes,
      effectText,
      tags,
      imageUrl,
      ...(keywords.length > 0 ? { keywords } : {}),
    });
  }

  return result;
}

function buildStarterSketchDeck(cards: CardDefinition[]): DeckList {
  const picked: string[] = [];
  for (const c of cards) {
    if (picked.length >= 20) break;
    picked.push(c.id);
    if (picked.length < 20) picked.push(c.id);
  }
  return {
    name: 'スタータースケッチ',
    format: 'sketch',
    cardIds: picked,
    paintIds: [
      'paint_white_2',
      'paint_white_2',
      'paint_white_2',
      'paint_red_2',
      'paint_red_2',
      'paint_blue_2',
      'paint_blue_2',
      'paint_green_2',
      'paint_green_2',
      'paint_yellow_2',
      'paint_yellow_2',
      'paint_cyan_2',
      'paint_cyan_2',
      'paint_magenta_2',
      'paint_magenta_2',
    ],
  };
}

export function App() {
  const cards = useMemo(() => normalizeCardsFromJson(rawCardsJson), []);
  const cardMap = useMemo(() => hydrateCardMasterMap(cards), [cards]);

  const [savedDecks, setSavedDecks] = useState<DeckList[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DECKS);
      if (raw) {
        const parsed = JSON.parse(raw) as DeckList[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // 読込失敗時は初期デッキを生成
    }
    const starter = buildStarterSketchDeck(cards);
    return starter.cardIds.length > 0 ? [starter] : [];
  });

  const [selectedDeckIndex, setSelectedDeckIndex] = useState<number>(0);
  const [screen, setScreen] = useState<ScreenMode>('home');
  const matchRoom = useMatchRoom();

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DECKS, JSON.stringify(savedDecks));
    } catch {
      // 無視
    }
  }, [savedDecks]);

  const safeSelectedIndex =
    selectedDeckIndex < savedDecks.length ? selectedDeckIndex : 0;
  const selectedDeck = savedDecks[safeSelectedIndex] ?? null;

  const deckValidation = useMemo(
    () => (selectedDeck ? validateDeckAndLife(selectedDeck, cardMap) : null),
    [selectedDeck, cardMap]
  );

  // デッキ名＋ルール形式（sketch / dessin）の組で一意管理し、異ルール間の同名上書きを防ぐ
  const handleSaveDeck = (deck: DeckList) => {
    const cleanName = deck.name.trim() || 'マイデッキ';
    const normalizedDeck: DeckList = { ...deck, name: cleanName };
    const existingIdx = savedDecks.findIndex(
      (d) =>
        d.name.trim() === cleanName && d.format === normalizedDeck.format
    );
    if (existingIdx >= 0) {
      setSavedDecks((prev) =>
        prev.map((d, i) => (i === existingIdx ? normalizedDeck : d))
      );
      setSelectedDeckIndex(existingIdx);
    } else {
      const nextIndex = savedDecks.length;
      setSavedDecks((prev) => [...prev, normalizedDeck]);
      setSelectedDeckIndex(nextIndex);
    }
  };

  const handleDeleteDeck = (index: number) => {
    setSavedDecks((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      return prev.filter((_, i) => i !== index);
    });
    setSelectedDeckIndex((prev) => {
      if (prev === index) return Math.max(0, index - 1);
      if (prev > index) return prev - 1;
      return prev;
    });
  };

  if (screen === 'deck') {
    return (
      <DeckBuilder
        cards={cards}
        initialDeck={selectedDeck ?? undefined}
        savedDecks={savedDecks}
        onSaveDeck={handleSaveDeck}
        onDeleteDeck={handleDeleteDeck}
        onBack={() => setScreen('home')}
      />
    );
  }

  if (screen === 'solo' && selectedDeck) {
    return (
      <SoloBoard
        cardMap={cardMap}
        initialFormat={selectedDeck.format}
        p1Deck={selectedDeck}
        p2Deck={selectedDeck}
        exitLabel="ホームへ戻る"
        onExitMatch={() => setScreen('home')}
        headerExtra={
          <button
            type="button"
            className="paint-btn paint-btn--ghost"
            style={{ padding: '4px 9px', fontSize: 10 }}
            onClick={() => setScreen('home')}
          >
            退室
          </button>
        }
      />
    );
  }

  if (screen === 'online') {
    const isPlaying =
      matchRoom.room?.status === 'playing' && Boolean(matchRoom.room.gameState);
    return isPlaying ? (
      <OnlineBoard
        matchRoom={matchRoom}
        cardMap={cardMap}
        onReturnHome={() => setScreen('home')}
      />
    ) : (
      <OnlineLobby
        matchRoom={matchRoom}
        selectedDeck={selectedDeck}
        cardMap={cardMap}
        onBack={() => setScreen('home')}
      />
    );
  }

  return (
    <div className="dcg-page-shell" style={{ justifyContent: 'center' }}>
      {/* タイトルヒーロー */}
      <header style={{ textAlign: 'center', marginBottom: 8 }}>
        <div
          style={{
            display: 'inline-flex',
            gap: 6,
            marginBottom: 10,
            padding: '4px 12px',
            borderRadius: 999,
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            fontSize: 10,
            fontWeight: 800,
            color: '#7dd3fc',
            letterSpacing: '0.1em',
          }}
        >
          DIGITAL TRADING CARD GAME ・ {cards.length} CARDS
        </div>
        <h1 className="dcg-hero-title">PAINT</h1>
        <p className="dcg-hero-sub">Soul Pigment Card Battle</p>
      </header>

      {/* アクティブデッキ選択カード */}
      <section className="dcg-glass-card" style={{ display: 'grid', gap: 10 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: '#94a3b8',
              letterSpacing: '0.08em',
            }}
          >
            ACTIVE DECK
          </span>
          {deckValidation && (
            <span
              className={`paint-badge ${
                deckValidation.valid
                  ? 'paint-badge--online'
                  : 'paint-badge--offline'
              }`}
            >
              {deckValidation.valid ? 'READY' : 'INVALID'}
            </span>
          )}
        </div>

        <select
          className="paint-select"
          value={safeSelectedIndex}
          onChange={(e) => setSelectedDeckIndex(Number(e.target.value))}
        >
          {savedDecks.map((d, i) => (
            <option key={`${d.format}_${d.name}_${i}`} value={i}>
              {d.name}（{FORMAT_RULES[d.format].labelJa}）
            </option>
          ))}
        </select>

        {deckValidation && (
          <div
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
          >
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.7)',
                border: '1px solid rgba(148, 163, 184, 0.15)',
              }}
            >
              <div style={{ fontSize: 10, color: '#94a3b8' }}>デッキ枚数</div>
              <div style={{ fontSize: 15, fontWeight: 900 }}>
                {deckValidation.deckCount}
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  {' '}
                  / {deckValidation.requiredDeckCount}
                </span>
              </div>
            </div>
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.7)',
                border: '1px solid rgba(148, 163, 184, 0.15)',
              }}
            >
              <div style={{ fontSize: 10, color: '#94a3b8' }}>ライフ容量</div>
              <div
                style={{ fontSize: 15, fontWeight: 900, color: '#fde047' }}
              >
                {deckValidation.lifeBuildCapacity}
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  {' '}
                  / {deckValidation.requiredLifeCapacity}
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* メインメニュータイル */}
      <nav style={{ display: 'grid', gap: 10 }}>
        <button
          type="button"
          className="dcg-mode-tile dcg-mode-tile--accent"
          disabled={!selectedDeck}
          onClick={() => setScreen('solo')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="dcg-mode-icon">⚔️</span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 900 }}>SOLO PRACTICE</div>
              <div style={{ fontSize: 11, color: '#bae6fd' }}>
                1人回し・ルールテスト・手動補助検証
              </div>
            </div>
          </div>
          <span style={{ fontSize: 16, color: '#7dd3fc' }}>›</span>
        </button>

        <button
          type="button"
          className="dcg-mode-tile dcg-mode-tile--purple"
          onClick={() => setScreen('online')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="dcg-mode-icon">🌐</span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 900 }}>ONLINE ARENA</div>
              <div style={{ fontSize: 11, color: '#ddd6fe' }}>
                合言葉ルームで2人リアルタイム対戦
              </div>
            </div>
          </div>
          <span style={{ fontSize: 16, color: '#c4b5fd' }}>›</span>
        </button>

        <button
          type="button"
          className="dcg-mode-tile"
          onClick={() => setScreen('deck')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="dcg-mode-icon">🎨</span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 900 }}>
                DECK & PALETTE
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                デッキ束・ライフ束（黒2倍計算）構築＆JSON入出力
              </div>
            </div>
          </div>
          <span style={{ fontSize: 16, color: '#94a3b8' }}>›</span>
        </button>
      </nav>
    </div>
  );
}

export default App;
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PAINT_COLOR_META, PAINT_MASTERS } from '../data/paints';
import type {
  CardCategory,
  CardDefinition,
  DeckList,
  GameFormat,
  PaintColor,
  PaintMaster,
  Recipe,
} from '../types/paint';
import {
  FORMAT_RULES,
  mergeTwoSketchDecksToDessin,
  validateDeckAndLife,
} from '../utils/deckValidation';
import {
  resolveCardImageCandidates,
  resolvePaintImageCandidates,
} from '../utils/gameAssets';

interface DeckBuilderProps {
  cards: CardDefinition[];
  initialDeck?: DeckList;
  savedDecks?: DeckList[];
  onSaveDeck: (deck: DeckList) => void;
  onBack?: () => void;
}

const COLOR_FILTER_KEYS: PaintColor[] = [
  'white',
  'red',
  'yellow',
  'green',
  'cyan',
  'blue',
  'magenta',
  'dark',
];

const CardArtwork595: React.FC<{
  candidates: string[];
  alt: string;
}> = ({ candidates, alt }) => {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [candidates]);

  return (
    <div className="paint-card-frame">
      <img
        src={candidates[Math.min(idx, candidates.length - 1)]}
        alt={alt}
        loading="lazy"
        draggable={false}
        className="paint-card-img"
        onError={() =>
          setIdx((prev) => Math.min(prev + 1, candidates.length - 1))
        }
      />
    </div>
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

function getRecipeTotal(recipe: Recipe): number {
  return Object.values(recipe).reduce((sum, v) => sum + (v ?? 0), 0);
}

type ModalInspect =
  | { kind: 'card'; card: CardDefinition }
  | { kind: 'paint'; paint: PaintMaster };

export const DeckBuilder: React.FC<DeckBuilderProps> = ({
  cards,
  initialDeck,
  savedDecks = [],
  onSaveDeck,
  onBack,
}) => {
  const [name, setName] = useState(initialDeck?.name ?? 'マイデッキ');
  const [format, setFormat] = useState<GameFormat>(
    initialDeck?.format ?? 'sketch'
  );
  const [cardIds, setCardIds] = useState<string[]>(initialDeck?.cardIds ?? []);
  const [paintIds, setPaintIds] = useState<string[]>(
    initialDeck?.paintIds ?? []
  );

  const [editMode, setEditMode] = useState<'main' | 'life'>('main');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CardCategory | 'all'>(
    'all'
  );
  /** 複数色選択（2色以上はAND、白単独は白単色レシピのみ） */
  const [selectedColors, setSelectedColors] = useState<PaintColor[]>([]);
  const [sortBy, setSortBy] = useState<
    'name' | 'costAsc' | 'costDesc' | 'atkDesc'
  >('name');

  const [inspectModal, setInspectModal] = useState<ModalInspect | null>(null);
  const [isLoadModalOpen, setIsLoadModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cardMap = useMemo(
    () => Object.fromEntries(cards.map((c) => [c.id, c])),
    [cards]
  );
  const paintMap = useMemo(
    () => Object.fromEntries(PAINT_MASTERS.map((p) => [p.id, p])),
    []
  );

  const currentDeck: DeckList = useMemo(
    () => ({ name, format, cardIds, paintIds }),
    [name, format, cardIds, paintIds]
  );

  const validation = useMemo(
    () => validateDeckAndLife(currentDeck, cardMap),
    [currentDeck, cardMap]
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2400);
  };

  const countCard = (id: string) => cardIds.filter((x) => x === id).length;
  const countPaint = (id: string) => paintIds.filter((x) => x === id).length;

  const toggleColorFilter = (color: PaintColor) => {
    setSelectedColors((prev) =>
      prev.includes(color)
        ? prev.filter((c) => c !== color)
        : [...prev, color]
    );
  };

  const addCard = (id: string) => {
    const rule = FORMAT_RULES[format];
    if (countCard(id) >= rule.maxCopiesPerCard) {
      showToast(`同名カードは上限 ${rule.maxCopiesPerCard} 枚まで`);
      return;
    }
    if (cardIds.length >= rule.exactDeckSize) {
      showToast(`デッキは最大 ${rule.exactDeckSize} 枚まで`);
      return;
    }
    setCardIds((prev) => [...prev, id]);
  };

  const removeCard = (id: string) => {
    setCardIds((prev) => {
      const idx = prev.lastIndexOf(id);
      if (idx === -1) return prev;
      return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  };

  const addPaint = (id: string) => setPaintIds((prev) => [...prev, id]);

  const removePaint = (id: string) => {
    setPaintIds((prev) => {
      const idx = prev.lastIndexOf(id);
      if (idx === -1) return prev;
      return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  };

  // 複数色AND・白単独＝白単色レシピ限定の絞り込み
  const filteredCards = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list = cards.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) {
        return false;
      }

      if (selectedColors.length > 0) {
        const activeRecipeEntries = (
          Object.entries(c.recipe) as Array<[PaintColor, number | undefined]>
        ).filter(([, v]) => typeof v === 'number' && v > 0);

        if (selectedColors.length === 1 && selectedColors[0] === 'white') {
          // 白のみ選択時：レシピすべてが白のみを要求しているカードに限定
          const isPureWhiteRecipe =
            (c.recipe.white ?? 0) > 0 &&
            activeRecipeEntries.every(([colorKey]) => colorKey === 'white');
          if (!isPureWhiteRecipe) return false;
        } else {
          // 1色（白以外）または2色以上：選択色をすべて含む AND 判定
          const matchesAll = selectedColors.every(
            (colorKey) => (c.recipe[colorKey] ?? 0) > 0
          );
          if (!matchesAll) return false;
        }
      }

      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.effectText.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'costAsc') {
        return getRecipeTotal(a.recipe) - getRecipeTotal(b.recipe);
      }
      if (sortBy === 'costDesc') {
        return getRecipeTotal(b.recipe) - getRecipeTotal(a.recipe);
      }
      if (sortBy === 'atkDesc') {
        const atkA = a.baseAtkNotes.reduce((s, v) => s + v, 0);
        const atkB = b.baseAtkNotes.reduce((s, v) => s + v, 0);
        return atkB - atkA;
      }
      return a.name.localeCompare(b.name, 'ja');
    });
  }, [cards, keyword, categoryFilter, selectedColors, sortBy]);

  const filteredPaints = useMemo(() => {
    if (selectedColors.length === 0) return PAINT_MASTERS;
    return PAINT_MASTERS.filter((p) => selectedColors.includes(p.color));
  }, [selectedColors]);

  const mainSlots = useMemo(() => {
    const total = Math.max(FORMAT_RULES[format].exactDeckSize, cardIds.length);
    return Array.from({ length: total }, (_, idx) => cardIds[idx] ?? null);
  }, [format, cardIds]);

  const lifeSlots = useMemo(() => {
    const minSlots = format === 'sketch' ? 15 : 30;
    const total = Math.max(minSlots, paintIds.length);
    return Array.from({ length: total }, (_, idx) => paintIds[idx] ?? null);
  }, [format, paintIds]);

  const handleExportJson = () => {
    const json = JSON.stringify(currentDeck, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.trim() || 'paint-deck'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSON出力完了');
  };

  const handleImportJsonFile: React.ChangeEventHandler<HTMLInputElement> = async (
    e
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<DeckList>;
      if (
        !Array.isArray(parsed.cardIds) ||
        !Array.isArray(parsed.paintIds) ||
        (parsed.format !== 'sketch' && parsed.format !== 'dessin')
      ) {
        throw new Error('DeckList形式のJSONではありません');
      }
      setName(typeof parsed.name === 'string' ? parsed.name : '読込デッキ');
      setFormat(parsed.format);
      setCardIds(parsed.cardIds.filter((x): x is string => typeof x === 'string'));
      setPaintIds(
        parsed.paintIds.filter((x): x is string => typeof x === 'string')
      );
      showToast('JSON読込完了');
    } catch (err) {
      showToast(
        `読込失敗: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      e.target.value = '';
    }
  };

  const deckPct = Math.min(
    100,
    Math.round((validation.deckCount / validation.requiredDeckCount) * 100)
  );
  const lifePct = Math.min(
    100,
    Math.round(
      (validation.lifeBuildCapacity / validation.requiredLifeCapacity) * 100
    )
  );

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedColors.length === 1 && selectedColors[0] === 'white') {
      parts.push('白単色のみ');
    } else if (selectedColors.length > 0) {
      parts.push(
        selectedColors.map((c) => PAINT_COLOR_META[c].shortJa).join('+') +
          (selectedColors.length >= 2 ? '(AND)' : '')
      );
    }
    if (categoryFilter !== 'all') parts.push(categoryFilter);
    if (keyword.trim()) parts.push(`"${keyword.trim()}"`);
    return parts.join(' / ');
  }, [selectedColors, categoryFilter, keyword]);

  return (
    <div className="db-fixed-shell">
      {/* 1) コンパクトヘッダー（名前・形式・読込・戻る） */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 112px auto auto',
          gap: 5,
          alignItems: 'center',
        }}
      >
        <input
          type="text"
          className="paint-input"
          style={{ padding: '6px 9px', fontSize: 12 }}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="デッキ名"
        />
        <select
          className="paint-select"
          style={{ padding: '6px 6px', fontSize: 11 }}
          value={format}
          onChange={(e) => setFormat(e.target.value as GameFormat)}
        >
          <option value="sketch">スケッチ(20/30)</option>
          <option value="dessin">デッサン(40/60)</option>
        </select>
        <button
          type="button"
          className="paint-btn paint-btn--ghost"
          style={{ padding: '6px 8px', fontSize: 11 }}
          onClick={() => setIsLoadModalOpen(true)}
        >
          読込
        </button>
        {onBack && (
          <button
            type="button"
            className="paint-btn paint-btn--ghost"
            style={{ padding: '6px 8px', fontSize: 11 }}
            onClick={onBack}
          >
            戻る
          </button>
        )}
      </div>

      {/* 2) メイン束 / ライフ束 タブ＆スリム進捗バー */}
      <div style={{ display: 'grid', gap: 4 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button
            type="button"
            className={`paint-btn ${editMode === 'main' ? 'paint-btn--primary' : ''}`}
            style={{ padding: '6px 8px', fontSize: 11.5 }}
            onClick={() => setEditMode('main')}
          >
            メイン束 {validation.deckCount}/{validation.requiredDeckCount}
          </button>
          <button
            type="button"
            className={`paint-btn ${editMode === 'life' ? 'paint-btn--gold' : ''}`}
            style={{ padding: '6px 8px', fontSize: 11.5 }}
            onClick={() => setEditMode('life')}
          >
            ライフ束 {validation.lifeBuildCapacity}/
            {validation.requiredLifeCapacity}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <div className="dcg-progress-track">
            <div
              className="dcg-progress-fill"
              style={{
                width: `${deckPct}%`,
                background:
                  validation.deckCount === validation.requiredDeckCount
                    ? '#10b981'
                    : '#38bdf8',
              }}
            />
          </div>
          <div className="dcg-progress-track">
            <div
              className="dcg-progress-fill"
              style={{
                width: `${lifePct}%`,
                background:
                  validation.lifeBuildCapacity === validation.requiredLifeCapacity
                    ? '#10b981'
                    : '#f59e0b',
              }}
            />
          </div>
        </div>
      </div>

      {/* 3) 上段：構築中スロット（595x842完全表示・タップで詳細モーダル） */}
      <section className="db-slots-panel">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 10,
            color: '#94a3b8',
          }}
        >
          <span>
            {toastMsg
              ? `🔔 ${toastMsg}`
              : validation.errors[0]
                ? `⚠ ${validation.errors[0]}`
                : '構築OK！スロットタップで詳細・削除'}
          </span>
          <button
            type="button"
            className="paint-btn paint-btn--ghost"
            style={{ padding: '2px 7px', fontSize: 9.5 }}
            onClick={() =>
              editMode === 'main' ? setCardIds([]) : setPaintIds([])
            }
          >
            全消去
          </button>
        </div>

        <div className="db-slot-grid">
          {editMode === 'main'
            ? mainSlots.map((cid, idx) => {
                const c = cid ? cardMap[cid] : undefined;
                return (
                  <div
                    key={`ms_${idx}`}
                    className={`db-slot-cell ${c ? 'db-slot-cell--filled' : ''}`}
                    onClick={() =>
                      c && setInspectModal({ kind: 'card', card: c })
                    }
                  >
                    {c ? (
                      <CardArtwork595
                        candidates={resolveCardImageCandidates(c, 220)}
                        alt={c.name}
                      />
                    ) : (
                      <span style={{ fontSize: 9, color: '#475569' }}>
                        {idx + 1}
                      </span>
                    )}
                  </div>
                );
              })
            : lifeSlots.map((pid, idx) => {
                const pm = pid ? paintMap[pid] : undefined;
                return (
                  <div
                    key={`ls_${idx}`}
                    className={`db-slot-cell ${pm ? 'db-slot-cell--filled' : ''}`}
                    onClick={() =>
                      pm && setInspectModal({ kind: 'paint', paint: pm })
                    }
                  >
                    {pm ? (
                      <CardArtwork595
                        candidates={resolvePaintImageCandidates(pm, 220)}
                        alt={pm.name}
                      />
                    ) : (
                      <span style={{ fontSize: 9, color: '#475569' }}>
                        {idx + 1}
                      </span>
                    )}
                  </div>
                );
              })}
        </div>
      </section>

      {/* 4) 下段：カード／絵具プール（開閉式検索＆複数色ANDフィルタ） */}
      <section className="dcg-glass-card db-pool-panel">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <strong style={{ fontSize: 11.5 }}>
              {editMode === 'main'
                ? `カードプール (${filteredCards.length})`
                : `絵具プール (${filteredPaints.length})`}
            </strong>
            {activeFilterSummary && (
              <span
                style={{
                  marginLeft: 6,
                  fontSize: 10,
                  color: '#7dd3fc',
                  fontWeight: 700,
                }}
              >
                [{activeFilterSummary}]
              </span>
            )}
          </div>
          <button
            type="button"
            className={`paint-btn ${isSearchOpen ? 'paint-btn--primary' : 'paint-btn--ghost'}`}
            style={{ padding: '3px 8px', fontSize: 10.5, flexShrink: 0 }}
            onClick={() => setIsSearchOpen((v) => !v)}
          >
            {isSearchOpen ? '▲ 閉じる' : '🔍 検索・色'}
          </button>
        </div>

        {isSearchOpen && (
          <div style={{ display: 'grid', gap: 5 }}>
            {editMode === 'main' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 82px 84px',
                  gap: 4,
                }}
              >
                <input
                  type="search"
                  className="paint-input"
                  style={{ padding: '5px 8px', fontSize: 11 }}
                  placeholder="名前・タグ・効果..."
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                />
                <select
                  className="paint-select"
                  style={{ padding: '5px 4px', fontSize: 10.5 }}
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as CardCategory | 'all')
                  }
                >
                  <option value="all">全種別</option>
                  <option value="illust">イラスト</option>
                  <option value="idea">アイデア</option>
                  <option value="item">アイテム</option>
                </select>
                <select
                  className="paint-select"
                  style={{ padding: '5px 4px', fontSize: 10.5 }}
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as
                        | 'name'
                        | 'costAsc'
                        | 'costDesc'
                        | 'atkDesc'
                    )
                  }
                >
                  <option value="name">名前順</option>
                  <option value="costAsc">コスト低</option>
                  <option value="costDesc">コスト高</option>
                  <option value="atkDesc">ATK高</option>
                </select>
              </div>
            )}

            <div className="db-color-filter-row">
              <button
                type="button"
                className={`db-color-pill ${
                  selectedColors.length === 0 ? 'db-color-pill--active' : ''
                }`}
                style={{ background: '#334155', color: '#f8fafc' }}
                onClick={() => setSelectedColors([])}
              >
                全色
              </button>
              {COLOR_FILTER_KEYS.map((colorKey) => {
                const meta = PAINT_COLOR_META[colorKey];
                const active = selectedColors.includes(colorKey);
                return (
                  <button
                    key={colorKey}
                    type="button"
                    className={`db-color-pill ${
                      active ? 'db-color-pill--active' : ''
                    }`}
                    style={{ background: meta.bgHex, color: meta.textHex }}
                    onClick={() => toggleColorFilter(colorKey)}
                  >
                    {meta.shortJa}
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: 9.5, color: '#94a3b8' }}>
              ※複数色選択で複合AND検索／「白」のみ選択で白単色レシピ限定
            </div>
          </div>
        )}

        <div className="db-pool-grid">
          {editMode === 'main'
            ? filteredCards.map((c) => {
                const cnt = countCard(c.id);
                const maxCopies = FORMAT_RULES[format].maxCopiesPerCard;
                return (
                  <div
                    key={c.id}
                    className="db-pool-card"
                    onClick={() => setInspectModal({ kind: 'card', card: c })}
                  >
                    {cnt > 0 && <span className="db-count-badge">×{cnt}</span>}
                    <CardArtwork595
                      candidates={resolveCardImageCandidates(c, 320)}
                      alt={c.name}
                    />
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 4,
                      }}
                    >
                      <button
                        type="button"
                        className="paint-btn paint-btn--ghost"
                        style={{ padding: '3px 0', fontSize: 12 }}
                        disabled={cnt === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeCard(c.id);
                        }}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="paint-btn paint-btn--primary"
                        style={{ padding: '3px 0', fontSize: 12 }}
                        disabled={cnt >= maxCopies}
                        onClick={(e) => {
                          e.stopPropagation();
                          addCard(c.id);
                        }}
                      >
                        ＋
                      </button>
                    </div>
                  </div>
                );
              })
            : filteredPaints.map((pm) => {
                const cnt = countPaint(pm.id);
                return (
                  <div
                    key={pm.id}
                    className="db-pool-card"
                    onClick={() =>
                      setInspectModal({ kind: 'paint', paint: pm })
                    }
                  >
                    {cnt > 0 && <span className="db-count-badge">×{cnt}</span>}
                    <CardArtwork595
                      candidates={resolvePaintImageCandidates(pm, 320)}
                      alt={pm.name}
                    />
                    <div
                      style={{
                        fontSize: 9.5,
                        textAlign: 'center',
                        color: pm.color === 'dark' ? '#fde047' : '#cbd5e1',
                        fontWeight: 700,
                      }}
                    >
                      構築:{pm.buildCapacity}
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 4,
                      }}
                    >
                      <button
                        type="button"
                        className="paint-btn paint-btn--ghost"
                        style={{ padding: '3px 0', fontSize: 12 }}
                        disabled={cnt === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          removePaint(pm.id);
                        }}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="paint-btn paint-btn--gold"
                        style={{ padding: '3px 0', fontSize: 12 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          addPaint(pm.id);
                        }}
                      >
                        ＋
                      </button>
                    </div>
                  </div>
                );
              })}
        </div>
      </section>

      {/* 5) 1行フッターコマンドバー */}
      <div style={{ display: 'flex', gap: 5 }}>
        <button
          type="button"
          className="paint-btn paint-btn--primary"
          style={{ flex: 2, padding: '8px 6px' }}
          onClick={() => {
            onSaveDeck(currentDeck);
            showToast(`「${currentDeck.name}」を保存しました`);
          }}
        >
          💾 保存
        </button>
        {format === 'sketch' && validation.valid && (
          <button
            type="button"
            className="paint-btn paint-btn--gold"
            style={{ flex: 1.4, padding: '8px 4px', fontSize: 10.5 }}
            onClick={() => {
              const partner =
                savedDecks.find((d) => d.format === 'sketch') ?? currentDeck;
              const merged = mergeTwoSketchDecksToDessin(currentDeck, partner);
              setName(merged.name);
              setFormat('dessin');
              setCardIds(merged.cardIds);
              setPaintIds(merged.paintIds);
              showToast('2束合体でデッサン化');
            }}
          >
            2束→デッサン
          </button>
        )}
        <button
          type="button"
          className="paint-btn paint-btn--ghost"
          style={{ flex: 1, padding: '8px 4px', fontSize: 10.5 }}
          onClick={handleExportJson}
        >
          JSON出力
        </button>
        <button
          type="button"
          className="paint-btn paint-btn--ghost"
          style={{ flex: 1, padding: '8px 4px', fontSize: 10.5 }}
          onClick={() => fileInputRef.current?.click()}
        >
          JSON読込
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={handleImportJsonFile}
        />
      </div>

      {/* カード／絵具 拡大詳細モーダル（詳細表示＋増減操作） */}
      {inspectModal && (
        <div
          className="paint-modal-backdrop"
          onClick={() => setInspectModal(null)}
        >
          <div
            className="paint-modal-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            {inspectModal.kind === 'card' ? (
              (() => {
                const c = inspectModal.card;
                const cnt = countCard(c.id);
                const maxCopies = FORMAT_RULES[format].maxCopiesPerCard;
                return (
                  <>
                    <div className="paint-modal-header">
                      <strong>{c.name}</strong>
                      <button
                        type="button"
                        className="paint-btn paint-btn--ghost"
                        onClick={() => setInspectModal(null)}
                      >
                        閉じる
                      </button>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '132px 1fr',
                        gap: 12,
                        marginBottom: 12,
                      }}
                    >
                      <CardArtwork595
                        candidates={resolveCardImageCandidates(c, 600)}
                        alt={c.name}
                      />
                      <div style={{ display: 'grid', gap: 6, alignContent: 'start', fontSize: 12 }}>
                        <div>
                          <span className="paint-badge paint-badge--turn">
                            採用数 {cnt} / {maxCopies}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ color: '#94a3b8', fontSize: 11 }}>レシピ:</span>
                          <RecipePips recipe={c.recipe} />
                        </div>
                        {c.category === 'illust' && c.subtype !== 'haikei' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <span className="dcg-stat-orb dcg-stat-orb--atk">
                              ⚔ {c.baseAtkNotes.reduce((a, b) => a + b, 0)}
                            </span>
                            <span className="dcg-stat-orb dcg-stat-orb--def">
                              🛡 {c.baseDefNotes.reduce((a, b) => a + b, 0)}
                            </span>
                          </div>
                        )}
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>
                          タグ: {c.tags.join(' / ') || 'なし'}
                        </div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                          <button
                            type="button"
                            className="paint-btn paint-btn--danger"
                            style={{ flex: 1 }}
                            disabled={cnt === 0}
                            onClick={() => removeCard(c.id)}
                          >
                            − 1枚外す
                          </button>
                          <button
                            type="button"
                            className="paint-btn paint-btn--primary"
                            style={{ flex: 1 }}
                            disabled={cnt >= maxCopies}
                            onClick={() => addCard(c.id)}
                          >
                            ＋ 1枚追加
                          </button>
                        </div>
                      </div>
                    </div>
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
                      {c.effectText || '効果テキストなし'}
                    </div>
                  </>
                );
              })()
            ) : (
              (() => {
                const pm = inspectModal.paint;
                const cnt = countPaint(pm.id);
                return (
                  <>
                    <div className="paint-modal-header">
                      <strong>{pm.name}</strong>
                      <button
                        type="button"
                        className="paint-btn paint-btn--ghost"
                        onClick={() => setInspectModal(null)}
                      >
                        閉じる
                      </button>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '120px 1fr',
                        gap: 12,
                        alignItems: 'center',
                      }}
                    >
                      <CardArtwork595
                        candidates={resolvePaintImageCandidates(pm, 500)}
                        alt={pm.name}
                      />
                      <div style={{ display: 'grid', gap: 8, fontSize: 12 }}>
                        <span className="paint-badge paint-badge--turn">
                          採用数 {cnt} 枚
                        </span>
                        <div>基本容量: {pm.baseCapacity}</div>
                        <div>
                          構築容量:{' '}
                          <strong style={{ color: '#fde047' }}>
                            {pm.buildCapacity}
                          </strong>
                          {pm.color === 'dark' ? '（黒2倍・全色代用）' : ''}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="paint-btn paint-btn--danger"
                            style={{ flex: 1 }}
                            disabled={cnt === 0}
                            onClick={() => removePaint(pm.id)}
                          >
                            − 外す
                          </button>
                          <button
                            type="button"
                            className="paint-btn paint-btn--gold"
                            style={{ flex: 1 }}
                            onClick={() => addPaint(pm.id)}
                          >
                            ＋ 追加
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* 保存済みデッキ読込モーダル */}
      {isLoadModalOpen && (
        <div
          className="paint-modal-backdrop"
          onClick={() => setIsLoadModalOpen(false)}
        >
          <div
            className="paint-modal-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="paint-modal-header">
              <strong>保存済みデッキ一覧</strong>
              <button
                type="button"
                className="paint-btn paint-btn--ghost"
                onClick={() => setIsLoadModalOpen(false)}
              >
                閉じる
              </button>
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {savedDecks.length === 0 ? (
                <p style={{ fontSize: 12, color: '#94a3b8' }}>
                  保存済みのデッキがありません。
                </p>
              ) : (
                savedDecks.map((d, i) => (
                  <button
                    key={`${d.name}_${i}`}
                    type="button"
                    className="dcg-mode-tile"
                    style={{ padding: 11 }}
                    onClick={() => {
                      setName(d.name);
                      setFormat(d.format);
                      setCardIds([...d.cardIds]);
                      setPaintIds([...d.paintIds]);
                      setIsLoadModalOpen(false);
                      showToast(`「${d.name}」を読み込みました`);
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800 }}>
                        {d.name}
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        {FORMAT_RULES[d.format].labelJa} ・ カード{d.cardIds.length}枚
                        ・ 絵具{d.paintIds.length}枚
                      </div>
                    </div>
                    <span style={{ fontSize: 12, color: '#38bdf8' }}>読込 ›</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
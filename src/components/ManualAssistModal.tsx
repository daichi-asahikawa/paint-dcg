import React, { useState } from 'react';
import {
  ALL_STICKER_IDS,
  STICKER_DEFINITIONS,
  type CardDefinition,
  type EngineActionResult,
  type GameState,
  type PlayerId,
  type StickerId,
} from '../types/paint';
import {
  manualAdjustStatNote,
  manualCreateToken,
  manualFlipPalettePaint,
  manualMoveCard,
  manualRemoveCanvasIllustration,
  manualToggleSticker,
} from '../engine/gameEngine';

interface ManualAssistModalProps {
  open: boolean;
  onClose: () => void;
  state: GameState;
  actor: PlayerId;
  cardMap: Record<string, CardDefinition>;
  onDispatch: (reducer: (curr: GameState) => EngineActionResult) => void;
}

export const ManualAssistModal: React.FC<ManualAssistModalProps> = ({
  open,
  onClose,
  state,
  actor,
  cardMap,
  onDispatch,
}) => {
  const [targetOwner, setTargetOwner] = useState<PlayerId>(actor);
  const [selectedIllustId, setSelectedIllustId] = useState<string>('');
  const [tab, setTab] = useState<'notes' | 'stickers' | 'zones' | 'paints'>(
    'notes'
  );

  if (!open) return null;

  const targetPlayer = state.players[targetOwner];
  const activeIllustId =
    selectedIllustId &&
    targetPlayer.canvas.some((c) => c.instanceId === selectedIllustId)
      ? selectedIllustId
      : targetPlayer.canvas[0]?.instanceId ?? '';
  const activeIllust = targetPlayer.canvas.find(
    (c) => c.instanceId === activeIllustId
  );

  return (
    <div className="paint-modal-backdrop" onClick={onClose}>
      <div
        className="paint-modal-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="手動補助メニュー"
      >
        <div className="paint-modal-header">
          <strong>手動補助（未実装効果・裁定用）</strong>
          <button
            type="button"
            className="paint-btn paint-btn--ghost"
            onClick={onClose}
          >
            閉じる
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          {(['p1', 'p2'] as const).map((pid) => (
            <button
              key={pid}
              type="button"
              className={`paint-btn ${
                targetOwner === pid ? 'paint-btn--primary' : ''
              }`}
              style={{ flex: 1 }}
              onClick={() => setTargetOwner(pid)}
            >
              {pid.toUpperCase()}
              {pid === actor ? '（自分）' : '（相手）'}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginBottom: 12 }}>
          {(
            [
              ['notes', 'ふせん'],
              ['stickers', 'シール'],
              ['zones', 'カード'],
              ['paints', '絵具'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`paint-btn ${tab === k ? 'paint-btn--gold' : ''}`}
              style={{ fontSize: 11, padding: '6px 4px' }}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === 'notes' || tab === 'stickers') && (
          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8' }}>
              対象イラスト
            </label>
            {targetPlayer.canvas.length === 0 ? (
              <p style={{ fontSize: 12, color: '#64748b' }}>
                キャンバスにイラストがありません。
              </p>
            ) : (
              <select
                className="paint-select"
                style={{ marginTop: 4 }}
                value={activeIllustId}
                onChange={(e) => setSelectedIllustId(e.target.value)}
              >
                {targetPlayer.canvas.map((c) => (
                  <option key={c.instanceId} value={c.instanceId}>
                    {cardMap[c.cardId]?.name ?? c.cardId}（♥
                    {c.attachedPaints.reduce((s, p) => s + p.baseCapacity, 0)}）
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {tab === 'notes' && activeIllust && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                type="button"
                className="paint-btn paint-btn--danger"
                onClick={() =>
                  onDispatch((curr) =>
                    manualAdjustStatNote(curr, {
                      actor,
                      owner: targetOwner,
                      illustInstanceId: activeIllust.instanceId,
                      kind: 'atk',
                      delta: 1,
                    })
                  )
                }
              >
                ⚔ 攻撃 +1
              </button>
              <button
                type="button"
                className="paint-btn"
                onClick={() =>
                  onDispatch((curr) =>
                    manualAdjustStatNote(curr, {
                      actor,
                      owner: targetOwner,
                      illustInstanceId: activeIllust.instanceId,
                      kind: 'atk',
                      delta: -1,
                    })
                  )
                }
              >
                ⚔ 攻撃 -1
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                type="button"
                className="paint-btn paint-btn--primary"
                onClick={() =>
                  onDispatch((curr) =>
                    manualAdjustStatNote(curr, {
                      actor,
                      owner: targetOwner,
                      illustInstanceId: activeIllust.instanceId,
                      kind: 'def',
                      delta: 1,
                    })
                  )
                }
              >
                🛡 防御 +1
              </button>
              <button
                type="button"
                className="paint-btn"
                onClick={() =>
                  onDispatch((curr) =>
                    manualAdjustStatNote(curr, {
                      actor,
                      owner: targetOwner,
                      illustInstanceId: activeIllust.instanceId,
                      kind: 'def',
                      delta: -1,
                    })
                  )
                }
              >
                🛡 防御 -1
              </button>
            </div>
            <button
              type="button"
              className="paint-btn paint-btn--danger"
              onClick={() =>
                onDispatch((curr) =>
                  manualRemoveCanvasIllustration(curr, {
                    actor,
                    owner: targetOwner,
                    illustInstanceId: activeIllust.instanceId,
                  })
                )
              }
            >
              🗑 イラストをゴミ箱へ送る
            </button>
          </div>
        )}

        {tab === 'stickers' && activeIllust && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {ALL_STICKER_IDS.map((sid: StickerId) => {
              const def = STICKER_DEFINITIONS[sid];
              const attached = activeIllust.stickers.includes(sid);
              return (
                <button
                  key={sid}
                  type="button"
                  className={`paint-btn ${attached ? 'paint-btn--primary' : ''}`}
                  style={{ fontSize: 11, justifyContent: 'flex-start' }}
                  onClick={() =>
                    onDispatch((curr) =>
                      manualToggleSticker(curr, {
                        actor,
                        owner: targetOwner,
                        illustInstanceId: activeIllust.instanceId,
                        stickerId: sid,
                      })
                    )
                  }
                >
                  {attached ? '✓ ' : '+ '}
                  {def.name}
                </button>
              );
            })}
          </div>
        )}

        {tab === 'zones' && (
          <div style={{ display: 'grid', gap: 10, fontSize: 12 }}>
            <div>
              <strong style={{ color: '#94a3b8' }}>ゴミ箱 → 手札へ回収</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {targetPlayer.garbageCards.length === 0 ? (
                  <span style={{ color: '#64748b' }}>なし</span>
                ) : (
                  targetPlayer.garbageCards.map((c) => (
                    <button
                      key={c.instanceId}
                      type="button"
                      className="paint-btn"
                      style={{ fontSize: 11 }}
                      onClick={() =>
                        onDispatch((curr) =>
                          manualMoveCard(curr, {
                            actor,
                            owner: targetOwner,
                            from: 'garbageCards',
                            to: 'hand',
                            cardInstanceId: c.instanceId,
                          })
                        )
                      }
                    >
                      {cardMap[c.cardId]?.name ?? c.cardId} → 手札
                    </button>
                  ))
                )}
              </div>
            </div>
            <div>
              <strong style={{ color: '#94a3b8' }}>手札 → ゴミ箱へ送る</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {targetPlayer.hand.map((c) => (
                  <button
                    key={c.instanceId}
                    type="button"
                    className="paint-btn"
                    style={{ fontSize: 11 }}
                    onClick={() =>
                      onDispatch((curr) =>
                        manualMoveCard(curr, {
                          actor,
                          owner: targetOwner,
                          from: 'hand',
                          to: 'garbageCards',
                          cardInstanceId: c.instanceId,
                        })
                      )
                    }
                  >
                    {cardMap[c.cardId]?.name ?? c.cardId} → ゴミ箱
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'paints' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <button
              type="button"
              className="paint-btn paint-btn--gold"
              onClick={() =>
                onDispatch((curr) => manualCreateToken(curr, actor, targetOwner))
              }
            >
              ＋ トークン絵具をパレットへ生成
            </button>
            <div>
              <strong style={{ fontSize: 11, color: '#94a3b8' }}>
                パレット絵具（タップで表裏切替）
              </strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {targetPlayer.palette.map((pt) => (
                  <button
                    key={pt.instanceId}
                    type="button"
                    className="paint-btn"
                    style={{ fontSize: 11 }}
                    onClick={() =>
                      onDispatch((curr) =>
                        manualFlipPalettePaint(curr, {
                          actor,
                          owner: targetOwner,
                          paintInstanceId: pt.instanceId,
                        })
                      )
                    }
                  >
                    {pt.isToken ? 'トークン' : `${pt.color}:${pt.baseCapacity}`}(
                    {pt.faceUp ? '表' : '裏'})
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
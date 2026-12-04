import React, { useMemo, useState } from 'react';
import { getFirebaseProjectLabel, isFirebaseConfigured } from '../lib/firebase';
import type { CardDefinition, DeckList, GameFormat } from '../types/paint';
import { FORMAT_RULES, validateDeckAndLife } from '../utils/deckValidation';
import type { UseMatchRoomReturn } from '../hooks/useMatchRoom';

interface OnlineLobbyProps {
  matchRoom: UseMatchRoomReturn;
  selectedDeck: DeckList | null;
  cardMap: Record<string, CardDefinition>;
  onBack?: () => void;
}

export const OnlineLobby: React.FC<OnlineLobbyProps> = ({
  matchRoom,
  selectedDeck,
  cardMap,
  onBack,
}) => {
  const [passphrase, setPassphrase] = useState('');
  const [playerName, setPlayerName] = useState('イラストレーター');
  const [format, setFormat] = useState<GameFormat>(
    selectedDeck?.format ?? 'sketch'
  );
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const validation = useMemo(
    () => (selectedDeck ? validateDeckAndLife(selectedDeck, cardMap) : null),
    [selectedDeck, cardMap]
  );

  const fbReady = isFirebaseConfigured();
  const canEnter =
    fbReady &&
    Boolean(selectedDeck) &&
    Boolean(validation?.valid) &&
    selectedDeck?.format === format &&
    passphrase.trim().length > 0 &&
    !matchRoom.isSyncing;

  const { room, roomKey, mySeat } = matchRoom;

  const handleCopyPassphrase = async () => {
    if (!passphrase.trim()) return;
    try {
      await navigator.clipboard.writeText(passphrase.trim());
      setCopyFeedback('合言葉をコピーしました');
      setTimeout(() => setCopyFeedback(null), 2000);
    } catch {
      setCopyFeedback('コピーに失敗しました');
    }
  };

  return (
    <div className="dcg-page-shell">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>
            ONLINE ARENA
          </h2>
          <span style={{ fontSize: 10, color: '#94a3b8' }}>
            接続先: {getFirebaseProjectLabel()}
          </span>
        </div>
        {onBack && (
          <button
            type="button"
            className="paint-btn paint-btn--ghost"
            onClick={onBack}
          >
            ← 戻る
          </button>
        )}
      </div>

      {!fbReady && (
        <div
          style={{
            padding: 10,
            borderRadius: 10,
            background: 'rgba(244, 63, 94, 0.22)',
            border: '1px solid rgba(251, 113, 133, 0.45)',
            color: '#fecdd3',
            fontSize: 11.5,
          }}
        >
          ⚠ `.env.local` の Firebase 設定が読み込まれていません。サーバーを再起動してください。
        </div>
      )}

      {/* デッキ検証ステータス */}
      <div
        className="dcg-glass-card"
        style={{
          borderColor: validation?.valid
            ? 'rgba(16, 185, 129, 0.45)'
            : 'rgba(244, 63, 94, 0.45)',
          fontSize: 12,
        }}
      >
        {selectedDeck ? (
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 6,
              }}
            >
              <strong>{selectedDeck.name}</strong>
              <span
                className={`paint-badge ${
                  validation?.valid ? 'paint-badge--online' : 'paint-badge--offline'
                }`}
              >
                {validation?.valid ? 'DECK OK' : 'INVALID'}
              </span>
            </div>
            <div style={{ color: '#94a3b8', fontSize: 11 }}>
              {FORMAT_RULES[selectedDeck.format].labelJa} ・ デッキ{' '}
              {validation?.deckCount}/{validation?.requiredDeckCount}枚 ・ ライフ容量{' '}
              {validation?.lifeBuildCapacity}/{validation?.requiredLifeCapacity}
            </div>
            {selectedDeck.format !== format && (
              <div style={{ color: '#fde047', fontSize: 11, marginTop: 4 }}>
                ⚠ デッキ形式（{FORMAT_RULES[selectedDeck.format].labelJa}）と下のレギュレーション選択を合わせてください。
              </div>
            )}
            {validation && !validation.valid && (
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: '#fda4af' }}>
                {validation.errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <span style={{ color: '#fda4af' }}>
            先にデッキビルダーで使用するデッキを選択してください。
          </span>
        )}
      </div>

      {!room ? (
        <div className="dcg-glass-card" style={{ display: 'grid', gap: 12 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
            プレイヤー名
            <input
              type="text"
              className="paint-input"
              style={{ marginTop: 5 }}
              value={playerName}
              maxLength={16}
              onChange={(e) => setPlayerName(e.target.value)}
            />
          </label>

          <label style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
            レギュレーション
            <select
              className="paint-select"
              style={{ marginTop: 5 }}
              value={format}
              onChange={(e) => setFormat(e.target.value as GameFormat)}
            >
              <option value="sketch">スケッチルール（20枚 / ライフ30）</option>
              <option value="dessin">デッサンルール（40枚 / ライフ60）</option>
            </select>
          </label>

          <label style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
            合言葉（2人で同じ言葉を入力）
            <input
              type="text"
              className="paint-input"
              style={{ marginTop: 5 }}
              placeholder="例: paint123"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
            />
          </label>

          <button
            type="button"
            className="paint-btn paint-btn--primary"
            style={{ padding: 13, fontSize: 14 }}
            disabled={!canEnter}
            onClick={() =>
              selectedDeck &&
              matchRoom.createOrJoinRoom({
                passphrase,
                playerName,
                format,
                deck: selectedDeck,
                mode: 'auto',
              })
            }
          >
            {matchRoom.isSyncing
              ? '接続中...'
              : '⚔️ 合言葉で入室（自動作成 / 参加）'}
          </button>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className="paint-btn paint-btn--ghost"
              style={{ fontSize: 11 }}
              disabled={!canEnter}
              onClick={() =>
                selectedDeck &&
                matchRoom.createOrJoinRoom({
                  passphrase,
                  playerName,
                  format,
                  deck: selectedDeck,
                  mode: 'create',
                })
              }
            >
              新規ルーム作成のみ
            </button>
            <button
              type="button"
              className="paint-btn paint-btn--ghost"
              style={{ fontSize: 11 }}
              disabled={!canEnter}
              onClick={() =>
                selectedDeck &&
                matchRoom.createOrJoinRoom({
                  passphrase,
                  playerName,
                  format,
                  deck: selectedDeck,
                  mode: 'join',
                })
              }
            >
              既存ルーム参加のみ
            </button>
          </div>
        </div>
      ) : (
        <div className="dcg-glass-card" style={{ display: 'grid', gap: 12 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <strong>MATCH ROOM ({mySeat?.toUpperCase()})</strong>
              {roomKey && (
                <div style={{ fontSize: 10, color: '#94a3b8' }}>
                  部屋コード: {roomKey.slice(-8)}
                </div>
              )}
            </div>
            <button
              type="button"
              className="paint-btn paint-btn--ghost"
              style={{ padding: '4px 10px', fontSize: 11 }}
              onClick={handleCopyPassphrase}
            >
              📋 合言葉をコピー
            </button>
          </div>
          {copyFeedback && (
            <span style={{ fontSize: 11, color: '#34d399', fontWeight: 700 }}>
              {copyFeedback}
            </span>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div
              style={{
                padding: 10,
                borderRadius: 12,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 10, color: '#7dd3fc', fontWeight: 800 }}>
                PLAYER 1
              </div>
              <div style={{ fontSize: 13, fontWeight: 900, margin: '4px 0' }}>
                {room.players.p1?.name ?? '空き'}
              </div>
              <span
                className={`paint-badge ${
                  room.players.p1?.online
                    ? 'paint-badge--online'
                    : 'paint-badge--offline'
                }`}
              >
                {room.players.p1?.online ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>

            <strong style={{ fontSize: 16, color: '#fbbf24' }}>VS</strong>

            <div
              style={{
                padding: 10,
                borderRadius: 12,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(244, 63, 94, 0.35)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 10, color: '#fda4af', fontWeight: 800 }}>
                PLAYER 2
              </div>
              <div style={{ fontSize: 13, fontWeight: 900, margin: '4px 0' }}>
                {room.players.p2?.name ?? '待機中...'}
              </div>
              <span
                className={`paint-badge ${
                  room.players.p2?.online
                    ? 'paint-badge--online'
                    : 'paint-badge--wait'
                }`}
              >
                {room.players.p2
                  ? room.players.p2.online
                    ? 'ONLINE'
                    : 'OFFLINE'
                  : 'WAITING'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="paint-btn paint-btn--gold"
              style={{ flex: 2 }}
              disabled={
                !room.players.p1 || !room.players.p2 || matchRoom.isSyncing
              }
              onClick={() => matchRoom.startMatchIfReady()}
            >
              ⚔️ デュエル開始
            </button>
            <button
              type="button"
              className="paint-btn paint-btn--danger"
              onClick={() => matchRoom.leaveRoom()}
            >
              退出
            </button>
          </div>
        </div>
      )}

      {matchRoom.error && (
        <div
          style={{
            padding: 10,
            borderRadius: 10,
            background: 'rgba(244, 63, 94, 0.2)',
            border: '1px solid rgba(251, 113, 133, 0.4)',
            color: '#fecdd3',
            fontSize: 12,
          }}
        >
          ⚠ {matchRoom.error}
        </div>
      )}
    </div>
  );
};
import React from 'react';
import type { UseMatchRoomReturn } from '../hooks/useMatchRoom';
import type { CardDefinition } from '../types/paint';
import { getOpponentId } from '../engine/gameEngine';
import { SoloBoard } from './SoloBoard';

interface OnlineBoardProps {
  matchRoom: UseMatchRoomReturn;
  cardMap: Record<string, CardDefinition>;
  onReturnHome?: () => void;
}

export const OnlineBoard: React.FC<OnlineBoardProps> = ({
  matchRoom,
  cardMap,
  onReturnHome,
}) => {
  const {
    room,
    mySeat,
    isConnected,
    isSyncing,
    error,
    clearError,
    dispatchGameAction,
    resignMatch,
    leaveRoom,
  } = matchRoom;

  if (!room || !room.gameState || !mySeat) {
    return (
      <div className="dcg-page-shell" style={{ justifyContent: 'center' }}>
        <div className="dcg-glass-card" style={{ textAlign: 'center' }}>
          オンライン対戦データを同期中...
        </div>
      </div>
    );
  }

  const oppSeat = getOpponentId(mySeat);
  const oppOnline = Boolean(room.players[oppSeat]?.online);

  const bannerNode = error ? (
    <div className="paint-banner paint-banner--error" role="alert">
      <span>同期エラー / 競合: {error}</span>
      <button
        type="button"
        className="paint-btn paint-btn--ghost"
        style={{ padding: '2px 8px', fontSize: 10 }}
        onClick={clearError}
      >
        閉じる
      </button>
    </div>
  ) : !isConnected ? (
    <div className="paint-banner paint-banner--warn" role="status">
      <span>ネットワーク接続が切断されました。再接続を待機しています...</span>
    </div>
  ) : !oppOnline ? (
    <div className="paint-banner paint-banner--warn" role="status">
      <span>対戦相手の接続が切断されました。復帰をお待ちください。</span>
    </div>
  ) : null;

  return (
    <SoloBoard
      cardMap={cardMap}
      externalState={room.gameState}
      onExternalDispatch={dispatchGameAction}
      fixedPerspective={mySeat}
      maskOpponentPrivateZones
      topBanner={bannerNode}
      exitLabel="ロビーへ戻る"
      onExitMatch={() => {
        void leaveRoom();
      }}
      secondaryExitLabel={onReturnHome ? 'ホームへ戻る' : undefined}
      onSecondaryExit={
        onReturnHome
          ? () => {
              void leaveRoom().finally(() => onReturnHome());
            }
          : undefined
      }
      headerExtra={
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span
            className={`paint-badge ${
              isConnected && oppOnline
                ? 'paint-badge--online'
                : 'paint-badge--offline'
            }`}
          >
            {isSyncing
              ? 'SYNC...'
              : !isConnected
                ? 'OFFLINE'
                : !oppOnline
                  ? '相手切断'
                  : 'ONLINE'}
          </span>
          <button
            type="button"
            className="paint-btn paint-btn--danger"
            style={{ padding: '3px 7px', fontSize: 10 }}
            onClick={() => {
              if (window.confirm('投了してロビーへ戻りますか？')) {
                void resignMatch().then(() => leaveRoom());
              }
            }}
          >
            投了
          </button>
        </div>
      }
    />
  );
};
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onDisconnect,
  onValue,
  ref,
  runTransaction,
  serverTimestamp,
  update,
} from 'firebase/database';
import {
  db,
  ensureAnonymousAuth,
  hashPassphraseToRoomKey,
} from '../lib/firebase';
import type {
  DeckList,
  EngineActionResult,
  GameFormat,
  GameState,
  MatchRoomRecord,
  PlayerId,
} from '../types/paint';
import { createInitialGameState, getOpponentId } from '../engine/gameEngine';
import {
  hydrateGameState,
  hydrateMatchRoom,
  sanitizeForRtdb,
} from '../utils/rtdbHydration';

export interface UseMatchRoomReturn {
  uid: string | null;
  roomKey: string | null;
  room: MatchRoomRecord | null;
  mySeat: PlayerId | null;
  isConnected: boolean;
  isSyncing: boolean;
  error: string | null;
  createOrJoinRoom: (params: {
    passphrase: string;
    playerName: string;
    format: GameFormat;
    deck: DeckList;
    mode: 'auto' | 'create' | 'join';
  }) => Promise<boolean>;
  startMatchIfReady: () => Promise<boolean>;
  dispatchGameAction: (
    reducer: (current: GameState) => EngineActionResult
  ) => Promise<boolean>;
  resignMatch: () => Promise<void>;
  leaveRoom: () => Promise<void>;
  clearError: () => void;
}

export function useMatchRoom(): UseMatchRoomReturn {
  const [uid, setUid] = useState<string | null>(null);
  const [roomKey, setRoomKey] = useState<string | null>(null);
  const [room, setRoom] = useState<MatchRoomRecord | null>(null);
  const [mySeat, setMySeat] = useState<PlayerId | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const seatRef = useRef<PlayerId | null>(null);
  seatRef.current = mySeat;

  // 1) ルームのリアルタイム購読
  useEffect(() => {
    if (!db || !roomKey) return undefined;
    const roomRef = ref(db, `rooms/${roomKey}`);
    const unsub = onValue(
      roomRef,
      (snap) => {
        const hydrated = hydrateMatchRoom(snap.val());
        setRoom(hydrated);
        if (hydrated && uid) {
          if (hydrated.players.p1?.uid === uid) setMySeat('p1');
          else if (hydrated.players.p2?.uid === uid) setMySeat('p2');
        }
      },
      (err) => {
        setError(`同期エラー: ${err.message}`);
      }
    );
    return () => unsub();
  }, [roomKey, uid]);

  // 2) .info/connected 監視
  useEffect(() => {
    if (!db || !roomKey || !mySeat) return undefined;
    const connectedRef = ref(db, '.info/connected');
    const unsub = onValue(connectedRef, (snap) => {
      setIsConnected(snap.val() === true);
    });
    return () => unsub();
  }, [roomKey, mySeat]);

  // 3) 動的 onDisconnect 制御：相手が不在/オフラインなら切断時にルームごと削除する
  const otherSeat = mySeat ? getOpponentId(mySeat) : null;
  const otherOnline = Boolean(otherSeat && room?.players[otherSeat]?.online);

  useEffect(() => {
    if (!db || !roomKey || !mySeat || !isConnected) return undefined;
    const roomRef = ref(db, `rooms/${roomKey}`);
    const presenceRef = ref(db, `rooms/${roomKey}/players/${mySeat}`);

    let cancelled = false;
    (async () => {
      try {
        if (!otherOnline) {
          // 自分が最後のオンライン参加者：切断したらルームを完全削除
          await onDisconnect(presenceRef).cancel();
          if (cancelled) return;
          await onDisconnect(roomRef).remove();
        } else {
          // 相手もオンライン：自分が切断しても相手が残るため online:false のみ更新
          await onDisconnect(roomRef).cancel();
          if (cancelled) return;
          await onDisconnect(presenceRef).update({
            online: false,
            lastChanged: serverTimestamp(),
          });
        }
        if (!cancelled) {
          await update(presenceRef, {
            online: true,
            lastChanged: serverTimestamp(),
          });
        }
      } catch (err) {
        console.warn('[Presence] onDisconnect 切替に失敗しました:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [roomKey, mySeat, isConnected, otherOnline]);

  const createOrJoinRoom: UseMatchRoomReturn['createOrJoinRoom'] = useCallback(
    async ({ passphrase, playerName, format, deck, mode }) => {
      if (!db) {
        setError('Firebaseが未設定のためオンライン機能を利用できません。');
        return false;
      }
      setError(null);
      setIsSyncing(true);
      try {
        const user = await ensureAnonymousAuth();
        setUid(user.uid);
        const key = await hashPassphraseToRoomKey(passphrase);
        const roomRef = ref(db, `rooms/${key}`);
        const cleanName = playerName.trim().slice(0, 16) || 'イラストレーター';
        let assignedSeat: PlayerId | null = null;
        let abortReason: string | null = null;

        const tx = await runTransaction(
          roomRef,
          (currentRaw) => {
            const now = Date.now();
            const existing = hydrateMatchRoom(currentRaw);
            const bothOffline =
              existing !== null &&
              !existing.players.p1?.online &&
              !existing.players.p2?.online;

            // 新規作成、または終了済み／全員オフラインの残骸ルームをクリーンに再利用
            if (currentRaw === null || !existing || existing.status === 'finished' || bothOffline) {
              if (mode === 'join' && (currentRaw === null || bothOffline)) {
                abortReason = 'その合言葉の有効なルームはまだ作成されていません。';
                return undefined;
              }
              assignedSeat = 'p1';
              const newRoom: MatchRoomRecord = {
                roomKey: key,
                passphraseHint: passphrase.trim().slice(0, 2) + '***',
                format,
                status: 'waiting',
                createdAt: now,
                updatedAt: now,
                players: {
                  p1: {
                    uid: user.uid,
                    name: cleanName,
                    online: true,
                    ready: true,
                    lastChanged: now,
                    deck,
                  },
                },
                gameState: null,
              };
              return sanitizeForRtdb(newRoom);
            }

            if (existing.players.p1?.uid === user.uid) {
              assignedSeat = 'p1';
              existing.players.p1.name = cleanName;
              existing.players.p1.deck = deck;
              existing.players.p1.online = true;
              existing.players.p1.lastChanged = now;
              existing.updatedAt = now;
              return sanitizeForRtdb(existing);
            }
            if (existing.players.p2?.uid === user.uid) {
              assignedSeat = 'p2';
              existing.players.p2.name = cleanName;
              existing.players.p2.deck = deck;
              existing.players.p2.online = true;
              existing.players.p2.lastChanged = now;
              existing.updatedAt = now;
              return sanitizeForRtdb(existing);
            }

            if (mode === 'create') {
              abortReason =
                'その合言葉のルームはすでに存在します。「合言葉で入室」を押してください。';
              return undefined;
            }

            if (existing.players.p2) {
              abortReason = 'このルームはすでに2人満員です。別の合言葉をお試しください。';
              return undefined;
            }

            if (existing.format !== format) {
              abortReason = `ルームのレギュレーション（${
                existing.format === 'sketch' ? 'スケッチ' : 'デッサン'
              }）とデッキ形式が一致しません。`;
              return undefined;
            }

            assignedSeat = 'p2';
            existing.players.p2 = {
              uid: user.uid,
              name: cleanName,
              online: true,
              ready: true,
              lastChanged: now,
              deck,
            };
            existing.updatedAt = now;
            return sanitizeForRtdb(existing);
          },
          { applyLocally: false }
        );

        if (!tx.committed || !assignedSeat) {
          setError(
            abortReason ?? 'ルーム入室に失敗しました。もう一度お試しください。'
          );
          return false;
        }

        const committedRoom = hydrateMatchRoom(tx.snapshot.val());
        if (committedRoom) {
          setRoom(committedRoom);
        }
        setRoomKey(key);
        setMySeat(assignedSeat);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'ルーム接続エラー');
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  const startMatchIfReady = useCallback(async () => {
    if (!db || !roomKey) return false;
    setError(null);
    setIsSyncing(true);
    try {
      const roomRef = ref(db, `rooms/${roomKey}`);
      const tx = await runTransaction(
        roomRef,
        (currentRaw) => {
          const existing = hydrateMatchRoom(currentRaw);
          if (!existing) return undefined;
          if (existing.gameState && existing.status === 'playing') {
            return undefined;
          }
          const p1Deck = existing.players.p1?.deck;
          const p2Deck = existing.players.p2?.deck;
          if (!p1Deck || !p2Deck) return undefined;

          existing.gameState = createInitialGameState({
            format: existing.format,
            p1Deck,
            p2Deck,
          });
          existing.status = 'playing';
          existing.updatedAt = Date.now();
          return sanitizeForRtdb(existing);
        },
        { applyLocally: false }
      );
      const committedRoom = hydrateMatchRoom(tx.snapshot.val());
      if (committedRoom) {
        setRoom(committedRoom);
      }
      return tx.committed;
    } catch (err) {
      setError(err instanceof Error ? err.message : '対戦開始エラー');
      return false;
    } finally {
      setIsSyncing(false);
    }
  }, [roomKey]);

  const dispatchGameAction = useCallback(
    async (reducer: (current: GameState) => EngineActionResult) => {
      if (!db || !roomKey) {
        setError('ルームに接続されていません。');
        return false;
      }
      setError(null);
      setIsSyncing(true);
      let rejectionMessage: string | null = null;

      try {
        const gameStateRef = ref(db, `rooms/${roomKey}/gameState`);
        const tx = await runTransaction(
          gameStateRef,
          (currentRaw) => {
            if (currentRaw === null) {
              rejectionMessage = '対戦状態が初期化されていません。';
              return undefined;
            }
            const hydrated = hydrateGameState(currentRaw);
            const result = reducer(hydrated);
            if (!result.ok) {
              rejectionMessage = result.error ?? '操作を実行できませんでした。';
              return undefined;
            }
            return sanitizeForRtdb(result.state);
          },
          { applyLocally: false }
        );

        if (!tx.committed) {
          setError(
            rejectionMessage ??
              '他プレイヤーの操作と競合しました。最新盤面を確認してください。'
          );
          return false;
        }
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : '操作同期エラー');
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    [roomKey]
  );

  const resignMatch = useCallback(async () => {
    const seat = seatRef.current;
    if (!seat) return;
    await dispatchGameAction((curr) => {
      if (curr.winner) {
        return { ok: false, state: curr, error: 'すでに終了しています。' };
      }
      const winner = getOpponentId(seat);
      return {
        ok: true,
        state: {
          ...curr,
          stateVersion: curr.stateVersion + 1,
          winner,
          winReason: 'resign',
          log: [
            ...curr.log,
            {
              id: `resign_${Date.now()}`,
              turnNumber: curr.turnNumber,
              actor: seat,
              message: `${seat.toUpperCase()}が投了しました。${winner.toUpperCase()}の勝利です。`,
              timestamp: Date.now(),
            },
          ],
        },
      };
    });
  }, [dispatchGameAction]);

  /**
   * 退出処理：先に onDisconnect を解除し、誰も残らない場合はルーム自体を RTDB から完全削除する
   */
  const leaveRoom = useCallback(async () => {
    if (db && roomKey && mySeat) {
      const roomRef = ref(db, `rooms/${roomKey}`);
      const presenceRef = ref(db, `rooms/${roomKey}/players/${mySeat}`);
      try {
        await onDisconnect(roomRef).cancel();
        await onDisconnect(presenceRef).cancel();

        await runTransaction(
          roomRef,
          (currentRaw) => {
            if (currentRaw === null) return null;
            const existing = hydrateMatchRoom(currentRaw);
            if (!existing) return null;

            const oppSeat = getOpponentId(mySeat);
            const oppOnline = Boolean(existing.players[oppSeat]?.online);

            // 相手もすでにオフライン／不在ならルームを丸ごと削除
            if (!oppOnline) {
              return null;
            }

            if (existing.status === 'waiting') {
              delete existing.players[mySeat];
            } else if (existing.players[mySeat]) {
              existing.players[mySeat].online = false;
              existing.players[mySeat].lastChanged = Date.now();
            }
            existing.updatedAt = Date.now();
            return sanitizeForRtdb(existing);
          },
          { applyLocally: false }
        );
      } catch (err) {
        console.warn('[LeaveRoom] 退出クリーンアップ時にエラー:', err);
      }
    }
    setRoomKey(null);
    setRoom(null);
    setMySeat(null);
    setError(null);
  }, [roomKey, mySeat]);

  return {
    uid,
    roomKey,
    room,
    mySeat,
    isConnected,
    isSyncing,
    error,
    createOrJoinRoom,
    startMatchIfReady,
    dispatchGameAction,
    resignMatch,
    leaveRoom,
    clearError: () => setError(null),
  };
}
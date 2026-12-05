import type {
  CanvasIllustration,
  GameState,
  MatchRoomRecord,
  PlayerState,
} from '../types/paint';

/**
 * Firebase RTDB から返却された欠損(null/undefined)・配列・スパースオブジェクト({"0":...})
 * を安全に密配列へ復元する。
 */
export function normalizeRtdbArray<T>(raw: unknown): T[] {
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is T => item != null);
  }
  if (typeof raw === 'object') {
    const entries = Object.entries(raw as Record<string, unknown>).sort(
      ([ka], [kb]) => {
        const na = Number(ka);
        const nb = Number(kb);
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        return ka.localeCompare(kb);
      }
    );
    return entries
      .map(([, v]) => v)
      .filter((item): item is T => item != null);
  }
  return [];
}

/**
 * RTDB 書き込み前に undefined を完全に除去する（RTDB は undefined を拒否するため）。
 */
export function sanitizeForRtdb<T>(value: T): T {
  if (value === undefined) return null as unknown as T;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => sanitizeForRtdb(v)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = sanitizeForRtdb(v);
  }
  return out as T;
}

function hydrateIllustration(
  raw: Partial<CanvasIllustration>
): CanvasIllustration {
  const hasAttacked = Boolean(raw.hasAttackedThisTurn);
  return {
    instanceId: raw.instanceId ?? '',
    cardId: raw.cardId ?? '',
    subtype: raw.subtype ?? 'normal',
    attachedPaints: normalizeRtdbArray(raw.attachedPaints),
    attachedKakitasu: normalizeRtdbArray(raw.attachedKakitasu),
    notes: normalizeRtdbArray(raw.notes),
    stickers: normalizeRtdbArray(raw.stickers),
    hasAttackedThisTurn: hasAttacked,
    attacksUsedThisTurn:
      typeof raw.attacksUsedThisTurn === 'number'
        ? raw.attacksUsedThisTurn
        : hasAttacked
          ? 1
          : 0,
    attackedTargetIdsThisTurn: normalizeRtdbArray(
      raw.attackedTargetIdsThisTurn
    ),
    activatedEffectIdsThisTurn: normalizeRtdbArray(
      raw.activatedEffectIdsThisTurn
    ),
    effectNegated: Boolean(raw.effectNegated),
    drawnTurn: raw.drawnTurn ?? 1,
  };
}

function hydratePlayer(raw?: Partial<PlayerState> | null): PlayerState {
  const p = raw ?? {};
  return {
    storage: normalizeRtdbArray(p.storage),
    hand: normalizeRtdbArray(p.hand),
    life: normalizeRtdbArray(p.life),
    palette: normalizeRtdbArray(p.palette),
    canvas: normalizeRtdbArray<Partial<CanvasIllustration>>(p.canvas).map(
      hydrateIllustration
    ),
    garbageCards: normalizeRtdbArray(p.garbageCards),
    garbagePaints: normalizeRtdbArray(p.garbagePaints),
    hasChargedLifeThisTurn: Boolean(p.hasChargedLifeThisTurn),
    lifeChargeStepDone: Boolean(
      p.lifeChargeStepDone ?? p.hasChargedLifeThisTurn
    ),
    hasUsedItemThisTurn: Boolean(p.hasUsedItemThisTurn),
  };
}

export function hydrateGameState(raw: unknown): GameState {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<GameState>;
  return {
    schemaVersion: obj.schemaVersion ?? 2,
    stateVersion: obj.stateVersion ?? 1,
    format: obj.format ?? 'sketch',
    turnNumber: obj.turnNumber ?? 1,
    firstPlayer: obj.firstPlayer ?? 'p1',
    activePlayer: obj.activePlayer ?? 'p1',
    winner: obj.winner ?? null,
    winReason: obj.winReason ?? null,
    players: {
      p1: hydratePlayer(obj.players?.p1),
      p2: hydratePlayer(obj.players?.p2),
    },
    pendingPrompt: obj.pendingPrompt ?? null,
    promptQueue: normalizeRtdbArray(obj.promptQueue),
    activeModifiers: normalizeRtdbArray(obj.activeModifiers),
    lastAction: obj.lastAction ?? null,
    log: normalizeRtdbArray(obj.log),
  };
}

export function hydrateMatchRoom(raw: unknown): MatchRoomRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<MatchRoomRecord>;
  return {
    roomKey: obj.roomKey ?? '',
    passphraseHint: obj.passphraseHint ?? '',
    format: obj.format ?? 'sketch',
    status: obj.status ?? 'waiting',
    createdAt: obj.createdAt ?? Date.now(),
    updatedAt: obj.updatedAt ?? Date.now(),
    players: {
      p1: obj.players?.p1,
      p2: obj.players?.p2,
    },
    gameState: obj.gameState ? hydrateGameState(obj.gameState) : null,
  };
}
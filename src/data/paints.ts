import type {
  ColoredPaintColor,
  PaintCapacity,
  PaintColor,
  PaintInstance,
  PaintMaster,
} from '../types/paint';

export const BASE_PAINT_COLORS: readonly PaintColor[] = [
  'white',
  'red',
  'yellow',
  'green',
  'cyan',
  'blue',
  'magenta',
  'dark',
] as const;

export const COLORED_PAINT_COLORS: readonly ColoredPaintColor[] = [
  'red',
  'yellow',
  'green',
  'cyan',
  'blue',
  'magenta',
] as const;

export interface PaintColorMeta {
  color: PaintColor | 'token';
  labelJa: string;
  shortJa: string;
  bgHex: string;
  textHex: string;
  borderHex: string;
}

export const PAINT_COLOR_META: Record<PaintColor | 'token', PaintColorMeta> = {
  white: {
    color: 'white',
    labelJa: '白の絵具',
    shortJa: '白',
    bgHex: '#F8FAFC',
    textHex: '#0F172A',
    borderHex: '#94A3B8',
  },
  red: {
    color: 'red',
    labelJa: '赤の絵具',
    shortJa: '赤',
    bgHex: '#DC2626',
    textHex: '#FFFFFF',
    borderHex: '#991B1B',
  },
  yellow: {
    color: 'yellow',
    labelJa: '黄の絵具',
    shortJa: '黄',
    bgHex: '#FACC15',
    textHex: '#1E293B',
    borderHex: '#CA8A04',
  },
  green: {
    color: 'green',
    labelJa: '緑の絵具',
    shortJa: '緑',
    bgHex: '#16A34A',
    textHex: '#FFFFFF',
    borderHex: '#166534',
  },
  cyan: {
    color: 'cyan',
    labelJa: '水色の絵具',
    shortJa: '水',
    bgHex: '#06B6D4',
    textHex: '#0F172A',
    borderHex: '#0E7490',
  },
  blue: {
    color: 'blue',
    labelJa: '青の絵具',
    shortJa: '青',
    bgHex: '#2563EB',
    textHex: '#FFFFFF',
    borderHex: '#1E40AF',
  },
  magenta: {
    color: 'magenta',
    labelJa: '紫（マゼンタ）の絵具',
    shortJa: '紫',
    bgHex: '#C026D3',
    textHex: '#FFFFFF',
    borderHex: '#86198F',
  },
  dark: {
    color: 'dark',
    labelJa: '黒の絵具',
    shortJa: '黒',
    bgHex: '#1E293B',
    textHex: '#F8FAFC',
    borderHex: '#020617',
  },
  token: {
    color: 'token',
    labelJa: 'トークン絵具',
    shortJa: 'ト',
    bgHex: '#E2E8F0',
    textHex: '#334155',
    borderHex: '#64748B',
  },
};

/**
 * ライフ束構築時の容量計算（黒絵具のみ基本容量の2倍としてカウント）
 */
export function getLifeBuildCost(
  color: PaintColor,
  baseCapacity: PaintCapacity
): number {
  return color === 'dark' ? baseCapacity * 2 : baseCapacity;
}

const CAPACITIES: readonly PaintCapacity[] = [1, 2, 3];

/** 8色 × 容量1〜3 ＝ 全24種の絵具マスター */
export const PAINT_MASTERS: PaintMaster[] = BASE_PAINT_COLORS.flatMap((color) =>
  CAPACITIES.map((baseCapacity) => ({
    id: `paint_${color}_${baseCapacity}`,
    color,
    name: `${PAINT_COLOR_META[color].labelJa}（容量${baseCapacity}）`,
    baseCapacity,
    buildCapacity: getLifeBuildCost(color, baseCapacity),
  }))
);

export const PAINT_MASTER_MAP: Record<string, PaintMaster> = Object.fromEntries(
  PAINT_MASTERS.map((m) => [m.id, m])
);

let localPaintUidCounter = 0;

function nextPaintInstanceId(prefix: string): string {
  localPaintUidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${localPaintUidCounter.toString(36)}`;
}

/** 絵具マスターIDから対戦用 PaintInstance を生成 */
export function createPaintInstance(
  paintId: string,
  faceUp = false,
  instanceId?: string
): PaintInstance {
  const master = PAINT_MASTER_MAP[paintId];
  if (!master) {
    throw new Error(`未知の絵具マスターIDです: ${paintId}`);
  }
  return {
    instanceId: instanceId ?? nextPaintInstanceId('pt'),
    paintId: master.id,
    color: master.color,
    baseCapacity: master.baseCapacity,
    isToken: false,
    faceUp,
    sealed: false,
  };
}

/** トークン絵具（容量1・表向き・白扱いだが白指定対象外）を生成 */
export function createTokenPaint(instanceId?: string): PaintInstance {
  return {
    instanceId: instanceId ?? nextPaintInstanceId('tok'),
    paintId: 'paint_token_1',
    color: 'token',
    baseCapacity: 1,
    isToken: true,
    faceUp: true,
    sealed: false,
  };
}
import type {
  CardDefinition,
  PaintColorOrToken,
  PaintInstance,
  PaintMaster,
  StickerId,
} from '../types/paint';

/**
 * 盤面・カード裏面アセット（最新Google Drive URL基準）
 */
export const BOARD_ASSET_IDS = {
  fieldBackground: '1QlyCMv7qRGvyISaPi9FIILTRHgaObbPV',
  cardBackDeck: '1KtzJGAb0qunatHgpeDcec_5A9Nc7cXSx',
  cardBackLife: '1KtzJGAb0qunatHgpeDcec_5A9Nc7cXSx',
  tokenPaintIcon: '1SXPa6ulXaP5eE3_eYGnETWZ_Avgks6Pq',
} as const;

/**
 * 絵具カード画像（全25種：8色×容量1〜3＋トークン）
 */
export const PAINT_ASSET_IDS: Record<string, string> = {
  paint_white_1: '1S-_yckmueS0yHogH-JP9_62MlPrRUuQt',
  paint_white_2: '10W2uOyhO9NdV88LdUUxUXsP4P33qZJyL',
  paint_white_3: '1iiTGlK_Zne8CFcI4l4MOFQTHmFuElaJl',
  paint_red_1: '1RenWvrWocS0OzRcXiFs_dpDmju4mkDM8',
  paint_red_2: '1zKQsfMjS6tJ17Yhy9ogJvbValxZmrNH6',
  paint_red_3: '1JjtLKgmY9Jp6VGzStNopPsi6HSUu3DvQ',
  paint_yellow_1: '1jRoy-2zaDu8b_S44mkm4VwjJm6u85gAA',
  paint_yellow_2: '1nAmmQBkUiWLq9bo-BZs_LYjOZ_Y452fC',
  paint_yellow_3: '1r2KQfhxrDZeBY14IzZXW2gmYfsGdjPh2',
  paint_green_1: '126PG840Kljw6QBMIKT-f5egZ2RDpPpHq',
  paint_green_2: '1Sf5mTx5wYO_itwsfFjcuxXo3Y-VL0s-c',
  paint_green_3: '1_k-6L7K0tY4x0lZOv_8oTaJIkEiKGh9E',
  paint_cyan_1: '1qNz0Y8tV96PeOtEnIJexxzG6evlYWU3m',
  paint_cyan_2: '1MGArRd56_qNtkpn9sjEVm0KU-InvdU3s',
  paint_cyan_3: '1DyXOEcjqlddzvcEcM76dwvx_B96fCMVQ',
  paint_blue_1: '1yFQeWZsDQjX779sSIS5KdDlugGVObZRc',
  paint_blue_2: '1A_No0iadqGmVboufyrmDMHbcivmJF180',
  paint_blue_3: '17ZHJiBmAXsdTF-Qqd28H2Y3rgM-94VBe',
  paint_magenta_1: '1NihInEkOfimAHeAVuXxtwC_S9BuYciRl',
  paint_magenta_2: '1HFHRcadCSAqYBsmmJQS4SncCkyZfiHkv',
  paint_magenta_3: '1Kp7Tijn2hQlbYsetsPLCIKdHZMuU7TKF',
  paint_dark_1: '1YPU64ZeujwNoZrDzsin7RfUDM_u8uiJ9',
  paint_dark_2: '1QMDcGQ4qMeHv4YDXXW6YcUrE8iVVcLCX',
  paint_dark_3: '1MhmX7CVWtoRM1u_8wUxiYGfUyOHK92iQ',
  paint_token_1: '1SXPa6ulXaP5eE3_eYGnETWZ_Avgks6Pq',
};

/**
 * シール画像（全7種：StickerId・日本語名の双方で解決可能）
 */
export const STICKER_ASSET_IDS: Record<string, string> = {
  magic: '1s5k03zyUefk9sOLV7BPb53DQVPKs8l_k',
  まほう: '1s5k03zyUefk9sOLV7BPb53DQVPKs8l_k',
  battle: '1biRK6M_WlHLfSReoaWgY_HSl6An35TjK',
  バトル: '1biRK6M_WlHLfSReoaWgY_HSl6An35TjK',
  forest: '1sbikq3yPGrt5nwsiJXi9L6-OXnUucaKt',
  はっぱ: '1sbikq3yPGrt5nwsiJXi9L6-OXnUucaKt',
  sticker_4: '1ICW1BRSD0JUJC5eyQC8AzmhwXimLvzg_',
  わっか: '1ICW1BRSD0JUJC5eyQC8AzmhwXimLvzg_',
  sticker_5: '116xiUw4Ipe9wKpwlWtSAKLDL7DGpsGsp',
  ドラゴン: '116xiUw4Ipe9wKpwlWtSAKLDL7DGpsGsp',
  sticker_6: '18oil9PH9VtdCUGE0DQxdTqN3DtzGMGd9',
  くも: '18oil9PH9VtdCUGE0DQxdTqN3DtzGMGd9',
  sticker_7: '12i6Uzu7flma2haFV2pTRUmcAu5KNL6h0',
  たましい: '12i6Uzu7flma2haFV2pTRUmcAu5KNL6h0',
};

export function extractDriveFileId(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('data:')
  ) {
    return null;
  }

  const patterns: RegExp[] = [
    /\/file\/d\/([a-zA-Z0-9_-]{20,})/,
    /[?&]id=([a-zA-Z0-9_-]{20,})/,
    /googleusercontent\.com\/d\/([a-zA-Z0-9_-]{20,})/,
    /^([a-zA-Z0-9_-]{25,})$/,
  ];

  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

export function getDriveImageUrls(fileId: string, width = 600): string[] {
  const safeWidth = Math.max(120, Math.min(2000, Math.round(width)));
  return [
    `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${safeWidth}`,
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w${safeWidth}`,
  ];
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 595x842 比率のフォールバックSVG */
export function buildCardPlaceholderDataUri(
  title: string,
  subtitle = 'PAINT'
): string {
  const safeTitle = escapeXml(title.slice(0, 14));
  const safeSub = escapeXml(subtitle.slice(0, 18));
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 595 842">',
    '<rect width="595" height="842" rx="28" fill="#0F172A" stroke="#64748B" stroke-width="10"/>',
    '<rect x="34" y="34" width="527" height="100" rx="16" fill="#FEF08A" stroke="#CA8A04" stroke-width="5"/>',
    `<text x="297" y="98" text-anchor="middle" font-size="38" font-family="sans-serif" font-weight="800" fill="#0F172A">${safeTitle}</text>`,
    '<rect x="44" y="164" width="507" height="500" rx="18" fill="#1E293B"/>',
    `<text x="297" y="425" text-anchor="middle" font-size="34" font-family="sans-serif" font-weight="700" fill="#94A3B8">${safeSub}</text>`,
    '<rect x="34" y="694" width="527" height="114" rx="16" fill="#334155" stroke="#475569" stroke-width="4"/>',
    '<text x="297" y="762" text-anchor="middle" font-size="28" font-family="sans-serif" fill="#CBD5E1">PAINT CARD</text>',
    '</svg>',
  ].join('');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function resolveCardImageCandidates(
  card?: Pick<CardDefinition, 'name' | 'category' | 'imageUrl' | 'driveFileId'>,
  width = 600
): string[] {
  const candidates: string[] = [];
  const rawSource = card?.driveFileId || card?.imageUrl;

  if (rawSource) {
    const driveId = extractDriveFileId(rawSource);
    if (driveId) {
      candidates.push(...getDriveImageUrls(driveId, width));
    } else {
      candidates.push(rawSource);
    }
  }

  candidates.push(
    buildCardPlaceholderDataUri(
      card?.name ?? 'Unknown',
      card?.category?.toUpperCase() ?? 'PAINT'
    )
  );
  return candidates;
}

export function resolvePaintImageCandidates(
  paint:
    | Pick<PaintMaster, 'id' | 'color' | 'baseCapacity' | 'name'>
    | Pick<PaintInstance, 'paintId' | 'color' | 'baseCapacity' | 'isToken'>,
  width = 400
): string[] {
  const isToken =
    ('isToken' in paint && paint.isToken) || paint.color === 'token';
  const lookupKey = isToken
    ? 'paint_token_1'
    : 'id' in paint
      ? paint.id
      : paint.paintId || `paint_${paint.color as PaintColorOrToken}_${paint.baseCapacity}`;

  const driveId =
    PAINT_ASSET_IDS[lookupKey] ??
    PAINT_ASSET_IDS[`paint_${paint.color}_${paint.baseCapacity}`];

  const candidates: string[] = [];
  if (driveId) {
    candidates.push(...getDriveImageUrls(driveId, width));
  }
  candidates.push(
    buildCardPlaceholderDataUri(
      isToken ? 'トークン' : `${paint.color} ${paint.baseCapacity}`,
      'PAINT'
    )
  );
  return candidates;
}

export function resolveStickerImageCandidates(
  sticker: StickerId | string,
  width = 240
): string[] {
  const clean = sticker.replace(/\.png$/i, '').trim();
  const driveId = STICKER_ASSET_IDS[clean];
  return driveId ? getDriveImageUrls(driveId, width) : [];
}

export function resolveBoardAssetCandidates(
  key: keyof typeof BOARD_ASSET_IDS,
  width = 1200
): string[] {
  const val = BOARD_ASSET_IDS[key];
  if (!val) return [];
  const driveId = extractDriveFileId(val);
  if (driveId) return getDriveImageUrls(driveId, width);
  return [val];
}
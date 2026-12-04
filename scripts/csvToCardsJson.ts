import fs from 'node:fs';
import path from 'node:path';
import type {
  CardCategory,
  CardDefinition,
  IllustSubtype,
  PaintColor,
  Recipe,
} from '../src/types/paint';

const COLOR_ALIASES: Record<string, PaintColor> = {
  white: 'white',
  白: 'white',
  w: 'white',
  red: 'red',
  赤: 'red',
  r: 'red',
  yellow: 'yellow',
  黄: 'yellow',
  黄色: 'yellow',
  y: 'yellow',
  green: 'green',
  緑: 'green',
  g: 'green',
  cyan: 'cyan',
  水: 'cyan',
  水色: 'cyan',
  c: 'cyan',
  blue: 'blue',
  青: 'blue',
  b: 'blue',
  magenta: 'magenta',
  紫: 'magenta',
  マゼンタ: 'magenta',
  m: 'magenta',
  purple: 'magenta',
  dark: 'dark',
  黒: 'dark',
  d: 'dark',
  black: 'dark',
};

/** RFC-4180 準拠（セル内改行・エスケープダブルクォート対応）CSVパーサ */
function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const text = content.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

function parseNotes(raw: string | undefined): number[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[+,、/\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0);
}

/**
 * レシピ文字列（例: "赤2,青2,白1" / "red:1;white:3"）または個別色列を Recipe へ正規化
 */
function parseRecipe(
  rowObj: Record<string, string>,
  recipeStr?: string
): Recipe {
  const recipe: Recipe = {};

  for (const [k, v] of Object.entries(rowObj)) {
    const normalizedKey = k.toLowerCase().replace(/^recipe[_-]?/, '').trim();
    const mappedColor = COLOR_ALIASES[normalizedKey];
    if (mappedColor && v.trim() !== '') {
      const n = Number(v.trim());
      if (Number.isFinite(n) && n > 0) {
        recipe[mappedColor] = (recipe[mappedColor] ?? 0) + n;
      }
    }
  }

  if (recipeStr && recipeStr.trim() !== '') {
    const tokens = recipeStr.split(/[,、;\/\s]+/).filter(Boolean);
    for (const token of tokens) {
      const match = token.match(/^([^\d:：]+)[:：]?(\d+)$/);
      if (!match) continue;
      const colorKey = COLOR_ALIASES[match[1].toLowerCase().trim()];
      const amount = Number(match[2]);
      if (colorKey && Number.isFinite(amount) && amount > 0) {
        recipe[colorKey] = (recipe[colorKey] ?? 0) + amount;
      }
    }
  }

  return recipe;
}

function normalizeCategory(raw: string): CardCategory {
  const v = raw.trim().toLowerCase();
  if (v === 'illust' || v === 'イラスト' || v === 'かきたし' || v === 'はいけい') {
    return 'illust';
  }
  if (v === 'idea' || v === 'アイデア') return 'idea';
  if (v === 'item' || v === 'アイテム') return 'item';
  throw new Error(`不正なカード種別です: "${raw}"`);
}

function normalizeSubtype(
  categoryRaw: string,
  subtypeRaw: string,
  tags: string[]
): IllustSubtype {
  const combined = `${categoryRaw} ${subtypeRaw} ${tags.join(' ')}`.toLowerCase();
  if (combined.includes('かきたし') || combined.includes('kakitasu')) {
    return 'kakitasu';
  }
  if (combined.includes('はいけい') || combined.includes('haikei')) {
    return 'haikei';
  }
  return 'normal';
}

function pick(obj: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k].trim() !== '') return obj[k].trim();
  }
  return '';
}

function run(): void {
  const inputPath = process.argv[2] ?? './data/cards.csv';
  const outputPath = process.argv[3] ?? './src/data/cards.json';

  if (!fs.existsSync(inputPath)) {
    console.error(`[ERROR] CSVファイルが見つかりません: ${inputPath}`);
    process.exit(1);
  }

  const rawCsv = fs.readFileSync(inputPath, 'utf-8');
  const rows = parseCsv(rawCsv);
  if (rows.length < 2) {
    console.error('[ERROR] CSVにヘッダ行またはデータ行がありません。');
    process.exit(1);
  }

  const headers = rows[0].map((h) => h.trim());
  const cards: CardDefinition[] = [];
  const seenIds = new Set<string>();
  const errors: string[] = [];

  for (let rIdx = 1; rIdx < rows.length; rIdx += 1) {
    const cols = rows[rIdx];
    const rowObj: Record<string, string> = {};
    headers.forEach((h, i) => {
      rowObj[h] = (cols[i] ?? '').trim();
    });

    const id = pick(rowObj, ['id', 'cardId', 'ID', 'カードID']);
    const name = pick(rowObj, ['name', 'title', 'タイトル', 'カード名']);
    const categoryRaw = pick(rowObj, ['category', 'type', '種別', 'カード種別']);

    if (!id || !name || !categoryRaw) {
      errors.push(`行 ${rIdx + 1}: 必須項目（id / name / category）が欠損しています。`);
      continue;
    }

    if (seenIds.has(id)) {
      errors.push(`行 ${rIdx + 1}: カードID "${id}" が重複しています。`);
      continue;
    }
    seenIds.add(id);

    try {
      const category = normalizeCategory(categoryRaw);
      const tagsRaw = pick(rowObj, ['tags', 'tag', 'タグ', '種族']);
      const tags = tagsRaw
        ? tagsRaw.split(/[,、/・\s]+/).map((t) => t.trim()).filter(Boolean)
        : [];
      const subtypeRaw = pick(rowObj, ['subtype', 'サブ種別', '分類']);
      const subtype =
        category === 'illust'
          ? normalizeSubtype(categoryRaw, subtypeRaw, tags)
          : undefined;
      const effectText = pick(rowObj, ['effectText', 'effect', '効果', '効果ふせん']);
      const keywords: string[] = [];
      if (effectText.includes('貫通')) keywords.push('pierce');

      const card: CardDefinition = {
        id,
        name,
        category,
        ...(subtype ? { subtype } : {}),
        recipe: parseRecipe(rowObj, pick(rowObj, ['recipe', 'レシピ', '画材'])),
        baseAtkNotes:
          subtype === 'haikei'
            ? []
            : parseNotes(pick(rowObj, ['baseAtkNotes', 'atk', '攻撃', '攻撃ふせん'])),
        baseDefNotes:
          subtype === 'haikei'
            ? []
            : parseNotes(pick(rowObj, ['baseDefNotes', 'def', '防御', '防御ふせん'])),
        effectText,
        tags,
        imageUrl: pick(rowObj, ['imageUrl', 'image', '画像URL']) || undefined,
        driveFileId: pick(rowObj, ['driveFileId', 'driveId', 'DriveID']) || undefined,
        keywords: keywords.length > 0 ? keywords : undefined,
      };

      cards.push(card);
    } catch (err) {
      errors.push(
        `行 ${rIdx + 1} (${id}): ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (errors.length > 0) {
    console.error('[ERROR] CSV検証エラーが検出されました:\n' + errors.join('\n'));
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(cards, null, 2) + '\n', 'utf-8');
  console.log(`[OK] ${cards.length} 件のカードを ${outputPath} へ出力しました。`);
}

run();
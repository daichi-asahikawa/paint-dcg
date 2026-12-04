import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type PaintColor =
  | 'white'
  | 'red'
  | 'yellow'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'magenta'
  | 'dark';

type Recipe = Partial<Record<PaintColor, number>>;
type CardMainType = 'イラスト' | 'アイデア' | 'アイテム' | '絵具';

interface CardMaster {
  id: string;
  name: string;
  type: CardMainType;
  tags: string[];
  recipe: Recipe;
  atk?: number;
  def?: number;
  effectText?: string;
  subEffectText?: string;
  ruleText?: string;
  rarity?: string;
  painter?: string;
  illustUrl?: string;
  pngUrl?: string;
  isTest: boolean;
  isDeleted: boolean;
}

function parseCSV(csvText: string): string[][] {
  // UTF-8 BOM が付いている場合は除去
  const normalized = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const char = normalized[i];
    const nextChar = normalized[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  return rows;
}

function convertDriveUrl(url: string): string | undefined {
  if (!url) return undefined;
  const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w800`;
  }
  return url;
}

function parseNumberOrUndefined(val: string | undefined): number | undefined {
  if (!val || val === '') return undefined;
  const num = Number(val);
  return Number.isNaN(num) ? undefined : num;
}

function main() {
  // スクリプト配置場所（.../scripts/convert-csv.ts）からプロジェクトルートを算出
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const projectRoot = path.resolve(__dirname, '..');

  const inputPath = path.join(projectRoot, 'data', 'cards.csv');
  const outputPath = path.join(projectRoot, 'src', 'data', 'cards.json');

  if (!fs.existsSync(inputPath)) {
    console.error(`エラー: CSVファイルが見つかりません -> ${inputPath}`);
    console.error('スプレッドシートのCSVを data\\cards.csv に保存してから再実行してください。');
    process.exit(1);
  }

  const rawCsv = fs.readFileSync(inputPath, 'utf-8');
  const rows = parseCSV(rawCsv);

  if (rows.length < 2) {
    console.error('エラー: CSVにデータ行が含まれていません。');
    process.exit(1);
  }

  const headers = rows[0].map((h) => h.trim());
  const colIndex = (name: string) => headers.indexOf(name);

  const cards: CardMaster[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const id = row[colIndex('ID')];
    const name = row[colIndex('名称')];
    if (!id || !name) continue;

    const isDeleted = row[colIndex('削除')]?.toUpperCase() === 'TRUE';
    if (isDeleted) continue;

    const isTest = row[colIndex('テスト')]?.toUpperCase() === 'TRUE';

    const recipe: Recipe = {};
    const colorMap: Array<[string, keyof Recipe]> = [
      ['White', 'white'],
      ['Red', 'red'],
      ['Yellow', 'yellow'],
      ['Green', 'green'],
      ['Cyan', 'cyan'],
      ['Blue', 'blue'],
      ['Magenta', 'magenta'],
      ['Dark', 'dark'],
    ];

    for (const [csvCol, colorKey] of colorMap) {
      const idx = colIndex(csvCol);
      if (idx !== -1) {
        const val = parseNumberOrUndefined(row[idx]);
        if (val !== undefined && val > 0) {
          recipe[colorKey] = val;
        }
      }
    }

    const tags: string[] = [];
    const type1 = row[colIndex('Type1')];
    const type2 = row[colIndex('Type2')];
    if (type1) tags.push(type1);
    if (type2) tags.push(type2);

    const card: CardMaster = {
      id,
      name,
      type: (row[colIndex('Type')] || 'イラスト') as CardMainType,
      tags,
      recipe,
      atk: parseNumberOrUndefined(row[colIndex('ATK')]),
      def: parseNumberOrUndefined(row[colIndex('DEF')]),
      effectText: row[colIndex('Effect')] || undefined,
      subEffectText: row[colIndex('Effect1')] || undefined,
      ruleText: row[colIndex('Rule')] || undefined,
      rarity: row[colIndex('Rarity')] || undefined,
      painter: row[colIndex('Painter')] || undefined,
      illustUrl: convertDriveUrl(row[colIndex('IllustURL')]),
      pngUrl: convertDriveUrl(row[colIndex('PNG_URL')]),
      isTest,
      isDeleted,
    };

    cards.push(card);
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(cards, null, 2), 'utf-8');
  console.log(`変換完了: ${cards.length} 枚のカードを ${outputPath} に出力しました。`);
}

main();
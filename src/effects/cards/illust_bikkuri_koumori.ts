import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.BIKKURI_KOUMORI,
  displayName: 'ビックリコウモリ',
  requiresTarget: 'none',
  description:
    'このカードを引いた場合、そのタイミングでのみこのイラストをレシピを無視してキャンバスに描ける（水色の絵具が最低でも1枚必要）。',
  triggers: {
    onCardDrawn: (ctx) => {
      if (!ctx.sourceCardInstanceId) return { ok: true, state: ctx.state };
      const res = ctx.helpers.quickDrawWithCyanPaint(
        ctx.state,
        ctx.actor,
        'hand',
        ctx.sourceCardInstanceId
      );
      if (!res.drawn) return { ok: true, state: ctx.state };
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        '「ビックリコウモリ」の効果発動！ドロー直後に水色絵具を用いてレシピ無視でキャンバスに描かれた！'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
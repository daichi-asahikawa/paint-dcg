import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SHIPPUU_WYVERN,
  displayName: '疾風のワイバーン',
  requiresTarget: 'none',
  description:
    'このカードが手札からゴミ箱に捨てられた場合、このイラストをレシピを無視してキャンバスに描ける（水色の絵具が最低でも1枚必要）。',
  triggers: {
    onDiscard: (ctx) => {
      if (!ctx.sourceCardInstanceId) return { ok: true, state: ctx.state };
      const res = ctx.helpers.quickDrawWithCyanPaint(
        ctx.state,
        ctx.actor,
        'garbageCards',
        ctx.sourceCardInstanceId
      );
      if (!res.drawn) return { ok: true, state: ctx.state };
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        '「疾風のワイバーン」の効果発動！水色絵具を用いてレシピ無視でキャンバスに描かれた！'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
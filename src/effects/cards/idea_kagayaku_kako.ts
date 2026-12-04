import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KAGAYAKU_KAKO,
  displayName: '輝く過去',
  requiresTarget: 'none',
  description: '自分のゴミ箱にあるイラスト1枚を選んで手札に加える。',
  triggers: {
    onUse: (ctx) => {
      const res = ctx.helpers.recoverGarbageCardToHand(
        ctx.state,
        ctx.actor,
        'illust',
        ctx.selectedIds?.[0]
      );
      if (!res.foundCard) {
        return {
          ok: false,
          state: ctx.state,
          error: '自分のゴミ箱にイラストカードがありません。',
        };
      }
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「輝く過去」でゴミ箱から「${res.foundCard.name}」を手札に加えた。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.CURE,
  displayName: 'キュアー',
  requiresTarget: 'none',
  description:
    '自分のゴミ箱から封彩された絵具を含む絵具を容量が6以下になるように選び、ライフに戻してシャッフルする。',
  triggers: {
    onUse: (ctx) => {
      const res = ctx.helpers.returnGarbagePaintsToLife(
        ctx.state,
        ctx.actor,
        6,
        ctx.selectedIds
      );
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「キュアー」でゴミ箱から絵具${res.restoredCount}枚（合計容量${res.restoredCapacity}）をライフへ戻してシャッフルした。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
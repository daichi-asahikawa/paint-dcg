import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KAKOOMOI_NO_TENSHI,
  displayName: '過去思いの天使',
  requiresTarget: 'none',
  description:
    'このイラストがキャンバスからゴミ箱に捨てられた場合、ゴミ箱にあるイラスト1枚をレシピを無視してキャンバスに描ける（そのイラストの効果ふせんはすべて剥がされる）。',
  triggers: {
    onDestroy: (ctx) => {
      if (ctx.destroyedIllust && !isEffectActive(ctx.destroyedIllust)) {
        return { ok: true, state: ctx.state };
      }
      const res = ctx.helpers.reviveGarbageIllustNegated(
        ctx.state,
        ctx.actor,
        ctx.destroyedIllust?.instanceId,
        ctx.selectedIds?.[0]
      );
      if (!res.revivedName) {
        return { ok: true, state: ctx.state };
      }
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「過去思いの天使」の破壊時効果！ゴミ箱から「${res.revivedName}」をレシピ無視（効果ふせん剥がし）でキャンバスに描いた！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
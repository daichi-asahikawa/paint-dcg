import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SHUUSEIEKI,
  displayName: '修正液',
  requiresTarget: 'any_illust',
  description:
    'キャンバスにあるイラスト1枚のライフから絵具1枚をゴミ箱に捨てる。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'opponent',
        allowHaikei: true,
        predicate: (illust) => illust.attachedPaints.length > 0,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「修正液」の対象となるイラストをキャンバスから1枚選択してください。',
        };
      }
      const res = ctx.helpers.removePaintsFromIllustration(
        ctx.state,
        target.owner,
        target.illust.instanceId,
        1,
        'garbage',
        ctx.selectedIds
      );
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「修正液」で「${tName}」のライフから絵具${res.removedCount}枚をゴミ箱へ捨てた。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
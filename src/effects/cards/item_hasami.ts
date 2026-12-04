import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.HASAMI,
  displayName: 'ハサミ',
  requiresTarget: 'any_illust',
  description:
    'キャンバスにあるイラスト1枚をゴミ箱に捨てる。自分の手番を終了する。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'opponent',
        allowHaikei: true,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「ハサミ」でゴミ箱に捨てるイラストをキャンバスから1枚選択してください。',
        };
      }
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      let next = ctx.helpers.destroyIllustration(
        ctx.state,
        target.owner,
        target.illust.instanceId
      );
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「ハサミ」で「${tName}」をゴミ箱に捨てた！効果により自分の手番を終了する。`
      );
      if (!next.winner) {
        next = ctx.helpers.endTurnNow(next, ctx.actor);
      }
      return { ok: true, state: next };
    },
  },
};

export default effect;
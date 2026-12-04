import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.POWER_BLUE,
  displayName: '青色の力',
  requiresTarget: 'any_illust',
  description: 'キャンバスにあるイラスト1枚に「1」の防御ふせんを1枚貼る。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'own',
        allowHaikei: false,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「青色の力」の対象となるイラストをキャンバスから1枚選択してください。',
        };
      }
      let next = ctx.helpers.addStatNote(
        ctx.state,
        target.owner,
        target.illust.instanceId,
        {
          kind: 'def',
          value: 1,
          source: 'added',
          sourceCardId: ctx.sourceCard.id,
          duration: 'permanent',
        }
      );
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「青色の力」で「${tName}」に「1」の防御ふせんを1枚貼った。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
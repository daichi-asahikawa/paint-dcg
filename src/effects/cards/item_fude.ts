import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.FUDE,
  displayName: '筆',
  requiresTarget: 'any_illust',
  description:
    'ライフの上から絵具1枚をキャンバスにあるイラストのライフに加える。',
  triggers: {
    onUse: (ctx) => {
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: 'ライフが残っていないため「筆」を使用できません。',
        };
      }
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'own',
        allowHaikei: true,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「筆」の対象となるイラストをキャンバスから1枚選択してください。',
        };
      }
      let next = ctx.helpers.moveTopLifeToIllustration(
        ctx.state,
        ctx.actor,
        target.owner,
        target.illust.instanceId
      );
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「筆」でライフの上から絵具1枚を「${tName}」のライフに加えた。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
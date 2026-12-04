import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SHIRYOU_NO_YONEN,
  displayName: '死霊の四煙',
  requiresTarget: 'any_illust',
  description:
    'ゴミ箱にある絵具を容量が4になるように選んで封彩する。キャンバスにあるイラスト1枚のライフにトークン絵具を4枚加える。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'own',
        allowHaikei: true,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「死霊の四煙」でトークン絵具を加えるイラストをキャンバスから1枚選択してください。',
        };
      }
      const sealRes = ctx.helpers.sealExactCapacityFromGarbage(
        ctx.state,
        ctx.actor,
        4,
        ctx.selectedIds
      );
      if (!sealRes.ok) {
        return {
          ok: false,
          state: ctx.state,
          error:
            sealRes.error ??
            'ゴミ箱の表側絵具から合計容量ちょうど4を選べないため使用できません。',
        };
      }
      let next = ctx.helpers.addTokensToIllustration(
        sealRes.state,
        target.owner,
        target.illust.instanceId,
        4
      );
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「死霊の四煙」でゴミ箱の絵具容量4を封彩し、「${tName}」のライフにトークン絵具を4枚加えた！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
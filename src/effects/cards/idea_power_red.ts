import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.POWER_RED,
  displayName: '赤色の力',
  requiresTarget: 'any_illust',
  description: 'キャンバスにあるイラスト1枚に「2」の攻撃ふせんを1枚貼る。',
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
            '「赤色の力」の対象となるイラストをキャンバスから1枚選択してください。',
        };
      }
      let next = ctx.helpers.addStatNote(
        ctx.state,
        target.owner,
        target.illust.instanceId,
        {
          kind: 'atk',
          value: 2,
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
        `「赤色の力」で「${tName}」に「2」の攻撃ふせんを1枚貼った。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
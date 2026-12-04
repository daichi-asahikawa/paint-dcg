import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SUTEMI_NO_TOTSUGEKI,
  displayName: '捨て身の突撃',
  requiresTarget: 'any_illust',
  description:
    'キャンバスにあるイラスト1枚の防御ふせんをすべて攻撃ふせんとする（防御の値は0として扱う）。',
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
            '「捨て身の突撃」の対象となるイラストをキャンバスから1枚選択してください。',
        };
      }
      const currentStats = ctx.helpers.computeStats(ctx.state, target.illust);
      let next = ctx.helpers.addModifier(ctx.state, {
        owner: ctx.actor,
        sourceCardId: ctx.sourceCard.id,
        type: 'ZERO_ALL_DEF_NOTES',
        targetIllustId: target.illust.instanceId,
        duration: 'permanent',
      });
      for (const defVal of currentStats.defNotes) {
        if (defVal > 0) {
          next = ctx.helpers.addStatNote(
            next,
            target.owner,
            target.illust.instanceId,
            {
              kind: 'atk',
              value: defVal,
              source: 'added',
              sourceCardId: ctx.sourceCard.id,
              duration: 'permanent',
            }
          );
        }
      }
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「捨て身の突撃」！「${tName}」の防御ふせん合計 ${currentStats.def} をすべて攻撃ふせんへ変換（DEF 0 / ATK +${currentStats.def}）。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
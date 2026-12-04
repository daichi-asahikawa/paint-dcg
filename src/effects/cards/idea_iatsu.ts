import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.IATSU,
  displayName: '威圧',
  requiresTarget: 'any_illust',
  description:
    'キャンバスにあるイラスト1枚に「このイラスト及び描き足されたイラストのすべての攻撃ふせんの値を2にする」効果ふせんを1枚貼る。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'opponent',
        allowHaikei: false,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「威圧」の効果ふせんを貼るイラストをキャンバスから1枚選択してください。',
        };
      }
      let next = ctx.helpers.addModifier(ctx.state, {
        owner: ctx.actor,
        sourceCardId: ctx.sourceCard.id,
        type: 'SET_ALL_ATK_NOTES',
        targetIllustId: target.illust.instanceId,
        value: 2,
        duration: 'permanent',
      });
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「威圧」で「${tName}」のすべての攻撃ふせんの値を「2」に固定した！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
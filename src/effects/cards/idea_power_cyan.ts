import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.POWER_CYAN,
  displayName: '水色の力',
  requiresTarget: 'none',
  description:
    '山札の上からカードを2枚引く。手札からカードを1枚ゴミ箱に捨てる。',
  triggers: {
    onUse: (ctx) => {
      let next = ctx.helpers.drawCards(ctx.state, ctx.actor, 2);
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「水色の力」で山札の上からカードを2枚引いた。'
      );
      if (!next.winner && next.players[ctx.actor].hand.length > 0) {
        if (ctx.selectedIds && ctx.selectedIds.length > 0) {
          const disc = ctx.helpers.discardHandCards(next, ctx.actor, 1, {
            preferredInstanceIds: ctx.selectedIds,
          });
          next = ctx.helpers.appendLog(
            disc.state,
            ctx.actor,
            '「水色の力」の効果で手札1枚をゴミ箱へ捨てた。'
          );
        } else {
          next = ctx.helpers.enqueuePrompt(next, {
            playerId: ctx.actor,
            sourceCardId: CARD_IDS.POWER_CYAN,
            kind: 'select_hand_card',
            message:
              '「水色の力」の効果：ゴミ箱に捨てる手札を1枚選択してください。',
            minCount: 1,
            maxCount: 1,
            payload: { action: 'discard_hand' },
          });
        }
      }
      return { ok: true, state: next };
    },
  },
};

export default effect;
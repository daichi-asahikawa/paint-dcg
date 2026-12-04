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
      if (!next.winner && next.players[ctx.actor].hand.length > 0) {
        const disc = ctx.helpers.discardHandCards(next, ctx.actor, 1, {
          preferredInstanceIds: ctx.selectedIds,
        });
        next = disc.state;
      }
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「水色の力」で2枚引き、手札1枚をゴミ箱へ捨てた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
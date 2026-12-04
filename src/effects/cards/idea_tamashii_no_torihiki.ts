import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.TAMASHII_NO_TORIHIKI,
  displayName: '魂の取引',
  requiresTarget: 'none',
  description: 'ライフの上から絵具1枚を封彩する。山札の上からカードを2枚引く。',
  triggers: {
    onUse: (ctx) => {
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: 'ライフが残っていないため「魂の取引」を使用できません。',
        };
      }
      let next = ctx.helpers.sealTopLife(ctx.state, ctx.actor, 1);
      if (!next.winner) {
        next = ctx.helpers.drawCards(next, ctx.actor, 2);
      }
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「魂の取引」でライフの上から絵具1枚を封彩し、山札からカードを2枚引いた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.DAIYORYOU_ENOGU,
  displayName: '大容量絵具',
  requiresTarget: 'none',
  description: 'ライフの上から絵具2枚をパレットに裏側で置く。',
  triggers: {
    onUse: (ctx) => {
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: 'ライフが残っていないため「大容量絵具」を使用できません。',
        };
      }
      let next = ctx.helpers.moveTopLifeToPalette(ctx.state, ctx.actor, 2, {
        faceUp: false,
      });
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「大容量絵具」でライフの上から絵具2枚をパレットに裏側で置いた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
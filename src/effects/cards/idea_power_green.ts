import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.POWER_GREEN,
  displayName: '緑色の力',
  requiresTarget: 'none',
  description: 'ライフの上から絵具1枚をパレットに裏側で置く。',
  triggers: {
    onUse: (ctx) => {
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: 'ライフが残っていないため「緑色の力」を使用できません。',
        };
      }
      let next = ctx.helpers.moveTopLifeToPalette(ctx.state, ctx.actor, 1, {
        faceUp: false,
      });
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「緑色の力」でライフの上から絵具1枚をパレットに裏側で置いた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
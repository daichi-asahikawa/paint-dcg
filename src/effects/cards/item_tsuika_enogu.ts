import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.TSUIKA_ENOGU,
  displayName: '追加絵具',
  requiresTarget: 'none',
  description: 'ライフの上から絵具1枚をパレットに表側で置く。',
  triggers: {
    onUse: (ctx) => {
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: 'ライフが残っていないため「追加絵具」を使用できません。',
        };
      }
      let next = ctx.helpers.moveTopLifeToPalette(ctx.state, ctx.actor, 1, {
        faceUp: true,
      });
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「追加絵具」でライフの上から絵具1枚をパレットに表側で置いた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.MANNENHITSU,
  displayName: '万年筆',
  requiresTarget: 'none',
  description:
    'ライフの上から絵具2枚を封彩する。ライフの上から絵具2枚をパレットに表側で加える。',
  triggers: {
    onUse: (ctx) => {
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: 'ライフが残っていないため「万年筆」を使用できません。',
        };
      }
      let next = ctx.helpers.sealTopLife(ctx.state, ctx.actor, 2);
      if (!next.winner) {
        next = ctx.helpers.moveTopLifeToPalette(next, ctx.actor, 2, {
          faceUp: true,
        });
      }
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「万年筆」でライフの上から2枚を封彩し、続く2枚をパレットに表側で加えた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
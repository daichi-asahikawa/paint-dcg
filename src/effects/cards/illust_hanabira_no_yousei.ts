import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.HANABIRA_NO_YOUSEI,
  displayName: '花弁の妖精',
  requiresTarget: 'none',
  description:
    'このイラストがキャンバスに描かれた場合、ライフの上から絵具1枚をパレットに裏側で加える。',
  triggers: {
    onDraw: (ctx) => {
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (self && !isEffectActive(self)) {
        return { ok: true, state: ctx.state };
      }
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return { ok: true, state: ctx.state };
      }
      let next = ctx.helpers.moveTopLifeToPalette(ctx.state, ctx.actor, 1, {
        faceUp: false,
      });
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「花弁の妖精」の効果でライフの上から絵具1枚をパレットに裏側で加えた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
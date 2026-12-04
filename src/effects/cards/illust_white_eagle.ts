import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.WHITE_EAGLE,
  displayName: 'ホワイトイーグル',
  requiresTarget: 'none',
  description:
    'このイラストがキャンバスに描かれた場合、山札からカードを2枚引く。',
  triggers: {
    onDraw: (ctx) => {
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (self && !isEffectActive(self)) {
        return { ok: true, state: ctx.state };
      }
      let next = ctx.helpers.drawCards(ctx.state, ctx.actor, 2);
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「ホワイトイーグル」の効果で山札からカードを2枚引いた！'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
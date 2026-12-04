import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.CHIE_NO_ETOKU,
  displayName: '知恵の会得',
  requiresTarget: 'none',
  description: '山札の上からカードを2枚引く。',
  triggers: {
    onUse: (ctx) => {
      let next = ctx.helpers.drawCards(ctx.state, ctx.actor, 2);
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「知恵の会得」で山札の上からカードを2枚引いた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
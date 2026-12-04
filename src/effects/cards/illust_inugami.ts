import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.INUGAMI,
  displayName: '犬神',
  requiresTarget: 'none',
  description:
    'このイラストが攻撃する場合、このイラストレーターのライフの上から絵具1枚を封彩する。',
  triggers: {
    onAttack: (ctx) => {
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (self && !isEffectActive(self)) {
        return { ok: true, state: ctx.state };
      }
      let next = ctx.helpers.sealTopLife(ctx.state, ctx.actor, 1);
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「犬神」の攻撃時効果で自分のライフの上から絵具1枚を封彩した！'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
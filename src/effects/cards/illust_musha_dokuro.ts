import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.MUSHA_DOKURO,
  displayName: 'むしゃどくろ',
  requiresTarget: 'none',
  description:
    'このイラストがキャンバスに描かれた場合、このイラストレーターは1のダメージを受ける。',
  triggers: {
    onDraw: (ctx) => {
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (self && !isEffectActive(self)) {
        return { ok: true, state: ctx.state };
      }
      let next = ctx.helpers.dealDamageToIllustrator(ctx.state, ctx.actor, 1, {
        isEffectDamage: true,
        sourceOwner: ctx.actor,
      });
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「むしゃどくろ」の代償効果で自身に1ダメージを受けた！'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
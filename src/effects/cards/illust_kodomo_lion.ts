import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KODOMO_LION,
  displayName: 'コドモライオン',
  requiresTarget: 'none',
  description:
    'このイラストがライフが5以上で描かれた場合、このイラストに「3」の攻撃ふせんと「1」の防御ふせんを1枚ずつ貼る。',
  triggers: {
    onDraw: (ctx) => {
      if (!ctx.sourceIllustId) return { ok: true, state: ctx.state };
      const illust = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (!illust || !isEffectActive(illust)) {
        return { ok: true, state: ctx.state };
      }
      const lifeCap = illust.attachedPaints.reduce(
        (s, p) => s + p.baseCapacity,
        0
      );
      if (lifeCap < 5) {
        return { ok: true, state: ctx.state };
      }
      let next = ctx.helpers.addStatNote(
        ctx.state,
        ctx.actor,
        illust.instanceId,
        {
          kind: 'atk',
          value: 3,
          source: 'added',
          sourceCardId: ctx.sourceCard.id,
          duration: 'permanent',
        }
      );
      next = ctx.helpers.addStatNote(next, ctx.actor, illust.instanceId, {
        kind: 'def',
        value: 1,
        source: 'added',
        sourceCardId: ctx.sourceCard.id,
        duration: 'permanent',
      });
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「コドモライオン」の効果発動（ライフ${lifeCap}≧5）！「3」の攻撃ふせんと「1」の防御ふせんを1枚ずつ貼った！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
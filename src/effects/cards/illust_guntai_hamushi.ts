import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.GUNTAI_HAMUSHI,
  displayName: 'グンタイハムシ',
  requiresTarget: 'none',
  description:
    'このイラストがライフが4以上で描かれた場合、このイラストに「3」の攻撃ふせんを1枚貼る。',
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
      if (lifeCap < 4) {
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
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「グンタイハムシ」の効果発動（ライフ${lifeCap}≧4）！「3」の攻撃ふせんを1枚貼った！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
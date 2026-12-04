import type { CardEffectDefinition, GameState } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.PHOENIX,
  displayName: 'フェニックス',
  requiresTarget: 'none',
  description:
    'このカードが手札からゴミ箱に捨てられた場合、このカードを手札に加える。',
  triggers: {
    onDiscard: (ctx) => {
      if (!ctx.sourceCardInstanceId) return { ok: true, state: ctx.state };
      const next = JSON.parse(JSON.stringify(ctx.state)) as GameState;
      const p = next.players[ctx.actor];
      const idx = p.garbageCards.findIndex(
        (c) => c.instanceId === ctx.sourceCardInstanceId
      );
      if (idx === -1) return { ok: true, state: ctx.state };

      const [card] = p.garbageCards.splice(idx, 1);
      p.hand.push(card);
      const logged = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「フェニックス」の効果発動！ゴミ箱から手札へ戻った！'
      );
      return { ok: true, state: logged };
    },
  },
};

export default effect;
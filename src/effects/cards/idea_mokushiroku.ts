import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.MOKUSHIROKU,
  displayName: '黙示録',
  requiresTarget: 'any_player',
  description:
    'イラストレーター1人とそのイラストレーターが描いたイラストすべてに「4」の貫通ダメージを与える。',
  triggers: {
    onUse: (ctx) => {
      const targetPlayer =
        ctx.targetOwner ?? ctx.helpers.getOpponentId(ctx.actor);
      const bonus = ctx.helpers.getEffectDamageBonus(ctx.state, ctx.actor);
      const dmg = 4 + bonus;

      const targetIllustIds = ctx.state.players[targetPlayer].canvas.map(
        (c) => c.instanceId
      );
      let next = ctx.helpers.appendLog(
        ctx.state,
        ctx.actor,
        `「黙示録」発動！${targetPlayer.toUpperCase()}とその全イラストに${dmg}の貫通ダメージ！`
      );
      next = ctx.helpers.dealDamageToIllustrator(next, targetPlayer, dmg, {
        isEffectDamage: true,
        sourceOwner: ctx.actor,
      });
      for (const id of targetIllustIds) {
        if (next.winner) break;
        next = ctx.helpers.dealDamageToIllustration(
          next,
          targetPlayer,
          id,
          dmg,
          { pierce: true, isEffectDamage: true, sourceOwner: ctx.actor }
        );
      }
      return { ok: true, state: next };
    },
  },
};

export default effect;
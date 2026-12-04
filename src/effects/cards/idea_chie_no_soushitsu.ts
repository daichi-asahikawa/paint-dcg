import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.CHIE_NO_SOUSHITSU,
  displayName: '知恵の喪失',
  requiresTarget: 'any_player',
  description:
    'イラストレーター1人を選ぶ。そのイラストレーターの手札を無作為に1枚選んでゴミ箱に捨てる。',
  triggers: {
    onUse: (ctx) => {
      const targetPlayer =
        ctx.targetOwner ?? ctx.helpers.getOpponentId(ctx.actor);
      const res = ctx.helpers.discardHandCards(ctx.state, targetPlayer, 1, {
        random: true,
      });
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        res.discardedCount > 0
          ? `「知恵の喪失」で ${targetPlayer.toUpperCase()} の手札を無作為に1枚ゴミ箱へ捨てさせた！`
          : `「知恵の喪失」を使用したが ${targetPlayer.toUpperCase()} の手札は0枚だった。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
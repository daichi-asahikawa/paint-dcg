import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KYOUKASHO,
  displayName: '教科書',
  requiresTarget: 'none',
  description: '自分の山札からアイデア1枚を選んで手札に加える。',
  triggers: {
    onUse: (ctx) => {
      const res = ctx.helpers.searchStorageToHand(
        ctx.state,
        ctx.actor,
        'idea',
        ctx.selectedIds?.[0]
      );
      const msg = res.foundCard
        ? `「教科書」で山札からアイデア「${res.foundCard.name}」を手札に加えた。`
        : '「教科書」を使用したが、山札にアイデアが見つからなかった。';
      return {
        ok: true,
        state: ctx.helpers.appendLog(res.state, ctx.actor, msg),
      };
    },
  },
};

export default effect;
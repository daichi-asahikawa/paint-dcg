import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SHITAGAKI,
  displayName: '下書き',
  requiresTarget: 'none',
  description: '山札からイラスト1枚を選んで手札に加える。',
  triggers: {
    onUse: (ctx) => {
      const res = ctx.helpers.searchStorageToHand(
        ctx.state,
        ctx.actor,
        'illust',
        ctx.selectedIds?.[0]
      );
      const msg = res.foundCard
        ? `「下書き」で山札からイラスト「${res.foundCard.name}」を手札に加えた。`
        : '「下書き」を使用したが、山札にイラストが見つからなかった。';
      return {
        ok: true,
        state: ctx.helpers.appendLog(res.state, ctx.actor, msg),
      };
    },
  },
};

export default effect;
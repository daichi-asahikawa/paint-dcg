import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KOUUN_NO_KURONEKO,
  displayName: '幸運を呼ぶ黒猫',
  requiresTarget: 'none',
  description:
    'このイラストがキャンバスからゴミ箱に捨てられた場合、山札からアイデア1枚を選んで手札に加える。',
  triggers: {
    onDestroy: (ctx) => {
      if (ctx.destroyedIllust && !isEffectActive(ctx.destroyedIllust)) {
        return { ok: true, state: ctx.state };
      }
      const res = ctx.helpers.searchStorageToHand(
        ctx.state,
        ctx.actor,
        'idea',
        ctx.selectedIds?.[0]
      );
      const msg = res.foundCard
        ? `「幸運を呼ぶ黒猫」の破壊時効果で山札からアイデア「${res.foundCard.name}」を手札に加えた！`
        : '「幸運を呼ぶ黒猫」の効果が発動したが、山札にアイデアが見つからなかった。';
      return {
        ok: true,
        state: ctx.helpers.appendLog(res.state, ctx.actor, msg),
      };
    },
  },
};

export default effect;
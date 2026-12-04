import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.NYUUDOUGUMO,
  displayName: '入道雲',
  requiresTarget: 'none',
  description:
    '自分の手番に1度、このイラストに貼られている「くも」シールを1枚剥がすことで自分のゴミ箱にある絵具以外のカード1枚を選んで山札の下に戻せる。',
  triggers: {
    activated: (ctx) => {
      if (!ctx.sourceIllustId) {
        return {
          ok: false,
          state: ctx.state,
          error: '「入道雲」のインスタンスが見つかりません。',
        };
      }
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (!self || !self.stickers.includes('sticker_6')) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「入道雲」に「くも」シールが貼られていないため発動できません。',
        };
      }
      if (ctx.state.players[ctx.actor].garbageCards.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: '自分のゴミ箱に絵具以外のカードがありません。',
        };
      }

      let next = ctx.helpers.removeSticker(
        ctx.state,
        ctx.actor,
        self.instanceId,
        'sticker_6',
        1
      );
      const res = ctx.helpers.returnGarbageCardToStorageBottom(
        next,
        ctx.actor,
        ctx.selectedIds?.[0]
      );
      next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「入道雲」の効果発動！「くも」シールを1枚剥がし、ゴミ箱の「${res.foundCard?.name ?? 'カード'}」を山札の下へ戻した。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
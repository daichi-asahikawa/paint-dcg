import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.CHIE_NO_KOUKAN,
  displayName: '知恵の交換',
  requiresTarget: 'none',
  description:
    '手札からカードを2枚までゴミ箱に捨てる。捨てた枚数だけライフの上から絵具をパレットに裏側で置く。',
  triggers: {
    onUse: (ctx) => {
      const maxDiscard =
        ctx.selectedIds && ctx.selectedIds.length > 0
          ? Math.min(2, ctx.selectedIds.length)
          : Math.min(2, ctx.state.players[ctx.actor].hand.length);
      const disc = ctx.helpers.discardHandCards(
        ctx.state,
        ctx.actor,
        maxDiscard,
        { preferredInstanceIds: ctx.selectedIds }
      );
      let next = disc.state;
      if (disc.discardedCount > 0 && !next.winner) {
        next = ctx.helpers.moveTopLifeToPalette(
          next,
          ctx.actor,
          disc.discardedCount,
          { faceUp: false }
        );
      }
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「知恵の交換」で手札${disc.discardedCount}枚を捨て、ライフから絵具${disc.discardedCount}枚をパレットに裏側で置いた。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
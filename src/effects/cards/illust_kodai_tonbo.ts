import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KODAI_TONBO,
  displayName: 'コダイトンボ',
  requiresTarget: 'none',
  description:
    'このイラストがキャンバスに描かれた場合、山札の上からカードを1枚引く。その後、手札を1枚ゴミ箱に捨てる。',
  triggers: {
    onDraw: (ctx) => {
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (self && !isEffectActive(self)) {
        return { ok: true, state: ctx.state };
      }
      let next = ctx.helpers.drawCards(ctx.state, ctx.actor, 1);
      if (!next.winner && next.players[ctx.actor].hand.length > 0) {
        const disc = ctx.helpers.discardHandCards(next, ctx.actor, 1, {
          preferredInstanceIds: ctx.selectedIds,
        });
        next = disc.state;
      }
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「コダイトンボ」の効果で山札から1枚引き、手札1枚をゴミ箱へ捨てた。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
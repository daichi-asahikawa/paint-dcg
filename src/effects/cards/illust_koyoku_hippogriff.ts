import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { findIllustAnywhere, isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KOYOKU_HIPPOGRIFF,
  displayName: '小翼のヒッポグリフ',
  requiresTarget: 'any_illust',
  description:
    'このイラストがキャンバスに描かれた場合、キャンバスにあるイラスト1枚に「2」の貫通ダメージを与える。',
  triggers: {
    onDraw: (ctx) => {
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (self && !isEffectActive(self)) {
        return { ok: true, state: ctx.state };
      }

      const opp = ctx.helpers.getOpponentId(ctx.actor);
      let target = findIllustAnywhere(
        ctx.state,
        ctx.targetIllustId,
        ctx.targetOwner
      );
      if (!target) {
        const oppIllust =
          ctx.state.players[opp].canvas.find((c) => c.subtype !== 'haikei') ??
          ctx.state.players[opp].canvas[0];
        if (oppIllust) target = { owner: opp, illust: oppIllust };
      }
      if (!target) return { ok: true, state: ctx.state };

      const bonus = ctx.helpers.getEffectDamageBonus(ctx.state, ctx.actor);
      const dmg = 2 + bonus;
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;

      let next = ctx.helpers.dealDamageToIllustration(
        ctx.state,
        target.owner,
        target.illust.instanceId,
        dmg,
        { pierce: true, isEffectDamage: true, sourceOwner: ctx.actor }
      );
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「小翼のヒッポグリフ」の効果で「${tName}」に${dmg}の貫通ダメージ！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
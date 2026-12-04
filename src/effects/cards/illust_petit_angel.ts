import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { findIllustAnywhere, isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.PETIT_ANGEL,
  displayName: 'プチエンジェル',
  requiresTarget: 'any_illust',
  description:
    'このイラストがキャンバスに描かれた場合、キャンバスにあるイラスト1枚に「わっか」シールを1枚貼る。',
  triggers: {
    onDraw: (ctx) => {
      const self = ctx.state.players[ctx.actor].canvas.find(
        (c) => c.instanceId === ctx.sourceIllustId
      );
      if (self && !isEffectActive(self)) {
        return { ok: true, state: ctx.state };
      }

      let target = findIllustAnywhere(
        ctx.state,
        ctx.targetIllustId,
        ctx.targetOwner
      );
      if (!target) {
        const ownCanvas = ctx.state.players[ctx.actor].canvas;
        const giant = ownCanvas.find(
          (c) =>
            c.cardId === CARD_IDS.TENKAI_NO_KYOSHINZOU &&
            !c.stickers.includes('sticker_4')
        );
        const pick = giant ?? self ?? ownCanvas[0];
        if (pick) target = { owner: ctx.actor, illust: pick };
      }
      if (!target) return { ok: true, state: ctx.state };

      let next = ctx.helpers.attachSticker(
        ctx.state,
        target.owner,
        target.illust.instanceId,
        'sticker_4'
      );
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「プチエンジェル」の効果で「${tName}」に「わっか」シールを1枚貼った。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SHIPPUU_WYVERN,
  displayName: '疾風のワイバーン',
  requiresTarget: 'none',
  description:
    'このカードが手札からゴミ箱に捨てられた場合、このイラストをレシピを無視してキャンバスに描ける（水色の絵具が最低でも1枚必要）。',
  triggers: {
    onDiscard: (ctx) => {
      if (!ctx.sourceCardInstanceId) return { ok: true, state: ctx.state };
      const p = ctx.state.players[ctx.actor];
      const inGarbage = p.garbageCards.some(
        (c) => c.instanceId === ctx.sourceCardInstanceId
      );
      if (!inGarbage) return { ok: true, state: ctx.state };

      const hasCyanPaint = p.palette.some(
        (pt) =>
          pt.faceUp && !pt.isToken && (pt.color === 'cyan' || pt.color === 'dark')
      );
      if (!hasCyanPaint) return { ok: true, state: ctx.state };

      let next = ctx.helpers.enqueuePrompt(ctx.state, {
        playerId: ctx.actor,
        sourceCardId: CARD_IDS.SHIPPUU_WYVERN,
        kind: 'select_palette_paints',
        message:
          '「疾風のワイバーン」が手札から捨てられました！水色（または黒）の絵具を1枚以上含めて選択するとレシピ無視で描けます（出さないことも可能）。',
        minCount: 1,
        maxCount: 99,
        payload: {
          action: 'quick_draw_cyan',
          fromZone: 'garbageCards',
          cardInstanceId: ctx.sourceCardInstanceId,
          optional: true,
        },
      });
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        '「疾風のワイバーン」の効果誘発！キャンバスに描くか選択できます。'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
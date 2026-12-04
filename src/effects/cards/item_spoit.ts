import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SPOIT,
  displayName: 'スポイト',
  requiresTarget: 'any_illust',
  description:
    'キャンバスにあるイラスト1枚のライフから絵具2枚を選んで持ち主のパレットに裏側で置く。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'opponent',
        allowHaikei: true,
        predicate: (illust) => illust.attachedPaints.length > 0,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「スポイト」の対象となるイラストをキャンバスから1枚選択してください。',
        };
      }
      const res = ctx.helpers.removePaintsFromIllustration(
        ctx.state,
        target.owner,
        target.illust.instanceId,
        2,
        'owner_palette_facedown',
        ctx.selectedIds
      );
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「スポイト」で「${tName}」のライフから絵具${res.removedCount}枚を持ち主のパレットへ裏側で移した。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
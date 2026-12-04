import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.MIZUIRI_BAKETSU,
  displayName: '水入りバケツ',
  requiresTarget: 'any_illust',
  description:
    'キャンバスにあるイラスト1枚に追加で貼られてあるふせんおよびシールをすべて剥がす。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'opponent',
        allowHaikei: true,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「水入りバケツ」の対象となるイラストをキャンバスから1枚選択してください。',
        };
      }
      const res = ctx.helpers.stripAddedNotesAndStickers(
        ctx.state,
        target.owner,
        target.illust.instanceId
      );
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「水入りバケツ」で「${tName}」から追加ふせん${res.removedNotes}枚・追加効果${res.removedMods}個・シール${res.removedStickers}枚をすべて剥がした。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
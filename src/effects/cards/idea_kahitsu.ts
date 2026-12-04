import type { CardEffectDefinition, GameState } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KAHITSU,
  displayName: '加筆',
  requiresTarget: 'any_illust',
  description:
    'キャンバスにあるイラスト1枚のライフに、自分のパレットにある絵具を好きな枚数加える。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'own',
        allowHaikei: true,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「加筆」で絵具を加えるイラストをキャンバスから1枚選択してください。',
        };
      }
      const paletteIds = ctx.selectedIds ?? [];
      if (paletteIds.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: '「加筆」で加える絵具をパレットから1枚以上選択してください。',
        };
      }
      const nextState = JSON.parse(JSON.stringify(ctx.state)) as GameState;
      const idSet = new Set(paletteIds);
      const actorP = nextState.players[ctx.actor];
      const moved = actorP.palette.filter((p) => idSet.has(p.instanceId));
      if (moved.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: '選択された絵具がパレットに見つかりません。',
        };
      }
      actorP.palette = actorP.palette.filter((p) => !idSet.has(p.instanceId));

      let next = ctx.helpers.addPaintsToIllustration(
        nextState,
        target.owner,
        target.illust.instanceId,
        moved
      );
      const cap = moved.reduce((s, p) => s + p.baseCapacity, 0);
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「加筆」で「${tName}」のライフに絵具${moved.length}枚（合計容量+${cap}）を加えた！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
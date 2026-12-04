import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.POWER_MAGENTA,
  displayName: '紫色の力',
  requiresTarget: 'none',
  description:
    '自分のゴミ箱から封彩された絵具を容量の合計が6になるように選んで表側にする。',
  triggers: {
    onUse: (ctx) => {
      const res = ctx.helpers.unsealExactCapacityFromGarbage(
        ctx.state,
        ctx.actor,
        6,
        ctx.selectedIds
      );
      if (!res.ok) {
        return {
          ok: false,
          state: ctx.state,
          error:
            res.error ??
            'ゴミ箱の封彩済み絵具から合計容量ちょうど6を選べないため使用できません。',
        };
      }
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        '「紫色の力」でゴミ箱の封彩済み絵具（合計容量6）を表側に戻した！'
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
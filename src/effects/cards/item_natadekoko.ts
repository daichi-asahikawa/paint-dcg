import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.NATADEKOKO,
  displayName: 'なたでここ',
  requiresTarget: 'none',
  description:
    'ライフの中から絵具を容量が合計で4以下になるように選んでパレットに裏側で置く。',
  triggers: {
    onUse: (ctx) => {
      const res = ctx.helpers.searchLifePaintsToPaletteFaceDown(
        ctx.state,
        ctx.actor,
        4,
        ctx.selectedIds
      );
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「なたでここ」でライフから絵具${res.movedCount}枚（合計容量${res.movedCapacity}）をパレットに裏側で置いた。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
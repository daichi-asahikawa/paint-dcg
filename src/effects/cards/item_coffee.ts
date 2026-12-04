import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.COFFEE,
  displayName: 'コーヒー',
  requiresTarget: 'none',
  description: 'パレットにある裏側の絵具を2枚まで選んで表側にする。',
  triggers: {
    onUse: (ctx) => {
      const res = ctx.helpers.flipFaceDownPalettePaintsUp(
        ctx.state,
        ctx.actor,
        2,
        ctx.selectedIds
      );
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        `「コーヒー」でパレットの裏側絵具 ${res.flippedCount} 枚を表側にした。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
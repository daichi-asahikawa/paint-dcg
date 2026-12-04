import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SUTEKI_NA_STICK,
  displayName: 'すてきなステッキ',
  requiresTarget: 'own_illust',
  description:
    'このイラストの攻撃ふせんの値は、キャンバスにある「まほう」シールの枚数と同じである。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
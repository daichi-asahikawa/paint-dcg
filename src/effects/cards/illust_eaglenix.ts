import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.EAGLENIX,
  displayName: 'イグルニクス',
  requiresTarget: 'none',
  description: 'このイラストの攻撃ふせんの値は、自分の手札の枚数と同じである。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
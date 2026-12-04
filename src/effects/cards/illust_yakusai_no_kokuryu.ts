import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.YAKUSAI_NO_KOKURYU,
  displayName: '厄災の黒龍',
  requiresTarget: 'none',
  description: 'このイラストの攻撃は防御ふせんを無視する。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
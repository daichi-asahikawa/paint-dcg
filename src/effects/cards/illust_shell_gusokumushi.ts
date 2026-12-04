import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SHELL_GUSOKUMUSHI,
  displayName: 'シェルグソクムシ',
  requiresTarget: 'none',
  description:
    'このイラストがダメージを受けた場合、この効果ふせんを剥がすことでダメージを無効にできる。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
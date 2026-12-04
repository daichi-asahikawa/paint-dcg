import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.AKKI_REISHOU,
  displayName: '悪鬼霊障',
  requiresTarget: 'own_illust',
  description:
    'このイラストは「おばけ」タグふせんが貼られているイラストにのみ描き足すことができる。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
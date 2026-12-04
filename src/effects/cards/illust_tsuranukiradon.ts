import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.TSURANUKIRADON,
  displayName: 'ツラヌキラドン',
  requiresTarget: 'none',
  description:
    'このイラストは相手のイラストの有無に関わらずイラストレーターに攻撃できる。その場合の攻撃によるダメージは1となる。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
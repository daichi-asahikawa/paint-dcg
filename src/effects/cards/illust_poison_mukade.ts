import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.POISON_MUKADE,
  displayName: 'ぽいずんむかで',
  requiresTarget: 'none',
  description:
    'このイラストの攻撃によってライフからゴミ箱に送られる絵具は封彩される。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
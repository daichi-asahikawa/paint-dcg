import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.TENKAI_NO_KYOSHINZOU,
  displayName: '天界の巨神像',
  requiresTarget: 'none',
  description:
    'このイラストに「わっか」シールが貼られていない場合、このイラストは攻撃できない。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
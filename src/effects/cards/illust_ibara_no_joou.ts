import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.IBARA_NO_JOOU,
  displayName: '茨の女王',
  requiresTarget: 'none',
  description:
    'このイラストに攻撃したイラストに「2」のダメージを与える。この効果によるダメージは防御ふせんを無視する。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
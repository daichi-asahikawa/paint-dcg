import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.BUSHIN_YAMATO,
  displayName: '武神ヤマト',
  requiresTarget: 'none',
  description:
    'このイラストにある「かきたし」イラストすべてに「1」の攻撃ふせんを1枚貼る。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
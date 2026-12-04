import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.CHARIOT,
  displayName: 'チャリオット',
  requiresTarget: 'none',
  description: 'このイラストは相手のイラストすべてに1回ずつ攻撃できる。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
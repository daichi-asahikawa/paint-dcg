import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.JEANNE_D_ARC,
  displayName: 'ジャンヌダルク',
  requiresTarget: 'none',
  description:
    '「わっか」シールが貼られている自分のイラストすべてに「1」の攻撃ふせんと防御ふせんを貼る。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
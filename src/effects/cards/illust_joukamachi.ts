import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.JOUKAMACHI,
  displayName: '城下町',
  requiresTarget: 'none',
  description:
    '自分のイラストがダメージを受けた場合、そのイラストに貼られている「バトル」シールを1枚剥がすごとに受けるダメージを2減らすことができる。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
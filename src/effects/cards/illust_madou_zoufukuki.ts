import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.MADOU_ZOUFUKUKI,
  displayName: '魔導増幅機',
  requiresTarget: 'none',
  description:
    '自分が使用する、ダメージを与える効果ダメージの値は「このイラストに貼られている「まほう」シールの枚数」分プラスされる。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
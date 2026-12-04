import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.KEIKOKU,
  displayName: '渓谷',
  requiresTarget: 'none',
  description:
    'イラストによる攻撃によってイラストがゴミ箱に捨てられた場合、捨てられた側のイラストレーターに「攻撃側のイラストの「ドラゴン」シールの枚数」のダメージを与える。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.TEN_NO_IZUMI,
  displayName: '天の泉',
  requiresTarget: 'none',
  description:
    'キャンバスに白絵具のみを使用してイラストが描かれた場合、それに「わっか」シールを1枚貼る。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
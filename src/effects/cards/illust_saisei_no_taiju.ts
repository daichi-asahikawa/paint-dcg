import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.SAISEI_NO_TAIJU,
  displayName: '再生の大樹',
  requiresTarget: 'none',
  description:
    '自分のイラストがキャンバスからゴミ箱に捨てられた場合、そのイラストに貼られていた「はっぱ」シールの枚数だけ、自分のゴミ箱から絵具を選んでパレットに裏側で加える。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
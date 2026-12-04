import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.MEITOU_HACHIMONJI,
  displayName: '名刀「八文字」',
  requiresTarget: 'own_illust',
  description:
    'このイラストは「戦士」タグふせんがあるイラストにのみ描き足せる。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
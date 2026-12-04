import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.HYAKKI_YAKOU,
  displayName: '百鬼夜行',
  requiresTarget: 'none',
  description:
    'このイラストに「たましい」シールが貼られている限り、イラストレーター全員のパレットにあるトークン絵具の色を紫色として扱う。',
  triggers: {
    continuous: (ctx) => ({ ok: true, state: ctx.state }),
  },
};

export default effect;
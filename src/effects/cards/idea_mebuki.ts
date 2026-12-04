import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';

const effect: CardEffectDefinition = {
  key: CARD_IDS.MEBUKI,
  displayName: '芽吹き',
  requiresTarget: 'none',
  description:
    'ライフの上から絵具1枚をめくる。それが緑絵具だった場合、パレットに裏側で置く。違った場合は封彩する。',
  triggers: {
    onUse: (ctx) => {
      if (ctx.state.players[ctx.actor].life.length === 0) {
        return {
          ok: false,
          state: ctx.state,
          error: 'ライフが残っていないため「芽吹き」を使用できません。',
        };
      }
      const res = ctx.helpers.revealTopLifeAndBranch(
        ctx.state,
        ctx.actor,
        'green'
      );
      const paintLabel = res.paint
        ? `${res.paint.color}:${res.paint.baseCapacity}`
        : 'なし';
      const next = ctx.helpers.appendLog(
        res.state,
        ctx.actor,
        res.matched
          ? `「芽吹き」成功！めくった緑絵具（${paintLabel}）をパレットに裏側で置いた。`
          : `「芽吹き」失敗…めくった絵具（${paintLabel}）は緑絵具ではないため封彩された。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
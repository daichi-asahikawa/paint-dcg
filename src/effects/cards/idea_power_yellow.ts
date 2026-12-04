import type { CardEffectDefinition } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { findIllustAnywhere } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.POWER_YELLOW,
  displayName: '黄色の力',
  requiresTarget: 'illust_or_player',
  description:
    'キャンバスにあるイラスト1枚かイラストレーター1人に「1」の貫通ダメージを与える。',
  triggers: {
    onUse: (ctx) => {
      const bonus = ctx.helpers.getEffectDamageBonus(ctx.state, ctx.actor);
      const dmg = 1 + bonus;

      if (ctx.targetIllustId) {
        const target = findIllustAnywhere(
          ctx.state,
          ctx.targetIllustId,
          ctx.targetOwner
        );
        if (!target) {
          return {
            ok: false,
            state: ctx.state,
            error: '指定された対象イラストが見つかりません。',
          };
        }
        const tName =
          ctx.helpers.getCardDef(target.illust.cardId)?.name ??
          target.illust.cardId;
        let next = ctx.helpers.dealDamageToIllustration(
          ctx.state,
          target.owner,
          target.illust.instanceId,
          dmg,
          { pierce: true, isEffectDamage: true, sourceOwner: ctx.actor }
        );
        next = ctx.helpers.appendLog(
          next,
          ctx.actor,
          `「黄色の力」で「${tName}」に${dmg}の貫通ダメージ！`
        );
        return { ok: true, state: next };
      }

      const targetPlayer =
        ctx.targetOwner ?? ctx.helpers.getOpponentId(ctx.actor);
      let next = ctx.helpers.dealDamageToIllustrator(
        ctx.state,
        targetPlayer,
        dmg,
        { isEffectDamage: true, sourceOwner: ctx.actor }
      );
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「黄色の力」で ${targetPlayer.toUpperCase()} に${dmg}の貫通ダメージ！`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
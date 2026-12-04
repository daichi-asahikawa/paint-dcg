import type { CardEffectDefinition, PlayerId } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isCreatureIllustration, resolveOwnCanvasIllust } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.DRAGO_DISASTER,
  displayName: 'ドラゴディザスター',
  requiresTarget: 'own_illust',
  description:
    'キャンバスにある「ドラゴン」タグふせんがある自分の「いきもの」イラスト1枚の攻撃ふせんの合計分のダメージをそれ以外のイラストすべてに与える。',
  triggers: {
    onUse: (ctx) => {
      const sourceDragon = resolveOwnCanvasIllust(ctx, {
        allowHaikei: false,
        predicate: (illust) => {
          const def = ctx.helpers.getCardDef(illust.cardId);
          return Boolean(
            def?.tags.includes('ドラゴン') && isCreatureIllustration(def)
          );
        },
      });
      if (!sourceDragon) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「ドラゴディザスター」の参照元となる自分の「ドラゴン」イラストを1枚選択してください。',
        };
      }

      const stats = ctx.helpers.computeStats(ctx.state, sourceDragon.illust);
      const bonus = ctx.helpers.getEffectDamageBonus(ctx.state, ctx.actor);
      const totalDamage = stats.atk + bonus;
      const dName =
        ctx.helpers.getCardDef(sourceDragon.illust.cardId)?.name ??
        sourceDragon.illust.cardId;

      const targets: Array<{ owner: PlayerId; id: string }> = [];
      for (const pid of ['p1', 'p2'] as const) {
        for (const c of ctx.state.players[pid].canvas) {
          if (c.instanceId === sourceDragon.illust.instanceId) continue;
          targets.push({ owner: pid, id: c.instanceId });
        }
      }

      let next = ctx.helpers.appendLog(
        ctx.state,
        ctx.actor,
        `「ドラゴディザスター」！「${dName}」の攻撃力（${stats.atk}${bonus > 0 ? `+魔導増幅${bonus}` : ''}）分のダメージをそれ以外の全イラストへ与える！`
      );
      for (const t of targets) {
        next = ctx.helpers.dealDamageToIllustration(
          next,
          t.owner,
          t.id,
          totalDamage,
          { pierce: false, isEffectDamage: true, sourceOwner: ctx.actor }
        );
      }
      return { ok: true, state: next };
    },
  },
};

export default effect;
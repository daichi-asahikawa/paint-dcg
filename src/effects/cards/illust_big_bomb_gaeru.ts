import type { CardEffectDefinition, PlayerId } from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { isEffectActive } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.BIG_BOMB_GAERU,
  displayName: 'ビッグボムガエル',
  requiresTarget: 'none',
  description:
    'このイラストがキャンバスからゴミ箱に捨てられた場合、キャンバスにあるイラストすべてに「4」のダメージを与える。',
  triggers: {
    onDestroy: (ctx) => {
      if (ctx.destroyedIllust && !isEffectActive(ctx.destroyedIllust)) {
        return { ok: true, state: ctx.state };
      }
      const bonus = ctx.helpers.getEffectDamageBonus(ctx.state, ctx.actor);
      const dmg = 4 + bonus;

      const targets: Array<{ owner: PlayerId; id: string }> = [];
      for (const pid of ['p1', 'p2'] as const) {
        for (const c of ctx.state.players[pid].canvas) {
          targets.push({ owner: pid, id: c.instanceId });
        }
      }

      let next = ctx.helpers.appendLog(
        ctx.state,
        ctx.actor,
        `「ビッグボムガエル」が大爆発！キャンバスの全イラストに${dmg}ダメージ！`
      );
      for (const t of targets) {
        next = ctx.helpers.dealDamageToIllustration(
          next,
          t.owner,
          t.id,
          dmg,
          { pierce: false, isEffectDamage: true, sourceOwner: ctx.actor }
        );
      }
      return { ok: true, state: next };
    },
  },
};

export default effect;
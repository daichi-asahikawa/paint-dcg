import {
  STICKER_DEFINITIONS,
  type CardEffectDefinition,
  type StickerId,
} from '../../types/paint';
import { CARD_IDS } from '../cardIds';
import { resolveAnyCanvasIllust, resolveAnyStickerId } from '../shared';

const effect: CardEffectDefinition = {
  key: CARD_IDS.DECO_SEAL_SHEET,
  displayName: 'デコシールシート',
  requiresTarget: 'any_illust',
  description: 'キャンバスにあるイラスト1枚に好きなシールを2枚貼る。',
  triggers: {
    onUse: (ctx) => {
      const target = resolveAnyCanvasIllust(ctx, {
        preferSide: 'own',
        allowHaikei: true,
      });
      if (!target) {
        return {
          ok: false,
          state: ctx.state,
          error:
            '「デコシールシート」を貼るイラストをキャンバスから1枚選択してください。',
        };
      }

      // selectedIds にシールID・名称が渡されていれば優先採用。未指定時は対象シナジーに応じた既定シールを2枚補完
      const chosenStickers: StickerId[] = [];
      if (ctx.selectedIds && ctx.selectedIds.length > 0) {
        for (const raw of ctx.selectedIds) {
          const s = resolveAnyStickerId(raw);
          if (s) chosenStickers.push(s);
          if (chosenStickers.length >= 2) break;
        }
      }
      if (chosenStickers.length < 2) {
        let fallback: StickerId = 'magic';
        const tid = target.illust.cardId;
        const targetDef = ctx.helpers.getCardDef(tid);
        if (
          tid === CARD_IDS.TENKAI_NO_KYOSHINZOU ||
          tid === CARD_IDS.JEANNE_D_ARC ||
          targetDef?.tags.includes('天使')
        ) {
          fallback = 'sticker_4';
        } else if (
          tid === CARD_IDS.KEIKOKU ||
          targetDef?.tags.includes('ドラゴン')
        ) {
          fallback = 'sticker_5';
        } else if (tid === CARD_IDS.JOUKAMACHI) {
          fallback = 'battle';
        } else if (tid === CARD_IDS.SAISEI_NO_TAIJU) {
          fallback = 'forest';
        } else if (tid === CARD_IDS.NYUUDOUGUMO) {
          fallback = 'sticker_6';
        } else if (tid === CARD_IDS.HYAKKI_YAKOU) {
          fallback = 'sticker_7';
        }
        while (chosenStickers.length < 2) {
          chosenStickers.push(fallback);
        }
      }

      let next = ctx.state;
      for (const s of chosenStickers) {
        next = ctx.helpers.attachSticker(
          next,
          target.owner,
          target.illust.instanceId,
          s
        );
      }
      const tName =
        ctx.helpers.getCardDef(target.illust.cardId)?.name ??
        target.illust.cardId;
      const label = chosenStickers
        .map((s) => `「${STICKER_DEFINITIONS[s].name}」`)
        .join('・');
      next = ctx.helpers.appendLog(
        next,
        ctx.actor,
        `「デコシールシート」で「${tName}」に${label}シールを2枚貼った。`
      );
      return { ok: true, state: next };
    },
  },
};

export default effect;
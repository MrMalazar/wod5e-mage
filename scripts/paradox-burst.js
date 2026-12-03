import { MODULE_ID } from "./constants.js";
import { getMagickBalance } from "./magick-balance.js";
import { renderRollNote } from "./roll-card.js";

/**
 * Lo Scoppio del Paradosso (il Sistema, voce Scoppio): il Contraccolpo che
 * parte dalla Ruota invece che da un lancio. Dalla parola PARADOSSO sulla
 * Ruota si tirano SOLO i dadi rossi, tanti quante le celle di Paradosso. Se
 * esce un occhio (un 1 o un 10) arriva un'Ustione pari alla soglia
 * dell'ultimo incantesimo del mago: la soglia si chiede nella finestra,
 * proposta dall'ultimo lancio. L'Ustione la prende il Narratore, come ogni
 * Ustione (ustione.js): punti di Paradosso nella sua riserva, e la Ruota si
 * scarica di altrettanti punti, fino al pavimento.
 */

/** I tipi di effetto di un incantesimo, scritti sulle voci del Grimorio. */
export const EFFECT_KINDS = Object.freeze(["", "physical", "mental", "variable"]);

export function normalizeEffectKind(value) {
  const kind = String(value ?? "");
  return EFFECT_KINDS.includes(kind) ? kind : "";
}

/** La riga di un'Ustione segnata sulla Salute, per le carte già in chat: quanto è andato dove, e quanto ha scaricato la Ruota. */
export function ustioneText(applied, format) {
  // Solo le parti che ci sono: «3 fisici (1 aggravato), 2 mentali».
  const parts = [];
  const physical = applied.pa + applied.ps;
  const mental = applied.ma + applied.ms;
  if (physical > 0) {
    let text = physical === 1 ? format("WOD5E_MAGE.Burst.PhysicalOne", { n: physical }) : format("WOD5E_MAGE.Burst.Physical", { n: physical });
    if (applied.pa > 0) text += ` (${applied.pa === 1 ? format("WOD5E_MAGE.Burst.AggravatedOne", { n: applied.pa }) : format("WOD5E_MAGE.Burst.Aggravated", { n: applied.pa })})`;
    parts.push(text);
  }
  if (mental > 0) {
    let text = mental === 1 ? format("WOD5E_MAGE.Burst.MentalOne", { n: mental }) : format("WOD5E_MAGE.Burst.Mental", { n: mental });
    if (applied.ma > 0) text += ` (${applied.ma === 1 ? format("WOD5E_MAGE.Burst.AggravatedOne", { n: applied.ma }) : format("WOD5E_MAGE.Burst.Aggravated", { n: applied.ma })})`;
    parts.push(text);
  }
  return format("WOD5E_MAGE.Burst.Applied", {
    total: applied.applied,
    detail: parts.join(", "),
    discharged: applied.discharged
  });
}

/** La Ruota si scarica di un punto per punto dell'Ustione, mai sotto il pavimento. */
export function paradoxAfterBurst(paradox, damage, floor = 0) {
  const current = Math.max(Math.trunc(Number(paradox) || 0), 0);
  const bottom = Math.max(Math.trunc(Number(floor) || 0), 0);
  return Math.max(current - Math.max(Math.trunc(Number(damage) || 0), 0), bottom);
}

export async function onParadoxBurst(event) {
  event?.preventDefault?.();
  const actor = this.actor;
  if (!actor.isOwner) {
    ui.notifications.warn(game.i18n.format("WOD5E.Notifications.NoSufficientPermission", { string: actor.name }));
    return;
  }
  const balance = getMagickBalance(actor);
  if (balance.paradox <= 0) {
    ui.notifications.warn(game.i18n.localize("WOD5E_MAGE.Burst.NoParadox"));
    return;
  }

  const suggested = Math.max(Math.trunc(Number(actor.getFlag(MODULE_ID, "lastThreshold")) || 0), 0);
  const answer = await foundry.applications.api.DialogV2.input({
    window: { title: game.i18n.localize("WOD5E_MAGE.Burst.Title") },
    classes: ["wod5e", "wod5e-mage", "mage", "wod5e-mage-roll-dialog"],
    content: `<div class="wod5e-mage-burst-ask">
      <label>${game.i18n.localize("WOD5E_MAGE.Burst.Threshold")}
        <input type="number" name="threshold" min="0" step="1" value="${suggested}" autofocus>
      </label>
      <p class="wod5e-mage-burst-dice">${game.i18n.format("WOD5E_MAGE.Burst.Dice", { dice: balance.paradox })}</p>
    </div>`,
    ok: { icon: "fas fa-dice", label: game.i18n.localize("WOD5E_MAGE.Burst.Roll") },
    buttons: [{ action: "cancel", icon: "fas fa-times", label: game.i18n.localize("WOD5E.Cancel") }]
  }).catch(() => null);
  if (!answer || answer === "cancel") return;
  const threshold = Math.max(Math.trunc(Number(answer.threshold) || 0), 0);
  // Niente livelli di Sfera (25/9 sera): i punti al Narratore sono la soglia.
  const sphereLevel = 0;

  // Il tiro dei soli rossi: se scoppia, la carta porta l'Ustione e il Narratore la prende.
  const { rollAreteWithParadox } = await import("./paradox-dice.js");
  const title = game.i18n.localize("WOD5E_MAGE.Burst.Title");
  try {
    await rollAreteWithParadox({
      actor,
      data: actor.system,
      pool: 0,
      threshold: 0,
      paradoxRating: balance.paradox,
      onlyParadox: true,
      burn: threshold,
      sphereLevel,
      title,
      flavor: renderRollNote(game.i18n.format("WOD5E_MAGE.Burst.Flavor", { dice: balance.paradox, threshold })),
      card: { symbols: [], burst: true }
    });
  } catch (error) {
    console.warn("wod5e-mage | Scoppio interrotto.", error);
  }
}

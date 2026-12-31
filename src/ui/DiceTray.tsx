import { formatDieFace, isHollowActive } from '../engine/dice';
import type { DieColor, RolledDie, Stance } from '../engine/types';
import { describeRolledDie } from './diceTooltips';
import { TacticalTooltip } from './TacticalTooltip';

interface DiceTrayProps {
  title: string;
  dice: RolledDie[];
  stance: Stance;
  subtitle?: string;
}

const COLOR_STYLES: Record<DieColor, string> = {
  yellow: 'bg-amber-400/20 border-amber-400/80 text-amber-200',
  red: 'bg-red-500/20 border-red-500/80 text-red-200',
  white: 'bg-zinc-100/15 border-zinc-200/75 text-zinc-100',
  blue: 'bg-sky-500/20 border-sky-400/80 text-sky-200',
};

export function DiceTray({ title, dice, stance, subtitle }: DiceTrayProps) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">{title}</span>
        {subtitle && <span className="text-[11px] text-zinc-400">{subtitle}</span>}
      </div>

      {dice.length === 0 ? (
        <div className="py-2 text-xs italic text-zinc-500">No dice rolled.</div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {dice.map((die) => {
            const hasHollow = die.face.icons.some((ic) => ic.hollow);
            const hollowActivated = hasHollow && isHollowActive(die.color, stance);
            const glyph = formatDieFace(die.face, stance, die.color);
            const tip = describeRolledDie(die, stance);

            return (
              <TacticalTooltip
                key={die.id}
                title={tip.title}
                badge={tip.badge}
                body={
                  <div className="space-y-1">
                    {tip.lines.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                }
                footer={tip.footer}
              >
                <div
                  aria-label={`${die.color.toUpperCase()} d8 — ${die.face.id}${hollowActivated ? ' (Activated by Stance)' : ''}${die.exchangedTo ? ` Exchanged to ${die.exchangedTo}` : ''}${die.rerolled ? ' (Focus Rerolled)' : ''}`}
                  className={`relative flex h-11 min-w-11 cursor-help flex-col items-center justify-center rounded-lg border-2 px-2 font-mono text-sm font-bold shadow-inner transition-transform ${COLOR_STYLES[die.color]} ${
                    hollowActivated ? 'ring-2 ring-amber-400/70 ring-offset-1 ring-offset-zinc-950' : ''
                  }`}
                >
                  <span className="leading-none">
                    {die.exchangedTo === 'heavy_hit'
                      ? '✸'
                      : die.exchangedTo === 'dodge'
                        ? '↪'
                        : die.exchangedTo === 'defense'
                          ? '🛡'
                          : glyph}
                  </span>
                  {hollowActivated && (
                    <span className="mt-0.5 text-[8px] font-sans font-bold uppercase tracking-tight text-amber-300">
                      STANCE
                    </span>
                  )}
                  {die.exchangedTo && (
                    <span className="mt-0.5 text-[8px] font-sans font-bold uppercase tracking-tight text-emerald-300">
                      EXCH
                    </span>
                  )}
                  {die.rerolled && (
                    <span className="absolute -right-1.5 -top-1.5 rounded-full bg-violet-600 px-1 text-[8px] font-bold text-white">
                      F
                    </span>
                  )}
                </div>
              </TacticalTooltip>
            );
          })}
        </div>
      )}
    </div>
  );
}

import type { ReactNode } from 'react';

interface Props {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  accent?: 'red' | 'green' | 'amber' | 'blue' | 'violet' | 'ink';
  suffix?: string;
}

const accentStyles: Record<NonNullable<Props['accent']>, string> = {
  red: 'bg-[#fff0ee] text-[#c62828]',
  green: 'bg-[#eaf6ef] text-[#2f855a]',
  amber: 'bg-[#fff6e5] text-[#b26a00]',
  blue: 'bg-[#edf4fb] text-[#2b6cb0]',
  violet: 'bg-[#f2effc] text-[#6253b7]',
  ink: 'bg-[#f1ebe5] text-[#5e4b3e]',
};

export default function StatCard({
  label,
  value,
  hint,
  icon,
  accent = 'red',
  suffix,
}: Props) {
  return (
    <div className="stat-card">
      <div className="relative z-10">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-[#8c7a6c]">{label}</span>
          {icon && (
            <span className={`grid h-8 w-8 place-items-center rounded-lg text-sm ${accentStyles[accent]}`}>
              {icon}
            </span>
          )}
        </div>
        <div className="mt-3 flex items-baseline gap-1">
          <span className="stat-value">{value}</span>
          {suffix && <span className="text-[11px] text-[#9a8879]">{suffix}</span>}
        </div>
        {hint && <div className="mt-2 text-[10px] leading-4 text-[#a39183]">{hint}</div>}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

interface Props {
  endAt: string | null;
  compact?: boolean;
}

function remainingParts(target: string | null) {
  if (!target) return { hours: 0, minutes: 0, seconds: 0, ended: true };
  const diff = dayjs.utc(target).valueOf() - Date.now();
  if (diff <= 0) return { hours: 0, minutes: 0, seconds: 0, ended: true };
  const totalSeconds = Math.floor(diff / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    ended: false,
  };
}

export default function Countdown({ endAt, compact = false }: Props) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const parts = useMemo(() => remainingParts(endAt), [endAt, now]);
  const pad = (value: number) => String(value).padStart(2, '0');

  if (parts.ended) {
    return <span className="text-xs font-semibold text-brand-muted">セール終了</span>;
  }

  return (
    <span className={`countdown-box ${compact ? '!px-2.5 !py-1.5 !text-xs' : ''}`}>
      <span>終了まで</span>
      {pad(parts.hours)}:{pad(parts.minutes)}:{pad(parts.seconds)}
    </span>
  );
}

interface Props {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
}

export default function Sparkline({
  values,
  width = 320,
  height = 88,
  color = '#c62828',
}: Props) {
  if (!values.length) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-[#e5d7ca] text-[10px] text-[#a08d7e]"
        style={{ height }}
      >
        等待监控采样…
      </div>
    );
  }
  const pad = 6;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1);
  const usableWidth = width - pad * 2;
  const usableHeight = height - pad * 2;
  const points = values.map((value, index) => {
    const x = values.length === 1 ? pad : pad + (index / (values.length - 1)) * usableWidth;
    const y = pad + usableHeight - ((value - min) / span) * usableHeight;
    return [x, y] as const;
  });
  const line = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
  const area = `${line} L${points[points.length - 1][0]},${height - pad} L${points[0][0]},${height - pad} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label="库存变化曲线">
      <defs>
        <linearGradient id="sparkFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="#eadfd3" strokeWidth="1" />
      <path d={area} fill="url(#sparkFill)" />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      {points.slice(-1).map(([x, y]) => (
        <g key="last">
          <circle cx={x} cy={y} r="5" fill="white" stroke={color} strokeWidth="2" />
          <text x={x - 6} y={Math.max(y - 10, 11)} textAnchor="end" fontSize="10" fill={color} fontWeight="700">
            {values[values.length - 1]}
          </text>
        </g>
      ))}
    </svg>
  );
}

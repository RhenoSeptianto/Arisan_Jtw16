import { useMemo } from 'react';

export interface RouletteSlice {
  id: string;
  label: string;
}

interface RouletteWheelProps {
  slices: RouletteSlice[];
  rotationDeg: number;
  isSpinning: boolean;
}

const SLICE_COLORS = [
  '#0f2142', // navy-900
  '#059669', // emerald-600
  '#1f4b91', // navy-600
  '#d97706', // amber-600
  '#152e5c', // navy-800
  '#10b981', // emerald-500
  '#2f62ae', // navy-500
  '#0d9488', // teal-600
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlicePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export function RouletteWheel({ slices, rotationDeg, isSpinning }: RouletteWheelProps) {
  const count = Math.max(1, slices.length);
  const sliceAngle = 360 / count;

  const renderedSlices = useMemo(() => {
    if (slices.length === 0) return [];
    if (slices.length === 1) {
      return [
        {
          id: slices[0].id,
          label: slices[0].label,
          color: SLICE_COLORS[0],
          midAngle: 0,
          path: '',
          isSingle: true,
        },
      ];
    }

    return slices.map((slice, idx) => {
      const startAngle = idx * sliceAngle;
      const endAngle = startAngle + sliceAngle;
      const midAngle = startAngle + sliceAngle / 2;
      return {
        id: slice.id,
        label: slice.label,
        color: SLICE_COLORS[idx % SLICE_COLORS.length],
        midAngle,
        path: describeSlicePath(160, 160, 150, startAngle, endAngle),
        isSingle: false,
      };
    });
  }, [slices, sliceAngle]);

  return (
    <div className="relative mx-auto flex w-full max-w-[320px] flex-col items-center">
      {/* Jarum Penunjuk Atas */}
      <div className="z-20 -mb-3 flex flex-col items-center drop-shadow-md">
        <div className="h-0 w-0 border-x-[12px] border-t-[22px] border-x-transparent border-t-amber-500" />
      </div>

      {/* Lingkaran Roda */}
      <div className="relative aspect-square w-full rounded-full p-1.5 shadow-xl ring-4 ring-navy-900/15">
        <svg
          viewBox="0 0 320 320"
          className="h-full w-full"
          style={{
            transform: `rotate(${rotationDeg}deg)`,
            transition: isSpinning
              ? 'transform 4.2s cubic-bezier(0.15, 0.85, 0.15, 1)'
              : 'transform 0.4s ease-out',
          }}
        >
          {renderedSlices.map((s) =>
            s.isSingle ? (
              <circle key={s.id} cx="160" cy="160" r="150" fill={s.color} />
            ) : (
              <g key={s.id}>
                <path d={s.path} fill={s.color} stroke="#ffffff" strokeWidth="1.5" />
                <text
                  x="160"
                  y="160"
                  fill="#ffffff"
                  fontSize={count > 18 ? '8' : count > 10 ? '9.5' : '11'}
                  fontWeight="700"
                  textAnchor="end"
                  dominantBaseline="middle"
                  transform={`rotate(${s.midAngle - 90}, 160, 160) translate(136, 0)`}
                >
                  {s.label.length > 14 ? `${s.label.slice(0, 13)}…` : s.label}
                </text>
              </g>
            ),
          )}

          {/* Pusat Roda */}
          <circle cx="160" cy="160" r="24" fill="#ffffff" stroke="#0f2142" strokeWidth="4" />
          <text
            x="160"
            y="161"
            fill="#0f2142"
            fontSize="9"
            fontWeight="800"
            textAnchor="middle"
            dominantBaseline="middle"
          >
            JTW16
          </text>
        </svg>
      </div>
    </div>
  );
}

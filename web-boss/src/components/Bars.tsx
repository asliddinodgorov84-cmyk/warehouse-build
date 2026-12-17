import { CSSProperties } from 'react';

export type BarPoint = {
  label: string;
  value: number;
  caption: string;
  hint?: string;
};

export function Bars({ points, ariaLabel }: { points: BarPoint[]; ariaLabel: string }) {
  const max = Math.max(...points.map((point) => point.value), 1);
  const ticks = [max, max / 2, 0];
  return (
    <div className="chart">
      <div className="axis" aria-hidden="true">
        {ticks.map((tick, index) => (
          <span key={index}>{Math.round(tick)}</span>
        ))}
      </div>
      <div className="bars" role="img" aria-label={ariaLabel} style={{ gridTemplateColumns: `repeat(${Math.max(points.length, 1)}, minmax(0, 1fr))` }}>
        {points.map((point, index) => {
          const height = point.value <= 0 ? 3 : Math.max(8, (point.value / max) * 100);
          return (
            <div className="bar" key={point.label}>
              <div className="track">
                <i className="sale" style={{ height: `${height}%`, '--i': index } as CSSProperties} />
              </div>
              <b>{point.label}</b>
              <span>{point.caption}</span>
              {point.hint && <span className="where">{point.hint}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

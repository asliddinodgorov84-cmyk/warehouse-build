export type SalePoint = {
  label: string;
  tons: number;
  amount: number;
  where: string;
  what: string;
  delta: number | null;
};

export function Bars({ points }: { points: SalePoint[] }) {
  const max = Math.max(...points.map((point) => point.tons), 1);
  const ticks = [max, max / 2, 0];
  return (
    <div className="chart">
      <div className="axis" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick}>{tick.toFixed(1)}</span>
        ))}
      </div>
      <div className="bars" role="img" aria-label="Продажи в тоннах за 7 дней">
        {points.map((point) => {
          const up = point.delta != null && point.delta > 0.0005;
          const down = point.delta != null && point.delta < -0.0005;
          const arrow = up ? '▲' : down ? '▼' : '●';
          const height = point.tons <= 0 ? 4 : Math.max(12, (point.tons / max) * 100);
          return (
            <div className="bar" key={point.label}>
              <div className="track">
                <i className="sale" style={{ height: `${height}%` }} />
              </div>
              <b>{point.label}</b>
              <span className="ton">{point.tons.toFixed(3)} т</span>
              <span className={up ? 'arrow up' : down ? 'arrow down' : 'arrow'}>
                {arrow} {point.delta == null ? '—' : `${Math.abs(point.delta).toFixed(3)}`}
              </span>
              <span className="sum">{point.amount.toLocaleString('ru-RU')}</span>
              <span className="where">{point.where}</span>
              <span className="what">{point.what}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Cards({ items }: { items: { label: string; value: string; hint?: string }[] }) {
  return (
    <section className="cards">
      {items.map((item) => (
        <article className="card" key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
          {item.hint && <span>{item.hint}</span>}
        </article>
      ))}
    </section>
  );
}

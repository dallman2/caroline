interface DepthSectionProps {
  depth: '03' | '02' | '01';
  label: string;
  title: string;
  description: string;
}

export function DepthSection({ depth, label, title, description }: DepthSectionProps) {
  return (
    <section className={`depth depth--${depth}`} data-depth={depth}>
      <div className="depth__content">
        <span className="depth__label">{label}</span>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </section>
  );
}

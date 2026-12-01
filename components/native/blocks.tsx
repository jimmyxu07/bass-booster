import { InlineText } from "./inline";

// Loose views over the approved page content, plus the small presentational
// blocks pages compose in their own order. Nothing here is a page layout:
// each page decides which blocks appear, and in what arrangement.
export type CtaView = { label: string; href: string; primary?: boolean; action?: string; product?: string };
export type ItemView = { title: string; body: string };
export type FaqView = { question: string; answer: string };
export type TableRow = { cells: string[]; recordKey?: string; observedAt?: string };
export type TableShape = {
  caption?: string;
  columns: string[];
  rows: TableRow[];
  lastCheckedAt?: string;
};
export type SecView = {
  id: string;
  title?: string;
  body?: string;
  items?: ItemView[];
  steps?: ItemView[];
  table?: TableShape;
};
export type ContentShape = {
  h1?: string;
  heroText?: string;
  sections?: SecView[];
  faq?: FaqView[];
  ctas?: CtaView[];
  schema?: { dateModified?: string; name?: string };
};

export function sectionsOf(content: ContentShape): SecView[] {
  return content.sections ?? [];
}
export function faqOf(content: ContentShape): FaqView[] {
  return content.faq ?? [];
}
export function ctasOf(content: ContentShape): CtaView[] {
  return content.ctas ?? [];
}
export function findSection(content: ContentShape, id: string): SecView | undefined {
  return sectionsOf(content).find((s) => s.id === id);
}

export function FaqList({ faq, heading, id }: { faq: FaqView[]; heading: string; id?: string }) {
  if (!faq.length) return null;
  return (
    <section className="section section-alt" id={id}>
      <h2>{heading}</h2>
      <div className="faq">
        {faq.map((f) => (
          <details key={f.question}>
            <summary>{f.question}</summary>
            <p>
              <InlineText text={f.answer} />
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function StepsList({ steps }: { steps: ItemView[] }) {
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={s.title}>
          <span className="step-n" aria-hidden="true">
            {i + 1}
          </span>
          <span className="step-body">
            <strong>{s.title}</strong> <InlineText text={s.body} />
          </span>
        </li>
      ))}
    </ol>
  );
}

export function ItemsList({ items, two }: { items: ItemView[]; two?: boolean }) {
  return (
    <div className={two ? "cards-grid-2" : "cards-grid"}>
      {items.map((it) => (
        <div className="plain-card" key={it.title}>
          <h3>{it.title}</h3>
          <p>
            <InlineText text={it.body} />
          </p>
        </div>
      ))}
    </div>
  );
}

export function TableBlock({ table }: { table: TableShape }) {
  return (
    <div className="table-scroll">
      <table className="table">
        {table.caption ? <caption className="table-caption">{table.caption}</caption> : null}
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={i} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>
              {r.cells.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={j}>{c}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PicFigure({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption?: string;
}) {
  return (
    <figure className="figure">
      <img src={src} alt={alt} loading="lazy" />
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

export function ClosingCta({ label, href }: { label: string; href: string }) {
  return (
    <section className="section closing">
      <a className="btn btn-primary" href={href}>
        {label}
      </a>
    </section>
  );
}

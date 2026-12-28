import type { PageImage, PageSection, PageTable } from "@/lib/content";
import { renderInlineCopy } from "@/lib/md-inline";

/** Measured sizes of the site's own pictures, so <img> holds its box while
 * the file loads. Content JSON carries no dimensions; src paths are stable. */
const IMAGE_DIMS: Record<string, [number, number]> = {
  "/images/section-workflow.png": [1880, 1059],
  "/images/section-local.png": [867, 1300],
  "/images/section-formats.png": [1880, 1253],
  "/images/hero-car-audio.png": [1880, 1251],
  "/images/contact-desk.png": [975, 1300],
};

/** One approved section's picture: the plan's image renders whole with its
 * credit — the source link the copy promises (credit + sourceUrl travel in
 * the content file, not in ui-strings). */
export function SectionPicture({ image, className }: { image?: PageImage; className?: string }) {
  if (!image || !image.src) return null;
  const dims = IMAGE_DIMS[image.src];
  const captionBits: React.ReactNode[] = [];
  if (image.caption) captionBits.push(image.caption);
  if (image.credit) {
    if (image.sourceUrl) {
      captionBits.push(
        <>
          {image.caption ? " " : ""}Photo:{" "}
          <a href={image.sourceUrl} rel="noopener">
            {image.credit}
          </a>
        </>,
      );
    } else {
      captionBits.push(`${image.caption ? " " : ""}Photo: ${image.credit}`);
    }
  }
  return (
    <figure className={className ? `section-figure ${className}` : "section-figure"}>
      <img src={image.src} alt={image.alt} width={dims?.[0]} height={dims?.[1]} loading="lazy" />
      {captionBits.length ? <figcaption>{captionBits}</figcaption> : null}
    </figure>
  );
}

/** One approved section's table: the fact table's rows carry cells (the
 * evidence ledger's status/recordKey stay out of the rendered page), and a
 * table whose copy carries lastCheckedAt states that date once, beside the
 * table. */
export function SectionTable({ table, keyPrefix }: { table: PageTable; keyPrefix: string }) {
  const checkedLabel = table.lastCheckedAt
    ? new Date(`${table.lastCheckedAt}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;
  return (
    <>
      <div className="table-scroll">
        <table className="compare-table">
          {table.caption ? <caption>{table.caption}</caption> : null}
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={row.cells[0] ?? i}>
                <th scope="row">{renderInlineCopy(row.cells[0], `${keyPrefix}-row-${i}`)}</th>
                {row.cells.slice(1).map((cell, j) => (
                  <td key={j}>{renderInlineCopy(cell, `${keyPrefix}-cell-${i}-${j}`)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt && checkedLabel ? (
        <p className="table-checked">
          Checked <time dateTime={table.lastCheckedAt}>{checkedLabel}</time>
        </p>
      ) : null}
    </>
  );
}

/** The section's body copy, one <p> per blank-line chunk, inline links and
 * emphasis rendered by the shared inline renderer. */
export function SectionBody({ body, keyPrefix }: { body?: string; keyPrefix: string }) {
  if (!body) return null;
  return (
    <>
      {body.split("\n\n").map((chunk, i) => (
        <p key={i}>{renderInlineCopy(chunk, `${keyPrefix}-${i}`)}</p>
      ))}
    </>
  );
}

export function SectionSteps({
  steps,
  keyPrefix,
  className = "steps",
}: {
  steps?: PageSection["steps"];
  keyPrefix: string;
  className?: string;
}) {
  if (!steps?.length) return null;
  return (
    <ol className={className}>
      {steps.map((step) => (
        <li key={step.title}>
          <b>{step.title}</b>
          {step.body ? (
            <span className="li-body">
              {renderInlineCopy(` ${step.body}`, `${keyPrefix}-step:${step.title.slice(0, 10)}`)}
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function SectionItems({
  items,
  keyPrefix,
  className = "points",
}: {
  /** Content items whose copy may carry no body (a bare lead-in list). */
  items?: { title: string; body?: string }[];
  keyPrefix: string;
  className?: string;
}) {
  if (!items?.length) return null;
  return (
    <ul className={className}>
      {items.map((item) => (
        <li key={item.title}>
          <b>{item.title}</b>
          {item.body ? (
            <span className="li-body">
              {renderInlineCopy(` ${item.body}`, `${keyPrefix}-item:${item.title.slice(0, 10)}`)}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

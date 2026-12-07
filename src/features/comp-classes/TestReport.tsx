import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CompClassTestReport } from "./comp-classes-api";

const AREA =
  "w-full rounded-(--radius-control) border border-line bg-surface px-2 py-1 font-mono text-data whitespace-pre";
const SECTION = "flex flex-col gap-2";

/** The report of the tests of a class: why it does not load, or each test, failures first. */
export function TestReport({
  report,
  stale,
  onShow,
}: {
  report: CompClassTestReport;
  stale: boolean;
  /** Shows a test in the source, by its name. */
  onShow?: (name: string) => void;
}) {
  const { t } = useTranslation();
  const failed = report.tests.filter((r) => !r.ok);
  const sorted = [...failed, ...report.tests.filter((r) => r.ok)];
  return (
    <section className={SECTION} aria-live="polite">
      <h3 className="font-medium">
        {report.ok ? (
          <span className="text-state-up">
            <span aria-hidden="true">✓</span>{" "}
            {t("compClasses.report.passed", { count: report.tests.length })}
          </span>
        ) : report.error !== undefined ? (
          <span className="text-state-down">
            <span aria-hidden="true">■</span> {t("compClasses.report.refused")}
          </span>
        ) : (
          <span className="text-state-down">
            <span aria-hidden="true">■</span>{" "}
            {t("compClasses.report.failed", { count: failed.length, total: report.tests.length })}
          </span>
        )}
        {stale && <span className="ml-2 text-ink-muted">{t("compClasses.report.stale")}</span>}
      </h3>
      {report.error !== undefined && (
        <pre className={`${AREA} overflow-x-auto text-state-down`}>{report.error}</pre>
      )}
      {sorted.length > 0 && (
        <ul className="flex flex-col gap-2">
          {sorted.map((r, i) => (
            <li key={`${r.name}-${String(i)}`}>
              <TestLine result={r} onShow={onShow} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const EXIT = ["OK", "NOK", "NA"];

function TestLine({
  result,
  onShow,
}: {
  result: CompClassTestReport["tests"][number];
  onShow?: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(!result.ok);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
        className={`flex items-center gap-2 text-left hover:underline ${result.ok ? "" : "text-state-down"}`}
      >
        <span aria-hidden="true">{result.ok ? "✓" : "■"}</span>
        <span>{result.name}</span>
        <span className="text-ink-muted">→ {EXIT[result.got] ?? String(result.got)}</span>
      </button>
      {onShow !== undefined && !result.ok && (
        <button
          type="button"
          onClick={() => {
            onShow(result.name);
          }}
          className="ml-5 text-accent hover:underline"
        >
          {t("compClasses.report.show")}
        </button>
      )}
      {open && (
        <div className="mt-1 ml-5 flex flex-col gap-1">
          {(result.failures ?? []).map((f, i) => (
            <pre key={i} className="font-mono text-data whitespace-pre-wrap text-state-down">
              {f}
            </pre>
          ))}
          {result.output !== "" ? (
            <pre className={`${AREA} overflow-x-auto`}>{result.output}</pre>
          ) : (
            <p className="text-ink-muted">{t("compClasses.report.noOutput")}</p>
          )}
        </div>
      )}
    </div>
  );
}

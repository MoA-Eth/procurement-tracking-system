"use client";

import { useState } from "react";
import { X } from "lucide-react";

interface ReportChartModalProps {
  reportTitle: string;
  records: object[];
  onClose: () => void;
}

interface ChartMetric {
  key: string;
  label: string;
}

const recordLabelFields = [
  "activityReference",
  "refNo",
  "contractNo",
  "projectCodeAndName",
  "projectCode",
  "officerName",
  "organizationUnit",
  "supplierName",
  "description",
  "planTitle",
];

function getRecordLabel(record: object, index: number): string {
  const values = record as Record<string, unknown>;
  const label = recordLabelFields
    .map((field) => values[field])
    .find((value) => typeof value === "string" && value.trim());

  return typeof label === "string" ? label : `Record ${index + 1}`;
}

function parseNumericValue(rawValue: unknown): number | undefined {
  if (typeof rawValue === "number") {
    return Number.isFinite(rawValue) ? rawValue : undefined;
  }
  if (typeof rawValue !== "string") return undefined;

  const value = rawValue.trim();
  if (!/^-?[\d,]+(?:\.\d+)?\s*(?:%|days?)?$/i.test(value)) {
    return undefined;
  }

  const parsed = Number(value.replace(/[,\s%]|days?/gi, ""));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatMetricLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
}

function getAvailableMetrics(records: object[]): ChartMetric[] {
  const keys = new Set<string>();
  records.forEach((record) => {
    Object.entries(record as Record<string, unknown>).forEach(([key, value]) => {
      if (
        key !== "id" &&
        key !== "rowNo" &&
        !/date|time/i.test(key) &&
        parseNumericValue(value) !== undefined
      ) {
        keys.add(key);
      }
    });
  });

  return Array.from(keys, (key) => ({ key, label: formatMetricLabel(key) }));
}

export function ReportChartModal({
  reportTitle,
  records,
  onClose,
}: ReportChartModalProps) {
  const metrics = getAvailableMetrics(records);
  const [selectedMetric, setSelectedMetric] = useState("");
  const activeMetric = metrics.some((metric) => metric.key === selectedMetric)
    ? selectedMetric
    : metrics[0]?.key ?? "";
  const values = records.map((record) =>
    parseNumericValue((record as Record<string, unknown>)[activeMetric]),
  );
  const maximum = Math.max(...values.map((value) => Math.abs(value ?? 0)), 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-chart-title"
        className="w-full max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="report-chart-title"
              className="text-base font-semibold text-slate-900"
            >
              Filtered records chart
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {reportTitle} · {records.length} filtered record
              {records.length === 1 ? "" : "s"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chart dialog"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto px-5 py-4">
          {metrics.length > 0 ? (
            <>
              <div>
                <label
                  htmlFor="chart-metric"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Compare records by
                </label>
                <select
                  id="chart-metric"
                  value={activeMetric}
                  onChange={(event) => setSelectedMetric(event.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                >
                  {metrics.map((metric) => (
                    <option key={metric.key} value={metric.key}>
                      {metric.label}
                    </option>
                  ))}
                </select>
              </div>
              <div
                aria-label={`${formatMetricLabel(activeMetric)} chart for ${records.length} filtered records`}
                className="space-y-3"
              >
                {records.map((record, index) => {
                  const value = values[index];
                  if (value === undefined) return null;

                  const width =
                    maximum === 0
                      ? 0
                      : Math.max(2, (Math.abs(value) / maximum) * 100);
                  const recordId = (record as Record<string, unknown>).id;

                  return (
                    <div
                      key={`${recordId ?? "record"}-${index}`}
                      className="grid grid-cols-[minmax(6rem,12rem)_1fr_auto] items-center gap-3"
                    >
                      <span
                        className="truncate text-xs text-slate-600"
                        title={getRecordLabel(record, index)}
                      >
                        {getRecordLabel(record, index)}
                      </span>
                      <div className="h-3 overflow-hidden rounded-sm bg-slate-100">
                        <div
                          className="h-full rounded-sm bg-[#00843D] transition-[width]"
                          style={{ width: `${width}%` }}
                        />
                      </div>
                      <span className="min-w-16 text-right text-xs font-semibold tabular-nums text-slate-800">
                        {value.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="rounded-md bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              The filtered records have no numeric fields to chart.
            </p>
          )}
        </div>

        <footer className="flex justify-end border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Done
          </button>
        </footer>
      </section>
    </div>
  );
}

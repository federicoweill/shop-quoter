"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ratesConfig from "@/src/data/rates.json";
import type {
  BudgetResourceAssignment,
  BudgetScenario,
  TimeUnit,
} from "@/src/types/budget";
import {
  calculateBillableHours,
  calculateLineItemCost,
  calculateScenarioSummary,
} from "@/src/lib/calculations";

type FteOptionConfig = { label: string; value: number };
type ProjectTypeConfig = { id: string; name: string };
type ResourceConfig = { id: string; name: string; rates: Record<string, number> };

// Extends BudgetScenario with UI-only scenario settings
type ScenarioState = BudgetScenario & { projectTypeId: string; discountPercentage: number };

// Custom resources are budget-level and saved to localStorage
type CustomResource = {
  id: string;
  name: string;
  hourlyRate: number;
};

const TIME_UNITS: TimeUnit[] = ["hours", "days", "weeks"];

const fteOptions = ratesConfig.fteOptions as FteOptionConfig[];
const projectTypes = ratesConfig.projectTypes as ProjectTypeConfig[];
const resources = ratesConfig.resources as ResourceConfig[];

const fmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

// ─── Style tokens ────────────────────────────────────────────────────────────

const INPUT =
  "bg-zinc-950/80 border border-zinc-800/90 rounded-md px-2.5 py-1.5 text-sm text-zinc-100 placeholder-zinc-600 shadow-inner shadow-black/10 focus:outline-none focus:border-cyan-400/70 focus:ring-1 focus:ring-cyan-400/25 transition-colors";
const SELECT = INPUT + " appearance-none pr-8 bg-no-repeat bg-right";
const BTN_PRIMARY =
  "inline-flex items-center justify-center bg-cyan-400 hover:bg-cyan-300 text-zinc-950 font-semibold px-3 py-1.5 rounded-md text-sm shadow-sm shadow-cyan-950/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors";
const BTN_GHOST =
  "inline-flex items-center justify-center border border-zinc-800/90 bg-zinc-950/35 hover:border-zinc-700 hover:bg-zinc-900 text-zinc-200 px-3 py-1.5 rounded-md text-sm transition-colors";
const BTN_DANGER =
  "inline-flex items-center justify-center border border-zinc-800/90 bg-zinc-950/35 hover:border-rose-500/50 hover:bg-rose-500/10 text-rose-300 px-3 py-1.5 rounded-md text-sm transition-colors";
const CARD =
  "rounded-lg border border-zinc-700/90 bg-zinc-950/85 shadow-xl shadow-black/25";
const CARD_PADDED = CARD + " p-5";
const SECTION_LABEL =
  "text-[10px] uppercase tracking-[0.18em] text-zinc-500 font-semibold";
const FIELD_LABEL = "text-xs font-medium text-zinc-400";
const LINK_DANGER = "text-rose-400 hover:text-rose-300 transition-colors";

const SELECT_ARROW_BG: React.CSSProperties = {
  backgroundImage:
    "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='%2371717a' stroke-width='1.5'><path d='M3 4.5l3 3 3-3'/></svg>\")",
  backgroundPosition: "right 0.5rem center",
  backgroundSize: "0.75rem",
  backgroundRepeat: "no-repeat",
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function buildResourceRates(projectTypeId: string): Record<string, number> {
  const map: Record<string, number> = {};
  resources.forEach((r) => {
    map[r.id] = r.rates[projectTypeId] ?? 0;
  });
  return map;
}

function totalBillableHours(assignments: BudgetResourceAssignment[]): number {
  return assignments.reduce(
    (sum, a) => sum + calculateBillableHours(a.timeAmount, a.timeUnit, a.fte),
    0
  );
}

function clampNumber(value: string, min: number, fallback: number): number {
  const next = Number(value);
  if (!Number.isFinite(next)) return fallback;
  return Math.max(min, next);
}

function calculateDiscountedScenarioSummary(
  scenario: ScenarioState,
  resourceRates: Record<string, number>
) {
  const baseSummary = calculateScenarioSummary(scenario, scenario.projectTypeId, resourceRates);
  const discountPercentage = Math.max(0, Number(scenario.discountPercentage) || 0);
  const discountAmount = baseSummary.subtotal * (discountPercentage / 100);
  const discountedSubtotal = baseSummary.subtotal - discountAmount;
  const warrantyAmount = discountedSubtotal * (scenario.warrantyPercentage / 100);
  const total = discountedSubtotal + warrantyAmount;

  return {
    subtotal: baseSummary.subtotal,
    discountPercentage,
    discountAmount,
    discountedSubtotal,
    warrantyAmount,
    total,
  };
}

function normalizeAssignment(a: BudgetResourceAssignment): BudgetResourceAssignment {
  return {
    ...a,
    timeAmount: Math.max(1, Number(a.timeAmount) || 1),
    fte: Number(a.fte) || 1,
  };
}

function normalizeScenario(src: ScenarioState | null | undefined, fallback: ScenarioState) {
  if (!src) return fallback;
  return {
    ...fallback,
    ...src,
    projectTypeId: src.projectTypeId ?? fallback.projectTypeId,
    warrantyPercentage: Math.max(0, Number(src.warrantyPercentage) || 0),
    discountPercentage: Math.max(0, Number(src.discountPercentage) || 0),
    assignments: (src.assignments ?? []).map(normalizeAssignment),
  };
}

function cloneScenario(src: ScenarioState, name: BudgetScenario["name"]): ScenarioState {
  return {
    ...src,
    name,
    assignments: src.assignments.map((a) => ({ ...a })),
  };
}

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

const STORAGE_KEY = "txpipe-shop-quoter-state";

type PersistedState = {
  clientName: string;
  projectName: string;
  notes: string;
  customResources: CustomResource[];
  scenario: ScenarioState;
  minScenario: ScenarioState | null;
  maxScenario: ScenarioState | null;
};

// ─── Scenario block ──────────────────────────────────────────────────────────

type ScenarioBlockProps = {
  scenario: ScenarioState;
  onChange: (s: ScenarioState) => void;
  customResources: CustomResource[];
  onAddCustomResource: (r: CustomResource) => void;
  selectedResourceId: string;
  onSelectedResourceIdChange: (id: string) => void;
  onDelete?: () => void;
};

function ScenarioBlock({
  scenario,
  onChange,
  customResources,
  onAddCustomResource,
  selectedResourceId,
  onSelectedResourceIdChange,
  onDelete,
}: ScenarioBlockProps) {
  const [newCustomName, setNewCustomName] = useState("");
  const [newCustomRate, setNewCustomRate] = useState<number | "">("");
  const [copiedCustomId, setCopiedCustomId] = useState<string | null>(null);

  // Merge config rates + custom resource rates
  const resourceRates: Record<string, number> = {
    ...buildResourceRates(scenario.projectTypeId),
    ...Object.fromEntries(customResources.map((r) => [r.id, r.hourlyRate])),
  };

  const addedIds = new Set(scenario.assignments.map((a) => a.resourceId));
  const summary = calculateDiscountedScenarioSummary(scenario, resourceRates);

  const getResourceName = (resourceId: string): string =>
    resources.find((r) => r.id === resourceId)?.name ??
    customResources.find((r) => r.id === resourceId)?.name ??
    resourceId;

  const handleAdd = () => {
    if (!selectedResourceId || addedIds.has(selectedResourceId)) return;
    onChange({
      ...scenario,
      assignments: [
        ...scenario.assignments,
        { resourceId: selectedResourceId, timeAmount: 1, timeUnit: "weeks", fte: 1 },
      ],
    });
    onSelectedResourceIdChange("");
  };

  const updateAssignment = (index: number, patch: Partial<BudgetResourceAssignment>) => {
    const next = [...scenario.assignments];
    next[index] = { ...next[index], ...patch };
    onChange({ ...scenario, assignments: next });
  };

  const removeAssignment = (index: number) => {
    onChange({
      ...scenario,
      assignments: scenario.assignments.filter((_, i) => i !== index),
    });
  };

  const handleAddCustom = () => {
    const name = newCustomName.trim();
    const rate = Number(newCustomRate);
    if (!name || !rate) return;
    onAddCustomResource({ id: `custom-${Date.now()}`, name, hourlyRate: rate });
    setNewCustomName("");
    setNewCustomRate("");
  };

  const handleCopyCustomJson = (r: CustomResource) => {
    const id = slugify(r.name) || `custom-resource`;
    const rates = Object.fromEntries(projectTypes.map((pt) => [pt.id, r.hourlyRate]));
    const snippet = JSON.stringify({ id, name: r.name, rates }, null, 2);
    navigator.clipboard.writeText(snippet).then(() => {
      setCopiedCustomId(r.id);
      setTimeout(() => setCopiedCustomId(null), 2000);
    });
  };

  const scenarioAccent =
    scenario.name === "Min"
      ? "text-amber-300"
      : scenario.name === "Max"
      ? "text-fuchsia-300"
      : "text-cyan-300";

  const scenarioPanelAccent =
    scenario.name === "Min"
      ? "from-amber-400/12"
      : scenario.name === "Max"
      ? "from-fuchsia-400/12"
      : "from-cyan-400/12";

  return (
    <section className={`${CARD} overflow-hidden`}>
      {/* Header bar */}
      <div
        className={`border-b border-zinc-800/90 bg-gradient-to-br ${scenarioPanelAccent} via-zinc-950 to-zinc-950 px-5 py-5`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full bg-current ${scenarioAccent}`} />
              <p className={SECTION_LABEL}>Scenario</p>
            </div>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-zinc-50">
              {scenario.name}
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              {scenario.assignments.length} resources ·{" "}
              {totalBillableHours(scenario.assignments).toFixed(2)} billable hrs
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-start lg:justify-end">
            <div className="min-w-52 rounded-xl border border-zinc-800/90 bg-zinc-950/75 p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                Total
              </p>
              <p
                className={`mt-1 text-3xl font-semibold tracking-tight tabular-nums ${scenarioAccent}`}
              >
                {fmt.format(summary.total)}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                After {summary.discountPercentage}% discount + {scenario.warrantyPercentage}% warranty
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <span className={FIELD_LABEL}>Project type</span>
                <select
                  value={scenario.projectTypeId}
                  onChange={(e) => onChange({ ...scenario, projectTypeId: e.target.value })}
                  className={SELECT}
                  style={SELECT_ARROW_BG}
                >
                  {projectTypes.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <span className={FIELD_LABEL}>Discount %</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={scenario.discountPercentage}
                  onChange={(e) =>
                    onChange({
                      ...scenario,
                      discountPercentage: clampNumber(e.target.value, 0, 0),
                    })
                  }
                  className={`${INPUT} w-20 text-right tabular-nums`}
                />
              </label>
              <label className="flex items-center gap-2">
                <span className={FIELD_LABEL}>Warranty %</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={scenario.warrantyPercentage}
                  onChange={(e) =>
                    onChange({
                      ...scenario,
                      warrantyPercentage: clampNumber(e.target.value, 0, 0),
                    })
                  }
                  className={`${INPUT} w-20 text-right tabular-nums`}
                />
              </label>
              {onDelete && (
                <button type="button" onClick={onDelete} className={LINK_DANGER}>
                  Delete
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-6 bg-zinc-900/20">
        {/* Add resource from config */}
        <div className="rounded-lg border border-zinc-700/80 bg-zinc-950/70 p-4 shadow-inner shadow-black/10">
          <p className={`${SECTION_LABEL} mb-3`}>Add resource</p>
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <select
              value={selectedResourceId}
              onChange={(e) => onSelectedResourceIdChange(e.target.value)}
              className={`${SELECT} flex-1`}
              style={SELECT_ARROW_BG}
            >
              <option value="">— Select a resource —</option>
              <optgroup label="Team">
                {resources.map((r) => (
                  <option key={r.id} value={r.id} disabled={addedIds.has(r.id)}>
                    {r.name}
                    {addedIds.has(r.id) ? " (added)" : ""}
                  </option>
                ))}
              </optgroup>
              {customResources.length > 0 && (
                <optgroup label="Custom">
                  {customResources.map((r) => (
                    <option key={r.id} value={r.id} disabled={addedIds.has(r.id)}>
                      {r.name}
                      {addedIds.has(r.id) ? " (added)" : ""}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <button
              type="button"
              onClick={handleAdd}
              className={BTN_PRIMARY}
              disabled={!selectedResourceId || addedIds.has(selectedResourceId)}
            >
              Add resource
            </button>
          </div>
        </div>

        {/* Resource table */}
        <div className="-mx-5 overflow-x-auto border-y border-zinc-700/90 bg-zinc-950/55">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900/80">
              <tr className="text-left text-zinc-500">
                <th className="py-2.5 pl-5 pr-3 font-medium uppercase text-[10px] tracking-wider">
                  Resource
                </th>
                <th className="py-2.5 px-3 font-medium uppercase text-[10px] tracking-wider text-right">
                  Rate/hr
                </th>
                <th className="py-2.5 px-3 font-medium uppercase text-[10px] tracking-wider">
                  Time
                </th>
                <th className="py-2.5 px-3 font-medium uppercase text-[10px] tracking-wider">
                  Unit
                </th>
                <th className="py-2.5 px-3 font-medium uppercase text-[10px] tracking-wider">
                  FTE
                </th>
                <th className="py-2.5 px-3 font-medium uppercase text-[10px] tracking-wider text-right">
                  Billable hrs
                </th>
                <th className="py-2.5 px-3 font-medium uppercase text-[10px] tracking-wider text-right">
                  Cost
                </th>
                <th className="py-2.5 pl-3 pr-5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {scenario.assignments.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-zinc-500 italic border-t border-zinc-800/70"
                  >
                    No resources yet. Add one above.
                  </td>
                </tr>
              )}
              {scenario.assignments.map((a, index) => {
                const rate = resourceRates[a.resourceId] ?? 0;
                const billable = calculateBillableHours(a.timeAmount, a.timeUnit, a.fte);
                const cost = calculateLineItemCost(billable, rate);
                return (
                  <tr key={a.resourceId} className="hover:bg-zinc-900/65 transition-colors">
                    <td className="py-2.5 pl-5 pr-3 whitespace-nowrap font-medium text-zinc-100">
                      {getResourceName(a.resourceId)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-zinc-300">
                      {fmt.format(rate)}
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min={1}
                        step="0.25"
                        value={a.timeAmount}
                        onChange={(e) =>
                          updateAssignment(index, {
                            timeAmount: clampNumber(e.target.value, 1, 1),
                          })
                        }
                        className={`${INPUT} w-20 text-right tabular-nums`}
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={a.timeUnit}
                        onChange={(e) =>
                          updateAssignment(index, { timeUnit: e.target.value as TimeUnit })
                        }
                        className={SELECT}
                        style={SELECT_ARROW_BG}
                      >
                        {TIME_UNITS.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={a.fte}
                        onChange={(e) =>
                          updateAssignment(index, { fte: Number(e.target.value) })
                        }
                        className={SELECT}
                        style={SELECT_ARROW_BG}
                      >
                        {fteOptions.map((opt) => (
                          <option key={opt.label} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-zinc-300">
                      {billable.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-zinc-100 font-semibold">
                      {fmt.format(cost)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => removeAssignment(index)}
                        className={LINK_DANGER}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Custom resources */}
        <div className="rounded-lg border border-zinc-700/80 bg-zinc-950/60 p-4 space-y-3">
          <p className={SECTION_LABEL}>Custom resources</p>

          {customResources.length > 0 && (
            <ul className="space-y-1.5">
              {customResources.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 text-sm rounded-md border border-zinc-800/80 bg-zinc-950/55 px-3 py-1.5"
                >
                  <span className="flex-1 text-zinc-200">
                    {r.name}
                    <span className="text-zinc-500 tabular-nums">
                      {" "}
                      · {fmt.format(r.hourlyRate)}/hr
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCustomJson(r)}
                    className="text-xs border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900 text-zinc-300 px-2 py-1 rounded-md transition-colors"
                  >
                    {copiedCustomId === r.id ? "Copied!" : "Copy JSON entry"}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <input
              type="text"
              value={newCustomName}
              onChange={(e) => setNewCustomName(e.target.value)}
              placeholder="Resource name"
              className={`${INPUT} flex-1`}
            />
            <input
              type="number"
              min={0}
              step="0.01"
              value={newCustomRate}
              onChange={(e) =>
                setNewCustomRate(e.target.value === "" ? "" : Number(e.target.value))
              }
              placeholder="Rate/hr"
              className={`${INPUT} w-28 text-right tabular-nums`}
            />
            <button
              type="button"
              onClick={handleAddCustom}
              className={BTN_GHOST}
              disabled={!newCustomName.trim() || !newCustomRate}
            >
              Add custom
            </button>
          </div>
        </div>

        {/* Totals */}
        <div className="flex justify-end pt-1">
          <dl
            className={`w-full max-w-md rounded-lg border border-zinc-700/90 bg-gradient-to-br ${scenarioPanelAccent} to-zinc-950 p-4 grid grid-cols-2 gap-y-1.5 text-sm shadow-inner shadow-black/20`}
          >
            <dt className="text-zinc-400">Subtotal</dt>
            <dd className="text-right tabular-nums text-zinc-200">
              {fmt.format(summary.subtotal)}
            </dd>
            <dt className="text-zinc-400">
              Discount{" "}
              <span className="text-zinc-500">({summary.discountPercentage}%)</span>
            </dt>
            <dd className="text-right tabular-nums text-zinc-200">
              -{fmt.format(summary.discountAmount)}
            </dd>
            <dt className="text-zinc-400">Discounted subtotal</dt>
            <dd className="text-right tabular-nums text-zinc-200">
              {fmt.format(summary.discountedSubtotal)}
            </dd>
            <dt className="text-zinc-400">
              Warranty{" "}
              <span className="text-zinc-500">({scenario.warrantyPercentage}%)</span>
            </dt>
            <dd className="text-right tabular-nums text-zinc-200">
              {fmt.format(summary.warrantyAmount)}
            </dd>
            <dt className="col-span-2 mt-1 border-t border-zinc-800/90" />
            <dt className="text-zinc-100 font-semibold uppercase text-xs tracking-wider self-center">
              Total
            </dt>
            <dd
              className={`text-right tabular-nums text-2xl font-semibold tracking-tight ${scenarioAccent}`}
            >
              {fmt.format(summary.total)}
            </dd>
            <dt className="text-zinc-400">Total billable hours</dt>
            <dd className="text-right tabular-nums text-zinc-200">
              {totalBillableHours(scenario.assignments).toFixed(2)}
            </dd>
          </dl>
        </div>
      </div>
    </section>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

const defaultProjectTypeId = projectTypes[0]?.id ?? "";

const initialState: PersistedState = {
  clientName: "",
  projectName: "",
  notes: "",
  customResources: [],
  scenario: {
    name: "Recommended",
    projectTypeId: defaultProjectTypeId,
    warrantyPercentage: ratesConfig.defaultWarrantyPercentage ?? 25,
    discountPercentage: 0,
    assignments: [],
  },
  minScenario: null,
  maxScenario: null,
};

export default function Home() {
  const [clientName, setClientName] = useState(initialState.clientName);
  const [projectName, setProjectName] = useState(initialState.projectName);
  const [notes, setNotes] = useState(initialState.notes);
  const [customResources, setCustomResources] = useState<CustomResource[]>(
    initialState.customResources
  );
  const [scenario, setScenario] = useState<ScenarioState>(initialState.scenario);
  const [minScenario, setMinScenario] = useState<ScenarioState | null>(initialState.minScenario);
  const [maxScenario, setMaxScenario] = useState<ScenarioState | null>(initialState.maxScenario);

  const [recSelectedId, setRecSelectedId] = useState("");
  const [minSelectedId, setMinSelectedId] = useState("");
  const [maxSelectedId, setMaxSelectedId] = useState("");
  const [copied, setCopied] = useState(false);

  const isLoaded = useRef(false);

  // Restore from localStorage after mount (avoids SSR hydration mismatch)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const saved = JSON.parse(raw) as PersistedState;
        setClientName(saved.clientName ?? initialState.clientName);
        setProjectName(saved.projectName ?? initialState.projectName);
        setNotes(saved.notes ?? initialState.notes);
        setCustomResources(saved.customResources ?? initialState.customResources);
        setScenario(normalizeScenario(saved.scenario, initialState.scenario));
        setMinScenario(
          saved.minScenario ? normalizeScenario(saved.minScenario, initialState.scenario) : null
        );
        setMaxScenario(
          saved.maxScenario ? normalizeScenario(saved.maxScenario, initialState.scenario) : null
        );
      } catch {
        // corrupted data — ignore and start fresh
      }
    }
    isLoaded.current = true;
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Autosave on every change, but only after the initial load has run
  useEffect(() => {
    if (!isLoaded.current) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        clientName,
        projectName,
        notes,
        customResources,
        scenario,
        minScenario,
        maxScenario,
      })
    );
  }, [clientName, projectName, notes, customResources, scenario, minScenario, maxScenario]);

  const handleReset = () => {
    localStorage.removeItem(STORAGE_KEY);
    setClientName(initialState.clientName);
    setProjectName(initialState.projectName);
    setNotes(initialState.notes);
    setCustomResources(initialState.customResources);
    setScenario(initialState.scenario);
    setMinScenario(initialState.minScenario);
    setMaxScenario(initialState.maxScenario);
    setRecSelectedId("");
    setMinSelectedId("");
    setMaxSelectedId("");
  };

  const handleAddCustomResource = (r: CustomResource) => {
    setCustomResources((prev) => [...prev, r]);
  };

  const buildSummaryText = (): string => {
    const today = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const sep = "─".repeat(48);

    const activeScenarios: Array<{ s: ScenarioState; label: string }> = [
      { s: scenario, label: "Recommended" },
      ...(minScenario ? [{ s: minScenario, label: "Min" }] : []),
      ...(maxScenario ? [{ s: maxScenario, label: "Max" }] : []),
    ];

    const getResourceName = (resourceId: string) =>
      resources.find((r) => r.id === resourceId)?.name ??
      customResources.find((r) => r.id === resourceId)?.name ??
      resourceId;

    const lines: string[] = [
      "BUDGET SUMMARY",
      `Date: ${today}`,
      `Client: ${clientName || "(unnamed)"}`,
      `Project: ${projectName || "(unnamed)"}`,
    ];

    if (notes.trim()) {
      lines.push("", "Notes:", notes.trim());
    }

    if (activeScenarios.length > 1) {
      lines.push("", sep, "SCENARIO COMPARISON", sep);
      for (const { s, label } of activeScenarios) {
        const rates = {
          ...buildResourceRates(s.projectTypeId),
          ...Object.fromEntries(customResources.map((r) => [r.id, r.hourlyRate])),
        };
        const sum = calculateDiscountedScenarioSummary(s, rates);
        const hrs = totalBillableHours(s.assignments).toFixed(2);
        lines.push(
          `${label}: Subtotal ${fmt.format(sum.subtotal)} | Discount ${sum.discountPercentage}% (-${fmt.format(sum.discountAmount)}) | Discounted subtotal ${fmt.format(sum.discountedSubtotal)} | Warranty ${fmt.format(sum.warrantyAmount)} | Total ${fmt.format(sum.total)} | ${hrs} billable hrs`
        );
      }
    }

    for (const { s, label } of activeScenarios) {
      const rates = {
        ...buildResourceRates(s.projectTypeId),
        ...Object.fromEntries(customResources.map((r) => [r.id, r.hourlyRate])),
      };
      const sum = calculateDiscountedScenarioSummary(s, rates);
      const ptName = projectTypes.find((p) => p.id === s.projectTypeId)?.name ?? s.projectTypeId;

      lines.push("", sep, label.toUpperCase(), sep);
      lines.push(`Project type: ${ptName}`);
      lines.push(`Discount: ${sum.discountPercentage}%`);
      lines.push(`Warranty: ${s.warrantyPercentage}%`);

      if (s.assignments.length === 0) {
        lines.push("  (no resources)");
      } else {
        lines.push("");
        for (const a of s.assignments) {
          const rate = rates[a.resourceId] ?? 0;
          const billable = calculateBillableHours(a.timeAmount, a.timeUnit, a.fte);
          const cost = calculateLineItemCost(billable, rate);
          const fteLabel = fteOptions.find((o) => o.value === a.fte)?.label ?? String(a.fte);
          lines.push(
            `  • ${getResourceName(a.resourceId)}: ${a.timeAmount} ${a.timeUnit}, FTE ${fteLabel}, ${fmt.format(rate)}/hr → ${billable.toFixed(2)} hrs → ${fmt.format(cost)}`
          );
        }
      }

      lines.push("");
      lines.push(`Subtotal:           ${fmt.format(sum.subtotal)}`);
      lines.push(`Discount (${sum.discountPercentage}%):   -${fmt.format(sum.discountAmount)}`);
      lines.push(`Discounted subtotal: ${fmt.format(sum.discountedSubtotal)}`);
      lines.push(`Warranty (${s.warrantyPercentage}%):    ${fmt.format(sum.warrantyAmount)}`);
      lines.push(`Total:              ${fmt.format(sum.total)}`);
      lines.push(`Total billable hrs: ${totalBillableHours(s.assignments).toFixed(2)}`);
    }

    return lines.join("\n");
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(buildSummaryText()).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const recSummary = useMemo(() => {
    const rates = {
      ...buildResourceRates(scenario.projectTypeId),
      ...Object.fromEntries(customResources.map((r) => [r.id, r.hourlyRate])),
    };
    return calculateDiscountedScenarioSummary(scenario, rates);
  }, [scenario, customResources]);

  const minSummary = useMemo(() => {
    if (!minScenario) return null;
    const rates = {
      ...buildResourceRates(minScenario.projectTypeId),
      ...Object.fromEntries(customResources.map((r) => [r.id, r.hourlyRate])),
    };
    return calculateDiscountedScenarioSummary(minScenario, rates);
  }, [minScenario, customResources]);

  const maxSummary = useMemo(() => {
    if (!maxScenario) return null;
    const rates = {
      ...buildResourceRates(maxScenario.projectTypeId),
      ...Object.fromEntries(customResources.map((r) => [r.id, r.hourlyRate])),
    };
    return calculateDiscountedScenarioSummary(maxScenario, rates);
  }, [maxScenario, customResources]);

  const addMinScenario = () => {
    setMinScenario(cloneScenario(scenario, "Min"));
    setMinSelectedId("");
  };

  const addMaxScenario = () => {
    setMaxScenario(cloneScenario(scenario, "Max"));
    setMaxSelectedId("");
  };

  const comparisonRows = [
    {
      label: "Recommended",
      summary: recSummary,
      assignments: scenario.assignments,
      accent: "text-cyan-300",
    },
    ...(minScenario && minSummary
      ? [
          {
            label: "Min",
            summary: minSummary,
            assignments: minScenario.assignments,
            accent: "text-amber-300",
          },
        ]
      : []),
    ...(maxScenario && maxSummary
      ? [
          {
            label: "Max",
            summary: maxSummary,
            assignments: maxScenario.assignments,
            accent: "text-fuchsia-300",
          },
        ]
      : []),
  ];

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.10),transparent_30%),linear-gradient(180deg,#09090b_0%,#18181b_55%,#09090b_100%)] text-zinc-100 selection:bg-cyan-500/30">
      <div className="mx-auto max-w-6xl px-4 py-8 space-y-6 sm:px-6 lg:py-10">
        {/* Top bar */}
        <header className="flex flex-col gap-4 border-b border-zinc-800/80 pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-400/10 shadow-inner shadow-cyan-950/30">
              <span className="text-sm font-bold tracking-tight text-cyan-300">$</span>
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
                Shop Quoter
              </h1>
              <p className="text-xs text-zinc-500">
                TxPipe · Internal budget calculator
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button type="button" onClick={handleCopy} className={BTN_GHOST}>
              {copied ? "Copied!" : "Copy summary"}
            </button>
            <button type="button" onClick={handleReset} className={BTN_DANGER}>
              Clear cache / Reset
            </button>
          </div>
        </header>

        {/* Project info */}
        <section className={CARD_PADDED}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className={SECTION_LABEL}>Project</p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-zinc-50">
                Client context
              </h2>
            </div>
            <div className="hidden rounded-md border border-zinc-800 bg-zinc-950/50 px-2.5 py-1 text-xs text-zinc-500 sm:block">
              Autosaved
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className={FIELD_LABEL}>Client name</span>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className={INPUT}
                placeholder="Acme Inc."
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={FIELD_LABEL}>Project name</span>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className={INPUT}
                placeholder="Website redesign"
              />
            </label>
            <label className="flex flex-col gap-1.5 md:col-span-2">
              <span className={FIELD_LABEL}>Notes</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className={`${INPUT} resize-y`}
                placeholder="Additional context, assumptions, or comments…"
              />
            </label>
          </div>
        </section>

        {/* Scenario controls */}
        {(!minScenario || !maxScenario) && (
          <div className="flex flex-wrap items-center gap-2">
            {!minScenario && (
              <button type="button" onClick={addMinScenario} className={BTN_GHOST}>
                <span className="text-amber-300 mr-1">+</span> Add Min scenario
              </button>
            )}
            {!maxScenario && (
              <button type="button" onClick={addMaxScenario} className={BTN_GHOST}>
                <span className="text-fuchsia-300 mr-1">+</span> Add Max scenario
              </button>
            )}
          </div>
        )}

        <ScenarioBlock
          scenario={scenario}
          onChange={setScenario}
          customResources={customResources}
          onAddCustomResource={handleAddCustomResource}
          selectedResourceId={recSelectedId}
          onSelectedResourceIdChange={setRecSelectedId}
        />

        {minScenario && (
          <ScenarioBlock
            scenario={minScenario}
            onChange={setMinScenario}
            customResources={customResources}
            onAddCustomResource={handleAddCustomResource}
            selectedResourceId={minSelectedId}
            onSelectedResourceIdChange={setMinSelectedId}
            onDelete={() => setMinScenario(null)}
          />
        )}

        {maxScenario && (
          <ScenarioBlock
            scenario={maxScenario}
            onChange={setMaxScenario}
            customResources={customResources}
            onAddCustomResource={handleAddCustomResource}
            selectedResourceId={maxSelectedId}
            onSelectedResourceIdChange={setMaxSelectedId}
            onDelete={() => setMaxScenario(null)}
          />
        )}

        {comparisonRows.length > 1 && (
          <section className={`${CARD} overflow-hidden`}>
            <div className="border-b border-zinc-800/90 bg-zinc-950/35 px-5 py-4">
              <p className={SECTION_LABEL}>Scenario Comparison</p>
              <h2 className="mt-1 text-base font-semibold tracking-tight text-zinc-50">
                Budget plans
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] table-fixed text-sm">
                <thead>
                  <tr className="text-left align-top">
                    <th className="w-44 border-r border-zinc-800/80 bg-zinc-950/60 px-5 py-4 font-medium uppercase tracking-[0.18em] text-[10px] text-zinc-500">
                      Metric
                    </th>
                    {comparisonRows.map(({ label, summary, accent }) => (
                      <th
                        key={label}
                        className="border-r border-zinc-800/80 bg-zinc-950/45 px-4 py-4 last:border-r-0"
                      >
                        <span className="inline-flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full bg-current ${accent}`} />
                          <span className="font-semibold text-zinc-100">{label}</span>
                        </span>
                        <span
                          className={`mt-2 block tabular-nums text-2xl font-semibold tracking-tight ${accent}`}
                        >
                          {fmt.format(summary.total)}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  <tr className="transition-colors hover:bg-zinc-900/55">
                    <td className="border-r border-zinc-800/80 px-5 py-3 font-medium text-zinc-400">
                      Subtotal
                    </td>
                    {comparisonRows.map(({ label, summary }) => (
                      <td
                        key={label}
                        className="border-r border-zinc-800/80 px-4 py-3 tabular-nums text-zinc-200 last:border-r-0"
                      >
                        {fmt.format(summary.subtotal)}
                      </td>
                    ))}
                  </tr>
                  <tr className="transition-colors hover:bg-zinc-900/55">
                    <td className="border-r border-zinc-800/80 px-5 py-3 font-medium text-zinc-400">
                      Discount
                    </td>
                    {comparisonRows.map(({ label, summary }) => (
                      <td
                        key={label}
                        className="border-r border-zinc-800/80 px-4 py-3 tabular-nums text-zinc-200 last:border-r-0"
                      >
                        {summary.discountPercentage}% (-{fmt.format(summary.discountAmount)})
                      </td>
                    ))}
                  </tr>
                  <tr className="transition-colors hover:bg-zinc-900/55">
                    <td className="border-r border-zinc-800/80 px-5 py-3 font-medium text-zinc-400">
                      Discounted subtotal
                    </td>
                    {comparisonRows.map(({ label, summary }) => (
                      <td
                        key={label}
                        className="border-r border-zinc-800/80 px-4 py-3 tabular-nums text-zinc-200 last:border-r-0"
                      >
                        {fmt.format(summary.discountedSubtotal)}
                      </td>
                    ))}
                  </tr>
                  <tr className="transition-colors hover:bg-zinc-900/55">
                    <td className="border-r border-zinc-800/80 px-5 py-3 font-medium text-zinc-400">
                      Warranty
                    </td>
                    {comparisonRows.map(({ label, summary }) => (
                      <td
                        key={label}
                        className="border-r border-zinc-800/80 px-4 py-3 tabular-nums text-zinc-200 last:border-r-0"
                      >
                        {fmt.format(summary.warrantyAmount)}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-zinc-950/45 transition-colors hover:bg-zinc-900/65">
                    <td className="border-r border-zinc-800/80 px-5 py-3 font-semibold text-zinc-100">
                      Total
                    </td>
                    {comparisonRows.map(({ label, summary, accent }) => (
                      <td
                        key={label}
                        className={`border-r border-zinc-800/80 px-4 py-3 tabular-nums text-lg font-semibold last:border-r-0 ${accent}`}
                      >
                        {fmt.format(summary.total)}
                      </td>
                    ))}
                  </tr>
                  <tr className="transition-colors hover:bg-zinc-900/55">
                    <td className="border-r border-zinc-800/80 px-5 py-3 font-medium text-zinc-400">
                      Billable hrs
                    </td>
                    {comparisonRows.map(({ label, assignments }) => (
                      <td
                        key={label}
                        className="border-r border-zinc-800/80 px-4 py-3 tabular-nums text-zinc-200 last:border-r-0"
                      >
                        {totalBillableHours(assignments).toFixed(2)}
                      </td>
                    ))}
                  </tr>
                  <tr className="transition-colors hover:bg-zinc-900/55">
                    <td className="border-r border-zinc-800/80 px-5 py-3 font-medium text-zinc-400">
                      Resources
                    </td>
                    {comparisonRows.map(({ label, assignments }) => (
                      <td
                        key={label}
                        className="border-r border-zinc-800/80 px-4 py-3 tabular-nums text-zinc-200 last:border-r-0"
                      >
                        {assignments.length}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        <footer className="pt-2 pb-6 text-center text-xs text-zinc-600">
          Autosaved locally · {STORAGE_KEY}
        </footer>
      </div>
    </main>
  );
}

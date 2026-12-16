"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Cell, Clash, ClashGroup, ClashOptions } from "@/lib/mod3";
import type {
  AnalyzeResponse,
  ReplanResponse,
  ReplanSuggestion,
  WorkerRequest,
  WorkerResponse,
} from "@/lib/clash-worker";

export type AnalyzeResult = {
  clashes: Clash[];
  groups: ClashGroup[];
  perf: AnalyzeResponse["perf"];
};
export type ReplanResult = {
  suggestions: ReplanSuggestion[];
  resolvedCells: Cell[];
  resolvedClashes: Clash[];
  resolvedGroups: ClashGroup[];
};

type RunSettings = {
  /**
   * Latest-wins coalescing for effect-driven requests: if another request of
   * the same kind is already waiting in the queue, replace it instead of
   * making the worker compute stale results too. Set to false when the caller
   * awaits this exact result (manual rotation / upload progress).
   */
  coalesce?: boolean;
};

type Pending = {
  req: WorkerRequest;
  resolve: (res: WorkerResponse) => void;
  coalesce: boolean;
};

/**
 * Runs clash analysis and PCI re-planning on a background thread. Falls back
 * to running synchronously on the main thread if Web Workers are unavailable
 * (e.g. very old browsers), so the feature never breaks — it just stops being
 * off-thread.
 */
export function useClashWorker() {
  const workerRef = useRef<Worker | null>(null);
  const activeRef = useRef<Pending | null>(null);
  const queueRef = useRef<Pending[]>([]);
  const nextId = useRef(0);

  const postNext = useCallback(() => {
    if (activeRef.current) return;
    const worker = workerRef.current;
    if (!worker) return;
    const queue = queueRef.current;
    if (!queue.length) return;
    // Analysis is cheap and feeds the main tables, so let it jump ahead of a
    // queued (potentially slow) re-plan instead of making the UI wait behind it.
    let idx = queue.findIndex((item) => item.req.kind === "analyze");
    if (idx < 0) idx = 0;
    const [next] = queue.splice(idx, 1);
    activeRef.current = next;
    worker.postMessage(next.req);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof Worker === "undefined") return;
    const worker = new Worker(new URL("../lib/clash-worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const active = activeRef.current;
      if (active && active.req.id === e.data.id) {
        activeRef.current = null;
        active.resolve(e.data);
      }
      postNext();
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
      activeRef.current = null;
      queueRef.current = [];
    };
  }, [postNext]);

  const send = useCallback(
    (req: WorkerRequest, settings?: RunSettings): Promise<WorkerResponse> => {
      const worker = workerRef.current;
      if (!worker) {
        // No Web Worker support (or not mounted yet): fall back to the exact
        // same computation, just synchronously on the main thread, so the
        // feature still works everywhere.
        return import("@/lib/mod3").then(({ analyzeClashes, suggestPciPlan, getPerf }) => {
          if (req.kind === "analyze") {
            const { clashes, groups } = analyzeClashes(req.cells, req.opts);
            const response: AnalyzeResponse = {
              kind: "analyze",
              id: req.id,
              clashes,
              groups,
              perf: getPerf(),
            };
            return response;
          }
          let current = req.cells;
          const notes = new Map<
            string,
            {
              clashCount: number;
              conflictsWith: string[];
              note: string;
              action: ReplanSuggestion["action"];
            }
          >();
          // Derive the clash list here (not from the caller) so a link added a
          // moment ago is always part of this re-plan. See handleReplan.
          const { clashes } = analyzeClashes(req.cells, req.opts);
          if (clashes.length) {
            const sug = suggestPciPlan(current, clashes, req.opts);
            const locked = new Set(req.opts.lockedIds ?? []);
            const byId = new Map(
              sug
                .filter((s) => s.newPci != null && !locked.has(s.cell.id))
                .map((s) => [s.cell.id, s]),
            );
            current = current.map((c) => {
              const s = byId.get(c.id);
              return s && s.newPci != null ? { ...c, pci: s.newPci, mod3: s.newPci % 3 } : c;
            });
            sug.forEach((s) => {
              if (s.newPci != null && !locked.has(s.cell.id))
                notes.set(s.cell.id, {
                  clashCount: s.clashCount,
                  conflictsWith: s.conflictsWith,
                  note: s.note,
                  action: s.action,
                });
            });
          }
          const orig = new Map(req.cells.map((c) => [c.id, c]));
          const suggestions: ReplanSuggestion[] = current
            .filter((c) => (orig.get(c.id)?.pci ?? c.pci) !== c.pci)
            .map((c) => {
              const o = orig.get(c.id)!;
              const n = notes.get(c.id);
              return {
                cell: o,
                oldPci: o.pci,
                oldMod3: o.mod3,
                newPci: c.pci,
                newMod3: c.mod3,
                clashCount: n?.clashCount ?? 0,
                conflictsWith: n?.conflictsWith ?? [],
                note:
                  n?.note ??
                  `Rotate PCI inside site ${o.site}: ${o.pci} (Mod3 ${o.mod3}) → ${c.pci} (Mod3 ${c.mod3}).`,
                action: n?.action ?? "rotate",
              };
            })
            .sort((a, b) => b.clashCount - a.clashCount);
          const { clashes: resolvedClashes, groups: resolvedGroups } = analyzeClashes(
            current,
            req.opts,
          );
          const response: ReplanResponse = {
            kind: "replan",
            id: req.id,
            suggestions,
            resolvedCells: current,
            resolvedClashes,
            resolvedGroups,
          };
          return response;
        });
      }

      const coalesce = settings?.coalesce !== false;
      return new Promise((resolve) => {
        if (coalesce) {
          const queue = queueRef.current;
          for (let i = queue.length - 1; i >= 0; i--) {
            if (queue[i].req.kind === req.kind && queue[i].coalesce) queue.splice(i, 1);
          }
        }
        queueRef.current.push({ req, resolve, coalesce });
        postNext();
      });
    },
    [postNext],
  );

  const runAnalyze = useCallback(
    (cells: Cell[], opts: ClashOptions, settings?: RunSettings): Promise<AnalyzeResult> => {
      const id = ++nextId.current;
      return send({ kind: "analyze", id, cells, opts }, settings).then((res) => {
        const r = res as AnalyzeResponse;
        return { clashes: r.clashes, groups: r.groups, perf: r.perf };
      });
    },
    [send],
  );

  const runReplan = useCallback(
    (cells: Cell[], opts: ClashOptions, settings?: RunSettings): Promise<ReplanResult> => {
      const id = ++nextId.current;
      return send({ kind: "replan", id, cells, opts }, settings).then((res) => {
        const r = res as ReplanResponse;
        return {
          suggestions: r.suggestions,
          resolvedCells: r.resolvedCells,
          resolvedClashes: r.resolvedClashes,
          resolvedGroups: r.resolvedGroups,
        };
      });
    },
    [send],
  );

  return { runAnalyze, runReplan };
}

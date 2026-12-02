import type { components } from "../../shared/types/generated/learning";

type GeneratedTask = components["schemas"]["CodeTaskView"];
type GeneratedRun = components["schemas"]["CodeRunView"];

export type CodeTask = GeneratedTask;

export type CodeDraft = {
  task_id: string;
  task_revision: number;
  code: string;
  code_hash: string;
  scope_key?: string;
  revision_number?: number;
  updated_at: string | null;
};

export type GradingDimension = {
  id: string;
  name: string;
  source: string;
  score: number | null;
  max_score: number;
  detail?: string | null;
};

export type CodeRun = Omit<GeneratedRun, "purpose" | "result" | "feedback"> & {
  purpose: "EXAMPLE" | "GRADE";
  score_scale?: number;
  result: {
    grading?: {
      schema_version?: string;
      grading_mode?: string;
      status: string;
      deterministic_score: number | null;
      execution_score?: number | null;
      execution_max_score?: number;
      ai_score?: number | null;
      ai_max_score?: number;
      total_score?: number | null;
      score_scale?: number;
      passed_cases?: number | null;
      total_cases?: number | null;
      ai_status?: "PENDING" | "READY" | "FAILED" | "UNAVAILABLE";
      dimensions?: GradingDimension[];
      groups: Array<Record<string, unknown>>;
    };
    observations?: Array<Record<string, unknown>>;
    error?: string;
  } | null;
  feedback: {
    status: string;
    source?: "KNODO" | "FIXTURE" | "LOCAL";
    facts_version?: string;
    summary: string;
    references: Array<Record<string, unknown>>;
  } | null;
};

export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));
}

export function runScoreScale(run: Pick<CodeRun, "score_scale" | "result"> | null | undefined): number {
  const fromGrading = run?.result?.grading?.score_scale;
  if (typeof fromGrading === "number" && fromGrading > 0) return fromGrading;
  if (typeof run?.score_scale === "number" && run.score_scale > 0) return run.score_scale;
  return 100;
}

export function feedbackSourceLabel(source?: string): string {
  if (source === "KNODO") return "Knodo";
  if (source === "LOCAL") return "本地 DSH";
  if (source === "FIXTURE") return "本地 fixture 合成反馈";
  return source ?? "";
}

export type CodeTaskPage = components["schemas"]["CodeTaskPage"];
export type CodeRunSummary = components["schemas"]["CodeRunSummaryView"];
export type CodeRunPage = components["schemas"]["CodeRunPage"];
export type CodeRunDetail = Omit<components["schemas"]["CodeRunDetailView"], "run"> & {
  run: CodeRun;
};

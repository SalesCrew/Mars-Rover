import type { GLHistoryRun } from './fragebogenService';

interface DeferredDraft {
  answerToken: string;
  answers: Record<string, unknown>;
  pendingKeys: string[];
}
const storageKey = (run: GLHistoryRun) => `mars_deferred_questionnaire_v1:${run.gebietsleiter_id}:${run.id}`;

export function readDeferredDraft(run: GLHistoryRun): DeferredDraft | null {
  try {
    const raw = localStorage.getItem(storageKey(run));
    if (!raw) return null;
    const draft: DeferredDraft = JSON.parse(raw);
    if (draft.answerToken !== run.deferred?.answerToken || !draft.answers || typeof draft.answers !== 'object'
      || Array.isArray(draft.answers) || !Array.isArray(draft.pendingKeys) || !draft.pendingKeys.every(k => typeof k === 'string')) return null;
    return draft;
  } catch { return null; }
}

export function saveDeferredDraft(run: GLHistoryRun, answers: Record<string, unknown>, pendingKeys: string[]): void {
  try { localStorage.setItem(storageKey(run), JSON.stringify({ answerToken: run.deferred?.answerToken, answers, pendingKeys })); }
  catch { /* Server confirmation remains required; no false saved state. */ }
}

export function clearDeferredDraft(run: GLHistoryRun): void {
  try { localStorage.removeItem(storageKey(run)); } catch { /* No business write. */ }
}

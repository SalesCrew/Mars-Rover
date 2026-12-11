import { fetchJsonWithErrorCode } from '../utils/apiErrors';

/**
 * Fragebogen Service
 * Handles all API calls for the Fragebogen system (Questions, Modules, Fragebogen, Responses)
 */

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';
const FRAGEBOGEN_API = `${API_BASE_URL}/fragebogen`;

// ============================================================================
// TYPES
// ============================================================================

export type QuestionType = 
  | 'single_choice'
  | 'yesno'
  | 'likert'
  | 'multiple_choice'
  | 'photo_upload'
  | 'matrix'
  | 'open_text'
  | 'open_numeric'
  | 'slider'
  | 'barcode_scanner';

export interface LikertScale {
  min: number;
  max: number;
  minLabel: string;
  maxLabel: string;
}

/** A single selectable option for single_choice and multiple_choice questions. */
export interface QuestionOption {
  /** Stable machine-readable ID (e.g. 'opt_abc123def456'). Never changes after creation. */
  id: string;
  /** Display label shown to the user. May be edited by admins. */
  label: string;
}

/** A single row or column entry inside a matrix question. */
export interface MatrixEntry {
  /** Stable machine-readable ID (e.g. 'row_abc123def456'). */
  id: string;
  label: string;
}

export interface MatrixConfig {
  rows: MatrixEntry[];
  columns: MatrixEntry[];
}

export interface NumericConstraints {
  min?: number;
  max?: number;
  decimals?: boolean;
}

export interface SliderConfig {
  min: number;
  max: number;
  step: number;
  unit?: string;
}

export interface Question {
  id: string;
  type: QuestionType;
  question_text: string;
  instruction?: string;
  is_template: boolean;
  distributionsziel?: boolean;
  qualitaetsziel?: boolean;
  /** Array of {id, label} objects for single_choice / multiple_choice */
  options?: QuestionOption[];
  likert_scale?: LikertScale;
  /** Rows and columns as {id, label} objects for matrix questions */
  matrix_config?: MatrixConfig;
  numeric_constraints?: NumericConstraints;
  slider_config?: SliderConfig;
  images?: string[];
  created_at: string;
  updated_at: string;
  created_by?: string;
  archived: boolean;
}

type QuestionUpdate = Partial<Question> & {
  /** Required before the backend will replace the persisted images array. */
  replace_images?: boolean;
};

export interface ModuleQuestion {
  id: string;
  order_index: number;
  required: boolean;
  local_id: string;
  question: Question;
}

export interface ModuleRule {
  id: string;
  module_id: string;
  trigger_local_id: string;
  trigger_answer: string;
  operator: 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'between' | 'contains';
  trigger_answer_max?: string;
  action: 'hide' | 'show';
  target_local_ids: string[];
}

export interface Module {
  id: string;
  name: string;
  description?: string;
  archived: boolean;
  created_at: string;
  updated_at: string;
  created_by?: string;
  question_count?: number;
  rules_count?: number;
  fragebogen_usage_count?: number;
  questions?: ModuleQuestion[];
  rules?: ModuleRule[];
}

export interface Fragebogen {
  id: string;
  name: string;
  description?: string;
  start_date: string;
  end_date: string;
  status: 'active' | 'scheduled' | 'inactive';
  archived: boolean;
  created_at: string;
  updated_at: string;
  created_by?: string;
  module_count?: number;
  market_count?: number;
  response_count?: number;
  completed_response_count?: number;
  modules?: Array<{
    id: string;
    order_index: number;
    module: Module;
  }>;
  market_ids?: string[];
}

export interface Response {
  id: string;
  fragebogen_id: string;
  gebietsleiter_id: string;
  market_id: string;
  zeiterfassung_submission_id?: string;
  status: 'in_progress' | 'completed';
  started_at: string;
  completed_at?: string;
  user?: { id: string; first_name: string; last_name: string };
  market?: { id: string; name: string; chain: string };
  answers?: ResponseAnswer[];
}

export interface FragebogenStatusOption {
  id: string;
  name: string;
  description?: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'scheduled' | 'inactive';
  distributionScore?: number | null;
  distributionYes?: number;
  distributionTotal?: number;
}

export interface GLFragebogenMarketStatus {
  fragebogenId: string;
  fragebogenName: string;
  completed: boolean;
  completedAt?: string | null;
  responseId?: string | null;
  distributionScore?: number | null;
  distributionYes?: number;
  distributionTotal?: number;
}

export interface GLFragebogenStatusMarket {
  id: string;
  internalId: string;
  name: string;
  chain: string;
  address: string;
  postalCode: string;
  city: string;
  statuses: GLFragebogenMarketStatus[];
}

export interface GLFragebogenStatusOverview {
  fragebogen: FragebogenStatusOption[];
  markets: GLFragebogenStatusMarket[];
  summary: {
    totalMarkets: number;
    totalAssignments: number;
    completedAssignments: number;
    openAssignments: number;
  };
}

export interface FragebogenMarketStatusRow {
  id: string;
  internalId: string;
  name: string;
  chain: string;
  address: string;
  postalCode: string;
  city: string;
  gebietsleiterId: string;
  gebietsleiterName: string;
  isActive: boolean;
  completed: boolean;
  completedAt?: string | null;
  completedBy?: string;
  responseId?: string | null;
  responseCount: number;
}

export interface FragebogenMarketStatusOverview {
  fragebogen: FragebogenStatusOption;
  markets: FragebogenMarketStatusRow[];
  summary: {
    totalMarkets: number;
    completedMarkets: number;
    openMarkets: number;
  };
}

export interface GLHistoryQuestion {
  id: string;
  module_id: string;
  local_id: string;
  order_index: number;
  required: boolean;
  question: Question;
}

export interface GLHistoryModule {
  id: string;
  name: string;
  description?: string;
  order_index: number;
  questions: GLHistoryQuestion[];
  rules: ModuleRule[];
}

export interface GLHistoryRun extends Response {
  deferred?: { visitId: string; visitDate: string; openedAt: string; answerToken: string; canResume: boolean };
  fragebogen?: {
    id: string;
    name: string;
    description?: string;
    start_date?: string;
    end_date?: string;
    status?: string;
  };
  market?: { id: string; name: string; chain: string; address?: string; city?: string };
  modules: GLHistoryModule[];
  answers: ResponseAnswer[];
  distributionScore?: number | null;
  distributionYes?: number;
  distributionTotal?: number;
}

export type AnswerKind = 'text' | 'numeric' | 'boolean' | 'json' | 'file';

export interface ResponseAnswer {
  id: string;
  response_id: string;
  question_id: string;
  module_id: string;
  question_type?: string;
  answer_kind?: AnswerKind;
  answer_text?: string;
  answer_numeric?: number;
  answer_boolean?: boolean;
  answer_json?: any;
  answer_file_url?: string;
  answered_at: string;
  created_at?: string;
  updated_at?: string;
  question?: Question;
}

/** Shape sent to PUT /responses/:id to save one answer */
export interface AnswerPayload {
  question_id: string;
  module_id: string;
  question_type: QuestionType;
  /** clear  → removes existing stored answer for this question/module in the run */
  clear?: boolean;
  /** text   → answer_text (single_choice optionId, open_text, barcode_scanner) */
  answer_text?: string;
  /** numeric → answer_numeric (likert, open_numeric, slider) */
  answer_numeric?: number;
  /** boolean → answer_boolean (yesno) */
  answer_boolean?: boolean;
  /** json    → answer_json (multiple_choice optionId[], matrix {rowId:colId}) */
  answer_json?: any;
  /** file    → answer_file_url (photo_upload) */
  answer_file_url?: string;
}

// ============================================================================
// QUESTIONS API
// ============================================================================

export const questionsApi = {
  /**
   * Get all questions with optional filtering
   */
  async getAll(filters?: {
    type?: QuestionType;
    is_template?: boolean;
    archived?: boolean;
    search?: string;
  }): Promise<Question[]> {
    const params = new URLSearchParams();
    if (filters?.type) params.append('type', filters.type);
    if (filters?.is_template !== undefined) params.append('is_template', String(filters.is_template));
    if (filters?.archived !== undefined) params.append('archived', String(filters.archived));
    if (filters?.search) params.append('search', filters.search);
    
    const response = await fetch(`${FRAGEBOGEN_API}/questions?${params}`);
    if (!response.ok) throw new Error('Failed to fetch questions');
    return response.json();
  },

  /**
   * Get a single question by ID
   */
  async getById(id: string): Promise<Question> {
    const response = await fetch(`${FRAGEBOGEN_API}/questions/${id}`);
    if (!response.ok) throw new Error('Failed to fetch question');
    return response.json();
  },

  /**
   * Upload an image for a question, returns the public URL
   */
  async uploadImage(imageBase64: string, filename?: string): Promise<string> {
    const response = await fetch(`${FRAGEBOGEN_API}/questions/upload-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageBase64, filename })
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to upload image');
    }
    const data = await response.json();
    return data.url;
  },

  /**
   * Create a new question
   */
  async create(question: Partial<Question>): Promise<Question> {
    const response = await fetch(`${FRAGEBOGEN_API}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(question)
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to create question');
    }
    return response.json();
  },

  /**
   * Update a question
   */
  async update(id: string, updates: QuestionUpdate): Promise<Question> {
    const response = await fetch(`${FRAGEBOGEN_API}/questions/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to update question');
    }
    return response.json();
  },

  /**
   * Delete (archive) a question
   */
  async delete(id: string): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/questions/${id}`, {
      method: 'DELETE'
    });
    if (!response.ok) throw new Error('Failed to delete question');
  },

  /**
   * Get usage stats for a question
   */
  async getStats(id: string): Promise<any> {
    const response = await fetch(`${FRAGEBOGEN_API}/questions/stats/${id}`);
    if (!response.ok) throw new Error('Failed to fetch question stats');
    return response.json();
  },

  /**
   * Get the number of modules that use this question
   * Used for copy-on-write logic - determines if editing should create a new question
   */
  async getModuleCount(id: string): Promise<{ questionId: string; moduleCount: number }> {
    const response = await fetch(`${FRAGEBOGEN_API}/questions/${id}/module-count`);
    if (!response.ok) throw new Error('Failed to fetch question module count');
    return response.json();
  }
};

// ============================================================================
// MODULES API
// ============================================================================

export const modulesApi = {
  /**
   * Get all modules with optional filtering
   */
  async getAll(filters?: {
    archived?: boolean;
    search?: string;
  }): Promise<Module[]> {
    const params = new URLSearchParams();
    if (filters?.archived !== undefined) params.append('archived', String(filters.archived));
    if (filters?.search) params.append('search', filters.search);
    
    const response = await fetch(`${FRAGEBOGEN_API}/modules?${params}`);
    if (!response.ok) throw new Error('Failed to fetch modules');
    return response.json();
  },

  /**
   * Get a single module with questions and rules
   */
  async getById(id: string): Promise<Module> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/${id}`);
    if (!response.ok) throw new Error('Failed to fetch module');
    return response.json();
  },

  /**
   * Create a new module
   */
  async create(module: {
    name: string;
    description?: string;
    questions?: Array<{
      question_id: string;
      order_index?: number;
      required?: boolean;
      local_id?: string;
    }>;
    rules?: Array<Omit<ModuleRule, 'id' | 'module_id'>>;
    created_by?: string;
  }): Promise<Module> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(module)
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to create module');
    }
    return response.json();
  },

  /**
   * Update a module
   */
  async update(id: string, updates: {
    name?: string;
    description?: string;
    questions?: Array<{
      question_id: string;
      order_index?: number;
      required?: boolean;
      local_id?: string;
    }>;
    rules?: Array<Omit<ModuleRule, 'id' | 'module_id'>>;
  }): Promise<Module> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to update module');
    }
    return response.json();
  },

  /**
   * Duplicate a module
   */
  async duplicate(id: string, newName?: string): Promise<Module> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/${id}/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ new_name: newName })
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to duplicate module');
    }
    return response.json();
  },

  /**
   * Archive or unarchive a module
   */
  async archive(id: string, archived: boolean = true): Promise<Module> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/${id}/archive`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived })
    });
    if (!response.ok) throw new Error('Failed to archive module');
    return response.json();
  },

  /**
   * Delete (archive) a module
   */
  async delete(id: string): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/${id}`, {
      method: 'DELETE'
    });
    if (!response.ok) throw new Error('Failed to delete module');
  },

  /**
   * Get usage stats for a module
   */
  async getStats(id: string): Promise<any> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/stats/${id}`);
    if (!response.ok) throw new Error('Failed to fetch module stats');
    return response.json();
  },

  /**
   * Get detailed usage information (which fragebögen use this module)
   */
  async getUsage(id: string): Promise<{
    activeFragebogen: Array<{ id: string; name: string; status: string }>;
    inactiveFragebogen: Array<{ id: string; name: string; status: string }>;
    totalUsage: number;
  }> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/${id}/usage`);
    if (!response.ok) throw new Error('Failed to fetch module usage');
    return response.json();
  },

  /**
   * Permanently delete a module (and optionally its questions)
   */
  async deletePermanent(id: string, deleteQuestions: boolean = false): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/modules/${id}/permanent?deleteQuestions=${deleteQuestions}`, {
      method: 'DELETE'
    });
    if (!response.ok) throw new Error('Failed to permanently delete module');
  }
};

// ============================================================================
// FRAGEBOGEN API
// ============================================================================

export const fragebogenApi = {
  /**
   * Get all fragebogen with optional filtering
   */
  async getAll(filters?: {
    status?: 'active' | 'scheduled' | 'inactive';
    archived?: boolean;
    search?: string;
  }): Promise<Fragebogen[]> {
    const params = new URLSearchParams();
    if (filters?.status) params.append('status', filters.status);
    if (filters?.archived !== undefined) params.append('archived', String(filters.archived));
    if (filters?.search) params.append('search', filters.search);
    
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen?${params}`);
    if (!response.ok) throw new Error('Failed to fetch fragebogen');
    return response.json();
  },

  /**
   * Get a single fragebogen with modules and questions
   */
  async getById(id: string): Promise<Fragebogen> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/${id}`);
    if (!response.ok) throw new Error('Failed to fetch fragebogen');
    return response.json();
  },

  /**
   * Create a new fragebogen
   */
  async create(fragebogen: {
    name: string;
    description?: string;
    start_date: string;
    end_date: string;
    module_ids?: string[];
    market_ids?: string[];
    created_by?: string;
  }): Promise<Fragebogen> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fragebogen)
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to create fragebogen');
    }
    return response.json();
  },

  /**
   * Update a fragebogen
   */
  async update(id: string, updates: {
    name?: string;
    description?: string;
    start_date?: string;
    end_date?: string;
    status?: 'active' | 'scheduled' | 'inactive';
    module_ids?: string[];
    market_ids?: string[];
  }): Promise<Fragebogen> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to update fragebogen');
    }
    return response.json();
  },

  /**
   * Archive or unarchive a fragebogen
   */
  async archive(id: string, archived: boolean = true): Promise<Fragebogen> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/${id}/archive`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived })
    });
    if (!response.ok) throw new Error('Failed to archive fragebogen');
    return response.json();
  },

  /**
   * Delete (archive) a fragebogen
   */
  async delete(id: string): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/${id}`, {
      method: 'DELETE'
    });
    if (!response.ok) throw new Error('Failed to delete fragebogen');
  },

  /**
   * Get response stats for a fragebogen
   */
  async getStats(id: string): Promise<any> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/stats/${id}`);
    if (!response.ok) throw new Error('Failed to fetch fragebogen stats');
    return response.json();
  },

  /**
   * Get the batched GL Ampelsystem overview.
   */
  async getGlStatus(glId: string): Promise<GLFragebogenStatusOverview> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/status/gl/${encodeURIComponent(glId)}`);
    if (!response.ok) throw new Error('Failed to fetch fragebogen status overview');
    return response.json();
  },

  /**
   * Get market completion status for one Fragebogen in the admin detail view.
   */
  async getMarketStatus(id: string): Promise<FragebogenMarketStatusOverview> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/${encodeURIComponent(id)}/market-status`);
    if (!response.ok) throw new Error('Failed to fetch fragebogen market status');
    return response.json();
  },

  /**
   * Permanently delete a fragebogen (keeps modules and questions intact)
   */
  async deletePermanent(id: string): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/${id}/permanent`, {
      method: 'DELETE'
    });
    if (!response.ok) throw new Error('Failed to permanently delete fragebogen');
  }
};

// ============================================================================
// RESPONSES API
// ============================================================================

export const responsesApi = {
  /**
   * Get all responses for a fragebogen
   */
  async getByFragebogen(fragebogenId: string, status?: 'in_progress' | 'completed'): Promise<Response[]> {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    
    const response = await fetch(`${FRAGEBOGEN_API}/responses/fragebogen/${fragebogenId}?${params}`);
    if (!response.ok) throw new Error('Failed to fetch responses');
    return response.json();
  },

  /**
   * Get completed fragebogen IDs for a GL+market tuple.
   */
  async getCompletedMap(params: {
    gebietsleiter_id: string;
    market_id: string;
    fragebogen_ids?: string[];
  }): Promise<{ gebietsleiter_id: string; market_id: string; completed_fragebogen_ids: string[] }> {
    try {
      const search = new URLSearchParams();
      search.set('gebietsleiter_id', params.gebietsleiter_id);
      search.set('market_id', params.market_id);
      if (params.fragebogen_ids && params.fragebogen_ids.length > 0) {
        search.set('fragebogen_ids', params.fragebogen_ids.join(','));
      }

      const response = await fetch(`${FRAGEBOGEN_API}/responses/completed-map?${search.toString()}`);
      if (!response.ok) {
        throw new Error('Fragebogen-Pruefung fehlgeschlagen.');
      }
      return response.json();
    } catch {
      throw new Error('Fragebogen-Pruefung fehlgeschlagen.');
    }
  },

  /**
   * Get a single response with all answers
   */
  async getById(id: string): Promise<Response> {
    const response = await fetch(`${FRAGEBOGEN_API}/responses/${id}`);
    if (!response.ok) throw new Error('Failed to fetch response');
    return response.json();
  },

  /**
   * Get all fragebogen history runs for a GL (with modules, rules and answers).
   */
  async getGLHistory(glId: string): Promise<GLHistoryRun[]> {
    const params = new URLSearchParams({ requester_gebietsleiter_id: glId });
    const [response, deferredResponse] = await Promise.all([
      fetch(`${FRAGEBOGEN_API}/responses/gl-history/${glId}?${params.toString()}`),
      fetch(`${FRAGEBOGEN_API}/responses/deferred`)
    ]);
    if (!response.ok) throw new Error('Failed to fetch fragebogen history');
    if (!deferredResponse.ok) throw new Error('Gesicherte Nachträge konnten nicht geladen werden. Bitte erneut versuchen.');
    const [history, deferred]: [GLHistoryRun[], GLHistoryRun[]] = await Promise.all([response.json(), deferredResponse.json()]);
    const runs = new Map(history.map(run => [run.id, run]));
    deferred.forEach(run => runs.set(run.id, { ...runs.get(run.id), ...run }));
    return [...runs.values()].sort((a, b) => b.started_at.localeCompare(a.started_at));
  },

  async defer(visitId: string, fragebogenId: string): Promise<{ response_id: string }> {
    const response = await fetch(`${FRAGEBOGEN_API}/responses/defer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visit_id: visitId, fragebogen_id: fragebogenId }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Fragebogen konnte nicht für später gesichert werden.');
    return result;
  },

  async getDeferredForMarket(marketId: string): Promise<GLHistoryRun[]> {
    const response = await fetch(`${FRAGEBOGEN_API}/responses/deferred?market_id=${encodeURIComponent(marketId)}`);
    if (!response.ok) throw new Error('Gesicherte Fragebögen konnten nicht geprüft werden. Bitte erneut versuchen.');
    return response.json();
  },

  async abortVisit(visitId: string | null, marketId: string, responseIds: string[]): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/responses/abort-visit`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visit_id: visitId, market_id: marketId, response_ids: responseIds }) });
    const result = await response.json();
    if (!response.ok || result.deleted !== true) throw new Error(result.error || 'Einsatz konnte nicht gelöscht werden.');
  },

  async saveDeferred(run: GLHistoryRun, answers: AnswerPayload[], complete: boolean): Promise<Response & { answers: ResponseAnswer[]; answer_token: string }> {
    const response = await fetch(`${FRAGEBOGEN_API}/responses/deferred/${run.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers, complete, answer_token: run.deferred?.answerToken }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Nachtrag konnte nicht gespeichert werden.');
    return result;
  },

  /**
   * Start a new response (GL)
   */
  async create(data: {
    fragebogen_id: string;
    gebietsleiter_id: string;
    market_id: string;
  }): Promise<Response> {
    const res = await fetch(`${FRAGEBOGEN_API}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || `Antwort konnte nicht erstellt werden (${res.status})`);
    }
    return res.json();
  },

  /**
   * Update a response with answers (save one or more answers for a run)
   */
  async update(id: string, answers: AnswerPayload[], requesterGebietsleiterId?: string): Promise<Response> {
    const res = await fetch(`${FRAGEBOGEN_API}/responses/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers,
        requester_gebietsleiter_id: requesterGebietsleiterId
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || `Antwort konnte nicht gespeichert werden (${res.status})`);
    }
    return res.json();
  },

  /**
   * Mark a response as completed
   */
  async complete(id: string): Promise<Response> {
    const res = await fetch(`${FRAGEBOGEN_API}/responses/${id}/complete`, {
      method: 'PUT'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || `Abschluss fehlgeschlagen (${res.status})`);
    }
    return res.json();
  },

  /**
   * Delete an in-progress response run (used when aborting a visit).
   */
  async deleteRun(id: string, requesterGebietsleiterId: string): Promise<void> {
    const res = await fetch(`${FRAGEBOGEN_API}/responses/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requester_gebietsleiter_id: requesterGebietsleiterId })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || `Löschen fehlgeschlagen (${res.status})`);
    }
  },

  /**
   * Upload a photo answer for a photo_upload question.
   */
  async uploadPhoto(data: {
    image: string;
    fragebogen_id: string;
    market_id: string;
    gebietsleiter_id: string;
    response_id: string;
    question_id: string;
    filename?: string;
  }): Promise<{ url: string; path: string; preview_url?: string; content_type: string; size: number }> {
    const res = await fetch(`${FRAGEBOGEN_API}/responses/upload-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || `Foto konnte nicht hochgeladen werden (${res.status})`);
    }
    return res.json();
  },

  /**
   * Resolve a stored photo path/public URL to a renderable, short-lived URL.
   */
  async resolvePhotoUrl(value: string): Promise<{ url: string; path?: string }> {
    const res = await fetch(`${FRAGEBOGEN_API}/responses/photo-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || `Foto URL konnte nicht geladen werden (${res.status})`);
    }
    return res.json();
  },

  /**
   * Get detailed stats for a fragebogen's responses
   */
  async getStats(fragebogenId: string): Promise<any> {
    const response = await fetch(`${FRAGEBOGEN_API}/responses/stats/fragebogen/${fragebogenId}`);
    if (!response.ok) throw new Error('Failed to fetch response stats');
    return response.json();
  }
};

// ============================================================================
// FRAGEBOGEN PHOTO ADMIN API
// ============================================================================

export interface FragebogenAdminPhoto {
  id: string;
  source: 'fotofragen';
  fragebogenId: string;
  fragebogenName: string;
  questionId: string;
  glId: string;
  glName: string;
  marketId: string;
  marketName: string;
  marketChain: string;
  marketAddressLine: string;
  marketPostalCode: string;
  marketCity: string;
  marketAddress: string;
  photoUrl: string;
  tags: string[];
  comment: string | null;
  createdAt: string;
}

export const photosApi = {
  async getAdminPhotos(filters?: {
    fragebogen_id?: string;
    gl_id?: string;
    market_id?: string;
    start_date?: string;
    end_date?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ photos: FragebogenAdminPhoto[]; total: number }> {
    const params = new URLSearchParams();
    Object.entries(filters || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') params.set(k, String(v));
    });

    const response = await fetch(`${FRAGEBOGEN_API}/photos?${params.toString()}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error((err as any).error || 'Fotofragen Fotos konnten nicht geladen werden');
    }
    return response.json();
  },

  async downloadAdminPhotosZip(filters?: {
    fragebogen_id?: string;
    gl_id?: string;
    market_id?: string;
    start_date?: string;
    end_date?: string;
    zip_name?: string;
  }): Promise<void> {
    const params = new URLSearchParams();
    Object.entries(filters || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') params.set(k, String(v));
    });

    const response = await fetch(`${FRAGEBOGEN_API}/photos/export.zip?${params.toString()}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error((err as any).error || 'Fotofragen ZIP-Export fehlgeschlagen');
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const zipName = (filters?.zip_name || `fotofragen_photos_${new Date().toISOString().slice(0, 10)}`)
      .replace(/[^a-zA-Z0-9äöüÄÖÜß\-_ ]/g, '_')
      .trim();
    anchor.href = url;
    anchor.download = `${zipName || 'fotofragen_photos'}.zip`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }
};

// ============================================================================
// FRAGEBOGEN EXPORT API
// ============================================================================

export const exportApi = {
  /**
   * Download an Excel export for a Fragebogen (all submissions, all statuses).
   * Streams the .xlsx file and triggers a browser download.
   */
  async downloadExcel(fragebogenId: string, fragebogenName: string): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/${fragebogenId}/export.xlsx`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error((err as any).error || 'Export fehlgeschlagen');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = fragebogenName.replace(/[^a-zA-Z0-9_\- ]/g, '_').slice(0, 40);
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `fragebogen_${safeName}_${dateStr}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  /**
   * Download monthly distribution export for selected Fragebögen/Items/chains.
   */
  async downloadDistributionExcel(payload: {
    fragebogenIds: string[];
    questionIds: string[];
    chains?: string[];
    targetFilter?: 'all' | 'distribution' | 'quality';
    startDate?: string;
    endDate?: string;
    quarterCompression?: {
      enabled: boolean;
      year: number;
      quarter: 1 | 2 | 3 | 4;
    };
  }): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/fragebogen/distribution-export.xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fragebogen_ids: payload.fragebogenIds,
        question_ids: payload.questionIds,
        chains: payload.chains || [],
        target_filter: payload.targetFilter || 'all',
        start_date: payload.startDate || null,
        end_date: payload.endDate || null,
        quarter_compression: payload.quarterCompression || { enabled: false }
      })
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error((err as any).error || `Distribution-Export fehlgeschlagen (${response.status})`);
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `fragebogen_distribution_${dateStr}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  },

  async downloadFotofragenZip(fragebogenId: string, fragebogenName: string): Promise<void> {
    const safeName = fragebogenName.replace(/[^a-zA-Z0-9_\- ]/g, '_').slice(0, 40);
    const dateStr = new Date().toISOString().slice(0, 10);
    await photosApi.downloadAdminPhotosZip({
      fragebogen_id: fragebogenId,
      zip_name: `fotofragen_${safeName}_${dateStr}`
    });
  }
};

// ============================================================================
// ZEITERFASSUNG API
// ============================================================================

export const zeiterfassungApi = {
  /**
   * Submit zeiterfassung (time tracking) data for a market visit
   */
  async submit(data: {
    response_id?: string;
    fragebogen_id?: string;
    gebietsleiter_id: string;
    market_id: string;
    fahrzeit_von?: string;
    fahrzeit_bis?: string;
    besuchszeit_von?: string;
    besuchszeit_bis?: string;
    distanz_km?: string;
    kommentar?: string;
    food_prozent?: number;
  }): Promise<any> {
    return fetchJsonWithErrorCode<any>(`${FRAGEBOGEN_API}/zeiterfassung`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, {
      code: 'MR-VISIT-CREATE-001',
      message: 'Der Marktbesuch konnte nicht angelegt werden. Bitte versuche es erneut.'
    });
  },

  /**
   * Update an existing zeiterfassung submission (partial update)
   */
  async update(id: string, data: {
    besuchszeit_von?: string;
    besuchszeit_bis?: string;
    fahrzeit_von?: string;
    fahrzeit_bis?: string;
    distanz_km?: string;
    kommentar?: string;
    food_prozent?: number;
  }): Promise<any> {
    return fetchJsonWithErrorCode<any>(`${FRAGEBOGEN_API}/zeiterfassung/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, {
      code: 'MR-VISIT-UPDATE-001',
      message: 'Der Marktbesuch konnte nicht aktualisiert werden. Bitte versuche es erneut.'
    });
  },

  /**
   * Get zeiterfassung submissions for a GL
   */
  async getByGL(glId: string, options?: { limit?: number; offset?: number }): Promise<any[]> {
    const params = new URLSearchParams();
    if (options?.limit) params.append('limit', String(options.limit));
    if (options?.offset) params.append('offset', String(options.offset));
    
    const response = await fetch(`${FRAGEBOGEN_API}/zeiterfassung/gl/${glId}?${params}`);
    if (!response.ok) throw new Error('Failed to fetch zeiterfassung');
    return response.json();
  },

  /**
   * Get all zeiterfassung submissions for admin view
   */
  async getForAdmin(options?: {
    start_date?: string;
    end_date?: string;
    gl_id?: string;
    /** Jahresabschluss: id of one closed year to load instead of current data. */
    archive?: string;
  }): Promise<any[]> {
    const params = new URLSearchParams();
    if (options?.start_date) params.append('start_date', options.start_date);
    if (options?.end_date) params.append('end_date', options.end_date);
    if (options?.gl_id) params.append('gl_id', options.gl_id);
    if (options?.archive) params.append('archive', options.archive);
    
    const response = await fetch(`${FRAGEBOGEN_API}/zeiterfassung/admin?${params}`);
    if (!response.ok) throw new Error('Failed to fetch zeiterfassung');
    return response.json();
  },

  /**
   * Get detailed zeiterfassung for a GL on a specific date with submission data
   */
  async getGLDayDetails(glId: string, date: string): Promise<any[]> {
    const response = await fetch(`${FRAGEBOGEN_API}/zeiterfassung/gl/${glId}/date/${date}`);
    if (!response.ok) throw new Error('Failed to fetch GL day details');
    return response.json();
  },

  async updateZusatz(id: string, data: { zeit_von?: string; zeit_bis?: string; kommentar?: string; schulung_ort?: string | null }): Promise<any> {
    const response = await fetch(`${FRAGEBOGEN_API}/zusatz-zeiterfassung/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to update zusatz zeiterfassung');
    }
    return response.json();
  },

  async deleteZusatz(id: string): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/zusatz-zeiterfassung/${id}`, {
      method: 'DELETE'
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to delete zusatz zeiterfassung');
    }
  },

  async updateDayTimes(glId: string, date: string, data: { day_start_time?: string; day_end_time?: string }): Promise<any> {
    const response = await fetch(`${FRAGEBOGEN_API}/day-tracking/update-times`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gebietsleiter_id: glId, date, ...data })
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to update day times');
    }
    return response.json();
  },

  // Admin only: undo today's day end so the GL can continue the day.
  async reopenDay(glId: string, date: string, updatedAt: string): Promise<{
    day_start_time: string | null; day_end_time: string | null; skipped_first_fahrzeit?: boolean;
    vehicle_usage?: string; vehicle_start_time?: string | null; km_stand_start?: number | null;
    km_stand_end?: number | null; status: string; updated_at: string;
  }> {
    const response = await fetch(`${FRAGEBOGEN_API}/day-tracking/reopen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gebietsleiter_id: glId, date, updated_at: updatedAt })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || 'Der Tag konnte nicht wieder geöffnet werden.');
    }
    return response.json();
  },

  async deleteEntry(id: string): Promise<void> {
    const response = await fetch(`${FRAGEBOGEN_API}/zeiterfassung/${id}`, {
      method: 'DELETE'
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to delete zeiterfassung');
    }
  }
};

// Default export for convenience
export default {
  questions: questionsApi,
  modules: modulesApi,
  fragebogen: fragebogenApi,
  responses: responsesApi,
  photos: photosApi,
  zeiterfassung: zeiterfassungApi,
  export: exportApi,
  API_URL: FRAGEBOGEN_API
};

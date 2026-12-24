import type { DemoDataset, TaskCategory, TaskRecord } from '../types/domain';
import {
  answerMockAskTaskpad,
  buildMockPerformanceInsights,
  buildMockReportSummary,
  extractMeetingTasksMock,
  generateMockChecklistSuggestions,
  generateMockClearerInstructions,
  generateMockTaskDescription,
  suggestImprovedTaskTitle,
  type MeetingTaskDraftPreview,
} from '../utils/operations';

/**
 * Future-ready frontend boundary for AI preview features.
 * Currently backed strictly by deterministic local helpers — no external API
 * calls, keys, or automated task mutations are permitted here.
 */
export type AiProviderMode = 'mock-local-only';

export interface AiPreviewService {
  readonly mode: AiProviderMode;
  askTaskpad(params: {
    query: string;
    dataset: DemoDataset;
    scopedTasks: TaskRecord[];
    todayIso: string;
    language: 'en' | 'hi';
  }): string;
  extractMeetingTasks(notes: string, language: 'en' | 'hi'): MeetingTaskDraftPreview[];
  buildPerformanceInsights(params: {
    dataset: DemoDataset;
    scopedTasks: TaskRecord[];
    todayIso: string;
    language: 'en' | 'hi';
  }): string[];
  buildReportSummary(params: {
    dataset: DemoDataset;
    scopedTasks: TaskRecord[];
    todayIso: string;
    language: 'en' | 'hi';
  }): string;
  improveTaskTitle(title: string, category: TaskCategory, language: 'en' | 'hi'): string;
  draftDescription(
    title: string,
    category: TaskCategory,
    departmentName: string,
    language: 'en' | 'hi'
  ): string;
  draftClearerInstructions(title: string, rawInstructions: string, language: 'en' | 'hi'): string;
  suggestChecklist(title: string, category: TaskCategory, language: 'en' | 'hi'): string[];
}

export const localMockAiPreviewService: AiPreviewService = {
  mode: 'mock-local-only',
  askTaskpad({ query, dataset, scopedTasks, todayIso, language }) {
    return answerMockAskTaskpad(query, dataset, scopedTasks, todayIso, language);
  },
  extractMeetingTasks(notes, language) {
    return extractMeetingTasksMock(notes, language);
  },
  buildPerformanceInsights({ dataset, scopedTasks, todayIso, language }) {
    return buildMockPerformanceInsights(dataset, scopedTasks, todayIso, language);
  },
  buildReportSummary({ dataset, scopedTasks, todayIso, language }) {
    return buildMockReportSummary(dataset, scopedTasks, todayIso, language);
  },
  improveTaskTitle(title, category, language) {
    return suggestImprovedTaskTitle(title, category, language);
  },
  draftDescription(title, category, departmentName, language) {
    return generateMockTaskDescription(title, category, departmentName, language);
  },
  draftClearerInstructions(title, rawInstructions, language) {
    return generateMockClearerInstructions(title, rawInstructions, language);
  },
  suggestChecklist(title, category, language) {
    return generateMockChecklistSuggestions(title, category, language);
  },
};

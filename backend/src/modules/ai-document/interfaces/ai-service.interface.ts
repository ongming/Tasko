import type { AiSuggestedTaskItem } from '../entities/ai-analysis.entity.js';

export const AI_SERVICE = 'AI_SERVICE';

export interface AiProjectMemberContext {
  id: string;
  fullName: string;
  email?: string;
  role?: string;
}

export interface AiWorkTypeContext {
  id: string;
  name: string;
  isDefault?: boolean;
}

export interface ExtractTasksInput {
  text: string;
  fileName: string;
  projectName: string;
  members: AiProjectMemberContext[];
  workTypes: AiWorkTypeContext[];
  currentDate: string;
  hint?: string;
}

export type AiProjectSetupMethod = 'kanban' | 'scrum' | 'scrumban';
export type AiProjectWorkflowCategory = 'TODO' | 'IN_PROGRESS' | 'DONE';

export interface AiSuggestedWorkflowStage {
  label: string;
  category: AiProjectWorkflowCategory;
}

export interface AiSuggestedWorkType {
  label: string;
  iconKey: string;
  isModule?: boolean;
}

export interface SuggestProjectSetupInput {
  projectName?: string;
  prompt?: string;
  documentText?: string;
  fileName?: string;
}

export interface AiProjectSetupSuggestion {
  projectName: string;
  method: AiProjectSetupMethod;
  workflow: AiSuggestedWorkflowStage[];
  workTypes: AiSuggestedWorkType[];
}

export interface IAiService {
  /**
   * Trích xuất danh sách công việc đề xuất có cấu trúc từ nội dung văn bản tài liệu
   */
  extractTasksFromText(input: ExtractTasksInput): Promise<AiSuggestedTaskItem[]>;

  /**
   * Đề xuất cấu trúc khởi tạo dự án (tên, phương pháp, quy trình, loại công việc) từ mô tả/tài liệu
   */
  suggestProjectSetup(input: SuggestProjectSetupInput): Promise<AiProjectSetupSuggestion>;
}

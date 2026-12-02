export type MemoryCategory =
  | "Projects"
  | "Personal Profile"
  | "Preferences"
  | "Knowledge"
  | "Technical Information"
  | "Decisions"
  | "Important Context"
  | "General Memories"
  | "Personal"
  | "General";

// ---------- Memory Delivery System types ----------

export type ExportFormat = "md" | "txt" | "json";

export interface DeliveryResult {
  format: ExportFormat;
  topic: string;
  memoryCount: number;
  content: string;
}

export type MemoryType =
  | "fact"
  | "preference"
  | "decision"
  | "project"
  | "architecture"
  | "context"
  | "knowledge";

export type MemoryStatus = "Pending" | "Approved";

export type RelationshipType =
  | "BELONGS_TO"
  | "RELATED_TO"
  | "DEPENDS_ON"
  | "SUPPORTS"
  | "REPLACES"
  | "CONTRADICTS"
  | "DERIVED_FROM";

export type PreferenceCategory =
  | "Communication Preferences"
  | "Learning Preferences"
  | "Programming Preferences"
  | "Development Preferences"
  | "Technology Preferences"
  | "Project Preferences"
  | "General Preferences";

export type PreferenceConfirmationStatus =
  | "Suggested"
  | "Confirmed"
  | "Rejected"
  | "Outdated";

export type ExtractionMode =
  | "Cloud AI (custom endpoint)"
  | "Local AI with Ollama"
  | "Local rule-based fallback";

export interface ProjectRecord {
  id: number;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
  memory_count?: number;
}

export interface FolderRecord {
  id: number;
  name: string;
  parent_id: number | null;
  project_id: number | null;
  description: string;
  is_system: number;
  created_at: string;
  updated_at: string;
  path?: string;
  memory_count?: number;
  children?: FolderRecord[];
}

export interface SourceRecord {
  id: number;
  name: string;
  source_type: string;
  url: string;
  created_at: string;
  memory_count?: number;
}

export interface MemoryRecord {
  id: number;
  content: string;
  category: string;
  memory_type: string;
  project_id: number | null;
  project_name?: string | null;
  folder_id: number | null;
  folder_path?: string | null;
  source: string;
  source_id: number | null;
  status: MemoryStatus;
  confidence: number;
  reason: string;
  is_outdated: number;
  created_at: string;
  updated_at: string;
  keywords: string;
  folders?: Array<{ id: number; name: string; path: string }>;
  tags?: string[];
}

export interface MemoryRelationship {
  id: number;
  source_memory_id: number;
  target_memory_id: number;
  relationship_type: RelationshipType;
  confidence: number;
  reason: string;
  created_by: string;
  created_at: string;
  source_content?: string;
  target_content?: string;
  source_category?: string;
  target_category?: string;
  source_project_name?: string | null;
  target_project_name?: string | null;
}

export interface MemoryVersionRecord {
  id: number;
  memory_id: number;
  version_number: number;
  content: string;
  category: string;
  memory_type: string;
  status: string;
  change_summary: string;
  changed_at: string;
  memory_preview?: string;
}

export interface MemoryDetailPayload {
  memory: MemoryRecord;
  relationships: MemoryRelationship[];
  versions: MemoryVersionRecord[];
}

export interface PreferenceRecord {
  id: number;
  statement: string;
  category: PreferenceCategory | string;
  confidence: number;
  source_id: number | null;
  source_label: string;
  first_identified_at: string;
  last_observed_at: string;
  evidence_count: number;
  confirmation_status: PreferenceConfirmationStatus;
  status: string;
  contradiction_note: string;
  updated_at: string;
}

export interface SuggestedRelationshipDraft {
  target_memory_id?: number | null;
  target_hint?: string;
  relationship_type: RelationshipType;
  confidence?: number;
  reason?: string;
}

export interface DuplicateMatchInfo {
  existing_memory_id: number;
  existing_content: string;
  similarity: number;
}

export interface ConflictMatchInfo {
  existing_memory_id: number;
  existing_content: string;
  conflict_type: "CONTRADICTS" | "REPLACES";
  reason: string;
}

export interface MemoryCandidate {
  content: string;
  category: string;
  memory_type?: string;
  project_name?: string | null;
  folder_id?: number | null;
  folder_path?: string;
  additional_folder_paths?: string[];
  keywords: string;
  tags?: string[];
  confidence?: number;
  reason?: string;
  suggested_relationships?: SuggestedRelationshipDraft[];
  duplicate_match?: DuplicateMatchInfo | null;
  conflict_match?: ConflictMatchInfo | null;
}

export interface PreferenceCandidate {
  statement: string;
  category: PreferenceCategory | string;
  confidence: number;
  reason: string;
  contradicts_preference_id?: number | null;
  contradicts_statement?: string | null;
  matches_preference_id?: number | null;
}

export interface ExtractionAnalysisResult {
  candidates: MemoryCandidate[];
  preferences: PreferenceCandidate[];
  detected_projects: string[];
  suggested_new_folders: string[];
  batches_processed: number;
}

export interface SearchResult extends MemoryRecord {
  score: number;
  connected_memories?: MemoryRelationship[];
}

export interface SmartSearchResponse {
  memories: SearchResult[];
  preferences: PreferenceRecord[];
  matched_projects: ProjectRecord[];
  query_summary: string;
}

export interface GraphNode {
  id: number;
  label: string;
  content: string;
  category: string;
  memory_type: string;
  status: string;
  project_id: number | null;
  project_name: string | null;
  folder_path: string | null;
  is_outdated: number;
  confidence: number;
  degree: number;
}

export interface GraphEdge {
  id: number;
  source: number;
  target: number;
  relationship_type: RelationshipType;
  confidence: number;
  reason: string;
}

export interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  total_memories_in_db: number;
}

export interface OverviewStats {
  total: number;
  approved: number;
  pending: number;
  projects: number;
  folders: number;
  relationships: number;
  preferences: number;
  confirmed_preferences: number;
}

export interface LocalAiSettings {
  ollamaUrl: string;
  ollamaModel: string;
}

export interface CloudAiSettings {
  endpoint: string;
  model: string;
}

export interface DashboardTelemetry {
  series: Array<{ date: string; label: string; count: number }>;
  recentActivity: Array<{
    id: string;
    kind: "memory" | "version" | "source" | "relationship";
    title: string;
    timestamp: string;
    memory_id?: number;
  }>;
  recentMemories: MemoryRecord[];
}

export interface UiPreferences {
  displayName: string;
  themeVariant: "obsidian" | "midnight";
  useBothLocalAndCloud: boolean;
}

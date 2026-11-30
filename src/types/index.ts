// Canonical shared types aligned with the backend contract.
// See: storyline-backend/src/modules/narrative/types.ts and docs/INTEGRATION_CONTRACT.md

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type AppRole = "reader" | "creator" | "moderator" | "administrator";
export type StoryStatus = "draft" | "published" | "archived";
export type VersionStatus = "draft" | "published" | "superseded";

export type StoryFormat = "branching-v1" | string;

// ---- Narrative types (branching-v1) ----

export interface NarrativeChoice {
  id: string;
  label: string;
  target: string;
  condition?: {
    variable: string;
    operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
    value: Json;
  };
  effects?: Array<{
    variable: string;
    operation: "set" | "add" | "subtract";
    value: number | string | boolean;
  }>;
}

export interface NarrativeNode {
  id: string;
  type: "passage";
  title?: string;
  content: string;
  choices?: NarrativeChoice[];
  terminal?: boolean;
}

export interface BranchingDocument {
  format: "branching-v1";
  startNodeId: string;
  nodes: NarrativeNode[];
  initialVariables?: Record<string, Json>;
}

export interface RuntimeState {
  nodeId: string;
  variables: Record<string, Json>;
  history: Array<{ nodeId: string; choiceId?: string; at: string }>;
  completed: boolean;
}

export interface RuntimeView {
  node: NarrativeNode;
  availableChoices: NarrativeChoice[];
  state: RuntimeState;
}

// ---- Database row types ----

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserRole {
  user_id: string;
  role: AppRole;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface Story {
  id: string;
  creator_id: string;
  title: string;
  synopsis: string;
  language: string;
  format: string;
  cover_path: string | null;
  status: StoryStatus;
  published_version_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoryVersion {
  id: string;
  story_id: string;
  version_number: number;
  format: string;
  adapter_id: string;
  adapter_version: string;
  capabilities: string[];
  narrative_document: BranchingDocument;
  status: VersionStatus;
  published_at: string | null;
  created_at: string;
}

export interface StoryWithTag {
  name: string;
}

export interface StoryWithCategory {
  category_id: string;
  categories: Category;
}

export interface StoryDetail extends Story {
  story_versions?: StoryVersion[];
  story_tags?: StoryWithTag[];
  story_categories?: StoryWithCategory[];
  creator?: Profile;
}

export interface UserLibraryEntry {
  user_id: string;
  story_id: string;
  created_at: string;
  stories: Story;
}

export interface ReaderProgress {
  id: string;
  user_id: string;
  story_id: string;
  version_id: string;
  runtime_state: RuntimeState;
  position: string;
  completed: boolean;
  last_read_at: string;
}

export interface Comment {
  id: string;
  story_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  status: string;
  created_at: string;
  author?: Profile;
}

export interface Review {
  id: string;
  story_id: string;
  user_id: string;
  rating: number;
  body: string;
  created_at: string;
  author?: Profile;
}

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface Report {
  id: string;
  reporter_id: string;
  entity_type: "story" | "comment" | "user";
  entity_id: string;
  reason: string;
  status: string;
  handled_by: string | null;
  created_at: string;
}

export interface Follow {
  follower_id: string;
  creator_id: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

// ---- Pagination ----

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ---- Error codes ----

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INVALID_TRANSITION"
  | "VERSION_UNAVAILABLE"
  | "INTERNAL_ERROR";

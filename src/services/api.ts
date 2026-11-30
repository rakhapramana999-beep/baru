import { supabase } from "./supabase";
import type {
  Category,
  Comment,
  Notification,
  Paginated,
  ReaderProgress,
  Review,
  Story,
  StoryDetail,
  StoryVersion,
  UserLibraryEntry,
  Report,
  AuditLog,
  Profile,
  UserRole,
} from "@/types";
import type { RuntimeState } from "@/types";

// ---------- Auth ----------

export async function signIn(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUp(email: string, password: string, username: string) {
  return supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  });
}

export async function signOut() {
  return supabase.auth.signOut();
}

export async function resetPassword(email: string) {
  return supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
}

export async function updatePassword(newPassword: string) {
  return supabase.auth.updateUser({ password: newPassword });
}

// ---------- Profile ----------

export async function getProfile(userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function getProfilesByIds(userIds: string[]) {
  if (!userIds.length) return [] as Profile[];
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .in("id", userIds);
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function updateProfile(
  userId: string,
  updates: { display_name?: string; bio?: string; avatar_path?: string | null }
) {
  const { data, error } = await supabase
    .from("profiles")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", userId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

// ---------- Roles ----------

export async function getRole(userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data as UserRole | null;
}

export async function getAllRoles() {
  const { data, error } = await supabase
    .from("user_roles")
    .select("user_id, role, updated_at, profiles(username, display_name, avatar_path)")
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return data as unknown as Array<UserRole & { profiles: Profile | Profile[] | null }>;
}

export async function updateRole(userId: string, role: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as UserRole | null;
}

// ---------- Categories ----------

export async function getCategories() {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("name");
  if (error) throw error;
  return (data ?? []) as Category[];
}

export async function createCategory(name: string, slug: string) {
  const { data, error } = await supabase
    .from("categories")
    .insert({ name, slug: slug || name.toLowerCase().replace(/\s+/g, "-") })
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as Category | null;
}

export async function deleteCategory(id: string) {
  const { error } = await supabase.from("categories").delete().eq("id", id);
  if (error) throw error;
}

// ---------- Discovery ----------

export async function discoverStories(params: {
  q?: string;
  categoryId?: string;
  sort?: "recent" | "oldest";
  page?: number;
  pageSize?: number;
}): Promise<Paginated<Story>> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("stories")
    .select("id,title,synopsis,cover_path,creator_id,format,status,updated_at,created_at,language,published_version_id", {
      count: "exact",
    })
    .eq("status", "published");

  if (params.sort === "oldest") {
    query = query.order("created_at", { ascending: true });
  } else {
    query = query.order("updated_at", { ascending: false });
  }

  if (params.q?.trim()) {
    query = query.textSearch("search_document", params.q.trim(), {
      type: "websearch",
      config: "simple",
    });
  }

  if (params.categoryId) {
    query = query.in(
      "id",
      supabase
        .from("story_categories")
        .select("story_id")
        .eq("category_id", params.categoryId)
    );
  }

  const { data, error, count } = await query.range(from, to);
  if (error) throw error;
  return { items: (data ?? []) as Story[], total: count ?? 0, page, pageSize };
}

export async function getFeaturedStories(limit = 6): Promise<Story[]> {
  const { data, error } = await supabase
    .from("stories")
    .select("id,title,synopsis,cover_path,creator_id,format,status,updated_at,created_at,language,published_version_id")
    .eq("status", "published")
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as Story[];
}

export async function getTrendingStories(limit = 6): Promise<Story[]> {
  const { data, error } = await supabase
    .from("stories")
    .select("id,title,synopsis,cover_path,creator_id,format,status,updated_at,created_at,language,published_version_id")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as Story[];
}

// ---------- Story detail ----------

export async function getStoryDetail(storyId: string): Promise<StoryDetail | null> {
  const { data, error } = await supabase
    .from("stories")
    .select(
      "*, story_versions(*), story_tags(name), story_categories(category_id, categories(id,name,slug))"
    )
    .eq("id", storyId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const detail = data as unknown as StoryDetail;
  if (detail.creator_id) {
    const [creator] = await getProfilesByIds([detail.creator_id]);
    detail.creator = creator ?? undefined;
  }
  return detail;
}

export async function getPublishedVersion(storyId: string): Promise<StoryVersion | null> {
  const { data: story } = await supabase
    .from("stories")
    .select("published_version_id")
    .eq("id", storyId)
    .maybeSingle();
  if (!story?.published_version_id) return null;

  const { data, error } = await supabase
    .from("story_versions")
    .select("*")
    .eq("id", story.published_version_id)
    .maybeSingle();
  if (error) throw error;
  return data as StoryVersion | null;
}

// ---------- Creator: stories ----------

export async function getMyStories(
  creatorId: string,
  page = 1,
  pageSize = 20
): Promise<Paginated<Story>> {
  const from = (page - 1) * pageSize;
  const { data, error, count } = await supabase
    .from("stories")
    .select("*", { count: "exact" })
    .eq("creator_id", creatorId)
    .order("updated_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) throw error;
  return { items: (data ?? []) as Story[], total: count ?? 0, page, pageSize };
}

export async function createStory(input: {
  title: string;
  synopsis: string;
  language: string;
  format: string;
  coverPath?: string | null;
  categoryIds?: string[];
  tags?: string[];
}): Promise<Story> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");

  const { data: story, error } = await supabase
    .from("stories")
    .insert({
      creator_id: user.id,
      title: input.title,
      synopsis: input.synopsis,
      language: input.language,
      format: input.format,
      cover_path: input.coverPath ?? null,
      status: "draft",
    })
    .select("*")
    .single();
  if (error) throw error;

  if (input.categoryIds?.length) {
    await supabase
      .from("story_categories")
      .insert(input.categoryIds.map((c) => ({ story_id: story.id, category_id: c })));
  }
  if (input.tags?.length) {
    await supabase
      .from("story_tags")
      .insert(input.tags.map((t) => ({ story_id: story.id, name: t })));
  }
  return story as Story;
}

export async function updateStory(
  storyId: string,
  updates: {
    title?: string;
    synopsis?: string;
    language?: string;
    cover_path?: string | null;
  }
) {
  const { data, error } = await supabase
    .from("stories")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", storyId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as Story | null;
}

export async function deleteStory(storyId: string) {
  const { error } = await supabase.from("stories").delete().eq("id", storyId);
  if (error) throw error;
}

// ---------- Story versions ----------

export async function getStoryVersions(storyId: string): Promise<StoryVersion[]> {
  const { data, error } = await supabase
    .from("story_versions")
    .select("*")
    .eq("story_id", storyId)
    .order("version_number", { ascending: false });
  if (error) throw error;
  return (data ?? []) as StoryVersion[];
}

export async function getLatestDraftVersion(
  storyId: string
): Promise<StoryVersion | null> {
  const { data, error } = await supabase
    .from("story_versions")
    .select("*")
    .eq("story_id", storyId)
    .eq("status", "draft")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as StoryVersion | null;
}

export async function createDraftVersion(
  storyId: string,
  input: {
    format: string;
    narrative_document: unknown;
  }
): Promise<StoryVersion> {
  const versions = await getStoryVersions(storyId);
  const nextVersion = (versions[0]?.version_number ?? 0) + 1;

  const { data, error } = await supabase
    .from("story_versions")
    .insert({
      story_id: storyId,
      version_number: nextVersion,
      format: input.format,
      adapter_id: "storyline.branching",
      adapter_version: "1.0.0",
      capabilities: ["choices", "conditions", "variables", "save-restore", "completion"],
      narrative_document: input.narrative_document,
      status: "draft",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as StoryVersion;
}

export async function updateDraftVersion(
  versionId: string,
  narrativeDocument: unknown
): Promise<StoryVersion> {
  const { data, error } = await supabase
    .from("story_versions")
    .update({ narrative_document: narrativeDocument })
    .eq("id", versionId)
    .eq("status", "draft")
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Version not found or not editable");
  return data as StoryVersion;
}

// ---------- Publishing ----------

export async function publishStory(storyId: string, versionId: string) {
  const { data, error } = await supabase.rpc("publish_story", {
    p_story_id: storyId,
    p_version_id: versionId,
  });
  if (error) throw error;
  return data as Story;
}

// ---------- Library ----------

export async function addToLibrary(storyId: string) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const { error } = await supabase
    .from("user_library")
    .upsert({ user_id: user.id, story_id: storyId }, { onConflict: "user_id,story_id" });
  if (error) throw error;
}

export async function removeFromLibrary(storyId: string) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const { error } = await supabase
    .from("user_library")
    .delete()
    .eq("user_id", user.id)
    .eq("story_id", storyId);
  if (error) throw error;
}

export async function isInLibrary(storyId: string): Promise<boolean> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await supabase
    .from("user_library")
    .select("story_id")
    .eq("user_id", user.id)
    .eq("story_id", storyId)
    .maybeSingle();
  return Boolean(data);
}

export async function getLibrary(
  page = 1,
  pageSize = 20
): Promise<Paginated<UserLibraryEntry>> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { items: [], total: 0, page, pageSize };
  const from = (page - 1) * pageSize;
  const { data, error, count } = await supabase
    .from("user_library")
    .select("*, stories(*)", { count: "exact" })
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) throw error;
  return {
    items: (data ?? []) as UserLibraryEntry[],
    total: count ?? 0,
    page,
    pageSize,
  };
}

// ---------- Reader progress ----------

export async function getReaderProgress(
  storyId: string
): Promise<ReaderProgress | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("reader_progress")
    .select("*")
    .eq("user_id", user.id)
    .eq("story_id", storyId)
    .maybeSingle();
  if (error) throw error;
  return data as ReaderProgress | null;
}

export async function saveReaderProgress(input: {
  storyId: string;
  versionId: string;
  runtimeState: RuntimeState;
  position: string;
  completed: boolean;
}): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const { error } = await supabase.from("reader_progress").upsert(
    {
      user_id: user.id,
      story_id: input.storyId,
      version_id: input.versionId,
      runtime_state: input.runtimeState,
      position: input.position,
      completed: input.completed,
      last_read_at: new Date().toISOString(),
    },
    { onConflict: "user_id,story_id" }
  );
  if (error) throw error;
}

export async function getContinueReading(limit = 6) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("reader_progress")
    .select("*, stories(id,title,synopsis,cover_path,format,status)")
    .eq("user_id", user.id)
    .order("last_read_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

// ---------- Community: comments ----------

export async function getComments(storyId: string): Promise<Comment[]> {
  const { data, error } = await supabase
    .from("comments")
    .select("*")
    .eq("story_id", storyId)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const comments = (data ?? []) as Comment[];
  const authorIds = [...new Set(comments.map((c) => c.user_id))];
  if (authorIds.length) {
    const authors = await getProfilesByIds(authorIds);
    const map = new Map(authors.map((a) => [a.id, a]));
    comments.forEach((c) => {
      c.author = map.get(c.user_id);
    });
  }
  return comments;
}

export async function createComment(
  storyId: string,
  body: string,
  parentId?: string | null
): Promise<Comment> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const { data, error } = await supabase
    .from("comments")
    .insert({
      story_id: storyId,
      user_id: user.id,
      body,
      parent_id: parentId ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Comment;
}

export async function deleteComment(commentId: string) {
  const { error } = await supabase.from("comments").delete().eq("id", commentId);
  if (error) throw error;
}

// ---------- Community: reviews ----------

export async function getReviews(storyId: string): Promise<Review[]> {
  const { data, error } = await supabase
    .from("reviews")
    .select("*")
    .eq("story_id", storyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const reviews = (data ?? []) as Review[];
  const authorIds = [...new Set(reviews.map((r) => r.user_id))];
  if (authorIds.length) {
    const authors = await getProfilesByIds(authorIds);
    const map = new Map(authors.map((a) => [a.id, a]));
    reviews.forEach((r) => {
      r.author = map.get(r.user_id);
    });
  }
  return reviews;
}

export async function upsertReview(
  storyId: string,
  rating: number,
  body: string
): Promise<Review> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const { data, error } = await supabase
    .from("reviews")
    .upsert(
      { story_id: storyId, user_id: user.id, rating, body },
      { onConflict: "story_id,user_id" }
    )
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as Review;
}

// ---------- Follows ----------

export async function isFollowing(creatorId: string): Promise<boolean> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await supabase
    .from("follows")
    .select("creator_id")
    .eq("follower_id", user.id)
    .eq("creator_id", creatorId)
    .maybeSingle();
  return Boolean(data);
}

export async function toggleFollow(creatorId: string): Promise<boolean> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const following = await isFollowing(creatorId);
  if (following) {
    await supabase
      .from("follows")
      .delete()
      .eq("follower_id", user.id)
      .eq("creator_id", creatorId);
    return false;
  } else {
    await supabase
      .from("follows")
      .insert({ follower_id: user.id, creator_id: creatorId });
    return true;
  }
}

export async function getFollowersCount(creatorId: string): Promise<number> {
  const { count } = await supabase
    .from("follows")
    .select("*", { count: "exact", head: true })
    .eq("creator_id", creatorId);
  return count ?? 0;
}

// ---------- Notifications ----------

export async function getNotifications(
  page = 1,
  pageSize = 20
): Promise<Paginated<Notification>> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { items: [], total: 0, page, pageSize };
  const from = (page - 1) * pageSize;
  const { data, error, count } = await supabase
    .from("notifications")
    .select("*", { count: "exact" })
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) throw error;
  return {
    items: (data ?? []) as Notification[],
    total: count ?? 0,
    page,
    pageSize,
  };
}

export async function markNotificationRead(notificationId: string) {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId);
  if (error) throw error;
}

export async function markAllNotificationsRead() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("read_at", null);
  if (error) throw error;
}

// ---------- Reports ----------

export async function createReport(input: {
  entityType: "story" | "comment" | "user";
  entityId: string;
  reason: string;
}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const { data, error } = await supabase
    .from("reports")
    .insert({
      reporter_id: user.id,
      entity_type: input.entityType,
      entity_id: input.entityId,
      reason: input.reason,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Report;
}

export async function getReports(
  status?: string,
  page = 1,
  pageSize = 20
): Promise<Paginated<Report>> {
  let query = supabase
    .from("reports")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  const from = (page - 1) * pageSize;
  const { data, error, count } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { items: (data ?? []) as Report[], total: count ?? 0, page, pageSize };
}

export async function updateReportStatus(
  reportId: string,
  status: string
) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");
  const { data, error } = await supabase
    .from("reports")
    .update({ status, handled_by: user.id })
    .eq("id", reportId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as Report | null;
}

// ---------- Audit logs ----------

export async function getAuditLogs(
  page = 1,
  pageSize = 20
): Promise<Paginated<AuditLog>> {
  const from = (page - 1) * pageSize;
  const { data, error, count } = await supabase
    .from("audit_logs")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) throw error;
  return { items: (data ?? []) as AuditLog[], total: count ?? 0, page, pageSize };
}

// ---------- Storage ----------

export async function uploadCoverImage(
  file: File,
  userId: string
): Promise<string> {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type))
    throw new Error("Only JPEG, PNG, and WebP images are allowed");
  if (file.size > 10 * 1024 * 1024)
    throw new Error("Image must be under 10 MiB");

  const ext = file.name.split(".").pop() ?? "png";
  const path = `${userId}/covers/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("story-assets")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function getSignedUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("story-assets")
    .createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
}

// ---------- Admin: all stories ----------

export async function getAllStories(
  status?: string,
  page = 1,
  pageSize = 20
): Promise<Paginated<Story>> {
  let query = supabase
    .from("stories")
    .select("*", { count: "exact" })
    .order("updated_at", { ascending: false });
  if (status) query = query.eq("status", status);
  const from = (page - 1) * pageSize;
  const { data, error, count } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { items: (data ?? []) as Story[], total: count ?? 0, page, pageSize };
}

// ---------- Platform stats ----------

export async function getPlatformStats() {
  const [users, stories, published, reports, comments] = await Promise.all([
    supabase.from("profiles").select("*", { count: "exact", head: true }),
    supabase.from("stories").select("*", { count: "exact", head: true }),
    supabase.from("stories").select("*", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("reports").select("*", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("comments").select("*", { count: "exact", head: true }),
  ]);
  return {
    users: users.count ?? 0,
    stories: stories.count ?? 0,
    published: published.count ?? 0,
    openReports: reports.count ?? 0,
    comments: comments.count ?? 0,
  };
}

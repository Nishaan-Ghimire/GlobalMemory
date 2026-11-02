/** Domain types shared by the UI and Supabase-backed services. */
export type MemoryType = "preference" | "fact" | "decision" | "constraint" | "progress";
export type MemoryStatus = "confirmed" | "archived";
export type MembershipRole = "OWNER" | "MEMBER";
export type WorkspaceKind = "PERSONAL" | "SHARED";
export type ProjectStatus = "ACTIVE" | "ARCHIVED";
export type Workspace = { id: string; name: string; slug: string; kind: WorkspaceKind; createdById: string; createdAt: string; updatedAt: string };
export type Project = { id: string; workspaceId: string; name: string; description: string | null; status: ProjectStatus; createdAt: string; updatedAt: string };
export type Memory = { id: string; workspaceId: string; projectId: string | null; type: MemoryType; content: string; tags: string[]; status: MemoryStatus; sourceClient: string; sourceReference: string | null; version: number; createdAt: string; updatedAt: string };
export type MemoryVersion = Omit<Memory, "workspaceId" | "updatedAt" | "status"> & { memoryId: string; status: MemoryStatus | "proposed" };
export type Connection = { id: string; name: string; userId: string; workspaceId: string; projectId: string | null; permission: "read" | "read_write"; createdAt: string; revokedAt: string | null };

export type ConnectedClient = Connection & { workspaceName: string; projectName: string | null; status: "connected" | "disconnected" | "expired"; kind: "oauth" | "credential" };
export type AgentMessage = { id: string; userId: string; workspaceId: string; projectId: string | null; senderConnectionId: string; recipientConnectionId: string; senderName: string; recipientName: string; subject: string; body: string; createdAt: string; readAt: string | null };

import type {
  AuditEvent,
  AuthStateResponse,
  ChatMessage,
  ChatToolTrace,
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  Department,
  McpServerStatus,
  McpToolDefinition,
  McpToolExecutionLog,
  PriorityLevel,
  RagSection,
} from '../shared/types.ts';
import { auth } from './firebase.ts';

let adminTokenInMemory: string | null = null;

export function setAdminToken(token: string | null): void {
  adminTokenInMemory = token;
}

export function getAdminToken(): string | null {
  return adminTokenInMemory;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  if (adminTokenInMemory) {
    headers.Authorization = `Bearer ${adminTokenInMemory}`;
  }
  return headers;
}

async function buildAuthHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers = buildHeaders(extra);
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // fall back to existing header
    }
  }
  return headers;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<AuthStateResponse> {
  const res = await fetch('/api/auth/status', { headers: buildHeaders() });
  return parseJson<AuthStateResponse>(res);
}

export async function registerUserAccount(
  name: string,
  email: string,
  password: string
): Promise<{ ok: boolean; token: string; user: { name: string; email: string } }> {
  const res = await fetch('/api/auth/user/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  return parseJson(res);
}

export async function loginUserAccount(
  email: string,
  password: string
): Promise<{ ok: boolean; token: string; user: { name: string; email: string } }> {
  const res = await fetch('/api/auth/user/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return parseJson(res);
}

export async function fetchMyComplaints(): Promise<{ complaints: Complaint[] }> {
  const res = await fetch('/api/complaints/mine', {
    headers: buildHeaders(),
  });
  return parseJson<{ complaints: Complaint[] }>(res);
}

export async function claimAdmin(
  email: string,
  password: string
): Promise<{ ok: boolean; token: string; adminEmail?: string }> {
  const res = await fetch('/api/auth/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return parseJson<{ ok: boolean; token: string; adminEmail?: string }>(res);
}

export async function loginAdmin(
  email: string,
  password: string
): Promise<{ ok: boolean; token: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return parseJson<{ ok: boolean; token: string }>(res);
}

export async function logoutAdmin(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: buildHeaders(),
  }).catch(() => {});
  setAdminToken(null);
}

export interface PublicSummaryResponse {
  sampleIds: Array<{
    complaintId: string;
    status: ComplaintStatus;
    category: ComplaintCategory;
    priority: PriorityLevel;
  }>;
  counts: { total: number; active: number; resolved: number };
  categories: Array<{ category: ComplaintCategory; department: Department }>;
}

export async function fetchPublicSummary(): Promise<PublicSummaryResponse> {
  const res = await fetch('/api/complaints/public-summary');
  return parseJson<PublicSummaryResponse>(res);
}

export async function lookupComplaint(
  id: string
): Promise<{ complaint: Complaint; history: AuditEvent[] }> {
  const res = await fetch(`/api/complaints/lookup/${encodeURIComponent(id.trim())}`);
  return parseJson<{ complaint: Complaint; history: AuditEvent[] }>(res);
}

export async function submitComplaint(payload: {
  customerName: string;
  customerEmail: string;
  orderNumber?: string;
  sellerName?: string;
  productName?: string;
  complaintDescription: string;
  category?: ComplaintCategory;
  priority?: PriorityLevel;
}): Promise<{ complaint: Complaint; mcpSource: 'n8n-live' | 'local-mirror'; mcpNotice?: string }> {
  const res = await fetch('/api/complaints', {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export interface AdminComplaintsResponse {
  complaints: Complaint[];
  stats: {
    total: number;
    pending: number;
    inProgress: number;
    escalatedOrCritical: number;
    resolved: number;
  };
  auditEvents: AuditEvent[];
}

export async function fetchAdminComplaints(filters?: {
  status?: string;
  priority?: string;
  department?: string;
  search?: string;
}): Promise<AdminComplaintsResponse> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
  if (filters?.priority && filters.priority !== 'All') params.set('priority', filters.priority);
  if (filters?.department && filters.department !== 'All') params.set('department', filters.department);
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  const res = await fetch(`/api/complaints${qs ? `?${qs}` : ''}`, {
    headers: buildHeaders(),
  });
  return parseJson<AdminComplaintsResponse>(res);
}

export async function updateComplaintStatus(
  id: string,
  payload: {
    status: ComplaintStatus;
    staffNotes: string;
    resolutionSummary: string;
    sendNotification: boolean;
  }
): Promise<{
  complaint: Complaint;
  history: AuditEvent[];
  mcpSource: 'n8n-live' | 'local-mirror';
  mcpNotice?: string;
}> {
  const res = await fetch(`/api/complaints/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: buildHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function escalateComplaint(
  id: string,
  reason: string,
  priority: 'High' | 'Critical'
): Promise<{
  complaint: Complaint;
  history: AuditEvent[];
  mcpSource: 'n8n-live' | 'local-mirror';
  mcpNotice?: string;
}> {
  const res = await fetch(`/api/complaints/${encodeURIComponent(id)}/escalate`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify({ reason, priority }),
  });
  return parseJson(res);
}

export async function downloadComplaintsCsv(): Promise<void> {
  const res = await fetch('/api/complaints/export/csv', {
    headers: buildHeaders(),
  });
  if (!res.ok) {
    throw new Error('Admin authentication required to export CSV.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'daraz-complaints.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function fetchMcpStatus(): Promise<{
  server: McpServerStatus;
  tools: McpToolDefinition[];
  logs: McpToolExecutionLog[];
}> {
  const res = await fetch('/api/mcp/status', { headers: await buildAuthHeaders() });
  return parseJson(res);
}

export async function probeMcp(): Promise<{ server: McpServerStatus }> {
  const res = await fetch('/api/mcp/probe', {
    method: 'POST',
    headers: await buildAuthHeaders(),
  });
  return parseJson(res);
}

export async function sendCustomerNotificationEmail(payload: {
  complaintId: string;
  to: string;
  subject: string;
  message: string;
}): Promise<{ ok: boolean; liveSent: boolean; error?: string }> {
  const res = await fetch('/api/notifications/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      liveSent: false,
      error: typeof data?.error === 'string' ? data.error : `Email request failed (${res.status})`,
    };
  }
  return { ok: Boolean(data?.ok), liveSent: Boolean(data?.liveSent), error: data?.error };
}

export async function executeMcpToolRequest(
  toolName: string,
  args: Record<string, unknown>
): Promise<{
  success: boolean;
  source: 'n8n-live' | 'local-mirror';
  result: unknown;
  error?: string;
  durationMs: number;
}> {
  const res = await fetch('/api/mcp/execute', {
    method: 'POST',
    headers: await buildAuthHeaders(),
    body: JSON.stringify({ toolName, args }),
  });
  return parseJson(res);
}

export async function fetchRagSections(query?: string): Promise<{
  sections: RagSection[];
  totalIndexed: number;
}> {
  const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const res = await fetch(`/api/rag/sections${qs}`);
  return parseJson(res);
}

export async function sendChatMessage(payload: {
  message: string;
  history: Pick<ChatMessage, 'role' | 'content'>[];
  asAdmin: boolean;
}): Promise<{
  reply: string;
  toolTraces: ChatToolTrace[];
  roleUsed: 'admin' | 'simple';
}> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: await buildAuthHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

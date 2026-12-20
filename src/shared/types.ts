export type UserRole = 'simple' | 'admin';

export type ComplaintCategory =
  | 'Delivery'
  | 'Product Quality'
  | 'Billing & Payment'
  | 'Refund & Returns'
  | 'Seller Issue'
  | 'Order Cancellation'
  | 'Customer Service'
  | 'Technical / Account Issue'
  | 'Other';

export type Department =
  | 'Delivery Department'
  | 'Quality Assurance Department'
  | 'Billing Department'
  | 'Refunds Department'
  | 'Seller Support Department'
  | 'Customer Service Department'
  | 'IT Support Department';

export type PriorityLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export type ComplaintStatus =
  | 'Pending'
  | 'Assigned'
  | 'In Progress'
  | 'Awaiting Customer'
  | 'Escalated'
  | 'Resolved'
  | 'Closed'
  | 'Rejected';

export interface Complaint {
  complaintId: string;
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  sellerName: string;
  productName: string;
  complaintDescription: string;
  category: ComplaintCategory;
  department: Department;
  priority: PriorityLevel;
  status: ComplaintStatus;
  dateSubmitted: string;
  lastUpdated: string;
  staffNotes: string;
  resolutionSummary: string;
}

export interface AuditEvent {
  id: string;
  complaintId: string;
  action: string;
  actor: 'Customer' | 'Admin' | 'AI Assistant' | 'System';
  summary: string;
  previousStatus?: ComplaintStatus;
  nextStatus?: ComplaintStatus;
  notificationSent?: boolean;
  timestamp: string;
}

export interface McpToolExecutionLog {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  source: 'n8n-live' | 'local-mirror';
  success: boolean;
  durationMs: number;
  error?: string;
  timestamp: string;
  actor: UserRole | 'ai-agent';
}

export interface McpToolParamSpec {
  name: string;
  type: 'string' | 'number' | 'boolean';
  required?: boolean;
  description: string;
  enumValues?: string[];
  defaultValue?: string;
}

export interface McpToolDefinition {
  name: string;
  label: string;
  nodeType: 'Google Sheets' | 'Gmail' | 'Vector Store';
  operation: string;
  adminOnly: boolean;
  description: string;
  parameters: McpToolParamSpec[];
  sampleArgs: Record<string, string>;
}

export interface ChatToolTrace {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  source: 'n8n-live' | 'local-mirror';
  success: boolean;
  error?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTraces?: ChatToolTrace[];
  timestamp: string;
  isError?: boolean;
}

export interface RagSection {
  id: string;
  title: string;
  category: 'Overview' | 'Submission' | 'Routing & SLA' | 'Policies' | 'Delivery & Payments' | 'Workflow' | 'FAQ';
  content: string;
  keywords: string[];
}

export interface McpServerStatus {
  endpointUrl: string;
  lastCheckedAt: string | null;
  liveReachable: boolean;
  remoteToolsCount: number;
  remoteTools: Array<{ name: string; description?: string }>;
  lastError: string | null;
}

export interface AuthUser {
  name: string;
  email: string;
}

export interface AuthStateResponse {
  adminConfigured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  authenticated: boolean;
  role: UserRole | null;
  user?: AuthUser;
  adminEmail?: string;
}

export type AppView =
  | 'overview'
  | 'chat'
  | 'submit'
  | 'status-update'
  | 'track'
  | 'mcp'
  | 'knowledge';

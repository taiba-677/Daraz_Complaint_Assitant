import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CATEGORY_TO_DEPARTMENT,
  inferCategoryAndPriority,
} from '../src/shared/constants.ts';
import type {
  AuditEvent,
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  Department,
  McpToolExecutionLog,
  PriorityLevel,
} from '../src/shared/types.ts';

interface StoredAdminCredential {
  email: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

interface StoredUserAccount {
  name: string;
  email: string;
  salt: string;
  hash: string;
  createdAt: string;
}

const DEFAULT_ADMIN_EMAIL = 'taibamalik210@gmail.com';

interface PersistedState {
  nextSequence: number;
  complaints: Complaint[];
  auditEvents: AuditEvent[];
  mcpLogs: McpToolExecutionLog[];
  adminCredential: StoredAdminCredential | null;
  users: StoredUserAccount[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'complaints_store.json');

// Verify path confinement strictly inside DATA_DIR
if (!STORE_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Store file path escapes data directory');
}

function nowIso(): string {
  return new Date().toISOString();
}

function seedState(): PersistedState {
  const complaints: Complaint[] = [
    {
      complaintId: 'CMP-6070',
      customerName: 'Tayyaba Shakeel',
      customerEmail: 'tayyabashakeel011@gmail.com',
      orderNumber: 'Order-11',
      sellerName: 'Saif',
      productName: '',
      complaintDescription: 'Customer ordered shoes in medium size but received a larger size.',
      category: 'Delivery',
      department: 'Delivery Department',
      priority: 'Medium',
      status: 'In Progress',
      dateSubmitted: '2026-12-20T11:55:46.361+05:00',
      lastUpdated: '2026-12-20T11:55:53.570+05:00',
      staffNotes: '',
      resolutionSummary: '',
    },
  ];

  const auditEvents: AuditEvent[] = [
    {
      id: 'evt-6070-2',
      complaintId: 'CMP-6070',
      action: 'Status Updated',
      actor: 'System',
      summary: 'Assigned to Delivery Department and moved to In Progress.',
      previousStatus: 'Pending',
      nextStatus: 'In Progress',
      notificationSent: false,
      timestamp: '2026-12-20T11:55:53.570+05:00',
    },
    {
      id: 'evt-6070-1',
      complaintId: 'CMP-6070',
      action: 'Complaint Submitted',
      actor: 'Customer',
      summary: 'Categorized as Delivery (Medium) for Order-11 from seller Saif.',
      nextStatus: 'Pending',
      notificationSent: true,
      timestamp: '2026-12-20T11:55:46.361+05:00',
    },
  ];

  return {
    nextSequence: 6071,
    complaints,
    auditEvents,
    mcpLogs: [],
    adminCredential: null,
    users: [],
  };
}

interface SessionRecord {
  role: 'admin' | 'simple';
  user?: { name: string; email: string };
  createdAt: number;
}

let state: PersistedState = loadState();
const sessions = new Map<string, SessionRecord>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function loadState(): PersistedState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.complaints) && typeof parsed.nextSequence === 'number') {
        return {
          nextSequence: parsed.nextSequence,
          complaints: parsed.complaints,
          auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : [],
          mcpLogs: Array.isArray(parsed.mcpLogs) ? parsed.mcpLogs : [],
          adminCredential: parsed.adminCredential ?? null,
          users: Array.isArray(parsed.users) ? parsed.users : [],
        };
      }
    }
  } catch (err) {
    console.warn('Could not load persisted complaint store; initializing defaults.', err);
  }
  const initial = seedState();
  saveState(initial);
  return initial;
}

function saveState(next: PersistedState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = path.resolve(DATA_DIR, 'complaints_store.json.tmp');
  fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
}

function hashPasscode(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getAdminAuthStatus(): {
  adminConfigured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  adminEmail: string;
} {
  const envEmail = process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL;
  const envPass = process.env.ADMIN_PASSWORD?.trim() || process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    return { adminConfigured: true, source: 'env', adminEmail: envEmail };
  }
  if (state.adminCredential) {
    return {
      adminConfigured: true,
      source: 'claimed',
      adminEmail: state.adminCredential.email || envEmail,
    };
  }
  return { adminConfigured: false, source: 'unconfigured', adminEmail: envEmail };
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function claimAdminCredential(
  email: string,
  password: string
): { ok: boolean; error?: string; token?: string; adminEmail?: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedPass = password.trim();

  if (!normalizedEmail || !isValidEmailFormat(normalizedEmail)) {
    return { ok: false, error: 'Please enter a valid admin email address.' };
  }
  if (trimmedPass.length < 4 || trimmedPass.length > 128) {
    return { ok: false, error: 'Password must be between 4 and 128 characters.' };
  }
  const status = getAdminAuthStatus();
  if (status.adminConfigured) {
    return {
      ok: false,
      error: 'Admin credentials are already configured. Please sign in instead.',
    };
  }
  const { salt, hash } = hashPasscode(trimmedPass);
  state.adminCredential = {
    email: normalizedEmail,
    salt,
    hash,
    claimedAt: nowIso(),
  };
  saveState(state);
  const token = issueAdminSession();
  return { ok: true, token, adminEmail: normalizedEmail };
}

export function verifyAdminCredential(
  email: string,
  password: string
): { ok: boolean; error?: string; token?: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedPass = password.trim();

  if (!normalizedEmail) {
    return { ok: false, error: 'Please enter your admin email.' };
  }
  if (!trimmedPass) {
    return { ok: false, error: 'Please enter your admin password.' };
  }

  const envEmail = (process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL).toLowerCase();
  const envPass = process.env.ADMIN_PASSWORD?.trim() || process.env.ADMIN_PASSCODE?.trim();

  if (envPass) {
    const emailMatches = safeEqualStrings(normalizedEmail, envEmail);
    const passMatches = safeEqualStrings(trimmedPass, envPass);
    if (!emailMatches || !passMatches) {
      return { ok: false, error: 'Invalid admin email or password.' };
    }
    return { ok: true, token: issueAdminSession() };
  }

  if (!state.adminCredential) {
    return {
      ok: false,
      error: 'No admin password has been set yet. Complete setup first to unlock admin access.',
    };
  }

  const storedEmail = (state.adminCredential.email || envEmail).toLowerCase();
  const emailMatches = safeEqualStrings(normalizedEmail, storedEmail);
  const candidate = hashPasscode(trimmedPass, state.adminCredential.salt);
  const passMatches = safeEqualHex(candidate.hash, state.adminCredential.hash);

  if (!emailMatches || !passMatches) {
    return { ok: false, error: 'Invalid admin email or password.' };
  }
  return { ok: true, token: issueAdminSession() };
}

function issueSession(role: 'admin' | 'simple', user?: { name: string; email: string }): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { role, user, createdAt: Date.now() });
  return token;
}

function issueAdminSession(): string {
  return issueSession('admin');
}

export function registerUserAccount(
  name: string,
  email: string,
  password: string
): { ok: boolean; error?: string; token?: string; user?: { name: string; email: string } } {
  const cleanName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const cleanPass = password.trim();

  if (cleanName.length < 2 || cleanName.length > 120) {
    return { ok: false, error: 'Please enter your full name.' };
  }
  if (!normalizedEmail || !isValidEmailFormat(normalizedEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (cleanPass.length < 4 || cleanPass.length > 128) {
    return { ok: false, error: 'Password must be at least 4 characters.' };
  }
  if (state.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return { ok: false, error: 'An account with this email already exists. Please sign in instead.' };
  }

  const { salt, hash } = hashPasscode(cleanPass);
  const account: StoredUserAccount = {
    name: cleanName,
    email: normalizedEmail,
    salt,
    hash,
    createdAt: nowIso(),
  };
  state.users.push(account);
  saveState(state);

  const user = { name: account.name, email: account.email };
  const token = issueSession('simple', user);
  return { ok: true, token, user };
}

export function verifyUserAccount(
  email: string,
  password: string
): { ok: boolean; error?: string; token?: string; user?: { name: string; email: string } } {
  const normalizedEmail = email.trim().toLowerCase();
  const cleanPass = password.trim();

  if (!normalizedEmail || !cleanPass) {
    return { ok: false, error: 'Please enter your email and password.' };
  }

  const account = state.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (!account) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const candidate = hashPasscode(cleanPass, account.salt);
  if (!safeEqualHex(candidate.hash, account.hash)) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const user = { name: account.name, email: account.email };
  const token = issueSession('simple', user);
  return { ok: true, token, user };
}

export function getSessionInfo(authHeader: string | undefined): SessionRecord | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() - session.createdAt > SESSION_TTL_MS) {
    sessions.delete(token);
    return null;
  }
  return session;
}

export function isValidAdminToken(authHeader: string | undefined): boolean {
  const session = getSessionInfo(authHeader);
  return session?.role === 'admin';
}

export function revokeAdminToken(authHeader: string | undefined): void {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return;
  const token = authHeader.slice('Bearer '.length).trim();
  sessions.delete(token);
}

export function listComplaintsByEmail(email: string): Complaint[] {
  const normalized = email.trim().toLowerCase();
  return state.complaints
    .filter((c) => c.customerEmail.trim().toLowerCase() === normalized)
    .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated));
}

export function listComplaints(filters?: {
  status?: string;
  priority?: string;
  department?: string;
  search?: string;
}): Complaint[] {
  let rows = [...state.complaints];
  if (filters?.status && filters.status !== 'All') {
    rows = rows.filter((c) => c.status === filters.status);
  }
  if (filters?.priority && filters.priority !== 'All') {
    rows = rows.filter((c) => c.priority === filters.priority);
  }
  if (filters?.department && filters.department !== 'All') {
    rows = rows.filter((c) => c.department === filters.department);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter(
      (c) =>
        c.complaintId.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerEmail.toLowerCase().includes(q) ||
        c.orderNumber.toLowerCase().includes(q) ||
        c.productName.toLowerCase().includes(q) ||
        c.sellerName.toLowerCase().includes(q) ||
        c.complaintDescription.toLowerCase().includes(q)
    );
  }
  return rows.sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated));
}

export function getComplaintById(complaintId: string): Complaint | null {
  const normalized = complaintId.trim().toUpperCase();
  return state.complaints.find((c) => c.complaintId.toUpperCase() === normalized) ?? null;
}

export function getAuditEvents(complaintId?: string): AuditEvent[] {
  const list = complaintId
    ? state.auditEvents.filter((e) => e.complaintId.toUpperCase() === complaintId.trim().toUpperCase())
    : state.auditEvents;
  return [...list].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getMcpLogs(limit = 40): McpToolExecutionLog[] {
  return [...state.mcpLogs].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, limit);
}

export function recordMcpLog(entry: Omit<McpToolExecutionLog, 'id' | 'timestamp'>): McpToolExecutionLog {
  const full: McpToolExecutionLog = {
    ...entry,
    id: `mcp-${crypto.randomBytes(6).toString('hex')}`,
    timestamp: nowIso(),
  };
  state.mcpLogs.unshift(full);
  if (state.mcpLogs.length > 100) {
    state.mcpLogs = state.mcpLogs.slice(0, 100);
  }
  saveState(state);
  return full;
}

export function createComplaint(input: {
  customerName: string;
  customerEmail: string;
  orderNumber?: string;
  sellerName?: string;
  productName?: string;
  complaintDescription: string;
  category?: ComplaintCategory;
  priority?: PriorityLevel;
  department?: Department;
  actor?: 'Customer' | 'AI Assistant' | 'Admin';
}): Complaint {
  const inferred = inferCategoryAndPriority(
    `${input.productName ?? ''} ${input.complaintDescription}`
  );
  const category: ComplaintCategory = input.category ?? inferred.category;
  const department: Department =
    input.department ?? CATEGORY_TO_DEPARTMENT[category] ?? inferred.department;
  const priority: PriorityLevel = input.priority ?? inferred.priority;
  const complaintId = `CMP-${state.nextSequence}`;
  state.nextSequence += 1;

  const timestamp = nowIso();
  const complaint: Complaint = {
    complaintId,
    customerName: input.customerName.trim(),
    customerEmail: input.customerEmail.trim(),
    orderNumber: (input.orderNumber ?? '').trim(),
    sellerName: (input.sellerName ?? '').trim(),
    productName: (input.productName ?? '').trim(),
    complaintDescription: input.complaintDescription.trim(),
    category,
    department,
    priority,
    status: 'Pending',
    dateSubmitted: timestamp,
    lastUpdated: timestamp,
    staffNotes: '',
    resolutionSummary: '',
  };

  state.complaints.unshift(complaint);
  state.auditEvents.unshift({
    id: `evt-${crypto.randomBytes(6).toString('hex')}`,
    complaintId,
    action: 'Complaint Submitted',
    actor: input.actor ?? 'Customer',
    summary: `Assigned to ${department} as ${priority} priority. Confirmation queued.`,
    nextStatus: 'Pending',
    notificationSent: true,
    timestamp,
  });

  saveState(state);
  return complaint;
}

export function updateComplaintRecord(input: {
  complaintId: string;
  status?: ComplaintStatus;
  priority?: PriorityLevel;
  department?: Department;
  category?: ComplaintCategory;
  staffNotes?: string;
  resolutionSummary?: string;
  actor?: 'Admin' | 'AI Assistant';
  notificationSent?: boolean;
  customAuditAction?: string;
}): Complaint | null {
  const existing = getComplaintById(input.complaintId);
  if (!existing) return null;

  const prevStatus = existing.status;
  const timestamp = nowIso();

  if (input.status) existing.status = input.status;
  if (input.priority) existing.priority = input.priority;
  if (input.department) existing.department = input.department;
  if (input.category) existing.category = input.category;
  if (typeof input.staffNotes === 'string') existing.staffNotes = input.staffNotes.trim();
  if (typeof input.resolutionSummary === 'string') {
    existing.resolutionSummary = input.resolutionSummary.trim();
  }
  existing.lastUpdated = timestamp;

  const changes: string[] = [];
  if (input.status && input.status !== prevStatus) {
    changes.push(`Status ${prevStatus} -> ${input.status}`);
  }
  if (input.priority) changes.push(`Priority: ${input.priority}`);
  if (input.department) changes.push(`Dept: ${input.department}`);
  if (input.staffNotes) changes.push('Updated staff notes');
  if (input.resolutionSummary) changes.push('Added resolution summary');

  state.auditEvents.unshift({
    id: `evt-${crypto.randomBytes(6).toString('hex')}`,
    complaintId: existing.complaintId,
    action:
      input.customAuditAction ??
      (input.status && input.status !== prevStatus ? 'Status Updated' : 'Complaint Updated'),
    actor: input.actor ?? 'Admin',
    summary: changes.join(' · ') || 'Record refreshed.',
    previousStatus: prevStatus,
    nextStatus: existing.status,
    notificationSent: input.notificationSent ?? false,
    timestamp,
  });

  saveState(state);
  return { ...existing };
}

export function addNotificationAudit(
  complaintId: string,
  action: string,
  summary: string,
  actor: 'Admin' | 'AI Assistant' | 'System'
): void {
  state.auditEvents.unshift({
    id: `evt-${crypto.randomBytes(6).toString('hex')}`,
    complaintId: complaintId.toUpperCase(),
    action,
    actor,
    summary,
    notificationSent: true,
    timestamp: nowIso(),
  });
  saveState(state);
}

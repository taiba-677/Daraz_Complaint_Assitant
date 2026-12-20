import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  CATEGORY_TO_DEPARTMENT,
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  CSV_HEADERS,
  DEPARTMENTS,
  MCP_TOOL_CATALOG,
  PRIORITY_LEVELS,
} from './src/shared/constants.ts';
import type {
  ChatToolTrace,
  ComplaintCategory,
  ComplaintStatus,
  Department,
  PriorityLevel,
  UserRole,
} from './src/shared/types.ts';
import { callLiveMcpTool, getMcpServerStatus, probeMcpServer } from './server/mcpClient.ts';
import { buildFullRagContext, RAG_SECTIONS, searchRagSections } from './server/ragData.ts';
import {
  addNotificationAudit,
  claimAdminCredential,
  createComplaint,
  getAdminAuthStatus,
  getAuditEvents,
  getComplaintById,
  getMcpLogs,
  getSessionInfo,
  isValidAdminToken,
  listComplaints,
  listComplaintsByEmail,
  recordMcpLog,
  registerUserAccount,
  revokeAdminToken,
  updateComplaintRecord,
  verifyAdminCredential,
  verifyUserAccount,
} from './server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface FirebaseWebConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

let firebaseWebConfig: FirebaseWebConfig | null = null;
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    firebaseWebConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseWebConfig;
  }
} catch {
  firebaseWebConfig = null;
}

async function verifyFirebaseAdminRequest(authHeader?: string): Promise<boolean> {
  if (isValidAdminToken(authHeader)) return true;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  if (!firebaseWebConfig?.apiKey || !firebaseWebConfig?.projectId || !firebaseWebConfig?.firestoreDatabaseId) {
    return false;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length < 20) return false;
  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) return false;
    const lookupData = (await lookupRes.json()) as { users?: Array<{ localId?: string }> };
    const uid = lookupData.users?.[0]?.localId;
    if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return false;

    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseWebConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseWebConfig.firestoreDatabaseId
    )}/documents/admins/${encodeURIComponent(uid)}`;
    const docRes = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    return docRes.ok;
  } catch {
    return false;
  }
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function sanitizeString(value: unknown, maxLen = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!isValidAdminToken(req.headers.authorization)) {
    res.status(401).json({ error: 'Admin authentication required to perform this action.' });
    return;
  }
  next();
}

function csvEscape(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  if (safe.includes('"') || safe.includes(',') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

// Unified MCP tool executor: executes against local synchronized store AND attempts live n8n MCP call
async function executeMcpTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  actor: UserRole | 'ai-agent',
  preferLive = true
): Promise<{
  success: boolean;
  source: 'n8n-live' | 'local-mirror';
  result: unknown;
  error?: string;
  durationMs: number;
}> {
  const start = Date.now();
  const definition = MCP_TOOL_CATALOG.find((t) => t.name === toolName);
  if (!definition) {
    const durationMs = Date.now() - start;
    return {
      success: false,
      source: 'local-mirror',
      result: null,
      error: `Unknown MCP tool: ${toolName}`,
      durationMs,
    };
  }

  let liveError: string | undefined;
  let liveResult: unknown;
  let usedLive = false;

  // Attempt remote n8n MCP tool execution first when enabled (skip purely local rag alias if needed)
  if (preferLive && toolName !== 'rag_policy_search') {
    const liveCall = await callLiveMcpTool(toolName, rawArgs);
    if (liveCall.ok) {
      usedLive = true;
      liveResult = liveCall.result;
    } else {
      liveError = liveCall.error;
    }
  }

  // Always keep local synchronized mirror consistent so UI tables/tracking work immediately
  let mirrorResult: unknown = null;
  let mirrorError: string | undefined;
  let ok = true;

  try {
    switch (toolName) {
      case 'submit_complaint': {
        const customerName = sanitizeString(rawArgs.customerName, 140);
        const customerEmail = sanitizeString(rawArgs.customerEmail, 180);
        const complaintDescription = sanitizeString(rawArgs.complaintDescription, 2000);
        if (!customerName || !customerEmail || !isValidEmail(customerEmail) || !complaintDescription) {
          throw new Error('customerName, valid customerEmail, and complaintDescription are required.');
        }
        const category = COMPLAINT_CATEGORIES.includes(rawArgs.category as ComplaintCategory)
          ? (rawArgs.category as ComplaintCategory)
          : undefined;
        const priority = PRIORITY_LEVELS.includes(rawArgs.priority as PriorityLevel)
          ? (rawArgs.priority as PriorityLevel)
          : undefined;
        const created = createComplaint({
          customerName,
          customerEmail,
          orderNumber: sanitizeString(rawArgs.orderNumber, 80),
          sellerName: sanitizeString(rawArgs.sellerName, 140),
          productName: sanitizeString(rawArgs.productName, 200),
          complaintDescription,
          category,
          priority,
          actor: actor === 'ai-agent' ? 'AI Assistant' : actor === 'admin' ? 'Admin' : 'Customer',
        });
        mirrorResult = {
          message: `Complaint ${created.complaintId} submitted and assigned to ${created.department}.`,
          complaint: created,
        };
        break;
      }

      case 'get_complaint': {
        const complaintId = sanitizeString(rawArgs.complaintId, 40);
        if (!complaintId) throw new Error('complaintId is required.');
        const found = getComplaintById(complaintId);
        if (!found) {
          throw new Error(`No complaint found with ID ${complaintId.toUpperCase()}.`);
        }
        mirrorResult = { complaint: found, history: getAuditEvents(found.complaintId) };
        break;
      }

      case 'list_complaints': {
        const status = sanitizeString(rawArgs.status, 40) || undefined;
        const priority = sanitizeString(rawArgs.priority, 40) || undefined;
        const department = sanitizeString(rawArgs.department, 80) || undefined;
        const items = listComplaints({ status, priority, department });
        mirrorResult = { count: items.length, complaints: items };
        break;
      }

      case 'update_complaint': {
        const complaintId = sanitizeString(rawArgs.complaintId, 40);
        if (!complaintId) throw new Error('complaintId is required.');
        const status = COMPLAINT_STATUSES.includes(rawArgs.status as ComplaintStatus)
          ? (rawArgs.status as ComplaintStatus)
          : undefined;
        const priority = PRIORITY_LEVELS.includes(rawArgs.priority as PriorityLevel)
          ? (rawArgs.priority as PriorityLevel)
          : undefined;
        const department = DEPARTMENTS.includes(rawArgs.department as Department)
          ? (rawArgs.department as Department)
          : undefined;
        const updated = updateComplaintRecord({
          complaintId,
          status,
          priority,
          department,
          staffNotes: typeof rawArgs.staffNotes === 'string' ? sanitizeString(rawArgs.staffNotes, 1500) : undefined,
          resolutionSummary:
            typeof rawArgs.resolutionSummary === 'string'
              ? sanitizeString(rawArgs.resolutionSummary, 1500)
              : undefined,
          actor: actor === 'ai-agent' ? 'AI Assistant' : 'Admin',
        });
        if (!updated) throw new Error(`Complaint ${complaintId.toUpperCase()} not found.`);
        mirrorResult = {
          message: `Complaint ${updated.complaintId} updated to status "${updated.status}".`,
          complaint: updated,
        };
        break;
      }

      case 'assign_complaint': {
        const complaintId = sanitizeString(rawArgs.complaintId, 40);
        const department = rawArgs.department as Department;
        if (!complaintId || !DEPARTMENTS.includes(department)) {
          throw new Error('complaintId and a valid department are required.');
        }
        const updated = updateComplaintRecord({
          complaintId,
          department,
          status: 'Assigned',
          staffNotes:
            typeof rawArgs.staffNotes === 'string' ? sanitizeString(rawArgs.staffNotes, 1000) : undefined,
          actor: actor === 'ai-agent' ? 'AI Assistant' : 'Admin',
          customAuditAction: 'Department Assigned',
        });
        if (!updated) throw new Error(`Complaint ${complaintId.toUpperCase()} not found.`);
        mirrorResult = {
          message: `Complaint ${updated.complaintId} assigned to ${updated.department}.`,
          complaint: updated,
        };
        break;
      }

      case 'escalate_complaint': {
        const complaintId = sanitizeString(rawArgs.complaintId, 40);
        const reason = sanitizeString(rawArgs.reason, 1000);
        if (!complaintId || !reason) {
          throw new Error('complaintId and escalation reason are required.');
        }
        const priority: PriorityLevel =
          rawArgs.priority === 'High' || rawArgs.priority === 'Critical' ? rawArgs.priority : 'Critical';
        const updated = updateComplaintRecord({
          complaintId,
          status: 'Escalated',
          priority,
          staffNotes: `Escalation Reason: ${reason}`,
          actor: actor === 'ai-agent' ? 'AI Assistant' : 'Admin',
          notificationSent: true,
          customAuditAction: 'Complaint Escalated',
        });
        if (!updated) throw new Error(`Complaint ${complaintId.toUpperCase()} not found.`);
        mirrorResult = {
          message: `Complaint ${updated.complaintId} escalated to Customer Service Manager (${priority}).`,
          complaint: updated,
        };
        break;
      }

      case 'send_notification': {
        const complaintId = sanitizeString(rawArgs.complaintId, 40);
        const to = sanitizeString(rawArgs.to, 180);
        const subject = sanitizeString(rawArgs.subject, 200);
        const message = sanitizeString(rawArgs.message, 2000);
        if (!complaintId || !to || !isValidEmail(to) || !subject || !message) {
          throw new Error('complaintId, valid recipient email (to), subject, and message are required.');
        }
        addNotificationAudit(
          complaintId,
          'Email Notification Sent',
          `Subject: "${subject}" -> ${to}${usedLive ? ' (via n8n Gmail)' : ' (logged in local mirror)'}`,
          actor === 'ai-agent' ? 'AI Assistant' : 'Admin'
        );
        mirrorResult = {
          sent: true,
          to,
          subject,
          complaintId: complaintId.toUpperCase(),
          deliveryMode: usedLive ? 'n8n-gmail-live' : 'local-mirror-queued',
        };
        break;
      }

      case 'notify_manager': {
        const complaintId = sanitizeString(rawArgs.complaintId, 40);
        const summary = sanitizeString(rawArgs.summary, 1500);
        const priority = sanitizeString(rawArgs.priority, 40) || 'Critical';
        if (!complaintId || !summary) {
          throw new Error('complaintId and summary are required.');
        }
        addNotificationAudit(
          complaintId,
          'Manager Alerted',
          `[${priority}] ${summary}${usedLive ? ' (via n8n Gmail)' : ' (logged in local mirror)'}`,
          actor === 'ai-agent' ? 'AI Assistant' : 'Admin'
        );
        mirrorResult = {
          notified: true,
          complaintId: complaintId.toUpperCase(),
          priority,
          sla: '1 working day response',
          deliveryMode: usedLive ? 'n8n-gmail-live' : 'local-mirror-queued',
        };
        break;
      }

      case 'rag_policy_search': {
        const query = sanitizeString(rawArgs.query, 500);
        const matches = searchRagSections(query, 4);
        mirrorResult = {
          query,
          matches: matches.map((m) => ({ title: m.title, category: m.category, content: m.content })),
        };
        break;
      }
    }
  } catch (err) {
    ok = false;
    mirrorError = err instanceof Error ? err.message : 'Tool execution failed.';
  }

  const durationMs = Date.now() - start;
  const source: 'n8n-live' | 'local-mirror' = usedLive ? 'n8n-live' : 'local-mirror';
  const finalResult = usedLive ? { n8nResponse: liveResult, syncedRecord: mirrorResult } : mirrorResult;
  const finalError = !ok ? mirrorError : !usedLive && liveError ? `Local mirror updated (n8n unreachable: ${liveError})` : undefined;

  recordMcpLog({
    toolName,
    args: rawArgs,
    result: finalResult,
    source,
    success: ok,
    durationMs,
    error: finalError,
    actor,
  });

  return {
    success: ok,
    source,
    result: finalResult,
    error: finalError,
    durationMs,
  };
}

function buildGeminiTools(isAdmin: boolean) {
  const allowed = MCP_TOOL_CATALOG.filter((tool) => isAdmin || !tool.adminOnly);
  return allowed.map((tool) => {
    const properties: Record<string, Record<string, unknown>> = {};
    const required: string[] = [];
    for (const param of tool.parameters) {
      const prop: Record<string, unknown> = {
        type: param.type,
        description: param.description,
      };
      if (param.enumValues && param.enumValues.length > 0) {
        prop.enum = param.enumValues.filter((v) => v.length > 0);
      }
      properties[param.name] = prop;
      if (param.required) required.push(param.name);
    }
    return {
      type: 'function' as const,
      name: tool.name,
      description: tool.description,
      parameters: {
        type: 'object',
        properties,
        ...(required.length > 0 ? { required } : {}),
      },
    };
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Auth status for both User & Admin sessions
  app.get('/api/auth/status', (req, res) => {
    const status = getAdminAuthStatus();
    const session = getSessionInfo(req.headers.authorization);
    res.json({
      adminConfigured: status.adminConfigured,
      source: status.source,
      authenticated: Boolean(session),
      role: session?.role ?? null,
      ...(session?.role === 'simple' && session.user ? { user: session.user } : {}),
      ...(session?.role === 'admin' ? { adminEmail: status.adminEmail } : {}),
    });
  });

  // Customer / User registration & login
  app.post('/api/auth/user/register', (req, res) => {
    const name = sanitizeString(req.body?.name, 120);
    const email = sanitizeString(req.body?.email, 180);
    const password = sanitizeString(req.body?.password, 128);
    const result = registerUserAccount(name, email, password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, token: result.token, user: result.user });
  });

  app.post('/api/auth/user/login', (req, res) => {
    const email = sanitizeString(req.body?.email, 180);
    const password = sanitizeString(req.body?.password, 128);
    const result = verifyUserAccount(email, password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, user: result.user });
  });

  // Signed-in User's own complaints only
  app.get('/api/complaints/mine', (req, res) => {
    const session = getSessionInfo(req.headers.authorization);
    if (!session || session.role !== 'simple' || !session.user) {
      res.status(401).json({ error: 'Please sign in as a User to view your complaints.' });
      return;
    }
    res.json({ complaints: listComplaintsByEmail(session.user.email) });
  });

  app.post('/api/auth/claim', (req, res) => {
    const email = sanitizeString(req.body?.email, 180);
    const password = sanitizeString(req.body?.password ?? req.body?.passcode, 128);
    const result = claimAdminCredential(email, password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, adminEmail: result.adminEmail });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = sanitizeString(req.body?.email, 180);
    const password = sanitizeString(req.body?.password ?? req.body?.passcode, 128);
    const result = verifyAdminCredential(email, password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token });
  });

  app.post('/api/auth/logout', (req, res) => {
    revokeAdminToken(req.headers.authorization);
    res.json({ ok: true });
  });

  // Public complaint lookup (Simple User & Admin)
  app.get('/api/complaints/lookup/:id', (req, res) => {
    const id = sanitizeString(req.params.id, 40);
    const complaint = getComplaintById(id);
    if (!complaint) {
      res.status(404).json({ error: `No complaint found for ID "${id.toUpperCase()}".` });
      return;
    }
    res.json({
      complaint,
      history: getAuditEvents(complaint.complaintId),
    });
  });

  // Public complaint submission (Simple User & Admin)
  app.post('/api/complaints', async (req, res) => {
    const customerName = sanitizeString(req.body?.customerName, 140);
    const customerEmail = sanitizeString(req.body?.customerEmail, 180);
    const orderNumber = sanitizeString(req.body?.orderNumber, 80);
    const sellerName = sanitizeString(req.body?.sellerName, 140);
    const productName = sanitizeString(req.body?.productName, 200);
    const complaintDescription = sanitizeString(req.body?.complaintDescription, 2000);
    const category = COMPLAINT_CATEGORIES.includes(req.body?.category)
      ? (req.body.category as ComplaintCategory)
      : undefined;
    const priority = PRIORITY_LEVELS.includes(req.body?.priority)
      ? (req.body.priority as PriorityLevel)
      : undefined;

    if (!customerName || !customerEmail || !isValidEmail(customerEmail) || !complaintDescription) {
      res.status(400).json({
        error: 'Full name, a valid email address, and complaint description are required.',
      });
      return;
    }

    const isAdmin = isValidAdminToken(req.headers.authorization);
    const exec = await executeMcpTool(
      'submit_complaint',
      {
        customerName,
        customerEmail,
        orderNumber,
        sellerName,
        productName,
        complaintDescription,
        category,
        priority,
      },
      isAdmin ? 'admin' : 'simple'
    );

    if (!exec.success) {
      res.status(400).json({ error: exec.error ?? 'Failed to submit complaint.' });
      return;
    }

    const payload = exec.result as {
      complaint?: { complaintId: string; customerEmail: string; department: string };
      syncedRecord?: { complaint?: { complaintId: string; customerEmail: string; department: string } };
    };
    const complaint = payload.complaint ?? payload.syncedRecord?.complaint;

    if (complaint) {
      addNotificationAudit(
        complaint.complaintId,
        'Confirmation Email Queued',
        `Sent to ${complaint.customerEmail} (Dept: ${complaint.department}).`,
        'System'
      );
    }

    res.status(201).json({
      complaint,
      mcpSource: exec.source,
      mcpNotice: exec.error,
    });
  });

  // Admin-only full complaint queue + stats
  app.get('/api/complaints', requireAdmin, (req, res) => {
    const status = sanitizeString(req.query.status, 40) || undefined;
    const priority = sanitizeString(req.query.priority, 40) || undefined;
    const department = sanitizeString(req.query.department, 80) || undefined;
    const search = sanitizeString(req.query.search, 160) || undefined;

    const all = listComplaints();
    const filtered = listComplaints({ status, priority, department, search });

    const stats = {
      total: all.length,
      pending: all.filter((c) => c.status === 'Pending' || c.status === 'Assigned').length,
      inProgress: all.filter((c) => c.status === 'In Progress' || c.status === 'Awaiting Customer').length,
      escalatedOrCritical: all.filter((c) => c.status === 'Escalated' || c.priority === 'Critical').length,
      resolved: all.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length,
    };

    res.json({
      complaints: filtered,
      stats,
      auditEvents: getAuditEvents().slice(0, 20),
    });
  });

  // Admin-only CSV export with exact attached CSV column headers
  app.get('/api/complaints/export/csv', requireAdmin, (_req, res) => {
    const rows = listComplaints();
    const headerLine = CSV_HEADERS.map(csvEscape).join(',');
    const bodyLines = rows.map((c) =>
      [
        c.complaintId,
        c.customerName,
        c.customerEmail,
        c.orderNumber,
        c.sellerName,
        c.productName,
        c.complaintDescription,
        c.category,
        c.department,
        c.priority,
        c.status,
        c.dateSubmitted,
        c.lastUpdated,
        c.staffNotes,
        c.resolutionSummary,
      ]
        .map(csvEscape)
        .join(',')
    );
    const csv = [headerLine, ...bodyLines].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="daraz-complaints.csv"');
    res.send(csv);
  });

  // Admin-only Status Update Form endpoint (strictly scoped: status, notes, resolution, customer email notification)
  app.patch('/api/complaints/:id/status', requireAdmin, async (req, res) => {
    const complaintId = sanitizeString(req.params.id, 40);
    const status = COMPLAINT_STATUSES.includes(req.body?.status)
      ? (req.body.status as ComplaintStatus)
      : undefined;
    const staffNotes = typeof req.body?.staffNotes === 'string' ? sanitizeString(req.body.staffNotes, 1500) : undefined;
    const resolutionSummary =
      typeof req.body?.resolutionSummary === 'string'
        ? sanitizeString(req.body.resolutionSummary, 1500)
        : undefined;
    const sendEmail = Boolean(req.body?.sendNotification);

    const existing = getComplaintById(complaintId);
    if (!existing) {
      res.status(404).json({ error: `Complaint ${complaintId.toUpperCase()} not found.` });
      return;
    }

    if (sendEmail && status === 'Rejected' && !staffNotes && !resolutionSummary) {
      res.status(400).json({
        error: 'Please include a rejection reason in Staff Notes or Resolution Summary.',
      });
      return;
    }

    const updateExec = await executeMcpTool(
      'update_complaint',
      {
        complaintId: existing.complaintId,
        status: status ?? existing.status,
        staffNotes: staffNotes ?? existing.staffNotes,
        resolutionSummary: resolutionSummary ?? existing.resolutionSummary,
      },
      'admin'
    );

    if (!updateExec.success) {
      res.status(400).json({ error: updateExec.error ?? 'Failed to update complaint.' });
      return;
    }

    // Optional customer email notification sent strictly to the complaint owner's email
    let notificationResult: { source: string; notice?: string } | null = null;
    if (sendEmail) {
      const updated = getComplaintById(existing.complaintId)!;
      const subject =
        updated.status === 'Resolved'
          ? `Resolution Summary for ${updated.complaintId}`
          : updated.status === 'Awaiting Customer'
            ? `Action Needed: More Info Requested for ${updated.complaintId}`
            : `Status Update: ${updated.complaintId} is now ${updated.status}`;
      const message =
        updated.status === 'Resolved' && updated.resolutionSummary
          ? `Your complaint ${updated.complaintId} has been resolved. Summary: ${updated.resolutionSummary}`
          : `Your complaint ${updated.complaintId} status is now ${updated.status}. ${updated.staffNotes ? `Notes: ${updated.staffNotes}` : ''}`;

      const emailExec = await executeMcpTool(
        'send_notification',
        {
          complaintId: updated.complaintId,
          to: updated.customerEmail,
          subject,
          message,
        },
        'admin'
      );
      notificationResult = { source: emailExec.source, notice: emailExec.error };
    }

    const refreshed = getComplaintById(existing.complaintId);
    res.json({
      complaint: refreshed,
      history: getAuditEvents(existing.complaintId),
      mcpSource: updateExec.source,
      mcpNotice: updateExec.error,
      notificationResult,
    });
  });

  // Admin-only one-click escalate endpoint
  app.post('/api/complaints/:id/escalate', requireAdmin, async (req, res) => {
    const complaintId = sanitizeString(req.params.id, 40);
    const reason = sanitizeString(req.body?.reason, 1000) || 'Escalated by support admin for manager review.';
    const priority: PriorityLevel = req.body?.priority === 'High' ? 'High' : 'Critical';

    const exec = await executeMcpTool(
      'escalate_complaint',
      { complaintId, reason, priority },
      'admin'
    );
    if (!exec.success) {
      res.status(400).json({ error: exec.error ?? 'Escalation failed.' });
      return;
    }

    await executeMcpTool(
      'notify_manager',
      { complaintId, summary: reason, priority },
      'admin'
    );

    const updated = getComplaintById(complaintId);
    res.json({
      complaint: updated,
      history: getAuditEvents(complaintId),
      mcpSource: exec.source,
      mcpNotice: exec.error,
    });
  });

  // Public read summary for Simple User dashboard (IDs only + aggregate counts, no customer PII leak)
  app.get('/api/complaints/public-summary', (_req, res) => {
    const all = listComplaints();
    res.json({
      sampleIds: all.slice(0, 6).map((c) => ({
        complaintId: c.complaintId,
        status: c.status,
        category: c.category,
        priority: c.priority,
      })),
      counts: {
        total: all.length,
        active: all.filter((c) => !['Resolved', 'Closed', 'Rejected'].includes(c.status)).length,
        resolved: all.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length,
      },
      categories: COMPLAINT_CATEGORIES.map((category) => ({
        category,
        department: CATEGORY_TO_DEPARTMENT[category],
      })),
    });
  });

  // MCP status, live discovery probe, tool catalog, execution & logs
  app.get('/api/mcp/status', async (req, res) => {
    const isAdmin = await verifyFirebaseAdminRequest(req.headers.authorization);
    res.json({
      server: getMcpServerStatus(),
      tools: MCP_TOOL_CATALOG,
      logs: isAdmin ? getMcpLogs(40) : getMcpLogs(10).filter((l) => !MCP_TOOL_CATALOG.find((t) => t.name === l.toolName)?.adminOnly),
    });
  });

  app.post('/api/mcp/probe', async (_req, res) => {
    const status = await probeMcpServer();
    res.json({ server: status });
  });

  // Rate-limited notification relay that sends customer emails via live n8n MCP send_notification
  const notifyHits = new Map<string, number[]>();
  app.post('/api/notifications/send', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const now = Date.now();
    const recent = (notifyHits.get(clientIp) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 15) {
      res.status(429).json({ ok: false, liveSent: false, error: 'Too many email requests. Please wait a minute.' });
      return;
    }
    recent.push(now);
    notifyHits.set(clientIp, recent);

    const complaintId = sanitizeString(req.body?.complaintId, 40).toUpperCase();
    const to = sanitizeString(req.body?.to, 180);
    const subject = sanitizeString(req.body?.subject, 200);
    const message = sanitizeString(req.body?.message, 2000);

    if (!/^CMP-[0-9]+$/.test(complaintId) || !isValidEmail(to) || !subject || !message) {
      res.status(400).json({
        ok: false,
        liveSent: false,
        error: 'Valid complaintId, recipient email, subject, and message are required.',
      });
      return;
    }

    const liveCall = await callLiveMcpTool('send_notification', {
      complaintId,
      to,
      subject,
      message,
    });

    if (!liveCall.ok) {
      res.status(502).json({
        ok: false,
        liveSent: false,
        error: liveCall.error || 'Could not reach n8n email workflow.',
      });
      return;
    }

    res.json({
      ok: true,
      liveSent: true,
      result: liveCall.result,
    });
  });

  app.post('/api/mcp/execute', async (req, res) => {
    const toolName = sanitizeString(req.body?.toolName, 80);
    const args =
      req.body?.args && typeof req.body.args === 'object' && !Array.isArray(req.body.args)
        ? (req.body.args as Record<string, unknown>)
        : {};
    const def = MCP_TOOL_CATALOG.find((t) => t.name === toolName);
    if (!def) {
      res.status(404).json({ error: `MCP tool "${toolName}" is not registered.` });
      return;
    }

    const isAdmin = await verifyFirebaseAdminRequest(req.headers.authorization);
    if (def.adminOnly && !isAdmin) {
      res.status(401).json({
        error: `Tool "${toolName}" requires Admin role. Please sign in as Admin to run it.`,
      });
      return;
    }

    const exec = await executeMcpTool(toolName, args, isAdmin ? 'admin' : 'simple', true);
    res.status(exec.success ? 200 : 400).json(exec);
  });

  // RAG knowledge base endpoint
  app.get('/api/rag/sections', (req, res) => {
    const q = sanitizeString(req.query.q, 200);
    const sections = q ? searchRagSections(q, 12) : RAG_SECTIONS;
    res.json({ sections, totalIndexed: RAG_SECTIONS.length });
  });

  // Gemini AI Chatbot endpoint wired with MCP Function Calling & Daraz RAG context
  app.post('/api/chat', async (req, res) => {
    const message = sanitizeString(req.body?.message, 2000);
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history : [];
    const requestedAdminMode = Boolean(req.body?.asAdmin);
    const isAdmin = requestedAdminMode && (await verifyFirebaseAdminRequest(req.headers.authorization));

    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable the AI Assistant.',
      });
      return;
    }

    const roleInstructions = isAdmin
      ? `ACTIVE ROLE: Admin (Support Staff / Manager).
You MAY list complaints (list_complaints), inspect details (get_complaint), update complaint statuses/departments/priorities/notes/resolutions (update_complaint), assign departments (assign_complaint), escalate complaints (escalate_complaint), send customer emails (send_notification), notify managers (notify_manager), submit new complaints (submit_complaint), and search policy rules (rag_policy_search).
When the admin asks to change a complaint status, always invoke update_complaint (and send_notification if appropriate). Be concise, structured, and operational.`
      : `ACTIVE ROLE: Simple User (Customer).
You can help customers submit complaints (submit_complaint), track complaint status by Complaint ID (get_complaint), and answer policy questions using rag_policy_search.
CRITICAL: Customers CANNOT change complaint status, assign departments, escalate, or list other customers' complaints. If a customer asks to change a status, politely explain that only authorized Admin support staff can update complaint status.
When a customer wants to submit a complaint, apologize briefly for the inconvenience and collect ONLY missing required fields (Full Name, Email Address, Problem Description) one friendly step at a time. Ask for Order Number, Seller Name, and Product Name as optional helpful extras. Once you have the required fields, call submit_complaint and share the generated Complaint ID, category, department, priority, and status.
For safety hazards (overheating, smoke, fire, fraud, unauthorized payments), treat as Critical and advise immediate safety action. Never promise refunds or guaranteed outcomes.`;

    const systemInstruction = `You are the Daraz Pakistan AI Complaint Management Assistant (a prototype modeled on Daraz customer complaints, connected to an n8n MCP tool server).

${roleInstructions}

Formatting rules:
- Write warmly, cleanly, and concisely.
- NEVER use hashtag symbols (#, ##, ###) or markdown headings in your replies.
- Use simple numbered lists (1. ..., 2. ...) or bullet points (- ...) when listing steps or options.
- Use **bold** sparingly for emphasis and \`CMP-XXXX\` format when referencing an example ID.
- Put any short prototype disclaimer on its own final line in parentheses wrapped in single asterisks.

Always stay strictly grounded in the Daraz knowledge base below:

${buildFullRagContext()}`;

    const tools = buildGeminiTools(isAdmin);

    // Convert prior simple text chat history into Interactions API input format
    const turnInput: Array<Record<string, unknown>> = [];
    for (const item of historyRaw.slice(-10)) {
      if (item?.role === 'user' && typeof item.content === 'string') {
        turnInput.push({
          type: 'user_input',
          content: [{ type: 'text', text: item.content.slice(0, 1500) }],
        });
      } else if (item?.role === 'assistant' && typeof item.content === 'string') {
        turnInput.push({
          type: 'model_output',
          content: [{ type: 'text', text: item.content.slice(0, 1500) }],
        });
      }
    }
    turnInput.push({
      type: 'user_input',
      content: [{ type: 'text', text: message }],
    });

    const toolTraces: ChatToolTrace[] = [];

    try {
      let currentInput = turnInput;
      let finalText = '';

      // Support up to 3 tool-calling rounds
      for (let round = 0; round < 3; round++) {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: currentInput as never,
          system_instruction: systemInstruction,
          tools: tools as never,
          store: false,
        });

        const steps = interaction.steps ?? [];
        const functionCalls = steps.filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> =>
            step.type === 'function_call'
        );

        if (functionCalls.length === 0) {
          finalText = interaction.output_text?.trim() ?? '';
          break;
        }

        const resultSteps: Array<Record<string, unknown>> = [];
        for (const call of functionCalls) {
          const args =
            call.arguments && typeof call.arguments === 'object'
              ? (call.arguments as Record<string, unknown>)
              : {};
          const def = MCP_TOOL_CATALOG.find((t) => t.name === call.name);

          if (def?.adminOnly && !isAdmin) {
            const denied = { error: `Permission denied: ${call.name} is restricted to Admin role.` };
            toolTraces.push({
              toolName: call.name,
              args,
              result: denied,
              source: 'local-mirror',
              success: false,
              error: denied.error,
            });
            resultSteps.push({
              type: 'function_result',
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(denied),
            });
            continue;
          }

          const exec = await executeMcpTool(call.name, args, 'ai-agent', true);
          toolTraces.push({
            toolName: call.name,
            args,
            result: exec.result,
            source: exec.source,
            success: exec.success,
            error: exec.error,
          });
          resultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(exec.success ? exec.result : { error: exec.error }),
          });
        }

        currentInput = [
          ...currentInput,
          ...(steps as unknown as Array<Record<string, unknown>>),
          ...resultSteps,
        ];
      }

      res.json({
        reply:
          finalText ||
          'I processed your request using the complaint tools. Please review the updated record above.',
        toolTraces,
        roleUsed: isAdmin ? 'admin' : 'simple',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI assistant error.';
      console.error('Gemini /api/chat error:', err);
      res.status(500).json({
        error: msg.includes('API_KEY') || msg.includes('403')
          ? 'Gemini API key is invalid or missing. Check Settings > Secrets.'
          : msg,
      });
    }
  });

  // Mount Vite middleware in dev, serve static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Daraz Care Desk running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});

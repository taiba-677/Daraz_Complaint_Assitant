import { DEFAULT_N8N_MCP_URL } from '../src/shared/constants.ts';
import type { McpServerStatus } from '../src/shared/types.ts';

const configuredUrl = process.env.N8N_MCP_URL?.trim() || DEFAULT_N8N_MCP_URL;

let cachedStatus: McpServerStatus = {
  endpointUrl: configuredUrl,
  lastCheckedAt: null,
  liveReachable: false,
  remoteToolsCount: 0,
  remoteTools: [],
  lastError: null,
};

let cachedSessionId: string | null = null;
let sessionInitializedAt = 0;
const SESSION_TTL_MS = 1000 * 60 * 10; // 10 minutes

function isBlockedIpOrHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower === '169.254.169.254' ||
    lower.endsWith('.local')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function validateMcpEndpointUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('MCP endpoint URL must use http or https protocol.');
  }
  if (isBlockedIpOrHost(parsed.hostname)) {
    throw new Error('MCP endpoint URL cannot target private or loopback addresses.');
  }
  return parsed;
}

export function getMcpServerStatus(): McpServerStatus {
  return { ...cachedStatus };
}

async function parseMcpResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  const text = await response.text();
  if (!text.trim()) return null;

  if (
    contentType.includes('text/event-stream') ||
    text.startsWith('event:') ||
    text.includes('\ndata:')
  ) {
    const lines = text.split(/\r?\n/);
    const dataLines = lines
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter((line) => line.length > 0 && line !== '[DONE]');
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        return JSON.parse(dataLines[i]);
      } catch {
        // try previous SSE chunk
      }
    }
    return { raw: text };
  }

  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function rawJsonRpc(
  endpointUrl: string,
  payload: Record<string, unknown>,
  sessionId: string | null,
  timeoutMs = 10000
): Promise<{
  ok: boolean;
  status: number;
  sessionId: string | null;
  data?: unknown;
  error?: string;
}> {
  let validUrl: URL;
  try {
    validUrl = validateMcpEndpointUrl(endpointUrl);
  } catch (err) {
    return {
      ok: false,
      status: 0,
      sessionId: null,
      error: err instanceof Error ? err.message : 'Invalid MCP endpoint URL.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) {
    headers['mcp-session-id'] = sessionId;
  }

  try {
    const response = await fetch(validUrl.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const returnedSessionId = response.headers.get('mcp-session-id') || sessionId;

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        sessionId: returnedSessionId,
        error: `n8n MCP HTTP ${response.status}${errBody ? `: ${errBody.slice(0, 220)}` : ''}`,
      };
    }

    const parsed = await parseMcpResponse(response);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      parsed.error &&
      typeof parsed.error === 'object'
    ) {
      const rpcErr = parsed.error as { message?: string; code?: number };
      return {
        ok: false,
        status: response.status,
        sessionId: returnedSessionId,
        error: `MCP RPC Error${rpcErr.code ? ` (${rpcErr.code})` : ''}: ${rpcErr.message ?? 'Unknown error'}`,
      };
    }

    return {
      ok: true,
      status: response.status,
      sessionId: returnedSessionId,
      data: parsed,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        status: 0,
        sessionId,
        error: `n8n MCP request timed out after ${timeoutMs}ms.`,
      };
    }
    return {
      ok: false,
      status: 0,
      sessionId,
      error: err instanceof Error ? err.message : 'Unable to reach n8n MCP endpoint.',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function ensureMcpSession(
  endpointUrl: string,
  forceRefresh = false
): Promise<{ ok: boolean; sessionId: string | null; error?: string }> {
  const isFresh =
    cachedSessionId && Date.now() - sessionInitializedAt < SESSION_TTL_MS && !forceRefresh;
  if (isFresh) {
    return { ok: true, sessionId: cachedSessionId };
  }

  const init = await rawJsonRpc(
    endpointUrl,
    {
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'daraz-care-desk', version: '1.0.0' },
      },
    },
    null,
    10000
  );

  if (!init.ok) {
    cachedSessionId = null;
    sessionInitializedAt = 0;
    return { ok: false, sessionId: null, error: init.error };
  }

  cachedSessionId = init.sessionId;
  sessionInitializedAt = Date.now();

  // Notify server that client initialization completed (required by MCP Streamable HTTP)
  await rawJsonRpc(
    endpointUrl,
    {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    },
    cachedSessionId,
    5000
  ).catch(() => {});

  return { ok: true, sessionId: cachedSessionId };
}

async function sendJsonRpc(
  endpointUrl: string,
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs = 12000
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const session = await ensureMcpSession(endpointUrl, false);
  if (!session.ok) {
    return { ok: false, error: session.error };
  }

  let res = await rawJsonRpc(
    endpointUrl,
    {
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params,
    },
    session.sessionId,
    timeoutMs
  );

  // If the server expired or lost the session, re-initialize once and retry
  const needsReinit =
    !res.ok &&
    (res.status === 400 || res.status === 404) &&
    typeof res.error === 'string' &&
    /not initialized|session/i.test(res.error);

  if (needsReinit) {
    const refreshed = await ensureMcpSession(endpointUrl, true);
    if (!refreshed.ok) {
      return { ok: false, error: refreshed.error };
    }
    res = await rawJsonRpc(
      endpointUrl,
      {
        jsonrpc: '2.0',
        id: Date.now() + 1,
        method,
        params,
      },
      refreshed.sessionId,
      timeoutMs
    );
  }

  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  return { ok: true, data: res.data };
}

function mapToN8nTool(
  toolName: string,
  args: Record<string, unknown>
): { name: string; arguments: Record<string, unknown> } {
  const str = (key: string, fallback = '') =>
    args[key] !== undefined && args[key] !== null ? String(args[key]) : fallback;

  switch (toolName) {
    case 'send_notification':
      return {
        name: 'send_notification',
        arguments: {
          To: str('to') || str('To'),
          Subject: str('subject') || str('Subject'),
          Message: str('message') || str('Message'),
        },
      };

    case 'notify_manager':
      return {
        name: 'notify_manager',
        arguments: {
          Subject:
            str('Subject') ||
            str('subject') ||
            `Escalated: ${str('complaintId') || str('Complaint_ID') || 'Complaint'}`,
          Message: str('Message') || str('summary') || str('message'),
        },
      };

    case 'escalate_complaint':
      return {
        name: 'escalate_complaint',
        arguments: {
          Complaint_ID: str('complaintId') || str('Complaint_ID'),
          Escalation_Reason: str('reason') || str('Escalation_Reason'),
        },
      };

    case 'update_complaint':
      return {
        name: 'update_complaint',
        arguments: {
          Complaint_ID: str('complaintId') || str('Complaint_ID'),
          Status: str('status') || str('Status'),
          Priority: str('priority') || str('Priority', 'Medium'),
          Staff_Notes: str('staffNotes') || str('Staff_Notes'),
          Resolution_Summary: str('resolutionSummary') || str('Resolution_Summary'),
        },
      };

    case 'assign_complaint':
      return {
        name: 'assign_complaint',
        arguments: {
          Complaint_ID: str('complaintId') || str('Complaint_ID'),
          Department: str('department') || str('Department'),
        },
      };

    case 'get_complaint':
      return {
        name: 'get_complaint',
        arguments: {
          Complaint_ID: str('complaintId') || str('Complaint_ID'),
        },
      };

    case 'list_complaints': {
      let col = str('Filter_Column') || 'Status';
      let val = str('Filter_Value');
      if (!val) {
        if (str('status')) {
          col = 'Status';
          val = str('status');
        } else if (str('department')) {
          col = 'Department';
          val = str('department');
        } else if (str('priority')) {
          col = 'Priority';
          val = str('priority');
        } else if (str('customerEmail')) {
          col = 'Customer Email';
          val = str('customerEmail');
        } else {
          col = 'Status';
          val = 'Pending';
        }
      }
      return {
        name: 'list_complaints',
        arguments: {
          Filter_Column: col,
          Filter_Value: val,
        },
      };
    }

    case 'submit_complaint':
      return {
        name: 'submit_complaint',
        arguments: {
          Customer_Name: str('customerName') || str('Customer_Name'),
          Customer_Email: str('customerEmail') || str('Customer_Email'),
          Order_Number: str('orderNumber') || str('Order_Number'),
          Seller_Name: str('sellerName') || str('Seller_Name'),
          Product_Name: str('productName') || str('Product_Name'),
          Complaint_Description: str('complaintDescription') || str('Complaint_Description'),
          Category: str('category') || str('Category', 'Other'),
          Priority: str('priority') || str('Priority', 'Medium'),
        },
      };

    case 'rag_policy_search':
      return {
        name: 'Simple_Vector_Store1',
        arguments: {
          input: str('query') || str('input'),
        },
      };

    default:
      return { name: toolName, arguments: args };
  }
}

export async function probeMcpServer(): Promise<McpServerStatus> {
  const endpointUrl = cachedStatus.endpointUrl;
  const checkedAt = new Date().toISOString();

  const listResult = await sendJsonRpc(endpointUrl, 'tools/list', {}, 10000);

  if (!listResult.ok) {
    cachedStatus = {
      endpointUrl,
      lastCheckedAt: checkedAt,
      liveReachable: false,
      remoteToolsCount: 0,
      remoteTools: [],
      lastError: listResult.error ?? 'Connection failed.',
    };
    return getMcpServerStatus();
  }

  let tools: Array<{ name: string; description?: string }> = [];
  const data = listResult.data as
    | { result?: { tools?: Array<{ name?: string; description?: string }> } }
    | undefined;
  if (Array.isArray(data?.result?.tools)) {
    tools = data.result.tools
      .filter((t) => typeof t?.name === 'string')
      .map((t) => ({ name: String(t.name), description: t.description }));
  }

  cachedStatus = {
    endpointUrl,
    lastCheckedAt: checkedAt,
    liveReachable: true,
    remoteToolsCount: tools.length,
    remoteTools: tools,
    lastError: null,
  };
  return getMcpServerStatus();
}

export async function callLiveMcpTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  const mapped = mapToN8nTool(toolName, args);
  const rpc = await sendJsonRpc(
    cachedStatus.endpointUrl,
    'tools/call',
    {
      name: mapped.name,
      arguments: mapped.arguments,
    },
    15000
  );

  if (!rpc.ok) {
    return { ok: false, error: rpc.error };
  }

  const envelope = rpc.data as
    | {
        result?: {
          isError?: boolean;
          content?: Array<{ type?: string; text?: string }>;
        };
      }
    | undefined;

  if (envelope?.result?.isError) {
    const errText =
      envelope.result.content
        ?.map((c) => c?.text ?? '')
        .filter(Boolean)
        .join(' ') || 'n8n MCP tool returned an error.';
    return { ok: false, error: errText.slice(0, 300) };
  }

  return { ok: true, result: rpc.data };
}

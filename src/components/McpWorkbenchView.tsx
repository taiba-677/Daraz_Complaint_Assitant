import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Play } from 'lucide-react';
import type {
  McpToolDefinition,
  McpToolExecutionLog,
} from '../shared/types.ts';
import { executeMcpToolRequest, fetchMcpStatus } from '../lib/api.ts';
import { formatDateTime } from './StatusText.tsx';

interface McpWorkbenchViewProps {
  mode: 'admin' | 'user';
  adminAuthenticated: boolean;
  onRequestAdmin: () => void;
  onDataChanged: () => void;
}

function formatFieldLabel(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function splitTextIntoBullets(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•]\s*/, '').replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean);
}

function tryUnwrapResult(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const obj = raw as Record<string, unknown>;
  if ('syncedRecord' in obj && obj.syncedRecord) return obj.syncedRecord;
  if ('result' in obj && obj.result && typeof obj.result === 'object') {
    const inner = obj.result as Record<string, unknown>;
    if (Array.isArray(inner.content)) {
      const textParts = inner.content
        .map((item) =>
          item && typeof item === 'object' && 'text' in item ? String((item as { text?: unknown }).text ?? '') : ''
        )
        .filter(Boolean);
      if (textParts.length === 1) {
        try {
          return JSON.parse(textParts[0]);
        } catch {
          return textParts[0];
        }
      }
      if (textParts.length > 1) return textParts.join('\n');
    }
    return inner;
  }
  return obj;
}

function renderObjectBullets(obj: Record<string, unknown>) {
  const entries = Object.entries(obj).filter(
    ([, val]) => val !== null && val !== undefined && val !== ''
  );
  if (entries.length === 0) {
    return <p className="text-xs text-[#66635D]">No additional details returned.</p>;
  }
  return (
    <ul className="space-y-1.5 text-sm text-[#3F3D39]">
      {entries.map(([key, val]) => {
        if (Array.isArray(val)) {
          return (
            <li key={key} className="space-y-1">
              <div className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D9480F] shrink-0 mt-2" />
                <span className="font-medium text-[#141413]">{formatFieldLabel(key)}:</span>
              </div>
              <div className="pl-4 space-y-2">
                {val.map((item, idx) =>
                  item && typeof item === 'object' && !Array.isArray(item) ? (
                    <div
                      key={idx}
                      className="pl-3 border-l-2 border-[#E8E5DF] py-0.5 space-y-1"
                    >
                      {renderObjectBullets(item as Record<string, unknown>)}
                    </div>
                  ) : (
                    <div key={idx} className="flex items-start gap-2 text-xs text-[#44403C]">
                      <span className="w-1 h-1 rounded-full bg-[#8A857C] shrink-0 mt-1.5" />
                      <span>{String(item)}</span>
                    </div>
                  )
                )}
              </div>
            </li>
          );
        }
        if (typeof val === 'object') {
          return (
            <li key={key} className="space-y-1 pt-1">
              <p className="text-xs font-semibold text-[#141413]">{formatFieldLabel(key)}</p>
              <div className="pl-3 border-l-2 border-[#E8E5DF]">
                {renderObjectBullets(val as Record<string, unknown>)}
              </div>
            </li>
          );
        }
        const textVal = typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val);
        const lines = splitTextIntoBullets(textVal);
        return (
          <li key={key} className="flex items-start gap-2 leading-relaxed">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D9480F] shrink-0 mt-2" />
            <div className="min-w-0">
              <span className="font-medium text-[#141413]">{formatFieldLabel(key)}: </span>
              {lines.length <= 1 ? (
                <span className="text-[#44403C] break-words">{textVal}</span>
              ) : (
                <ul className="mt-1 space-y-1">
                  {lines.map((line, i) => (
                    <li key={i} className="text-[#44403C] text-[13px] leading-relaxed">
                      • {line}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function FormattedToolResult({ result }: { result: unknown }) {
  const data = tryUnwrapResult(result);

  if (data === null || data === undefined) {
    return <p className="text-xs text-[#66635D]">Completed with no extra output.</p>;
  }

  if (typeof data === 'string') {
    const bullets = splitTextIntoBullets(data);
    return (
      <ul className="space-y-2 text-sm text-[#3F3D39]">
        {bullets.map((line, idx) => (
          <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D9480F] shrink-0 mt-2" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    );
  }

  if (typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;

    // Special clean formatting for RAG knowledge base matches
    if (Array.isArray(obj.matches)) {
      const matches = obj.matches as Array<{
        title?: string;
        category?: string;
        content?: string;
      }>;
      if (matches.length === 0) {
        return (
          <p className="text-sm text-[#57534E]">
            No matching policy details were found for that query.
          </p>
        );
      }
      return (
        <div className="space-y-4">
          {matches.map((match, idx) => {
            const lines = splitTextIntoBullets(match.content ?? '');
            return (
              <div
                key={idx}
                className="pb-4 border-b border-[#E8E5DF] last:border-0 last:pb-0 space-y-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="font-display text-sm font-semibold text-[#141413]">
                    {match.title || `Answer ${idx + 1}`}
                  </h4>
                  {match.category && (
                    <span className="text-[11px] font-medium text-[#78746D]">
                      {match.category}
                    </span>
                  )}
                </div>
                <ul className="space-y-1.5 text-[13.5px] text-[#44403C]">
                  {lines.map((line, lineIdx) => (
                    <li key={lineIdx} className="flex items-start gap-2.5 leading-relaxed">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D9480F] shrink-0 mt-2" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      );
    }

    // Special clean formatting when a message + complaint object are returned
    if ('message' in obj && typeof obj.message === 'string' && 'complaint' in obj) {
      const summaryMessage = obj.message;
      return (
        <div className="space-y-3">
          <p className="text-sm font-medium text-[#141413] leading-relaxed">{summaryMessage}</p>
          {obj.complaint !== null && typeof obj.complaint === 'object' && (
            <div className="pt-2 border-t border-[#E8E5DF]">
              {renderObjectBullets(obj.complaint as Record<string, unknown>)}
            </div>
          )}
        </div>
      );
    }

    return renderObjectBullets(obj);
  }

  return (
    <ul className="space-y-1.5 text-sm text-[#3F3D39]">
      {(Array.isArray(data) ? data : [data]).map((item, idx) => (
        <li key={idx} className="flex items-start gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[#D9480F] shrink-0 mt-2" />
          <span>{typeof item === 'object' ? JSON.stringify(item) : String(item)}</span>
        </li>
      ))}
    </ul>
  );
}

export function McpWorkbenchView({
  mode,
  adminAuthenticated,
  onRequestAdmin,
  onDataChanged,
}: McpWorkbenchViewProps) {
  const [tools, setTools] = useState<McpToolDefinition[]>([]);
  const [logs, setLogs] = useState<McpToolExecutionLog[]>([]);
  const [selectedToolName, setSelectedToolName] = useState<string>(
    mode === 'admin' ? 'list_complaints' : 'get_complaint'
  );
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawJson, setRawJson] = useState('{}');
  const [executing, setExecuting] = useState(false);
  const [execOutput, setExecOutput] = useState<{
    success: boolean;
    source: string;
    result: unknown;
    error?: string;
    durationMs: number;
  } | null>(null);
  const [showRawOutput, setShowRawOutput] = useState(false);

  const loadStatus = async () => {
    try {
      const data = await fetchMcpStatus();
      setTools(data.tools);
      setLogs(data.logs);
    } catch {
      // handled gracefully in UI
    }
  };

  useEffect(() => {
    loadStatus();
  }, [adminAuthenticated]);

  const isAdminMode = mode === 'admin';
  const visibleTools = tools.filter((t) => (isAdminMode ? t.adminOnly : !t.adminOnly));
  const visibleToolNames = new Set(visibleTools.map((t) => t.name));
  const visibleLogs = logs.filter((entry) => visibleToolNames.has(entry.toolName));
  const selectedTool =
    visibleTools.find((t) => t.name === selectedToolName) ?? visibleTools[0] ?? null;

  useEffect(() => {
    if (visibleTools.length === 0) return;
    if (!visibleTools.some((t) => t.name === selectedToolName)) {
      setSelectedToolName(visibleTools[0].name);
    }
  }, [isAdminMode, tools, selectedToolName]);

  useEffect(() => {
    if (!selectedTool) return;
    const defaults: Record<string, string> = {};
    for (const p of selectedTool.parameters) {
      defaults[p.name] = selectedTool.sampleArgs[p.name] ?? p.defaultValue ?? '';
    }
    setFormValues(defaults);
    setRawJson(JSON.stringify(selectedTool.sampleArgs, null, 2));
    setExecOutput(null);
    setShowRawOutput(false);
  }, [selectedTool?.name]);

  const handleExecute = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTool) return;

    if (selectedTool.adminOnly && !adminAuthenticated) {
      onRequestAdmin();
      return;
    }

    let parsedArgs: Record<string, unknown> = {};
    if (rawMode) {
      try {
        parsedArgs = JSON.parse(rawJson);
      } catch {
        setExecOutput({
          success: false,
          source: 'local-mirror',
          result: null,
          error: 'Invalid JSON in raw arguments editor.',
          durationMs: 0,
        });
        return;
      }
    } else {
      for (const [k, v] of Object.entries(formValues)) {
        if (v !== '') parsedArgs[k] = v;
      }
    }

    setExecuting(true);
    setExecOutput(null);
    try {
      const res = await executeMcpToolRequest(selectedTool.name, parsedArgs);
      setExecOutput(res);
      await loadStatus();
      if (
        ['submit_complaint', 'update_complaint', 'assign_complaint', 'escalate_complaint'].includes(
          selectedTool.name
        )
      ) {
        onDataChanged();
      }
    } catch (err) {
      setExecOutput({
        success: false,
        source: 'local-mirror',
        result: null,
        error: err instanceof Error ? err.message : 'Execution failed.',
        durationMs: 0,
      });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Tool Catalog + Execution Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tool List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h3 className="text-xs font-semibold text-slate-700">
              {isAdminMode ? 'Admin Tools' : 'Customer Tools'}
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {visibleTools.map((tool) => {
              const isSelected = selectedTool?.name === tool.name;
              const locked = tool.adminOnly && !adminAuthenticated;
              return (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => setSelectedToolName(tool.name)}
                  className={`w-full text-left px-4 py-3 transition-colors ${
                    isSelected ? 'bg-orange-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <code
                      className={`text-xs font-mono font-semibold truncate ${
                        isSelected ? 'text-orange-700' : 'text-slate-900'
                      }`}
                    >
                      {tool.name}
                    </code>
                    {locked && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {tool.nodeType} · {tool.operation}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Runner */}
        <div className="lg:col-span-8 space-y-5">
          {selectedTool && (
            <form
              onSubmit={handleExecute}
              className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200"
            >
              <div className="px-5 py-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <code className="text-sm font-mono font-semibold text-slate-900">
                      {selectedTool.name}
                    </code>
                    {selectedTool.adminOnly && (
                      <span className="text-[11px] font-medium text-orange-700">Admin only</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1 max-w-xl">
                    {selectedTool.description}
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setRawMode(false)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      !rawMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Form
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRawJson(JSON.stringify(formValues, null, 2));
                      setRawMode(true);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      rawMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    JSON
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-4">
                {rawMode ? (
                  <textarea
                    rows={8}
                    value={rawJson}
                    onChange={(e) => setRawJson(e.target.value)}
                    className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {selectedTool.parameters.map((param) => (
                      <div
                        key={param.name}
                        className={
                          param.name.toLowerCase().includes('description') ||
                          param.name.toLowerCase().includes('message') ||
                          param.name.toLowerCase().includes('summary') ||
                          param.name.toLowerCase().includes('reason') ||
                          param.name.toLowerCase().includes('notes') ||
                          param.name === 'query'
                            ? 'sm:col-span-2'
                            : ''
                        }
                      >
                        <label
                          htmlFor={`mcp-p-${param.name}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          <code className="font-mono text-slate-900">{param.name}</code>
                          {param.required && <span className="text-red-600 ml-1">*</span>}
                        </label>
                        {param.enumValues ? (
                          <select
                            id={`mcp-p-${param.name}`}
                            value={formValues[param.name] ?? ''}
                            onChange={(e) =>
                              setFormValues((prev) => ({ ...prev, [param.name]: e.target.value }))
                            }
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500"
                          >
                            {param.enumValues.map((val) => (
                              <option key={val || 'any'} value={val}>
                                {val || '(Any)'}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={`mcp-p-${param.name}`}
                            type="text"
                            value={formValues[param.name] ?? ''}
                            onChange={(e) =>
                              setFormValues((prev) => ({ ...prev, [param.name]: e.target.value }))
                            }
                            placeholder={param.description}
                            required={param.required}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {execOutput && (
                  <div className="pt-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          execOutput.success ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {execOutput.success ? 'Answer' : 'Execution Failed'}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setShowRawOutput((prev) => !prev)}
                          className="text-[11px] font-medium text-[#57534E] hover:text-[#141413] underline underline-offset-2 cursor-pointer"
                        >
                          {showRawOutput ? 'Show readable text' : 'View raw JSON'}
                        </button>
                        <span className="text-slate-500 font-mono tabular-nums">
                          {execOutput.source} · {execOutput.durationMs}ms
                        </span>
                      </div>
                    </div>
                    {execOutput.error && (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                        {execOutput.error}
                      </p>
                    )}
                    {showRawOutput ? (
                      <pre className="p-3 rounded-xl bg-[#141413] text-[#F4F2EE] font-mono text-[11px] overflow-x-auto max-h-72">
                        {JSON.stringify(execOutput.result, null, 2)}
                      </pre>
                    ) : (
                      <div className="p-4 sm:p-5 rounded-xl bg-[#FAF9F7] border border-[#E8E5DF] max-h-96 overflow-y-auto">
                        <FormattedToolResult result={execOutput.result} />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 bg-slate-50 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  {selectedTool.adminOnly && !adminAuthenticated
                    ? 'Sign in as Admin to invoke this tool.'
                    : 'Sends live JSON-RPC call to n8n MCP with local mirror sync.'}
                </span>
                <button
                  type="submit"
                  disabled={executing}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                >
                  {selectedTool.adminOnly && !adminAuthenticated ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      Unlock to Run
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      {executing ? 'Running...' : 'Execute Tool'}
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Execution History */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700">Recent Tool Executions</h3>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {visibleLogs.length} entries
              </span>
            </div>
            {visibleLogs.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                Execute any {isAdminMode ? 'admin' : 'customer'} tool above to see live invocation logs.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {visibleLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <code className="font-mono font-semibold text-slate-900">
                        {entry.toolName}
                      </code>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-500">{entry.actor}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span
                        className={
                          entry.source === 'n8n-live' ? 'text-emerald-700 font-medium' : 'text-slate-500'
                        }
                      >
                        {entry.source}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {entry.durationMs}ms · {formatDateTime(entry.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

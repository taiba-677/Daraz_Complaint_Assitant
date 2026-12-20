import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Send,
  Shield,
  User,
  Wrench,
} from 'lucide-react';
import type { ChatMessage, ChatToolTrace, UserRole } from '../shared/types.ts';
import { sendChatMessage } from '../lib/api.ts';
import { formatDateTime } from './StatusText.tsx';
import type { ReactNode } from 'react';

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  // Matches **bold**, `code`, or *italic* safely without HTML injection
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-800 border border-orange-200/70 font-mono text-[12px] tabular-nums"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic text-slate-500 text-[13px]">
          {renderInline(token.slice(1, -1))}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Strip Markdown heading hashtags (#, ##, ###) into clean section headings
    const headingMatch = /^#{1,6}\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push(
        <h4
          key={blockKey++}
          className="text-sm font-semibold text-slate-900 pt-1 first:pt-0"
        >
          {renderInline(headingMatch[1].trim())}
        </h4>
      );
      i++;
      continue;
    }

    // Ordered list group (1. ..., 2. ...)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: Array<{ num: string; text: string }> = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const m = /^(\d+)\.\s+(.*)$/.exec(lines[i].trim());
        if (m) items.push({ num: m[1], text: m[2] });
        i++;
      }
      blocks.push(
        <ol key={blockKey++} className="space-y-2 my-1">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
              <span className="w-5 h-5 rounded-md bg-orange-50 text-orange-700 font-semibold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                {item.num}
              </span>
              <span className="flex-1 text-slate-700">{renderInline(item.text)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Bullet list group (- ..., * ...)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={blockKey++} className="space-y-1.5 my-1">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
              <span
                className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0 mt-2"
                aria-hidden="true"
              />
              <span className="flex-1 text-slate-700">{renderInline(item)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Standalone italic footnote line like *(Note: ...)*
    if (trimmed.startsWith('*(') && trimmed.endsWith(')*')) {
      blocks.push(
        <p
          key={blockKey++}
          className="text-xs leading-relaxed text-slate-500 pt-2.5 border-t border-slate-100"
        >
          {renderInline(trimmed.slice(1, -1))}
        </p>
      );
      i++;
      continue;
    }

    // Regular paragraph
    blocks.push(
      <p key={blockKey++} className="leading-relaxed text-slate-700">
        {renderInline(trimmed)}
      </p>
    );
    i++;
  }

  return <div className="space-y-3 text-sm">{blocks}</div>;
}

interface ChatViewProps {
  role: UserRole;
  adminAuthenticated: boolean;
  onComplaintChanged: () => void;
  onRequestAdmin: () => void;
}

const CUSTOMER_PROMPTS = [
  'My order arrived damaged and I want to submit a complaint.',
  'Check the status of complaint CMP-6070.',
  'How long do card and COD refunds take on Daraz?',
  'Can I return earphones because I changed my mind?',
];

const ADMIN_PROMPTS = [
  'List all current complaints.',
  'Update CMP-6070 status to Resolved with a size replacement resolution summary.',
  'Inspect CMP-6070 details and check its department routing.',
  'Summarize the SLA targets for Medium, High, and Critical priorities.',
];

function ToolTraceRow({ trace }: { trace: ChatToolTrace }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border border-slate-200 rounded-md bg-slate-50 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-100 transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
          <Wrench className="w-3.5 h-3.5 text-orange-600 shrink-0" />
          <code className="font-mono font-medium text-slate-800 truncate">{trace.toolName}</code>
        </span>
        <span
          className={`text-[11px] font-medium whitespace-nowrap ${
            !trace.success
              ? 'text-red-700'
              : trace.source === 'n8n-live'
                ? 'text-emerald-700'
                : 'text-slate-600'
          }`}
        >
          {!trace.success ? 'Blocked / Error' : trace.source === 'n8n-live' ? 'n8n Live' : 'Local Mirror'}
        </span>
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-1 border-t border-slate-200 space-y-2">
          <div>
            <p className="text-[10px] font-semibold text-slate-500 mb-1">Arguments</p>
            <pre className="p-2 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-700 overflow-x-auto">
              {JSON.stringify(trace.args, null, 2)}
            </pre>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-slate-500 mb-1">Result</p>
            <pre className="p-2 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-700 overflow-x-auto max-h-48">
              {JSON.stringify(trace.result ?? { error: trace.error }, null, 2)}
            </pre>
          </div>
          {trace.error && (
            <p className="text-[11px] text-amber-800">{trace.error}</p>
          )}
        </div>
      )}
    </div>
  );
}

export function ChatView({
  role,
  adminAuthenticated,
  onComplaintChanged,
  onRequestAdmin,
}: ChatViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const effectiveAdmin = role === 'admin' && adminAuthenticated;
  const starterPrompts = effectiveAdmin ? ADMIN_PROMPTS : CUSTOMER_PROMPTS;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const res = await sendChatMessage({
        message: trimmed,
        history: messages.map((m) => ({ role: m.role, content: m.content })),
        asAdmin: effectiveAdmin,
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        toolTraces: res.toolTraces,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (
        res.toolTraces.some((t) =>
          ['submit_complaint', 'update_complaint', 'assign_complaint', 'escalate_complaint'].includes(
            t.toolName
          )
        )
      ) {
        onComplaintChanged();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Unable to reach the AI assistant right now. Please try again.',
          timestamp: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="max-w-4xl mx-auto flex flex-col h-[calc(100vh-116px)] min-h-[520px] bg-white border border-[#E8E5DF] rounded-2xl overflow-hidden shadow-[0_12px_36px_-24px_rgba(20,20,19,0.16)]">
      {/* Chat Header */}
      <div className="px-6 py-4 border-b border-[#E8E5DF] flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F7]/70">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#D9480F] text-white flex items-center justify-center shrink-0">
            <Bot className="w-4.5 h-4.5" />
          </div>
          <div>
            <h2 className="font-display text-[15px] font-semibold text-[#141413]">
              Daraz AI Complaint Assistant
            </h2>
            <p className="text-xs text-[#66635D]">
              {effectiveAdmin
                ? 'Admin tool access active · List, update status, assign, and escalate'
                : 'Customer mode · Submit complaints, track IDs, and check policies'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#141413] hover:bg-[#EFECE6] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Chat
            </button>
          )}
        </div>
      </div>

      {/* Messages Viewport */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col justify-center max-w-2xl mx-auto">
            <div className="mb-7">
              <h3 className="font-display text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] text-[#141413] text-balance">
                {effectiveAdmin
                  ? 'Manage complaints with natural language'
                  : 'How can I help with your order today?'}
              </h3>
              <p className="text-sm text-[#57534E] mt-2 leading-relaxed">
                {effectiveAdmin
                  ? 'Filter pending or escalated cases, update complaint status, assign departments, or trigger customer email alerts via your n8n MCP tools.'
                  : 'Describe your issue, check an existing Complaint ID, or ask about Daraz 14-day returns, refunds, and DEX delivery policies.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="text-left p-4 text-[13px] leading-relaxed text-[#44403C] bg-[#FAF9F7] hover:bg-[#FFF7ED] hover:text-[#9A3412] border border-[#E8E5DF] hover:border-[#FDBA74] rounded-xl transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    msg.isError ? 'bg-red-100 text-red-700' : 'bg-[#141413] text-white'
                  }`}
                >
                  {msg.isError ? <AlertCircle className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>
              )}

              <div
                className={`max-w-[85%] sm:max-w-[78%] space-y-2 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#141413] text-white whitespace-pre-wrap'
                      : msg.isError
                        ? 'bg-red-50 text-red-800 border border-red-200 whitespace-pre-wrap'
                        : 'bg-[#FAF9F7] text-[#141413] border border-[#E8E5DF]'
                  }`}
                >
                  {msg.role === 'assistant' && !msg.isError ? (
                    <FormattedMessage content={msg.content} />
                  ) : (
                    msg.content
                  )}
                </div>

                {msg.toolTraces && msg.toolTraces.length > 0 && (
                  <div className="space-y-1.5">
                    {msg.toolTraces.map((trace, idx) => (
                      <ToolTraceRow key={`${msg.id}-t-${idx}`} trace={trace} />
                    ))}
                  </div>
                )}

                <p className="text-[11px] text-[#8A857C] font-mono tabular-nums px-1">
                  {formatDateTime(msg.timestamp)}
                </p>
              </div>

              {msg.role === 'user' && (
                <div className="w-7 h-7 rounded-lg bg-[#FFF7ED] text-[#D9480F] flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="flex gap-3 items-start">
            <div className="w-7 h-7 rounded-lg bg-[#141413] text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="bg-[#FAF9F7] border border-[#E8E5DF] rounded-xl px-4 py-3 text-xs text-[#66635D]">
              Thinking and checking MCP tools...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-4 border-t border-[#E8E5DF] bg-white">
        <div className="flex items-end gap-2.5">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder={
              effectiveAdmin
                ? 'Ask to list escalated complaints, update CMP-1001, or notify manager...'
                : 'Describe your complaint, enter CMP-XXXX to track, or ask a policy question...'
            }
            className="flex-1 px-4 py-2.5 text-sm bg-[#FAF9F7] border border-[#DDD8CE] rounded-xl text-[#141413] placeholder:text-[#A8A29E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9480F]/25 focus:border-[#D9480F] resize-none max-h-32 transition-colors"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#D9480F] hover:bg-[#B83B0A] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
      </form>
    </div>
  );
}

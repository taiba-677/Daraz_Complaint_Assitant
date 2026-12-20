import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Database, Mail, Search, Workflow } from 'lucide-react';
import type { RagSection } from '../shared/types.ts';
import { fetchRagSections } from '../lib/api.ts';

export function KnowledgeBaseView() {
  const [query, setQuery] = useState('');
  const [sections, setSections] = useState<RagSection[]>([]);
  const [totalIndexed, setTotalIndexed] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      fetchRagSections(query)
        .then((res) => {
          setSections(res.sections);
          setTotalIndexed(res.totalIndexed);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Architecture Diagram echoing the user's n8n screenshots */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">n8n Workflow Architecture</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Direct mapping of your attached MCP Server Trigger and RAG MCP Client workflows.
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {totalIndexed} policy sections indexed
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-stretch">
          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 flex flex-col justify-between">
            <div>
              <p className="text-[11px] font-medium text-slate-500">01. Frontend</p>
              <h3 className="text-sm font-semibold text-slate-900 mt-1">Daraz Care Desk</h3>
              <p className="text-xs text-slate-600 mt-1">
                AI Chatbot, Submit Form, Track ID &amp; Admin Status Update Form.
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-slate-200 flex items-center text-[11px] font-medium text-orange-700">
              RBAC: Simple / Admin
              <ArrowRight className="w-3.5 h-3.5 ml-auto" />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 flex flex-col justify-between">
            <div>
              <p className="text-[11px] font-medium text-slate-500">02. AI Agent</p>
              <h3 className="text-sm font-semibold text-slate-900 mt-1">RAG MCP Client</h3>
              <p className="text-xs text-slate-600 mt-1">
                Gemini Interactions API with conversation context and tool calling.
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-slate-200 flex items-center text-[11px] font-medium text-slate-600">
              <Workflow className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
              MCP Client Tool
              <ArrowRight className="w-3.5 h-3.5 ml-auto" />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 flex flex-col justify-between">
            <div>
              <p className="text-[11px] font-medium text-slate-500">03. n8n Server</p>
              <h3 className="text-sm font-semibold text-slate-900 mt-1">MCP Server Trigger</h3>
              <p className="text-xs text-slate-600 mt-1">
                Hosts submit, get, list, update, assign, escalate, notify &amp; RAG search.
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-slate-200 flex items-center text-[11px] font-medium text-slate-600">
              9 connected tools
              <ArrowRight className="w-3.5 h-3.5 ml-auto" />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 flex flex-col justify-between">
            <div>
              <p className="text-[11px] font-medium text-slate-500">04. Data &amp; Alerts</p>
              <h3 className="text-sm font-semibold text-slate-900 mt-1">Sheets, Gmail &amp; RAG</h3>
              <p className="text-xs text-slate-600 mt-1">
                15-column complaint ledger, Gmail updates, and Simple Vector Store.
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-slate-200 flex items-center gap-3 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Database className="w-3 h-3" /> Sheets
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3 h-3" /> Gmail
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* RAG Policy Search */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Daraz Complaint Policy Knowledge Base</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Source content from <code className="font-mono">daraz_complaint_rag_1b2b971f.txt</code>
            </p>
          </div>

          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search returns, refunds, DEX, SLA..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-8 text-center">Searching policy index...</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {sections.map((section) => (
              <article key={section.id} className="py-5 first:pt-1 last:pb-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                  <BookOpen className="w-3.5 h-3.5 text-orange-600" />
                  <span>{section.category}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{section.title}</h3>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap mt-2">
                  {section.content}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

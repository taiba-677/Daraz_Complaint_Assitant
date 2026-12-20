import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Copy, Info, RotateCcw } from 'lucide-react';
import {
  CATEGORY_TO_DEPARTMENT,
  COMPLAINT_CATEGORIES,
  PRIORITY_LEVELS,
  PRIORITY_SLA,
  inferCategoryAndPriority,
} from '../shared/constants.ts';
import type { Complaint, ComplaintCategory, PriorityLevel } from '../shared/types.ts';
import { executeMcpToolRequest, sendCustomerNotificationEmail } from '../lib/api.ts';
import { createComplaintInFirestore } from '../lib/firebaseStore.ts';
import { PriorityText, StatusText } from './StatusText.tsx';

function extractComplaintIdFromN8nResult(raw: unknown): string | null {
  try {
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
    const match = /\bCMP-[0-9]+\b/i.exec(text);
    return match ? match[0].toUpperCase() : null;
  } catch {
    return null;
  }
}

interface ComplaintFormViewProps {
  currentUser?: { name: string; email: string };
  onSubmitted: (complaint: Complaint) => void;
  onTrackId: (id: string) => void;
}

export function ComplaintFormView({
  currentUser,
  onSubmitted,
  onTrackId,
}: ComplaintFormViewProps) {
  const [customerName, setCustomerName] = useState(currentUser?.name ?? '');
  const [customerEmail, setCustomerEmail] = useState(currentUser?.email ?? '');
  const [orderNumber, setOrderNumber] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [productName, setProductName] = useState('');
  const [complaintDescription, setComplaintDescription] = useState('');
  const [categoryOverride, setCategoryOverride] = useState<ComplaintCategory | ''>('');
  const [priorityOverride, setPriorityOverride] = useState<PriorityLevel | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    complaint: Complaint;
    mcpSource: 'n8n-live' | 'local-mirror';
    mcpNotice?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const preview = useMemo(() => {
    const inferred = inferCategoryAndPriority(`${productName} ${complaintDescription}`);
    const category = categoryOverride || inferred.category;
    const priority = priorityOverride || inferred.priority;
    return {
      category,
      department: CATEGORY_TO_DEPARTMENT[category],
      priority,
      sla: PRIORITY_SLA[priority],
    };
  }, [productName, complaintDescription, categoryOverride, priorityOverride]);

  const handleReset = () => {
    setCustomerName('');
    setCustomerEmail('');
    setOrderNumber('');
    setSellerName('');
    setProductName('');
    setComplaintDescription('');
    setCategoryOverride('');
    setPriorityOverride('');
    setError(null);
    setReceipt(null);
    setCopied(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (complaintDescription.trim().length < 5) {
      setError('Please enter at least 5 characters describing the issue.');
      return;
    }
    setSubmitting(true);
    try {
      const inferred = inferCategoryAndPriority(`${productName} ${complaintDescription}`);
      const effectiveCategory = categoryOverride || inferred.category;
      const effectivePriority = priorityOverride || inferred.priority;

      let sheetSynced = false;
      let sheetError: string | undefined;
      let n8nComplaintId: string | null = null;

      try {
        const mcpRes = await executeMcpToolRequest('submit_complaint', {
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          orderNumber: orderNumber.trim(),
          sellerName: sellerName.trim(),
          productName: productName.trim(),
          complaintDescription: complaintDescription.trim(),
          category: effectiveCategory,
          priority: effectivePriority,
        });
        if (mcpRes.source === 'n8n-live') {
          sheetSynced = true;
          const unwrapped =
            mcpRes.result && typeof mcpRes.result === 'object' && 'n8nResponse' in mcpRes.result
              ? (mcpRes.result as { n8nResponse?: unknown }).n8nResponse
              : mcpRes.result;
          n8nComplaintId = extractComplaintIdFromN8nResult(unwrapped);
        } else {
          sheetError = mcpRes.error || 'n8n workflow did not confirm Google Sheet save.';
        }
      } catch (mcpErr) {
        sheetError = mcpErr instanceof Error ? mcpErr.message : 'Could not reach n8n MCP server.';
      }

      const created = await createComplaintInFirestore({
        complaintId: n8nComplaintId ?? undefined,
        customerName,
        customerEmail,
        orderNumber,
        sellerName,
        productName,
        complaintDescription,
        category: effectiveCategory,
        priority: effectivePriority,
      });

      const mailRes = await sendCustomerNotificationEmail({
        complaintId: created.complaintId,
        to: created.customerEmail,
        subject: `Complaint Received: ${created.complaintId}`,
        message: [
          `Hello ${created.customerName},`,
          '',
          `We received your complaint (${created.complaintId}).`,
          `Category: ${created.category}`,
          `Department: ${created.department}`,
          `Priority: ${created.priority}`,
          `Status: ${created.status}`,
          '',
          `Summary: ${created.complaintDescription}`,
        ].join('\n'),
      }).catch(() => ({ ok: false, liveSent: false, error: 'Could not reach email service.' }));

      const notices: string[] = [];
      if (!sheetSynced) {
        notices.push(
          `Saved to database, but Google Sheet sync did not complete (${sheetError || 'n8n unavailable'}).`
        );
      }
      if (!mailRes.liveSent) {
        notices.push(
          `Confirmation email was not sent (${mailRes.error || 'n8n unavailable'}).`
        );
      }

      setReceipt({
        complaint: created,
        mcpSource: sheetSynced ? 'n8n-live' : 'local-mirror',
        mcpNotice: notices.length > 0 ? notices.join(' ') : undefined,
      });
      onSubmitted(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard refusal
    }
  };

  if (receipt) {
    const { complaint, mcpSource, mcpNotice } = receipt;
    return (
      <div className="max-w-2xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8">
          <div className="flex items-start gap-3 pb-6 border-b border-slate-200">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Complaint Submitted</h2>
              <p className="text-sm text-slate-600 mt-1">
                Saved to the complaint queue and confirmation queued for{' '}
                <span className="font-medium text-slate-900">{complaint.customerEmail}</span>.
              </p>
            </div>
          </div>

          <div className="py-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200">
            <div>
              <p className="text-xs font-medium text-slate-500">Your Complaint ID</p>
              <p className="text-3xl font-semibold font-mono text-slate-900 tabular-nums mt-1">
                {complaint.complaintId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyId(complaint.complaintId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'Copied ID' : 'Copy ID'}
            </button>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 py-6 text-sm border-b border-slate-200">
            <div>
              <dt className="text-xs text-slate-500">Category</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{complaint.category}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Assigned Department</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{complaint.department}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Priority</dt>
              <dd className="mt-0.5">
                <PriorityText priority={complaint.priority} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Current Status</dt>
              <dd className="mt-0.5">
                <StatusText status={complaint.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Target First Response</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {PRIORITY_SLA[complaint.priority].firstResponse}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Storage</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {mcpSource === 'n8n-live' ? 'Google Sheet & database' : 'Saved to database'}
              </dd>
            </div>
          </dl>

          {mcpNotice && (
            <p className="mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              {mcpNotice}
            </p>
          )}

          <div className="pt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onTrackId(complaint.complaintId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-md transition-colors"
            >
              Track Complaint
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Submit Another
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-5 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900">Submit a Complaint</h2>
          <p className="text-sm text-slate-600 mt-1">
            Matches the Google Sheets schema used by the n8n MCP server. All new complaints start in Pending status.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cf-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Customer Name <span className="text-red-600">*</span>
              </label>
              <input
                id="cf-name"
                type="text"
                required
                maxLength={140}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Bilal Ahmed"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              />
            </div>

            <div>
              <label htmlFor="cf-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Customer Email <span className="text-red-600">*</span>
              </label>
              <input
                id="cf-email"
                type="email"
                required
                maxLength={180}
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cf-order" className="block text-xs font-medium text-slate-700 mb-1.5">
                Order Number
              </label>
              <input
                id="cf-order"
                type="text"
                maxLength={80}
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="DRZ-904112"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              />
            </div>

            <div>
              <label htmlFor="cf-seller" className="block text-xs font-medium text-slate-700 mb-1.5">
                Seller / Store Name
              </label>
              <input
                id="cf-seller"
                type="text"
                maxLength={140}
                value={sellerName}
                onChange={(e) => setSellerName(e.target.value)}
                placeholder="e.g. TechHub Mall"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              />
            </div>

            <div>
              <label htmlFor="cf-product" className="block text-xs font-medium text-slate-700 mb-1.5">
                Product Name
              </label>
              <input
                id="cf-product"
                type="text"
                maxLength={200}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Wireless Earbuds"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cf-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
              Complaint Description <span className="text-red-600">*</span>
            </label>
            <textarea
              id="cf-desc"
              required
              minLength={5}
              maxLength={2000}
              rows={4}
              value={complaintDescription}
              onChange={(e) => setComplaintDescription(e.target.value)}
              placeholder="Describe what happened, including delivery date or issue details..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label htmlFor="cf-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
                Category (optional override)
              </label>
              <select
                id="cf-cat"
                value={categoryOverride}
                onChange={(e) => setCategoryOverride(e.target.value as ComplaintCategory | '')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              >
                <option value="">Auto-detect from description</option>
                {COMPLAINT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cf-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
                Priority (optional override)
              </label>
              <select
                id="cf-priority"
                value={priorityOverride}
                onChange={(e) => setPriorityOverride(e.target.value as PriorityLevel | '')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              >
                <option value="">Auto-detect from description</option>
                {PRIORITY_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <span className="text-xs text-slate-500">
              Triggers MCP tool: <code className="font-mono text-slate-700">submit_complaint</code>
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-md transition-colors"
            >
              {submitting ? 'Submitting...' : 'Submit Complaint'}
            </button>
          </div>
        </form>
      </div>

      {/* Live Routing Preview */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900">Automatic Routing Preview</h3>
          <p className="text-xs text-slate-500 mt-1">
            Calculated live from the complaint description using Daraz policy rules.
          </p>

          <dl className="mt-4 space-y-3.5 text-sm divide-y divide-slate-100">
            <div className="pt-0">
              <dt className="text-xs text-slate-500">Predicted Category</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{preview.category}</dd>
            </div>
            <div className="pt-3.5">
              <dt className="text-xs text-slate-500">Target Department</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{preview.department}</dd>
            </div>
            <div className="pt-3.5">
              <dt className="text-xs text-slate-500">Priority Level</dt>
              <dd className="mt-0.5">
                <PriorityText priority={preview.priority} />
              </dd>
            </div>
            <div className="pt-3.5">
              <dt className="text-xs text-slate-500">Initial Status</dt>
              <dd className="mt-0.5">
                <StatusText status="Pending" />
              </dd>
            </div>
            <div className="pt-3.5">
              <dt className="text-xs text-slate-500">Response / Resolution SLA</dt>
              <dd className="text-xs font-medium text-slate-800 mt-0.5 tabular-nums">
                {preview.sla.firstResponse} / {preview.sla.resolutionTarget}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <p>
            For damaged, defective, or wrong items, also initiate a return in the Daraz app within 14 days of delivery and keep packaging photos ready.
          </p>
        </div>
      </aside>
    </div>
  );
}

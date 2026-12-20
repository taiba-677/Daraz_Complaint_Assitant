import { useEffect, useState, type FormEvent } from 'react';
import { Lock, RefreshCw, Search } from 'lucide-react';
import { STATUS_DESCRIPTIONS, TRACKING_STEPS } from '../shared/constants.ts';
import type { AuditEvent, Complaint } from '../shared/types.ts';
import { lookupComplaint } from '../lib/api.ts';
import {
  listMyComplaintsFromFirestore,
  lookupComplaintFromFirestore,
} from '../lib/firebaseStore.ts';
import { PriorityText, StatusText, formatDateTime, formatShortDate } from './StatusText.tsx';

interface TrackComplaintViewProps {
  initialId?: string;
  onRequestAdmin: () => void;
  adminAuthenticated: boolean;
  onOpenAdminUpdate: (complaintId: string) => void;
  showMyComplaints?: boolean;
}

export function TrackComplaintView({
  initialId,
  onRequestAdmin,
  adminAuthenticated,
  onOpenAdminUpdate,
  showMyComplaints = false,
}: TrackComplaintViewProps) {
  const [queryId, setQueryId] = useState(initialId ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ complaint: Complaint; history: AuditEvent[] } | null>(
    null
  );
  const [myComplaints, setMyComplaints] = useState<Complaint[]>([]);

  const loadMyComplaints = () => {
    if (!showMyComplaints) return;
    listMyComplaintsFromFirestore()
      .then((items) => setMyComplaints(items))
      .catch(() => {});
  };

  useEffect(() => {
    loadMyComplaints();
  }, [showMyComplaints]);

  const runLookup = async (targetId: string) => {
    const cleaned = targetId.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    try {
      const firestoreMatch = await lookupComplaintFromFirestore(cleaned);
      if (firestoreMatch) {
        setResult(firestoreMatch);
        return;
      }
      const data = await lookupComplaint(cleaned);
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Complaint not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialId) {
      setQueryId(initialId);
      runLookup(initialId);
    }
  }, [initialId]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runLookup(queryId);
  };

  const activeStepIndex = result
    ? TRACKING_STEPS.indexOf(result.complaint.status)
    : -1;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-lg font-semibold text-slate-900">Track Complaint by ID</h2>
        <p className="text-sm text-slate-600 mt-1">
          Enter your Complaint ID (format <code className="font-mono text-slate-800">CMP-XXXX</code>) to view your current status and updates.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="Enter your Complaint ID (e.g. CMP-6070)"
              className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !queryId.trim()}
            className="px-5 py-2.5 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? 'Searching...' : 'Track Status'}
          </button>
        </form>

        {error && (
          <p className="mt-4 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {error}
          </p>
        )}
      </div>

      {showMyComplaints && myComplaints.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <h3 className="text-xs font-semibold text-slate-700">My Complaints</h3>
            <button
              type="button"
              onClick={() => {
                loadMyComplaints();
                if (result) runLookup(result.complaint.complaintId);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {myComplaints.map((item) => (
              <button
                key={item.complaintId}
                type="button"
                onClick={() => {
                  setQueryId(item.complaintId);
                  runLookup(item.complaintId);
                }}
                className="w-full px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {item.complaintId}
                  </p>
                  <p className="text-xs text-slate-600 truncate mt-0.5">
                    {item.complaintDescription}
                  </p>
                </div>
                <StatusText status={item.status} />
              </button>
            ))}
          </div>
        </div>
      )}

      {!result && !error && !loading && (!showMyComplaints || myComplaints.length === 0) && (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            Search your Complaint ID above to check its progress
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Your unique ID is provided when you submit a complaint via the form or AI Assistant.
          </p>
        </div>
      )}

      {result && (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {/* Header */}
          <div className="p-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-900 text-base tabular-nums">
                  {result.complaint.complaintId}
                </span>
                <span aria-hidden="true">·</span>
                <span>Submitted {formatShortDate(result.complaint.dateSubmitted)}</span>
                <span aria-hidden="true">·</span>
                <span>Updated {formatDateTime(result.complaint.lastUpdated)}</span>
              </div>
              <h3 className="text-lg font-semibold text-slate-900 mt-1.5">
                {result.complaint.productName || result.complaint.category}
              </h3>
              <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                {result.complaint.complaintDescription}
              </p>
            </div>

            <div className="flex flex-col items-start sm:items-end gap-1.5">
              <StatusText status={result.complaint.status} />
              <span className="text-xs text-slate-500">
                {STATUS_DESCRIPTIONS[result.complaint.status]}
              </span>
            </div>
          </div>

          {/* Progress Steps */}
          <div className="px-6 py-5 bg-slate-50/60">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {TRACKING_STEPS.map((step, idx) => {
                const isDone = activeStepIndex >= idx;
                const isCurrent = result.complaint.status === step;
                return (
                  <div key={step} className="space-y-1.5">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        isCurrent
                          ? 'bg-orange-600'
                          : isDone
                            ? 'bg-emerald-600'
                            : 'bg-slate-200'
                      }`}
                    />
                    <p
                      className={`text-xs ${
                        isCurrent
                          ? 'font-semibold text-slate-900'
                          : isDone
                            ? 'font-medium text-emerald-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {step}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Details Grid */}
          <dl className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Category</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{result.complaint.category}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Department</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{result.complaint.department}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Priority</dt>
              <dd className="mt-0.5">
                <PriorityText priority={result.complaint.priority} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Order Number</dt>
              <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                {result.complaint.orderNumber || 'Not provided'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Seller / Store</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {result.complaint.sellerName || 'Not provided'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Customer Name</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{result.complaint.customerName}</dd>
            </div>
          </dl>

          {/* Staff Notes & Resolution */}
          {(result.complaint.staffNotes || result.complaint.resolutionSummary) && (
            <div className="px-6 py-5 space-y-3 bg-slate-50/50">
              {result.complaint.staffNotes && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-700">Latest Staff Update</h4>
                  <p className="text-sm text-slate-800 mt-1">{result.complaint.staffNotes}</p>
                </div>
              )}
              {result.complaint.resolutionSummary && (
                <div>
                  <h4 className="text-xs font-semibold text-emerald-800">Resolution Summary</h4>
                  <p className="text-sm text-slate-900 mt-1">{result.complaint.resolutionSummary}</p>
                </div>
              )}
            </div>
          )}

          {/* Role Permission Notice */}
          <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            {adminAuthenticated ? (
              <>
                <span className="text-xs text-slate-500">
                  Admin access: update status and notify customer.
                </span>
                <button
                  type="button"
                  onClick={() => onOpenAdminUpdate(result.complaint.complaintId)}
                  className="text-xs font-medium text-orange-600 hover:text-orange-700 underline underline-offset-4 whitespace-nowrap"
                >
                  Change status &amp; notify customer
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Only Admin can update complaint status.</span>
                </div>
              </>
            )}
          </div>

          {/* Activity History */}
          {result.history.length > 0 && (
            <div className="p-6">
              <h4 className="text-sm font-semibold text-slate-900 mb-4">Activity Timeline</h4>
              <ol className="space-y-4">
                {result.history.map((evt) => (
                  <li
                    key={evt.id}
                    className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-sm pb-3 border-b border-slate-100 last:border-0 last:pb-0"
                  >
                    <div>
                      <span className="font-medium text-slate-900">{evt.action}</span>
                      <span className="text-slate-400 mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-slate-500">{evt.actor}</span>
                      <p className="text-xs text-slate-600 mt-0.5">{evt.summary}</p>
                    </div>
                    <time className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {formatDateTime(evt.timestamp)}
                    </time>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

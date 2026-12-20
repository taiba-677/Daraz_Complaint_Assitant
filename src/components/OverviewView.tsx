import { useState } from 'react';
import { Copy, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Complaint } from '../shared/types.ts';
import type { AdminComplaintsResponse } from '../lib/api.ts';
import { StatusText, formatShortDate } from './StatusText.tsx';
import { UpdateStatusForm } from './UpdateStatusForm.tsx';

interface OverviewViewProps {
  data: AdminComplaintsResponse | null;
  loading: boolean;
  adminAccessMissing?: boolean;
  adminUid?: string;
  onRecheckAdmin?: () => void;
  onRefresh: () => void;
  onComplaintUpdated: (complaint: Complaint, message: string) => void;
  onTrackComplaint: (id: string) => void;
}

const FILTER_TABS = [
  'All',
  'Pending',
  'Assigned',
  'In Progress',
  'Awaiting Customer',
  'Escalated',
  'Resolved',
  'Closed',
  'Rejected',
] as const;

export function OverviewView({
  data,
  loading,
  adminAccessMissing = false,
  adminUid,
  onRecheckAdmin,
  onRefresh,
  onComplaintUpdated,
  onTrackComplaint,
}: OverviewViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [drawerComplaintId, setDrawerComplaintId] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  const handleCopyUid = async () => {
    if (!adminUid) return;
    try {
      await navigator.clipboard.writeText(adminUid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 1800);
    } catch {
      // ignore clipboard refusal
    }
  };

  if (adminAccessMissing) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-[#E8E5DF] rounded-2xl p-7 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#D9480F]" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-[#141413]">
              Activate Admin Access
            </h2>
            <p className="text-sm text-[#57534E] mt-1 leading-relaxed">
              Your account is signed in, but it does not have admin permission on the shared complaint database yet.
            </p>
          </div>
        </div>

        <div className="bg-[#FAF9F7] border border-[#E8E5DF] rounded-xl p-4 space-y-2.5 text-xs text-[#44403C]">
          <p className="font-semibold text-[#141413]">One-time setup</p>
          <p className="leading-relaxed">
            In Firebase project <code className="font-mono font-semibold text-[#141413]">{firebaseConfig.projectId}</code>, open Firestore database <code className="font-mono font-semibold text-[#141413] break-all">{firebaseConfig.firestoreDatabaseId}</code>, create a collection named <code className="font-mono font-semibold text-[#141413]">admins</code>, add a document with the ID below, and add field <code className="font-mono font-semibold text-[#141413]">active</code> (<code className="font-mono">boolean</code>) = <code className="font-mono font-semibold text-[#141413]">true</code>.
          </p>
          {adminUid && (
            <div className="flex items-center gap-2 pt-1">
              <code className="flex-1 font-mono text-[12px] bg-white border border-[#DDD8CE] rounded-lg px-3 py-2 text-[#141413] truncate">
                {adminUid}
              </code>
              <button
                type="button"
                onClick={handleCopyUid}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#141413] bg-white hover:bg-[#F4F2EE] border border-[#DDD8CE] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedUid ? 'Copied' : 'Copy ID'}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onRecheckAdmin}
          disabled={loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#D9480F] hover:bg-[#B83B0A] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Checking...' : 'Check access again'}
        </button>
      </div>
    );
  }

  const complaints = data?.complaints ?? [];
  const filtered = complaints.filter((c) => {
    if (statusFilter !== 'All' && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay =
        `${c.complaintId} ${c.customerName} ${c.customerEmail} ${c.orderNumber} ${c.sellerName} ${c.complaintDescription}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeComplaint = drawerComplaintId
    ? complaints.find((c) => c.complaintId === drawerComplaintId) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Focused Summary Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E8E5DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#66635D]">All Complaints</p>
          <p className="font-display text-3xl font-semibold text-[#141413] tabular-nums mt-1.5">
            {data?.stats.total ?? 0}
          </p>
        </div>
        <div className="bg-white border border-[#E8E5DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#66635D]">Pending</p>
          <p className="font-display text-3xl font-semibold text-amber-700 tabular-nums mt-1.5">
            {data?.stats.pending ?? 0}
          </p>
        </div>
        <div className="bg-white border border-[#E8E5DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#66635D]">In Progress</p>
          <p className="font-display text-3xl font-semibold text-[#D9480F] tabular-nums mt-1.5">
            {data?.stats.inProgress ?? 0}
          </p>
        </div>
        <div className="bg-white border border-[#E8E5DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#66635D]">Resolved</p>
          <p className="font-display text-3xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {data?.stats.resolved ?? 0}
          </p>
        </div>
      </div>

      {/* Complaint List */}
      <div className="bg-white border border-[#E8E5DF] rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E8E5DF] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-[#141413]">All Complaints</h2>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#44403C] bg-[#FAF9F7] hover:bg-[#F4F2EE] border border-[#E8E5DF] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-[#141413] text-white'
                      : 'text-[#66635D] hover:text-[#141413] hover:bg-[#F4F2EE]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-3.5 h-3.5 text-[#8A857C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search complaint ID, name, or order..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F7] border border-[#DDD8CE] rounded-xl text-[#141413] placeholder:text-[#A8A29E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9480F]/25 focus:border-[#D9480F]"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF9F7] border-b border-[#E8E5DF] text-[11px] font-semibold text-[#66635D]">
                <th className="py-3 px-4 whitespace-nowrap">Complaint ID</th>
                <th className="py-3 px-4 whitespace-nowrap">Customer</th>
                <th className="py-3 px-4 whitespace-nowrap">Order #</th>
                <th className="py-3 px-4 whitespace-nowrap">Description</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 whitespace-nowrap">Updated</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center text-slate-500">
                    No matching complaints found.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.complaintId}
                    onClick={() => setDrawerComplaintId(row.complaintId)}
                    className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {row.complaintId}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 whitespace-nowrap">
                        {row.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500 whitespace-nowrap">
                        {row.customerEmail}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {row.orderNumber || '—'}
                    </td>
                    <td className="py-3 px-4 max-w-[260px]">
                      <p className="text-slate-700 truncate">{row.complaintDescription}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={row.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatShortDate(row.lastUpdated)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTrackComplaint(row.complaintId);
                        }}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4"
                      >
                        Track
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDrawerComplaintId(row.complaintId);
                        }}
                        className="text-xs font-medium text-orange-600 hover:text-orange-700 underline underline-offset-4"
                      >
                        Update Status
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-over Drawer for Status Change & Customer Notification */}
      {activeComplaint && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setDrawerComplaintId(null)}
          />
          <div className="relative w-full max-w-lg bg-slate-50 h-full overflow-y-auto shadow-2xl border-l border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-slate-500 tabular-nums">
                  {activeComplaint.complaintId} · {activeComplaint.orderNumber || 'No Order #'}
                </p>
                <h3 className="text-lg font-semibold text-slate-900 mt-0.5">
                  {activeComplaint.customerName}
                </h3>
                <p className="text-xs text-slate-500">{activeComplaint.customerEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerComplaintId(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-200"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 text-sm text-slate-700 leading-relaxed">
              {activeComplaint.complaintDescription}
            </div>

            <UpdateStatusForm
              compact
              complaints={complaints}
              selectedId={activeComplaint.complaintId}
              onSelectId={setDrawerComplaintId}
              onUpdated={(updated, msg) => {
                onComplaintUpdated(updated, msg);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

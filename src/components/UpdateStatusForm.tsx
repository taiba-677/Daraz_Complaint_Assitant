import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Mail } from 'lucide-react';
import { COMPLAINT_STATUSES, DEPARTMENTS, PRIORITY_LEVELS } from '../shared/constants.ts';
import type { Complaint, ComplaintStatus, Department, PriorityLevel } from '../shared/types.ts';
import { executeMcpToolRequest, sendCustomerNotificationEmail } from '../lib/api.ts';
import { updateComplaintStatusInFirestore } from '../lib/firebaseStore.ts';
import { StatusText, formatDateTime } from './StatusText.tsx';

interface UpdateStatusFormProps {
  complaints: Complaint[];
  selectedId?: string | null;
  onSelectId: (id: string) => void;
  onUpdated: (complaint: Complaint, message: string) => void;
  compact?: boolean;
}

export function UpdateStatusForm({
  complaints,
  selectedId,
  onSelectId,
  onUpdated,
  compact = false,
}: UpdateStatusFormProps) {
  const activeComplaint =
    complaints.find((c) => c.complaintId === selectedId) ?? complaints[0] ?? null;

  const [status, setStatus] = useState<ComplaintStatus>(activeComplaint?.status ?? 'Pending');
  const [department, setDepartment] = useState<Department>(
    activeComplaint?.department ?? 'Customer Service Department'
  );
  const [priority, setPriority] = useState<PriorityLevel>(activeComplaint?.priority ?? 'Medium');
  const [staffNotes, setStaffNotes] = useState(activeComplaint?.staffNotes ?? '');
  const [resolutionSummary, setResolutionSummary] = useState(
    activeComplaint?.resolutionSummary ?? ''
  );
  const [sendNotification, setSendNotification] = useState(true);
  const [saving, setSaving] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!activeComplaint) return;
    setStatus(activeComplaint.status);
    setDepartment(activeComplaint.department);
    setPriority(activeComplaint.priority);
    setStaffNotes(activeComplaint.staffNotes);
    setResolutionSummary(activeComplaint.resolutionSummary);
    setError(null);
    setSuccess(null);
  }, [activeComplaint?.complaintId, activeComplaint?.lastUpdated]);

  if (!activeComplaint) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
        No complaints found.
      </div>
    );
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const departmentChanged = department !== activeComplaint.department;
      const updated = await updateComplaintStatusInFirestore(activeComplaint.complaintId, {
        status,
        department,
        priority,
        staffNotes,
        resolutionSummary,
        sendNotification,
      });

      const sheetSync = await executeMcpToolRequest('update_complaint', {
        complaintId: updated.complaintId,
        status: updated.status,
        priority: updated.priority,
        department: updated.department,
        staffNotes: updated.staffNotes,
        resolutionSummary: updated.resolutionSummary,
      }).catch(() => null);

      if (departmentChanged) {
        await executeMcpToolRequest('assign_complaint', {
          complaintId: updated.complaintId,
          department: updated.department,
          staffNotes: updated.staffNotes,
        }).catch(() => null);
      }

      const sheetNote =
        sheetSync?.source === 'n8n-live' ? ' (Google Sheet synced)' : '';

      let msg = `${updated.complaintId} updated to ${updated.status}${sheetNote}.`;
      if (sendNotification) {
        const subject =
          updated.status === 'Resolved'
            ? `Resolution Summary for ${updated.complaintId}`
            : updated.status === 'Awaiting Customer'
              ? `Action Needed: More Info Requested for ${updated.complaintId}`
              : `Status Update: ${updated.complaintId} is now ${updated.status}`;
        const bodyLines = [
          `Hello ${updated.customerName},`,
          '',
          `Your complaint (${updated.complaintId}) status has been updated to: ${updated.status}.`,
        ];
        if (updated.staffNotes) {
          bodyLines.push('', `Staff Notes: ${updated.staffNotes}`);
        }
        if (updated.resolutionSummary) {
          bodyLines.push('', `Resolution Summary: ${updated.resolutionSummary}`);
        }
        bodyLines.push('', 'Thank you for contacting Care Desk.');

        const mailRes = await sendCustomerNotificationEmail({
          complaintId: updated.complaintId,
          to: updated.customerEmail,
          subject,
          message: bodyLines.join('\n'),
        });

        if (mailRes.liveSent) {
          msg = `${updated.complaintId} updated to ${updated.status}${sheetNote} and email sent to ${updated.customerEmail}.`;
          setSuccess(msg);
        } else {
          msg = `${updated.complaintId} updated to ${updated.status}, but email could not be sent: ${mailRes.error || 'n8n workflow error'}`;
          setError(`Status saved, but email failed: ${mailRes.error || 'Please check your n8n Gmail workflow.'}`);
        }
      } else {
        setSuccess(msg);
      }

      onUpdated(updated, msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleEscalate = async () => {
    setError(null);
    setSuccess(null);
    setEscalating(true);
    try {
      const targetPriority: PriorityLevel = priority === 'Critical' ? 'Critical' : 'High';
      const reason =
        staffNotes.trim() ||
        `Complaint ${activeComplaint.complaintId} escalated by Admin for urgent manager review.`;

      const updated = await updateComplaintStatusInFirestore(activeComplaint.complaintId, {
        status: 'Escalated',
        department,
        priority: targetPriority,
        staffNotes: reason,
        resolutionSummary,
        sendNotification: true,
        customAction: 'Complaint Escalated',
      });

      const escRes = await executeMcpToolRequest('escalate_complaint', {
        complaintId: updated.complaintId,
        reason,
        priority: targetPriority,
      }).catch(() => null);

      await executeMcpToolRequest('notify_manager', {
        complaintId: updated.complaintId,
        summary: reason,
        priority: targetPriority,
      }).catch(() => null);

      setStatus('Escalated');
      setPriority(targetPriority);
      const syncNote = escRes?.source === 'n8n-live' ? ' and manager alerted via n8n' : '';
      const msg = `${updated.complaintId} escalated (${targetPriority})${syncNote}.`;
      setSuccess(msg);
      onUpdated(updated, msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Escalation failed.');
    } finally {
      setEscalating(false);
    }
  };

  return (
    <div
      className={
        compact
          ? 'space-y-4'
          : 'max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
      }
    >
      {!compact && (
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="p-5">
            <label
              htmlFor="select-complaint-id"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Complaint
            </label>
            <select
              id="select-complaint-id"
              value={activeComplaint.complaintId}
              onChange={(e) => onSelectId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            >
              {complaints.map((c) => (
                <option key={c.complaintId} value={c.complaintId}>
                  {c.complaintId} — {c.customerName} ({c.status})
                </option>
              ))}
            </select>
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {activeComplaint.complaintId}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Updated {formatDateTime(activeComplaint.lastUpdated)}
                </p>
              </div>
              <StatusText status={activeComplaint.status} />
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">
              {activeComplaint.complaintDescription}
            </p>

            <dl className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <dt className="text-slate-500">Customer</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {activeComplaint.customerName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Order #</dt>
                <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                  {activeComplaint.orderNumber || '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Customer Email</dt>
                <dd className="font-medium text-slate-900 mt-0.5 break-all">
                  {activeComplaint.customerEmail}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className={`${compact ? '' : 'lg:col-span-7'} bg-white border border-slate-200 rounded-lg divide-y divide-slate-200`}
      >
        <div className="px-6 py-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Change Status &amp; Notify</h2>
          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
            {activeComplaint.complaintId}
          </span>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="upd-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                Status
              </label>
              <select
                id="upd-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ComplaintStatus)}
                className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              >
                {COMPLAINT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="upd-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
                Priority
              </label>
              <select
                id="upd-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              >
                {PRIORITY_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="upd-dept" className="block text-xs font-medium text-slate-700 mb-1.5">
              Assigned Department
            </label>
            <select
              id="upd-dept"
              value={department}
              onChange={(e) => setDepartment(e.target.value as Department)}
              className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="upd-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Staff Notes
            </label>
            <textarea
              id="upd-notes"
              rows={3}
              maxLength={1500}
              value={staffNotes}
              onChange={(e) => setStaffNotes(e.target.value)}
              placeholder="Write update note for this complaint..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 resize-y"
            />
          </div>

          <div>
            <label htmlFor="upd-res" className="block text-xs font-medium text-slate-700 mb-1.5">
              Resolution Summary
            </label>
            <textarea
              id="upd-res"
              rows={2}
              maxLength={1500}
              value={resolutionSummary}
              onChange={(e) => setResolutionSummary(e.target.value)}
              placeholder="Add resolution details when resolved or closed..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 resize-y"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={sendNotification}
              onChange={(e) => setSendNotification(e.target.checked)}
              className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
            />
            <span className="text-xs text-slate-700 inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              Send notification email to{' '}
              <span className="font-medium text-slate-900">{activeComplaint.customerEmail}</span>
            </span>
          </label>

          {error && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {error}
            </p>
          )}
          {success && (
            <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {success}
            </p>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleEscalate}
            disabled={escalating || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {escalating ? 'Escalating...' : 'Escalate & Alert Manager'}
          </button>

          <button
            type="submit"
            disabled={saving || escalating}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            {saving
              ? 'Saving...'
              : sendNotification
                ? 'Save Status & Send Notification'
                : 'Save Status'}
          </button>
        </div>
      </form>
    </div>
  );
}

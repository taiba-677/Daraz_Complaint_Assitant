import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CATEGORY_TO_DEPARTMENT,
  inferCategoryAndPriority,
} from '../shared/constants.ts';
import type {
  AuditEvent,
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  Department,
  PriorityLevel,
} from '../shared/types.ts';
import type { AdminComplaintsResponse } from './api.ts';
import { OperationType, auth, db, handleFirestoreError } from './firebase.ts';

function clip(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function generateComplaintId(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `CMP-${num}`;
}

export async function ensureUserProfile(user: User, displayNameOverride?: string): Promise<void> {
  const uid = user.uid;
  const isNamedAdmin = (user.email || '').toLowerCase() === 'taibamalik210@gmail.com';
  const safeName = clip(
    displayNameOverride || (isNamedAdmin ? 'Admin' : user.displayName || user.email?.split('@')[0] || 'User'),
    120
  );
  const safeEmail = clip(user.email || '', 180);

  const profilePath = `users/${uid}`;
  try {
    const profileRef = doc(db, 'users', uid);
    const existing = await getDoc(profileRef);
    if (!existing.exists()) {
      await setDoc(profileRef, {
        ownerId: uid,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existing.data().displayName !== safeName) {
      await setDoc(
        profileRef,
        {
          ownerId: uid,
          displayName: safeName,
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  if (safeEmail) {
    const privatePath = `users/${uid}/private/profile`;
    try {
      const privateRef = doc(db, 'users', uid, 'private', 'profile');
      const existingPrivate = await getDoc(privateRef);
      if (!existingPrivate.exists() || existingPrivate.data().email !== safeEmail) {
        await setDoc(privateRef, {
          ownerId: uid,
          email: safeEmail,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export async function createComplaintInFirestore(input: {
  complaintId?: string;
  customerName: string;
  customerEmail: string;
  orderNumber?: string;
  sellerName?: string;
  productName?: string;
  complaintDescription: string;
  category?: ComplaintCategory;
  priority?: PriorityLevel;
}): Promise<Complaint> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to submit a complaint.');
  }

  const providedId = input.complaintId?.trim().toUpperCase();
  const complaintId =
    providedId && /^CMP-[0-9]+$/.test(providedId) ? providedId : generateComplaintId();
  const inferred = inferCategoryAndPriority(
    `${input.productName ?? ''} ${input.complaintDescription}`
  );
  const category = input.category ?? inferred.category;
  const department = CATEGORY_TO_DEPARTMENT[category] ?? inferred.department;
  const priority = input.priority ?? inferred.priority;
  const nowIso = new Date().toISOString();

  const complaint: Complaint = {
    complaintId,
    customerName: clip(input.customerName, 140),
    customerEmail: clip(input.customerEmail, 180),
    orderNumber: clip(input.orderNumber ?? '', 80),
    sellerName: clip(input.sellerName ?? '', 140),
    productName: clip(input.productName ?? '', 200),
    complaintDescription: clip(input.complaintDescription, 2000),
    category,
    department,
    priority,
    status: 'Pending',
    dateSubmitted: nowIso,
    lastUpdated: nowIso,
    staffNotes: '',
    resolutionSummary: '',
  };

  const complaintPath = `complaints/${complaintId}`;
  try {
    await setDoc(doc(db, 'complaints', complaintId), {
      ...complaint,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, complaintPath);
  }

  const eventId = `evt-${Date.now()}`;
  const eventPath = `complaints/${complaintId}/events/${eventId}`;
  try {
    await setDoc(doc(db, 'complaints', complaintId, 'events', eventId), {
      eventId,
      ownerId: user.uid,
      complaintId,
      action: 'Complaint Submitted',
      actor: 'Customer',
      summary: clip(
        `Assigned to ${department} as ${priority} priority. Saved securely to your account.`,
        500
      ),
      nextStatus: 'Pending',
      notificationSent: false,
      timestamp: nowIso,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, eventPath);
  }

  return complaint;
}

function docToComplaint(data: Record<string, unknown>): Complaint {
  return {
    complaintId: String(data.complaintId ?? ''),
    customerName: String(data.customerName ?? ''),
    customerEmail: String(data.customerEmail ?? ''),
    orderNumber: String(data.orderNumber ?? ''),
    sellerName: String(data.sellerName ?? ''),
    productName: String(data.productName ?? ''),
    complaintDescription: String(data.complaintDescription ?? ''),
    category: data.category as Complaint['category'],
    department: data.department as Complaint['department'],
    priority: data.priority as Complaint['priority'],
    status: data.status as Complaint['status'],
    dateSubmitted: String(data.dateSubmitted ?? ''),
    lastUpdated: String(data.lastUpdated ?? ''),
    staffNotes: String(data.staffNotes ?? ''),
    resolutionSummary: String(data.resolutionSummary ?? ''),
  };
}

export async function listMyComplaintsFromFirestore(): Promise<Complaint[]> {
  const user = auth.currentUser;
  if (!user) return [];

  const path = 'complaints';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', user.uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToComplaint(d.data() as Record<string, unknown>))
      .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function lookupComplaintFromFirestore(
  complaintId: string
): Promise<{ complaint: Complaint; history: AuditEvent[] } | null> {
  const user = auth.currentUser;
  if (!user) return null;

  const cleanId = complaintId.trim().toUpperCase();
  if (!/^CMP-[0-9]+$/.test(cleanId)) return null;

  const complaintPath = `complaints/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'complaints', cleanId));
    if (!snap.exists()) return null;

    const complaint = docToComplaint(snap.data() as Record<string, unknown>);
    const eventsPath = `complaints/${cleanId}/events`;
    let history: AuditEvent[] = [];
    try {
      const evSnap = await getDocs(query(collection(db, eventsPath), limit(50)));
      history = evSnap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: String(data.eventId ?? d.id),
            complaintId: String(data.complaintId ?? cleanId),
            action: String(data.action ?? ''),
            actor: (data.actor as AuditEvent['actor']) ?? 'Customer',
            summary: String(data.summary ?? ''),
            nextStatus: data.nextStatus ? (String(data.nextStatus) as AuditEvent['nextStatus']) : undefined,
            notificationSent: Boolean(data.notificationSent),
            timestamp: String(data.timestamp ?? ''),
          };
        })
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    } catch (evErr) {
      handleFirestoreError(evErr, OperationType.LIST, eventsPath);
    }
    return { complaint, history };
  } catch (error) {
    // Missing docs owned by someone else return permission-denied; treat cleanly as not found for lookup fallback
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, complaintPath);
  }
}

export async function checkCurrentUserIsAdmin(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return false;
    }
    return false;
  }
}

export async function activateBootstrapAdminIfAllowed(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  try {
    await setDoc(doc(db, 'admins', user.uid), { active: true });
    return true;
  } catch {
    return false;
  }
}

export async function listAllComplaintsFromFirestore(): Promise<AdminComplaintsResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Admin to load complaints.');
  }

  const path = 'complaints';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    const complaints = snap.docs
      .map((d) => docToComplaint(d.data() as Record<string, unknown>))
      .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated));

    const stats = {
      total: complaints.length,
      pending: complaints.filter((c) => c.status === 'Pending' || c.status === 'Assigned').length,
      inProgress: complaints.filter(
        (c) => c.status === 'In Progress' || c.status === 'Awaiting Customer'
      ).length,
      escalatedOrCritical: complaints.filter(
        (c) => c.status === 'Escalated' || c.priority === 'Critical'
      ).length,
      resolved: complaints.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length,
    };

    return {
      complaints,
      stats,
      auditEvents: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateComplaintStatusInFirestore(
  complaintId: string,
  payload: {
    status: ComplaintStatus;
    staffNotes: string;
    resolutionSummary: string;
    sendNotification: boolean;
    department?: Department;
    priority?: PriorityLevel;
    customAction?: string;
  }
): Promise<Complaint> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Admin to update complaint status.');
  }

  const cleanId = complaintId.trim().toUpperCase();
  const complaintRef = doc(db, 'complaints', cleanId);
  const complaintPath = `complaints/${cleanId}`;
  const nowIso = new Date().toISOString();

  let ownerId = '';
  let previousStatus: ComplaintStatus = 'Pending';
  let currentData: Record<string, unknown> = {};
  try {
    const existingSnap = await getDoc(complaintRef);
    if (!existingSnap.exists()) {
      throw new Error(`Complaint ${cleanId} not found.`);
    }
    currentData = existingSnap.data() as Record<string, unknown>;
    ownerId = String(currentData.ownerId ?? '');
    previousStatus = (currentData.status as ComplaintStatus) ?? 'Pending';
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, complaintPath);
  }

  const nextStaffNotes = clip(payload.staffNotes, 1500);
  const nextResolution = clip(payload.resolutionSummary, 1500);
  const nextDepartment = payload.department ?? (currentData.department as Department);
  const nextPriority = payload.priority ?? (currentData.priority as PriorityLevel);

  try {
    await updateDoc(complaintRef, {
      status: payload.status,
      department: nextDepartment,
      priority: nextPriority,
      staffNotes: nextStaffNotes,
      resolutionSummary: nextResolution,
      lastUpdated: nowIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, complaintPath);
  }

  const eventId = `evt-${Date.now()}`;
  const eventPath = `complaints/${cleanId}/events/${eventId}`;
  const summaryParts: string[] = [`Status updated from ${previousStatus} to ${payload.status}.`];
  if (payload.department && payload.department !== currentData.department) {
    summaryParts.push(`Assigned to ${payload.department}.`);
  }
  if (payload.priority && payload.priority !== currentData.priority) {
    summaryParts.push(`Priority set to ${payload.priority}.`);
  }
  if (nextStaffNotes) summaryParts.push('Updated staff notes.');
  if (nextResolution) summaryParts.push('Added resolution summary.');
  if (payload.sendNotification) summaryParts.push('Notification recorded for customer.');

  try {
    await setDoc(doc(db, 'complaints', cleanId, 'events', eventId), {
      eventId,
      ownerId,
      complaintId: cleanId,
      action: clip(payload.customAction || 'Status Updated', 100),
      actor: 'Admin',
      summary: clip(summaryParts.join(' '), 500),
      nextStatus: payload.status,
      notificationSent: Boolean(payload.sendNotification),
      timestamp: nowIso,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, eventPath);
  }

  return docToComplaint({
    ...currentData,
    status: payload.status,
    department: nextDepartment,
    priority: nextPriority,
    staffNotes: nextStaffNotes,
    resolutionSummary: nextResolution,
    lastUpdated: nowIso,
  });
}

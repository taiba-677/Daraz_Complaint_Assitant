import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { CheckCircle2, X } from 'lucide-react';
import type { AppView, AuthUser, Complaint, UserRole } from './shared/types.ts';
import { auth } from './lib/firebase.ts';
import {
  activateBootstrapAdminIfAllowed,
  checkCurrentUserIsAdmin,
  ensureUserProfile,
  listAllComplaintsFromFirestore,
} from './lib/firebaseStore.ts';
import type { AdminComplaintsResponse } from './lib/api.ts';
import { AuthModal } from './components/AuthModal.tsx';
import { AuthPortal } from './components/AuthPortal.tsx';
import { ChatView } from './components/ChatView.tsx';
import { ComplaintFormView } from './components/ComplaintFormView.tsx';
import { KnowledgeBaseView } from './components/KnowledgeBaseView.tsx';
import { McpWorkbenchView } from './components/McpWorkbenchView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { TrackComplaintView } from './components/TrackComplaintView.tsx';
import { UpdateStatusForm } from './components/UpdateStatusForm.tsx';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('chat');
  const [role, setRole] = useState<UserRole>('simple');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | undefined>(undefined);
  const [adminModeRequested, setAdminModeRequested] = useState(false);
  const [adminVerified, setAdminVerified] = useState(false);
  const [adminComplaintsData, setAdminComplaintsData] = useState<AdminComplaintsResponse | null>(
    null
  );
  const [adminLoading, setAdminLoading] = useState(false);
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [trackTargetId, setTrackTargetId] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3800);
  }, []);

  const loadAdminComplaints = useCallback(async () => {
    setAdminLoading(true);
    try {
      let isAdmin = await checkCurrentUserIsAdmin();
      if (!isAdmin) {
        isAdmin = await activateBootstrapAdminIfAllowed();
      }
      setAdminVerified(isAdmin);
      if (!isAdmin) {
        setAdminComplaintsData(null);
        return;
      }
      const data = await listAllComplaintsFromFirestore();
      setAdminComplaintsData(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load complaints.');
    } finally {
      setAdminLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const emailLower = (user.email || '').toLowerCase();
        const isNamedAdmin = emailLower === 'taibamalik210@gmail.com';
        const mapped: AuthUser = {
          name: isNamedAdmin ? 'Admin' : user.displayName || user.email?.split('@')[0] || 'User',
          email: user.email || '',
        };
        setCurrentUser(mapped);
        await ensureUserProfile(user, isNamedAdmin ? 'Admin' : undefined).catch(() => {});
        const isAdmin = await checkCurrentUserIsAdmin();
        setAdminVerified(isAdmin);
        if (isAdmin || isNamedAdmin) {
          setAdminModeRequested(true);
          setRole('admin');
          setActiveView((prev) =>
            prev === 'submit' || prev === 'chat' ? 'overview' : prev
          );
          loadAdminComplaints();
        }
      } else {
        setCurrentUser(undefined);
        setAdminModeRequested(false);
        setAdminVerified(false);
        setAdminComplaintsData(null);
        setRole('simple');
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [loadAdminComplaints]);

  const handleUserSignedIn = async (user: AuthUser) => {
    setCurrentUser(user);
    const isNamedAdmin = (user.email || '').toLowerCase() === 'taibamalik210@gmail.com';
    const isAdmin = await checkCurrentUserIsAdmin();
    setAdminVerified(isAdmin);
    if (isAdmin || isNamedAdmin) {
      setAdminModeRequested(true);
      setRole('admin');
      setActiveView('overview');
      showToast(`Signed in as Admin (${user.email}).`);
      await loadAdminComplaints();
      return;
    }
    setAdminModeRequested(false);
    setRole('simple');
    setActiveView('chat');
    showToast(`Welcome, ${user.name}.`);
  };

  const handleAdminSignedIn = async (email: string) => {
    setAdminModeRequested(true);
    setRole('admin');
    setActiveView('overview');
    setAdminModalOpen(false);
    showToast(`Opened Admin desk (${email}).`);
    await loadAdminComplaints();
  };

  const handleSignOut = async () => {
    await signOut(auth).catch(() => {});
    setCurrentUser(undefined);
    setAdminModeRequested(false);
    setAdminVerified(false);
    setAdminComplaintsData(null);
    setSelectedComplaintId(null);
    setTrackTargetId(undefined);
    setRole('simple');
    setActiveView('chat');
    setMobileMenuOpen(false);
  };

  const handleSelectView = (view: AppView) => {
    if (role !== 'admin' && (view === 'overview' || view === 'status-update')) {
      setAdminModalOpen(true);
      return;
    }
    setActiveView(view);
  };

  const handleComplaintSubmitted = (created: Complaint) => {
    showToast(`Complaint ${created.complaintId} saved to your account.`);
  };

  const handleComplaintUpdated = (updated: Complaint, message: string) => {
    showToast(message);
    setSelectedComplaintId(updated.complaintId);
    loadAdminComplaints();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F7] text-sm text-[#78746D]">
        Loading Daraz Care Desk...
      </div>
    );
  }

  if (!firebaseUser || !currentUser) {
    return (
      <AuthPortal
        onUserSignedIn={handleUserSignedIn}
        onAdminSignedIn={handleAdminSignedIn}
      />
    );
  }

  const isInAdminWorkspace = adminModeRequested && role === 'admin';

  return (
    <div className="min-h-screen flex bg-[#FAF9F7] text-[#141413]">
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        role={isInAdminWorkspace ? 'admin' : 'simple'}
        currentUser={currentUser}
        adminEmail={currentUser.email}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeView={activeView}
          role={isInAdminWorkspace ? 'admin' : 'simple'}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onNewComplaint={() => setActiveView('submit')}
          onQuickTrack={(id) => {
            setTrackTargetId(id);
            setActiveView('track');
          }}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {isInAdminWorkspace && activeView === 'overview' && (
            <OverviewView
              data={adminComplaintsData}
              loading={adminLoading}
              adminAccessMissing={!adminLoading && !adminVerified}
              adminUid={firebaseUser.uid}
              onRecheckAdmin={loadAdminComplaints}
              onRefresh={loadAdminComplaints}
              onComplaintUpdated={handleComplaintUpdated}
              onTrackComplaint={(id) => {
                setTrackTargetId(id);
                setActiveView('track');
              }}
            />
          )}

          {isInAdminWorkspace && activeView === 'status-update' && (
            adminVerified ? (
              <UpdateStatusForm
                complaints={adminComplaintsData?.complaints ?? []}
                selectedId={selectedComplaintId}
                onSelectId={setSelectedComplaintId}
                onUpdated={handleComplaintUpdated}
              />
            ) : (
              <OverviewView
                data={null}
                loading={adminLoading}
                adminAccessMissing
                adminUid={firebaseUser.uid}
                onRecheckAdmin={loadAdminComplaints}
                onRefresh={loadAdminComplaints}
                onComplaintUpdated={handleComplaintUpdated}
                onTrackComplaint={(id) => {
                  setTrackTargetId(id);
                  setActiveView('track');
                }}
              />
            )
          )}

          {activeView === 'chat' && (
            <ChatView
              role={isInAdminWorkspace ? 'admin' : adminVerified ? 'admin' : 'simple'}
              adminAuthenticated={adminVerified}
              onComplaintChanged={() => {
                if (adminVerified) loadAdminComplaints();
              }}
              onRequestAdmin={() => setAdminModalOpen(true)}
            />
          )}

          {!isInAdminWorkspace && activeView === 'submit' && (
            <ComplaintFormView
              currentUser={currentUser}
              onSubmitted={handleComplaintSubmitted}
              onTrackId={(id) => {
                setTrackTargetId(id);
                setActiveView('track');
              }}
            />
          )}

          {activeView === 'track' && (
            <TrackComplaintView
              initialId={trackTargetId}
              adminAuthenticated={isInAdminWorkspace && adminVerified}
              showMyComplaints={!isInAdminWorkspace}
              onRequestAdmin={() => setAdminModalOpen(true)}
              onOpenAdminUpdate={(id) => {
                setSelectedComplaintId(id);
                setActiveView('status-update');
              }}
            />
          )}

          {activeView === 'mcp' && (
            <McpWorkbenchView
              mode={isInAdminWorkspace ? 'admin' : 'user'}
              adminAuthenticated={adminVerified}
              onRequestAdmin={() => setAdminModalOpen(true)}
              onDataChanged={() => {
                if (adminVerified) loadAdminComplaints();
              }}
            />
          )}

          {activeView === 'knowledge' && <KnowledgeBaseView />}
        </main>
      </div>

      <AuthModal
        open={adminModalOpen}
        initialTab="admin"
        onClose={() => setAdminModalOpen(false)}
        onUserSignedIn={handleUserSignedIn}
        onAdminSignedIn={handleAdminSignedIn}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-md flex items-center gap-2.5 px-4 py-3 text-xs font-medium text-white bg-[#141413] border border-[#2E2C29] rounded-xl shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="leading-snug">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 text-[#A8A29E] hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

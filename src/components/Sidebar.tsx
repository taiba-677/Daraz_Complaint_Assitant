import {
  BookOpen,
  ClipboardEdit,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Package,
  Search,
  Workflow,
  X,
} from 'lucide-react';
import type { AppView, AuthUser, UserRole } from '../shared/types.ts';

interface SidebarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  role: UserRole;
  currentUser?: AuthUser;
  adminEmail?: string;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  id: AppView;
  label: string;
  icon: typeof LayoutDashboard;
}

const CUSTOMER_ITEMS: NavItem[] = [
  { id: 'chat', label: 'AI Assistant', icon: MessageSquareText },
  { id: 'submit', label: 'Submit Complaint', icon: FilePlus2 },
  { id: 'track', label: 'Track Status', icon: Search },
  { id: 'mcp', label: 'MCP Tool Console', icon: Workflow },
  { id: 'knowledge', label: 'Policies & Workflow', icon: BookOpen },
];

const ADMIN_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Complaint Dashboard', icon: LayoutDashboard },
  { id: 'status-update', label: 'Update Status', icon: ClipboardEdit },
  { id: 'chat', label: 'AI Assistant', icon: MessageSquareText },
  { id: 'track', label: 'Track Complaint', icon: Search },
  { id: 'mcp', label: 'MCP Tool Console', icon: Workflow },
  { id: 'knowledge', label: 'Policies & Workflow', icon: BookOpen },
];

export function Sidebar({
  activeView,
  onSelectView,
  role,
  currentUser,
  adminEmail,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const isAdminMode = role === 'admin';
  const items = isAdminMode ? ADMIN_ITEMS : CUSTOMER_ITEMS;

  const handleNav = (view: AppView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#141413] text-[#C9C5BC] select-none">
      {/* Brand Wordmark */}
      <div className="flex items-center justify-between h-16 px-5 border-b border-white/8">
        <button
          type="button"
          onClick={() => handleNav(isAdminMode ? 'overview' : 'chat')}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] rounded-lg cursor-pointer"
        >
          <span className="w-7 h-7 rounded-lg bg-[#D9480F] flex items-center justify-center shrink-0">
            <Package className="w-4 h-4 text-white" />
          </span>
          <span className="font-display text-[15px] font-semibold tracking-[-0.015em] text-white whitespace-nowrap">
            Daraz Care Desk
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-[#A8A29E] hover:text-white rounded-md cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <p className="px-3 text-[11px] font-medium text-[#7D7971] mb-2.5">
          {isAdminMode ? 'Admin Controls' : 'User Portal'}
        </p>
        <div className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-white/10 text-white font-medium'
                    : 'text-[#A8A39A] hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FB923C]' : 'text-[#7D7971]'}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Signed-in Profile & Sign Out */}
      <div className="p-4 border-t border-white/8 space-y-3">
        <div className="px-1.5 min-w-0">
          <p className="text-xs font-medium text-white truncate">
            {isAdminMode ? 'Admin' : currentUser?.name || 'User'}
          </p>
          <p className="text-[11px] text-[#9A958C] truncate mt-0.5">
            {isAdminMode ? adminEmail || 'Signed in' : currentUser?.email || ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#D6D2C9] hover:text-white bg-white/6 hover:bg-white/12 border border-white/10 rounded-xl transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#141413]/55 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative w-[258px] max-w-[82vw] h-full shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}

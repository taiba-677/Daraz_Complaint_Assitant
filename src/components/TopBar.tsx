import { useState, type FormEvent } from 'react';
import { Menu, Plus, Search } from 'lucide-react';
import type { AppView, UserRole } from '../shared/types.ts';

interface TopBarProps {
  activeView: AppView;
  role: UserRole;
  onOpenMobile: () => void;
  onNewComplaint: () => void;
  onQuickTrack: (complaintId: string) => void;
}

const VIEW_TITLES: Record<AppView, { section: string; page: string }> = {
  overview: { section: 'Admin', page: 'Complaint Dashboard' },
  'status-update': { section: 'Admin', page: 'Update Status' },
  chat: { section: 'Customer', page: 'AI Assistant' },
  submit: { section: 'Customer', page: 'Submit Complaint' },
  track: { section: 'Tracking', page: 'Track Complaint' },
  mcp: { section: 'Tools', page: 'MCP Tool Console' },
  knowledge: { section: 'Help', page: 'Policies & Workflow' },
};

export function TopBar({
  activeView,
  role,
  onOpenMobile,
  onNewComplaint,
  onQuickTrack,
}: TopBarProps) {
  const crumb = VIEW_TITLES[activeView];
  const [quickId, setQuickId] = useState('');

  const handleQuickTrackSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = quickId.trim();
    if (!cleaned) return;
    onQuickTrack(cleaned);
    setQuickId('');
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#FAF9F7]/92 backdrop-blur-md border-b border-[#E8E5DF] flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          className="lg:hidden p-2 -ml-2 text-[#57534E] hover:text-[#141413] rounded-lg hover:bg-[#EFECE6] transition-colors cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-[#78746D] hidden sm:inline whitespace-nowrap">
            {role === 'admin' ? 'Admin' : crumb.section}
          </span>
          <span className="text-[#D6D2C9] hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-[#141413] truncate whitespace-nowrap text-[16px]">
            {crumb.page}
          </h1>
        </div>
      </div>

      {role === 'simple' && (
        <div className="flex items-center gap-2.5 shrink-0">
          {activeView !== 'track' && (
            <form
              onSubmit={handleQuickTrackSubmit}
              className="hidden md:flex items-center relative"
            >
              <Search className="w-3.5 h-3.5 text-[#8A857C] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={quickId}
                onChange={(e) => setQuickId(e.target.value)}
                placeholder="Track ID (CMP-6070)"
                aria-label="Track complaint by ID"
                className="w-48 pl-8 pr-3 py-1.5 text-xs font-mono bg-white border border-[#DED9CF] rounded-xl text-[#141413] placeholder:text-[#A8A29E] focus:outline-none focus:ring-2 focus:ring-[#D9480F]/25 focus:border-[#D9480F] transition-colors"
              />
            </form>
          )}

          <button
            type="button"
            onClick={onNewComplaint}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#D9480F] hover:bg-[#B83B0A] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:ring-offset-2"
          >
            <Plus className="w-4 h-4 shrink-0" />
            New Complaint
          </button>
        </div>
      )}
    </header>
  );
}

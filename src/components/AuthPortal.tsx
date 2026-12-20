import { useState } from 'react';
import {
  ArrowRight,
  Clock,
  Package,
  RefreshCw,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import heroStudio from '../assets/images/care_desk_hero_wide_1797753903852.jpg';
import trackingScene from '../assets/images/care_desk_tracking_scene_1797753904192.jpg';
import type { AuthUser } from '../shared/types.ts';
import { AuthModal } from './AuthModal.tsx';

interface AuthPortalProps {
  onUserSignedIn: (user: AuthUser) => void;
  onAdminSignedIn: (email: string) => void;
}

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Submit your issue once',
    body: 'Share your order number, seller name, and a short description via the form or AI Assistant. Every case receives a permanent CMP-XXXX tracking ID.',
  },
  {
    index: '02',
    title: 'Automatic department routing',
    body: 'Complaints are categorized across Delivery, Product Quality, Billing, Returns, and Seller Support with clear response targets.',
  },
  {
    index: '03',
    title: 'Verified status updates',
    body: 'Track every milestone in real time. Authorized Admin staff update statuses, add resolution notes, and notify you by email.',
  },
] as const;

const POLICY_HIGHLIGHTS = [
  {
    icon: RefreshCw,
    title: '14-day returns',
    detail: 'Damaged, defective, wrong, or incomplete orders qualify for free courier return pickup within 14 days of delivery.',
    meta: 'Keep original packaging',
  },
  {
    icon: Clock,
    title: 'Refund timelines',
    detail: 'After quality inspection, Cash on Delivery refunds reach Daraz Wallet in about 30 minutes, HBL in 5 working days, and cards in 10.',
    meta: 'Starts after QC approval',
  },
  {
    icon: ShieldCheck,
    title: 'Priority handling',
    detail: 'Standard cases receive a response within 2 working days. High-priority billing disputes and safety issues are escalated first.',
    meta: 'Critical cases: 4 working hours',
  },
] as const;

export function AuthPortal({ onUserSignedIn, onAdminSignedIn }: AuthPortalProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'user' | 'admin'>('user');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [sceneImgFailed, setSceneImgFailed] = useState(false);

  const openAuth = (tab: 'user' | 'admin' = 'user') => {
    setModalTab(tab);
    setModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#141413] flex flex-col">
      {/* Clean 3-Zone Top Navbar */}
      <header className="sticky top-0 z-40 h-[68px] bg-[#FAF9F7]/90 backdrop-blur-md border-b border-[#E8E5DF]">
        <div className="max-w-[1240px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#top"
            className="flex items-center gap-2.5 text-[#141413] whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] rounded-lg"
          >
            <span className="w-8 h-8 rounded-lg bg-[#D9480F] flex items-center justify-center shrink-0">
              <Package className="w-4 h-4 text-white" />
            </span>
            <span className="font-display text-[17px] font-semibold tracking-[-0.02em]">
              Daraz Care Desk
            </span>
          </a>

          {/* Zone 2: Concise Single-Line Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#57534E]"
          >
            <a
              href="#workflow"
              className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <a
              href="#policies"
              className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0"
            >
              Policies
            </a>
            <a
              href="#support"
              className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0"
            >
              Support
            </a>
          </nav>

          {/* Zone 3: Navbar Account Icon (opens Sign-In Form Modal) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => openAuth('user')}
              aria-label="Open sign in form"
              title="Sign in / Create account"
              className="w-10 h-10 rounded-full bg-white border border-[#DED9CF] text-[#141413] hover:border-[#D9480F] hover:text-[#D9480F] hover:bg-[#FFF7ED] flex items-center justify-center transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF9F7]"
            >
              <UserRound className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-[1240px] mx-auto px-5 sm:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Copy */}
            <div className="lg:col-span-5 flex flex-col justify-center space-y-7">
              <div className="space-y-4">
                <p className="text-xs font-medium text-[#D9480F] tracking-[0.02em]">
                  Daraz Pakistan Support Portal
                </p>
                <h1 className="font-display text-[clamp(2.25rem,4.1vw,3.5rem)] font-semibold tracking-[-0.035em] leading-[1.06] text-[#141413] text-balance">
                  Every order issue, resolved with clarity.
                </h1>
                <p className="text-[16px] text-[#57534E] leading-relaxed max-w-[44ch]">
                  Submit complaints in seconds, follow live progress with your tracking ID, and stay updated as our care team resolves your case.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => openAuth('user')}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-[#141413] hover:bg-[#2A2927] active:scale-[0.99] rounded-xl shadow-[0_10px_24px_-12px_rgba(20,20,19,0.55)] transition-all duration-150 whitespace-nowrap cursor-pointer"
                >
                  Open Care Portal
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <a
                  href="#workflow"
                  className="text-sm font-medium text-[#57534E] hover:text-[#141413] underline underline-offset-4 decoration-[#D6D2C9] hover:decoration-[#141413] transition-colors whitespace-nowrap"
                >
                  See how it works
                </a>
              </div>

              <div className="pt-4 border-t border-[#E8E5DF] grid grid-cols-3 gap-4 max-w-md">
                <div>
                  <p className="font-display text-lg font-semibold text-[#141413] tabular-nums">
                    24/7
                  </p>
                  <p className="text-xs text-[#66635D] mt-0.5">AI assistant</p>
                </div>
                <div>
                  <p className="font-display text-lg font-semibold text-[#141413] tabular-nums">
                    14 days
                  </p>
                  <p className="text-xs text-[#66635D] mt-0.5">Return window</p>
                </div>
                <div>
                  <p className="font-display text-lg font-semibold text-[#141413] tabular-nums">
                    7 teams
                  </p>
                  <p className="text-xs text-[#66635D] mt-0.5">Auto-routed</p>
                </div>
              </div>
            </div>

            {/* Right Full-Bleed Editorial Photo */}
            <div className="lg:col-span-7">
              <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] rounded-2xl overflow-hidden bg-[#EFECE6] ring-1 ring-[#141413]/8 shadow-[0_24px_60px_-28px_rgba(20,20,19,0.22)]">
                {!heroImgFailed ? (
                  <img
                    src={heroStudio}
                    alt="Customer care specialist organizing kraft and burnt-orange delivery boxes in a sunlit studio"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#FFF7ED] via-[#FAF9F7] to-[#EFECE6] text-[#66635D]">
                    <Package className="w-10 h-10 text-[#D9480F] mb-2" />
                    <span className="text-sm font-medium text-[#141413]">Daraz Care Desk</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* How It Works Editorial Split */}
        <section id="workflow" className="border-t border-[#E8E5DF] bg-white scroll-mt-20">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
            <div className="lg:col-span-5">
              <div className="w-full h-full min-h-[260px] lg:min-h-[400px] rounded-2xl overflow-hidden bg-[#EFECE6] ring-1 ring-[#141413]/8">
                {!sceneImgFailed ? (
                  <img
                    src={trackingScene}
                    alt="Minimalist concrete counter holding neatly wrapped delivery parcel with burnt-orange tape and smartphone"
                    referrerPolicy="no-referrer"
                    onError={() => setSceneImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#EFECE6] text-[#66635D]">
                    <Package className="w-8 h-8 text-[#D9480F]" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center">
              <h2 className="font-display text-2xl sm:text-[32px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#141413] text-balance">
                A calm, transparent workflow from report to resolution.
              </h2>
              <p className="text-[15px] text-[#57534E] mt-3 leading-relaxed max-w-xl">
                Customers keep full visibility into their case while support admins manage status changes and send direct notifications from one desk.
              </p>

              <div className="mt-8 divide-y divide-[#E8E5DF] border-t border-b border-[#E8E5DF]">
                {WORKFLOW_STEPS.map((step) => (
                  <div key={step.index} className="py-5 grid grid-cols-12 gap-4 items-baseline">
                    <span className="col-span-2 sm:col-span-1 font-mono text-xs font-medium text-[#D9480F] tabular-nums">
                      {step.index}
                    </span>
                    <div className="col-span-10 sm:col-span-11 space-y-1">
                      <h3 className="text-[15px] font-semibold text-[#141413]">{step.title}</h3>
                      <p className="text-sm text-[#57534E] leading-relaxed">{step.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          </div>
        </section>

        {/* Policies Summary Band */}
        <section id="policies" className="border-t border-[#E8E5DF] bg-[#F4F2EE]/70 scroll-mt-20">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-16 lg:py-20">
            <div className="max-w-xl mb-10">
              <h2 className="font-display text-2xl sm:text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
                Key return and service guidelines
              </h2>
              <p className="text-sm text-[#57534E] mt-2 leading-relaxed">
                Grounded in Daraz Pakistan complaint handling standards so you know what to expect before you submit.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {POLICY_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <article
                    key={item.title}
                    className="bg-white border border-[#E8E5DF] rounded-2xl p-6 flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-3">
                      <Icon className="w-5 h-5 text-[#D9480F]" />
                      <h3 className="font-display text-lg font-semibold tracking-[-0.015em] text-[#141413]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[#57534E] leading-relaxed">{item.detail}</p>
                    </div>
                    <p className="text-xs font-medium text-[#78746D] pt-3 border-t border-[#F0EDE8]">
                      {item.meta}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer */}
      <footer id="support" className="border-t border-[#E8E5DF] bg-white scroll-mt-20">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-10 space-y-2.5">
          <p className="font-display text-sm font-semibold text-[#141413]">Daraz Care Desk</p>
          <ul className="list-disc list-inside space-y-1 text-xs text-[#66635D]">
            <li>Helpline Mon–Sat, 10:00 AM – 6:00 PM</li>
            <li>+92 21-111-132729</li>
            <li>customer.pk@care.daraz.com</li>
          </ul>
        </div>
      </footer>

      <AuthModal
        open={modalOpen}
        initialTab={modalTab}
        onClose={() => setModalOpen(false)}
        onUserSignedIn={onUserSignedIn}
        onAdminSignedIn={onAdminSignedIn}
      />
    </div>
  );
}

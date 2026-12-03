import React from 'react';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

interface SkeletonBoxProps {
  className?: string;
}

/** A single animated shimmer rectangle. */
export const SkeletonBox: React.FC<SkeletonBoxProps> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`bg-slate-200 motion-safe:animate-pulse rounded ${className}`}
  />
);

interface SkeletonTextProps {
  className?: string;
  width?: string;
}

/** An animated text-line shimmer. */
export const SkeletonText: React.FC<SkeletonTextProps> = ({
  className = '',
  width = 'w-full',
}) => (
  <div
    aria-hidden="true"
    className={`bg-slate-200 motion-safe:animate-pulse rounded h-4 ${width} ${className}`}
  />
);

// ---------------------------------------------------------------------------
// Table primitives
// ---------------------------------------------------------------------------

interface TableRowSkeletonProps {
  cols: number;
  className?: string;
}

/** A full table row with `cols` shimmer cells. */
export const TableRowSkeleton: React.FC<TableRowSkeletonProps> = ({
  cols,
  className = '',
}) => (
  <tr className={className}>
    {Array.from({ length: cols }).map((_, i) => (
      <td key={i} className="px-4 py-3.5">
        <SkeletonBox
          className={`h-4 ${
            i === 0
              ? 'w-28'
              : i === cols - 1
              ? 'w-16 ml-auto'
              : i % 2 === 0
              ? 'w-24'
              : 'w-20'
          }`}
        />
      </td>
    ))}
  </tr>
);

interface TableSkeletonProps {
  cols: number;
  rows?: number;
  className?: string;
}

/**
 * A complete table skeleton: one header row followed by
 * `rows` data-row skeletons.
 */
export const TableSkeleton: React.FC<TableSkeletonProps> = ({
  cols,
  rows = 5,
  className = '',
}) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading table data..."
    className={`w-full overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm ${className}`}
  >
    <table className="w-full text-left text-sm whitespace-nowrap">
      <thead>
        <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
          {Array.from({ length: cols }).map((_, i) => (
            <th key={i} className="pb-3 pt-4 px-4">
              <SkeletonBox className="h-3 w-16" />
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, r) => (
          <TableRowSkeleton key={r} cols={cols} />
        ))}
      </tbody>
    </table>
  </div>
);

// ---------------------------------------------------------------------------
// Card skeletons
// ---------------------------------------------------------------------------

interface CardSkeletonProps {
  className?: string;
}

/**
 * Card-shaped skeleton matching generic cards.
 */
export const CardSkeleton: React.FC<CardSkeletonProps> = ({ className = '' }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading..."
    className={`bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col gap-3 ${className}`}
  >
    <div className="flex items-center justify-between">
      <SkeletonBox className="h-5 w-20 rounded-full" />
      <SkeletonBox className="h-5 w-12 rounded-full" />
    </div>
    <SkeletonBox className="h-4 w-3/4 rounded-lg mt-0.5" />
    <SkeletonBox className="h-3 w-full" />
    <SkeletonBox className="h-3 w-5/6" />
    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
      <SkeletonBox className="h-3 w-24" />
      <SkeletonBox className="h-7 w-20 rounded-xl" />
    </div>
  </div>
);

/**
 * Mimics the real StatCard layout:
 * label (xs uppercase) | icon placeholder, tinted center box + bottom action button
 */
export const StatCardSkeleton: React.FC<{ showAction?: boolean }> = ({ showAction = false }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading metric..."
    className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between"
  >
    <div>
      <div className="flex items-center justify-between gap-1.5">
        <SkeletonBox className="h-2.5 w-20" />
        <SkeletonBox className="h-7 w-7 rounded-lg" />
      </div>
      <div className="mt-2 px-2 py-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col items-center">
        <SkeletonBox className="h-6 w-20 rounded-lg" />
        <SkeletonBox className="h-2.5 w-24 mt-1.5" />
      </div>
    </div>
    {showAction && <SkeletonBox className="mt-2 h-7 w-full rounded-lg" />}
  </div>
);

/**
 * Mimics room card in RoomsView.tsx (with bed matrix placeholders).
 */
export const RoomCardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading room..."
    className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col justify-between"
  >
    <div>
      <div className="flex items-start justify-between pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <SkeletonBox className="h-5 w-24 rounded-lg" />
            <SkeletonBox className="h-4 w-14 rounded-full" />
          </div>
          <div className="flex items-center gap-2 mt-2">
            <SkeletonBox className="h-3 w-16" />
            <SkeletonBox className="h-3 w-20" />
          </div>
        </div>
        <SkeletonBox className="h-5 w-16 rounded-full" />
      </div>

      {/* Beds visual layout 2x2 grid */}
      <div className="grid grid-cols-2 gap-2 my-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="p-2.5 rounded-xl border border-slate-100 bg-slate-50 min-h-[60px] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <SkeletonBox className="h-2.5 w-12" />
              <SkeletonBox className="h-3.5 w-3.5 rounded-full" />
            </div>
            <SkeletonBox className="h-3 w-20 mt-1" />
          </div>
        ))}
      </div>
    </div>

    <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
      <SkeletonBox className="h-3.5 w-24" />
      <div className="flex items-center gap-2">
        <SkeletonBox className="h-7 w-24 rounded-xl" />
        <SkeletonBox className="h-7 w-7 rounded-lg" />
      </div>
    </div>
  </div>
);

/** List of room card skeletons (mobile single-column). */
export const RoomsGridSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading rooms and bed status..."
    className="grid grid-cols-1 gap-3.5"
  >
    {Array.from({ length: 4 }).map((_, i) => (
      <RoomCardSkeleton key={i} />
    ))}
  </div>
);

/**
 * Notice card skeleton matching NoticesView.tsx.
 */
export const NoticeCardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading announcement..."
    className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-2.5"
  >
    <div className="flex items-start justify-between gap-2.5">
      <div className="flex items-center gap-2">
        <SkeletonBox className="w-4 h-4 rounded-md" />
        <SkeletonBox className="h-4 w-40 rounded-lg" />
      </div>
      <SkeletonBox className="h-5 w-16 rounded-md" />
    </div>
    <SkeletonBox className="h-3 w-full" />
    <SkeletonBox className="h-3 w-4/5" />
    <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
      <SkeletonBox className="w-3.5 h-3.5 rounded" />
      <SkeletonBox className="h-3 w-28" />
    </div>
  </div>
);

/**
 * Complaint card skeleton matching ComplaintsView.tsx.
 */
export const ComplaintCardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading maintenance request..."
    className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-3"
  >
    <div className="flex items-start justify-between gap-2.5">
      <div className="space-y-1.5 flex-1">
        <SkeletonBox className="h-4 w-16 rounded-md" />
        <SkeletonBox className="h-4 w-48 rounded-lg" />
        <SkeletonBox className="h-3 w-52" />
      </div>
      <SkeletonBox className="h-5 w-20 rounded-full" />
    </div>
    <div className="p-3 rounded-xl bg-slate-50 space-y-1.5">
      <SkeletonBox className="h-3 w-full" />
      <SkeletonBox className="h-3 w-3/4" />
    </div>
    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
      <SkeletonBox className="h-3 w-24" />
      <div className="flex items-center gap-2">
        <SkeletonBox className="h-3 w-20" />
        <SkeletonBox className="h-7 w-[126px] rounded-xl" />
      </div>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Page-level skeletons
// ---------------------------------------------------------------------------

/** Full dashboard page skeleton (mobile-only layout). */
export const DashboardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading property dashboard..."
    className="space-y-4"
  >
    {/* Compact Banner Skeleton */}
    <div className="bg-gradient-to-r from-brand-900 via-brand-800 to-slate-900 rounded-2xl px-3.5 py-3 text-white shadow-xl flex items-center justify-between gap-2">
      <div className="h-4 w-32 rounded-lg bg-brand-700/60 motion-safe:animate-pulse" />
      <div className="flex items-center gap-1.5">
        <div className="h-7 w-24 rounded-lg bg-brand-600/70 motion-safe:animate-pulse" />
        <div className="h-7 w-20 rounded-lg bg-slate-800/80 motion-safe:animate-pulse" />
      </div>
    </div>

    {/* Metric Cards Skeleton (2-column compact grid with matching action buttons) */}
    <div className="grid grid-cols-2 gap-2.5">
      {Array.from({ length: 4 }).map((_, i) => (
        <StatCardSkeleton key={i} showAction />
      ))}
    </div>

    {/* Collection & Progress Skeleton */}
    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
      <div className="flex justify-between items-center">
        <div className="space-y-1.5">
          <SkeletonBox className="h-4 w-44" />
          <SkeletonBox className="h-3 w-32" />
        </div>
        <SkeletonBox className="h-7 w-16 rounded-lg" />
      </div>
      <SkeletonBox className="h-3 w-full rounded-full" />
      <div className="grid grid-cols-3 gap-2 pt-1">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="p-2.5 rounded-xl bg-slate-50 space-y-1.5 flex flex-col items-center">
            <SkeletonBox className="h-2.5 w-14" />
            <SkeletonBox className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>

    {/* Check-in Requests & Publish Notice 2-Col Skeleton */}
    <div className="grid grid-cols-2 gap-2.5">
      <StatCardSkeleton showAction />
      <StatCardSkeleton showAction />
    </div>
  </div>
);

/**
 * TenantPortal skeleton (mobile-only layout).
 */
export const TenantPortalSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading your personal tenant portal..."
    className="max-w-lg mx-auto space-y-4 pb-12"
  >
    {/* Banner */}
    <div className="bg-gradient-to-r from-brand-900 via-brand-800 to-slate-900 rounded-3xl p-4 text-white shadow-xl space-y-3">
      <div className="h-4 w-32 rounded-full bg-brand-700/60 motion-safe:animate-pulse" />
      <div className="h-6 w-44 rounded-xl bg-brand-700/40 motion-safe:animate-pulse" />
      <div className="h-3.5 w-60 rounded bg-brand-700/20 motion-safe:animate-pulse" />
    </div>

    {/* 3 Overview Cards */}
    <div className="grid grid-cols-1 gap-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>

    {/* Roommates Card Skeleton */}
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
      <SkeletonBox className="h-4 w-40" />
      <div className="grid grid-cols-1 gap-2.5">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
            <SkeletonBox className="h-4 w-28" />
            <SkeletonBox className="h-3 w-32" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

/**
 * SuperAdmin skeleton (mobile-only layout).
 */
export const SuperAdminSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading platform administrator dashboard..."
    className="max-w-lg mx-auto space-y-4 pb-12"
  >
    {/* Header Banner */}
    <div className="bg-gradient-to-r from-purple-950 via-purple-900 to-slate-900 rounded-3xl p-4 text-white shadow-xl space-y-3">
      <div className="h-4 w-32 rounded-full bg-purple-800/60 motion-safe:animate-pulse" />
      <div className="h-6 w-52 rounded-xl bg-purple-800/40 motion-safe:animate-pulse" />
      <div className="h-9 w-40 rounded-xl bg-purple-500/30 motion-safe:animate-pulse" />
    </div>

    {/* Platform Metric Cards */}
    <div className="grid grid-cols-2 gap-2.5">
      {Array.from({ length: 4 }).map((_, i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>

    {/* Properties Cards Skeleton */}
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
      <SkeletonBox className="h-4 w-36" />
      {Array.from({ length: 3 }).map((_, i) => (
        <CardSkeleton key={i} className="p-3.5" />
      ))}
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Spinners
// ---------------------------------------------------------------------------

interface InlineSpinnerProps {
  className?: string;
  size?: number;
}

/** Tiny spin-only SVG, no label. */
export const InlineSpinner: React.FC<InlineSpinnerProps> = ({
  className = '',
  size = 16,
}) => (
  <svg
    aria-hidden="true"
    focusable="false"
    className={`motion-safe:animate-spin text-current shrink-0 ${className}`}
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    width={size}
    height={size}
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
    />
  </svg>
);

interface ButtonSpinnerProps {
  label: string;
  className?: string;
  spinnerSize?: number;
}

/** Inline spinner + text label, suitable for loading button states. */
export const ButtonSpinner: React.FC<ButtonSpinnerProps> = ({
  label,
  className = '',
  spinnerSize = 16,
}) => (
  <span
    role="status"
    aria-busy="true"
    aria-label={label}
    className={`inline-flex items-center justify-center gap-2 ${className}`}
  >
    <InlineSpinner size={spinnerSize} />
    <span>{label}</span>
  </span>
);

// ---------------------------------------------------------------------------
// App init / splash skeleton
// ---------------------------------------------------------------------------

/**
 * Full-screen splash skeleton shown while the session is being restored.
 * Dark background (`bg-slate-900`) matching the real app init screen.
 */
export const AppInitSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Initializing StayDesk..."
    className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white px-4"
  >
    <div
      aria-hidden="true"
      className="w-12 h-12 rounded-2xl bg-brand-600/90 flex items-center justify-center font-black text-2xl mb-4 shadow-xl motion-safe:animate-pulse"
    >
      S
    </div>
    <div className="flex items-center gap-2 text-slate-300 font-bold text-sm">
      <InlineSpinner size={16} className="text-brand-400" />
      <span>Initializing StayDesk...</span>
    </div>
    <div className="flex flex-col gap-2.5 w-full max-w-xs mt-8">
      <div className="h-2 rounded bg-slate-800 motion-safe:animate-pulse w-full" />
      <div className="h-2 rounded bg-slate-800 motion-safe:animate-pulse w-4/5 mx-auto" />
      <div className="h-2 rounded bg-slate-800 motion-safe:animate-pulse w-3/5 mx-auto" />
    </div>
  </div>
);

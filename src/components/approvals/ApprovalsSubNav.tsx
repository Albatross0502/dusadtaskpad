import type { UserRole } from '../../types/domain';
import type { ApprovalCounts, ApprovalRouteId } from '../../utils/approvals';

interface ApprovalsSubNavProps {
  activeRouteId: ApprovalRouteId;
  counts: ApprovalCounts;
  currentRole: UserRole;
  onNavigate: (routeId: ApprovalRouteId) => void;
}

export function ApprovalsSubNav({
  activeRouteId,
  counts,
  currentRole,
  onNavigate,
}: ApprovalsSubNavProps) {
  const canSeePending = currentRole !== 'employee';

  const tabs: { id: ApprovalRouteId; label: string; count: number; visible: boolean }[] = [
    { id: 'approvals-my-reviews', label: 'My Reviews', count: counts.myReviews, visible: true },
    { id: 'approvals-pending', label: 'Pending Approvals', count: counts.pending, visible: canSeePending },
    { id: 'approvals-returned', label: 'Returned', count: counts.returned, visible: true },
    { id: 'approvals-approved', label: 'Approved', count: counts.approved, visible: true },
    { id: 'approvals-rejected', label: 'Rejected / Incomplete', count: counts.rejected, visible: true },
    { id: 'approvals-history', label: 'Approval History', count: counts.history, visible: true },
  ];

  return (
    <div
      role="tablist"
      aria-label="Approval queues"
      className="flex flex-wrap items-center gap-1.5 border-b border-charcoal-200 pb-3"
    >
      {tabs
        .filter((t) => t.visible)
        .map((tab) => {
          const active = activeRouteId === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onNavigate(tab.id)}
              className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                active
                  ? 'border-brand-green bg-brand-green-soft text-brand-green-text'
                  : 'border-charcoal-200 bg-white text-charcoal-600 hover:bg-charcoal-50 hover:text-charcoal-900'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`tabular-nums ${
                  active ? 'text-brand-green-text/80' : 'text-charcoal-400'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
    </div>
  );
}

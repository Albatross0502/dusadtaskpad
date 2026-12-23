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
    { id: 'approvals-rejected', label: 'Closed But Incomplete', count: counts.rejected, visible: true },
    { id: 'approvals-history', label: 'Approval History', count: counts.history, visible: true },
  ];

  return (
    <div
      role="tablist"
      aria-label="Approval queues"
      className="flex flex-wrap items-center gap-1.5 border-b border-sage-300 pb-3"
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
                  ? 'border-brand-green bg-dusad-green-100 text-dusad-green-700'
                  : 'border-sage-500/80 bg-white text-sage-800 hover:bg-sage-100 hover:text-sage-900'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`tabular-nums ${
                  active ? 'font-semibold text-dusad-green-700/85' : 'text-sage-700'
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

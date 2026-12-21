export interface DashboardAnalyticsResponse {
  activeSessionId: string | null;
  activeSessionName: string | null;
  feeTrend: {
    date: string;
    label: string;
    cash: number;
    digital: number;
    total: number;
  }[];
  feeRecovery: {
    totalBilled: number;
    totalCollected: number;
    totalPending: number;
    recoveryPct: number;
  };
  attendanceTrend: {
    date: string;
    label: string;
    pct: number | null;
    present: number;
    marked: number;
  }[];
}

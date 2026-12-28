
export interface Person {
  id: string;
  name: string;
  totalPaid: number; // Changed from hasPaid boolean to cumulative amount
  lastPaymentDate?: string;
  note?: string;
  satisfaction?: string;
  hasLeft?: boolean; // True if the person left the fund but their payments are preserved
  joinedAt?: string; // ISO date when the person was added to the fund
  startingOffset?: number; // Baseline max contribution at join time so past debts don't apply
  // Legacy support for migration (optional)
  hasPaid?: boolean;
  datePaid?: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  date: string;
}

export interface Stats {
  totalCollected: number;
  totalSpent: number;
  totalDebt: number;
  remainingBalance: number;
  totalPeople: number;
  contributorsCount: number; // People who paid at least something
  zeroContributionCount: number; // People who paid nothing
  monthlyDue?: number;
}
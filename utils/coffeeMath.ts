import { Person } from '../types';

export const isSameMonthYear = (dateStr?: string, refDate: Date = new Date()): boolean => {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return false;
  return date.getMonth() === refDate.getMonth() && date.getFullYear() === refDate.getFullYear();
};

const toFiniteNumber = (value: unknown): number => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

export const getEffectiveContribution = (person: Person): number => {
  return toFiniteNumber(person.totalPaid) + toFiniteNumber(person.startingOffset);
};

export const getMaxEffectiveContribution = (people: Person[]): number => {
  const activePeople = people.filter((p) => !p.hasLeft);
  if (activePeople.length === 0) return 0;
  return Math.max(0, ...activePeople.map(getEffectiveContribution));
};

export const getPersonDebt = (person: Person, maxEffectiveContribution: number): number => {
  return Math.max(0, maxEffectiveContribution - getEffectiveContribution(person));
};

export const isPersonMikrop = (
  person: Person,
  maxEffectiveContribution: number,
  refDate: Date = new Date()
): boolean => {
  const debt = getPersonDebt(person, maxEffectiveContribution);
  const paidThisMonth = isSameMonthYear(person.lastPaymentDate, refDate);
  const joinedThisMonth = isSameMonthYear(person.joinedAt, refDate);
  return debt > 0 || (!paidThisMonth && !joinedThisMonth);
};

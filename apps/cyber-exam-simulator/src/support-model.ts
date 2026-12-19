import { supportCategories, supportPriorities, supportStatuses } from '../shared/support-options.mjs';

export type SupportStatus = keyof typeof supportStatuses;

export interface TicketSummary {
  id: string;
  reference: string;
  subject: string;
  category: keyof typeof supportCategories;
  priority: keyof typeof supportPriorities;
  status: SupportStatus;
  updatedAt: string;
}

export interface TicketContext {
  type: 'exam' | 'readiness';
  id: string;
  track: string;
  date: string;
  score?: number;
  count?: number;
  question?: string;
  questionNumber?: number;
}

export interface Ticket extends TicketSummary {
  description: string;
  createdAt: string;
  context: TicketContext | null;
  events: (
    { id: string; actorRole: 'learner' | 'staff'; createdAt: string } &
    ({ kind: 'reply'; message: string } | { kind: 'status'; status: SupportStatus })
  )[];
}

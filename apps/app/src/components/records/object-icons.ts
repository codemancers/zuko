import { Boxes, Building2, CheckSquare, Contact, Handshake, Target, UserSearch, type LucideIcon } from 'lucide-react';

export const OBJECT_ICONS: Record<string, LucideIcon> = {
  contact: Contact,
  company: Building2,
  deal: Handshake,
  prospect: UserSearch,
  lead: Target,
  task: CheckSquare,
};

export const getObjectIcon = (name: string): LucideIcon => OBJECT_ICONS[name] ?? Boxes;

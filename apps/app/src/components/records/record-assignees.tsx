'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Plus, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Option } from '@/components/records/pick-cell';
import { api } from '@/lib/api';
import { ASSIGNMENT_ROLES, ROLE_LABELS, type AssignmentRole, type AssignmentSummary } from '@/lib/records';

interface Assignment {
  id: string;
  user_id: string;
  name: string | null;
  role: AssignmentRole;
}

/**
 * Who is working on a record, each with a role. Being assigned opens the record to them.
 */
/** Sizes in a popover: one tight row per person, the role and the remove button in fixed columns. */
const COMPACT_SELECT = 'h-7 w-28 shrink-0 px-2 text-xs md:text-xs';

export function RecordAssignees({
  object,
  recordId,
  members,
  onChanged,
  rowLabel = '',
  compact = false,
}: {
  /** In a popover: no description, a small heading and no outer margin. */
  compact?: boolean;
  object: string;
  recordId: string;
  /** Everyone who can be assigned. */
  members: Option[];
  onChanged: () => void;
  rowLabel?: string;
}) {
  const client = useQueryClient();
  const base = `/api/v1/objects/${object}/records/${recordId}/assignments`;
  const key = ['record-assignments', object, recordId];
  const [role, setRole] = useState<AssignmentRole>('ASSIGNEE');
  const list = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<{ results: Assignment[] }>(base, { signal }),
  });
  const done = () => {
    void client.invalidateQueries({ queryKey: key });
    onChanged();
  };
  const assign = useMutation({
    mutationFn: (input: { userId: string; role: AssignmentRole }) =>
      api(base, { method: 'POST', json: { user_id: input.userId, role: input.role } }),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api(`${base}/${userId}`, { method: 'DELETE' }),
    onSuccess: done,
  });
  const assigned = list.data?.results ?? [];
  const taken = new Set(assigned.map((a) => a.user_id));
  const available = members.filter((m) => !taken.has(m.value));
  const problem = assign.error ?? remove.error ?? list.error;
  const busy = assign.isPending || remove.isPending;

  return (
    <section aria-labelledby="assignees-heading" className={compact ? 'space-y-2' : 'mt-6 space-y-3'}>
      <div>
        <h3
          id="assignees-heading"
          className={compact ? 'text-xs font-medium text-muted-foreground' : 'text-sm font-medium'}
        >
          {compact ? `Assigned to ${rowLabel}` : 'Assigned'}
        </h3>
        {!compact && (
          <p className="text-xs text-muted-foreground">
            Who is working on this. Being assigned lets them open it.
          </p>
        )}
      </div>
      {problem && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertDescription>{problem.message}</AlertDescription>
        </Alert>
      )}
      {list.isPending ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : assigned.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nobody is assigned yet.</p>
      ) : (
        <ul aria-label="Assigned members" className={compact ? 'space-y-1.5' : 'divide-y rounded-lg border'}>
          {assigned.map((a) => {
            const name = a.name ?? a.user_id;
            return (
              <li key={a.id} className={compact ? 'flex items-center gap-2' : 'flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2'}>
                <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
                <NativeSelect
                  aria-label={`Role of ${name}`}
                  className={compact ? COMPACT_SELECT : 'w-36'}
                  value={a.role}
                  disabled={busy}
                  onChange={(event) => assign.mutate({ userId: a.user_id, role: event.target.value as AssignmentRole })}
                >
                  {ASSIGNMENT_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </NativeSelect>
                <Button
                  type="button"
                  variant="ghost"
                  size={compact ? 'icon-xs' : 'icon-sm'}
                  aria-label={`Remove ${name}`}
                  disabled={busy}
                  onClick={() => remove.mutate(a.user_id)}
                >
                  <X aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {list.isSuccess && available.length === 0 && (
        <p className="text-xs text-muted-foreground">Everyone is assigned.</p>
      )}
      {available.length > 0 && (
        <div className="flex gap-2">
          <NativeSelect
            aria-label="Assign a member"
            className={compact ? 'h-7 text-xs md:text-xs' : undefined}
            value=""
            disabled={busy}
            onChange={(event) => event.target.value && assign.mutate({ userId: event.target.value, role })}
          >
            <option value="">Assign a member…</option>
            {available.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Role for the new assignee"
            className={compact ? `${COMPACT_SELECT}${assigned.length > 0 ? ' mr-8' : ''}` : 'w-36 shrink-0'}
            value={role}
            onChange={(event) => setRole(event.target.value as AssignmentRole)}
          >
            {ASSIGNMENT_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
    </section>
  );
}

/**
 * Who is on a record, in a sheet cell: names, with the role in the tooltip. The + opens the same
 * editor the drawer has, so people are added, given a role or taken off without leaving the sheet.
 */
export function AssigneesCell({
  assignments,
  object,
  recordId,
  members,
  onChanged,
  rowLabel,
}: {
  assignments: AssignmentSummary[];
  object: string;
  recordId: string;
  members: Option[];
  onChanged: () => void;
  rowLabel: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Assigned to ${rowLabel}`}
          className="flex h-8 w-full items-center gap-1 overflow-hidden px-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Plus data-slot="link-add" className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
            {assignments.map((a) => (
              <Badge key={a.user_id} variant="secondary" className="shrink-0 gap-1" title={ROLE_LABELS[a.role]}>
                {a.name ?? a.user_id}
              </Badge>
            ))}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80">
        <RecordAssignees object={object} recordId={recordId} members={members} onChanged={onChanged} rowLabel={rowLabel} compact />
      </PopoverContent>
    </Popover>
  );
}

'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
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
export function RecordAssignees({
  object,
  recordId,
  members,
  onChanged,
}: {
  object: string;
  recordId: string;
  /** Everyone who can be assigned. */
  members: Option[];
  onChanged: () => void;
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
    <section aria-labelledby="assignees-heading" className="mt-6 space-y-3">
      <div>
        <h3 id="assignees-heading" className="text-sm font-medium">
          Assigned
        </h3>
        <p className="text-xs text-muted-foreground">
          Who is working on this. Being assigned lets them open it.
        </p>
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
        <p className="text-sm text-muted-foreground">Nobody is assigned yet.</p>
      ) : (
        <ul aria-label="Assigned members" className="divide-y rounded-lg border">
          {assigned.map((a) => {
            const name = a.name ?? a.user_id;
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
                <NativeSelect
                  aria-label={`Role of ${name}`}
                  className="w-36"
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
                  size="icon-sm"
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
      {available.length > 0 && (
        <div className="flex gap-2">
          <NativeSelect
            aria-label="Role for the new assignee"
            className="w-36 shrink-0"
            value={role}
            onChange={(event) => setRole(event.target.value as AssignmentRole)}
          >
            {ASSIGNMENT_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Assign a member"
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
        </div>
      )}
    </section>
  );
}

/** Who is on a record, in a sheet cell: names, with the role in the tooltip. Edited in the drawer. */
export function AssigneesCell({ assignments, onOpen, rowLabel }: { assignments: AssignmentSummary[]; onOpen: () => void; rowLabel: string }) {
  return (
    <button
      type="button"
      aria-label={`Assigned to ${rowLabel}`}
      onClick={onOpen}
      className="flex h-8 w-full items-center gap-1 overflow-hidden px-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {assignments.length === 0 ? (
        <span className="text-muted-foreground/60">—</span>
      ) : (
        assignments.map((a) => (
          <Badge key={a.user_id} variant="secondary" className="shrink-0 gap-1" title={ROLE_LABELS[a.role]}>
            {a.name ?? a.user_id}
          </Badge>
        ))
      )}
    </button>
  );
}

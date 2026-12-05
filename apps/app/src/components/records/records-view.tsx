'use client';

import {
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createColumnHelper,
  type ColumnFiltersState,
  type SortingState,
  type Updater,
} from '@tanstack/react-table';
import { AlertCircle, LoaderCircle, Plus, RefreshCw } from 'lucide-react';
import { AddFieldDrawer } from '@/components/records/add-field-drawer';
import { FieldSettingsDrawer } from '@/components/records/fields-drawer';
import {
  textFilter,
  valuesFilter,
  useCellStatus,
  useRowChanges,
  useRowDrawer,
  useSheet,
  useSheetCellEditing,
  type SheetColumnDef,
  type SheetFeatures,
} from '@codemancers/sheets';
import { SheetEditableTextCell, SheetPrimaryCell, SheetTextCell } from '@codemancers/sheets/ui';
import { FilterChips } from '@/components/records/filters';
import { RecordForm } from '@/components/records/record-form';
import { VirtualSheet } from '@/components/records/virtual-sheet';
import { LinkCell } from '@/components/records/link-cell';
import { PickCell, type Option } from '@/components/records/pick-cell';
import { ChoiceCell, choicesHeld } from '@/components/records/choice-cell';
import { ChoiceFilterControl } from '@/components/records/choice-filter';
import { PeopleFilterControl } from '@/components/records/people-filter';
import {
  DateFilterControl,
  FileFilterControl,
  NumberFilterControl,
  TextFilterControl,
  type FilterControlProps,
} from '@/components/records/range-filter';
import { UsersCell } from '@/components/records/users-cell';
import { RecordTimeline } from '@/components/records/record-timeline';
import { RecordLinks } from '@/components/records/record-links';
import { AssigneesCell, RecordAssignees } from '@/components/records/record-assignees';
import { FileCell } from '@/components/records/file-cell';
import { RecordFiles } from '@/components/records/record-files';
import { ENRICHABLE_OBJECTS, RecordEnrichment } from '@/components/records/record-enrichment';
import { filesOf } from '@/lib/files';
import { useSheetLayout } from '@/lib/use-sheet-layout';
import { ResetLayoutButton } from '@/components/sheet-layout-reset';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import {
  columnsFor,
  emptyValues,
  encodeFilter,
  formatValue,
  linkIds,
  memberIds,
  parseFilters,
  propertiesFromValues,
  recordLabel,
  sameLinks,
  scopeBody,
  searchBody,
  type RecordScope,
  valuesFromRecord,
  PEOPLE_FILTERS,
  REVERSE_PREFIX,
  filterFieldsOf,
  type ColumnFilter,
  type FieldDef,
  type FormValues,
  type Linked,
  type Links,
  type ObjectDef,
  type RecordRow,
  type RecordsPage,
  type Sort,
} from '@/lib/records';
import {
  headerFilterKind,
  headerValue,
  optionsOf,
  toHeaderFilters,
  mergeHeaderFilters,
  type FieldFacets,
  type FacetEntry,
} from '@/lib/header-filters';
import { SAMPLE_RECORDS, type Sample } from '@/lib/sample-data';

// The API serves at most 100 rows a request, so a list is fetched a page at a time, as the person
// scrolls towards the end of the rows already held. The sheet only draws the rows on screen.
const FETCH_SIZE = 100;
/** Like a spreadsheet, rows stay in the order they were added (a new one lands at the bottom) until a column is sorted. */
const ENTRY_ORDER: Sort = { field: 'created_at', direction: 'asc' };
const NO_ROWS: RecordRow[] = [];
/** What a list asks for besides the records: who they are linked to and who is assigned. */
const INCLUDES = ['associations', 'assignments'];

const NO_PEOPLE: { members: Option[]; teams: Option[] } = { members: [], teams: [] };
// The row being typed into when adding: it is not a record yet.
const NO_COLUMN_FILTERS: ColumnFiltersState = [];
/** Columns that are controls, not data: never hidden, pinned or sized, so a layout never holds them. */
const FIXED_COLUMNS = ['add_field'] as const;
/** Columns every record has that start out hidden, for whoever wants to see who made it and when. */
const HIDDEN_BY_DEFAULT = [
  'record_created_by',
  'record_updated_by',
  'created_at',
  'updated_at',
] as const;
const col = createColumnHelper<SheetFeatures, RecordRow>();

type Definition = { object: string; def?: ObjectDef; problem?: string };
type Loaded = { query: string; rows?: RecordRow[]; total?: number; problem?: string };
/** One page of a list, as the infinite query holds it. */
type Page = { query: string; rows: RecordRow[]; total: number; hasNext: boolean };
type Pages = InfiniteData<Page, number>;

/** Change the rows held, wherever they are in the pages (the sheet holds the pages, not a list). */
const mapRows = (data: Pages | undefined, change: (rows: RecordRow[]) => RecordRow[]) =>
  data
    ? { ...data, pages: data.pages.map((page) => ({ ...page, rows: change(page.rows) })) }
    : data;

/** What a cell edits in place: every kind of field that is not read-only. */
const inPlace = (field: FieldDef) =>
  !field.read_only &&
  ['TEXT', 'EMAIL', 'NUMBER', 'ENUM', 'TIMESTAMP', 'BOOLEAN', 'USER', 'FILE'].includes(field.type);

/** The properties for an in-place edit: a blank clears the value, a number is sent as one. */
function propertiesFromChanges(fields: FieldDef[], changes: Record<string, unknown>) {
  const properties: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(changes)) {
    const text = String(value ?? '').trim();
    const field = fields.find((f) => f.name === name);
    if (field?.type === 'BOOLEAN') {
      properties[name] = value === true || value === 'true';
      continue;
    }
    if (Array.isArray(value)) {
      properties[name] = value.length > 0 ? value : null; // several members; none clears the field
      continue;
    }
    properties[name] = text === '' ? null : field?.type === 'NUMBER' ? Number(text) : text;
  }
  return properties;
}

/** An in-place edit as the update request: field values under `properties`, owner and team beside them. */
function bodyFromChanges(fields: FieldDef[], changes: Record<string, unknown>) {
  const { record_owner: owner, record_team: team, ...values } = changes;
  return {
    ...(Object.keys(values).length > 0
      ? { properties: propertiesFromChanges(fields, values) }
      : {}),
    ...(owner !== undefined ? { owner_id: owner === '' ? null : owner } : {}),
    ...(team !== undefined ? { team_id: team === '' ? null : team } : {}),
  };
}

/**
 * A date field edited in place, with the browser's own date picker. Typing a date passes through
 * incomplete states that the browser reports as empty; those are not a request to clear the
 * value, so only a deliberately emptied input saves a clear. What is being typed is kept here
 * until the input loses focus, so it is not rewritten under the cursor.
 */
function DateCell({ field, value }: { field: FieldDef; value: string }) {
  const cell = useSheetCellEditing();
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? String(cell.stagedValue ?? cell.refusedValue ?? value);
  return (
    <div className="flex h-8 items-center px-2">
      <input
        type="date"
        aria-label={field.label}
        value={shown}
        onChange={(event) => {
          const next = event.target.value;
          setTyped(next);
          if (next === '' && event.target.validity.badInput) return; // half-typed, not cleared
          void cell.stage(next);
        }}
        onBlur={() => setTyped(null)}
        className="h-6 w-full rounded-md bg-transparent px-1 text-sm outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </div>
  );
}

/** A yes/no field edited in place. */
function CheckCell({ field, value }: { field: FieldDef; value: boolean }) {
  const cell = useSheetCellEditing();
  const shown = typeof cell.stagedValue === 'boolean' ? cell.stagedValue : value;
  return (
    <div className="flex h-8 items-center px-3">
      <input
        type="checkbox"
        aria-label={field.label}
        checked={shown}
        onChange={(event) => void cell.stage(event.target.checked)}
        className="size-4 cursor-pointer accent-primary"
      />
    </div>
  );
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong';

const widthOf = (field: FieldDef) =>
  ({
    TEXT: 200,
    EMAIL: 260,
    NUMBER: 130,
    BOOLEAN: 100,
    TIMESTAMP: 150,
    ENUM: 160,
    LINK: 240,
    USER: 200,
    FILE: 240,
  })[field.type] ?? 180;

/** Read definitions provisioned by the organization's setup workflow. */
async function loadDefinition(
  object: string,
  signal?: AbortSignal,
): Promise<{ def?: ObjectDef; problem?: string }> {
  try {
    return { def: await api<ObjectDef>(`/api/v1/objects/${object}`, { signal }) };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { problem: messageOf(error) };
  }
}

/** One page of the records that match. */
async function fetchPage(
  def: ObjectDef,
  page: number,
  search: string,
  sort: Sort | null,
  filters: ColumnFilter[],
  scope: RecordScope | undefined,
  userId: string | undefined,
  signal?: AbortSignal,
): Promise<{ rows: RecordRow[]; total: number; hasNext: boolean }> {
  const base = `/api/v1/objects/${def.name}/records`;
  const order = sort ?? ENTRY_ORDER;
  const result =
    search || filters.length > 0 || scope
      ? await api<RecordsPage>(`${base}/filter`, {
          method: 'POST',
          signal,
          json: {
            ...scopeBody(
              searchBody(filterFieldsOf(def), search, page, FETCH_SIZE, order, filters),
              scope,
              userId,
            ),
            include: INCLUDES,
          },
        })
      : await api<RecordsPage>(
          `${base}?${new URLSearchParams({
            page: String(page),
            page_size: String(FETCH_SIZE),
            include: INCLUDES.join(','),
            sort: `${order.field},${order.direction}`,
          })}`,
          { signal },
        );
  return {
    rows: result.results,
    total: result.metadata.total_elements,
    hasNext: result.metadata.has_next,
  };
}

/**
 * Contacts, companies, deals or any other object: one sheet holding every record, with search
 * and server-side sorting, and a side drawer to add, edit or delete one. There is no paging control:
 * like a spreadsheet, you scroll, and the next rows are fetched as you near the end.
 *
 * The URL is the source of truth for everything a person could want to share, bookmark or
 * come back to: `?q=` (search), `?sort=&order=`, `?open=<id>` (the record in the
 * drawer) and `?new=1` (the add drawer). Changing any of them rewrites the URL, and loading
 * a URL restores them.
 */
type FacetMeta = {
  headerFacets: Record<string, Map<unknown, number>>;
  /** Asked for when a column's filter panel opens, so its values are fetched only then. */
  wantFacets: (columnId: string) => void;
};
const getHeaderFacets = (table: { options: { meta?: unknown } }, columnId: string) => () => {
  const meta = table.options.meta as FacetMeta;
  meta.wantFacets(columnId);
  return meta.headerFacets[columnId] ?? new Map<unknown, number>();
};

export function RecordsView({
  object,
  showTitle = true,
  assignedView = false,
}: {
  object: string;
  /** False when the page already shows the title (a section's tab bar does). */
  showTitle?: boolean;
  /** Offer "Collaborating" next to All and My: the records you are assigned to, in any role. */
  assignedView?: boolean;
}) {
  const userId = useSession().data?.user.id;
  const client = useQueryClient();
  const editingWithTab = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [reload, setReload] = useState(0);
  const [schemaReload, setSchemaReload] = useState(0);
  const definitionQuery = useQuery({
    queryKey: ['object-definition', object, schemaReload],
    queryFn: async ({ signal }) => ({ object, ...(await loadDefinition(object, signal)) }),
    placeholderData: keepPreviousData,
  });
  const definition: Definition | null = definitionQuery.data ?? null;
  const permissionQuery = useQuery({
    queryKey: ['permissions'],
    queryFn: ({ signal }) => api<{ can_manage_objects: boolean }>('/api/v1/me', { signal }),
  });
  const canManage = permissionQuery.data?.can_manage_objects === true;
  const peopleQuery = useQuery({
    queryKey: ['directory'],
    queryFn: async ({ signal }) => {
      const [members, teams] = await Promise.all([
        api<{ results: { user_id: string; name: string }[] }>('/api/v1/members', { signal }),
        api<{ results: { id: string; name: string }[] }>('/api/v1/teams', { signal }),
      ]);
      return {
        members: members.results.map((m) => ({ value: m.user_id, label: m.name })),
        teams: teams.results.map((t) => ({ value: t.id, label: t.name })),
      };
    },
  });
  const people = peopleQuery.data ?? NO_PEOPLE;
  const [highlightedRowId, setHighlightedRowId] = useState<string>();

  const [values, setValues] = useState<FormValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formFor, setFormFor] = useState<string | null>(null);
  // Who the record in the drawer is linked to: what it is now, and what it was when it was opened.
  const [links, setLinks] = useState<Links>({});
  const [savedLinks, setSavedLinks] = useState<Links>({});
  const [linksFor, setLinksFor] = useState<string | null>(null);

  const def = definition?.object === object ? definition.def : undefined;

  // What the URL says. Anything invalid in it (a typo, a stale link) is ignored.
  const search = searchParams.get('q')?.trim() ?? '';
  // Which of the records to show: all of them, the ones you own (`?owner=me`) or, where offered,
  // the ones you are assigned to (`?assigned=me`).
  const view: 'all' | 'mine' | 'assigned' =
    assignedView && searchParams.get('assigned') === 'me'
      ? 'assigned'
      : searchParams.get('owner') === 'me'
        ? 'mine'
        : 'all';
  const scope: RecordScope | undefined =
    view === 'mine' ? 'owned' : view === 'assigned' ? 'assigned' : undefined;
  const sortField = searchParams.get('sort');
  const sortOrder = searchParams.get('order') === 'desc' ? 'desc' : 'asc';
  const openParam = searchParams.get('open');
  const creating = searchParams.get('new') === '1';
  const addingField = canManage && searchParams.get('add_field') === '1';
  const editingField = canManage ? searchParams.get('edit_field') : null;
  const filterKey = searchParams.getAll('f').join('\n');
  // The fields a filter can name: the object's, and the other side of each link that points at it.
  const filterFields = useMemo(() => (def ? filterFieldsOf(def) : []), [def]);
  const filters = useMemo(
    () => (def ? parseFilters(filterKey.split('\n'), filterFields) : []),
    [def, filterKey, filterFields],
  );
  const sort = useMemo<Sort | null>(
    () =>
      def && sortField && def.fields.some((f) => f.name === sortField && f.filterable)
        ? { field: sortField, direction: sortOrder }
        : null,
    [def, sortField, sortOrder],
  );

  /** Change some of the URL's parameters (null removes one) without adding to the history. */
  const update = useCallback(
    (changes: Record<string, string | string[] | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(changes)) {
        next.delete(key);
        if (Array.isArray(value)) value.forEach((v) => next.append(key, v));
        else if (value !== null) next.set(key, value);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  // Arriving from the other side of a link, to change it: open the field here that holds the link.
  const editLink = canManage ? searchParams.get('edit_link') : null;
  useEffect(() => {
    if (!def || !editLink) return;
    const holder = def.fields.find((f) => f.type === 'LINK' && f.config.link === editLink);
    update({ edit_link: null, ...(holder ? { edit_field: holder.name } : {}) });
  }, [def, editLink, update]);

  const { openRowId, open: openRow } = useRowDrawer({
    openRowId: openParam,
    onOpenRowIdChange: (id) => update({ open: id, new: null }),
  });

  const query = JSON.stringify([
    def?.id,
    def?.version,
    search,
    sort,
    filters,
    scope,
    userId,
    schemaReload,
  ]);
  const recordsKey = ['records', object, query] as const;
  const recordsQuery = useInfiniteQuery({
    queryKey: recordsKey,
    enabled: !!def && (scope !== 'owned' || !!userId),
    initialPageParam: 1,
    queryFn: async ({ signal, pageParam }): Promise<Page> => ({
      query,
      ...(await fetchPage(def!, pageParam, search, sort, filters, scope, userId, signal)),
    }),
    getNextPageParam: (last, _all, page) => (last.hasNext ? page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const pages = recordsQuery.data?.pages;
  // The same row can come on two pages when records change under a scroll; keep the first.
  const rows = useMemo(() => {
    if (!pages) return NO_ROWS;
    const seen = new Set<string>();
    return pages.flatMap((page) => page.rows).filter((r) => !seen.has(r.id) && !!seen.add(r.id));
  }, [pages]);
  const loaded: Loaded | undefined = recordsQuery.error
    ? {
        query,
        rows: pages ? rows : undefined,
        total: pages?.[pages.length - 1]?.total,
        problem: messageOf(recordsQuery.error),
      }
    : pages
      ? { query: pages[0].query, rows, total: pages[pages.length - 1].total }
      : undefined;
  const total = loaded?.total ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage, refetch: refetchRecords } = recordsQuery;
  const loadMore = () => void fetchNextPage();
  // A reload (after a save, or Try again) fetches the pages already loaded again, in place, so the
  // list keeps its length and the person keeps their place; a different search, sort, filter or
  // scope is a different query and starts from the first page.
  const lastReload = useRef(reload);
  useEffect(() => {
    if (lastReload.current === reload) return;
    lastReload.current = reload;
    void refetchRecords();
  }, [reload, refetchRecords]);
  // No more is asked for after a page failed (the error is shown, with Try again), nor while
  // the pages held are being fetched again: either would repeat the request on every render.
  const canLoadMore =
    hasNextPage && !recordsQuery.isError && !(recordsQuery.isFetching && !isFetchingNextPage);

  // How many records there are with and without "Yours", under the same search and filters.
  // Two `useQuery` calls, not `useQueries`: `useQueries` matches observers by query key, so when
  // the filters change it makes new ones that have no previous count to keep showing, and the
  // pills lose their counts (and change width) while the new ones load.
  const countOf = (which: 'all' | 'mine' | 'assigned') => ({
    queryKey: [
      'record-count',
      object,
      which,
      def?.version,
      search,
      JSON.stringify(filters),
      userId,
      reload,
      schemaReload,
    ],
    enabled:
      !!def &&
      (which === 'all' || (which === 'mine' && !!userId) || (which === 'assigned' && assignedView)),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      (
        await api<RecordsPage>(`/api/v1/objects/${object}/records/filter`, {
          method: 'POST',
          signal,
          json: scopeBody(
            searchBody(filterFieldsOf(def!), search, 1, 1, null, filters),
            which === 'mine' ? 'owned' : which === 'assigned' ? 'assigned' : undefined,
            userId,
          ),
        })
      ).metadata.total_elements,
  });
  const counts = {
    all: useQuery(countOf('all')),
    mine: useQuery(countOf('mine')),
    assigned: useQuery(countOf('assigned')),
  };

  // A column's values are counted only when they are needed: when its filter panel is opened, or
  // when a filter is on it (the chips name what is filtered). Counting every column on every
  // change would be a scan of the records per column each time.
  const [openedFacets, setOpenedFacets] = useState<ReadonlySet<string>>(new Set());
  const wantFacets = useCallback((columnId: string) => {
    // Asked while the panel renders, so the state is set once that render is done.
    queueMicrotask(() =>
      setOpenedFacets((current) => (current.has(columnId) ? current : new Set(current).add(columnId))),
    );
  }, []);
  const facetFields = useMemo(
    () =>
      filterFields.filter(
        (field) =>
          headerFilterKind(field) === 'values' &&
          (openedFacets.has(field.name) || filters.some((filter) => filter.field === field.name)),
      ),
    [filterFields, openedFacets, filters],
  );
  const facetQueries = useQueries({
    queries: facetFields.map((field) => {
      const others = filters.filter((filter) => filter.field !== field.name);
      return {
        queryKey: [
          'record-facets',
          object,
          field.name,
          def?.version,
          search,
          JSON.stringify(others),
          scope,
          userId,
          reload,
        ],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          api<{ results: FacetEntry[]; truncated: boolean }>(
            `/api/v1/objects/${object}/records/facets`,
            {
              method: 'POST',
              signal,
              json: {
                field: field.name,
                ...scopeBody(searchBody(filterFieldsOf(def!), search, 1, 1, null, others), scope, userId),
              },
            },
          ),
      };
    }),
  });
  const facetKey = JSON.stringify(facetQueries.map((query) => query.data?.results ?? []));
  const facets = useMemo<FieldFacets>(() => {
    const entries = JSON.parse(facetKey) as FacetEntry[][];
    return Object.fromEntries(facetFields.map((field, index) => [field.name, entries[index]]));
  }, [facetKey, facetFields]);
  const facetProblem = facetQueries.find((query) => query.isError)?.error;
  const headerFacets = Object.fromEntries(
    facetFields.map((field) => [
      field.name,
      new Map(
        (facets[field.name] ?? []).map((entry) => [
          headerValue(field, entry.value, optionsOf(field, people.members, facets)),
          entry.count,
        ]),
      ),
    ]),
  );
  const urlColumnFilters = useMemo(
    () => toHeaderFilters(filterFields, filters, people.members, facets),
    [filterFields, filters, people.members, facets],
  );
  // What each link filter's records are called, for the chips and the checklist labels.
  const linkLabels = useMemo(
    () =>
      Object.fromEntries(
        filterFields
          .filter((field) => field.type === 'LINK')
          .map((field) => [
            field.name,
            Object.fromEntries(optionsOf(field, [], facets).map((o) => [o.value, o.label])),
          ]),
      ),
    [filterFields, facets],
  );
  const headerVersion = JSON.stringify([
    def?.version,
    filterKey,
    people.members,
    people.teams,
    linkLabels,
  ]);
  const [seenHeaderVersion, setSeenHeaderVersion] = useState(headerVersion);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(urlColumnFilters);
  if (seenHeaderVersion !== headerVersion) {
    setSeenHeaderVersion(headerVersion);
    setColumnFilters(urlColumnFilters);
  }
  useEffect(() => {
    if (!def || JSON.stringify(columnFilters) === JSON.stringify(urlColumnFilters)) return;
    const timer = setTimeout(() => {
      const next = mergeHeaderFilters(
        filterFields,
        urlColumnFilters,
        columnFilters,
        filters,
        facets,
        people.members,
      );
      update({ f: next.length ? next.map(encodeFilter) : null });
    }, 250);
    return () => clearTimeout(timer);
  }, [def, filterFields, columnFilters, urlColumnFilters, filters, facets, people.members, update]);

  // The row that was just added or changed is highlighted for a moment.
  useEffect(() => {
    if (!highlightedRowId) return;
    const timer = setTimeout(() => setHighlightedRowId(undefined), 1500);
    return () => clearTimeout(timer);
  }, [highlightedRowId]);

  const linksQuery = useQuery({
    queryKey: ['record-links', object, openRowId, def?.version, reload],
    enabled: !!def && !!openRowId && (def.associations?.length ?? 0) > 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) =>
      Object.fromEntries(
        await Promise.all(
          (def!.associations ?? []).map(async (kind) => {
            const page = await api<{ results: Linked[] }>(
              `/api/v1/objects/${def!.name}/records/${openRowId}/associations/${kind.name}?page_size=100`,
              { signal },
            );
            return [
              kind.name,
              page.results.map((row) => ({ id: row.id, label: row.label })),
            ] as const;
          }),
        ),
      ),
  });
  // Seed the draft once per completed fetch without overwriting edits on later renders.
  const [hydratedLinks, setHydratedLinks] = useState<string | null>(null);
  const linksGeneration = `${openRowId}:${linksQuery.dataUpdatedAt}`;
  if (
    openRowId &&
    linksQuery.data &&
    !linksQuery.isFetching &&
    !linksQuery.isError &&
    hydratedLinks !== linksGeneration
  ) {
    setHydratedLinks(linksGeneration);
    setLinks(linksQuery.data);
    setSavedLinks(linksQuery.data);
    setLinksFor(openRowId);
  }
  const linkProblem =
    linksQuery.error && openRowId
      ? { recordId: openRowId, message: messageOf(linksQuery.error) }
      : null;

  const listed = rows.some((row) => row.id === openRowId);
  const openedQuery = useQuery({
    queryKey: ['record', object, openRowId],
    enabled: !!def && !!openRowId && !listed,
    queryFn: ({ signal }) =>
      api<RecordRow>(`/api/v1/objects/${def!.name}/records/${openRowId}`, { signal }),
  });
  const opened = openedQuery.data;
  const missingRecord = openedQuery.isError && !listed && !!openRowId;
  const [missingRecordId, setMissingRecordId] = useState<string | null>(null);
  if (missingRecord && missingRecordId !== openRowId) {
    setMissingRecordId(openRowId);
    setNotice('That record no longer exists, or you cannot see it.');
  }
  useEffect(() => {
    if (!missingRecord) return;
    update({ open: null });
  }, [missingRecord, update]);

  const label = def?.label.toLowerCase() ?? '';
  const fieldLabels = useMemo(
    () => Object.fromEntries(filterFields.map((f) => [f.name, f.label])),
    [filterFields],
  );
  const fields = def?.fields;
  const associations = def?.associations;

  // Linking or unlinking from a cell saves at once; the row then shows the new set.
  const objectName = def?.name;
  const invalidateRecords = useCallback(() => {
    void client.invalidateQueries({ queryKey: ['records', object], refetchType: 'none' });
    void client.invalidateQueries({ queryKey: ['link-search'], refetchType: 'none' });
    void client.invalidateQueries({ queryKey: ['record', object], refetchType: 'none' });
    void client.invalidateQueries({ queryKey: ['record-history', object], refetchType: 'none' });
    void client.invalidateQueries({ queryKey: ['record-links'], refetchType: 'none' });
    void client.invalidateQueries({ queryKey: ['record-facets', object], refetchType: 'none' });
  }, [client, object]);
  const changeLink = useCallback(
    async (recordId: string, kind: string, record: Linked, action: 'link' | 'unlink') => {
      const base = `/api/v1/objects/${objectName}/records/${recordId}/associations/${kind}`;
      if (action === 'link') await api(base, { method: 'POST', json: { record_id: record.id } });
      else await api(`${base}/${record.id}`, { method: 'DELETE' });
      invalidateRecords();
      // Where a record holds only one, linking another takes the place of the one it had.
      const holdsOne = associations?.some((a) => a.name === kind && !a.many) === true;
      const change = (r: RecordRow): RecordRow => {
        const now = r.associations?.[kind] ?? [];
        const next =
          action === 'link'
            ? holdsOne
              ? [record]
              : now.some((l) => l.id === record.id)
                ? now
                : [...now, record]
            : now.filter((l) => l.id !== record.id);
        return { ...r, associations: { ...r.associations, [kind]: next } };
      };
      client.setQueryData<Pages>(['records', object, query], (current) =>
        mapRows(current, (held) => held.map((r) => (r.id === recordId ? change(r) : r))),
      );
    },
    [objectName, associations, client, object, query, invalidateRecords],
  );
  const columns = useMemo(() => {
    // The panel a field's filter opens, for those the sheet has none of: a range, a file, text with
    // empty, and a choice in its colours.
    const filterControlFor = (field: FieldDef) => {
      const kind = headerFilterKind(field);
      if (kind === 'number') return NumberFilterControl;
      if (kind === 'date') return DateFilterControl;
      if (kind === 'file') return FileFilterControl;
      if (kind === 'text') return TextFilterControl;
      if (field.type === 'ENUM' && kind === 'values') {
        const Control = (props: FilterControlProps) => (
          <ChoiceFilterControl {...props} colors={field.config.colors} />
        );
        return Control;
      }
      return undefined;
    };
    // The filter panel of an owner, team or assigned column: the people or teams to tick from.
    const peopleFilter = (column: string) => {
      const asked = PEOPLE_FILTERS.find((p) => p.column === column)!;
      const Control = (props: FilterControlProps) => (
        <PeopleFilterControl
          {...props}
          options={asked.of === 'teams' ? people.teams : people.members}
          none={asked.none}
          me={asked.of === 'members' ? userId : undefined}
        />
      );
      return Control;
    };
    const fieldColumns = (fields ? columnsFor(fields) : []).map((field, index) =>
      col.accessor((row) => row.properties[field.name], {
        id: field.name,
        header: field.label,
        // "Settings" in the column's menu, only for those who may change them; and the filter
        // control of a number or a date, which the sheet has none of.
        meta: {
          ...(canManage
            ? {
                menuItems: [
                  {
                    label: 'Settings',
                    onClick: () =>
                      update({ edit_field: field.name, new: null, open: null, add_field: null }),
                  },
                ],
              }
            : {}),
          ...(filterControlFor(field) ? { filterControl: filterControlFor(field) } : {}),
        },
        size: index === 0 ? Math.max(widthOf(field), 280) : widthOf(field), // the name needs room
        // Several choices have no single value to put in order.
        enableSorting: field.filterable && !(field.type === 'ENUM' && field.config.many === true),
        enableColumnFilter: headerFilterKind(field) !== undefined,
        filterFn:
          headerFilterKind(field) === 'text'
            ? textFilter
            : headerFilterKind(field) === 'values'
              ? valuesFilter
              : undefined,
        cell: ({ row }) => {
          const raw = row.original.properties[field.name];
          const text = formatValue(field, raw);
          const editable = inPlace(field);
          if (index === 0) {
            return (
              <div data-record-id={row.id} className="w-full">
                <SheetPrimaryCell
                  onOpen={() => openRow(row.id)}
                  openLabel={`Open ${label}`}
                  editable={
                    editable
                      ? { value: raw == null ? '' : String(raw), placeholder: field.label }
                      : undefined
                  }
                >
                  {text || `Untitled ${label}`}
                </SheetPrimaryCell>
              </div>
            );
          }
          if (editable && field.type === 'USER') {
            const ids = memberIds(raw);
            return field.config.many ? (
              <UsersCell
                label={field.label}
                rowLabel={def ? recordLabel(def, row.original) : row.id}
                value={ids}
                members={people.members}
              />
            ) : (
              <PickCell label={field.label} value={ids[0] ?? ''} options={people.members} />
            );
          }
          if (editable && field.type === 'FILE')
            return (
              <FileCell
                label={field.label}
                rowLabel={def ? recordLabel(def, row.original) : row.id}
                value={filesOf(raw)}
                many={field.config.many === true}
              />
            );
          if (editable && field.type === 'ENUM')
            return (
              <ChoiceCell
                field={field}
                rowLabel={def ? recordLabel(def, row.original) : row.id}
                value={choicesHeld(raw)}
              />
            );
          if (editable && field.type === 'TIMESTAMP')
            return <DateCell field={field} value={raw == null ? '' : String(raw).slice(0, 10)} />;
          if (editable && field.type === 'BOOLEAN')
            return <CheckCell field={field} value={raw === true} />;
          if (editable) {
            return (
              <SheetEditableTextCell
                stage
                value={raw == null ? '' : String(raw)}
                className={field.type === 'NUMBER' ? 'text-right tabular-nums' : undefined}
              />
            );
          }
          return (
            <SheetTextCell
              className={field.type === 'NUMBER' ? 'text-right tabular-nums' : undefined}
            >
              {text}
            </SheetTextCell>
          );
        },
      }),
    ) as SheetColumnDef<RecordRow>[];
    // One column per kind of record this one can be linked to, showing who it is linked to.
    const linkColumns = (associations ?? []).map((kind) => {
      // The side holding the link field can be filtered by which records it reaches; its column
      // is named after the field so the header filter, the facets and the URL all find it.
      // The other side is asked by the kind of link, as `reverse:<name>`, so it can be filtered too.
      const linkField =
        kind.side === 'forward' && kind.field
          ? def?.fields.find((f) => f.name === kind.field && headerFilterKind(f) === 'values')
          : kind.side === 'reverse'
            ? filterFields.find((f) => f.name === `${REVERSE_PREFIX}${kind.name}`)
            : undefined;
      // Settings are the link field's: here when this side holds it, or on the object that does.
      const settings = !canManage
        ? undefined
        : kind.side === 'forward' && kind.field
          ? () => update({ edit_field: kind.field, new: null, open: null, add_field: null })
          : kind.side === 'reverse'
            ? () => router.push(`/records/${kind.target}?edit_link=${encodeURIComponent(kind.name)}`)
            : undefined;
      // An accessor column, since TanStack only filters columns that read a value.
      return col.accessor((row) => row.associations?.[kind.name], {
        id: linkField ? linkField.name : `link:${kind.name}`,
        header: kind.label,
        size: 240,
        enableSorting: false,
        enableColumnFilter: !!linkField,
        meta: settings ? { menuItems: [{ label: 'Settings', onClick: settings }] } : undefined,
        filterFn: linkField ? valuesFilter : undefined,
        cell: ({ row }) => (
          <LinkCell
            kind={kind}
            linked={row.original.associations?.[kind.name] ?? []}
            rowLabel={def ? recordLabel(def, row.original) : row.id}
            onChange={(record, action) => changeLink(row.id, kind.name, record, action)}
          />
        ),
      }) as SheetColumnDef<RecordRow>;
    });
    fieldColumns.push(...linkColumns);
    // Who is working on each record. Changed in the drawer, with each one's role.
    if (def) {
      fieldColumns.push(
        // An accessor column, since TanStack only filters columns that read a value.
        col.accessor((row) => row.assignments, {
          id: 'assignees',
          header: 'Assigned',
          size: 220,
          enableSorting: false,
          enableColumnFilter: true,
          meta: { filterControl: peopleFilter('assignees') },
          cell: ({ row }) => (
            <AssigneesCell
              assignments={row.original.assignments ?? []}
              rowLabel={def ? recordLabel(def, row.original) : row.id}
              object={def.name}
              recordId={row.id}
              members={people.members}
              onChanged={() => {
                invalidateRecords();
                setReload((n) => n + 1); // the row is fetched again, so the cell shows who is on it now
              }}
            />
          ),
        }) as SheetColumnDef<RecordRow>,
      );
    }
    // Whose each record is, and which team's: they decide who can see and change it.
    const ownership = [
      { id: 'record_owner', header: 'Owner', key: 'owner_id' as const, options: people.members },
      { id: 'record_team', header: 'Team', key: 'team_id' as const, options: people.teams },
    ].map(
      (column) =>
        col.accessor((row) => row[column.key] ?? '', {
          id: column.id,
          header: column.header,
          size: 170,
          enableSorting: false,
          enableColumnFilter: true,
          meta: { filterControl: peopleFilter(column.id) },
          cell: ({ row }) => (
            <PickCell
              label={column.header}
              value={row.original[column.key] ?? ''}
              options={column.options}
            />
          ),
        }) as SheetColumnDef<RecordRow>,
    );
    fieldColumns.push(...ownership);
    // Who made and last changed each record, and when. They start hidden: turned on from the
    // columns menu, and filtered like the others.
    const nameOf = (id: string | null | undefined) =>
      id ? (people.members.find((m) => m.value === id)?.label ?? `#${id}`) : '';
    const shownTime = (iso: string) =>
      new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    fieldColumns.push(
      ...(
        [
          { id: 'record_created_by', header: 'Created by', key: 'created_by' as const },
          { id: 'record_updated_by', header: 'Updated by', key: 'updated_by' as const },
        ] as const
      ).map(
        (column) =>
          col.accessor((row) => row[column.key] ?? '', {
            id: column.id,
            header: column.header,
            size: 170,
            enableSorting: false,
            enableColumnFilter: true,
            meta: { filterControl: peopleFilter(column.id) },
            cell: ({ row }) => <SheetTextCell>{nameOf(row.original[column.key])}</SheetTextCell>,
          }) as SheetColumnDef<RecordRow>,
      ),
      ...(
        [
          { id: 'created_at', header: 'Created', key: 'created_at' as const },
          { id: 'updated_at', header: 'Updated', key: 'updated_at' as const },
        ] as const
      ).map(
        (column) =>
          col.accessor((row) => row[column.key], {
            id: column.id,
            header: column.header,
            size: 180,
            enableSorting: false,
            enableColumnFilter: true,
            meta: { filterControl: DateFilterControl },
            cell: ({ row }) => <SheetTextCell>{shownTime(row.original[column.key])}</SheetTextCell>,
          }) as SheetColumnDef<RecordRow>,
      ),
    );
    if (!canManage || !fields) return fieldColumns;
    // The last column is where a new one is added, the way a spreadsheet has it.
    const addField = col.display({
      id: 'add_field',
      size: 48,
      // A control, not data: always the last column, and not something to hide, pin, move or stretch.
      enableSorting: false,
      enableHiding: false,
      enablePinning: false,
      enableResizing: false,
      meta: { enableColumnOrdering: false },
      header: () => (
        <button
          type="button"
          aria-label="Add field"
          title="Add field"
          onClick={() => update({ add_field: '1', new: null, open: null })}
          className="flex size-full items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      ),
      cell: () => null,
    }) as SheetColumnDef<RecordRow>;
    return [...fieldColumns, addField];
  }, [
    def,
    fields,
    associations,
    label,
    openRow,
    canManage,
    update,
    changeLink,
    people,
    invalidateRecords,
    userId,
    filterFields,
    router,
  ]);

  // Edits made in the cells are saved a row at a time, and the sheet shows how each one went.
  const cellStatus = useCellStatus();
  const rowChanges = useRowChanges({
    cellStatus,
    onSubmitRow: async (recordId, changes) => {
      if (!def) return { error: 'Not loaded yet.' };
      try {
        const saved = await api<RecordRow>(`/api/v1/objects/${def.name}/records/${recordId}`, {
          method: 'PATCH',
          json: bodyFromChanges(def.fields, changes),
        });
        invalidateRecords();
        client.setQueryData<Pages>(['records', object, query], (current) =>
          mapRows(current, (held) =>
            held.map((r) => (r.id === recordId ? { ...saved, associations: r.associations } : r)),
          ),
        );
        return undefined;
      } catch (error) {
        if (error instanceof ApiError && error.errors.length > 0) {
          const fieldErrors: Record<string, string[]> = {};
          for (const e of error.errors) (fieldErrors[e.field] ??= []).push(e.message);
          return { error: error.message, fieldErrors };
        }
        return { error: messageOf(error) };
      }
    },
  });

  // Sorting happens on the server, so the sheet only reports what was asked for.
  const sorting: SortingState = useMemo(
    () => (sort ? [{ id: sort.field, desc: sort.direction === 'desc' }] : []),
    [sort],
  );
  // How this person laid the sheet out (column order, hidden and pinned columns, widths), per object.
  const layout = useSheetLayout(`records:${object}`, FIXED_COLUMNS, HIDDEN_BY_DEFAULT);
  const sheet = useSheet({
    columns,
    data: rows,
    getRowId: (row) => row.id,
    cellStatus,
    rowChanges,
    manualSorting: true,
    manualFiltering: true,
    meta: { headerFacets, wantFacets },
    facetedUniqueValues: getHeaderFacets,
    onColumnFiltersChange: setColumnFilters,
    onColumnOrderChange: layout.options.onColumnOrderChange,
    onColumnVisibilityChange: layout.options.onColumnVisibilityChange,
    onColumnPinningChange: layout.options.onColumnPinningChange,
    state: {
      ...layout.options.state,
      sorting,
      // The sheet shows its own "No rows match the filters" whenever it has column filters and no
      // rows. We show our blank slate instead, so it is told there are none then; the filters
      // themselves live in our state and in the URL, and changes to them still reach `columnFilters`.
      columnFilters: loaded?.rows && rows.length === 0 ? NO_COLUMN_FILTERS : columnFilters,
    },
    onSortingChange: (updater: Updater<SortingState>) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater;
      update({
        sort: next[0]?.id ?? null,
        order: next[0] ? (next[0].desc ? 'desc' : 'asc') : null,
      });
    },
  });

  const { bind: bindLayout } = layout;
  useEffect(() => bindLayout(sheet.table), [bindLayout, sheet.table]);

  if (definition === null || (definition.object !== object && !definition.problem)) {
    return (
      <div aria-live="polite" aria-label="Loading records" className="space-y-6 p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="space-y-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <div className="space-y-3 border-t pt-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full rounded-md" />
          ))}
        </div>
      </div>
    );
  }
  if (!def) {
    return (
      <div className="p-6">
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertDescription>{definition.problem}</AlertDescription>
        </Alert>
        <Button variant="outline" className="mt-4" onClick={() => setSchemaReload((n) => n + 1)}>
          <RefreshCw aria-hidden /> Try again
        </Button>
      </div>
    );
  }

  const loading = recordsQuery.isFetching || loaded?.query !== query;
  const sample = SAMPLE_RECORDS[def.name];
  const editing = openRowId
    ? (rows.find((r) => r.id === openRowId) ?? (opened?.id === openRowId ? opened : undefined))
    : undefined;
  const drawerOpen = creating || editing !== undefined;

  // The form fills itself when the drawer shows a record (or the add form) it was not showing
  // before, however it got there: a click, or a link.
  const formKey = editing ? `edit:${editing.id}` : creating ? 'new' : null;
  if (formKey !== formFor) {
    setFormFor(formKey);
    if (formKey !== null) {
      setValues(
        editing ? valuesFromRecord(def.fields, editing.properties) : emptyValues(def.fields),
      );
      setErrors({});
      setFormError(null);
      setConfirmingDelete(false);
      if (!editing) {
        setLinks({});
        setSavedLinks({});
      }
    }
  }

  const openCreate = () => update({ new: '1', open: null, add_field: null });
  const closeDrawer = () => update({ new: null, open: null });
  const closeAddField = () => update({ add_field: null });
  const closeFieldSettings = () => update({ edit_field: null });
  async function save() {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const base = `/api/v1/objects/${def!.name}/records`;
      const saved = editing
        ? await api<RecordRow>(`${base}/${editing.id}`, {
            method: 'PATCH',
            json: { properties: propertiesFromValues(def!.fields, values, 'update') },
          })
        : await api<RecordRow>(base, {
            method: 'POST',
            json: { properties: propertiesFromValues(def!.fields, values, 'create') },
          });
      invalidateRecords();
      setHighlightedRowId(saved.id);
      setReload((n) => n + 1);

      // Then who it is linked to, for the kinds whose links were changed.
      const linksReady =
        !editing || (linksFor === editing.id && !linksQuery.isError && !linksQuery.isFetching);
      const changed = linksReady
        ? (def!.associations ?? []).filter(
            (kind) => !sameLinks(links[kind.name], savedLinks[kind.name]),
          )
        : [];
      try {
        for (const kind of changed) {
          await api(`${base}/${saved.id}/associations/${kind.name}`, {
            method: 'PUT',
            json: { record_ids: linkIds(links[kind.name]) },
          });
        }
      } catch (error) {
        // The record is saved; what is left is to link it, so stay on it to try again.
        if (!editing) update({ open: saved.id, new: null });
        setFormError(`The ${label} was saved, but linking failed: ${messageOf(error)}`);
        return;
      }
      closeDrawer();
    } catch (error) {
      if (error instanceof ApiError && error.errors.length > 0) {
        setErrors(Object.fromEntries(error.errors.map((e) => [e.field, e.message])));
        // Anything about a field this form does not show would otherwise go unseen.
        const shown = new Set(def!.fields.map((f) => f.name));
        setFormError(error.errors.every((e) => shown.has(e.field)) ? null : error.message);
      } else {
        setFormError(messageOf(error));
      }
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!editing) return;
    setSaving(true);
    setFormError(null);
    try {
      await api(`/api/v1/objects/${def!.name}/records/${editing.id}`, { method: 'DELETE' });
      invalidateRecords();
      closeDrawer();
      setReload((n) => n + 1);
    } catch (error) {
      setFormError(messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  /** The id of the record whose `field` is `value`, if there is one. */
  async function findRecord(object: string, field: string, value: string): Promise<string | null> {
    const page = await api<RecordsPage>(`/api/v1/objects/${object}/records/filter`, {
      method: 'POST',
      json: {
        filter_groups: [{ filters: [{ field_path: field, operator: 'EQUALS', value }] }],
        pagination: { page: 1, page_size: 1 },
      },
    });
    return page.results[0]?.id ?? null;
  }

  async function addSamples() {
    setSeeding(true);
    setNotice(null);
    // What each kind of link points at: a company by its name, a contact by its email.
    const lookup: Record<string, string> = { company: 'name', contact: 'email' };
    try {
      for (const item of (sample ?? []) as Sample[]) {
        const base = `/api/v1/objects/${def!.name}/records`;
        const id =
          (await findRecord(def!.name, item.key.field, item.key.value)) ??
          (await api<RecordRow>(base, { method: 'POST', json: { properties: item.properties } }))
            .id;
        for (const [kind, value] of Object.entries(item.links ?? {})) {
          // The link this object has to that kind of record (a contact's companies; a deal's contacts, from the other end).
          const link = (def!.associations ?? []).find((a) => a.target === kind);
          if (!value || !link) continue;
          // A company the sample names is made if it is not there; a contact only linked if it is.
          const targetId =
            (await findRecord(kind, lookup[kind], value)) ??
            (kind === 'company'
              ? (
                  await api<RecordRow>(`/api/v1/objects/company/records`, {
                    method: 'POST',
                    json: { properties: { name: value } },
                  })
                ).id
              : null);
          if (targetId)
            await api(`${base}/${id}/associations/${link.name}`, {
              method: 'POST',
              json: { record_id: targetId },
            });
        }
      }
    } catch (error) {
      setNotice(`Could not add all the sample data: ${messageOf(error)}`);
    } finally {
      setSeeding(false);
      invalidateRecords();
      setReload((n) => n + 1);
    }
  }

  // One blank slate for every empty sheet: a line in the first row, with what you can do next.
  const narrowed = !!search || filters.length > 0 || view !== 'all';
  const onlyView = view !== 'all' && !search && filters.length === 0;
  const plural = def.plural_label.toLowerCase();
  const emptyState = (
    <p
      data-empty-records
      className="sticky left-4 flex h-full w-fit items-center gap-1 text-left text-sm"
    >
      {narrowed ? (
        <>
          <span className="text-muted-foreground">
            {onlyView
              ? view === 'assigned'
                ? `You're not collaborating on any ${plural} yet.`
                : `You don't own any ${plural} yet.`
              : `No ${plural} match ${search ? `“${search}”` : 'the filters'}${
                  search && (filters.length > 0 || view !== 'all') ? ' and the filters' : ''
                }.`}
          </span>
          <Button
            variant="link"
            className="h-auto p-0 underline underline-offset-4"
            onClick={() => {
              update({ q: null, f: null, owner: null, assigned: null });
            }}
          >
            {onlyView ? `Show all ${plural}` : 'Clear search and filters'}
          </Button>
        </>
      ) : (
        <>
          <Button
            variant="link"
            className="h-auto p-0 underline underline-offset-4"
            onClick={openCreate}
          >
            Add a new {label}
          </Button>
          {sample && (
            <>
              {' or '}
              <Button
                variant="link"
                className="h-auto p-0 underline underline-offset-4"
                disabled={seeding}
                onClick={addSamples}
              >
                {seeding ? 'Adding…' : 'Add sample data'}
              </Button>
            </>
          )}
        </>
      )}
    </p>
  );

  const filterChips = (className: string) => (
    <FilterChips
      className={className}
      fields={filterFields}
      people={Object.fromEntries(people.members.map((m) => [m.value, m.label]))}
      teams={Object.fromEntries(people.teams.map((t) => [t.value, t.label]))}
      links={linkLabels}
      filters={filters}
      onChange={(next) => update({ f: next.length ? next.map(encodeFilter) : null })}
    />
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <h1
              className={cn(
                'truncate font-heading text-xl font-semibold tracking-tight sm:text-2xl',
                !showTitle && 'sr-only',
              )}
            >
              {def.plural_label}
            </h1>
            <div className={cn('flex min-h-7 flex-wrap items-center gap-2', showTitle && 'mt-3')}>
              <fieldset
                aria-label="Show"
                className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5"
              >
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'mine', label: `My ${plural}` },
                    ...(assignedView ? [{ key: 'assigned', label: 'Collaborating' }] : []),
                  ] as { key: 'all' | 'mine' | 'assigned'; label: string }[]
                ).map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    aria-pressed={view === pill.key}
                    onClick={() =>
                      update({
                        owner: pill.key === 'mine' ? 'me' : null,
                        assigned: pill.key === 'assigned' ? 'me' : null,
                      })
                    }
                    className={cn(
                      'cursor-pointer rounded-md px-3 py-0.5 text-[13px] transition-colors',
                      view === pill.key
                        ? 'bg-background text-foreground shadow-sm ring-1 ring-border'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {pill.label}
                    {counts[pill.key].data !== undefined && ` (${counts[pill.key].data})`}
                  </button>
                ))}
              </fieldset>
              {filters.length > 0 && (
                <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
              )}
              {filterChips('')}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ResetLayoutButton layout={layout} />
          <Button onClick={openCreate}>
            <Plus aria-hidden /> Add {label}
          </Button>
        </div>
      </div>
      {search && (
        <div className="flex shrink-0 items-center gap-2 px-4 pb-3 text-sm text-muted-foreground sm:px-6">
          <span className="truncate">Results for “{search}”</span>
          <Button variant="ghost" size="sm" onClick={() => update({ q: null })}>
            Clear search
          </Button>
        </div>
      )}

      {facetProblem && (
        <div className="px-4 pb-3 sm:px-6">
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <AlertDescription>{messageOf(facetProblem)}</AlertDescription>
          </Alert>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => {
              for (const query of facetQueries) if (query.isError) void query.refetch();
            }}
          >
            Retry loading filter choices
          </Button>
        </div>
      )}
      {facetQueries.some((query) => query.data?.truncated) && (
        <p className="px-4 pb-3 text-xs text-muted-foreground sm:px-6">
          Column checklists show up to 1,000 distinct values. Counts include all matching records.
        </p>
      )}

      {(notice || loaded?.problem) && (
        <div className="px-4 pb-4 sm:px-6">
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <AlertDescription>{notice ?? loaded?.problem}</AlertDescription>
          </Alert>
          {loaded?.problem && (
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => setReload((n) => n + 1)}
            >
              <RefreshCw aria-hidden /> Try again
            </Button>
          )}
        </div>
      )}

      <div
        aria-busy={loading}
        className="min-h-0 min-w-0 flex-1 border-t"
        onKeyDownCapture={(event) => {
          if (
            event.key !== 'Tab' ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            event.nativeEvent.isComposing
          )
            return;
          editingWithTab.current =
            (event.target instanceof HTMLInputElement ||
              event.target instanceof HTMLSelectElement ||
              event.target instanceof HTMLTextAreaElement) &&
            !!event.target.closest('[role="cell"]');
        }}
        onFocusCapture={(event) => {
          if (!editingWithTab.current) return;
          editingWithTab.current = false;
          const target = event.target;
          if (target instanceof HTMLButtonElement && target.classList.contains('cursor-text'))
            target.click();
        }}
      >
        <VirtualSheet
          instance={sheet}
          enableColumnOrdering
          enableColumnHiding
          enableColumnPinning
          hasMore={canLoadMore}
          resetKey={query}
          loadingMore={isFetchingNextPage}
          onLoadMore={loadMore}
          isLoading={(!loaded?.rows && !loaded?.problem) || !layout.ready}
          emptyState={emptyState}
          onAddRow={openCreate}
          labels={{
            addRow: `Add ${label}`,
            // A header that is not plain text is named by the column's id, so name it properly.
            filter: () => 'Filters',
            filterText: (id) => `${fieldLabels[id] ?? id} contains`,
            sort: (id) => `Sort ${fieldLabels[id] ?? id}`,
            resize: (id) => `Resize ${fieldLabels[id] ?? id}`,
            move: (id) => `Move ${fieldLabels[id] ?? id}`,
            columnMenu: (id) => `${fieldLabels[id] ?? id} options`,
            moved: (id, position, total) =>
              `${fieldLabels[id] ?? id} moved to position ${position} of ${total}`,
          }}
          openRowId={openRowId}
          highlightedRowId={highlightedRowId}
          className={
            // The sheet's one full-width body cell is its empty message: ours, or its own "No rows match
            // the filters", so both sit left-aligned on one compact line instead of centred and padded.
            `transition-opacity [&_[role=cell][style*=grid-column]]:h-8 [&_[role=cell][style*=grid-column]]:py-0 [&_[role=cell][style*=grid-column]]:text-left ${loading && loaded?.rows ? 'opacity-60' : ''}`
          }
        />
      </div>

      <FieldSettingsDrawer
        object={def.name}
        fields={def.fields}
        editing={editingField}
        hasRecords={total > 0}
        onClose={closeFieldSettings}
        onChanged={() => {
          setSchemaReload((n) => n + 1);
          void client.invalidateQueries({ queryKey: ['objects'] });
        }}
      />

      <AddFieldDrawer
        object={def.name}
        label={label}
        open={addingField}
        hasRecords={total > 0}
        onClose={closeAddField}
        onAdded={() => {
          closeAddField();
          void client.invalidateQueries({ queryKey: ['objects'] });
          setSchemaReload((n) => n + 1);
        }}
      />

      <Drawer open={drawerOpen} onOpenChange={(isOpen) => !isOpen && !saving && closeDrawer()}>
        <DrawerContent>
          <DrawerHeader>
            {editing && (
              <p className="text-xs font-medium text-muted-foreground">{def.label} details</p>
            )}
            <DrawerTitle>{editing ? recordLabel(def, editing) : `Add ${label}`}</DrawerTitle>
            <DrawerDescription>
              {editing
                ? 'Update details, manage relationships, and review activity.'
                : `Fill in the details of the new ${label}.`}
            </DrawerDescription>
          </DrawerHeader>
          {formError && (
            <Alert variant="destructive">
              <AlertCircle aria-hidden />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
          <DrawerBody>
            <RecordForm
              id="record-form"
              fields={def.fields}
              values={values}
              errors={errors}
              onChange={(name, value) => setValues((current) => ({ ...current, [name]: value }))}
              members={people.members}
              onSubmit={save}
            />
            {editing && linkProblem?.recordId === editing.id ? (
              <div
                role="alert"
                className="mt-6 space-y-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3"
              >
                <p className="text-sm font-medium">Could not load linked records</p>
                <p className="text-xs text-destructive">{linkProblem.message}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void linksQuery.refetch();
                  }}
                >
                  Retry links
                </Button>
              </div>
            ) : (
              <RecordLinks
                associations={def.associations ?? []}
                value={links}
                loading={editing !== undefined && linksFor !== editing.id}
                onChange={(name, linked) => setLinks((current) => ({ ...current, [name]: linked }))}
              />
            )}
            {editing && (
              <RecordAssignees
                object={def.name}
                recordId={editing.id}
                members={people.members}
                onChanged={() => {
                  invalidateRecords();
                  setReload((n) => n + 1);
                }}
              />
            )}
            {editing && (
              <RecordFiles
                object={def.name}
                recordId={editing.id}
                fields={def.fields}
                properties={editing.properties}
                version={editing.updated_at}
                onChanged={() => {
                  invalidateRecords();
                  setReload((n) => n + 1);
                }}
              />
            )}
            {editing && (ENRICHABLE_OBJECTS as readonly string[]).includes(def.name) && (
              <RecordEnrichment
                object={def.name}
                recordId={editing.id}
                onChanged={() => {
                  invalidateRecords();
                  setReload((n) => n + 1);
                }}
              />
            )}
            {editing && (
              <RecordTimeline
                def={def}
                recordId={editing.id}
                version={editing.updated_at}
                members={people.members}
              />
            )}
          </DrawerBody>
          <DrawerFooter>
            {editing && (
              <div className="mr-auto flex gap-2">
                {confirmingDelete ? (
                  <>
                    <Button variant="destructive" disabled={saving} onClick={remove}>
                      Yes, delete
                    </Button>
                    <Button
                      variant="outline"
                      disabled={saving}
                      onClick={() => setConfirmingDelete(false)}
                    >
                      Keep
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="destructive"
                    disabled={saving}
                    onClick={() => setConfirmingDelete(true)}
                  >
                    Delete
                  </Button>
                )}
              </div>
            )}
            <Button variant="outline" disabled={saving} onClick={closeDrawer}>
              Cancel
            </Button>
            <Button type="submit" form="record-form" disabled={saving}>
              {saving && (
                <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />
              )}
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

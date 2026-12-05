import {
  columnsFor,
  editableFields,
  filterFieldsOf,
  emptyValues,
  formatValue,
  describeFilter,
  describeHistory,
  encodeFilter,
  parseFilters,
  scopeBody,
  editFromField,
  fieldPatchBody,
  fieldTypeLabel,
  keyFromLabel,
  newFieldBody,
  propertiesFromValues,
  searchBody,
  searchableFields,
  valuesFromRecord,
  type FieldDef,
} from './records';

const field = (name: string, type: FieldDef['type'], over: Partial<FieldDef> = {}): FieldDef => ({
  name,
  label: name,
  type,
  required: false,
  unique: false,
  filterable: false,
  read_only: false,
  sensitive: false,
  max_length: null,
  config: {},
  ...over,
});

const fields = [
  field('first_name', 'TEXT', { required: true, filterable: true }),
  field('email', 'EMAIL', { filterable: true }),
  field('amount', 'NUMBER', { filterable: true }),
  field('active', 'BOOLEAN'),
  field('closes', 'TIMESTAMP', { filterable: true }),
  field('stage', 'ENUM', { config: { options: ['new', 'won'] } }),
  field('source', 'TEXT', { read_only: true }),
  field('secret', 'TEXT', { sensitive: true }),
];

describe('form values', () => {
  it('starts blank, skipping read-only fields', () => {
    const values = emptyValues(fields);
    expect(values).toMatchObject({ first_name: '', amount: '', active: false, stage: '' });
    expect('source' in values).toBe(false);
    expect(editableFields(fields).map((f) => f.name)).not.toContain('source');
  });

  it('is filled from a record, turning timestamps into dates', () => {
    const values = valuesFromRecord(fields, {
      first_name: 'Ada',
      amount: 1200.5,
      active: true,
      closes: '2026-12-31T00:00:00.000Z',
    });
    expect(values).toMatchObject({
      first_name: 'Ada',
      amount: '1200.5',
      active: true,
      closes: '2026-12-31',
      email: '',
      stage: '',
    });
  });
});

describe('propertiesFromValues', () => {
  const values = {
    first_name: ' Ada ',
    email: '',
    amount: '1200.5',
    active: true,
    closes: '2026-12-31',
    stage: '',
    secret: '',
  };

  it('trims text, converts numbers and leaves blanks out when creating', () => {
    expect(propertiesFromValues(fields, values, 'create')).toEqual({
      first_name: 'Ada',
      amount: 1200.5,
      active: true,
      closes: '2026-12-31',
      // email, stage and secret are blank, so absent
    });
  });

  it('clears blank fields when updating, so emptying an input removes the value', () => {
    const update = propertiesFromValues(fields, values, 'update');
    expect(update['email']).toBeNull();
    expect(update['stage']).toBeNull();
    expect(update['first_name']).toBe('Ada');
  });

  it('never sends read-only fields, and always sends a checkbox', () => {
    const create = propertiesFromValues(
      fields,
      { ...values, source: 'import', active: false },
      'create',
    );
    expect('source' in create).toBe(false);
    expect(create['active']).toBe(false);
  });
});

describe('formatValue', () => {
  it('formats each kind of value, and shows nothing for a missing one', () => {
    expect(formatValue(fields[2], 1234.567)).toBe(
      new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(1234.567),
    );
    expect(formatValue(fields[3], true)).toBe('Yes');
    expect(formatValue(fields[3], false)).toBe('No');
    expect(formatValue(fields[4], '2026-12-31T00:00:00.000Z')).toMatch(/2026/);
    expect(formatValue(fields[0], null)).toBe('');
    expect(formatValue(fields[0], undefined)).toBe('');
    expect(formatValue(fields[4], 'not a date')).toBe('not a date');
  });

  it("shows a date as stored, whatever the viewer's time zone", () => {
    expect(formatValue(fields[4], '2026-12-31T00:00:00.000Z')).toMatch(/31/);
  });
});

describe('search and columns', () => {
  it('searches only filterable text fields, any of which may match', () => {
    expect(searchableFields(fields).map((f) => f.name)).toEqual(['first_name', 'email']);
    const body = searchBody(fields, 'ada', 2, 20, { field: 'amount', direction: 'desc' });
    expect(body.filter_groups).toEqual([
      { filters: [{ field_path: 'first_name', operator: 'CONTAINS', value: 'ada' }] },
      { filters: [{ field_path: 'email', operator: 'CONTAINS', value: 'ada' }] },
    ]);
    expect(body.pagination).toEqual({ page: 2, page_size: 20 });
    expect(body.sort).toEqual({ field: 'amount', direction: 'DESC' });
    expect('sort' in searchBody(fields, 'ada', 1, 20, null)).toBe(false);
  });

  it('shows every field except sensitive ones', () => {
    expect(columnsFor(fields).map((f) => f.name)).not.toContain('secret');
    expect(columnsFor(fields)).toHaveLength(fields.length - 1);
  });
});

describe('keyFromLabel', () => {
  it('makes a key from a label', () => {
    expect(keyFromLabel('Lead source')).toBe('lead_source');
    expect(keyFromLabel('  Année – du contrat! ')).toBe('annee_du_contrat');
    expect(keyFromLabel('2nd phone')).toBe('f_2nd_phone');
    expect(keyFromLabel('!!!')).toBe('');
  });
});

describe('newFieldBody', () => {
  const base = {
    label: ' Source ',
    name: 'source',
    type: 'TEXT' as const,
    required: false,
    unique: false,
    filterable: true,
    description: '',
    choices: [],
  };
  it('trims the label and sends no config for a plain field', () => {
    expect(newFieldBody(base)).toEqual({
      name: 'source',
      label: 'Source',
      type: 'TEXT',
      required: false,
      unique: false,
      filterable: true,
    });
  });
  it('lists the choices once each, without blanks, with their colours, for a choice field only', () => {
    const choices = [
      { name: 'a', color: 'red' },
      { name: '', color: 'blue' },
      { name: ' b ', color: '' },
      { name: 'a', color: 'green' },
    ];
    expect(newFieldBody({ ...base, type: 'ENUM', choices }).config).toEqual({
      options: ['a', 'b'],
      colors: { a: 'red' },
    });
    expect(newFieldBody({ ...base, choices })).not.toHaveProperty('config');
  });
  it('says a choice field holds several, and then cannot be required to be unique', () => {
    const choices = [{ name: 'a', color: '' }];
    const several = newFieldBody({ ...base, type: 'ENUM', many: true, unique: true, choices });
    expect(several.config).toEqual({ options: ['a'], colors: {}, many: true });
    expect(several.unique).toBe(false);
    expect(newFieldBody({ ...base, type: 'ENUM', many: false, choices }).config).toEqual({
      options: ['a'],
      colors: {},
    });
  });
  it('sends the description, trimmed, for any field, and nothing when it is empty', () => {
    expect(newFieldBody({ ...base, description: '  Where it came from ' }).config).toEqual({
      description: 'Where it came from',
    });
    expect(newFieldBody({ ...base, description: '   ' })).not.toHaveProperty('config');
  });
});

describe('fieldPatchBody', () => {
  const stage = field('stage', 'ENUM', {
    label: 'Stage',
    filterable: false,
    config: { options: ['a', 'b'] },
  });
  it('is empty when nothing changed', () => {
    expect(fieldPatchBody(stage, editFromField(stage))).toEqual({});
  });
  it('holds only what changed', () => {
    expect(
      fieldPatchBody(stage, { ...editFromField(stage), label: ' Phase ', filterable: true }),
    ).toEqual({ label: 'Phase', filterable: true });
    expect(fieldPatchBody(stage, { ...editFromField(stage), required: true })).toEqual({
      required: true,
    });
  });
  it('sends choices once each with their colours, and only for a choice field', () => {
    const edit = editFromField(stage);
    expect(
      fieldPatchBody(stage, {
        ...edit,
        choices: [...edit.choices, { name: 'c', color: 'teal' }, { name: 'c', color: 'pink' }],
      }),
    ).toEqual({ config: { options: ['a', 'b', 'c'], colors: { c: 'teal' } } });
    const text = field('notes', 'TEXT');
    expect(
      fieldPatchBody(text, { ...editFromField(text), choices: [{ name: 'x', color: '' }] }),
    ).toEqual({});
  });
  it('sends colours alone when only a colour changed, and the new order when choices moved', () => {
    const edit = editFromField(stage);
    expect(
      fieldPatchBody(stage, {
        ...edit,
        choices: [{ name: 'a', color: 'red' }, edit.choices[1]],
      }),
    ).toEqual({ config: { colors: { a: 'red' } } });
    expect(
      fieldPatchBody(stage, { ...edit, choices: [edit.choices[1], edit.choices[0]] }),
    ).toEqual({ config: { options: ['b', 'a'], colors: {} } });
  });
  it('sends how many a choice field holds only when that changed', () => {
    const one = editFromField(stage);
    expect(fieldPatchBody(stage, { ...one, many: true })).toEqual({ config: { many: true } });
    const several = field('tags', 'ENUM', { config: { options: ['a'], many: true } });
    expect(fieldPatchBody(several, editFromField(several))).toEqual({});
    expect(fieldPatchBody(several, { ...editFromField(several), many: false })).toEqual({
      config: { many: false },
    });
  });
  it('sends the description when it changes, and an empty one to remove it', () => {
    const described = field('stage', 'ENUM', { config: { options: ['a'], description: 'Where it is' } });
    expect(
      fieldPatchBody(described, { ...editFromField(described), description: ' Where it stands ' }),
    ).toEqual({ config: { description: 'Where it stands' } });
    expect(fieldPatchBody(described, { ...editFromField(described), description: '' })).toEqual({
      config: { description: '' },
    });
  });
});

describe('describeHistory', () => {
  const def = {
    fields: [
      field('stage', 'ENUM', { label: 'Stage' }),
      field('due', 'TIMESTAMP', { label: 'Due' }),
      field('vip', 'BOOLEAN', { label: 'VIP' }),
    ],
    associations: [
      {
        name: 'company',
        label: 'Companies',
        singular_label: 'Company',
        target: 'company',
        many: true,
        side: 'forward' as const,
        field: 'companies',
      },
    ],
  };
  const entry = (
    action: 'CREATE' | 'UPDATE' | 'DELETE',
    changes: Record<string, { old: unknown; new: unknown }> = {},
  ) => ({
    id: '1',
    action,
    changes,
    actor_type: 'USER',
    actor_id: '7',
    created_at: '2026-11-17T00:00:00.000Z',
  });

  it('says what was created or deleted', () => {
    expect(describeHistory(def, entry('CREATE', { stage: { old: null, new: 'lead' } }))).toEqual([
      'Created',
    ]);
    expect(describeHistory(def, entry('DELETE'))).toEqual(['Deleted']);
  });

  it("puts a field change in words, with the field's label", () => {
    expect(
      describeHistory(
        def,
        entry('UPDATE', {
          stage: { old: 'lead', new: 'won' },
          due: { old: null, new: '2027-01-15T00:00:00.000Z' },
          vip: { old: false, new: true },
        }),
      ),
    ).toEqual(['Stage: lead → won', 'Due: empty → 2027-01-15', 'VIP: No → Yes']);
  });

  it('says who a record was shared with or no longer shared with', () => {
    const people = { '8': 'Sam' };
    expect(
      describeHistory(
        def,
        entry('UPDATE', { shared_with: { old: null, new: 'user:8:READ' } }),
        people,
      ),
    ).toEqual(['Shared with Sam (can view)']);
    expect(
      describeHistory(
        def,
        entry('UPDATE', { shared_with: { old: 'team:3:WRITE', new: null } }),
        people,
      ),
    ).toEqual(['Stopped sharing with a team (can edit)']);
  });

  it('says how many records were linked and unlinked, from either end', () => {
    expect(
      describeHistory(
        def,
        entry('UPDATE', { 'associations.company': { old: ['1'], new: ['1', '2', '3'] } }),
      ),
    ).toEqual(['Companies: linked 2']);
    expect(
      describeHistory(
        def,
        entry('UPDATE', { 'associations.company': { old: ['1', '2'], new: ['2'] } }),
      ),
    ).toEqual(['Companies: unlinked 1']);
    expect(
      describeHistory(def, entry('UPDATE', { 'associations.company': { old: null, new: '9' } })),
    ).toEqual(['Companies: linked 1']);
    expect(
      describeHistory(def, entry('UPDATE', { 'associations.company': { old: '9', new: null } })),
    ).toEqual(['Companies: unlinked 1']);
  });

  it('falls back to the key for a field that has since been removed', () => {
    expect(describeHistory(def, entry('UPDATE', { gone: { old: 'a', new: 'b' } }))).toEqual([
      'gone: a → b',
    ]);
  });
});

describe('column filters', () => {
  const fields = [
    field('name', 'TEXT', { label: 'Name', filterable: true }),
    field('amount', 'NUMBER', { label: 'Amount', filterable: true }),
    field('stage', 'ENUM', { label: 'Stage', filterable: true }),
    field('vip', 'BOOLEAN', { label: 'VIP', filterable: true }),
    field('notes', 'TEXT', { label: 'Notes' }), // not filterable
  ];

  it('round-trips through the URL form, values with ~ included', () => {
    const f = { field: 'name', op: 'CONTAINS' as const, value: 'a~b' };
    expect(encodeFilter(f)).toBe('name~CONTAINS~a~b');
    expect(parseFilters([encodeFilter(f)], fields)).toEqual([f]);
  });

  it('leaves out what cannot be honoured', () => {
    expect(
      parseFilters(
        [
          'nothing~EQUALS~x',
          'notes~EQUALS~x',
          'amount~CONTAINS~1',
          'amount~GREATER_THAN~abc',
          'name~CONTAINS~',
          'vip~EQUALS~maybe',
          'garbage',
          'stage~EQUALS~won',
        ],
        fields,
      ),
    ).toEqual([{ field: 'stage', op: 'EQUALS', value: 'won' }]);
  });

  it('needs no value for emptiness', () => {
    expect(parseFilters(['name~IS_NULL~'], fields)).toEqual([
      { field: 'name', op: 'IS_NULL', value: '' },
    ]);
  });

  it('puts every filter into every search group, so both must hold', () => {
    const body = searchBody(
      [
        field('name', 'TEXT', { filterable: true }),
        field('city', 'TEXT', { filterable: true }),
        field('amount', 'NUMBER', { filterable: true }),
      ],
      'ada',
      1,
      100,
      null,
      [{ field: 'amount', op: 'GREATER_THAN', value: '5' }],
    );
    expect(body.filter_groups).toHaveLength(2); // searched in each text field
    for (const group of body.filter_groups)
      expect(group.filters.at(-1)).toEqual({
        field_path: 'amount',
        operator: 'GREATER_THAN',
        value: 5,
      });
  });

  it('filters without a search text in a single group', () => {
    const body = searchBody(fields, '', 1, 100, null, [
      { field: 'vip', op: 'EQUALS', value: 'true' },
      { field: 'name', op: 'IS_NULL', value: '' },
    ]);
    expect(body.filter_groups).toEqual([
      {
        filters: [
          { field_path: 'vip', operator: 'EQUALS', value: true },
          { field_path: 'name', operator: 'IS_NULL' },
        ],
      },
    ]);
  });

  it('says a filter in words', () => {
    expect(describeFilter(fields, { field: 'stage', op: 'NOT_EQUALS', value: 'won' })).toBe(
      'Stage is not won',
    );
    expect(describeFilter(fields, { field: 'amount', op: 'GREATER_THAN', value: '10' })).toBe(
      'Amount > 10',
    );
    expect(describeFilter(fields, { field: 'vip', op: 'EQUALS', value: 'true' })).toBe(
      'VIP is yes',
    );
    expect(describeFilter(fields, { field: 'name', op: 'IS_NULL', value: '' })).toBe(
      'Name is empty',
    );
  });
});

describe('scopeBody', () => {
  const body = {
    filter_groups: [
      { filters: [{ field_path: 'title', operator: 'CONTAINS', value: 'a' }] },
      { filters: [{ field_path: 'description', operator: 'CONTAINS', value: 'a' }] },
    ],
  };

  it('narrows to records you own in every alternative, so a search cannot widen it', () => {
    const scoped = scopeBody(body, 'owned', '7');
    expect(scoped.filter_groups).toHaveLength(2);
    for (const group of scoped.filter_groups) {
      expect(group.filters).toContainEqual({
        field_path: 'owner_id',
        operator: 'EQUALS',
        value: '7',
      });
    }
  });

  it('asks for the records you are assigned to', () => {
    expect(scopeBody(body, 'assigned', '7')).toEqual({ ...body, assigned_to: 'me' });
  });

  it('leaves everything alone with no scope', () => {
    expect(scopeBody(body, undefined, '7')).toBe(body);
  });
});

describe('link filters in the URL', () => {
  const link = {
    name: 'campaigns', label: 'Campaigns', type: 'LINK', required: false, unique: false, filterable: false,
    read_only: false, sensitive: false, max_length: null, config: { link: 'prospect_campaign', target: 'campaign' },
  } as FieldDef;

  it('honours record ids and emptiness, drops text and bad ids, and names the records', () => {
    expect(parseFilters(['campaigns~IN~["7",null]', 'campaigns~IS_NULL~'], [link])).toEqual([
      { field: 'campaigns', op: 'IN', value: '["7",null]' },
      { field: 'campaigns', op: 'IS_NULL', value: '' },
    ]);
    const reverse = { ...link, name: 'prospects', config: { target: 'prospect' } } as FieldDef;
    expect(parseFilters(['prospects~IS_NULL~'], [reverse])).toEqual([]);
    expect(parseFilters(['campaigns~IN~["x"]', 'campaigns~CONTAINS~a', 'campaigns~EQUALS~7'], [link])).toEqual([]);
    expect(describeFilter([link], { field: 'campaigns', op: 'IN', value: '["7",null]' }, {}, { campaigns: { 7: 'Spring' } })).toBe(
      'Campaigns is any of Spring, (Blank)',
    );
  });
});

describe('fieldTypeLabel', () => {
  it('names the types plainly, a choice field the same whether it holds one or several', () => {
    expect(fieldTypeLabel(field('stage', 'ENUM', { config: { options: ['a'] } }))).toBe('Choice');
    expect(fieldTypeLabel(field('tags', 'ENUM', { config: { options: ['a'], many: true } }))).toBe('Choice');
    expect(fieldTypeLabel(field('owner', 'USER'))).toBe('Member');
  });
});

describe('range and people filters in a URL', () => {
  const fields = [
    field('amount', 'NUMBER', { filterable: true }),
    field('due', 'TIMESTAMP', { filterable: true }),
  ];

  it('keeps at-least and at-most on a number or a date, and drops a date that is not one', () => {
    const kept = parseFilters(
      [
        'amount~GREATER_THAN_OR_EQUAL_TO~3',
        'amount~LESS_THAN_OR_EQUAL_TO~8',
        'due~GREATER_THAN_OR_EQUAL_TO~2026-12-01T00:00:00.000Z',
        'due~LESS_THAN_OR_EQUAL_TO~soon',
        'amount~GREATER_THAN_OR_EQUAL_TO~abc',
      ],
      fields,
    );
    expect(kept.map(encodeFilter)).toEqual([
      'amount~GREATER_THAN_OR_EQUAL_TO~3',
      'amount~LESS_THAN_OR_EQUAL_TO~8',
      'due~GREATER_THAN_OR_EQUAL_TO~2026-12-01T00:00:00.000Z',
    ]);
  });

  it('keeps owner, team and assignee as lists of ids with null for none, and drops the rest', () => {
    const kept = parseFilters(
      [
        'owner_id~IN~["4",null]',
        'team_id~IN~["2"]',
        'assignee~IN~["7"]',
        'owner_id~IN~["abc"]',
        'owner_id~EQUALS~4',
        'assignee~IN~[]',
        'team_id~IN~not json',
      ],
      fields,
    );
    expect(kept.map(encodeFilter)).toEqual([
      'owner_id~IN~["4",null]',
      'team_id~IN~["2"]',
      'assignee~IN~["7"]',
    ]);
  });

  it('says them in words, with names for people and teams', () => {
    const filters = parseFilters(['owner_id~IN~["4",null]', 'team_id~IN~["2"]'], fields);
    expect(describeFilter(fields, filters[0], { '4': 'Priya' }, {}, {})).toBe(
      'Owner is any of Priya, No owner',
    );
    expect(describeFilter(fields, filters[1], {}, {}, { '2': 'Sales' })).toBe('Team is any of Sales');
    const range = parseFilters(['amount~GREATER_THAN_OR_EQUAL_TO~3'], fields)[0];
    expect(describeFilter(fields, range)).toBe('amount ≥ 3');
  });

  it('keeps has-a-file and has-no-file on a file, and a list of members, without searching on', () => {
    const held = [
      field('contract', 'FILE'),
      field('team', 'USER', { config: { many: true } }),
      field('secret', 'FILE', { sensitive: true }),
    ];
    const kept = parseFilters(
      ['contract~IS_NOT_NULL~', 'contract~IS_NULL~', 'contract~EQUALS~1', 'team~IN~["4",null]', 'secret~IS_NULL~'],
      held,
    );
    expect(kept.map(encodeFilter)).toEqual([
      'contract~IS_NOT_NULL~',
      'contract~IS_NULL~',
      'team~IN~["4",null]',
    ]);
    expect(describeFilter(held, kept[0])).toBe('contract has a file');
    expect(describeFilter(held, kept[1])).toBe('contract has no file');
  });
});

describe('filter fields', () => {
  const object = {
    fields: [field('name', 'TEXT', { filterable: true })],
    associations: [
      { name: 'deal_contact', label: 'Deals', singular_label: 'Deal', target: 'deal', many: true, side: 'reverse' as const, field: null },
      { name: 'contact_company', label: 'Company', singular_label: 'Company', target: 'company', many: false, side: 'forward' as const, field: 'company' },
    ],
  };

  it('adds when a record was made and changed, and the other side of each link', () => {
    const named = filterFieldsOf(object).map((f) => [f.name, f.type, f.label]);
    expect(named).toEqual([
      ['name', 'TEXT', 'name'],
      ['created_at', 'TIMESTAMP', 'Created'],
      ['updated_at', 'TIMESTAMP', 'Updated'],
      ['reverse:deal_contact', 'LINK', 'Deals'],
    ]);
  });

  it('lets a URL filter by them, and says them in words', () => {
    const fields = filterFieldsOf(object);
    const kept = parseFilters(
      [
        'reverse:deal_contact~IN~["4"]',
        'reverse:deal_contact~IS_NULL~',
        'created_at~GREATER_THAN_OR_EQUAL_TO~2026-12-01T00:00:00.000Z',
        'reverse:nothing~IS_NULL~',
      ],
      fields,
    );
    expect(kept.map((f) => `${f.field} ${f.op}`)).toEqual([
      'reverse:deal_contact IN',
      'reverse:deal_contact IS_NULL',
      'created_at GREATER_THAN_OR_EQUAL_TO',
    ]);
    expect(describeFilter(fields, kept[0], {}, { 'reverse:deal_contact': { '4': 'Big deal' } })).toBe(
      'Deals is any of Big deal',
    );
    expect(describeFilter(fields, kept[2])).toMatch(/^Created is on or after \d+ \w+ 2026$/);
  });
});

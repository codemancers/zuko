import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails } from '../support/crm-client';
import { connect, openSession } from '../support/mcp-client';

/**
 * Tasks worked through the harness MCP the way an AI client does it for the person who connected it: find what is assigned to you,
 * set its status, comment, hand it in with an outcome; a person reviews. Plus the scopes each tool asks for.
 *
 *   Acme: owner (reviews), alice (member, does the work)
 */
const run = Date.now().toString(36);
const suffix = `-${run}@tasksmcp.test`;
const slug = `tasksmcp-${run}`;
const mk = (name: string) => new User(name, `${name}${suffix}`);
const owner = mk('owner');
const alice = mk('alice');
const SCOPES = 'records:read records:write comments:read comments:write directory:read schema:read';

type Tool = (name: string, args?: Record<string, unknown>) => Promise<{ isError: boolean; data: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any

function ok(reply: { status: number; data?: unknown }) {
  if (reply.status !== 200) throw new Error(`${reply.status}: ${JSON.stringify(reply.data)}`);
  return reply.data as any; // eslint-disable-line @typescript-eslint/no-explicit-any
}
const win = async (call: Tool, name: string, args: Record<string, unknown>) => {
  const reply = await call(name, args);
  if (reply.isError) throw new Error(`${name}: ${JSON.stringify(reply.data)}`);
  return reply.data;
};

beforeAll(async () => {
  for (const user of [owner, alice]) ok(await user.signUp());
  await verifyEmails(suffix);
  const org = ok(await owner.post('/auth/organization/create', { name: 'Tasks MCP', slug })).id;
  const invite = ok(
    await owner.post('/auth/organization/invite-member', { email: alice.email, role: 'member', organizationId: org }),
  );
  ok(await alice.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
  ok(await alice.signIn());
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, [slug], `e2e-tasksmcp-${run}-`);
}, 60_000);

describe('tasks through MCP', () => {
  it('publishes the task tools and the skill, and every tool the skill names exists', async () => {
    const mcp = await openSession((await connect(owner, `e2e-tasksmcp-${run}-discover`, SCOPES)).accessToken);
    try {
      const tools = new Set((await mcp.tools()).map((t) => t.name));
      for (const name of ['assign_record', 'unassign_record', 'list_assignments']) {
        expect(tools.has(name), `tool ${name}`).toBe(true);
      }
      const filter = (await mcp.tools()).find((t) => t.name === 'filter_records')!;
      expect(Object.keys((filter.inputSchema as { properties: object }).properties)).toContain('assigned_to');

      const uri = 'skill://manage-task/SKILL.md';
      expect((await mcp.client.listResources()).resources.map((r) => r.uri)).toContain(uri);
      const text = ((await mcp.client.readResource({ uri })).contents[0] as { text: string }).text;
      expect(text).toMatch(/^---\nname: manage-task\n/);
      const named = [...text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]);
      const toolNames = named.filter((n) => /^(list|get|create|update|delete|add|link|unlink|filter|describe|assign|unassign)_/.test(n));
      expect(toolNames).toEqual(expect.arrayContaining(['update_record', 'assign_record', 'filter_records']));
      for (const name of new Set(toolNames)) expect(tools.has(name), `tool ${name}`).toBe(true);
      // The links it names are real.
      const links = (await mcp.call('describe_object_type', { object: 'task' })).data.associations.map((a: { name: string }) => a.name);
      for (const name of new Set(named.filter((n) => /^task_(contact|company|deal|prospect|lead|campaign)$/.test(n)))) {
        expect(links, `link ${name}`).toContain(name);
      }
    } finally {
      await mcp.close();
    }
  });

  it('is assigned by one person, worked by another, and reviewed by the first', async () => {
    const o = await openSession((await connect(owner, `e2e-tasksmcp-${run}-owner`, SCOPES)).accessToken);
    const a = await openSession((await connect(alice, `e2e-tasksmcp-${run}-alice`, SCOPES)).accessToken);
    const own = o.call as Tool;
    const hers = a.call as Tool;
    try {
      const task = (await win(own, 'create_record', { object: 'task', properties: { title: 'Prepare the renewal brief', status: 'todo', priority: 'high' } })).id as string;
      expect((await hers('get_record', { object: 'task', id: task })).isError).toBe(true); // not hers yet
      const aliceId = (await win(own, 'list_members', {})).results.find((m: { email: string }) => m.email === alice.email).user_id as string;
      await win(own, 'assign_record', { object: 'task', id: task, user_id: aliceId });
      await win(own, 'assign_record', { object: 'task', id: task, user_id: owner.id, role: 'REVIEWER' });

      // Alice finds it among her tasks, starts it, says what she is doing, and hands it in.
      const mine = (await win(hers, 'filter_records', { object: 'task', filter_groups: [], assigned_to: 'me' })).results.map((r: { id: string }) => r.id);
      expect(mine).toContain(task);
      expect((await win(hers, 'update_record', { object: 'task', id: task, properties: { status: 'in_progress' } })).properties.status).toBe('in_progress');
      await win(hers, 'add_comment', { object: 'task', id: task, body: 'Pulling the contract dates now.' });
      const submitted = await win(hers, 'update_record', { object: 'task', id: task, properties: { status: 'in_review', outcome: 'Renewal is due 1 March; two clauses need legal review.' } });
      expect(submitted.properties).toMatchObject({ status: 'in_review', outcome: 'Renewal is due 1 March; two clauses need legal review.' });

      // The reviewer sees the outcome in the timeline and closes it.
      const activity = (await win(own, 'get_record_activity', { object: 'task', id: task })).results;
      expect(JSON.stringify(activity)).toContain('Pulling the contract dates now.');
      expect((await win(own, 'update_record', { object: 'task', id: task, properties: { status: 'done' } })).properties.status).toBe('done');
    } finally {
      await o.close();
      await a.close();
    }
  }, 30_000);

  it('asks for the write scope to assign, and the read scope to look', async () => {
    const full = await openSession((await connect(owner, `e2e-tasksmcp-${run}-full`, SCOPES)).accessToken);
    const task = (await win(full.call as Tool, 'create_record', { object: 'task', properties: { title: 'Scope check' } })).id as string;
    await full.close();
    const readOnly = await openSession((await connect(owner, `e2e-tasksmcp-${run}-read`, 'records:read')).accessToken);
    const call = readOnly.call as Tool;
    try {
      expect((await call('list_assignments', { object: 'task', id: task })).isError).toBe(false);
      for (const [name, args] of [
        ['assign_record', { object: 'task', id: task, user_id: owner.id }],
        ['unassign_record', { object: 'task', id: task, user_id: owner.id }],
      ] as const) {
        // The server refuses the call itself for want of the write scope; the client throws.
        await expect(call(name, args)).rejects.toThrow(/403|forbidden|scope/i);
      }
    } finally {
      await readOnly.close();
    }
  });
});

# Source references

Records can come from an outside system (Apollo, say). A **source** is that system's own ids for the
record plus the response it gave, kept apart from the record's properties. Zuko knows nothing about
Apollo here: the caller (for example Hermes) talks to the provider, maps its fields, and sends the
result. Zuko's part is to find the record by the provider's ids, never duplicate it, and only add to
what people already entered.

Nothing in this path calls a provider, so importing costs no credits. `enrich_record` is the separate
tool that does, and it now stores its response through the same code.

## Identity

Within an organization, a provider id names one record.

| | |
|---|---|
| `provider` | lowercase name of the system, e.g. `apollo` |
| `subject` | `PERSON` (prospect, lead, contact), `ORGANIZATION` (company), `CAMPAIGN` (campaign). Must fit the object, or `SOURCE_SUBJECT_MISMATCH` |
| `id` | the provider's id: an Apollo **Contact** id, or a **Sequence** id |
| `secondary_id` | optional second id for the same thing: the Apollo **person** id behind a Contact |

Both ids are kept separately and either finds the record. A missing `secondary_id` is fine; a later
response that brings one fills it in.

A record is found in this order, and the first rule that fits wins:

1. The record named by `record_id`, if the item gives one.
2. The one record holding either id (`id` or `secondary_id`, in either column, so a person id saved as
   the id by an earlier `enrich_record` still matches).
3. `match.verified_email`: the one record of that object with that email. Only an email the provider
   has verified counts. **A name never matches.**
4. Otherwise the record is created.

It is a **conflict**, returned as `outcome: "conflicted"` with a reason and the candidates the caller
may read, and nothing is changed, when:

- `ids_point_to_different_records`: the ids belong to two records.
- `ids_belong_to_other_record`: `record_id` was given but the ids belong to another record.
- `email_matches_several_records`: the verified email is on more than one record.
- `record_has_different_source_id`: the record found already has a different id from this provider
  (including an email match to a record that is someone else in the provider's eyes).

Contact lists, account lists and sequences are different subjects and are never related by name.

## Writing

Send `source` with a record write; it is the existing create/update, so permissions, validation,
uniqueness, history and owner rules are the same ones.

- **Batch (REST):** `POST /api/v1/objects/:object/records/batch` with `{ "items": [...] }`, up to 200
  items. Each item runs in its own transaction, one after another; one bad item never fails the batch.
- **One record:** `source` on `POST /api/v1/objects/:object/records` (found or created) or on
  `PATCH .../records/:id` (attach to that record). MCP: the `source` argument of `create_record` and
  `update_record`.

Item:

```json
{
  "record_id": "optional: attach to this record",
  "properties": { "first_name": "Ada", "email": "ada@example.com", "job_title": "CTO" },
  "restrictions": { "do_not_email": true },
  "owner_id": "optional member id",
  "source": {
    "provider": "apollo", "subject": "PERSON",
    "id": "<apollo contact id>", "secondary_id": "<apollo person id>",
    "payload": { "...the response as received..." },
    "fetched_at": "2026-11-20T10:00:00Z",
    "match": { "verified_email": "ada@example.com" }
  },
  "links": [{
    "association": "prospect_campaign",
    "target": { "source": { "provider": "apollo", "subject": "CAMPAIGN", "id": "<sequence id>" } },
    "meta": { "status": "active", "added_at": "2026-01-02" }
  }]
}
```

What Zuko enforces, whatever the caller sends:

- **Fill only empty fields.** A property the record already has is never replaced; the provider's
  version stays in the payload. (To change a value, use a normal update.)
- **Restrictions only tighten.** `restrictions` names boolean fields to set to `true`
  (unsubscribed, do-not-call, bounced). Their value can only be `true`, so nothing is ever cleared,
  and a `false` in `properties` does not loosen a `true`. Leave a restriction out when the source does
  not say it: absence is not consent. The organization decides which boolean fields it keeps; a name
  that is not a boolean field of the object is refused.
- **Campaigns stay paused.** A campaign made from a source is created `paused`, and `status` from a
  source is ignored on reuse. Activating is a person's choice. The provider's active state is in the
  payload.
- **Links.** `links` add the association (the person holds it, e.g. `prospect_campaign`) with `meta`
  kept on the link (replaced by the latest sent). The target is a record id or a source reference. If
  the target is not loaded yet, that link is `unresolved` and the rest still saves; send the item
  again after loading it. Load sequences first, then contacts.
- **Nothing is sent or logged as sent.** Messages are not touched; history records property changes
  only, never the payload.
- **Owner.** The caller picks `owner_id` (find members with `list_members`); it is checked against the
  caller's own write scope, so a member cannot hand a record outside their reach. On reuse the owner is
  not changed.

Result per item:

```json
{ "index": 0, "outcome": "created | reused | updated | conflicted | error",
  "record_id": "123", "enrichment": "appended | unchanged | none",
  "links": [{ "association": "prospect_campaign", "target_record_id": "45", "outcome": "created | reused | unresolved | conflicted | error" }],
  "conflict": { "reason": "...", "message": "...", "candidates": ["..."] } }
```

plus a `summary` count of each outcome. Sending a batch again is how an interrupted run is finished:
items already done come back `reused` and nothing is duplicated.

## Several enrichments

A record may be enriched again as the provider's data changes, and nothing is thrown away. Each
distinct payload (hashed on its content, key order ignored) is one row. The same payload again adds
nothing (`unchanged`); a changed one is appended (`appended`). The newest by `fetched_at` is current,
so a backfill passes the real `fetched_at` and older data cannot displace newer.

## Reading back

`get_sources` (MCP) or `POST /api/v1/sources/query`:

```json
{ "record_ids": ["123"], "include_payload": false, "history": false }
{ "sources": [{ "provider": "apollo", "subject": "PERSON", "id": "<either id>" }] }
```

Returns, per readable record, its sources (ids, `payload_hash`, `fetched_at`, `current`), the payload
only with `include_payload`, every earlier response only with `history`. The `sources` form is the
crosswalk from the provider's ids to Zuko ids; ids no readable record holds come back in `unmatched`.
Only records the caller may read appear.

## Migration and compatibility

`20261201120000_record_source_references` is additive:

- `record_enrichment`: `secondary_external_id`, `payload_hash` (null on existing rows, so the first
  re-send of an old payload adds one row), the `CAMPAIGN` subject, lookup indexes.
- **The unique key on `(record_id, provider, subject)` is dropped**, so a record keeps every
  enrichment. `GET /objects/:object/records/:id/enrichment` still returns the newest of each
  provider and subject, as before.
- `association.meta` (nullable JSON).

## Known limits

- **No unique index on a provider id.** Duplicates are prevented by checking before writing, which is
  safe for batches sent one after another. Two writers importing the same ids at the same moment can
  both create a record. Run one importer at a time; add a unique index if that ever changes.
- Batches are REST only; MCP has single-record `source` on `create_record` / `update_record`.
- A restriction needs a boolean field on the object; the standard objects have none, so create them
  (for example `do_not_email`, `do_not_call`) before importing.
- Link `meta` is replaced by the latest sent, not merged.

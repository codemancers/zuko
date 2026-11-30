'use client';

import { useState } from 'react';

type Source = 'zuko' | 'ai' | 'outreach' | 'twilio';

type Item = {
  source: Source;
  icon: string;
  title: string;
  detail: string;
  tag: string;
  tagClass: string;
  time: string;
};

const ITEMS: Item[] = [
  {
    source: 'twilio',
    icon: 'TW',
    title: 'Call, 4m 12s',
    detail: 'Sam picked up and asked about pricing.',
    tag: 'Twilio · planned preview',
    tagClass: 'plan',
    time: '09:41',
  },
  {
    source: 'outreach',
    icon: 'OR',
    title: 'Email 2 of 4 opened',
    detail: 'Intro sequence · opened 3 times.',
    tag: 'Outreach · planned preview',
    tagClass: 'plan',
    time: '09:12',
  },
  {
    source: 'ai',
    icon: 'AI',
    title: 'Task created: Send pricing',
    detail: 'Assigned to Maya by the assistant.',
    tag: 'MCP',
    tagClass: 'ok',
    time: '09:02',
  },
  {
    source: 'outreach',
    icon: 'OR',
    title: 'Email 1 sent',
    detail: 'Intro sequence · step 1 of 4.',
    tag: 'Outreach · planned preview',
    tagClass: 'plan',
    time: 'Yesterday',
  },
  {
    source: 'zuko',
    icon: 'ZK',
    title: 'Stage changed to Qualified',
    detail: 'Lead → Qualified, by Maya.',
    tag: 'USER',
    tagClass: '',
    time: 'Yesterday',
  },
  {
    source: 'zuko',
    icon: 'ZK',
    title: 'Comment added',
    detail: '"Budget confirmed, send the deck."',
    tag: 'USER',
    tagClass: '',
    time: 'Mon',
  },
];

const FILTERS: { key: 'all' | Source; label: string }[] = [
  { key: 'all', label: 'All activity' },
  { key: 'zuko', label: 'Zuko' },
  { key: 'ai', label: 'AI' },
  { key: 'outreach', label: 'Outreach' },
  { key: 'twilio', label: 'Twilio' },
];

const FAN = [
  { done: true, text: 'Zuko: found the deal and owner', tag: 'today' },
  { done: false, text: 'Outreach: enroll in Intro sequence', tag: 'planned' },
  { done: false, text: 'Twilio: schedule a call', tag: 'planned' },
  { done: true, text: 'Zuko: log it in the audit trail', tag: 'today' },
];

export function UnifiedRecord() {
  const [filter, setFilter] = useState<'all' | Source>('all');
  const visible = ITEMS.filter((i) => filter === 'all' || i.source === filter);

  return (
    <div className="uni">
      <div className="rec">
        <div className="rh">
          <span className="big">S</span>
          <div>
            <b>Sam Reyes</b>
            <small>CFO at Northwind · Qualified</small>
          </div>
          <span className="pill">Owner: Maya</span>
        </div>
        <fieldset className="tabs">
          <legend className="sr">Filter activity by source</legend>
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </fieldset>
        <ul className="tl">
          {visible.map((item) => (
            <li key={item.time + item.title}>
              <span className={`ic ${item.source}`}>{item.icon}</span>
              <div>
                <strong>{item.title}</strong>
                <span className="d">{item.detail}</span>
                <span className={`tg ${item.tagClass}`}>{item.tag}</span>
              </div>
              <time>{item.time}</time>
            </li>
          ))}
        </ul>
      </div>

      <div className="sidec">
        <div className="req">
          <h4>One request</h4>
          <div className="bub">Follow up with Sam today. Email, then call if he opens it.</div>
          <div className="fan">
            {FAN.map((f) => (
              <div key={f.text} className={f.done ? undefined : 'plan'}>
                <b>{f.done ? '✓' : '○'}</b>
                <span>{f.text}</span>
                <span className={`tg ${f.done ? 'ok' : 'plan'}`}>{f.tag}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="note2">
          Preview. Zuko records, tasks and AI activity work today. Outreach and Twilio items are
          mockups of what the integrations will show; they aren&apos;t built yet.
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';

const DEALS = [
  ['Brightpath Co', 'Priya', 'Proposal'],
  ['Northwind', 'Maya', 'Qualified'],
  ['Lumen Labs', 'Dev', 'Proposal'],
  ['Kestrel', 'Priya', 'Lead'],
  ['Oakline', 'Maya', 'Negotiation'],
  ['Harbor & Pine', 'Dev', 'Lead'],
];

export function ScopeDemo() {
  const [admin, setAdmin] = useState(false);
  const rows = DEALS.filter(([, owner]) => admin || owner === 'Maya');

  return (
    <div className="panel">
      <div className="ph">
        <span>SAME QUESTION, DIFFERENT ANSWER</span>
        <fieldset className="switch">
          <legend className="sr">Ask as</legend>
          <button type="button" aria-pressed={!admin} onClick={() => setAdmin(false)}>
            Maya (rep)
          </button>
          <button type="button" aria-pressed={admin} onClick={() => setAdmin(true)}>
            Admin
          </button>
        </fieldset>
      </div>
      <div className="qq">
        <b>&quot;Show my open deals&quot;</b>
      </div>
      <table>
        <tbody>
          {rows.map(([name, owner, stage]) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{owner}</td>
              <td>
                <span className="st l">{stage}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="foot">
        {admin
          ? 'Admin scope: all 6 deals.'
          : "Maya's scope: her own 2 deals. Her assistant sees the same 2."}
      </div>
    </div>
  );
}

export function Product() {
  return (
    <section id="loop">
      <div className="head c">
        <span className="eyebrow">Product</span>
        <h2>Prospect. Reach. Win.</h2>
        <p className="lead">
          One workspace for the whole sales loop, with an assistant that does the legwork.
        </p>
      </div>
      <div className="bento">
        <div className="cell">
          <span className="no">Step 1</span>
          <h3>Prospect</h3>
          <p>
            Keep leads, contacts and companies in objects you define. Link them, segment them and see
            who to talk to.
          </p>
          <div className="mini">
            <div className="r">
              <span className="g">Harbor &amp; Pine</span>
              <span className="tg em">No owner</span>
              <span className="tg">Austin</span>
            </div>
            <div className="r">
              <span className="g">Kestrel Labs</span>
              <span className="tg em">No owner</span>
              <span className="tg">Austin</span>
            </div>
            <div className="r">
              <span className="g">Tidewater Group</span>
              <span className="tg">Priya</span>
              <span className="tg">Dallas</span>
            </div>
          </div>
        </div>

        <div className="cell">
          <span className="no">Step 2</span>
          <h3>Reach</h3>
          <p>
            Run campaigns, create tasks and assign teammates. Sequences and calling will connect
            through the tools you already use.
          </p>
          <div className="mini">
            <div className="r" style={{ display: 'grid', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Q1 Austin campaign</span>
                <span className="tg ok">12 people</span>
              </div>
              <div className="bar">
                <i style={{ width: '64%' }} />
              </div>
            </div>
            <div className="r">
              <span className="cb on" />
              <span className="g">Call Northwind</span>
              <span className="tg plan">Twilio</span>
            </div>
            <div className="r">
              <span className="cb" />
              <span className="g">Send intro sequence</span>
              <span className="tg plan">Outreach</span>
            </div>
          </div>
        </div>

        <div className="cell">
          <span className="no">Step 3</span>
          <h3>Win</h3>
          <p>
            Move deals through your stages, discuss on the record, and see every change in one audit
            trail.
          </p>
          <div className="mini">
            <div className="kan">
              <div>
                <small>Lead</small>
                <i />
                <i />
                <i />
              </div>
              <div>
                <small>Qualified</small>
                <i />
                <i className="h" />
              </div>
              <div>
                <small>Proposal</small>
                <i />
                <i />
              </div>
              <div>
                <small>Negotiation</small>
                <i className="h" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

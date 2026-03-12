import { CSSProperties } from 'react';
import { OwnerPayoutRow } from './types';

type ActivityItem = {
  label: string;
  detail: string;
};

export default function LeaderboardDisplay({
  payouts,
  activity,
  onExit,
}: {
  payouts: OwnerPayoutRow[];
  activity: ActivityItem[];
  onExit: () => void;
}) {
  const ranked = [...payouts].sort(
    (a, b) => b.totalPayout - a.totalPayout || b.teamPoints - a.teamPoints
  );

  const leader = ranked[0] || null;

  return (
    <div style={pageStyle}>
      <div style={topBarStyle}>
        <div>
          <div style={eyebrowStyle}>Tournament Display Mode</div>
          <h1 style={titleStyle}>Live Payout Leaderboard</h1>
        </div>

        <button onClick={onExit} style={exitButtonStyle}>
          Exit Display
        </button>
      </div>

      <div style={heroGridStyle}>
        <div style={heroCardStyle}>
          <div style={heroLabelStyle}>Current Leader</div>
          <div style={heroNameStyle}>{leader?.ownerName || '—'}</div>
          <div style={heroSubStyle}>
            Total Payout: ${leader ? leader.totalPayout.toFixed(2) : '0.00'}
          </div>
        </div>

        <div style={heroStatCardStyle}>
          <div style={heroLabelStyle}>Highest Team Points</div>
          <div style={heroValueStyle}>
            {ranked.length > 0
              ? Math.max(...ranked.map((r) => r.teamPoints))
              : 0}
          </div>
        </div>

        <div style={heroStatCardStyle}>
          <div style={heroLabelStyle}>Top Net Profit</div>
          <div style={heroValueStyle}>
            $
            {ranked.length > 0
              ? Math.max(...ranked.map((r) => r.netProfit)).toFixed(2)
              : '0.00'}
          </div>
        </div>
      </div>

      <div style={mainGridStyle}>
        <div style={panelStyle}>
          <div style={panelTitleStyle}>Owner Standings</div>

          <div style={tableWrapStyle}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <Th>#</Th>
                  <Th>Owner</Th>
                  <Th>Team Pts</Th>
                  <Th>AA</Th>
                  <Th>Props</Th>
                  <Th>Total Payout</Th>
                  <Th>Net</Th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((row, index) => (
                  <tr key={row.ownerId} style={rowStyle(index === 0)}>
                    <Td strong>{index + 1}</Td>
                    <Td strong>{row.ownerName}</Td>
                    <Td>{row.teamPoints}</Td>
                    <Td>${row.aaPayout.toFixed(2)}</Td>
                    <Td>${row.propPayout.toFixed(2)}</Td>
                    <Td strong>${row.totalPayout.toFixed(2)}</Td>
                    <Td strong positive={row.netProfit >= 0}>
                      {row.netProfit >= 0 ? '+' : '-'}$
                      {Math.abs(row.netProfit).toFixed(2)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={sidePanelStyle}>
          <div style={panelStyle}>
            <div style={panelTitleStyle}>Recent Activity</div>

            <div style={{ display: 'grid', gap: 12 }}>
              {activity.length === 0 ? (
                <div style={emptyBoxStyle}>No activity yet.</div>
              ) : (
                activity.slice(0, 8).map((item, index) => (
                  <div key={index} style={activityCardStyle}>
                    <div style={activityLabelStyle}>{item.label}</div>
                    <div style={activityDetailStyle}>{item.detail}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div style={panelStyle}>
            <div style={panelTitleStyle}>Top 3 Snapshot</div>

            <div style={{ display: 'grid', gap: 10 }}>
              {ranked.slice(0, 3).map((row, index) => (
                <div key={row.ownerId} style={miniRankCardStyle}>
                  <div style={miniRankNumberStyle}>{index + 1}</div>
                  <div>
                    <div style={miniRankNameStyle}>{row.ownerName}</div>
                    <div style={miniRankSubStyle}>
                      ${row.totalPayout.toFixed(2)} • {row.teamPoints} pts
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th
      style={{
        textAlign: 'left',
        padding: '16px 18px',
        fontSize: 13,
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        color: '#94a3b8',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
      }}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  strong = false,
  positive,
}: {
  children: React.ReactNode;
  strong?: boolean;
  positive?: boolean;
}) {
  return (
    <td
      style={{
        padding: '18px',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        fontWeight: strong ? 700 : 500,
        color:
          typeof positive === 'boolean'
            ? positive
              ? '#86efac'
              : '#fca5a5'
            : '#f8fafc',
        fontSize: 16,
      }}
    >
      {children}
    </td>
  );
}

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  background: 'linear-gradient(135deg, #020617 0%, #0f172a 45%, #111827 100%)',
  color: '#f8fafc',
  padding: 28,
  fontFamily: 'Arial, sans-serif',
};

const topBarStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 24,
};

const eyebrowStyle: CSSProperties = {
  fontSize: 12,
  textTransform: 'uppercase',
  letterSpacing: '0.18em',
  color: '#94a3b8',
  fontWeight: 700,
  marginBottom: 8,
};

const titleStyle: CSSProperties = {
  margin: 0,
  fontSize: 40,
  lineHeight: 1.05,
};

const exitButtonStyle: CSSProperties = {
  padding: '12px 16px',
  borderRadius: 14,
  border: '1px solid rgba(255,255,255,0.12)',
  background: 'rgba(255,255,255,0.06)',
  color: 'white',
  fontWeight: 700,
  cursor: 'pointer',
};

const heroGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1.4fr 1fr 1fr',
  gap: 20,
  marginBottom: 24,
};

const heroCardStyle: CSSProperties = {
  background:
    'linear-gradient(135deg, rgba(59,130,246,0.25), rgba(15,23,42,0.9))',
  borderRadius: 24,
  padding: 26,
  border: '1px solid rgba(255,255,255,0.1)',
};

const heroStatCardStyle: CSSProperties = {
  background: 'rgba(255,255,255,0.05)',
  borderRadius: 24,
  padding: 26,
  border: '1px solid rgba(255,255,255,0.08)',
};

const heroLabelStyle: CSSProperties = {
  fontSize: 13,
  color: '#cbd5e1',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  fontWeight: 700,
  marginBottom: 12,
};

const heroNameStyle: CSSProperties = {
  fontSize: 38,
  fontWeight: 800,
  lineHeight: 1.05,
};

const heroSubStyle: CSSProperties = {
  marginTop: 10,
  fontSize: 18,
  color: '#e2e8f0',
};

const heroValueStyle: CSSProperties = {
  fontSize: 36,
  fontWeight: 800,
};

const mainGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1.7fr 0.9fr',
  gap: 20,
};

const panelStyle: CSSProperties = {
  background: 'rgba(255,255,255,0.05)',
  borderRadius: 24,
  padding: 22,
  border: '1px solid rgba(255,255,255,0.08)',
};

const sidePanelStyle: CSSProperties = {
  display: 'grid',
  gap: 20,
};

const panelTitleStyle: CSSProperties = {
  fontSize: 22,
  fontWeight: 800,
  marginBottom: 14,
};

const tableWrapStyle: CSSProperties = {
  overflow: 'hidden',
  borderRadius: 18,
  border: '1px solid rgba(255,255,255,0.08)',
};

const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  background: 'rgba(2,6,23,0.35)',
};

const rowStyle = (leader: boolean): CSSProperties => ({
  background: leader ? 'rgba(34,197,94,0.08)' : 'transparent',
});

const emptyBoxStyle: CSSProperties = {
  padding: 18,
  borderRadius: 16,
  background: 'rgba(255,255,255,0.04)',
  color: '#94a3b8',
};

const activityCardStyle: CSSProperties = {
  padding: 14,
  borderRadius: 16,
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.06)',
};

const activityLabelStyle: CSSProperties = {
  fontSize: 12,
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  color: '#94a3b8',
  marginBottom: 6,
  fontWeight: 700,
};

const activityDetailStyle: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
};

const miniRankCardStyle: CSSProperties = {
  display: 'flex',
  gap: 12,
  alignItems: 'center',
  padding: 14,
  borderRadius: 16,
  background: 'rgba(255,255,255,0.04)',
};

const miniRankNumberStyle: CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: 999,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(255,255,255,0.08)',
  fontWeight: 800,
};

const miniRankNameStyle: CSSProperties = {
  fontWeight: 800,
  fontSize: 17,
};

const miniRankSubStyle: CSSProperties = {
  color: '#cbd5e1',
  marginTop: 4,
  fontSize: 14,
};

"use client";
import type { SerializedState } from "@/lib/serialize";

export function StateView({ state }: { state?: SerializedState }) {
  if (!state) return <div className="text-neutral-500 text-sm">No state — start with Genesis.</div>;

  const approverN = Number(state.approverCount);
  const deploymentN = Number(state.deploymentCount);

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-3 gap-3">
        <Cell label="genesis" value={short(state.genesis)} mono />
        <Cell label="actions since 0" value={state.actionCount} testid="state-action-count" />
        <Cell label="state digest" value={short(state.hash)} mono />
      </div>

      <div>
        <div className="text-neutral-400 mb-1" data-testid="state-approver-count">Approvers ({approverN})</div>
        {approverN === 0 ? <Empty>none registered</Empty> : (
          <ul className="space-y-1">
            {state.approvers.slice(0, approverN).map((a, i) => (
              <li key={i} className="mono text-xs text-neutral-300">
                <span className="text-neutral-500 mr-2">[{i}]</span>{a}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="text-neutral-400 mb-1" data-testid="state-deployment-count">Deployments ({deploymentN})</div>
        {deploymentN === 0 ? <Empty>none submitted</Empty> : (
          <ul className="space-y-2">
            {state.deployments.slice(0, deploymentN).map((d, i) => {
              const apN = Number(d.approvalCount);
              return (
                <li key={i} className="border border-neutral-800 rounded p-3" data-testid={`state-deployment-${i}`}>
                  <div className="text-xs text-neutral-500 mb-1">deployment #{i} · created at action {d.createdAtAction}</div>
                  <div className="mono text-xs">id: {short(d.id)}</div>
                  <div className="mono text-xs text-neutral-500">commit pack: {short(d.commit)}</div>
                  <div className="mono text-xs text-neutral-500">image pack: {short(d.imageDigest)}</div>
                  <div className="mt-2 text-xs">
                    <span className="text-neutral-400">approvals (<span data-testid={`state-deployment-${i}-approval-count`}>{apN}</span>): </span>
                    {apN === 0 ? <span className="text-neutral-500">none</span> :
                      d.approvals.slice(0, apN).map((p, j) =>
                        <span key={j} className="mono inline-block mr-2">{short(p, 14)}</span>
                      )
                    }
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function Cell({ label, value, mono, testid }: { label: string; value: string; mono?: boolean; testid?: string }) {
  return (
    <div className="border border-neutral-800 rounded p-2">
      <div className="text-xs text-neutral-500">{label}</div>
      <div data-testid={testid} className={mono ? "mono text-xs break-all" : "text-sm"}>{value}</div>
    </div>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-neutral-600 text-xs italic">{children}</div>;
}
function short(s: string, take: number = 18): string {
  return s.length > take * 2 ? `${s.slice(0, take)}…${s.slice(-6)}` : s;
}

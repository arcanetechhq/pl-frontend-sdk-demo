import type { PlanView } from "../model/payout-identity";
import { env } from "@shared/config";

export function PlanSequence(props: { view: PlanView }) {
  return (
    <ol className="plan-sequence">
      {props.view.rows.map((row, index) => (
        <li key={index}>
          <article>
            <strong>{row.heading}</strong>
            <span>{row.amount}</span>
            {row.notice === undefined ? null : <span>{row.notice}</span>}
            {row.details.map((line, lineIndex) => (
              <span key={lineIndex}>{line}</span>
            ))}
            {row.status === undefined ? null : <span>{row.status}</span>}
            {row.transactions.map((step) => (
              <ExpertTxLink
                key={step.id}
                transactionId={step.id}
                label={step.label}
              />
            ))}
          </article>
        </li>
      ))}
    </ol>
  );
}

function ExpertTxLink(props: { transactionId: string; label?: string }) {
  const network = env.networkPassphrase.startsWith("Test SDF")
    ? "testnet"
    : "public";
  return (
    <a
      className="tx-link"
      data-testid="transaction-id"
      href={`https://stellar.expert/explorer/${network}/tx/${props.transactionId}`}
      target="_blank"
      rel="noreferrer"
    >
      {props.label === undefined
        ? props.transactionId
        : `${props.label} ${props.transactionId}`}
    </a>
  );
}

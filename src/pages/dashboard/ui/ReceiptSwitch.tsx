interface ReceiptSwitchProps {
  receipt: "public" | "private";
  enabled: boolean;
  onChange: (receipt: "public" | "private") => void;
}

export function ReceiptSwitch(props: ReceiptSwitchProps) {
  const isPrivate = props.enabled && props.receipt === "private";
  return (
    <div className="receipt-field">
      <span>Receipt</span>
      <div className="receipt-switch">
        <span className={isPrivate ? "" : "is-active"}>Public receipt</span>
        <button
          type="button"
          role="switch"
          aria-checked={isPrivate}
          aria-label="Private receipt"
          disabled={!props.enabled}
          onClick={() => props.onChange(isPrivate ? "public" : "private")}
        >
          <span />
        </button>
        <span className={isPrivate ? "is-active" : ""}>Private receipt</span>
      </div>
    </div>
  );
}

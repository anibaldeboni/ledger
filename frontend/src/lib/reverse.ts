import type { Cents } from "./money";

export type ReverseBreakdownKey = "freight" | "cbs" | "ibs" | "taxes";

export type ReverseBreakdownRow = {
  key: ReverseBreakdownKey;
  labelKey: `reverse.${ReverseBreakdownKey}`;
  value: Cents;
};

/**
 * Linhas condicionais do detalhamento reverso: só entram quando o valor é
 * positivo, para que CBS/IBS de MEI e frete zero não ocupem espaço.
 */
export function reverseBreakdownRows(result: {
  freight: Cents;
  cbs: Cents;
  ibs: Cents;
  taxes: Cents;
}): ReverseBreakdownRow[] {
  const rows: ReverseBreakdownRow[] = [];
  if (result.freight > 0) {
    rows.push({ key: "freight", labelKey: "reverse.freight", value: result.freight });
  }
  if (result.cbs > 0) {
    rows.push({ key: "cbs", labelKey: "reverse.cbs", value: result.cbs });
  }
  if (result.ibs > 0) {
    rows.push({ key: "ibs", labelKey: "reverse.ibs", value: result.ibs });
  }
  if (result.taxes > 0) {
    rows.push({ key: "taxes", labelKey: "reverse.taxes", value: result.taxes });
  }
  return rows;
}

import { useEffect, useState } from "react";
import { Input } from "./ui/input";
import { basisPointsInput, parseBasisPoints, type BasisPoints } from "../lib/money";

type PercentInputProps = {
  id?: string;
  name?: string;
  value: BasisPoints;
  onValueChange: (value: BasisPoints) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean;
};

/**
 * Percentage input backed by integer basis points (1% = 100 bp). While focused
 * it keeps the typed decimal text; on blur it normalizes the display.
 */
export function PercentInput({
  id,
  name,
  value,
  onValueChange,
  placeholder = "0,00",
  disabled,
  className,
  "aria-invalid": ariaInvalid,
}: PercentInputProps) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(basisPointsInput(value));

  useEffect(() => {
    if (!focused) setText(basisPointsInput(value));
  }, [value, focused]);

  return (
    <Input
      id={id}
      name={name}
      inputMode="decimal"
      autoComplete="off"
      aria-invalid={ariaInvalid}
      disabled={disabled}
      className={className}
      value={text}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setText(basisPointsInput(parseBasisPoints(text)));
      }}
      onChange={(event) => {
        setText(event.target.value);
        onValueChange(parseBasisPoints(event.target.value));
      }}
    />
  );
}

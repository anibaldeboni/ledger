import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "./ui/input";
import { formatCents, parseCurrencyDigits, type Cents } from "../lib/money";

type CurrencyInputProps = {
  id?: string;
  name?: string;
  value: Cents;
  onValueChange: (value: Cents) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean;
  autoFocus?: boolean;
};

/**
 * Currency input backed by an integer cents value. While focused it accepts
 * digits and keeps the typed text; on blur it formats the integer as BRL. The
 * state never holds a floating-point money value.
 */
export function CurrencyInput({
  id,
  name,
  value,
  onValueChange,
  placeholder = "0,00",
  disabled,
  className,
  "aria-invalid": ariaInvalid,
  autoFocus,
}: CurrencyInputProps) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(value === 0 ? "" : formatCents(value, locale));

  useEffect(() => {
    if (!focused) setText(value === 0 ? "" : formatCents(value, locale));
  }, [value, focused, locale]);

  return (
    <Input
      id={id}
      name={name}
      inputMode="numeric"
      autoComplete="off"
      aria-invalid={ariaInvalid}
      autoFocus={autoFocus}
      disabled={disabled}
      className={className}
      value={text}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        const cents = parseCurrencyDigits(text);
        setText(cents === 0 ? "" : formatCents(cents, locale));
      }}
      onChange={(event) => {
        setText(event.target.value);
        onValueChange(parseCurrencyDigits(event.target.value));
      }}
    />
  );
}

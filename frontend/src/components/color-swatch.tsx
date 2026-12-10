export function ColorSwatch({
  color,
  square = false,
}: {
  color?: string | null;
  square?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`block size-4 shrink-0 border border-border ${
        square ? "rounded-[3px]" : "rounded-full"
      }`}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}

export function ColorSwatch({ color }: { color?: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="block size-4 shrink-0 rounded-full border border-border"
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}

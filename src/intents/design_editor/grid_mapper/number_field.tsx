import { FormField, NumberInput } from "@canva/app-ui-kit";

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Labelled number input that commits when the user finishes editing. It
 * remounts when `value` changes elsewhere (e.g. dragging on the miniature).
 */
export const NumberField = ({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onChange(n: number): void;
  min?: number;
  max?: number;
  step?: number;
}) => (
  <FormField
    label={label}
    control={(p) => (
      <NumberInput
        id={p.id}
        error={p.error}
        key={`${p.id}-${round(value)}`}
        defaultValue={round(value)}
        min={min}
        max={max}
        step={step}
        onChangeComplete={(n) => {
          if (n != null && Number.isFinite(n)) onChange(n);
        }}
      />
    )}
  />
);

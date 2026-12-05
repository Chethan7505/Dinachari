import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { useI18n } from "../../lib/i18n";

const BASE_INPUT =
  "w-full min-h-[44px] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-base text-[var(--text-primary)] placeholder:italic placeholder:text-[var(--text-muted)]/70 transition focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 disabled:opacity-60";

interface BaseFieldProps {
  id: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
}

function buildDescribedBy(
  id: string,
  hint?: string,
  error?: string,
  extra?: string
): string | undefined {
  const parts: string[] = [];
  if (extra) parts.push(extra);
  if (hint) parts.push(`${id}-hint`);
  if (error) parts.push(`${id}-error`);
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function FieldWrapper({
  id,
  label,
  optional,
  hint,
  error,
  children,
}: BaseFieldProps & { children: ReactNode }) {
  const { tr } = useI18n();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-[var(--text-primary)]">
        {label}
        {optional && (
          <span className="ml-1 font-normal text-[var(--text-muted)]">
            {tr("(optional)", "(ಐಚ್ಛಿಕ)", "(वैकल्पिक)")}
          </span>
        )}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mt-0.5 text-xs text-[var(--text-secondary)]">
          {hint}
        </p>
      )}
      <div className="mt-1.5">{children}</div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

export interface TextFieldProps
  extends BaseFieldProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {}

export function TextField({
  id,
  label,
  optional,
  hint,
  error,
  className = "",
  "aria-describedby": ariaDescribedBy,
  ...rest
}: TextFieldProps) {
  return (
    <FieldWrapper id={id} label={label} optional={optional} hint={hint} error={error}>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={buildDescribedBy(id, hint, error, ariaDescribedBy)}
        className={`${BASE_INPUT} ${className}`}
        {...rest}
      />
    </FieldWrapper>
  );
}

export interface NumberFieldProps
  extends BaseFieldProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type" | "value" | "onChange"> {
  value: string;
  onValueChange: (next: string) => void;
  unit?: string;
  integerOnly?: boolean;
}

/**
 * Decimal/integer numeric input rendered as type="text" with inputMode="decimal"
 * so browsers never show spinner arrows or change values on mouse-wheel scroll.
 * Commas are accepted and treated as decimal points.
 */
export function NumberField({
  id,
  label,
  optional,
  hint,
  error,
  value,
  onValueChange,
  unit,
  integerOnly = false,
  className = "",
  "aria-describedby": ariaDescribedBy,
  ...rest
}: NumberFieldProps) {
  function handleChange(raw: string) {
    const normalized = raw.replace(/,/g, ".");
    if (normalized === "") {
      onValueChange("");
      return;
    }
    const pattern = integerOnly ? /^\d*$/ : /^\d*\.?\d*$/;
    if (pattern.test(normalized)) {
      onValueChange(normalized);
    }
  }

  return (
    <FieldWrapper id={id} label={label} optional={optional} hint={hint} error={error}>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode={integerOnly ? "numeric" : "decimal"}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={buildDescribedBy(id, hint, error, ariaDescribedBy)}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          className={`${BASE_INPUT} ${unit ? "pr-14" : ""} ${className}`}
          {...rest}
        />
        {unit && (
          <span className="pointer-events-none absolute right-3.5 text-sm font-medium text-[var(--text-muted)]">
            {unit}
          </span>
        )}
      </div>
    </FieldWrapper>
  );
}

export interface DateFieldProps
  extends BaseFieldProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> {
  readablePreview?: string;
}

export function DateField({
  id,
  label,
  optional,
  hint,
  error,
  readablePreview,
  className = "",
  "aria-describedby": ariaDescribedBy,
  ...rest
}: DateFieldProps) {
  return (
    <FieldWrapper id={id} label={label} optional={optional} hint={hint} error={error}>
      <input
        id={id}
        type="date"
        aria-invalid={Boolean(error)}
        aria-describedby={buildDescribedBy(id, hint, error, ariaDescribedBy)}
        className={`${BASE_INPUT} ${className}`}
        {...rest}
      />
      {readablePreview && !error && (
        <p className="mt-1 text-xs font-medium text-[var(--accent-ink)]">{readablePreview}</p>
      )}
    </FieldWrapper>
  );
}

export interface SelectFieldProps
  extends BaseFieldProps,
    Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  children: ReactNode;
}

export function SelectField({
  id,
  label,
  optional,
  hint,
  error,
  className = "",
  "aria-describedby": ariaDescribedBy,
  children,
  ...rest
}: SelectFieldProps) {
  return (
    <FieldWrapper id={id} label={label} optional={optional} hint={hint} error={error}>
      <select
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={buildDescribedBy(id, hint, error, ariaDescribedBy)}
        className={`${BASE_INPUT} pr-9 ${className}`}
        {...rest}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}

import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

interface FieldWrapperProps {
  id: string;
  label: string;
  required?: boolean;
  helperText?: string;
  error?: string | null;
  children: React.ReactNode;
}

export function FieldWrapper({
  id,
  label,
  required = false,
  helperText,
  error,
  children,
}: FieldWrapperProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-charcoal-900">
        {label}
        {required && (
          <span className="ml-1 text-status-danger" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-status-danger">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${id}-helper`} className="text-xs text-charcoal-500">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  id: string;
  helperText?: string;
  error?: string | null;
}

export function TextInput({
  label,
  id,
  helperText,
  error,
  required,
  className = '',
  ...props
}: TextInputProps) {
  return (
    <FieldWrapper id={id} label={label} required={required} helperText={helperText} error={error}>
      <input
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : helperText ? `${id}-helper` : undefined}
        className={`min-h-10 w-full rounded-lg border bg-white px-3 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-400 transition-colors ${
          error
            ? 'border-status-danger focus:border-status-danger'
            : 'border-charcoal-200 hover:border-charcoal-300 focus:border-brand-green'
        } ${className}`}
        {...props}
      />
    </FieldWrapper>
  );
}

interface SelectInputProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  id: string;
  helperText?: string;
  error?: string | null;
  options: { value: string; label: string }[];
}

export function SelectInput({
  label,
  id,
  helperText,
  error,
  required,
  options,
  className = '',
  ...props
}: SelectInputProps) {
  return (
    <FieldWrapper id={id} label={label} required={required} helperText={helperText} error={error}>
      <select
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : helperText ? `${id}-helper` : undefined}
        className={`min-h-10 w-full rounded-lg border bg-white px-3 py-2 text-sm text-charcoal-900 transition-colors ${
          error
            ? 'border-status-danger focus:border-status-danger'
            : 'border-charcoal-200 hover:border-charcoal-300 focus:border-brand-green'
        } ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  id: string;
  helperText?: string;
  error?: string | null;
}

export function TextArea({
  label,
  id,
  helperText,
  error,
  required,
  className = '',
  ...props
}: TextAreaProps) {
  return (
    <FieldWrapper id={id} label={label} required={required} helperText={helperText} error={error}>
      <textarea
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : helperText ? `${id}-helper` : undefined}
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-400 transition-colors ${
          error
            ? 'border-status-danger focus:border-status-danger'
            : 'border-charcoal-200 hover:border-charcoal-300 focus:border-brand-green'
        } ${className}`}
        {...props}
      />
    </FieldWrapper>
  );
}

import type { InputHTMLAttributes } from "react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  label: string;
  onChange: (value: string) => void;
}

export function Field({ label, onChange, ...input }: Props) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" {...input} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function FormError({ children }: { children: string }) {
  return children ? <p role="alert" className="error">{children}</p> : null;
}

import { useRef } from "react";
import "./search-field.css";

type Props = {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  submit?: boolean;
  submitLabel?: string;
  disabled?: boolean;
  inputDisabled?: boolean;
  maxLength?: number;
};

export function SearchField({
  label, placeholder, value, onChange, onClear, submit, submitLabel, disabled, inputDisabled, maxLength,
}: Props) {
  const input = useRef<HTMLInputElement>(null);

  return <div className="k12-search-field" data-submit={Boolean(submit)}>
    <svg className="k12-search-icon" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
    <input ref={input} type="search" aria-label={label} placeholder={placeholder} maxLength={maxLength} disabled={inputDisabled} value={value} onChange={event => onChange(event.target.value)} />
    {value ? <button type="button" className="k12-search-clear" aria-label="清空搜索" title="清空搜索" disabled={inputDisabled} onClick={() => {
      if (onClear) onClear();
      else onChange("");
      input.current?.focus();
    }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
    </button> : null}
    {submit ? <button type="submit" className="k12-search-submit" aria-label={submitLabel} disabled={disabled}>搜索</button> : null}
  </div>;
}

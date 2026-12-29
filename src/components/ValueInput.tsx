import React, { useEffect, useRef, useState } from 'react';
import { QuantityInput } from '../styles/ItemsContentStyles';

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
const INTEGER = /^[-+]?\d+$/;

interface ValueInputProps {
  /** Shown value (numbers are shown as typed back by the user). */
  value: string | number;
  mode: 'number' | 'text';
  /** In number mode, accept whole numbers only (e.g. Ruby Integer fields). */
  integer?: boolean;
  changed: boolean;
  label: string;
  onCommit: (value: number | string) => void;
  className?: string;
}

/**
 * Text input that keeps a value's type: in number mode only valid finite numbers
 * (and safe integers when `integer` is set) are committed; in text mode IME
 * composition is respected and Escape restores the previous value.
 */
const ValueInput: React.FC<ValueInputProps> = ({ value, mode, integer, changed, label, onCommit, className }) => {
  const shown = String(value);
  const [draft, setDraft] = useState(shown);
  const [editing, setEditing] = useState(false);
  const composingRef = useRef(false);
  const initialRef = useRef(value);

  useEffect(() => {
    if (!editing) setDraft(shown);
  }, [shown, editing]);

  const valid = (text: string) => {
    const trimmed = text.trim();
    if (!(integer ? INTEGER : NUMBER).test(trimmed)) return false;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return false;
    if (integer && !Number.isSafeInteger(num)) return false;
    return true;
  };
  const invalid = mode === 'number' && !valid(draft);

  const commit = (text: string) => {
    if (mode === 'text') onCommit(text);
    else if (valid(text)) onCommit(Number(text.trim()));
  };

  return (
    <QuantityInput
      className={className}
      type="text"
      inputMode={mode === 'number' ? (integer ? 'numeric' : 'decimal') : 'text'}
      value={draft}
      $changed={changed}
      aria-label={label}
      aria-invalid={invalid}
      title={invalid ? (integer ? '请输入安全范围内的整数' : '请输入有效数字') : undefined}
      onFocus={() => {
        initialRef.current = value;
        setEditing(true);
      }}
      onBlur={() => {
        composingRef.current = false;
        setEditing(false);
        setDraft(shown);
      }}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={(e) => {
        composingRef.current = false;
        const text = e.currentTarget.value;
        setDraft(text);
        commit(text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setDraft(String(initialRef.current));
          if (value !== initialRef.current) onCommit(initialRef.current);
          e.currentTarget.blur();
        }
      }}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        if (!composingRef.current) commit(text);
      }}
    />
  );
};

export default ValueInput;

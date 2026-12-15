import React from 'react';
import styled from 'styled-components';

/** The star that puts a variable on the key-values page, or takes it off. */
const Star = styled.button<{ $on: boolean }>`
  flex: 0 0 auto;
  width: 18px;
  padding: 0;
  margin-right: 4px;
  border: none;
  background: transparent;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  color: ${({ theme, $on }) => ($on ? theme.primaryColor : theme.borderColor)};
  &:hover {
    color: ${({ theme }) => theme.primaryColor};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 1px;
    border-radius: 2px;
  }
`;

interface PinButtonProps {
  name: string;
  pinned: boolean;
  onToggle: () => void;
}

const PinButton: React.FC<PinButtonProps> = ({ name, pinned, onToggle }) => (
  <Star
    type="button"
    $on={pinned}
    aria-pressed={pinned}
    aria-label={pinned ? `取消固定 ${name}` : `把 ${name} 固定到关键数值页`}
    title={pinned ? '已固定在「关键数值」页，点一下取消' : '固定到「关键数值」页，下次打开这款游戏的存档还在'}
    onClick={onToggle}
  >
    {pinned ? '★' : '☆'}
  </Star>
);

export default PinButton;

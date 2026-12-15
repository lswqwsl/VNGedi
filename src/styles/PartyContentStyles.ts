import styled from 'styled-components';

// Styled components
export const GoldContainer = styled.div`
  display: flex;
  align-items: center;
  gap: 8px; /* 标签与输入框之间的间距 */
`;

export const Label = styled.label`
  display: block;
  font-weight: 600;
  color: ${({ theme }) => theme.color};
  font-size: 14px;

`;

/** `$changed`: value differs from the file as loaded (highlighted so edits are easy to spot). */
export const Input = styled.input<{ $changed?: boolean }>`
  color: ${({ theme }) => theme.color};
  width: 100%;
  max-width: 300px;
  padding: 6px 6px;
  font-size: 14px;
  border: 1px solid ${({ theme, $changed }) => ($changed ? theme.changedBorder : theme.borderColor)};
  border-radius: 8px;
  box-sizing: border-box;
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
  background-color: ${({ theme, $changed }) => ($changed ? theme.changedBackground : theme.inputBackground)};
  outline: ${({ theme, $changed }) => ($changed ? `1px solid ${theme.changedBorder}` : 'none')};
  &:focus {
    border-color: ${({ theme }) => theme.primaryColor};
    box-shadow: 0 0 3px ${({ theme }) => theme.primaryColor};
    outline: none;
  }

  &::-webkit-inner-spin-button,
  &::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
`;

export const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  background-color: ${({ theme }) => theme.contentBackground};
  border-radius: 8px;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);
`;

export const CharacterContainer = styled.div`
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 8px;
  background-color: ${({ theme }) => theme.sidebarBackground};
  overflow: hidden;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
`;

export const CharacterHeader = styled.div`
  cursor: pointer;
  font-size: 18px;
  font-weight: 600;
  color: ${({ theme }) => theme.color};
  padding: 12px;
  border-bottom: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.background};
  transition: background-color 0.3s ease;

  &:hover {
    background-color: ${({ theme }) => theme.hoverBackground};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: -2px;
  }
`;

export const BonusList = styled.div`
  display: flex;
  flex-wrap: wrap; /* 空间不够时自动换行 */
  gap: 4px; /* 条目之间的间距 */
  padding: 12px; /* 内边距，避免内容贴边 */
  background-color: ${({ theme }) => theme.contentBackground};
  border-top: 1px solid ${({ theme }) => theme.borderColor}; /* 加成属性排在主属性下面 */
`;

export const BonusItem = styled.div`
  flex: 1 1 calc(50% - 12px); /* 每项占容器一半宽度（扣除间距） */
  display: flex;
  align-items: center;
  padding: 8px 0;
  font-size: 14px;
  color: ${({ theme }) => theme.color};
  gap: 8px; /* 标签与输入框之间的间距 */
`;

export const BonusLabel = styled.span`
  min-width: 90px; /* 固定宽度，便于对齐 */
`;

export const BonusInput = styled(Input)`
  width: 120px;
  text-align: right;
`;



export const StatsContainer = styled.div`
  padding: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  background-color: ${({ theme }) => theme.contentBackground};
`;

export const StatItem = styled.div`
  flex: 1 1 calc(50% - 12px);
  display: flex;
  align-items: center;
  margin-bottom: 8px;
  gap: 8px; /* 标签与输入框之间的间距 */
`;

export const StatLabel = styled(Label)`
  min-width: 90px; 
  font-size: 14px; /* 字号略小 */
`;


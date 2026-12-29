import React, { useEffect } from 'react';
import styled from 'styled-components';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUsers, faBox, faToggleOn, faCogs, faGun, faShieldHalved, faInfoCircle, faSitemap, faStar, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { useContent } from '../context/ContentContext';
import { EditorPage } from '../formats';

const SidebarItem = styled.button.attrs({ type: 'button' })<{ $isSelected: boolean }>`
  display: flex;
  align-items: center;
  width: 100%;
  margin: 4px 0;
  padding: 10px;
  border: none;
  border-radius: 8px;
  font: inherit;
  text-align: left;
  transition: background-color 0.3s ease, color 0.3s ease;
  cursor: pointer;
  color: ${({ theme, $isSelected }) => $isSelected ? theme.selectedColor : theme.color};
  background-color: ${({ theme, $isSelected }) => $isSelected ? theme.selectedBackground : 'transparent'};

  &:hover {
    background-color: ${({ theme, $isSelected }) => $isSelected ? theme.selectedBackground : theme.hoverBackground};
    /* Keep the selected item's white text readable on its blue background. */
    color: ${({ theme, $isSelected }) => $isSelected ? theme.selectedColor : theme.primaryColor};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: -2px;
  }
`;

const Icon = styled(FontAwesomeIcon)`
  margin-right: 10px;
  font-size: 18px;
  width: 22px;
`;

const SidebarContainer = styled.div`
  display: flex;
  flex-direction: column;
  font-size: 14px;
  height: 100%;
`;

const SidebarContent = styled.div`
  flex: 1;
`;

const AboutSection = styled.div`
  margin-top: auto;
`;

{/** 页面标识符保持不变（格式配置里按这些 ID 引用），这里只决定显示名称。 */}
const PAGE_LABELS: Record<EditorPage | 'About', string> = {
  KeyValues: '关键数值',
  Party: '队伍',
  Items: '物品',
  Weapons: '武器',
  Armors: '防具',
  Switches: '开关',
  Variables: '变量',
  Advanced: '高级',
  About: '关于',
};

interface SidebarProps {
  onSelect: (content: string) => void;
  selectedContent: string;
}

const PAGES: { page: EditorPage; icon: IconDefinition }[] = [
  { page: 'KeyValues', icon: faStar },
  { page: 'Party', icon: faUsers },
  { page: 'Items', icon: faBox },
  { page: 'Weapons', icon: faGun },
  { page: 'Armors', icon: faShieldHalved },
  { page: 'Switches', icon: faToggleOn },
  { page: 'Variables', icon: faCogs },
  { page: 'Advanced', icon: faSitemap },
];

const Sidebar: React.FC<SidebarProps> = ({ onSelect, selectedContent }) => {
  const { content } = useContent();
  // Formats list the pages that apply to them (e.g. Ren'Py: Variables and Advanced only).
  const supported = content.format?.pages;
  const pages = PAGES.filter(({ page }) => !supported || supported.includes(page));

  useEffect(() => {
    if (supported && selectedContent !== 'About' && !supported.includes(selectedContent as EditorPage)) {
      onSelect(supported[0]);
    }
  }, [supported, selectedContent, onSelect]);

  return (
    <SidebarContainer>
      <SidebarContent>
        {pages.map(({ page, icon }) => (
          <SidebarItem
            key={page}
            onClick={() => onSelect(page)}
            $isSelected={selectedContent === page}
            aria-current={selectedContent === page ? 'page' : undefined}
          >
            <Icon icon={icon} />
            {PAGE_LABELS[page]}
          </SidebarItem>
        ))}
      </SidebarContent>
      <AboutSection>
        <SidebarItem
          onClick={() => onSelect('About')}
          $isSelected={selectedContent === 'About'}
          aria-current={selectedContent === 'About' ? 'page' : undefined}
        >
          <Icon icon={faInfoCircle} />
          {PAGE_LABELS.About}
        </SidebarItem>
      </AboutSection>
    </SidebarContainer>
  );
};

export default Sidebar;

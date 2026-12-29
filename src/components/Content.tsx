import React, { Suspense } from 'react';
import styled from 'styled-components';
import PartyContent from './PartyContent';
import InventoryContent from './InventoryContent';
import SwitchesContent from './SwitchesContent';
import VariablesContent from './VariablesContent';
import NamedVariablesContent from './NamedVariablesContent';
import KeyValuesContent from './KeyValuesContent';
import ErrorBoundary from './ErrorBoundary';
import EmptyState from './EmptyState';
import { useContent } from '../context/ContentContext';

const AboutContent = React.lazy(() => import('./AboutContent'));
const AdvancedContent = React.lazy(() => import('./AdvancedContent'));

const ContentContainer = styled.div`
  flex: 1;
  /* Sized to the window, not to the page's content: lets a page fill the height (Advanced). */
  min-height: 0;
`;

const LoadingFallback = styled.div`
  padding: 20px;
  font-size: 14px;
  opacity: 0.7;
`;

interface ContentProps {
  page: string;
}

const Content: React.FC<ContentProps> = ({ page }) => {
  const { content } = useContent();
  let displayContent: JSX.Element;

  if (!content.format && page !== 'About') {
    return (
      <ContentContainer>
        <EmptyState />
      </ContentContainer>
    );
  }

  // Avoid flashing an unsupported page (e.g. PartyContent on a Ren'Py save) for one frame
  // before Sidebar redirects to `format.pages[0]`.
  const supported = content.format?.pages;
  const effectivePage =
    page !== 'About' && supported && !supported.includes(page as any) ? supported[0] : page;

  switch (effectivePage) {
    case 'KeyValues':
      displayContent = <KeyValuesContent />;
      break;
    case 'Party':
      displayContent = <PartyContent />;
      break;
    case 'Items':
      displayContent = <InventoryContent key="items" kind="items" label="物品" />;
      break;
    case 'Switches':
      displayContent = <SwitchesContent />;
      break;
    case 'Variables':
      displayContent = content.format?.namedVariables ? <NamedVariablesContent /> : <VariablesContent />;
      break;
    case 'Weapons':
      displayContent = <InventoryContent key="weapons" kind="weapons" label="武器" />;
      break;
    case 'Armors':
      displayContent = <InventoryContent key="armors" kind="armors" label="防具" />;
      break;
    case 'Advanced':
      displayContent = <AdvancedContent />;
      break;
    case 'About':
      displayContent = <AboutContent />;
      break;
    default:
      displayContent = <div>请从左侧选择一项</div>;
  }

  const remountKey = `${content.filePath ?? ''}:${content.loadVersion ?? 0}`;

  return (
    <ContentContainer>
      {/* A new page, file or reload clears a previous rendering error. */}
      <ErrorBoundary resetKeys={[page, remountKey]}>
        {/* A new file or reload remounts the page so stale tree node refs and undo lists are discarded. */}
        <Suspense fallback={<LoadingFallback>正在加载…</LoadingFallback>}>
          <React.Fragment key={remountKey}>{displayContent}</React.Fragment>
        </Suspense>
      </ErrorBoundary>
    </ContentContainer>
  );
};

export default Content;

import React, { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useContent } from '../context/ContentContext';
import { useOpenPath } from '../hooks/useActions';
import { fileNameFromPath } from '../utils/path';
import { SaveInfo } from '../formats';

const Strip = styled.section`
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 8px;
  background-color: ${({ theme }) => theme.itemBackground};
`;

const Thumbnail = styled.button`
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 112px;
  height: 63px;
  padding: 0;
  overflow: hidden;
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 4px;
  background-color: #000;
  cursor: zoom-in;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 2px;
  }
`;

const Thumb = styled.img`
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const Text = styled.div`
  flex: 1;
  min-width: 0;
  font-size: 13px;
`;

const TitleLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
`;

const Title = styled.span`
  font-size: 15px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const FileName = styled.span`
  font-size: 12px;
  opacity: 0.6;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Fields = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  margin-top: 4px;
  font-size: 12px;
  opacity: 0.9;
`;

const FieldLabel = styled.span`
  opacity: 0.6;
  margin-right: 4px;
`;

const Note = styled.div`
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.45;
  opacity: 0.9;
`;

const Related = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
`;

/** A file of the same game, opened from here (Ren'Py's persistent next to the saves). */
const RelatedButton = styled.button`
  padding: 3px 10px;
  border-radius: 12px;
  font-size: 12px;
  cursor: pointer;
  border: 1px solid ${({ theme }) => theme.primaryColor};
  background-color: transparent;
  color: ${({ theme }) => theme.primaryColor};
  &:hover {
    background-color: ${({ theme }) => theme.selectedBackground};
    color: ${({ theme }) => theme.selectedColor};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 2px;
  }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background-color: rgba(0, 0, 0, 0.72);
  cursor: zoom-out;
`;

const Full = styled.img`
  max-width: min(96vw, 1280px);
  max-height: 92vh;
  border-radius: 6px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
`;

/**
 * What the open file says about itself, above the pages: the save's own
 * thumbnail, its name, playtime and versions (when the format provides them).
 * Clicking the thumbnail shows it full size.
 */
const SaveSummary: React.FC = () => {
  const { content } = useContent();
  const openPath = useOpenPath();
  const [zoomed, setZoomed] = useState(false);
  const [broken, setBroken] = useState(false);

  const info = useMemo<SaveInfo | null>(
    () => (content.format?.summary && content.saveData ? content.format.summary(content.saveData, content.filePath) : null),
    [content.format, content.saveData, content.filePath],
  );

  // A new file may bring a working image after a broken one.
  useEffect(() => setBroken(false), [content.filePath]);

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed]);

  if (!info) return null;
  const image = broken ? undefined : info.image;
  const empty = !info.title && info.fields.length === 0 && !image && !info.notes?.length;
  if (empty) return null;

  return (
    <>
      <Strip aria-label="存档信息">
        {image && (
          <Thumbnail
            type="button"
            title="点击查看大图"
            aria-label="查看存档缩略图"
            onClick={() => setZoomed(true)}
          >
            <Thumb src={image.src} alt={image.alt} onError={() => setBroken(true)} />
          </Thumbnail>
        )}
        <Text>
          <TitleLine>
            <Title title={info.title ?? content.gameName}>{info.title ?? content.gameName ?? '未命名存档'}</Title>
            {content.fileName && <FileName title={content.filePath}>{content.fileName}</FileName>}
          </TitleLine>
          {info.fields.length > 0 && (
            <Fields>
              {info.fields.map((field) => (
                <span key={`${field.label}:${field.value}`} title={field.title}>
                  <FieldLabel>{field.label}</FieldLabel>
                  {field.value}
                </span>
              ))}
            </Fields>
          )}
          {info.notes?.map((note) => (
            <Note key={note}>{note}</Note>
          ))}
          {content.related && content.related.length > 0 && (
            <Related aria-label="同一游戏的其他文件">
              {content.related.map((file) => (
                <RelatedButton key={file.path} type="button" title={file.note} onClick={() => openPath(file.path)}>
                  {file.label}（{fileNameFromPath(file.path)}）
                </RelatedButton>
              ))}
            </Related>
          )}
        </Text>
      </Strip>
      {zoomed && image && (
        <Overlay role="dialog" aria-modal="true" aria-label="存档缩略图" onClick={() => setZoomed(false)}>
          <Full src={image.src} alt={image.alt} />
        </Overlay>
      )}
    </>
  );
};

export default SaveSummary;

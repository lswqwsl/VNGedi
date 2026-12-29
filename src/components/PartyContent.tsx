import React from 'react';
import styled from 'styled-components';
import {
  Label,
  Input,
  Container,
  CharacterContainer,
  CharacterHeader,
  BonusList,
  BonusItem,
  BonusInput,
  StatsContainer,
  StatItem,
  StatLabel,
  GoldContainer,
  BonusLabel
} from '../styles/PartyContentStyles';
import { useSaveEditor } from '../hooks/useSaveEditor';
import { useRemembered } from '../hooks/useRemembered';
import { ActorField, ActorView } from '../formats';

const BONUS_LABELS = ['HP', 'MP', 'ATK', 'DEF', 'MAT', 'MDF', 'AGI', 'LUK'];

/**
 * HP/MP are shown whenever the save has them; the others only when non-zero.
 * Stats missing from the save are hidden rather than added (some games' scripts
 * keep them elsewhere).
 */
const STATS: { field: ActorField; label: string; alwaysShown: boolean }[] = [
  { field: 'hp', label: 'HP', alwaysShown: true },
  { field: 'mp', label: 'MP', alwaysShown: true },
  { field: 'tp', label: 'TP', alwaysShown: false },
  { field: 'level', label: '等级', alwaysShown: false },
  { field: 'exp', label: '经验', alwaysShown: false },
];

const Summary = styled.span`
  margin-left: 12px;
  font-size: 13px;
  font-weight: 400;
  opacity: 0.7;
`;

const Chevron = styled.span`
  float: right;
`;

/** "等级 99 · HP 9000 · 槽位 1"：折叠时用来区分同名角色。 */
function summaryOf(actor: ActorView): string {
  const parts: string[] = [];
  if (actor.level !== undefined) parts.push(`等级 ${actor.level}`);
  if (actor.hp !== undefined) parts.push(`HP ${actor.hp}`);
  parts.push(`槽位 ${actor.slot}`);
  return parts.join(' · ');
}

/** Parse a numeric input value, returning null when blank/NaN, and clamp to an optional range. */
function parseNumericInput(raw: string, range?: { min: number; max: number }): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return 0;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  if (!range) return num;
  return Math.min(range.max, Math.max(range.min, num));
}

const PartyContent: React.FC = () => {
  const { editor, save, origin, update } = useSaveEditor();
  const [expandedSlot, setExpandedSlot] = useRemembered<number | null>('party.expandedSlot', null);

  if (!editor || !save) return <Container />;

  const gold = editor.getGold(save);
  const originGold = origin ? editor.getGold(origin) : gold;
  const actors = editor.getActors(save);
  const originActors = new Map((origin ? editor.getActors(origin) : actors).map((a) => [a.slot, a]));

  const renderStats = (actor: ActorView, loaded?: ActorView) =>
    STATS.filter(({ field }) => actor[field] !== undefined).map(({ field, label }) => {
      const id = `${field}-${actor.slot}`;
      const range = actor.limits?.[field];
      return (
        <StatItem key={field}>
          <StatLabel htmlFor={id}>{actor.statLabels?.[field] ?? label}：</StatLabel>
          <BonusInput
            id={id}
            type="number"
            min={range?.min}
            max={range?.max}
            title={range ? `${range.min}–${range.max}` : undefined}
            value={actor[field] ?? ''}
            $changed={loaded !== undefined && actor[field] !== loaded[field]}
            onChange={(e) => {
              const next = parseNumericInput(e.target.value, range);
              if (next !== null) update((ed, s) => ed.setActorField(s, actor.slot, field, next));
            }}
          />
        </StatItem>
      );
    });

  const renderBonus = (actor: ActorView, loaded?: ActorView) =>
    actor.paramPlus.map((value, i) => {
      const id = `bonus-${actor.slot}-${i}`;
      return (
        <BonusItem key={i}>
          <BonusLabel as="label" htmlFor={id}>加成 {actor.paramLabels?.[i] ?? BONUS_LABELS[i]}：</BonusLabel>
          <BonusInput
            id={id}
            type="number"
            value={value}
            $changed={loaded !== undefined && value !== loaded.paramPlus[i]}
            onChange={(e) => {
              const next = parseNumericInput(e.target.value);
              if (next !== null) update((ed, s) => ed.setActorParamPlus(s, actor.slot, i, next));
            }}
          />
        </BonusItem>
      );
    });

  const toggle = (slot: number) => setExpandedSlot(expandedSlot === slot ? null : slot);

  return (
    <Container>
      <GoldContainer>
        <Label htmlFor="gold">金币</Label>
        <Input
          id="gold"
          type="number"
          value={gold}
          $changed={gold !== originGold}
          onChange={(e) => {
            const next = parseNumericInput(e.target.value);
            if (next !== null) update((ed, s) => ed.setGold(s, next));
          }}
        />
      </GoldContainer>
      {actors.map((actor, index) => {
        const expanded = expandedSlot === actor.slot;
        const loaded = originActors.get(actor.slot);
        return (
          <CharacterContainer key={actor.slot}>
            <CharacterHeader
              role="button"
              tabIndex={0}
              aria-expanded={expanded}
              onClick={() => toggle(actor.slot)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggle(actor.slot);
                }
              }}
            >
              {actor.name || `角色 ${index + 1}`}
              <Summary>{summaryOf(actor)}</Summary>
              <Chevron aria-hidden>{expanded ? '▲' : '▼'}</Chevron>
            </CharacterHeader>
            {expanded && (
              <>
                <StatsContainer>{renderStats(actor, loaded)}</StatsContainer>
                <BonusList>{renderBonus(actor, loaded)}</BonusList>
              </>
            )}
          </CharacterContainer>
        );
      })}
    </Container>
  );
};

export default PartyContent;

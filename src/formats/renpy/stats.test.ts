import { describe, expect, it } from 'vitest';
import { TreeNode } from '../types';
import { CHARACTER_LABELS, NOISE_WORDS, TERMS } from './lexicon';
import { classify, pickKeyValues, piecesOf, subjectLabel } from './stats';

/** What classify says, as [label, subject]. */
const of = (name: string) => {
  const found = classify(name);
  return found ? [found.term.label, found.subject] : null;
};

describe('key values: names taken from real saves', () => {
  it('finds the money', () => {
    expect(of('money')).toEqual(['金钱', null]);
    expect(of('iris_money')).toEqual(['金钱', 'iris']);
    expect(of('global_money')).toEqual(['金钱', null]);
    expect(of('linger_money')).toEqual(['金钱', 'linger']);
    expect(of('mc_inventory.money')).toEqual(['金钱', 'mc']);
    expect(of('pub_moneycount')).toEqual(['金钱', 'pub']);
  });

  it("finds how much each character likes the player", () => {
    expect(of('emilie_love_p')).toEqual(['爱情度', 'emilie']);
    expect(of('jenna_rel')).toEqual(['关系值', 'jenna']);
    expect(of('iris_rel_points')).toEqual(['关系值', 'iris']);
    expect(of('carli_score')).toEqual(['分数', 'carli']);
    expect(of('w_aff')).toEqual(['好感度', 'w']);
  });

  it('finds how far a character has fallen', () => {
    expect(of('judycorrupt')).toEqual(['堕落度', 'judy']);
    expect(of('abby_sub')).toEqual(['顺从度', 'abby']);
    expect(of('carli_lust')).toEqual(['欲望值', 'carli']);
  });

  it('finds the player statistics', () => {
    expect(of('alex_status_int')).toEqual(['智力', 'alex']);
    expect(of('alex_status_str')).toEqual(['力量', 'alex']);
    // Each character's hp in one game's naming: the word before "hp" is whose it is.
    expect(of('sw_game_alex_hp')).toEqual(['生命值', 'alex']);
    expect(of('sw_game_lucy_hp')).toEqual(['生命值', 'lucy']);
    expect(of('emilie_mood')).toEqual(['心情', 'emilie']);
  });

  it('leaves story flags alone', () => {
    // Choices that already happened, and flags that are true/false rather than numbers.
    expect(classify('day32_cass_shooting_succes')).toBeNull();
    expect(classify('d45_rpg_emilie_sex')).toBeNull();
    expect(classify('ch2quest1')).toBeNull();
    expect(classify('onetime_mc_nick_delivered_to_morgan')).toBeNull();
    expect(classify('event_anastacia_level_3')).toBeNull();
    expect(classify('gallery_lea_hovered')).toBeNull();
    expect(classify('trigger_new_messege_sarah_time_of_day')).toBeNull();
  });

  it('leaves catalogue fields and rates alone', () => {
    // A cake's price is not the player's money, and a percentage is nobody's strength.
    expect(classify('inventory_items.cake.value')).toBeNull();
    expect(classify('stock_market_option_strike_pct')).toBeNull();
    expect(classify('chest.interest_percentage')).toBeNull();
    expect(classify('stock_market_cycle_hours_remaining')).toBeNull();
    expect(classify('quick_menu')).toBeNull();
    expect(classify('loop_count')).toBeNull();
    expect(classify('mcbackstory')).toBeNull();
  });

  it('only lets short words match a whole piece, not the inside of one', () => {
    // "int" in interest, "str" in strike, "dom" in random, "age" in page.
    expect(of('chest.interest_percentage')).toBeNull();
    expect(of('random_number')).toBeNull();
    expect(of('custom_movie_android_page')).toBeNull();
    // But a long word still splits a glued name.
    expect(of('judycorrupt')).toEqual(['堕落度', 'judy']);
    expect(piecesOf('judycorrupt').map((piece) => piece.word)).toEqual(['judy', 'corrupt']);
  });

  it('prefers a specific word over a vague one', () => {
    // "points" alone is weak: love_points is affection, but a nameless points field is not.
    expect(of('love_points')).toEqual(['爱情度', null]);
    expect(of('shop_points')).toEqual(['点数', 'shop']);
  });

  it('splits the several ways games write a name', () => {
    const words = (name: string) => piecesOf(name).map((piece) => piece.word);
    expect(words('jillAffection2')).toEqual(['jill', 'affection']);
    expect(words('player.hp')).toEqual(['player', 'hp']);
    expect(words('_seen_images["a b"]')).toEqual(['seen', 'images', 'a', 'b']);
  });

  it('translates the characters it knows, and shows the others as they are', () => {
    expect(subjectLabel('jill')).toBe('吉尔');
    expect(subjectLabel('mc')).toBe('主角');
    expect(subjectLabel('natacha')).toBeNull();
    expect(subjectLabel(null)).toBeNull();
  });

  it('uses the names the games\' own Chinese translations use', () => {
    // Taken from the _tl_glossary.json of real games (see glossary-names.ts).
    expect(subjectLabel('yusuke')).toBe('悠介');
    expect(subjectLabel('haruka_chan')).toBe('遥酱');
    expect(subjectLabel('mr_handsome')).toBe('帅哥先生');
    // The handwritten table is tuned against saves, so it wins over a glossary.
    expect(subjectLabel('karen')).toBe('凯伦');
    expect(subjectLabel('sophia')).toBe('索菲娅');
  });

  it('never lets a character name take over a word that means a value', () => {
    // Characters called Cash and Max exist in the games' glossaries; if those
    // names became labels they would swallow "cash" and "max" in variable names.
    expect(CHARACTER_LABELS.cash).toBeUndefined();
    expect(CHARACTER_LABELS.max).toBeUndefined();
    for (const word of Object.keys(CHARACTER_LABELS)) {
      expect(TERMS[word], `${word} is both a name and a value`).toBeUndefined();
      expect(NOISE_WORDS.includes(word), `${word} is both a name and filler`).toBe(false);
    }
  });

  it('reads the character out of a path, not out of its containers', () => {
    // Another Chance 1.68 keeps each character's numbers in objects.
    expect(of('game.characters.kate.stats.love[0]')).toEqual(['爱情度', 'kate']);
    expect(of('mc.stats.charisma[0]')).toEqual(['魅力', 'mc']);
    expect(of('casey.stats.lust[1]')).toEqual(['欲望值', 'casey']);
    expect(of('police_officer.stats.love[0]')).toEqual(['爱情度', 'police_officer']);
    expect(of('mc_inventory.money')).toEqual(['金钱', 'mc']);
    expect(of('game.characters.lindsey.stats.hate[0]')).toEqual(['恨意', 'lindsey']);
  });

  it('keeps the private field that holds a value, and drops Ren\'Py\'s own', () => {
    // Another Chance keeps the player's money in "mc._money" and its script
    // reads it as mc.money, so the value's own step may be private…
    expect(of('mc._money')).toEqual(['金钱', 'mc']);
    expect(of('game.characters.kate._money')).toEqual(['金钱', 'kate']);
    // …but a private step above the value is Ren'Py's own bookkeeping.
    expect(classify('_renpy.session')).toBeNull();
    expect(classify('_preferences.volume')).toBeNull();
    // What it costs to walk somewhere, not the player's stamina.
    expect(classify('default_energy_costs.go')).toBeNull();
  });
});

const leaf = (value: number | boolean | string | null, editable: 'number' | undefined = 'number'): TreeNode => ({
  id: 'x',
  key: 'x',
  type: 'int',
  value,
  editable,
  hasChildren: false,
  ref: {},
});

describe('the rows the page shows', () => {
  it('keeps numbers only — a true/false flag is not a value to edit', () => {
    const rows = pickKeyValues([
      { name: 'jill_aff', node: leaf(35) },
      { name: 'abby_sub', node: leaf(false) },
      { name: 'computer_cherry_sub', node: leaf(false) },
      { name: 'jenna_pregnant', node: leaf(true) },
      { name: 'money', node: leaf(120) },
      { name: 'player_name', node: leaf('Aya') },
      { name: 'jill_aff_none', node: leaf(null) },
    ]);
    expect(rows.map((row) => row.name)).toEqual(['money', 'jill_aff']);
  });

  it('groups by category first, then by character', () => {
    const rows = pickKeyValues([
      { name: 'day', node: leaf(4) },
      { name: 'sage_aff', node: leaf(3) },
      { name: 'money', node: leaf(1) },
      { name: 'abby_aff', node: leaf(9) },
      { name: 'jill_corrupt', node: leaf(2) },
    ]);
    expect(rows.map((row) => `${row.categoryLabel}/${row.subject ?? '-'}`)).toEqual([
      '金钱/-',
      '好感度/abby',
      '好感度/sage',
      '堕落度/jill',
      '进度/-',
    ]);
  });

  it('carries the Chinese labels the page prints', () => {
    const [row] = pickKeyValues([{ name: 'jill_aff', node: leaf(35) }]);
    expect(row).toMatchObject({ label: '好感度', category: 'affection', categoryLabel: '好感度', subject: 'jill', subjectLabel: '吉尔' });
  });

  it('folds a value the game keeps as a list into one row', () => {
    // "mc.stats.charisma" is [3, 0]: one row, with both entries reachable, not
    // two rows that look identical.
    const rows = pickKeyValues([
      { name: 'mc.stats.charisma[0]', node: leaf(3) },
      { name: 'mc.stats.charisma[1]', node: leaf(0) },
      { name: 'casey.stats.love[0]', node: leaf(2) },
      { name: 'casey.stats.love[1]', node: leaf(1) },
    ]);
    expect(rows.map((row) => row.name)).toEqual(['casey.stats.love[0]', 'mc.stats.charisma[0]']);
    expect(rows.map((row) => row.slots!.map((slot) => `${slot.index}:${slot.node.value}`))).toEqual([
      ['0:2', '1:1'],
      ['0:3', '1:0'],
    ]);
  });

  it('puts the player\'s own numbers first in a category', () => {
    // Every character in Another Chance carries a "_money" field, so the page
    // has one row per character; the player's is the one being edited.
    const rows = pickKeyValues([
      { name: 'casey._money', node: leaf(0) },
      { name: 'mc._money', node: leaf(0) },
      { name: 'bird._money', node: leaf(0) },
    ]);
    expect(rows.map((row) => row.subject)).toEqual(['mc', 'bird', 'casey']);
    expect(rows[0]).toMatchObject({ label: '金钱', subjectLabel: '主角' });
  });

  it('keeps values apart when the list is not one number', () => {
    // Same list, different meaning: "love" and "lust" of one character stay two rows.
    const rows = pickKeyValues([
      { name: 'casey.stats.love[0]', node: leaf(2) },
      { name: 'casey.stats.lust[0]', node: leaf(5) },
    ]);
    expect(rows.map((row) => `${row.subject}/${row.label}`)).toEqual(['casey/爱情度', 'casey/欲望值']);
    expect(rows.every((row) => row.slots!.length === 1)).toBe(true);
  });
});

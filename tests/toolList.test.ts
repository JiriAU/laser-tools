import { describe, expect, it } from 'vitest'
import { type ListedTool, cleanChoices, findTools, railEntries } from '../src/renderer/src/app/toolList'
import { TOOL_GROUPS, TOOLS } from '../src/renderer/src/app/toolRegistry'

const GROUPS = [
  { id: 'a', name: 'First' },
  { id: 'b', name: 'Second' }
]
const tool = (id: string, group: string, name: string, description = ''): ListedTool => ({ id, group, name, short: name.split(' ')[0], description })
const LIST = [tool('one', 'a', 'Star map', 'The night sky'), tool('two', 'a', 'Pattern maker', 'Honeycomb and waves'), tool('three', 'b', 'Jig layout', 'A pocket for each item')]
const NONE = { pinned: [], hidden: [], folded: [] }
const shape = (entries: ReturnType<typeof railEntries>): string[] => entries.map((e) => (e.kind === 'group' ? `[${e.name}${e.folded ? ` +${e.count}` : ''}]` : e.tool.id))

describe('the tool bar', () => {
  it('lists the tools group by group under headings', () => {
    expect(shape(railEntries(LIST, GROUPS, NONE, 'one'))).toEqual(['[First]', 'one', 'two', '[Second]', 'three'])
  })

  it('puts pinned tools on top, once', () => {
    expect(shape(railEntries(LIST, GROUPS, { ...NONE, pinned: ['three', 'one'] }, 'one'))).toEqual(['[Pinned]', 'three', 'one', '[First]', 'two'])
  })

  it('leaves out hidden tools, and a group with nothing left, but never the tool on screen', () => {
    expect(shape(railEntries(LIST, GROUPS, { ...NONE, hidden: ['three'] }, 'one'))).toEqual(['[First]', 'one', 'two'])
    expect(shape(railEntries(LIST, GROUPS, { ...NONE, hidden: ['three'] }, 'three'))).toEqual(['[First]', 'one', 'two', '[Second]', 'three'])
  })

  it('shows only the heading of a folded group, and the tool on screen', () => {
    expect(shape(railEntries(LIST, GROUPS, { ...NONE, folded: ['a'] }, 'three'))).toEqual(['[First +2]', '[Second]', 'three'])
    expect(shape(railEntries(LIST, GROUPS, { ...NONE, folded: ['a'] }, 'two'))).toEqual(['[First +2]', 'two', '[Second]', 'three'])
  })

  it('ignores tools and groups it does not know', () => {
    expect(shape(railEntries(LIST, GROUPS, { pinned: ['gone'], hidden: ['gone'], folded: ['gone'] }, 'one'))).toEqual(['[First]', 'one', 'two', '[Second]', 'three'])
  })

  it('reads back only lists of names', () => {
    expect(cleanChoices({ pinned: ['a', 'a', 3], hidden: 'x', folded: null })).toEqual({ pinned: ['a'], hidden: [], folded: [] })
    expect(cleanChoices(undefined)).toEqual(NONE)
  })

  it('has every tool in a group that exists, and every group in use', () => {
    const groups = new Set(TOOL_GROUPS.map((g) => g.id))
    expect(TOOLS.filter((t) => !groups.has(t.group))).toEqual([])
    expect(TOOL_GROUPS.filter((g) => !TOOLS.some((t) => t.group === g.id))).toEqual([])
  })
})

describe('finding a tool by name', () => {
  it('finds by the start of a word, the name first', () => {
    expect(findTools(LIST, GROUPS, 'sta').map((t) => t.id)).toEqual(['one'])
    expect(findTools(LIST, GROUPS, 'honey').map((t) => t.id)).toEqual(['two'])
    expect(findTools(LIST, GROUPS, 'pocket jig').map((t) => t.id)).toEqual(['three'])
    expect(findTools(LIST, GROUPS, 'second').map((t) => t.id)).toEqual(['three'])
  })

  it('needs every word typed, and lists everything when nothing is typed', () => {
    expect(findTools(LIST, GROUPS, 'star waves')).toEqual([])
    expect(findTools(LIST, GROUPS, '  ')).toHaveLength(3)
  })

  it('ranks a match in the name above one in the description', () => {
    const list = [tool('x', 'a', 'Cut outline', 'A line around a pattern'), tool('y', 'a', 'Pattern maker')]
    expect(findTools(list, GROUPS, 'pattern').map((t) => t.id)).toEqual(['y', 'x'])
  })
})

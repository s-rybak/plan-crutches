import { describe, expect, test } from 'claude-code/testing'

import { bestRoot, otherWorktrees, parseWorktreeList } from '../hooks/root'

const LIST = 'worktree /repo\nHEAD aaa\nbranch refs/heads/main\n\nworktree /repo/.claude/worktrees/one\nHEAD bbb\nbranch refs/heads/claude/one\n\nworktree /elsewhere/two\nHEAD ccc\ndetached\n\n'

describe('the folder the planned files are read from', () => {
  test('reads the worktree list, the main worktree first', async () => {
    expect(parseWorktreeList(LIST)).toEqual(['/repo', '/repo/.claude/worktrees/one', '/elsewhere/two'])
    expect(parseWorktreeList('')).toEqual([])
    expect(parseWorktreeList('fatal: not a git repository\n')).toEqual([])
    expect(parseWorktreeList('worktree /a/\nworktree /a\n')).toEqual(['/a'])
  })

  test('leaves out the worktree the session runs in, even from a subfolder of it', async () => {
    const all = parseWorktreeList(LIST)
    expect(otherWorktrees('/repo/.claude/worktrees/one', all)).toEqual(['/repo', '/elsewhere/two'])
    expect(otherWorktrees('/repo/.claude/worktrees/one/src', all)).toEqual(['/repo', '/elsewhere/two'])
    expect(otherWorktrees('/repo', all)).toEqual(['/repo/.claude/worktrees/one', '/elsewhere/two'])
    expect(otherWorktrees('/repo/', all)).toEqual(['/repo/.claude/worktrees/one', '/elsewhere/two'])
    expect(otherWorktrees('/somewhere/else', all)).toEqual(all)
  })

  test('picks the folder holding the most planned files and keeps the session folder on a tie', async () => {
    expect(bestRoot('/wt', [{ dir: '/wt', present: 2 }, { dir: '/repo', present: 12 }])).toBe('/repo')
    expect(bestRoot('/wt', [{ dir: '/wt', present: 12 }, { dir: '/repo', present: 12 }])).toBe('/wt')
    expect(bestRoot('/wt', [{ dir: '/repo', present: 12 }, { dir: '/wt', present: 12 }])).toBe('/wt')
    expect(bestRoot('/wt', [{ dir: '/wt', present: 0 }, { dir: '/repo', present: 0 }])).toBe('/wt')
    expect(bestRoot('/wt', [])).toBe('/wt')
  })
})

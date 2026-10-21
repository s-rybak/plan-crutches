// Where the plan's paths point. A session may run in a git worktree whose
// files differ from the checkout the plan was written against: a session
// forked into a worktree cut from an older commit can plan files that only
// the main checkout holds. The mod then reads the planned files from the
// worktree that holds the most of them. Pure: hooks/register.tsx runs git
// and looks for the files.

/** The folders of every worktree of a repository, from `git worktree list --porcelain`; the main one comes first. */
export function parseWorktreeList(stdout: string): string[] {
  const dirs: string[] = []
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('worktree ')) continue
    const dir = line.slice('worktree '.length).trim().replace(/\/+$/, '')
    if (dir && !dirs.includes(dir)) dirs.push(dir)
  }
  return dirs
}

/** The worktrees besides the one the session runs in (the deepest folder that holds `cwd`). */
export function otherWorktrees(cwd: string, worktrees: readonly string[]): string[] {
  const folder = cwd.replace(/\/+$/, '')
  const holding = worktrees.filter(dir => folder === dir || folder.startsWith(`${dir}/`)).sort((a, b) => b.length - a.length)[0]
  return worktrees.filter(dir => dir !== holding)
}

/** How many of the planned files a folder holds. */
export type RootScore = { dir: string; present: number }

/** The folder that holds the most of the planned files; `cwd` wins a tie and stands when no folder holds any. */
export function bestRoot(cwd: string, scores: readonly RootScore[]): string {
  let best: RootScore = { dir: cwd, present: scores.find(one => one.dir === cwd)?.present ?? 0 }
  for (const score of scores) {
    if (score.present > best.present) best = score
  }
  return best.dir
}

import type { LucideIcon } from 'lucide-react'
import { type ComponentType, type ReactNode, createElement, lazy } from 'react'

/** How a tool takes part in saving and opening project files. */
export interface ToolProject {
  /** What a project file holds for this tool. Must survive JSON. */
  write(): unknown
  /**
   * Put a saved project in place of what is on screen. Throws when the data
   * cannot be used at all, and then leaves everything as it was. Resolves to
   * the parts that could not be read, as sentences for the user.
   */
  read(data: unknown): Promise<string[]>
  /** Back to a project nobody has touched. */
  clear(): void
  /** A text that changes whenever the project's content does. */
  key(): string
  /** The key of a project nobody has touched. */
  blankKey(): string
  /**
   * Whether two keys (see `key`) stand for the same project, for a tool whose settings may
   * change by themselves in a way that is no change to the project. Without it, keys are the
   * same when they are equal.
   */
  same?(a: string, b: string): boolean
  /** Call `onChange` whenever the key may have changed. Returns the function that stops it. */
  watch(onChange: () => void): () => void
  /**
   * For undo and redo (app/history.ts): the project as it stands. Taken often, so what is large
   * (a file that was opened, the drawing read from it) is taken as it is in hand, not copied or
   * written out.
   */
  snapshot(): unknown
  /** Put back what `snapshot` gave earlier. A promise when that takes a moment. */
  restore(snapshot: unknown): void | Promise<void>
  /** A file name to offer for a project that has none yet, without the ending. */
  suggestName(): string
}

/** A group of tools in the tool bar. */
export interface ToolGroup {
  id: string
  name: string
}

export interface ToolDefinition {
  id: string
  /** the id of its group in the tool bar (TOOL_GROUPS) */
  group: string
  name: string
  /** short label for the sidebar */
  short: string
  description: string
  icon: LucideIcon
  /** The tool itself, loaded the first time it is shown (see toolPart). */
  component: ToolPart
  /**
   * How the tool's work is saved as a project and opened again. Its code is read with the tool,
   * or when one of its projects is opened (see lazyProject).
   */
  project: LazyProject
  /** The tool's part of the Settings window: what stays the same for every project. */
  settings?: ToolPart
}

/** A tool's ToolProject, read from its own file the first time it is needed. */
export interface LazyProject {
  /** Read the code, if that has not been done, and give the project. */
  load(): Promise<ToolProject>
  /** The project once its code has been read; null before. */
  ready(): ToolProject | null
}

/**
 * A tool's project code, read only when the tool is opened or one of its projects is: saving and
 * opening projects is then no reason to read the code of every tool when the app starts.
 */
export function lazyProject<K extends string>(load: () => Promise<Record<K, ToolProject>>, name: K): LazyProject {
  let ready: ToolProject | null = null
  let loading: Promise<ToolProject> | null = null
  return {
    load() {
      // a load that failed (a file missing from a broken install) may be tried again
      loading ??= load().then(
        (m) => (ready = m[name]),
        (e: unknown) => {
          loading = null
          throw e
        }
      )
      return loading
    },
    ready: () => ready
  }
}

/** A part of a tool whose code is read only when it is first needed. Show it inside a Suspense. */
export type ToolPart = ComponentType & {
  /** Read the code now, without showing anything, so the part is ready when it is wanted. */
  preload(): Promise<unknown>
  /** Whether the code has been read, so that showing the part takes no wait. */
  isLoaded(): boolean
}

/**
 * A part of a tool, loaded from its own file the first time it is shown. The app's start then
 * reads only the code of the tool it opens on, and every tool added does not slow it down.
 */
export function toolPart<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): ToolPart {
  let loaded: ComponentType | null = null
  let loading: Promise<{ default: ComponentType }> | null = null
  const preload = (): Promise<{ default: ComponentType }> => {
    // a load that failed (a file missing from a broken install) may be tried again
    loading ??= load().then(
      (m) => {
        loaded = m[name]
        return { default: m[name] }
      },
      (e: unknown) => {
        loading = null
        throw e
      }
    )
    return loading
  }
  const Lazy = lazy(preload)
  // Once read, the part is shown straight away. (React.lazy would still wait a turn and show the
  // Suspense fallback, which React then keeps on screen for at least 300 ms.)
  function Part(): ReactNode {
    return createElement(loaded ?? Lazy)
  }
  return Object.assign(Part, { preload, isLoaded: () => loaded !== null })
}

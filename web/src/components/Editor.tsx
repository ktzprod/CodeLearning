import { indentWithTab } from '@codemirror/commands'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { EditorSelection, EditorState, Prec, StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, EditorView, keymap, type DecorationSet } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import { useEffect, useRef } from 'react'

type Marks = { running: number | null; error: number | null }
const setMarks = StateEffect.define<Marks>()

/** Colours the line that is running now, and the line with a mistake. */
const lineMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    marks = marks.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(setMarks)) continue
      const { doc } = transaction.state
      const { running, error } = effect.value
      const wanted = [
        { line: running, name: 'line-running' },
        { line: error, name: 'line-error' },
      ].filter((m): m is { line: number; name: string } => m.line !== null && m.line >= 1 && m.line <= doc.lines)
      marks = Decoration.set(
        wanted.map((m) => Decoration.line({ class: m.name }).range(doc.line(m.line).from)),
        true,
      )
    }
    return marks
  },
  provide: (field) => EditorView.decorations.from(field),
})

const colors = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword], color: '#ff9d8a' },
  { tag: [tags.string, tags.special(tags.string)], color: '#b6e58a' },
  { tag: [tags.number, tags.bool, tags.null], color: '#ffd166' },
  { tag: tags.comment, color: '#97a1cc', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#7fdcff' },
  { tag: [tags.className, tags.definition(tags.className)], color: '#d9b3ff' },
  { tag: [tags.self, tags.propertyName], color: '#f3e3c3' },
])

const theme = EditorView.theme({
  '&': { height: '100%', color: '#eef1ff', backgroundColor: 'transparent', fontSize: '16px' },
  '.cm-scroller': { fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace', lineHeight: '1.6' },
  '.cm-content': { caretColor: '#ffc82e' },
  '.cm-cursor': { borderLeftColor: '#ffc82e', borderLeftWidth: '3px' },
  '&.cm-focused': { outline: 'none' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#46528f' },
  '.cm-gutters': { backgroundColor: 'transparent', color: '#8f99c6', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'rgba(255,255,255,.05)' },
  '.cm-tooltip': { backgroundColor: '#2c3563', color: '#eef1ff', border: '1px solid #56629f', borderRadius: '8px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: '#ffc82e', color: '#1b2140' },
  '.cm-matchingBracket': { backgroundColor: 'rgba(255,200,46,.25) !important' },
}, { dark: true })

/** Signs that take many taps on a phone. Only touch screens show them. */
const SIGNS = ['    ', '(', '"', '=', ':', '[', '+', '-', '*', '<', '>', '_', '#']

type Props = { label: string; symbols: string; code: string;
  /** Another number puts `code` in the editor. Typing never does, so no letter is lost when somebody types fast. */
  version: number
  onChange: (code: string) => void; onPlay: () => void; runningLine: number | null; errorLine: number | null }

export function Editor({ label, symbols, code, version, onChange, onPlay, runningLine, errorLine }: Props) {
  const parent = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const notify = useRef(onChange)
  notify.current = onChange
  const play = useRef(onPlay)
  play.current = onPlay

  useEffect(() => {
    const editor = new EditorView({
      parent: parent.current!,
      state: EditorState.create({
        doc: code,
        extensions: [
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { play.current(); return true } }])),
          basicSetup, python(), indentUnit.of('    '), keymap.of([indentWithTab]), lineMarks, theme,
          syntaxHighlighting(colors), EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': label }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) notify.current(update.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = editor
    return () => editor.destroy()
    // The editor owns its text. A new version from outside arrives in the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== code) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: code },
        annotations: Transaction.userEvent.of('input.replace'),
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])

  useEffect(() => {
    view.current?.dispatch({ effects: setMarks.of({ running: runningLine, error: errorLine }) })
  }, [runningLine, errorLine])

  const type = (sign: string) => {
    const editor = view.current!
    // Quotes and brackets come in pairs, with the cursor in between.
    const pair = { '"': '"', '(': ')', '[': ']' }[sign] ?? ''
    editor.dispatch(editor.state.changeByRange(({ from, to }) => {
      const inside = editor.state.sliceDoc(from, to)
      return { changes: { from, to, insert: sign + inside + pair }, range: EditorSelection.cursor(from + sign.length + inside.length) }
    }), { userEvent: 'input.type' })
    editor.focus()
  }

  return (
    <>
      <div className="editor" ref={parent} />
      <div className="symbols" role="group" aria-label={symbols}>
        {SIGNS.map((sign) => (
          <button key={sign} type="button" aria-label={sign.trim() ? undefined : 'Tab'} onPointerDown={(e) => e.preventDefault()} onClick={() => type(sign)}>{sign.trim() || '⇥'}</button>
        ))}
      </div>
    </>
  )
}

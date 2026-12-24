/** Android app only: a page is shown from the phone and the server has something newer (tap to see it), or cannot be reached. */
export default function InstantNote({ note, onUse, t }) {
  if (!note) return null
  const time = note.at ? new Date(note.at).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''
  return (
    <div role="status" className="ne-instant">
      {note.changed
        ? <button type="button" onClick={onUse}>{t('instant.new')}</button>
        : <span>{t('instant.offline').replace('{time}', time)}</span>}
    </div>
  )
}

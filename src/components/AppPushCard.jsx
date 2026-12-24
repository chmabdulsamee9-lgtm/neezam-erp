import { useEffect, useState } from 'react'
import Icon from './Icon'
import { hasPush, setupPush } from '../lib/appShell'

const LATER_KEY = 'ne_push_later'
const askedRecently = () => { try { return Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < 3 * 86400000 } catch { return false } }

/** Android app only: registers the phone (on every page), and while notifications are off shows a card on Home that switches them on. */
export default function AppPushCard({ userId, show, t }) {
  const [status, setStatus] = useState('')
  const [hidden, setHidden] = useState(askedRecently)

  useEffect(() => {
    if (!hasPush()) return undefined
    const check = () => { if (!document.hidden) setupPush(userId).then(setStatus).catch(() => {}) }
    check()
    // back from the phone's settings
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [userId])

  if (!show || hidden || (status !== 'ask' && status !== 'blocked')) return null
  return (
    <div className="ne-app-push" role="status">
      <span className="ne-app-push-ic"><Icon name="bell" size={18} /></span>
      <div className="ne-app-push-tx">
        <strong>{t('appPush.title')}</strong>
        <span>{t(status === 'blocked' ? 'appPush.blocked' : 'appPush.body')}</span>
      </div>
      <button className="ne-app-push-on" onClick={() => setupPush(userId, true).then(setStatus).catch(() => {})}>{t('appPush.on')}</button>
      <button className="ne-app-push-x" aria-label={t('mobile.close')} onClick={() => { try { localStorage.setItem(LATER_KEY, String(Date.now())) } catch { /* shown again next time */ } setHidden(true) }}>×</button>
    </div>
  )
}

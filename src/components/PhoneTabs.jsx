import { useState } from 'react'
import BottomSheet from './BottomSheet'
import Icon from './Icon'
import { useLanguage, useTranslation } from '../i18n'
import { splitTabs } from '../lib/phoneLayout'

/** Tabs on a phone: nothing slides sideways. The first ones share the width; the rest open from "More" as a list with their counts.
 *  tabs: [{ id, label, count }] */
export default function PhoneTabs({ tabs, value, onChange, first = 3, title }) {
  const [lang] = useLanguage()
  const t = useTranslation(lang)
  const [open, setOpen] = useState(false)
  const { shown, rest } = splitTabs(tabs, first)
  const hidden = rest.find((x) => x.id === value)
  const pick = (id) => { setOpen(false); onChange(id) }
  return (
    <>
      <div className="ne-ptabs" role="tablist" aria-label={title}>
        {shown.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={value === x.id} onClick={() => pick(x.id)}>
            <span>{x.label}</span>{x.count != null && <b>{x.count}</b>}
          </button>
        ))}
        {rest.length > 0 && (
          <button type="button" role="tab" aria-selected={!!hidden} aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <span>{hidden ? hidden.label : t('tabs.more')}</span>{hidden?.count != null && <b>{hidden.count}</b>}<Icon name="chevronDown" size={12} />
          </button>
        )}
      </div>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={title || t('tabs.choose')} closeLabel={t('tabs.close')}>
        <div className="ne-ptabs-list">
          {tabs.map((x) => (
            <button key={x.id} type="button" aria-pressed={value === x.id} onClick={() => pick(x.id)}>
              <span>{x.label}</span>{x.count != null && <b>{x.count}</b>}{value === x.id && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      </BottomSheet>
    </>
  )
}

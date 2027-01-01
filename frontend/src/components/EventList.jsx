import Icon from './Icon.jsx'
import { EXPLORER_URL } from '../lib/config.js'
import { describeEvent } from '../lib/events.js'
import { formatDateTime, shortHash, timeAgo } from '../lib/format.js'
import { useUI, useWeb3 } from '../state/contexts.js'
import { CopyButton } from './ui.jsx'

/** Dòng thời gian các sự kiện on-chain. `showWork` thêm liên kết tới tác phẩm liên quan. */
export default function EventList({ events, showWork = false, emptyText = 'Chưa có sự kiện nào.' }) {
  const { displayName, worksById } = useWeb3()
  const { openWork } = useUI()

  if (events.length === 0) return <p className="muted pad">{emptyText}</p>

  return (
    <ol className="timeline">
      {events.map((event) => {
        const info = describeEvent(event, displayName)
        const work = showWork && event.args.tokenId !== undefined ? worksById[event.args.tokenId] : null
        return (
          <li key={event.key} className="timeline-item">
            <span className={`timeline-icon tone-${info.tone}`}>
              <Icon name={info.icon} size={15} />
            </span>
            <div className="timeline-body">
              <div className="timeline-head">
                <strong>{info.label}</strong>
                {work && (
                  <button type="button" className="link" onClick={() => openWork(work.id)}>
                    #{work.id} · {work.title}
                  </button>
                )}
                <span className="muted" title={event.timestamp ? formatDateTime(event.timestamp) : ''}>
                  {event.timestamp ? timeAgo(event.timestamp) : `Khối ${event.blockNumber}`}
                </span>
              </div>
              {info.text && <p>{info.text}</p>}
              <span className="timeline-tx">
                Khối {event.blockNumber} ·{' '}
                {EXPLORER_URL ? (
                  <a href={`${EXPLORER_URL}/tx/${event.txHash}`} target="_blank" rel="noreferrer">
                    {shortHash(event.txHash)}
                  </a>
                ) : (
                  <code>{shortHash(event.txHash)}</code>
                )}
                <CopyButton text={event.txHash} label="Sao chép mã giao dịch" />
              </span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

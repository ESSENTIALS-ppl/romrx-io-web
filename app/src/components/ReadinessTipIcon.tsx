import config from '../data/readiness-tip-topics.json'
import { suggestionTopic } from '../lib/readinessTipTopics'
import type { SuggestionEntry } from '../lib/unifiedReadiness'

export function ReadinessTipIcon({ entry }: { entry: SuggestionEntry }) {
  const topic = suggestionTopic(entry)
  const icons: Record<string, string> = config.icons
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-cobalt [&>svg]:h-[18px] [&>svg]:w-[18px]"
      data-tip-topic={topic}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: icons[topic] }}
    />
  )
}

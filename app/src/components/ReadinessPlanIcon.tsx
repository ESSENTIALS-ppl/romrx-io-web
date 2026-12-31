// Plan, peak pose and arrow icons from the approved v4e icons.
const ICONS: Record<string, string> = {
  "body-C-2": "<svg width=\"100%\" height=\"100%\" class=\"ico\" data-icon=\"body-C-2\" viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7.16 24.84A12.5 12.5 0 1 1 14.04 28.35\" style=\"opacity:.22\"/><path d=\"M16 16L7.16 24.84A12.5 12.5 0 1 1 24.84 24.84Z\" style=\"fill:currentColor;fill-opacity:0.18;stroke:none\"/><path d=\"M7.16 24.84A12.5 12.5 0 1 1 24.84 24.84\"/><path d=\"M13.53 18.47L7.16 24.84\"/><path d=\"M18.47 18.47L24.84 24.84\"/><circle cx=\"16\" cy=\"16\" r=\"2.2\" style=\"fill:currentColor\"/></svg>",
  "arrow-right": "<svg width=\"100%\" height=\"100%\" class=\"ico\" data-icon=\"arrow-right\" viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M5 16H27M19 8L27 16L19 24\"/></svg>",
  "body-C-3": "<svg width=\"100%\" height=\"100%\" class=\"ico\" data-icon=\"body-C-3\" viewBox=\"0 0 32 32\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7.16 24.84A12.5 12.5 0 1 1 14.04 28.35\" style=\"opacity:.22\"/><path d=\"M16 16L7.16 24.84A12.5 12.5 0 1 1 14.04 28.35Z\" style=\"fill:currentColor;fill-opacity:0.18;stroke:none\"/><path d=\"M7.16 24.84A12.5 12.5 0 1 1 14.04 28.35\"/><path d=\"M13.53 18.47L7.16 24.84\"/><path d=\"M15.45 19.46L14.04 28.35\"/><circle cx=\"16\" cy=\"16\" r=\"2.2\" style=\"fill:currentColor\"/></svg>",
}

export function ReadinessPlanIcon({ name }: { name: string }) {
  return (
    <span
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-white text-cobalt"
      data-result-part="plan-icon"
      aria-hidden="true"
    >
      <span className="block h-7 w-7" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
    </span>
  )
}

export function ReadinessArrow() {
  return <span className="inline-block h-6 w-6 shrink-0" data-result-part="arrow" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS['arrow-right'] }} />
}

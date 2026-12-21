/** A page that has steps inside it can take over the header's back arrow, so one arrow goes back one step. */
let handler: (() => boolean) | null = null

export function setBackOverride(h: (() => boolean) | null): void { handler = h }

/** True when a page handled the back press itself. */
export function runBackOverride(): boolean { return handler ? handler() : false }

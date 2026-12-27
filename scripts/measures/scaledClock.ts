/**
 * Makes `Date` run faster than real time. Timers keep their real pace. The server and the page get
 * the same start and speed, so they agree on the time.
 *
 * soak.ts also sends this function to the page as source, so it must not use anything outside it.
 */
export function installScaledClock({ start, speed }: { start: number; speed: number }): void {
  const RealDate = Date;
  const now = () => Math.round(start + (RealDate.now() - start) * speed);
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget),
    apply: () => new RealDate(now()).toString(),
    get: (target, key, receiver) => (key === 'now' ? now : Reflect.get(target, key, receiver)),
  });
}
